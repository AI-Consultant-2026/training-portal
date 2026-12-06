import { Sequelize } from "sequelize";
import { Assignment, initAssignmentModel } from "./assignment.model";
import { AssignmentSubmission, initAssignmentSubmissionModel } from "./assignmentSubmission.model";
import { Capstone, initCapstoneModel } from "./capstone.model";
import { CapstoneSubmission, initCapstoneSubmissionModel } from "./capstoneSubmission.model";
import { Course, initCourseModel } from "./course.model";
import { CourseFeedback, initCourseFeedbackModel } from "./courseFeedback.model";
import { CourseModule, initCourseModuleModel } from "./module.model";
import { EmailCampaign, initEmailCampaignModel } from "./emailCampaign.model";
import { EmailCampaignAttachment, initEmailCampaignAttachmentModel } from "./emailCampaignAttachment.model";
import { EmailCampaignRecipient, initEmailCampaignRecipientModel } from "./emailCampaignRecipient.model";
import { EmailUnsubscribe, initEmailUnsubscribeModel } from "./emailUnsubscribe.model";
import { Enrollment, initEnrollmentModel } from "./enrollment.model";
import { Lead, initLeadModel } from "./lead.model";
import { Lesson, initLessonModel } from "./lesson.model";
import { Partner, initPartnerModel } from "./partner.model";
import { Payment, initPaymentModel } from "./payment.model";
import { ProgressTracking, initProgressTrackingModel } from "./progressTracking.model";
import { Referral, initReferralModel } from "./referral.model";
import { ReferralPayout, initReferralPayoutModel } from "./referralPayout.model";
import { Quiz, initQuizModel } from "./quiz.model";
import { QuizAnswer, initQuizAnswerModel } from "./quizAnswer.model";
import { QuizAttempt, initQuizAttemptModel } from "./quizAttempt.model";
import { QuizQuestion, initQuizQuestionModel } from "./quizQuestion.model";
import { QuizResponse, initQuizResponseModel } from "./quizResponse.model";
import { RefreshToken, initRefreshTokenModel } from "./refreshToken.model";
import { User, initUserModel } from "./user.model";
import { VideoCheckpoint, initVideoCheckpointModel } from "./videoCheckpoint.model";
import { VideoCheckpointAnswer, initVideoCheckpointAnswerModel } from "./videoCheckpointAnswer.model";
import { ZoomAttendee, initZoomAttendeeModel } from "./zoomAttendee.model";
import { WaitlistSignup, initWaitlistSignupModel } from "./waitlistSignup.model";
import { AmbassadorNotice, initAmbassadorNoticeModel } from "./ambassadorNotice.model";
import { DiscountCode, initDiscountCodeModel } from "./discountCode.model";
import { CorporateClient, CorporateMember, CorporateSeat, initCorporateModels } from "./corporate.model";
import { CorporateOrder, initCorporateOrderModel } from "./corporateOrder.model";
import { AppSetting, initAppSettingModel } from "./appSetting.model";
import {
  CorporateReferral,
  CorporateReferralCommission,
  CorporateReferralEvent,
  CorporateReferralPartner,
  CorporateReferralPayment,
  initCorporateReferralModels,
} from "./corporateReferral.model";
import {
  SalesRep,
  SalesRepPayment,
  SalesRepStudent,
  initSalesRepModel,
  initSalesRepPaymentModel,
  initSalesRepStudentModel,
} from "./salesRep.model";

const databaseUrl =
  process.env.NODE_ENV === "test"
    ? process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL
    : process.env.DATABASE_URL;
if (!databaseUrl) {
  throw new Error("Missing required environment variable: DATABASE_URL");
}

// Render's managed Postgres (and most hosted providers) require SSL on their public
// connection string; local/test Postgres never runs with NODE_ENV=production, so this
// is inert everywhere except a real production deploy.
export const sequelize = new Sequelize(databaseUrl, {
  dialect: "postgres",
  logging: false,
  dialectOptions:
    process.env.NODE_ENV === "production" ? { ssl: { require: true, rejectUnauthorized: false } } : {},
});

