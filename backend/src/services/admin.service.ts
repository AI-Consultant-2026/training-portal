import bcrypt from "bcryptjs";
import { randomBytes } from "crypto";
import { col, fn, Op } from "sequelize";
import { config } from "../config";
import * as emails from "../emails";
import {
  AssignmentSubmission,
  Capstone,
  CapstoneSubmission,
  Course,
  CourseModule,
  Enrollment,
  Lead,
  Partner,
  Payment,
  Quiz,
  QuizAttempt,
  User,
  sequelize,
} from "../models";
import * as authService from "./auth.service";
import * as enrollmentService from "./enrollment.service";
import * as referralService from "./referral.service";
import { ApiError } from "../utils/ApiError";
import { logger } from "../utils/logger";
import { DEPOSIT_UNLOCKED_DAYS, PART_PLANS, unlockedDaysAfter } from "../constants/coursePricing";
import { balanceIn, checkoutCountryFor, depositIn, isCheckoutCountry, moneyIn, partPlanIn, remainingBalanceIn } from "./paystackAccounts";
import { getRefundStatus } from "./refund.service";

// A candidate counts as "online" if their last heartbeat was within this window. The
// frontend pings every ~60s while a session is active, so a few missed beats still read
// as online before falling back to "last seen X ago".
const ONLINE_THRESHOLD_MS = 5 * 60 * 1000;

// Sequelize's typed findAll() return type doesn't vary with the runtime `raw: true`
// option, so aggregate/grouped queries (which return plain rows, not model instances)
// need this narrower, honest signature rather than fighting the models' real typings.
interface FindAllRaw {
  findAll(opts: object): Promise<Record<string, unknown>[]>;
}

async function countGroupedBy<K extends string>(
  model: unknown,
  column: string,
  keys: readonly K[],
  where?: object,
): Promise<Record<K, number>> {
  const rows = await (model as FindAllRaw).findAll({
    where,
    attributes: [column, [fn("COUNT", col("id")), "count"]],
    group: [column],
    raw: true,
  });

  const result = Object.fromEntries(keys.map((k) => [k, 0])) as Record<K, number>;
  for (const row of rows) {
    const key = row[column] as K;
    result[key] = Number(row.count);
  }
  return result;
}

async function average(model: unknown, column: string, where?: object): Promise<number | null> {
  const [row] = await (model as FindAllRaw).findAll({
    where,
    attributes: [[fn("AVG", col(column)), "avg"]],
    raw: true,
  });
  const avg = row?.avg as string | null | undefined;
  return avg === null || avg === undefined ? null : Math.round(Number(avg));
}

