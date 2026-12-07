import { Request, Response } from "express";
import * as svc from "../services/corporateReferral.service";
import { serializeUser } from "../services/user.service";
import { asyncHandler } from "../utils/asyncHandler";
import { setRefreshCookie } from "./auth.controller";

// Corporate Training Referral Programme (2026-12-06).
const me = (req: Request) => req.user!.id;
const admin = (req: Request) => req.user!.id;

// --- partners --------------------------------------------------------------------------------

export const register = asyncHandler(async (req: Request, res: Response) => {
  const result = await svc.registerPartner(req.body);
  setRefreshCookie(res, result.refreshToken);
  res.status(201).json({ user: serializeUser(result.user), accessToken: result.accessToken });
});

export const apply = asyncHandler(async (req: Request, res: Response) => {
  await svc.applyAsPartner(me(req), req.body);
  res.status(201).json(await svc.partnerDashboard(me(req)));
});

export const dashboard = asyncHandler(async (req: Request, res: Response) => {
  res.json(await svc.partnerDashboard(me(req)));
});

export const companySheet = asyncHandler(async (req: Request, res: Response) => {
  const pdf = await svc.partnerCompanySheet(me(req));
  if (!pdf) {
    res.status(404).json({ message: "No partner account" });
    return;
  }
  res.set("Cache-Control", "private, no-store");
  res.type("application/pdf");
  res.attachment("paleon-corporate-training-company-sheet.pdf");
  res.send(pdf);
});

export const introduce = asyncHandler(async (req: Request, res: Response) => {
  const referral = await svc.introduceCompany(me(req), req.body);
  res.status(201).json({ referralId: referral.id, status: referral.status, flag: referral.flag, dashboard: await svc.partnerDashboard(me(req)) });
});

export const payoutDetails = asyncHandler(async (req: Request, res: Response) => {
  await svc.updatePayoutDetails(me(req), req.body);
  res.json(await svc.partnerDashboard(me(req)));
});

// --- admin -----------------------------------------------------------------------------------

const overview = async (res: Response) => res.json(await svc.adminOverview());

export const adminOverview = asyncHandler(async (_req: Request, res: Response) => overview(res));

export const adminPartnerStatus = asyncHandler(async (req: Request, res: Response) => {
  await svc.setPartnerStatus(req.params.id, req.body.status, req.body.note ?? null, admin(req));
  await overview(res);
});

export const adminCreateReferral = asyncHandler(async (req: Request, res: Response) => {
  await svc.adminCreateReferral(req.params.id, req.body, admin(req));
  await overview(res);
});

export const adminUpdateReferral = asyncHandler(async (req: Request, res: Response) => {
  await svc.updateReferral(req.params.id, req.body, admin(req));
  await overview(res);
});

export const adminReferralEvents = asyncHandler(async (req: Request, res: Response) => {
  res.json({ events: await svc.referralEvents(req.params.id) });
});

export const adminEmailCompany = asyncHandler(async (req: Request, res: Response) => {
  await svc.emailCompany(req.params.id, req.body.kind, admin(req));
  res.json({ ok: true });
});

export const adminRecordPayment = asyncHandler(async (req: Request, res: Response) => {
  const result = await svc.recordPayment(req.params.id, { ...req.body, source: "manual", recordedBy: admin(req) });
  res.status(201).json({ reason: result.reason, ...(await svc.adminOverview()) });
});

export const adminRecordRefund = asyncHandler(async (req: Request, res: Response) => {
  await svc.recordRefund(req.params.id, req.body.amount, req.body.note ?? null, admin(req));
  await overview(res);
});

export const adminApproveCommission = asyncHandler(async (req: Request, res: Response) => {
  await svc.approveCommission(req.params.id, admin(req), req.body.override === true);
  await overview(res);
});

export const adminVoidCommission = asyncHandler(async (req: Request, res: Response) => {
  await svc.voidCommission(req.params.id, req.body.note, admin(req));
  await overview(res);
});

export const adminPayCommissions = asyncHandler(async (req: Request, res: Response) => {
  await svc.markCommissionsPaid(req.body.ids, req.body, admin(req));
  await overview(res);
});

export const adminSettings = asyncHandler(async (req: Request, res: Response) => {
  await svc.updateSettings(req.body, admin(req));
  await overview(res);
});

export const adminExport = asyncHandler(async (req: Request, res: Response) => {
  const kind = req.params.kind as "partners" | "referrals" | "commissions";
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="corporate-referral-${kind}-${new Date().toISOString().slice(0, 10)}.csv"`);
  res.send(await svc.exportCsv(kind));
});