initUserModel(sequelize);
initCourseModel(sequelize);
initCourseModuleModel(sequelize);
initLessonModel(sequelize);
initEnrollmentModel(sequelize);
initRefreshTokenModel(sequelize);
initAssignmentModel(sequelize);
initAssignmentSubmissionModel(sequelize);
initQuizModel(sequelize);
initQuizQuestionModel(sequelize);
initQuizAnswerModel(sequelize);
initQuizAttemptModel(sequelize);
initQuizResponseModel(sequelize);
initProgressTrackingModel(sequelize);
initCapstoneModel(sequelize);
initCapstoneSubmissionModel(sequelize);
initVideoCheckpointModel(sequelize);
initVideoCheckpointAnswerModel(sequelize);
initLeadModel(sequelize);
initPaymentModel(sequelize);
initPartnerModel(sequelize);
initReferralModel(sequelize);
initReferralPayoutModel(sequelize);
initCourseFeedbackModel(sequelize);
initEmailCampaignModel(sequelize);
initEmailCampaignRecipientModel(sequelize);
initEmailCampaignAttachmentModel(sequelize);
initEmailUnsubscribeModel(sequelize);
initZoomAttendeeModel(sequelize);
initWaitlistSignupModel(sequelize);
initAmbassadorNoticeModel(sequelize);
initDiscountCodeModel(sequelize);
initSalesRepModel(sequelize);
initSalesRepStudentModel(sequelize);
initSalesRepPaymentModel(sequelize);
initCorporateModels(sequelize);
initCorporateOrderModel(sequelize);
initAppSettingModel(sequelize);
initCorporateReferralModels(sequelize);

// Corporate Training Referral Programme (2026-12-06).
User.hasOne(CorporateReferralPartner, { foreignKey: "userId", as: "corporateReferralPartner" });
CorporateReferralPartner.belongsTo(User, { foreignKey: "userId", as: "user" });
CorporateReferralPartner.hasMany(CorporateReferral, { foreignKey: "partnerId", as: "referrals" });
CorporateReferral.belongsTo(CorporateReferralPartner, { foreignKey: "partnerId", as: "partner" });
CorporateReferral.hasMany(CorporateReferralPayment, { foreignKey: "referralId", as: "payments" });
CorporateReferralPayment.belongsTo(CorporateReferral, { foreignKey: "referralId", as: "referral" });
CorporateReferral.hasMany(CorporateReferralCommission, { foreignKey: "referralId", as: "commissions" });
CorporateReferralCommission.belongsTo(CorporateReferral, { foreignKey: "referralId", as: "referral" });
CorporateReferralCommission.belongsTo(CorporateReferralPartner, { foreignKey: "partnerId", as: "partner" });

User.hasMany(Course, { foreignKey: "instructorId", as: "coursesTaught" });
Course.belongsTo(User, { foreignKey: "instructorId", as: "instructor" });

Course.hasMany(CourseModule, { foreignKey: "courseId", as: "modules" });
CourseModule.belongsTo(Course, { foreignKey: "courseId", as: "course" });

CourseModule.hasMany(Lesson, { foreignKey: "moduleId", as: "lessons" });
Lesson.belongsTo(CourseModule, { foreignKey: "moduleId", as: "module" });

Course.hasMany(Enrollment, { foreignKey: "courseId", as: "enrollments" });
Enrollment.belongsTo(Course, { foreignKey: "courseId", as: "course" });

User.hasMany(Enrollment, { foreignKey: "studentId", as: "enrollments" });
Enrollment.belongsTo(User, { foreignKey: "studentId", as: "student" });

Enrollment.hasMany(Payment, { foreignKey: "enrollmentId", as: "payments" });
Payment.belongsTo(Enrollment, { foreignKey: "enrollmentId", as: "enrollment" });

User.hasMany(Payment, { foreignKey: "studentId", as: "payments" });
Payment.belongsTo(User, { foreignKey: "studentId", as: "student" });