export async function getDashboardStats() {
  // "active" only -- a deactivated candidate should stop counting toward the dashboard's
  // user totals immediately, not linger until someone hard-deletes the row.
  const [usersTotal, usersByRole] = await Promise.all([
    User.count({ where: { status: "active" } }),
    countGroupedBy(User, "role", ["student", "instructor", "admin"] as const, { status: "active" }),
  ]);

  const [coursesTotal, coursesByStatus, courses, enrollmentCountsByCourse] = await Promise.all([
    Course.count(),
    countGroupedBy(Course, "status", ["draft", "published", "archived"] as const),
    Course.findAll({ attributes: ["id", "title", "status"] }),
    // One grouped query instead of counting per course, to avoid N+1 lookups.
    (Enrollment as unknown as FindAllRaw).findAll({
      attributes: ["courseId", [fn("COUNT", col("id")), "count"]],
      group: ["courseId"],
      raw: true,
    }) as Promise<{ courseId: string; count: string }[]>,
  ]);
  const enrollmentCountByCourseId = new Map(
    enrollmentCountsByCourse.map((row) => [row.courseId, Number(row.count)]),
  );
  const courseList = courses.map((c) => ({
    id: c.id,
    title: c.title,
    status: c.status,
    enrollmentCount: enrollmentCountByCourseId.get(c.id) ?? 0,
  }));

  const [enrollmentsTotal, enrollmentsByStatus, averageProgressPercent] = await Promise.all([
    Enrollment.count(),
    countGroupedBy(Enrollment, "status", ["active", "completed", "dropped", "suspended"] as const),
    average(Enrollment, "progress_percent"),
  ]);

  const [assignmentsTotal, assignmentsPending, assignmentsGraded, assignmentsAverageScore] =
    await Promise.all([
      AssignmentSubmission.count(),
      AssignmentSubmission.count({ where: { status: "submitted" } }),
      AssignmentSubmission.count({ where: { status: ["graded", "returned"] } }),
      average(AssignmentSubmission, "score", { score: { [Op.ne]: null } }),
    ]);

  const [quizzesTotal, quizzesPending, quizzesGraded, quizzesAverageScore, gradedAttempts] =
    await Promise.all([
      QuizAttempt.count(),
      QuizAttempt.count({ where: { status: "submitted" } }),
      QuizAttempt.count({ where: { status: "graded" } }),
      average(QuizAttempt, "score", { status: "graded" }),
      // Computed in JS rather than a cross-table SQL comparison (score >= quiz.passing_score):
      // not designed for huge attempt volumes, but simpler and safer than col()-based joins,
      // which this codebase has no precedent for and are easy to get subtly wrong.
      QuizAttempt.findAll({
        where: { status: "graded" },
        include: [{ model: Quiz, as: "quiz", attributes: ["passingScore"] }],
      }),
    ]);
  const passed = gradedAttempts.filter(
    (a) => (a.score ?? 0) >= (a as unknown as { quiz: Quiz }).quiz.passingScore,
  ).length;
  const passRate = gradedAttempts.length > 0 ? Math.round((100 * passed) / gradedAttempts.length) : null;

  const [capstonesTotal, capstonesPending, capstonesGraded, capstonesAverageScore] = await Promise.all([
    CapstoneSubmission.count(),
    CapstoneSubmission.count({ where: { status: "submitted" } }),
    CapstoneSubmission.count({ where: { status: ["graded", "returned"] } }),
    average(CapstoneSubmission, "score", { score: { [Op.ne]: null } }),
  ]);

  return {
    users: { total: usersTotal, byRole: usersByRole },
    courses: { total: coursesTotal, byStatus: coursesByStatus, list: courseList },
    enrollments: {
      total: enrollmentsTotal,
      byStatus: enrollmentsByStatus,
      averageProgressPercent,
    },
    assignments: {
      totalSubmissions: assignmentsTotal,
      pendingGrading: assignmentsPending,
      graded: assignmentsGraded,
      averageScore: assignmentsAverageScore,
    },
    quizzes: {
      totalAttempts: quizzesTotal,
      pendingGrading: quizzesPending,
      graded: quizzesGraded,
      averageScore: quizzesAverageScore,
      passRate,
    },
    capstones: {
      totalSubmissions: capstonesTotal,
      pendingGrading: capstonesPending,
      graded: capstonesGraded,
      averageScore: capstonesAverageScore,
    },
    payments: await getPaymentsOverview(),
    referrals: await referralService.getReferralOverview(),
  };
}

async function getPaymentsOverview() {
  const courses = await Course.findAll({ attributes: ["id", "title"] });
  const rows = (await (Enrollment as unknown as FindAllRaw).findAll({
    attributes: ["courseId", "paymentConfirmed", [fn("COUNT", col("id")), "count"]],
    group: ["courseId", "paymentConfirmed"],
    raw: true,
  })) as unknown as { courseId: string; paymentConfirmed: boolean; count: string }[];

  return courses.map((course) => {
    const courseRows = rows.filter((r) => r.courseId === course.id);
    const confirmed = courseRows.find((r) => r.paymentConfirmed)?.count ?? "0";
    const pending = courseRows.find((r) => !r.paymentConfirmed)?.count ?? "0";
    return {
      courseId: course.id,
      courseTitle: course.title,
      paymentConfirmed: Number(confirmed),
      paymentPending: Number(pending),
    };
  });
}

