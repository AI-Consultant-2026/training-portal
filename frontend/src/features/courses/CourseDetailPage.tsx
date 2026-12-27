import { useEffect, useState } from "react";
import ReactMarkdown from "react-markdown";
import { Link, useParams, useNavigate, useSearchParams } from "react-router-dom";
import remarkGfm from "remark-gfm";
import { fetchModuleAssignments } from "../../api/assignments.api";
import { fetchCapstoneForCourse } from "../../api/capstones.api";
import { fetchCourseProgress, fetchModulesForCourse } from "../../api/courses.api";
import { downloadAttendanceRecord, downloadCertificate } from "../../api/enrollments.api";
import { fetchModuleLessons } from "../../api/lessons.api";
import { fetchPaymentQuote, verifyFlutterwavePayment, verifyInstalmentPayment } from "../../api/payments.api";
import { formatPrice, gatewayName } from "../payments/checkout";
import { fetchModuleQuizzes } from "../../api/quizzes.api";
import { useAppDispatch, useAppSelector } from "../../app/hooks";
import { Alert } from "../../components/ui/Alert";
import { Button } from "../../components/ui/Button";
import { ProgressBar } from "../../components/ui/ProgressBar";
import { Spinner } from "../../components/ui/Spinner";
import { YouTubePlayer } from "../../components/ui/YouTubePlayer";
import {
  Assignment,
  Capstone,
  CourseModule,
  CourseProgress,
  Lesson,
  ModuleTaskStatus,
  PaymentQuote,
  Quiz,
} from "../../types/api";
import { DayTasksDialog } from "../lessons/DayTasksDialog";
import { trackPurchase } from "../../lib/analytics";
import { PaymentTrustStrip } from "../payments/PaymentTrustStrip";
import { fetchMyEnrollments } from "../enrollments/enrollmentsSlice";
import { fetchCourseBySlug } from "./coursesSlice";
import { COURSE_COVER_IMAGES } from "./courseCoverImages";

// Same heading/paragraph/list treatment as LessonDetailPage's markdown rendering, so a
// course's description (also authored as multi-paragraph markdown, see
// backend/src/seeders/data/curriculumUav.ts) reads as real paragraphs and headings
// instead of one unbroken block of text -- <p>{course.description}</p> used to render
// the raw markdown source as a single plain-text paragraph, collapsing every blank line.
const DESCRIPTION_MARKDOWN_COMPONENTS = {
  h2: (props: React.ComponentPropsWithoutRef<"h2">) => (
    <h2 className="mt-6 text-lg font-semibold text-gray-900" {...props} />
  ),
  h3: (props: React.ComponentPropsWithoutRef<"h3">) => (
    <h3 className="mt-5 text-base font-semibold text-gray-900" {...props} />
  ),
  p: (props: React.ComponentPropsWithoutRef<"p">) => <p className="mt-3 text-gray-700" {...props} />,
  ul: (props: React.ComponentPropsWithoutRef<"ul">) => (
    <ul className="mt-3 list-disc space-y-1 pl-5 text-gray-700" {...props} />
  ),
  ol: (props: React.ComponentPropsWithoutRef<"ol">) => (
    <ol className="mt-3 list-decimal space-y-1 pl-5 text-gray-700" {...props} />
  ),
};

interface ModuleContent {
  lessons: Lesson[];
  assignments: Assignment[];
  quizzes: Quiz[];
  loadError?: boolean;
}

interface IntroVideo {
  videoId: string;
  title: string;
  ctaText: string;
}