User.hasMany(RefreshToken, { foreignKey: "userId", as: "refreshTokens" });
RefreshToken.belongsTo(User, { foreignKey: "userId", as: "user" });

// A user can refer many people (referralsMade) but be referred by at most one
// (referralReceived -- hasOne, enforced by the unique referee_id column).
User.hasMany(Referral, { foreignKey: "referrerId", as: "referralsMade" });
Referral.belongsTo(User, { foreignKey: "referrerId", as: "referrer" });
User.hasOne(Referral, { foreignKey: "refereeId", as: "referralReceived" });
Referral.belongsTo(User, { foreignKey: "refereeId", as: "referee" });
Referral.belongsTo(Enrollment, { foreignKey: "qualifyingEnrollmentId", as: "qualifyingEnrollment" });
Referral.hasMany(ReferralPayout, { foreignKey: "referralId", as: "payouts" });
ReferralPayout.belongsTo(Referral, { foreignKey: "referralId", as: "referral" });

// Commission sales reps: a student is brought in by at most one rep (unique student_id).
SalesRep.hasMany(SalesRepStudent, { foreignKey: "salesRepId", as: "students" });
SalesRepStudent.belongsTo(SalesRep, { foreignKey: "salesRepId", as: "salesRep" });
SalesRepStudent.belongsTo(User, { foreignKey: "studentId", as: "student" });
SalesRep.hasMany(SalesRepPayment, { foreignKey: "salesRepId", as: "payments" });
SalesRepPayment.belongsTo(SalesRep, { foreignKey: "salesRepId", as: "salesRep" });

CourseModule.hasMany(Assignment, { foreignKey: "moduleId", as: "assignments" });
Assignment.belongsTo(CourseModule, { foreignKey: "moduleId", as: "module" });

Assignment.hasMany(AssignmentSubmission, { foreignKey: "assignmentId", as: "submissions" });
AssignmentSubmission.belongsTo(Assignment, { foreignKey: "assignmentId", as: "assignment" });

User.hasMany(AssignmentSubmission, { foreignKey: "studentId", as: "assignmentSubmissions" });
AssignmentSubmission.belongsTo(User, { foreignKey: "studentId", as: "student" });

CourseModule.hasMany(Quiz, { foreignKey: "moduleId", as: "quizzes" });
Quiz.belongsTo(CourseModule, { foreignKey: "moduleId", as: "module" });

Quiz.hasMany(QuizQuestion, { foreignKey: "quizId", as: "questions" });
QuizQuestion.belongsTo(Quiz, { foreignKey: "quizId", as: "quiz" });

QuizQuestion.hasMany(QuizAnswer, { foreignKey: "questionId", as: "answers" });
QuizAnswer.belongsTo(QuizQuestion, { foreignKey: "questionId", as: "question" });

Quiz.hasMany(QuizAttempt, { foreignKey: "quizId", as: "attempts" });
QuizAttempt.belongsTo(Quiz, { foreignKey: "quizId", as: "quiz" });

User.hasMany(QuizAttempt, { foreignKey: "studentId", as: "quizAttempts" });
QuizAttempt.belongsTo(User, { foreignKey: "studentId", as: "student" });

QuizAttempt.hasMany(QuizResponse, { foreignKey: "attemptId", as: "responses" });
QuizResponse.belongsTo(QuizAttempt, { foreignKey: "attemptId", as: "attempt" });

QuizQuestion.hasMany(QuizResponse, { foreignKey: "questionId", as: "responses" });
QuizResponse.belongsTo(QuizQuestion, { foreignKey: "questionId", as: "question" });

User.hasMany(ProgressTracking, { foreignKey: "studentId", as: "progressRecords" });
ProgressTracking.belongsTo(User, { foreignKey: "studentId", as: "student" });

Lesson.hasMany(ProgressTracking, { foreignKey: "lessonId", as: "progressRecords" });
ProgressTracking.belongsTo(Lesson, { foreignKey: "lessonId", as: "lesson" });