// Drill-down behind the paid/pending counts in getPaymentsOverview -- who, specifically,
// is in that count for a given course.
export async function listCoursePayments(courseId: string, status: "confirmed" | "pending") {
  const course = await Course.findByPk(courseId);
  if (!course) {
    throw ApiError.notFound("Course not found");
  }

  const enrollments = await Enrollment.findAll({
    where: { courseId, paymentConfirmed: status === "confirmed" },
    include: [
      { model: User, as: "student", attributes: ["id", "firstName", "lastName", "email"] },
      { model: Payment, as: "payments" },
    ],
    order: [["enrolledDate", "DESC"]],
  });

  return enrollments.map((e) => {
    const student = (e as unknown as { student: User }).student;
    return {
      enrollmentId: e.id,
      studentId: student.id,
      firstName: student.firstName,
      lastName: student.lastName,
      email: student.email,
      paymentConfirmed: e.paymentConfirmed,
      paymentConfirmedAt: e.paymentConfirmedAt,
      depositPaidAt: e.depositPaidAt,
      enrolledAt: e.enrolledDate,
      latestPayment: serializeLatestPayment(
        (e as unknown as { payments?: Payment[] }).payments ?? [],
      ),
    };
  });
}

function isOnline(lastActiveAt: Date | null): boolean {
  return lastActiveAt !== null && Date.now() - lastActiveAt.getTime() < ONLINE_THRESHOLD_MS;
}

// Most recent payment attempt among the given ones, if any -- surfaced so the admin can
// see a pending payment (and any reference or receipt on older records) to check before
// ticking "payment confirmed".
function serializeLatestPayment(payments: Payment[]) {
  const latestPayment = [...payments].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
  )[0];
  return latestPayment
    ? {
        method: latestPayment.method,
        status: latestPayment.status,
        currency: latestPayment.currency,
        amount: latestPayment.amount,
        gatewayReference: latestPayment.gatewayReference,
        notes: latestPayment.notes,
        id: latestPayment.id,
        hasReceipt: Boolean(latestPayment.receiptPath),
        createdAt: latestPayment.createdAt,
      }
    : null;
}

async function serializeCandidate(user: User) {
  const rows = (user as unknown as { enrollments?: Enrollment[] }).enrollments ?? [];
  // A refund-status failure must never break the whole candidates page.
  const refunds = await Promise.all(
    rows.map((e) =>
      getRefundStatus(e).catch((err) => {
        logger.error("Failed to work out refund status", err);
        return undefined;
      }),
    ),
  );
  const enrollments = rows.map(
    (e, i) => ({
      id: e.id,
      courseId: e.courseId,
      courseTitle: (e as unknown as { course?: Course }).course?.title ?? null,
      status: e.status,
      progressPercent: e.progressPercent,
      paymentConfirmed: e.paymentConfirmed,
      paymentConfirmedAt: e.paymentConfirmedAt,
      depositPaidAt: e.depositPaidAt,
      instalmentPartsPaid: e.instalmentPartsPaid,
      totalParts: PART_PLANS[(e as unknown as { course?: Course }).course?.slug ?? ""]?.totalParts ?? null,
      unlockedDays: unlockedDaysAfter((e as unknown as { course?: Course }).course?.slug, e.instalmentPartsPaid),
      latestPayment: serializeLatestPayment(
        (e as unknown as { payments?: Payment[] }).payments ?? [],
      ),
      refund: refunds[i],
    }),
  );

  return {
    id: user.id,
    firstName: user.firstName,
    lastName: user.lastName,
    email: user.email,
    status: user.status,
    location: user.location,
    country: user.country,
    courseInterest: user.courseInterest,
    createdAt: user.createdAt,
    online: isOnline(user.lastActiveAt),
    lastActiveAt: user.lastActiveAt,
    enrollments,
  };
}

const CANDIDATE_ENROLLMENTS_INCLUDE = [
  {
    model: Enrollment,
    as: "enrollments",
    include: [
      { model: Course, as: "course" },
      { model: Payment, as: "payments" },
    ],
  },
];

