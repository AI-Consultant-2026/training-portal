import { z } from "zod";
import { PARTNER_BACKGROUNDS, PAYOUT_CURRENCIES, REFERRAL_STATUSES, TRAINING_INTERESTS } from "../constants/corporateReferral";
import { passwordSchema } from "./auth.validators";

// Corporate Training Referral Programme (2026-12-06).
const text = (max: number, min = 1) => z.string().trim().min(min).max(max);
const optionalText = (max: number) =>
  z.preprocess((v) => (typeof v === "string" && v.trim() === "" ? null : v), z.string().trim().max(max).nullable().optional());
const phone = z.string().trim().regex(/^\+?[0-9 ()-]{7,20}$/, "Enter a valid phone number");
const uuid = z.object({ id: z.string().uuid() });

const profile = {
  phone,
  country: text(80, 2),
  city: text(120, 2),
  background: z.enum(PARTNER_BACKGROUNDS),
  organisation: optionalText(200),
  introMethod: text(1000, 10),
  payoutCurrency: z.enum(PAYOUT_CURRENCIES).nullable().optional(),
  acceptTerms: z.literal(true, { errorMap: () => ({ message: "Please accept the programme terms" }) }),
  // Honeypot: real people never fill this hidden field.
  website: z.string().max(0).optional(),
};

export const partnerRegisterSchema = z.object({
  body: z.object({
    firstName: text(100),
    lastName: text(100),
    email: z.string().trim().email().max(200),
    password: passwordSchema,
    ...profile,
  }),
});

export const partnerApplySchema = z.object({ body: z.object(profile) });

export const payoutDetailsSchema = z.object({
  body: z.object({
    payoutCurrency: z.enum(PAYOUT_CURRENCIES),
    details: z.object({
      accountName: text(150),
      bankName: text(150),
      accountNumber: text(40),
      branchOrSortCode: optionalText(40).transform((v) => v ?? ""),
      notes: optionalText(300).transform((v) => v ?? ""),
    }),
  }),
});

const introductionBody = {
  companyName: text(200, 2),
  website: optionalText(300),
  country: text(80, 2),
  industry: text(120, 2),
  contactName: text(150, 2),
  contactTitle: text(150, 2),
  contactEmail: z.string().trim().email().max(200),
  contactPhone: phone,
  estimatedEmployees: z.coerce.number().int().min(1).max(1_000_000),
  trainingInterests: z.array(z.enum(TRAINING_INTERESTS)).min(1, "Choose at least one programme").max(4),
  notes: optionalText(3000),
  contactConsent: z.boolean(),
};

export const introductionSchema = z.object({
  body: z.object({
    ...introductionBody,
    lawfulBasisConfirmed: z.literal(true, {
      errorMap: () => ({ message: "Please confirm you are allowed to share this person's contact details with Paleon" }),
    }),
  }),
});

export const adminIntroductionSchema = z.object({
  params: uuid,
  body: z.object(introductionBody),
});

export const partnerStatusSchema = z.object({
  params: uuid,
  body: z.object({ status: z.enum(["pending", "active", "suspended", "deactivated"]), note: optionalText(500) }),
});

export const referralUpdateSchema = z.object({
  params: uuid,
  body: z.object({
    status: z.enum(REFERRAL_STATUSES).optional(),
    assignedTo: optionalText(150),
    adminNote: optionalText(3000),
    lostReason: optionalText(300),
    disputeNote: optionalText(3000),
    clearFlag: z.boolean().optional(),
    flag: z.enum(["duplicate", "existing_customer", "existing_prospect", "self_referral", "disputed"]).nullable().optional(),
    reassignToPartnerId: z.string().uuid().optional(),
    attributionExpiresAt: z.coerce.date().optional(),
    quote: z
      .object({
        currency: z.enum(PAYOUT_CURRENCIES),
        seats: z.coerce.number().int().min(1),
        gross: z.coerce.number().positive(),
        discount: z.coerce.number().min(0),
        reference: optionalText(80),
      })
      .refine((q) => q.discount <= q.gross, { message: "Discount can't exceed the training value", path: ["discount"] })
      .nullable()
      .optional(),
  }),
});

export const recordPaymentSchema = z.object({
  params: uuid,
  body: z
    .object({
      currency: z.enum(PAYOUT_CURRENCIES),
      grossAmount: z.coerce.number().positive(),
      discountAmount: z.coerce.number().min(0).default(0),
      netAmount: z.coerce.number().positive().optional(),
      receivedAt: z.coerce.date(),
      invoiceRef: optionalText(80),
      notes: optionalText(1000),
    })
    .refine((b) => b.discountAmount <= b.grossAmount, { message: "Discount can't exceed the training value", path: ["discountAmount"] })
    .refine((b) => b.receivedAt <= new Date(Date.now() + 86_400_000), { message: "The payment date can't be in the future", path: ["receivedAt"] }),
});

export const refundSchema = z.object({
  params: uuid,
  body: z.object({ amount: z.coerce.number().positive(), note: optionalText(500) }),
});

export const commissionApproveSchema = z.object({ params: uuid, body: z.object({ override: z.boolean().optional() }) });
export const commissionVoidSchema = z.object({ params: uuid, body: z.object({ note: text(500) }) });
export const commissionPaySchema = z.object({
  body: z.object({
    ids: z.array(z.string().uuid()).min(1),
    payoutReference: text(120),
    paidAt: z.coerce.date(),
    override: z.boolean().optional(),
  }),
});

export const companyEmailSchema = z.object({ params: uuid, body: z.object({ kind: z.enum(["assessment", "quote_followup"]) }) });

export const settingsSchema = z.object({
  body: z.object({
    commissionRate: z.coerce.number().gt(0).max(0.5).optional(),
    attributionDays: z.coerce.number().int().min(1).max(730).optional(),
    repeatOrderMonths: z.coerce.number().int().min(0).max(60).optional(),
    clearanceDays: z.coerce.number().int().min(0).max(180).optional(),
    minimumPayout: z.record(z.enum(PAYOUT_CURRENCIES), z.coerce.number().min(0)).optional(),
    payoutSchedule: text(600).optional(),
    payoutMethods: z.array(text(80)).min(1).max(10).optional(),
  }),
});

export const exportSchema = z.object({ params: z.object({ kind: z.enum(["partners", "referrals", "commissions"]) }) });
export const idParamSchema = z.object({ params: uuid });
