import { Suspense } from "react";
import { Navigate, Route, Routes, useParams } from "react-router-dom";
import { ProtectedRoute } from "../components/layout/ProtectedRoute";
import { RoleRoute } from "../components/layout/RoleRoute";
import { Spinner } from "../components/ui/Spinner";
import { lazyImport } from "./lazyImport";

// Every page is lazy-loaded (route-based code splitting): the initial bundle ships the
// app shell (nav, auth bootstrap, router) but not the code for any individual page --
// including admin/instructor-only pages that most visitors never load at all. Suspense
// below shows the same spinner ProtectedRoute already uses while a route's chunk loads.
const AdminCandidatesPage = lazyImport(() => import("../features/admin/AdminCandidatesPage"), "AdminCandidatesPage");
const AdminCourseProgressPage = lazyImport(
  () => import("../features/admin/AdminCourseProgressPage"),
  "AdminCourseProgressPage",
);
const AdminNoticesPage = lazyImport(() => import("../features/admin/AdminNoticesPage"), "AdminNoticesPage");
const AdminDiscountCodesPage = lazyImport(
  () => import("../features/admin/AdminDiscountCodesPage"),
  "AdminDiscountCodesPage",
);
const AdminSalesRepsPage = lazyImport(() => import("../features/admin/AdminSalesRepsPage"), "AdminSalesRepsPage");
const AdminZoomAttendeesPage = lazyImport(
  () => import("../features/admin/AdminZoomAttendeesPage"),
  "AdminZoomAttendeesPage",
);
const AdminCapstonesPage = lazyImport(() => import("../features/admin/AdminCapstonesPage"), "AdminCapstonesPage");
const AdminDashboardPage = lazyImport(() => import("../features/admin/AdminDashboardPage"), "AdminDashboardPage");
const EmailClientPage = lazyImport(() => import("../features/admin/EmailClientPage"), "EmailClientPage");
const AssignmentDetailPage = lazyImport(
  () => import("../features/assignments/AssignmentDetailPage"),
  "AssignmentDetailPage",
);
const GradeSubmissionPage = lazyImport(
  () => import("../features/assignments/GradeSubmissionPage"),
  "GradeSubmissionPage",
);
const InstructorGradingQueuePage = lazyImport(
  () => import("../features/assignments/InstructorGradingQueuePage"),
  "InstructorGradingQueuePage",
);
const ForgotPasswordPage = lazyImport(() => import("../features/auth/ForgotPasswordPage"), "ForgotPasswordPage");
const LoginPage = lazyImport(() => import("../features/auth/LoginPage"), "LoginPage");
const RegisterPage = lazyImport(() => import("../features/auth/RegisterPage"), "RegisterPage");
const ResetPasswordPage = lazyImport(() => import("../features/auth/ResetPasswordPage"), "ResetPasswordPage");
const VerifyEmailPage = lazyImport(() => import("../features/auth/VerifyEmailPage"), "VerifyEmailPage");
const CapstoneDetailPage = lazyImport(() => import("../features/capstones/CapstoneDetailPage"), "CapstoneDetailPage");
const CapstoneGradingQueuePage = lazyImport(
  () => import("../features/capstones/CapstoneGradingQueuePage"),
  "CapstoneGradingQueuePage",
);
const GradeCapstoneSubmissionPage = lazyImport(
  () => import("../features/capstones/GradeCapstoneSubmissionPage"),
  "GradeCapstoneSubmissionPage",
);
const CourseDetailPage = lazyImport(() => import("../features/courses/CourseDetailPage"), "CourseDetailPage");
const CourseListPage = lazyImport(() => import("../features/courses/CourseListPage"), "CourseListPage");
const StudentDashboardPage = lazyImport(
  () => import("../features/dashboard/StudentDashboardPage"),
  "StudentDashboardPage",
);
const LessonDetailPage = lazyImport(() => import("../features/lessons/LessonDetailPage"), "LessonDetailPage");
const PreviewLessonPage = lazyImport(() => import("../features/lessons/PreviewLessonPage"), "PreviewLessonPage");
const CardPaymentPage = lazyImport(() => import("../features/payments/CardPaymentPage"), "CardPaymentPage");
const SponsorPage = lazyImport(() => import("../features/payments/SponsorPage"), "SponsorPage");
const GradeQuizAttemptPage = lazyImport(
  () => import("../features/quizzes/GradeQuizAttemptPage"),
  "GradeQuizAttemptPage",
);
const QuizGradingQueuePage = lazyImport(
  () => import("../features/quizzes/QuizGradingQueuePage"),
  "QuizGradingQueuePage",
);
const QuizResultsPage = lazyImport(() => import("../features/quizzes/QuizResultsPage"), "QuizResultsPage");
const QuizTakingPage = lazyImport(() => import("../features/quizzes/QuizTakingPage"), "QuizTakingPage");
const PartnerPipelinePage = lazyImport(
  () => import("../features/admin/PartnerPipelinePage"),
  "PartnerPipelinePage",
);
const CompanyJoinPage = lazyImport(() => import("../features/corporate/CompanyJoinPage"), "CompanyJoinPage");
const CompanyPage = lazyImport(() => import("../features/corporate/CompanyPage"), "CompanyPage");
const AdminCorporateClientsPage = lazyImport(
  () => import("../features/admin/AdminCorporateClientsPage"),
  "AdminCorporateClientsPage",
);
const AdminCorporateOrdersPage = lazyImport(
  () => import("../features/admin/AdminCorporateOrdersPage"),
  "AdminCorporateOrdersPage",
);
const AdminUniversityDiscountsPage = lazyImport(
  () => import("../features/admin/AdminUniversityDiscountsPage"),
  "AdminUniversityDiscountsPage",
);
const ReferralPage = lazyImport(() => import("../features/referrals/ReferralPage"), "ReferralPage");
// Corporate Training Referral Programme (2026-12-06).
const PartnerRegisterPage = lazyImport(
  () => import("../features/corporateReferrals/PartnerRegisterPage"),
  "PartnerRegisterPage",
);
const PartnerDashboardPage = lazyImport(
  () => import("../features/corporateReferrals/PartnerDashboardPage"),
  "PartnerDashboardPage",
);
const AdminCorporateReferralsPage = lazyImport(
  () => import("../features/admin/AdminCorporateReferralsPage"),
  "AdminCorporateReferralsPage",
);
const AdminReferralsPage = lazyImport(
  () => import("../features/admin/AdminReferralsPage"),
  "AdminReferralsPage",
);