export async function listCandidates() {
  const candidates = await User.findAll({
    where: { role: "student" },
    include: CANDIDATE_ENROLLMENTS_INCLUDE,
    order: [["createdAt", "DESC"]],
  });
  return Promise.all(candidates.map(serializeCandidate));
}

async function getCandidateById(id: string) {
  const candidate = await User.findOne({
    where: { id, role: "student" },
    include: CANDIDATE_ENROLLMENTS_INCLUDE,
  });
  if (!candidate) {
    throw ApiError.notFound("Candidate not found");
  }
  return serializeCandidate(candidate);
}

export interface CreateCandidateInput {
  firstName: string;
  lastName: string;
  email: string;
  location?: string;
  courseInterest?: string;
}

export async function createCandidate(input: CreateCandidateInput) {
  const existing = await User.findOne({ where: { email: input.email } });
  if (existing) {
    throw ApiError.conflict("An account with this email already exists");
  }

  // The candidate never uses this password directly -- they set their own via the
  // password-reset email sent right below, reusing the existing forgot-password flow
  // instead of building a separate invite/set-password mechanism.
  const unusablePassword = randomBytes(32).toString("hex");
  const passwordHash = await bcrypt.hash(unusablePassword, config.bcryptSaltRounds);

  const user = await User.create({
    email: input.email,
    passwordHash,
    firstName: input.firstName,
    lastName: input.lastName,
    role: "student",
    location: input.location ?? "Nigeria",
    courseInterest: input.courseInterest ?? null,
  });

  await authService.requestPasswordReset(input.email);

  return serializeCandidate(user);
}

export async function deactivateCandidate(id: string): Promise<void> {
  const user = await User.findOne({ where: { id, role: "student" } });
  if (!user) {
    throw ApiError.notFound("Candidate not found");
  }
  user.status = "inactive";
  await user.save();
}

export interface DeleteInactiveCandidatesResult {
  deletedCount: number;
  skippedCount: number;
}

// Permanently removes deactivated candidates. Enrollments, progress, quiz attempts,
// assignment/capstone submissions, and refresh tokens all cascade-delete with the user
// (see their migrations' onDelete: "CASCADE" on student_id/user_id) -- but payments
// deliberately don't cascade, since those are financial records worth keeping even
// after the account is gone. A candidate who really paid (a succeeded payment, or a
// course marked paid by an admin) is skipped rather than deleted, so this can't silently
// erase an audit trail. Pending/failed payments aren't money received -- with Paystack
// Payment Pages one is recorded whenever someone just clicks Pay -- so those are
// deleted along with the candidate instead of blocking it.
export async function deleteInactiveCandidates(): Promise<DeleteInactiveCandidatesResult> {
  const inactiveCandidates = await User.findAll({ where: { role: "student", status: "inactive" } });

  let deletedCount = 0;
  let skippedCount = 0;
  for (const candidate of inactiveCandidates) {
    const [succeededPayments, paidEnrollments] = await Promise.all([
      Payment.count({ where: { studentId: candidate.id, status: "succeeded" } }),
      Enrollment.count({ where: { studentId: candidate.id, paymentConfirmed: true } }),
    ]);
    if (succeededPayments > 0 || paidEnrollments > 0) {
      skippedCount += 1;
      continue;
    }
    await sequelize.transaction(async (transaction) => {
      await Payment.destroy({ where: { studentId: candidate.id }, transaction });
      await candidate.destroy({ transaction });
    });
    deletedCount += 1;
  }

  return { deletedCount, skippedCount };
}

