import { Request, Response } from "express";
import { WaitlistSignup } from "../models";
import { storageAdapter } from "../utils/storage";
import * as adminService from "../services/admin.service";
import * as courseProgressService from "../services/courseProgress.service";
import { ApiError } from "../utils/ApiError";
import { asyncHandler } from "../utils/asyncHandler";
import * as refundService from "../services/refund.service";

export const getDashboardStats = asyncHandler(async (_req: Request, res: Response) => {
  const stats = await adminService.getDashboardStats();
  res.json({ stats });
});

export const listCandidates = asyncHandler(async (_req: Request, res: Response) => {
  const candidates = await adminService.listCandidates();
  res.json({ candidates });
});

export const getCourseProgress = asyncHandler(async (_req: Request, res: Response) => {
  const courses = await courseProgressService.getCourseProgressOverview();
  res.json({ courses, stalledAfterDays: courseProgressService.STALLED_AFTER_DAYS });
});

export const createCandidate = asyncHandler(async (req: Request, res: Response) => {
  const candidate = await adminService.createCandidate(req.body);
  res.status(201).json({ candidate });
});

export const addEnrollment = asyncHandler(async (req: Request, res: Response) => {
  if (!req.params.id) {
    throw ApiError.badRequest("Candidate id is required");
  }
  const candidate = await adminService.addEnrollmentToCandidate(
    req.params.id,
    req.body.courseId,
    req.body.paymentConfirmed,
  );
  res.status(201).json({ candidate });
});

export const deactivateCandidate = asyncHandler(async (req: Request, res: Response) => {
  if (!req.params.id) {
    throw ApiError.badRequest("Candidate id is required");
  }
  await adminService.deactivateCandidate(req.params.id);
  res.status(204).end();
});

export const deleteInactiveCandidates = asyncHandler(async (_req: Request, res: Response) => {
  const result = await adminService.deleteInactiveCandidates();
  res.json(result);
});

export const setPaymentConfirmed = asyncHandler(async (req: Request, res: Response) => {
  if (!req.params.id) {
    throw ApiError.badRequest("Enrollment id is required");
  }
  const enrollment = await adminService.setPaymentConfirmed(
    req.params.id,
    req.body.paymentConfirmed,
  );
  res.json({ enrollment });
});

export const setDepositPaid = asyncHandler(async (req: Request, res: Response) => {
  const enrollment = await adminService.setDepositPaid(req.params.id, req.body.depositPaid);
  res.json({ enrollment });
});

export const setPartsPaid = asyncHandler(async (req: Request, res: Response) => {
  const enrollment = await adminService.setPartsPaid(req.params.id, req.body.partsPaid);
  res.json({ enrollment });
});

// Records a cooling-off refund (paid back in Paystack) and locks the course.
export const recordRefund = asyncHandler(async (req: Request, res: Response) => {
  const { enrollment, referralVoided, referralWarning } = await refundService.recordRefund(req.params.id, {
    note: req.body.note,
    override: req.body.override,
  });
  res.json({ enrollment, refund: await refundService.getRefundStatus(enrollment), referralVoided, referralWarning });
});

export const sendCompletionEmail = asyncHandler(async (req: Request, res: Response) => {
  if (!req.params.id) {
    throw ApiError.badRequest("Enrollment id is required");
  }
  await adminService.sendCompletionEmail(req.params.id);
  res.json({ sent: true });
});

export const listLeads = asyncHandler(async (_req: Request, res: Response) => {
  const leads = await adminService.listLeads();
  res.json({ leads });
});

// Country waitlist sign-ups (2026-10-30), newest first.
export const listWaitlist = asyncHandler(async (_req: Request, res: Response) => {
  const signups = await WaitlistSignup.findAll({ order: [["createdAt", "DESC"]] });
  res.json({ signups });
});

export const deleteWaitlistSignup = asyncHandler(async (req: Request, res: Response) => {
  const deleted = await WaitlistSignup.destroy({ where: { id: req.params.id as string } });
  if (!deleted) {
    throw ApiError.notFound("Waitlist sign-up not found");
  }
  res.status(204).end();
});

export const deleteLead = asyncHandler(async (req: Request, res: Response) => {
  if (!req.params.id) {
    throw ApiError.badRequest("Lead id is required");
  }
  await adminService.deleteLead(req.params.id);
  res.status(204).end();
});

export const listPartners = asyncHandler(async (_req: Request, res: Response) => {
  const partners = await adminService.listPartners();
  res.json({ partners });
});

export const createPartner = asyncHandler(async (req: Request, res: Response) => {
  const partner = await adminService.createPartner(req.body);
  res.status(201).json({ partner });
});

export const updatePartner = asyncHandler(async (req: Request, res: Response) => {
  const partner = await adminService.updatePartner(req.params.id as string, req.body);
  res.json({ partner });
});

export const deletePartner = asyncHandler(async (req: Request, res: Response) => {
  if (!req.params.id) {
    throw ApiError.badRequest("Partner id is required");
  }
  await adminService.deletePartner(req.params.id);
  res.status(204).end();
});

export const listCoursePayments = asyncHandler(async (req: Request, res: Response) => {
  const status = req.query.status as "confirmed" | "pending";
  const payments = await adminService.listCoursePayments(req.params.courseId as string, status);
  res.json({ payments });
});

export const listQuizzes = asyncHandler(async (_req: Request, res: Response) => {
  const quizzes = await adminService.listQuizzes();
  res.json({ quizzes });
});

export const setQuizEnabled = asyncHandler(async (req: Request, res: Response) => {
  if (!req.params.id) {
    throw ApiError.badRequest("Quiz id is required");
  }
  const quiz = await adminService.setQuizEnabled(req.params.id, req.body.isEnabled);
  res.json({ quiz });
});

export const listCapstones = asyncHandler(async (_req: Request, res: Response) => {
  const capstones = await adminService.listCapstones();
  res.json({ capstones });
});

export const setCapstoneEnabled = asyncHandler(async (req: Request, res: Response) => {
  if (!req.params.id) {
    throw ApiError.badRequest("Capstone id is required");
  }
  const capstone = await adminService.setCapstoneEnabled(req.params.id, req.body.isEnabled);
  res.json({ capstone });
});

export const downloadPaymentReceipt = asyncHandler(async (req: Request, res: Response) => {
  const receipt = await adminService.getPaymentReceipt(req.params.id);
  const safeName = receipt.name.replace(/[^A-Za-z0-9._-]+/g, "_");
  if (receipt.mimeType) res.type(receipt.mimeType);
  res.setHeader("Content-Disposition", `inline; filename="${safeName}"`);
  const stream = storageAdapter.getReadStream(receipt.path);
  stream.on("error", () => {
    if (!res.headersSent) res.status(404).json({ error: { message: "File not found" } });
  });
  stream.pipe(res);
});
