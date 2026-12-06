// Paleon Corporate Training Referral Programme (owner brief, 2026-12-06).
//
// Owner decisions recorded 2026-12-06:
//  - Commission: 10% of the eligible net training revenue Paleon actually receives
//    (after any discount, excluding VAT/sales tax, refunds and chargebacks).
//  - Attribution: an introduction holds for 90 days for the company's first paid order;
//    once the company has paid, its further orders within 12 months of that first payment
//    also earn commission (matches the South African partner terms approved 2026-11-23).
//    First valid introduction wins.
//  - Every partner is approved by a Paleon admin before they can introduce companies.
//  - Companies ordering MORE than 20 learners (21+) get 5% off (constants/corporatePricing.ts).
// Every number below is a DEFAULT; admins change them at /admin/corporate-referrals (Settings),
// stored in app_settings under SETTINGS_KEY.

export const SETTINGS_KEY = "corporateReferral";
export const TERMS_VERSION = "2026-12-06";
export const TERMS_PATH = "/corporate-referral-programme/terms";
export const PROGRAMME_PATH = "/corporate-referral-programme";

export interface CorporateReferralSettings {
  /** 0.10 = 10% */
  commissionRate: number;
  /** Days an introduction stays credited to the partner before the first paid order. */
  attributionDays: number;
  /** Months after the first payment during which further orders also earn commission. */
  repeatOrderMonths: number;
  /** Days after a payment is received before its commission can be approved (refund window + reconciliation). */
  clearanceDays: number;
  /** Smallest payout per currency; 0 = no minimum. */
  minimumPayout: Record<string, number>;
  /** Shown to partners. Never promises a date Paleon hasn't set. */
  payoutSchedule: string;
  payoutMethods: string[];
}

export const DEFAULT_SETTINGS: CorporateReferralSettings = {
  commissionRate: 0.1,
  attributionDays: 90,
  repeatOrderMonths: 12,
  clearanceDays: 30,
  minimumPayout: { NGN: 0, GHS: 0, KES: 0, ZAR: 0, GBP: 0 },
  payoutSchedule:
    "Approved commission is paid by bank transfer in the currency of the sale. Paleon confirms the payment date when your commission is approved.",
  payoutMethods: ["Bank transfer"],
};

export const PAYOUT_CURRENCIES = ["NGN", "GHS", "KES", "ZAR", "GBP"] as const;

export const PARTNER_BACKGROUNDS = [
  "HR professional",
  "Recruitment consultant",
  "Business consultant",
  "Corporate trainer",
  "Business development",
  "Entrepreneur or business owner",
  "Industry professional",
  "University or professional network",
  "Other",
] as const;

/** What a company can be introduced for: the three corporate programmes Paleon sells today. */
export const TRAINING_INTERESTS = [
  "CyberSecure Workforce",
  "AI Workflow Productivity & Process Transformation",
  "AI + Cybersecurity Professional Accelerator",
  "Not sure yet",
] as const;

export const REFERRAL_STATUSES = [
  "new",
  "under_review",
  "contacted",
  "needs_assessment",
  "quotation_sent",
  "negotiation",
  "won",
  "lost",
  "rejected",
] as const;

export const REFERRAL_STATUS_LABELS: Record<string, string> = {
  new: "New referral",
  under_review: "Under review",
  contacted: "Contacted",
  needs_assessment: "Needs assessment",
  quotation_sent: "Quotation sent",
  negotiation: "Negotiation",
  won: "Won",
  lost: "Lost",
  rejected: "Not eligible",
  commission_pending: "Commission pending",
  commission_approved: "Commission approved",
  commission_paid: "Commission paid",
};

export const FLAG_LABELS: Record<string, string> = {
  duplicate: "Another partner introduced this company first",
  existing_customer: "Already a Paleon customer",
  existing_prospect: "Already in Paleon's sales pipeline",
  self_referral: "Self-referral",
  disputed: "Disputed",
};

/** Personal mailboxes: their domain says nothing about the company. */
export const FREE_EMAIL_DOMAINS = new Set([
  "gmail.com",
  "googlemail.com",
  "yahoo.com",
  "yahoo.co.uk",
  "ymail.com",
  "hotmail.com",
  "hotmail.co.uk",
  "outlook.com",
  "live.com",
  "msn.com",
  "icloud.com",
  "me.com",
  "aol.com",
  "proton.me",
  "protonmail.com",
  "gmx.com",
  "mail.com",
  "zoho.com",
  "yandex.com",
]);

// Partner codes: "PCR" + 6 characters without look-alikes (0/O, 1/I/L), e.g. PCR7K3Q9X.
export const PARTNER_CODE_PREFIX = "PCR";
export const PARTNER_CODE_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
export const PARTNER_CODE_PATTERN = /^PCR[2-9A-HJKMNP-Z]{6}$/;