// Lets an admin grant a candidate access to a course directly (e.g. payment reconciled
// outside the portal, a scholarship, or a manual override) without them going through
// self-service checkout. Reuses the same enrollStudent path students hit on checkout, so
// the confirmation email and "already enrolled" guard stay in one place.
export async function addEnrollmentToCandidate(
  candidateId: string,
  courseId: string,
  paymentConfirmed = false,
) {
  const candidate = await User.findOne({ where: { id: candidateId, role: "student" } });
  if (!candidate) {
    throw ApiError.notFound("Candidate not found");
  }

  const enrollment = await enrollmentService.enrollStudent(courseId, candidateId);
  if (paymentConfirmed) {
    enrollment.paymentConfirmed = true;
    enrollment.paymentConfirmedAt = new Date();
    await enrollment.save();
    await creditReferralIfAny(enrollment);
  }

  return getCandidateById(candidateId);
}

export async function setPaymentConfirmed(enrollmentId: string, paymentConfirmed: boolean) {
  const enrollment = await Enrollment.findByPk(enrollmentId);
  if (!enrollment) {
    throw ApiError.notFound("Enrollment not found");
  }
  const wasConfirmed = enrollment.paymentConfirmed;
  enrollment.paymentConfirmed = paymentConfirmed;
  enrollment.paymentConfirmedAt = paymentConfirmed ? new Date() : null;
  await enrollment.save();

  // Confirming a payment (checked against the Paystack dashboard) is how a referred
  // student's referral qualifies.
  if (paymentConfirmed && !wasConfirmed) {
    await creditReferralIfAny(enrollment);
    await sendPaymentConfirmedEmailIfPossible(enrollment);
  }
  return enrollment;
}

// Instalments (2026-10-11): records the deposit that unlocks a course's first days, from
// the Paystack webhook or an admin's "Deposit" tick (for a charge the webhook couldn't
// match). A deposit doesn't credit a referral -- only the full price (paymentConfirmed)
// does -- so an ambassador is never paid for a friend who stops after the deposit.
export async function setDepositPaid(enrollmentId: string, depositPaid: boolean) {
  const enrollment = await Enrollment.findByPk(enrollmentId);
  if (!enrollment) {
    throw ApiError.notFound("Enrollment not found");
  }
  const wasPaid = enrollment.depositPaidAt !== null;
  enrollment.depositPaidAt = depositPaid ? enrollment.depositPaidAt ?? new Date() : null;
  await enrollment.save();

  if (depositPaid && !wasPaid && !enrollment.paymentConfirmed) {
    await sendDepositConfirmedEmailIfPossible(enrollment);
  }
  return enrollment;
}

async function sendDepositConfirmedEmailIfPossible(enrollment: Enrollment): Promise<void> {
  try {
    const [student, course] = await Promise.all([
      User.findByPk(enrollment.studentId),
      Course.findByPk(enrollment.courseId),
    ]);
    if (!student || !course) return;
    // In the currency the deposit was paid in (2026-10-30: cedis, shillings or rand for a
    // live Ghana, Kenya or South Africa); a deposit ticked by hand with no payment on
    // record uses the student's checkout country.
    const paid = await Payment.findOne({
      where: { enrollmentId: enrollment.id, status: "succeeded", notes: { [Op.like]: "Instalment deposit%" } },
      order: [["createdAt", "DESC"]],
    });
    const country =
      paid && isCheckoutCountry(paid.billingCountry) ? paid.billingCountry : checkoutCountryFor(student.country);
    const deposit = depositIn(country);
    const balance = balanceIn(country, course.slug);
    const part = partPlanIn(country, course.slug);
    if (deposit !== null && balance !== null) {
      await emails.sendDepositConfirmedEmail({
        student,
        courseTitle: course.title,
        courseSlug: course.slug,
        deposit: moneyIn(country, deposit),
        balance: moneyIn(country, balance),
        unlockedDays: DEPOSIT_UNLOCKED_DAYS,
        part: part && moneyIn(country, part.partNgn),
      });
    }
  } catch (err) {
    logger.error("Failed to send deposit confirmed email", err);
  }
}

