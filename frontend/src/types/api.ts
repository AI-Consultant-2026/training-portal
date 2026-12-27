export type UserRole = "student" | "instructor" | "admin";
export type UserStatus = "active" | "inactive" | "suspended";

export interface User {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  role: UserRole;
  status: UserStatus;
  profileData: Record<string, unknown>;
  location: string;
  /** ISO code: NG, GH, KE or ZA. */
  country: string;
  courseInterest: string | null;
  university: string | null;
  referralCode: string | null;
  emailVerifiedAt: string | null;
}

export type ReferralRewardType = "airtime" | "data" | "discount";
export type ReferralStatus = "pending" | "qualified" | "void";
export type ReferralRewardStatus = "pending" | "issued";

export interface MyReferralSummary {
  code: string;
  shareUrl: string;
  rewardType: ReferralRewardType;
  payoutPhone: string | null;
  // The amounts below are in `currency` (NGN, GHS, KES or ZAR: the ambassador's country's
  // money); the "Ngn" names date from when Naira was the only one.
  currency: string;
  rewardPerReferralNgn: number;
  welcomeBonusNgn: number;
  counts: { invited: number; joined: number; qualified: number };
  earnings: { pendingNgn: number; issuedNgn: number; totalNgn: number };
  referrals: {
    id: string;
    refereeName: string;
    status: ReferralStatus;
    rewardStatus: ReferralRewardStatus;
    joinedAt: string;
    qualifiedAt: string | null;
  }[];
  leaderboardRank: number | null;
}

export interface ReferralLeaderboardEntry {
  rank: number;
  userId: string;
  name: string;
  university: string | null;
  qualifiedReferrals: number;
}

export interface ReferralLeaderboard {
  allTime: ReferralLeaderboardEntry[];
  thisMonth: ReferralLeaderboardEntry[];
}

export interface AdminReferralReward {
  type: ReferralRewardType | string;
  amountNgn: number; // in `currency`
  currency: string;
  status: ReferralRewardStatus;
  issuedAt: string | null;
}

export interface AdminReferralPerson {
  id: string;
  name: string;
  email: string;
  phone: string | null;
}

export type VtpassNetwork = "mtn" | "airtel" | "glo" | "etisalat";

export interface AdminPayout {
  id: string;
  kind: string;
  network: VtpassNetwork | string;
  phone: string;
  amountNgn: number;
  planName: string | null;
  status: "processing" | "delivered" | "failed";
  message: string | null;
  providerTransactionId: string | null;
  provider: string;
  live: boolean;
  sentAt: string;
}

export interface PayoutConfig {
  enabled: boolean;
  provider: string;
  live: boolean;
  balanceNgn: number | null;
  balanceProblem: string | null;
}

export interface PayoutPreview {
  kind: "airtime" | "data";
  amountNgn: number;
  name: string;
  phone: string;
  suggestedNetwork: VtpassNetwork | null;
  provider: string;
  live: boolean;
}

export interface DataPlan {
  code: string;
  name: string;
  amountNgn: number;
}

export interface PayoutOutcome {
  referral: AdminReferral;
  status: AdminPayout["status"];
  message: string;
}

export interface AdminReferral {
  id: string;
  code: string;
  status: ReferralStatus;
  referrer: AdminReferralPerson | null;
  referee: AdminReferralPerson | null;
  referrerReward: AdminReferralReward;
  refereeReward: AdminReferralReward;
  payouts: { referrer: AdminPayout | null; referee: AdminPayout | null };
  joinedAt: string;
  qualifiedAt: string | null;
  notes: string | null;
}

export interface AdminReferralOverview {
  totalReferrers: number;
  pendingReferrals: number;
  qualifiedReferrals: number;
  rewardsToPayNgn: number;
  // Every currency owed, e.g. { NGN: 8000, GHS: 45 }.
  rewardsToPay: Record<string, number>;
}

export type CourseLevel = "beginner" | "intermediate" | "advanced";
export type CourseStatus = "draft" | "published" | "archived";