function NotFound() {
  return <div className="mx-auto max-w-3xl px-6 py-16 text-center text-gray-600">Page not found.</div>;
}

function RouteFallback() {
  return (
    <div className="flex justify-center py-16">
      <Spinner />
    </div>
  );
}

// Bank transfer was retired (card on Paystack is the only way to pay); old links to its
// page, e.g. in emails already sent, land on the card page instead of a 404.
function OldPaymentLinkRedirect() {
  const { slug } = useParams<{ slug: string }>();
  return <Navigate to={`/courses/${slug}/pay/card`} replace />;
}

export function AppRouter() {
  return (
    <Suspense fallback={<RouteFallback />}>
      <Routes>
        <Route path="/" element={<Navigate to="/courses" replace />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        <Route path="/reset-password" element={<ResetPasswordPage />} />
        <Route path="/verify-email" element={<VerifyEmailPage />} />
        {/* Public free first lesson ("Try Day 1 free"), no login needed. */}
        <Route path="/preview/:slug" element={<PreviewLessonPage />} />
        <Route path="/sponsor/:token" element={<SponsorPage />} />
        {/* Corporate staff portal: a company's staff sign-up link (public). */}
        <Route path="/company/join/:code" element={<CompanyJoinPage />} />
        {/* University places (2026-11-15): the same page, for a university's students. */}
        <Route path="/university/join/:code" element={<CompanyJoinPage />} />
        <Route path="/partners/register" element={<PartnerRegisterPage />} />
        <Route element={<ProtectedRoute />}>
          <Route path="/courses" element={<CourseListPage />} />
          <Route path="/courses/:slug" element={<CourseDetailPage />} />
          <Route path="/courses/:slug/pay/card" element={<CardPaymentPage />} />
          <Route path="/courses/:slug/pay/bank-transfer" element={<OldPaymentLinkRedirect />} />
          <Route path="/lessons/:id" element={<LessonDetailPage />} />
          <Route path="/dashboard" element={<StudentDashboardPage />} />
          <Route path="/company" element={<CompanyPage />} />
          <Route path="/university" element={<CompanyPage />} />
          {/* Students' own referral code + stats. The public Refer & Earn page at /refer is
              served by the backend (a static marketing page); in-app links that still point at
              /refer land here instead of doing a full page load. */}
          <Route path="/refer/me" element={<ReferralPage />} />
          <Route path="/partner" element={<PartnerDashboardPage />} />
          <Route path="/refer" element={<Navigate to="/refer/me" replace />} />
          <Route path="/assignments/:id" element={<AssignmentDetailPage />} />
          <Route path="/capstones/:id" element={<CapstoneDetailPage />} />
          <Route path="/quizzes/:id" element={<QuizTakingPage />} />
          <Route path="/quizzes/:id/attempts" element={<QuizResultsPage />} />
          <Route element={<RoleRoute allowedRoles={["instructor", "admin"]} />}>
            <Route path="/instructor/grading" element={<InstructorGradingQueuePage />} />
            <Route path="/instructor/submissions/:id/grade" element={<GradeSubmissionPage />} />
            <Route path="/instructor/quiz-grading" element={<QuizGradingQueuePage />} />
            <Route
              path="/instructor/quizzes/:quizId/attempts/:attemptId/grade"
              element={<GradeQuizAttemptPage />}
            />
            <Route path="/instructor/capstone-grading" element={<CapstoneGradingQueuePage />} />
            <Route
              path="/instructor/capstone-submissions/:id/grade"
              element={<GradeCapstoneSubmissionPage />}
            />
          </Route>
          <Route element={<RoleRoute allowedRoles={["admin"]} />}>
            <Route path="/admin" element={<AdminDashboardPage />} />
            <Route path="/admin/candidates" element={<AdminCandidatesPage />} />
            <Route path="/admin/course-progress" element={<AdminCourseProgressPage />} />
            <Route path="/admin/zoom-attendees" element={<AdminZoomAttendeesPage />} />
            <Route path="/admin/notices" element={<AdminNoticesPage />} />
            <Route path="/admin/discount-codes" element={<AdminDiscountCodesPage />} />
            <Route path="/admin/sales-reps" element={<AdminSalesRepsPage />} />
            <Route path="/admin/capstones" element={<AdminCapstonesPage />} />
            <Route path="/admin/partner-pipeline" element={<PartnerPipelinePage />} />
            <Route path="/admin/email-client" element={<EmailClientPage />} />
            <Route path="/admin/referrals" element={<AdminReferralsPage />} />
            <Route path="/admin/corporate-clients" element={<AdminCorporateClientsPage />} />
            <Route path="/admin/corporate-orders" element={<AdminCorporateOrdersPage />} />
            <Route path="/admin/corporate-referrals" element={<AdminCorporateReferralsPage />} />
            <Route path="/admin/university-discounts" element={<AdminUniversityDiscountsPage />} />
          </Route>
        </Route>
        <Route path="*" element={<NotFound />} />
      </Routes>
    </Suspense>
  );
}
