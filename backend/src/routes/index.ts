import { Router } from "express";
import { createHumanCheck } from "../utils/humanCheck";
import { adminRouter } from "./admin.routes";
import { assignmentsRouter } from "./assignments.routes";
import { assignmentSubmissionsRouter } from "./assignmentSubmissions.routes";
import { authRouter } from "./auth.routes";
import { capstonesRouter } from "./capstones.routes";
import { capstoneSubmissionsRouter } from "./capstoneSubmissions.routes";
import { countriesRouter } from "./countries.routes";
import { coursesRouter } from "./courses.routes";
import { corporateRouter } from "./corporate.routes";
import { adminCorporateReferralRouter, corporateReferralRouter } from "./corporateReferral.routes";
import { enrollmentsRouter } from "./enrollments.routes";
import { healthRouter } from "./health.routes";
import { instructorRouter } from "./instructor.routes";
import { leadsRouter } from "./leads.routes";
import { waitlistRouter } from "./waitlist.routes";
import { emailPreferencesRouter } from "./emailPreferences.routes";
import { lessonsRouter } from "./lessons.routes";
import { modulesRouter } from "./modules.routes";
import { paymentsRouter } from "./payments.routes";
import { quizAttemptsRouter } from "./quizAttempts.routes";
import { quizzesRouter } from "./quizzes.routes";
import { referralsRouter } from "./referrals.routes";
import { sponsorRouter } from "./sponsor.routes";
import { supportRouter } from "./support.routes";
import * as feedbackController from "../controllers/feedback.controller";
import { usersRouter } from "./users.routes";
import { zoomAttendeesRouter } from "./zoomAttendees.routes";

export const apiRouter = Router();

// Human-check question for the public forms (2026-11-26). Never cached.
apiRouter.get("/human-check", (req, res) => {
  res.set("Cache-Control", "no-store");
  res.json(createHumanCheck());
});

apiRouter.use("/health", healthRouter);
apiRouter.use("/auth", authRouter);
apiRouter.use("/users", usersRouter);
apiRouter.use("/countries", countriesRouter);
apiRouter.use("/courses", coursesRouter);
apiRouter.use("/modules", modulesRouter);
apiRouter.use("/lessons", lessonsRouter);
apiRouter.use("/enrollments", enrollmentsRouter);
apiRouter.use("/payments", paymentsRouter);
apiRouter.use("/sponsor", sponsorRouter);
apiRouter.use("/corporate", corporateRouter);
apiRouter.use("/assignments", assignmentsRouter);
apiRouter.use("/assignment-submissions", assignmentSubmissionsRouter);
apiRouter.use("/instructor", instructorRouter);
// Mounted before /admin so its own authenticate/authorize chain handles it.
apiRouter.use("/admin/corporate-referrals", adminCorporateReferralRouter);
apiRouter.use("/admin", adminRouter);
apiRouter.use("/quizzes", quizzesRouter);
apiRouter.use("/quiz-attempts", quizAttemptsRouter);
apiRouter.use("/capstones", capstonesRouter);
apiRouter.use("/capstone-submissions", capstoneSubmissionsRouter);
apiRouter.use("/leads", leadsRouter);
apiRouter.use("/waitlist", waitlistRouter);
apiRouter.use("/email", emailPreferencesRouter);
apiRouter.use("/referrals", referralsRouter);
apiRouter.use("/corporate-referrals", corporateReferralRouter);
apiRouter.use("/support", supportRouter);
apiRouter.use("/zoom-attendees", zoomAttendeesRouter);
// Public: approved learner testimonials for the marketing pages (2026-09-25).
apiRouter.get("/testimonials", feedbackController.listPublic);