// Real, verified (oEmbed-checked), embeddable YouTube videos chosen to entice a
// prospective student into enrolling -- shown before the Enroll button, one per course,
// keyed by slug so adding another course's intro video is a one-line addition here.
const INTRO_VIDEOS: Record<string, IntroVideo> = {
  "cyber-security-fundamentals": {
    videoId: "j0f1A8jrgTc",
    title: "What Are Cybersecurity Fundamentals?",
    ctaText: "Enrol Now — Start Your Digital Skills Training",
  },
  "social-media-management-content": {
    videoId: "egyKxMm5tus",
    title: "Social Media Marketing for Beginners",
    ctaText: "Enrol Now — Start Your Digital Skills Training",
  },
  "digital-marketing": {
    videoId: "lHMCFlSVtNs",
    title: "Digital Marketing Explained: What It Is and Why It Matters in 2025",
    ctaText: "Enrol Now — Start Your Digital Skills Training",
  },
  "renewable-energy-digital-systems": {
    videoId: "FQXkMt0Zm1A",
    title: "How do solar plants work? | Solar plant explained",
    ctaText: "Enrol Now — Start Your Digital Skills Training",
  },
  "gis-and-drone-mapping": {
    videoId: "KOvgaZMer5U",
    title: "What is Drone Mapping? Beginner's Guide",
    ctaText: "Enrol Now — Start Your Digital Skills Training",
  },
  "hse-fundamentals": {
    videoId: "-PWrkFMZ48U",
    title: "Understanding HSE: Health, Safety, and Environment",
    ctaText: "Enrol Now — Start Your Digital Skills Training",
  },
  "ai-machine-learning-fundamentals": {
    videoId: "JPcx9qHzzgk",
    title: "AI for Everyone by Andrew Ng",
    ctaText: "Enrol Now — Start Your Digital Skills Training",
  },
  "data-analytics-business-intelligence": {
    videoId: "yZvFH7B6gKI",
    title: "What Is Data Analytics? An Introduction",
    ctaText: "Enrol Now — Start Your Digital Skills Training",
  },
};