// Balance in parts (2026-12-27): sets how many parts have been paid, for a part that didn't
// come through the checkout (e.g. a direct bank transfer). Every part paid is the whole
// price, so that's recorded as paid in full with the "Paid" tick instead.
export async function setPartsPaid(enrollmentId: string, partsPaid: number) {
  const enrollment = await Enrollment.findByPk(enrollmentId, { include: [{ model: Course, as: "course" }] });
  if (!enrollment) throw ApiError.notFound("Enrollment not found");
  const plan = PART_PLANS[(enrollment as Enrollment & { course?: Course }).course?.slug ?? ""];
  if (!plan) throw ApiError.badRequest("The balance for this course can't be paid in parts");
  if (enrollment.paymentConfirmed) throw ApiError.conflict("This course is already paid in full");
  if (!enrollment.depositPaidAt) throw ApiError.badRequest("Tick the deposit first");
  if (partsPaid >= plan.totalParts) throw ApiError.badRequest('That\'s the full price: tick "Paid" instead');
  const before = enrollment.instalmentPartsPaid;
  enrollment.instalmentPartsPaid = partsPaid;
  await enrollment.save();
  if (partsPaid > before) await sendPartConfirmedEmailIfPossible(enrollment.id);
  return enrollment;
}

export async function sendPartConfirmedEmailIfPossible(enrollmentId: string): Promise<void> {
  try {
    const enrollment = await Enrollment.findByPk(enrollmentId);
    if (!enrollment) return;
    const [student, course] = await Promise.all([
      User.findByPk(enrollment.studentId),
      Course.findByPk(enrollment.courseId),
    ]);
    const plan = course && partPlanIn("NG", course.slug);
    if (!student || !course || !plan) return;
    const parts = enrollment.instalmentPartsPaid;
    await emails.sendPartConfirmedEmail({
      student,
      courseTitle: course.title,
      courseSlug: course.slug,
      part: moneyIn("NG", plan.partNgn),
      balance: moneyIn("NG", remainingBalanceIn("NG", course.slug, parts) ?? 0),
      unlockedDays: unlockedDaysAfter(course.slug, parts),
    });
  } catch (err) {
    logger.error("Failed to send part confirmed email", err);
  }
}

// Best-effort: tells the student their lessons are unlocked (2026-09-25).
async function sendPaymentConfirmedEmailIfPossible(enrollment: Enrollment): Promise<void> {
  try {
    const [student, course] = await Promise.all([
      User.findByPk(enrollment.studentId),
      Course.findByPk(enrollment.courseId),
    ]);
    if (student && course) {
      await emails.sendPaymentConfirmedEmail({ student, courseTitle: course.title, courseSlug: course.slug });
    }
  } catch (err) {
    logger.error("Failed to send payment confirmed email", err);
  }
}

// A payment receipt a student uploaded (older payment records only), for the admin to check.
export async function getPaymentReceipt(paymentId: string) {
  const payment = await Payment.findByPk(paymentId);
  if (!payment || !payment.receiptPath) {
    throw ApiError.notFound("Receipt not found");
  }
  return { path: payment.receiptPath, name: payment.receiptName ?? "receipt", mimeType: payment.receiptMimeType };
}

// Best-effort, non-fatal -- same reasoning as payment.service.ts's copy: a problem
// crediting a referral must never fail the admin action that confirmed the payment.
async function creditReferralIfAny(enrollment: Enrollment): Promise<void> {
  try {
    await referralService.handleQualifyingPayment(enrollment);
  } catch (err) {
    logger.error("Failed to credit referral after admin payment confirmation", err);
  }
}

// Manual, admin-triggered send (not an automatic side effect of completion itself) --
// no "already sent" tracking, since an admin re-sending a congratulations note on
// request isn't a bug to guard against. Throws on failure (see sendCourseCompletedEmail's
// comment) so the admin sees a real error instead of a false-positive "sent" response.
export async function sendCompletionEmail(enrollmentId: string): Promise<void> {
  const enrollment = await Enrollment.findByPk(enrollmentId, {
    include: [
      { model: Course, as: "course" },
      { model: User, as: "student" },
    ],
  });
  if (!enrollment) {
    throw ApiError.notFound("Enrollment not found");
  }
  if (enrollment.status !== "completed") {
    throw ApiError.badRequest("This candidate hasn't completed this course yet");
  }

  const course = (enrollment as unknown as { course?: Course }).course;
  const student = (enrollment as unknown as { student?: User }).student;
  if (!course || !student) {
    throw ApiError.notFound("Enrollment is missing course or student data");
  }

  await emails.sendCourseCompletedEmail(student, course, `${config.corsOrigin}/dashboard`);
}

