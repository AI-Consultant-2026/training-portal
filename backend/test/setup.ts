import { sequelize } from "../src/models";
import { emailAdapter, MemoryEmailAdapter } from "../src/utils/email";

afterEach(async () => {
  (emailAdapter as MemoryEmailAdapter).clear();

  const tables = [
    "email_campaign_recipients",
    "email_campaigns",
    "email_unsubscribes",
    "zoom_attendees",
    "waitlist_signups",
    "ambassador_notices",
    "discount_codes",
    "corporate_referral_events",
    "corporate_referral_commissions",
    "corporate_referral_payments",
    "corporate_referrals",
    "corporate_referral_partners",
    "corporate_orders",
    "corporate_members",
    "corporate_seats",
    "corporate_clients",
    "sales_rep_payments",
    "sales_rep_students",
    "sales_reps",
    "leads",
    "course_feedback",
    "partners",
    "referrals",
    "refresh_tokens",
    "progress_tracking",
    "video_checkpoint_answers",
    "video_checkpoints",
    "capstone_submissions",
    "capstones",
    "quiz_responses",
    "quiz_attempts",
    "quiz_answers",
    "quiz_questions",
    "quizzes",
    "assignment_submissions",
    "assignments",
    "payments",
    "enrollments",
    "lessons",
    "modules",
    "courses",
    "users",
  ];
  await sequelize.query(`TRUNCATE TABLE ${tables.join(", ")} RESTART IDENTITY CASCADE`);
});

afterAll(async () => {
  await sequelize.close();
});
