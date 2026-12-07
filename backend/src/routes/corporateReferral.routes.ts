import { Router } from "express";
import rateLimit from "express-rate-limit";
import { config } from "../config";
import * as c from "../controllers/corporateReferral.controller";
import { authenticate } from "../middleware/authenticate";
import { authorize } from "../middleware/authorize";
import { requireHumanCheck } from "../middleware/requireHumanCheck";
import { validate } from "../middleware/validate";
import * as v from "../validators/corporateReferral.validators";

// Corporate Training Referral Programme (2026-12-06).
//   /api/corporate-referrals/...        partner endpoints (any signed-in user; partner status checked in the service)
//   /api/admin/corporate-referrals/...  admin console (mounted from admin.routes)

const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => config.nodeEnv === "test",
});

export const corporateReferralRouter = Router();
corporateReferralRouter.post("/register", limiter, requireHumanCheck, validate(v.partnerRegisterSchema), c.register);
corporateReferralRouter.post("/apply", authenticate, limiter, validate(v.partnerApplySchema), c.apply);
corporateReferralRouter.get("/me", authenticate, c.dashboard);
corporateReferralRouter.get("/me/company-sheet", authenticate, c.companySheet);
corporateReferralRouter.post("/introductions", authenticate, limiter, validate(v.introductionSchema), c.introduce);
corporateReferralRouter.put("/me/payout-details", authenticate, validate(v.payoutDetailsSchema), c.payoutDetails);

export const adminCorporateReferralRouter = Router();
adminCorporateReferralRouter.use(authenticate, authorize("admin"));
adminCorporateReferralRouter.get("/", c.adminOverview);
adminCorporateReferralRouter.get("/export/:kind", validate(v.exportSchema), c.adminExport);
adminCorporateReferralRouter.put("/settings", validate(v.settingsSchema), c.adminSettings);
adminCorporateReferralRouter.post("/partners/:id/status", validate(v.partnerStatusSchema), c.adminPartnerStatus);
adminCorporateReferralRouter.post("/partners/:id/introductions", validate(v.adminIntroductionSchema), c.adminCreateReferral);
adminCorporateReferralRouter.patch("/referrals/:id", validate(v.referralUpdateSchema), c.adminUpdateReferral);
adminCorporateReferralRouter.get("/referrals/:id/events", validate(v.idParamSchema), c.adminReferralEvents);
adminCorporateReferralRouter.post("/referrals/:id/email-company", validate(v.companyEmailSchema), c.adminEmailCompany);
adminCorporateReferralRouter.post("/referrals/:id/payments", validate(v.recordPaymentSchema), c.adminRecordPayment);
adminCorporateReferralRouter.post("/payments/:id/refunds", validate(v.refundSchema), c.adminRecordRefund);
adminCorporateReferralRouter.post("/commissions/:id/approve", validate(v.commissionApproveSchema), c.adminApproveCommission);
adminCorporateReferralRouter.post("/commissions/:id/void", validate(v.commissionVoidSchema), c.adminVoidCommission);
adminCorporateReferralRouter.post("/commissions/pay", validate(v.commissionPaySchema), c.adminPayCommissions);