export async function listLeads() {
  return Lead.findAll({ order: [["createdAt", "DESC"]] });
}

export async function deleteLead(id: string): Promise<void> {
  const lead = await Lead.findByPk(id);
  if (!lead) {
    throw ApiError.notFound("Lead not found");
  }
  await lead.destroy();
}

export interface CreatePartnerInput {
  name: string;
  category: string;
  sector?: string | null;
  url?: string | null;
  contact?: string | null;
  contactName?: string | null;
  cost?: string | null;
  status?: string;
  lastContacted?: string | null;
  renewalDate?: string | null;
  notes?: string | null;
}

export type UpdatePartnerInput = Partial<CreatePartnerInput>;

export async function listPartners() {
  return Partner.findAll({ order: [["name", "ASC"]] });
}

export async function createPartner(input: CreatePartnerInput) {
  return Partner.create(input);
}

export async function updatePartner(id: string, input: UpdatePartnerInput) {
  const partner = await Partner.findByPk(id);
  if (!partner) {
    throw ApiError.notFound("Partner not found");
  }
  Object.assign(partner, input);
  await partner.save();
  return partner;
}

export async function deletePartner(id: string): Promise<void> {
  const partner = await Partner.findByPk(id);
  if (!partner) {
    throw ApiError.notFound("Partner not found");
  }
  await partner.destroy();
}

// Every quiz across every course, with enough course/week context to manage them from a
// single flat list rather than drilling into each course individually.
export async function listQuizzes() {
  const quizzes = await Quiz.findAll({
    include: [
      {
        model: CourseModule,
        as: "module",
        attributes: ["id", "weekNumber"],
        include: [{ model: Course, as: "course", attributes: ["id", "title"] }],
      },
    ],
    order: [
      [{ model: CourseModule, as: "module" }, { model: Course, as: "course" }, "title", "ASC"],
      [{ model: CourseModule, as: "module" }, "weekNumber", "ASC"],
    ],
  });

  return quizzes.map((quiz) => {
    const courseModule = (quiz as unknown as { module: CourseModule & { course: Course } }).module;
    return {
      id: quiz.id,
      title: quiz.title,
      isEnabled: quiz.isEnabled,
      moduleId: courseModule.id,
      weekNumber: courseModule.weekNumber,
      courseId: courseModule.course.id,
      courseTitle: courseModule.course.title,
    };
  });
}

export async function setQuizEnabled(quizId: string, isEnabled: boolean) {
  const quiz = await Quiz.findByPk(quizId);
  if (!quiz) {
    throw ApiError.notFound("Quiz not found");
  }
  quiz.isEnabled = isEnabled;
  await quiz.save();
  return quiz;
}

// Every course's capstone project, one row per course (unlike quizzes, there's exactly
// one capstone per course, not one per week).
export async function listCapstones() {
  const capstones = await Capstone.findAll({
    include: [{ model: Course, as: "course", attributes: ["id", "title"] }],
    order: [[{ model: Course, as: "course" }, "title", "ASC"]],
  });

  return capstones.map((capstone) => {
    const course = (capstone as unknown as { course: Course }).course;
    return {
      id: capstone.id,
      title: capstone.title,
      isEnabled: capstone.isEnabled,
      courseId: course.id,
      courseTitle: course.title,
    };
  });
}

export async function setCapstoneEnabled(capstoneId: string, isEnabled: boolean) {
  const capstone = await Capstone.findByPk(capstoneId);
  if (!capstone) {
    throw ApiError.notFound("Capstone not found");
  }
  capstone.isEnabled = isEnabled;
  await capstone.save();
  return capstone;
}