// Structurally a hasOne (not hasMany, unlike every other Course relation here) since
// capstones.course_id is unique -- at most one capstone per course.
Course.hasOne(Capstone, { foreignKey: "courseId", as: "capstone" });
Capstone.belongsTo(Course, { foreignKey: "courseId", as: "course" });

Capstone.hasMany(CapstoneSubmission, { foreignKey: "capstoneId", as: "submissions" });
CapstoneSubmission.belongsTo(Capstone, { foreignKey: "capstoneId", as: "capstone" });

User.hasMany(CapstoneSubmission, { foreignKey: "studentId", as: "capstoneSubmissions" });
CapstoneSubmission.belongsTo(User, { foreignKey: "studentId", as: "student" });

Lesson.hasMany(VideoCheckpoint, { foreignKey: "lessonId", as: "checkpoints" });
VideoCheckpoint.belongsTo(Lesson, { foreignKey: "lessonId", as: "lesson" });

VideoCheckpoint.hasMany(VideoCheckpointAnswer, { foreignKey: "checkpointId", as: "answers" });
VideoCheckpointAnswer.belongsTo(VideoCheckpoint, { foreignKey: "checkpointId", as: "checkpoint" });

User.hasMany(EmailCampaign, { foreignKey: "createdBy", as: "emailCampaigns" });
EmailCampaign.belongsTo(User, { foreignKey: "createdBy", as: "creator" });

CourseFeedback.belongsTo(User, { foreignKey: "studentId", as: "student" });
CourseFeedback.belongsTo(Course, { foreignKey: "courseId", as: "course" });
Enrollment.hasOne(CourseFeedback, { foreignKey: "enrollmentId", as: "feedback" });

EmailCampaign.hasMany(EmailCampaignRecipient, { foreignKey: "campaignId", as: "recipients" });
EmailCampaignRecipient.belongsTo(EmailCampaign, { foreignKey: "campaignId", as: "campaign" });
EmailCampaign.hasMany(EmailCampaignAttachment, { foreignKey: "campaignId", as: "attachments" });

// Corporate staff portal: a company's seats per course and its staff (members).
CorporateClient.hasMany(CorporateSeat, { foreignKey: "clientId", as: "seats" });
CorporateSeat.belongsTo(CorporateClient, { foreignKey: "clientId", as: "client" });
CorporateSeat.belongsTo(Course, { foreignKey: "courseId", as: "course" });
CorporateClient.hasMany(CorporateMember, { foreignKey: "clientId", as: "members" });
CorporateMember.belongsTo(CorporateClient, { foreignKey: "clientId", as: "client" });
CorporateMember.belongsTo(User, { foreignKey: "userId", as: "user" });
User.hasOne(CorporateMember, { foreignKey: "userId", as: "corporateMembership" });
CorporateOrder.belongsTo(CorporateClient, { foreignKey: "clientId", as: "client" });

export {
  AmbassadorNotice,
  DiscountCode,
  CorporateClient,
  CorporateMember,
  CorporateOrder,
  AppSetting,
  CorporateSeat,
  Assignment,
  AssignmentSubmission,
  Capstone,
  CapstoneSubmission,
  Course,
  CourseFeedback,
  CorporateReferral,
  CorporateReferralCommission,
  CorporateReferralEvent,
  CorporateReferralPartner,
  CorporateReferralPayment,
  CourseModule,
  EmailCampaign,
  EmailCampaignAttachment,
  EmailCampaignRecipient,
  EmailUnsubscribe,
  Enrollment,
  Lead,
  Lesson,
  Partner,
  Payment,
  ProgressTracking,
  Referral,
  ReferralPayout,
  SalesRep,
  SalesRepPayment,
  SalesRepStudent,
  Quiz,
  QuizAnswer,
  QuizAttempt,
  QuizQuestion,
  QuizResponse,
  RefreshToken,
  User,
  VideoCheckpoint,
  VideoCheckpointAnswer,
  WaitlistSignup,
  ZoomAttendee,
};