export interface Course {
  id: string;
  title: string;
  slug: string;
  description: string;
  instructorId: string | null;
  durationWeeks: number;
  level: CourseLevel;
  status: CourseStatus;
  metadata: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

export interface CourseModule {
  id: string;
  courseId: string;
  title: string;
  description: string;
  weekNumber: number;
  order: number;
  status: "draft" | "published";
  createdAt: string;
}

export interface LessonResourceLink {
  label: string;
  url: string;
}

export interface LessonImage {
  url: string;
  caption: string;
  afterParagraph: number;
}

export interface Lesson {
  id: string;
  moduleId: string;
  title: string;
  content: string;
  videoUrl: string | null;
  resources: { links?: LessonResourceLink[] };
  images: LessonImage[];
  order: number;
  durationMinutes: number;
}

export interface CoursePreview {
  course: {
    slug: string;
    title: string;
    dayCount: number;
    lessonCount: number;
    priceNgn: number | null;
    /** The instalment deposit, or null when the course can't be paid in instalments. */
    depositNgn: number | null;
  };
  /** Prices for each live country outside Nigeria, keyed by country code (2026-10-30). */
  localPrices?: Record<string, { checkout: CheckoutInfo; price: number; deposit: number | null }>;
  module: { title: string; weekNumber: number };
  lesson: Pick<Lesson, "title" | "content" | "videoUrl" | "images" | "resources" | "durationMinutes">;
}

export interface LessonNavItem {
  id: string;
  title: string;
  weekNumber: number;
}

export interface LessonNavigation {
  course: { id: string; slug: string; title: string };
  module: { id: string; title: string; weekNumber: number };
  previous: LessonNavItem | null;
  next: LessonNavItem | null;
  // Students only: set when `next` is held back until this day's quiz and assignment
  // are submitted (see lesson.service.ts's getLessonTaskGate).
  nextTaskGate?: ModuleTaskStatus | null;
  /** Students only: the next lesson's day isn't covered by their payment. */
  nextPaymentLocked?: boolean;
  // Set on the course's last lesson: its Final Assessment, shown as the "Next" step.
  finalAssessment?: { id: string; title: string } | null;
}

export interface ModuleTaskItem {
  id: string;
  title: string;
  completed: boolean;
}

export interface ModuleTaskStatus {
  moduleId: string;
  quizzes: ModuleTaskItem[];
  assignments: ModuleTaskItem[];
  complete: boolean;
}

export const MODULE_TASKS_INCOMPLETE_CODE = "MODULE_TASKS_INCOMPLETE";

export interface VideoCheckpointAnswer {
  id: string;
  answerText: string;
  order: number;
}

export interface VideoCheckpoint {
  id: string;
  timestampSeconds: number;
  questionText: string;
  questionType: "multiple_choice" | "true_false";
  order: number;
  explanation: string | null;
  answers: VideoCheckpointAnswer[];
}

export interface CheckCheckpointAnswerResult {
  correct: boolean;
  correctAnswerId: string;
  explanation: string | null;
}

export interface CourseProgress {
  totalLessons: number;
  completedLessons: number;
  progressPercent: number;
  completedLessonIds: string[];
  submittedQuizIds: string[];
  submittedAssignmentIds: string[];
}

export interface MarkLessonCompleteResult {
  completed: true;
  alreadyCompleted: boolean;
  courseProgress: { totalLessons: number; completedLessons: number; progressPercent: number };
}

export type EnrollmentStatus = "active" | "completed" | "dropped" | "suspended";

export interface Enrollment {
  id: string;
  courseId: string;
  studentId: string;
  enrolledDate: string;
  status: EnrollmentStatus;
  completionDate: string | null;
  progressPercent: number;
  grade: string | null;
  paymentConfirmed: boolean;
  paymentConfirmedAt: string | null;
  /** Instalments: set once the deposit is paid (unlocks the first days only). */
  /** Part-paid: how many days are open so far. */
  unlockedDays?: number | null;
  depositPaidAt?: string | null;
  course?: Course;
  nextLessonId: string | null;
  // Set while a started payment awaits confirmation (my-enrollments only).
  paymentSubmittedAt?: string | null;
  /** Completed and, where the course has one, the final assessment passed (my-enrollments only). */
  certificateAvailable?: boolean;
}

// "bank_transfer" only appears on older payment records (bank transfer has been retired).
export type PaymentMethod = "card" | "bank_transfer";
export type PaymentStatus = "pending" | "succeeded" | "failed";

export interface Payment {
  id: string;
  enrollmentId: string;
  method: PaymentMethod;
  status: PaymentStatus;
  currency: string;
  amount: number;
}

// Who takes the payment and in what currency (2026-10-30): Naira on Paystack for Nigeria
// (and countries not live yet); cedis, shillings or rand on Flutterwave for a live Ghana,
// Kenya or South Africa. Absent means Naira on Paystack.
export interface CheckoutInfo {
  country: string;
  gateway: "paystack" | "flutterwave";
  currency: { code: string; symbol: string; spaced: boolean };
  currencyName: string;
  whatsappLink: string;
}

// Amounts are in checkout.currency; the "Ngn" names date from when Naira was the only one.
export interface PaymentQuote {
  checkout?: CheckoutInfo;
  baseAmountNgn: number;
  card: {
    currency: string;
    amount: number;
    /** False until the course has a Paystack payment link on the server. */
    enabled: boolean;
  };
  /** Pay in two parts: a deposit unlocks the first days, the balance unlocks the rest. */
  instalment?: {
    depositNgn: number;
    balanceNgn: number;
    unlockedDays: number;
    enabled: boolean;
    /** The balance can be paid a part at a time; nextUnlockedDays is null for the last part. */
    parts?: { partNgn: number; totalParts: number; paidParts: number; nextUnlockedDays: number | null };
  } | null;
  /** Set when a valid discount code was applied: it lowers the pay-in-full price only. */
  discount?: {
    code: string;
    percentOff: number;
    originalAmount: number;
    amount: number;
  };
}

// Discount codes (2026-11-18), managed at /admin/discount-codes.
export interface DiscountCode {
  id: string;
  code: string;
  percentOff: number;
  description: string | null;
  active: boolean;
  expiresAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface DiscountCodeInput {
  code: string;
  percentOff: number;
  description?: string | null;
  active?: boolean;
  expiresAt?: string | null;
}

// Public "pay for a student" page (2026-10-12). Amounts are in checkout.currency.
export interface SponsorPageInfo {
  checkout?: CheckoutInfo;
  studentFirstName: string;
  courseTitle: string;
  courseSlug: string;
  status: "unpaid" | "deposit_paid" | "paid";
  priceNgn: number;
  depositNgn: number | null;
  balanceNgn: number | null;
  unlockedDays: number;
  paymentsEnabled: boolean;
}

export interface Assignment {
  id: string;
  moduleId: string;
  title: string;
  description: string | null;
  dueDate: string | null;
  fileRequired: boolean;
  gradingRubric: Record<string, unknown> | null;
  pointsTotal: number;
}

export type AssignmentSubmissionStatus = "submitted" | "graded" | "returned";

export interface AssignmentSubmission {
  id: string;
  assignmentId: string;
  studentId: string;
  submissionDate: string;
  filePath: string | null;
  submissionText: string | null;
  status: AssignmentSubmissionStatus;
  score: number | null;
  feedback: string | null;
  gradedDate: string | null;
  isLate: boolean;
  assignmentTitle?: string;
}

export interface Capstone {
  id: string;
  courseId: string;
  title: string;
  description: string | null;
  dueDate: string | null;
  fileRequired: boolean;
  gradingRubric: Record<string, unknown> | null;
  pointsTotal: number;
}

export type CapstoneSubmissionStatus = "submitted" | "graded" | "returned";

export interface CapstoneSubmission {
  id: string;
  capstoneId: string;
  studentId: string;
  submissionDate: string;
  filePath: string | null;
  submissionText: string | null;
  status: CapstoneSubmissionStatus;
  score: number | null;
  feedback: string | null;
  gradedDate: string | null;
  isLate: boolean;
  courseTitle?: string;
}

export type QuizQuestionType = "multiple_choice" | "true_false" | "short_answer";

export interface Quiz {
  id: string;
  moduleId: string;
  title: string;
  description: string | null;
  dueDate: string | null;
  timeLimitMinutes: number | null;
  passingScore: number;
  questionCount: number;
  shuffleQuestions: boolean;
  isEnabled: boolean;
  // Null = unlimited attempts.
  maxAttempts?: number | null;
  // Null = no gap required between attempts.
  minHoursBetweenAttempts?: number | null;
}

export interface QuizAnswerOption {
  id: string;
  answerText: string;
  order: number;
}

export interface QuizAnswerOptionGraded extends QuizAnswerOption {
  isCorrect: boolean;
}

export interface QuizQuestion {
  id: string;
  questionText: string;
  questionType: QuizQuestionType;
  points: number;
  order: number;
  answers: QuizAnswerOption[];
}

export interface QuizAttemptSummary {
  id: string;
  quizId: string;
  startTime: string;
  attemptNumber: number;
  status: "in_progress" | "submitted" | "graded";
}

export interface QuizAttemptResult {
  id: string;
  quizId: string;
  status: "in_progress" | "submitted" | "graded";
  score: number | null;
  startTime: string;
  endTime: string | null;
  attemptNumber: number;
}

export interface QuizStartResponse {
  attempt: QuizAttemptSummary;
  quiz: Quiz;
  questions: QuizQuestion[];
}

export interface QuizGradedResponse {
  id: string;
  questionId: string;
  questionText: string | null;
  studentAnswer: string;
  isCorrect: boolean | null;
  pointsEarned: number | null;
  points: number | null;
  feedback?: string | null;
  explanation: string | null;
  answers: QuizAnswerOptionGraded[];
}

export interface QuizSubmitResponse {
  attempt: QuizAttemptResult;
  responses: QuizGradedResponse[];
  timedOut: boolean;
  passed: boolean | null;
}

export interface QuizAttemptDetail extends QuizAttemptResult {
  studentId: string;
  responses: QuizGradedResponse[];
}

export interface QuizPendingReview {
  id: string;
  quizId: string;
  quizTitle: string | null;
  studentId: string;
  endTime: string | null;
  attemptNumber: number;
}

export interface AdminStats {
  users: {
    total: number;
    byRole: Record<UserRole, number>;
  };
  courses: {
    total: number;
    byStatus: Record<CourseStatus, number>;
    list: { id: string; title: string; status: CourseStatus; enrollmentCount: number }[];
  };
  enrollments: {
    total: number;
    byStatus: Record<EnrollmentStatus, number>;
    averageProgressPercent: number | null;
  };
  assignments: {
    totalSubmissions: number;
    pendingGrading: number;
    graded: number;
    averageScore: number | null;
  };
  quizzes: {
    totalAttempts: number;
    pendingGrading: number;
    graded: number;
    averageScore: number | null;
    passRate: number | null;
  };
  capstones: {
    totalSubmissions: number;
    pendingGrading: number;
    graded: number;
    averageScore: number | null;
  };
  payments: { courseId: string; courseTitle: string; paymentConfirmed: number; paymentPending: number }[];
  referrals: AdminReferralOverview;
}

// Cooling-off refund status for an enrolment (admin only, 2026-10-12).
export interface RefundStatus {
  state: "unpaid" | "eligible" | "not_eligible" | "refunded";
  eligibleUntil: string | null;
  reason: string | null;
  refundedAt: string | null;
  refundNote: string | null;
  /** Email of another account with the same name that has had a refund. */
  possiblePriorRefund: string | null;
}

export interface CandidateEnrollment {
  id: string;
  courseId: string;
  courseTitle: string | null;
  status: EnrollmentStatus;
  progressPercent: number;
  paymentConfirmed: boolean;
  paymentConfirmedAt: string | null;
  instalmentPartsPaid?: number;
  /** Parts the balance can be paid in, or null when it can't be. */
  totalParts?: number | null;
  unlockedDays?: number;
  depositPaidAt?: string | null;
  refund?: RefundStatus;
  latestPayment: {
    method: PaymentMethod;
    status: PaymentStatus;
    currency: string;
    amount: number;
    gatewayReference: string | null;
    notes: string | null;
    id?: string;
    hasReceipt?: boolean;
    createdAt: string;
  } | null;
}

export interface AdminQuiz {
  id: string;
  title: string;
  isEnabled: boolean;
  moduleId: string;
  weekNumber: number;
  courseId: string;
  courseTitle: string;
}

export interface AdminCapstone {
  id: string;
  title: string;
  isEnabled: boolean;
  courseId: string;
  courseTitle: string;
}

export interface CoursePayment {
  enrollmentId: string;
  studentId: string;
  firstName: string;
  lastName: string;
  email: string;
  paymentConfirmed: boolean;
  paymentConfirmedAt: string | null;
  depositPaidAt?: string | null;
  enrolledAt: string;
  latestPayment: CandidateEnrollment["latestPayment"];
}

export interface Candidate {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  status: UserStatus;
  location: string;
  country: string;
  courseInterest: string | null;
  createdAt: string;
  online: boolean;
  lastActiveAt: string | null;
  enrollments: CandidateEnrollment[];
}

export interface Lead {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  course: string;
  university: string | null;
  source: string | null;
  sector: string | null;
  interest: string | null;
  country: string;
  // Corporate enquiries only (2026-11-02): job title, organisation, employees, message...
  details: Record<string, string> | null;
  // Set when the lead opted out of Paleon emails (lead follow-ups or an email-client campaign).
  unsubscribedAt: string | null;
  createdAt: string;
}

export type PartnerCategory =
  | "Job Board"
  | "NYSC / SAED"
  | "University Career Centre"
  | "Community Channel"
  | "Corporate Employer";

export type PartnerStatus =
  | "not-started"
  | "drafted"
  | "sent"
  | "in-conversation"
  | "partnered"
  | "declined";

export interface Partner {
  id: string;
  name: string;
  category: PartnerCategory;
  sector: string | null;
  url: string | null;
  contact: string | null;
  contactName: string | null;
  cost: string | null;
  status: PartnerStatus;
  lastContacted: string | null;
  renewalDate: string | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

export const CAMPAIGN_FROM_ADDRESSES = ["hello@paleontraining.com", "corporate@paleontraining.com"] as const;
export type CampaignFromAddress = (typeof CAMPAIGN_FROM_ADDRESSES)[number];

export type CampaignStatus = "draft" | "sending" | "completed";

export type RecipientStatus =
  | "pending"
  | "queued"
  | "sending"
  | "sent"
  | "failed"
  | "skipped"
  | "invalid"
  | "duplicate"
  | "unsubscribed";

export interface EmailCampaignRecipient {
  id: string;
  campaignId: string;
  rowNumber: number;
  company: string;
  email: string;
  contactName: string;
  subject: string;
  status: RecipientStatus;
  isSelected: boolean;
  validationErrors: string[];
  errorMessage: string | null;
  sentAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface EmailCampaign {
  id: string;
  createdBy: string;
  fromEmail: CampaignFromAddress | null;
  bodyTemplate: string | null;
  ccEmails: string | null;
  status: CampaignStatus;
  originalFilename: string;
  totalRecipients: number;
  validRecipients: number;
  invalidRecipients: number;
  duplicateRecipients: number;
  sentCount: number;
  failedCount: number;
  // ISO time while the draft is queued to send later (Schedule send); null otherwise.
  scheduledAt?: string | null;
  createdAt: string;
  updatedAt: string;
  recipients?: EmailCampaignRecipient[];
  attachments?: EmailCampaignAttachment[];
  creator?: { firstName: string; lastName: string; email: string };
}

export interface EmailCampaignAttachment {
  id: string;
  campaignId: string;
  filename: string;
  contentType: string;
  sizeBytes: number;
  createdAt: string;
}

export interface EmailPreview {
  to: string;
  subject: string;
  text: string;
  html: string;
  from: string;
}

export interface UploadCampaignSummary {
  campaignId: string;
  imported: number;
  valid: number;
  invalid: number;
  duplicates: number;
}

export type CourseProgressState = "awaiting_payment" | "not_started" | "in_progress" | "stalled" | "completed";

export interface CandidateCourseProgress {
  enrollmentId: string;
  studentId: string;
  firstName: string;
  lastName: string;
  email: string;
  paymentConfirmed: boolean;
  enrolledAt: string;
  completedAt: string | null;
  lessonsCompleted: number;
  lessonsTotal: number;
  progressPercent: number;
  quizzesSubmitted: number;
  quizzesTotal: number;
  assignmentsSubmitted: number;
  assignmentsTotal: number;
  capstoneSubmitted: boolean | null;
  currentWeek: number | null;
  nextLessonTitle: string | null;
  lastProgressAt: string | null;
  lastActiveAt: string | null;
  state: CourseProgressState;
}

export interface CourseProgressSummary {
  courseId: string;
  title: string;
  slug: string;
  status: string;
  totals: {
    enrolled: number;
    paid: number;
    notStarted: number;
    inProgress: number;
    stalled: number;
    completed: number;
    averageProgressPercent: number | null;
  };
  candidates: CandidateCourseProgress[];
}

// A sign-in from the public /zoom-attendees page (GET /api/admin/zoom-attendees).
export interface ZoomAttendee {
  id: string;
  name: string;
  email: string;
  dateAttended: string;
  status: string | null;
  phone: string | null;
  wantsUpdates: boolean;
  createdAt: string;
}

// A message on the /refer/me notice board (GET /api/referrals/notices, /api/admin/notices).
export interface AmbassadorNotice {
  id: string;
  title: string;
  body: string;
  linkUrl: string | null;
  linkLabel: string | null;
  expiresAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AmbassadorNoticeInput {
  title: string;
  body: string;
  linkUrl: string;
  linkLabel: string;
  expiresAt: string | null;
}

// Commission sales reps (2026-10-17), see backend salesRep.service.ts.
export type SalesRepSaleState =
  | "not_paid"
  | "deposit_only"
  | "refund_window"
  | "qualified"
  | "refunded"
  | "own_account"
  | "after_agreement";

export interface SalesRepSale {
  enrollmentId: string;
  studentId: string;
  studentName: string;
  studentEmail: string;
  courseTitle: string;
  courseFeeNgn: number;
  state: SalesRepSaleState;
  registeredAt: string;
  qualifiesAt: string | null;
  month: string | null;
  ratePercent: number | null;
  commissionNgn: number;
}

export interface SalesRepMonth {
  month: string;
  qualifiedSales: number;
  commissionNgn: number;
  bonusNgn: number;
}

export type SalesRepPaymentKind = "commission" | "allowance" | "other";

export interface SalesRepPayment {
  id: string;
  kind: SalesRepPaymentKind;
  amountNgn: number;
  paidOn: string;
  note: string | null;
}

export interface SalesRep {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  code: string;
  startedAt: string;
  endedAt: string | null;
  notes: string | null;
  active: boolean;
  ambassadorReferrals: number;
  counts: { students: number; depositOnly: number; inRefundWindow: number; qualified: number };
  earnedNgn: number;
  paidNgn: number;
  balanceNgn: number;
  upcomingNgn: number;
  allowancePaidNgn: number;
  otherPaidNgn: number;
}

export interface SalesRepDetail extends SalesRep {
  sales: SalesRepSale[];
  months: SalesRepMonth[];
  payments: SalesRepPayment[];
}

export interface SalesRepInput {
  name: string;
  email: string;
  phone: string;
  startedAt: string;
  endedAt: string;
  notes: string;
}

export interface SalesRepPaymentInput {
  kind: SalesRepPaymentKind;
  amountNgn: number;
  paidOn: string;
  note: string;
}