export function CourseDetailPage() {
  const { slug } = useParams<{ slug: string }>();
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const { selectedCourse: course, status, error } = useAppSelector((state) => state.courses);
  const { items: enrollments, error: enrollError } = useAppSelector((state) => state.enrollments);
  const { user } = useAppSelector((state) => state.auth);
  const [modules, setModules] = useState<CourseModule[]>([]);
  const [moduleContent, setModuleContent] = useState<Record<string, ModuleContent>>({});
  const [courseProgress, setCourseProgress] = useState<CourseProgress | null>(null);
  const [capstone, setCapstone] = useState<Capstone | null>(null);
  const [paymentQuote, setPaymentQuote] = useState<PaymentQuote | null>(null);
  const [downloadingCertificate, setDownloadingCertificate] = useState(false);
  const [certificateError, setCertificateError] = useState(false);
  const [downloadingAttendance, setDownloadingAttendance] = useState(false);
  const [attendanceError, setAttendanceError] = useState(false);
  const [tasksDialog, setTasksDialog] = useState<{
    gate: Pick<ModuleTaskStatus, "quizzes" | "assignments">;
    dayNumber: number;
  } | null>(null);

  useEffect(() => {
    if (slug) {
      dispatch(fetchCourseBySlug(slug));
    }
  }, [dispatch, slug]);

  useEffect(() => {
    if (user) {
      dispatch(fetchMyEnrollments());
    }
  }, [dispatch, user]);

  useEffect(() => {
    if (course) {
      fetchModulesForCourse(course.id).then(setModules);
    }
  }, [course]);

  async function loadModuleContent(moduleId: string) {
    // Promise.allSettled, not Promise.all: one failed request (a transient network
    // blip, a slow cold start) must not silently blank out this week's whole content --
    // it previously did, since an unhandled rejection here just skipped the
    // setModuleContent call entirely, with no error and no way to recover short of a
    // full page reload hitting the same problem again.
    const [lessonsResult, assignmentsResult, quizzesResult] = await Promise.allSettled([
      fetchModuleLessons(moduleId),
      fetchModuleAssignments(moduleId),
      fetchModuleQuizzes(moduleId),
    ]);
    const loadError = [lessonsResult, assignmentsResult, quizzesResult].some(
      (r) => r.status === "rejected",
    );
    setModuleContent((prev) => ({
      ...prev,
      [moduleId]: {
        lessons: lessonsResult.status === "fulfilled" ? lessonsResult.value : [],
        assignments: assignmentsResult.status === "fulfilled" ? assignmentsResult.value : [],
        quizzes: quizzesResult.status === "fulfilled" ? quizzesResult.value : [],
        loadError,
      },
    }));
  }

  useEffect(() => {
    if (!user || modules.length === 0) return;
    modules.forEach((mod) => loadModuleContent(mod.id));
  }, [modules, user]);

  const myEnrollment = course ? enrollments.find((e) => e.courseId === course.id) : undefined;
  const isEnrolled = myEnrollment !== undefined;
  const isPaidInFull = !!myEnrollment?.paymentConfirmed;
  // Corporate courses (2026-11-12) are organised in modules, not days: no day gate between
  // lessons, and every quiz (the introductory and final assessments) open at any time
  // (2026-11-16; same rule as lesson.service.ts / quiz.service.ts).
  const isCorporate = course?.metadata?.corporate === true;
  // Final Assessment lock (owner, 2026-11-17): on every course the Final Assessment stays
  // disabled for students until the course's last lesson is completed (same rule as
  // lesson.service.ts's getFinalAssessmentLock). Unknown until the last module's lessons load.
  const lastLessonId = (() => {
    const ordered = [...modules].sort((a, b) => b.weekNumber - a.weekNumber || b.order - a.order);
    for (const mod of ordered) {
      const lessons = moduleContent[mod.id]?.lessons;
      if (!lessons) return null;
      if (lessons.length > 0) return lessons[lessons.length - 1].id;
    }
    return null;
  })();
  const finalAssessmentLocked =
    user?.role === "student" && !(lastLessonId && courseProgress?.completedLessonIds.includes(lastLessonId));
  // Instalments (2026-10-11): a deposit opens the first days (course order: week, then
  // module order -- the same rule as enrollment.service.ts's getDepositUnlockedModuleIds).
  const hasDepositOnly = !isPaidInFull && !!myEnrollment?.depositPaidAt;
  // Lead with the deposit (2026-10-12): "Start for ₦20,000" reads easier than the full fee.
  const depositOffer = !isPaidInFull && !hasDepositOnly && paymentQuote?.instalment?.enabled ? paymentQuote.instalment : null;
  const depositUnlockedIds = new Set(
    [...modules]
      .sort((a, b) => a.weekNumber - b.weekNumber || a.order - b.order)
      .slice(0, paymentQuote?.instalment?.unlockedDays ?? 2)
      .map((m) => m.id),
  );
  const hasModuleAccess = (moduleId: string) => isPaidInFull || (hasDepositOnly && depositUnlockedIds.has(moduleId));
  const [searchParams] = useSearchParams();
  const returnedFromPayment = searchParams.get("payment");

  // Free preview: the very first lesson of the course's first module (lowest
  // weekNumber) is open to every student before payment -- mirrors the backend
  // exemption in lesson.service.ts's getFreePreviewLesson().
  const firstModuleId =
    modules.length > 0
      ? modules.reduce((min, m) => (m.weekNumber < min.weekNumber ? m : min), modules[0]).id
      : undefined;

  const paystackReference = searchParams.get("reference");
  useEffect(() => {
    if (!paystackReference || !returnedFromPayment || user?.role !== "student") return;
    verifyInstalmentPayment(paystackReference)
      .then((result) => result.purchase && trackPurchase(paystackReference, result.purchase, "student"))
      .catch(() => undefined)
      .finally(() => dispatch(fetchMyEnrollments()));
  }, [paystackReference, returnedFromPayment, user, dispatch]);

  // Flutterwave (Ghana, Kenya, South Africa) returns with ?transaction_id=..., or with
  // ?status=cancelled and no transaction when the payer backs out.
  const flutterwaveTransaction = searchParams.get("transaction_id");
  const paymentCancelled = searchParams.get("status") === "cancelled";
  useEffect(() => {
    if (!flutterwaveTransaction || !returnedFromPayment || user?.role !== "student") return;
    verifyFlutterwavePayment(flutterwaveTransaction)
      .then((result) => result.purchase && trackPurchase(`flw-${flutterwaveTransaction}`, result.purchase, "student"))
      .catch(() => undefined)
      .finally(() => dispatch(fetchMyEnrollments()));
  }, [flutterwaveTransaction, returnedFromPayment, user, dispatch]);
  const money = (n: number) => formatPrice(paymentQuote?.checkout, n);

  useEffect(() => {
    if (!returnedFromPayment || !user) return;
    const timers = [5, 15, 30, 60].map((sec) => window.setTimeout(() => dispatch(fetchMyEnrollments()), sec * 1000));
    return () => timers.forEach((t) => window.clearTimeout(t));
  }, [returnedFromPayment, user, dispatch]);

  useEffect(() => {
    if (course && user?.role === "student") {
      fetchPaymentQuote(course.id).then(setPaymentQuote).catch(() => setPaymentQuote(null));
    }
  }, [course, user]);

  // Enroll doesn't enrol on its own: it opens the payment page (card, on Paystack, in
  // Naira), and the enrolment is created when the student heads off to pay (see
  // payment.service.ts). Also the target for clicking a locked lesson, since payment is
  // what unlocks it.
  function goToPayment() {
    if (!course) return;
    navigate(`/courses/${course.slug}/pay/card`);
  }

  useEffect(() => {
    if (course && user?.role === "student" && isEnrolled) {
      fetchCourseProgress(course.id).then(setCourseProgress);
    }
  }, [course, user, isEnrolled]);

  // Course-level, not per-module -- deliberately a separate effect rather than folded
  // into the per-module Promise.all above.
  useEffect(() => {
    if (course && user) {
      fetchCapstoneForCourse(course.id).then(setCapstone);
    }
  }, [course, user]);

  async function handleDownloadCertificate() {
    if (!course || !myEnrollment) return;
    setCertificateError(false);
    setDownloadingCertificate(true);
    try {
      await downloadCertificate(myEnrollment.id, course.title);
    } catch {
      setCertificateError(true);
    } finally {
      setDownloadingCertificate(false);
    }
  }

  async function handleDownloadAttendanceRecord() {
    if (!course || !myEnrollment) return;
    setAttendanceError(false);
    setDownloadingAttendance(true);
    try {
      await downloadAttendanceRecord(myEnrollment.id, course.title);
    } catch {
      setAttendanceError(true);
    } finally {
      setDownloadingAttendance(false);
    }
  }

  if (status === "failed") {
    return (
      <div className="mx-auto max-w-3xl px-6 py-10">
        <Alert message={error ?? "Could not load course"} />
      </div>
    );
  }

  if (status === "loading" || !course) {
    return (
      <div className="flex justify-center py-16">
        <Spinner />
      </div>
    );
  }

  const coverImage = COURSE_COVER_IMAGES[course.slug];

  return (
    <div className="mx-auto max-w-3xl px-6 py-10">
      {coverImage && (
        <img
          src={coverImage}
          alt=""
          className="mb-6 h-40 w-full rounded-lg border border-gray-200 object-cover sm:h-48"
        />
      )}
      <h1 className="text-2xl font-semibold text-gray-900">{course.title}</h1>
      <p className="mt-2 text-sm text-gray-500">
        {course.level} &middot; {course.durationWeeks} {course.metadata?.corporate ? "modules" : "days"}
      </p>
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={DESCRIPTION_MARKDOWN_COMPONENTS}>
        {course.description}
      </ReactMarkdown>

      {user?.role === "student" && (
        <div className="mt-6">
          {INTRO_VIDEOS[course.slug] && (
            <div className="mb-4">
              <YouTubePlayer
                videoId={INTRO_VIDEOS[course.slug].videoId}
                videoUrl={`https://www.youtube.com/watch?v=${INTRO_VIDEOS[course.slug].videoId}`}
                title={INTRO_VIDEOS[course.slug].title}
              />
              <p className="mt-3 text-center text-base font-semibold text-gray-900">
                {INTRO_VIDEOS[course.slug].ctaText}
              </p>
            </div>
          )}
          {enrollError && <Alert message={enrollError} />}
          {returnedFromPayment && paymentCancelled && !isPaidInFull && (
            <div className="mb-3">
              <Alert variant="info" message="Your payment was cancelled and you haven't been charged. You can try again whenever you're ready." />
            </div>
          )}
          {returnedFromPayment && !paymentCancelled && !isPaidInFull && !(returnedFromPayment === "deposit" && hasDepositOnly) && (
            <div className="mb-3">
              <Alert
                variant="success"
                message={`Thanks! Your payment is being confirmed with ${gatewayName(paymentQuote?.checkout)}. This usually takes a minute, and this page will update by itself.`}
              />
            </div>
          )}
          <div className="flex flex-wrap items-center gap-3">
            {!(isEnrolled && depositOffer) && (
              <Button onClick={goToPayment} disabled={isEnrolled}>
                {!isEnrolled
                  ? depositOffer
                    ? <>Start for {money(depositOffer.depositNgn)}</>
                    : "Enroll"
                  : isPaidInFull
                    ? "Already Enrolled"
                    : hasDepositOnly
                      ? "Deposit paid"
                      : "Payment pending"}
              </Button>
            )}
            {isEnrolled && !isPaidInFull && paymentQuote && (
              <Button variant={hasDepositOnly ? "secondary" : "primary"} onClick={goToPayment}>
                {hasDepositOnly && paymentQuote.instalment
                  ? paymentQuote.instalment.parts
                    ? <>Pay next {money(paymentQuote.instalment.parts.partNgn)}</>
                    : <>Pay balance &ndash; {money(paymentQuote.instalment.balanceNgn)}</>
                  : depositOffer
                    ? <>Start for {money(depositOffer.depositNgn)}</>
                    : <>Pay for course &ndash; {money(paymentQuote.baseAmountNgn)}</>}
              </Button>
            )}
            {(isPaidInFull || hasDepositOnly) && myEnrollment?.nextLessonId && (
              <Link
                to={`/lessons/${myEnrollment.nextLessonId}`}
                className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
              >
                Resume course
              </Link>
            )}
            {isEnrolled && myEnrollment?.status === "completed" && !myEnrollment.certificateAvailable && (
              <span className="self-center text-sm text-amber-700">
                Pass the final assessment to unlock your certificate.
              </span>
            )}
            {isEnrolled && myEnrollment?.status === "completed" && myEnrollment.certificateAvailable && (
              <button
                type="button"
                onClick={handleDownloadCertificate}
                disabled={downloadingCertificate}
                className="rounded-md bg-amber-100 px-4 py-2 text-sm font-medium text-amber-700 hover:bg-amber-200 disabled:opacity-60"
              >
                {downloadingCertificate ? "Preparing..." : "Download certificate"}
              </button>
            )}
            {isEnrolled && myEnrollment?.paymentConfirmed && (
              <button
                type="button"
                onClick={handleDownloadAttendanceRecord}
                disabled={downloadingAttendance}
                className="rounded-md bg-gray-100 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-200 disabled:opacity-60"
              >
                {downloadingAttendance ? "Preparing..." : "Download attendance record"}
              </button>
            )}
          </div>
          {!isPaidInFull && paymentQuote?.instalment?.enabled && (
            <p className="mt-2 text-sm text-gray-600">
              {hasDepositOnly
                ? paymentQuote.instalment.parts
                  ? <>Days 1&ndash;{paymentQuote.instalment.unlockedDays} are open. Pay {money(paymentQuote.instalment.parts.partNgn)} at a time to open the next days, or the remaining {money(paymentQuote.instalment.balanceNgn)} in one go.</>
                  : <>Days 1&ndash;{paymentQuote.instalment.unlockedDays} are open. Pay the balance to unlock the rest of the course, the capstone and your certificate.</>
                : <>Start with {money(paymentQuote.instalment.depositNgn)} to unlock Days 1&ndash;{paymentQuote.instalment.unlockedDays} straight away and pay the balance later{paymentQuote.instalment.parts ? <>, {money(paymentQuote.instalment.parts.partNgn)} at a time if you like</> : null}, or pay {money(paymentQuote.baseAmountNgn)} in full. Same total price, no extra fees.</>}
            </p>
          )}
          {!isPaidInFull && paymentQuote && <PaymentTrustStrip courseSlug={course.slug} checkout={paymentQuote.checkout} className="mt-4" />}
          {certificateError && (
            <p className="mt-2 text-sm text-red-600">Could not download the certificate.</p>
          )}
          {attendanceError && (
            <p className="mt-2 text-sm text-red-600">Could not download the attendance record.</p>
          )}
        </div>
      )}

      {courseProgress && (
        <div className="mt-6">
          <ProgressBar percent={courseProgress.progressPercent} />
          <p className="mt-1 text-sm text-gray-500">
            {courseProgress.completedLessons} of {courseProgress.totalLessons} lessons complete (
            {courseProgress.progressPercent}%)
          </p>
        </div>
      )}

      <h2 className="mt-8 text-lg font-semibold text-gray-900">Modules</h2>
      <ul className="mt-3 flex flex-col gap-2">
        {modules.map((mod) => {
          const content = moduleContent[mod.id];
          // This day's quiz + assignment status, for the day gate. Admin-disabled
          // quizzes can't be taken, so they don't count (same rule as the backend).
          const dayTasks =
            content && courseProgress
              ? (() => {
                  // The Final Assessment sits in the last day but isn't a day task
                  // (same rule as lesson.service.ts's getModuleTaskStatus).
                  const quizzes = content.quizzes
                    .filter((q) => q.isEnabled && q.title !== "Final Assessment")
                    .map((q) => ({
                      id: q.id,
                      title: q.title,
                      completed: courseProgress.submittedQuizIds.includes(q.id),
                    }));
                  const assignments = content.assignments.map((a) => ({
                    id: a.id,
                    title: a.title,
                    completed: courseProgress.submittedAssignmentIds.includes(a.id),
                  }));
                  return {
                    quizzes,
                    assignments,
                    complete: [...quizzes, ...assignments].every((t) => t.completed),
                  };
                })()
              : null;
          const renderLesson = (lesson: Lesson, index: number) => {
              // Disabled by default: lessons only open once an admin has confirmed
              // payment for this student's enrollment -- enrolling alone isn't
              // enough. Only gates students -- instructors/admins aren't enrollees
              // and should always be able to review content. Every course's very
              // first lesson is a free preview, open before payment.
              const isCourseFirstLesson = mod.id === firstModuleId && content.lessons[0]?.id === lesson.id;
              const isFreePreview =
                isCourseFirstLesson && user?.role === "student" && !hasModuleAccess(mod.id);
              const isLocked =
                user?.role === "student" && !hasModuleAccess(mod.id) && !isCourseFirstLesson;
              const isCompleted = courseProgress?.completedLessonIds.includes(lesson.id);
              // Day gate: after the day's first lesson, the rest wait for that day's
              // quiz and assignment (lesson.service.ts's getLessonTaskGate). A lesson
              // already completed stays open.
              const isTaskLocked =
                !isCorporate &&
                user?.role === "student" &&
                hasModuleAccess(mod.id) &&
                index > 0 &&
                !isCompleted &&
                dayTasks !== null &&
                !dayTasks.complete;

              if (isLocked) {
                return (
                  <button
                    key={lesson.id}
                    type="button"
                    onClick={goToPayment}
                    className="text-sm font-medium text-gray-400 hover:text-gray-600"
                    title={
                      hasDepositOnly
                        ? "Make your next payment to unlock this day"
                        : "This lesson unlocks once your payment has been confirmed"
                    }
                  >
                    Lesson: {lesson.title} (locked)
                  </button>
                );
              }
              if (isTaskLocked) {
                return (
                  <button
                    key={lesson.id}
                    type="button"
                    onClick={() => setTasksDialog({ gate: dayTasks!, dayNumber: mod.weekNumber })}
                    className="text-sm font-medium text-gray-400 hover:text-gray-600"
                    title="Complete this day's quiz and assignment to unlock this lesson"
                  >
                    Lesson: {lesson.title} (locked)
                  </button>
                );
              }
              return (
                <Link
                  key={lesson.id}
                  to={`/lessons/${lesson.id}`}
                  className="text-sm font-medium text-blue-600 hover:underline"
                >
                  Lesson: {lesson.title}
                  {isFreePreview && (
                    <span className="ml-1 rounded bg-green-100 px-1.5 py-0.5 text-xs font-semibold text-green-800">
                      Free preview
                    </span>
                  )}
                  {isCompleted && <span className="ml-1 text-green-700">(completed)</span>}
                </Link>
              );
          };
          return (
            <li key={mod.id} className="rounded-md border border-gray-200 bg-white p-3">
              <span className="text-xs font-medium uppercase text-gray-400">
                {isCorporate ? "Module" : "Day"} {mod.weekNumber}
              </span>
              <p className="font-medium text-gray-900">{mod.title}</p>
              <p className="text-sm text-gray-600">{mod.description}</p>

              {content &&
                (content.lessons.length > 0 ||
                  content.assignments.length > 0 ||
                  content.quizzes.length > 0) && (
                <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 border-t border-gray-100 pt-3">
                  {(isCorporate ? content.lessons : content.lessons.slice(0, 1)).map((lesson, i) =>
                    renderLesson(lesson, i),
                  )}
                  {[...content.quizzes]
                    // Corporate: the unscored introductory assessment comes first.
                    .sort((a, b) => (isCorporate ? Number(a.passingScore > 0) - Number(b.passingScore > 0) : 0))
                    .map((q) => {
                    // Admin-disabled takes precedence over everything else -- an instructor
                    // pulled this quiz from availability, which is a different, stronger
                    // gate than the lesson-completion lock below and applies to every role,
                    // not just students (see quiz.service.ts's start()).
                    if (!q.isEnabled) {
                      return (
                        <span
                          key={q.id}
                          className="text-sm font-medium text-gray-400"
                          title="This quiz is not available right now"
                        >
                          Quiz: {q.title} (unavailable)
                        </span>
                      );
                    }
                    // Disabled by default: a quiz unlocks once the first lesson of its
                    // day is completed (the rest of the day's lessons then wait for it --
                    // see quiz.service.ts's start()). Only gates students --
                    // instructors/admins can't start a quiz attempt anyway
                    // (authorize("student") on the backend), so there's nothing to lock.
                    const firstLessonCompleted =
                      content.lessons.length === 0 ||
                      !!courseProgress?.completedLessonIds.includes(content.lessons[0].id);
                    // Corporate courses (2026-11-16): every quiz is open at any time.
                    const quizUnlocked = isCorporate || firstLessonCompleted;
                    const isLocked = user?.role === "student" && !quizUnlocked;
                    const isSubmitted = courseProgress?.submittedQuizIds.includes(q.id);

                    if (q.title === "Final Assessment" && finalAssessmentLocked) {
                      return (
                        <span
                          key={q.id}
                          className="text-sm font-medium text-gray-400"
                          title="Complete the last lesson of the course to unlock the Final Assessment"
                        >
                          Quiz: {q.title} (locked until you complete the last lesson)
                        </span>
                      );
                    }
                    if (isLocked) {
                      return (
                        <span
                          key={q.id}
                          className="text-sm font-medium text-gray-400"
                          title="Complete this day's first lesson to unlock the quiz"
                        >
                          Quiz: {q.title} (locked)
                        </span>
                      );
                    }
                    return (
                      <Link
                        key={q.id}
                        to={`/quizzes/${q.id}`}
                        className="text-sm font-medium text-blue-600 hover:underline"
                      >
                        Quiz: {q.title}
                        {isSubmitted && <span className="ml-1 text-green-700">(submitted)</span>}
                      </Link>
                    );
                  })}
                  {content.assignments.map((a) => {
                    const isLocked = user?.role === "student" && !hasModuleAccess(mod.id);
                    if (isLocked) {
                      return (
                        <span
                          key={a.id}
                          className="text-sm font-medium text-gray-400"
                          title="This assignment unlocks once your payment has been confirmed"
                        >
                          Assignment: {a.title} (locked)
                        </span>
                      );
                    }
                    return (
                      <Link
                        key={a.id}
                        to={`/assignments/${a.id}`}
                        className="text-sm font-medium text-blue-600 hover:underline"
                      >
                        Assignment: {a.title}
                        {courseProgress?.submittedAssignmentIds.includes(a.id) && (
                          <span className="ml-1 text-green-700">(submitted)</span>
                        )}
                      </Link>
                    );
                  })}
                  {!isCorporate && content.lessons.slice(1).map((lesson, i) => renderLesson(lesson, i + 1))}
                </div>
              )}

              {content?.loadError && (
                <div className="mt-3 border-t border-gray-100 pt-3">
                  <Alert variant="error" message="Couldn't load this day's lessons, assignment, or quiz." />
                  <button
                    type="button"
                    onClick={() => loadModuleContent(mod.id)}
                    className="mt-1 text-sm font-medium text-blue-600 hover:underline"
                  >
                    Retry
                  </button>
                </div>
              )}
            </li>
          );
        })}
      </ul>

      {capstone && (
        <div className="mt-8 rounded-lg border border-gray-200 bg-white p-4">
          <span className="text-xs font-medium uppercase text-gray-400">Capstone project</span>
          <p className="mt-1 font-medium text-gray-900">{capstone.title}</p>
          {capstone.description && (
            <p className="mt-1 line-clamp-3 text-sm text-gray-600">{capstone.description}</p>
          )}
          <Link
            to={`/capstones/${capstone.id}`}
            className="mt-2 inline-block text-sm font-medium text-blue-600 hover:underline"
          >
            View capstone
          </Link>
          {user?.role === "student" && hasDepositOnly && (
            <p className="mt-1 text-sm text-gray-500">You can submit your capstone once the balance is paid.</p>
          )}
        </div>
      )}

      {tasksDialog && (
        <DayTasksDialog
          gate={tasksDialog.gate}
          dayNumber={tasksDialog.dayNumber}
          onClose={() => setTasksDialog(null)}
        />
      )}
    </div>
  );
}
