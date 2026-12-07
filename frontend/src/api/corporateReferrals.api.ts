import { User } from "../types/api";
import { axiosClient } from "./axiosClient";

// Corporate Training Referral Programme (2026-12-06). See backend routes/corporateReferral.routes.ts.

export type Money = Record<string, number>;

export interface PartnerSettings {
  commissionRate: number;
  attributionDays: number;
  repeatOrderMonths: number;
  clearanceDays: number;
  minimumPayout: Money;
  payoutSchedule: string;
  payoutMethods: string[];
}

export interface PartnerProfile {
  id: string;
  code: string;
  status: "pending" | "active" | "suspended" | "deactivated";
  statusNote: string | null;
  link: string;
  emailVerified: boolean;
  name: string;
  email: string;
  phone: string;
  country: string;
  city: string;
  payoutCurrency: string | null;
  payoutDetails: Record<string, string> | null;
  termsVersion: string;
}

export interface PartnerReferralRow {
  id: string;
  companyName: string;
  introducedAt: string;
  source: "introduction" | "link" | "admin";
  estimatedEmployees: number | null;
  trainingInterests: string[];
  status: string;
  statusLabel: string;
  flagLabel: string | null;
  potentialCommission: { currency: string; amount: number } | null;
  actualCommission: Money;
  firstPaidAt: string | null;
  lastPaymentAt: string | null;
  revenueReceived: Money;
  attributionExpiresAt: string;
  commissionWindowEndsAt: string | null;
  lastUpdate: string;
}

export interface PartnerCommissionRow {
  id: string;
  companyName: string;
  invoiceRef: string | null;
  kind: "commission" | "refund_adjustment";
  currency: string;
  grossRevenue: number | null;
  discount: number | null;
  eligibleRevenue: number;
  ratePercent: number;
  amount: number;
  status: "pending" | "approved" | "paid" | "void";
  paymentReceivedAt: string | null;
  clearsAt: string | null;
  approvedAt: string | null;
  paidAt: string | null;
  payoutReference: string | null;
  createdAt: string;
}

export interface PartnerDashboard {
  settings: PartnerSettings;
  partner: PartnerProfile | null;
  overview?: {
    companiesIntroduced: number;
    newLeads: number;
    contacted: number;
    quotations: number;
    salesCompleted: number;
    revenue: Money;
    pending: Money;
    approved: Money;
    paid: Money;
    lifetime: Money;
  };
  referrals?: PartnerReferralRow[];
  commissions?: PartnerCommissionRow[];
}

export interface PartnerProfileInput {
  phone: string;
  country: string;
  city: string;
  background: string;
  organisation?: string;
  introMethod: string;
  payoutCurrency?: string | null;
  acceptTerms: boolean;
  website?: string;
}

export interface PartnerRegisterInput extends PartnerProfileInput {
  firstName: string;
  lastName: string;
  email: string;
  password: string;
  humanToken?: string;
  humanAnswer?: string;
}

export interface IntroductionInput {
  companyName: string;
  website?: string;
  country: string;
  industry: string;
  contactName: string;
  contactTitle: string;
  contactEmail: string;
  contactPhone: string;
  estimatedEmployees: number;
  trainingInterests: string[];
  notes?: string;
  contactConsent: boolean;
  lawfulBasisConfirmed: boolean;
}

export async function registerPartner(input: PartnerRegisterInput): Promise<{ user: User; accessToken: string }> {
  const res = await axiosClient.post<{ user: User; accessToken: string }>("/corporate-referrals/register", input);
  return res.data;
}

export async function applyAsPartner(input: PartnerProfileInput): Promise<PartnerDashboard> {
  return (await axiosClient.post<PartnerDashboard>("/corporate-referrals/apply", input)).data;
}

// The partner's company overview with their name and referral ID on it (2026-12-07). Needs
// the bearer token, so it's fetched as a blob and saved, like downloadCertificate.
export async function downloadCompanySheet(): Promise<void> {
  const res = await axiosClient.get("/corporate-referrals/me/company-sheet", { responseType: "blob" });
  const url = window.URL.createObjectURL(res.data as Blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "paleon-corporate-training-company-sheet.pdf";
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.URL.revokeObjectURL(url);
}

export async function fetchPartnerDashboard(): Promise<PartnerDashboard> {
  return (await axiosClient.get<PartnerDashboard>("/corporate-referrals/me")).data;
}

export async function introduceCompany(
  input: IntroductionInput,
): Promise<{ referralId: string; status: string; flag: string | null; dashboard: PartnerDashboard }> {
  return (await axiosClient.post("/corporate-referrals/introductions", input)).data;
}

export async function savePayoutDetails(input: { payoutCurrency: string; details: Record<string, string> }): Promise<PartnerDashboard> {
  return (await axiosClient.put<PartnerDashboard>("/corporate-referrals/me/payout-details", input)).data;
}

// ---- admin ----------------------------------------------------------------------------------

export interface AdminPartnerRow {
  id: string;
  code: string;
  status: PartnerProfile["status"];
  statusNote: string | null;
  name: string;
  email: string;
  emailVerified: boolean;
  phone: string;
  country: string;
  city: string;
  background: string;
  organisation: string | null;
  introMethod: string;
  payoutCurrency: string | null;
  payoutDetails: Record<string, string> | null;
  createdAt: string;
  approvedAt: string | null;
  introductions: number;
  won: number;
  pending: Money;
  approved: Money;
  paid: Money;
}

export interface AdminPaymentRow {
  id: string;
  corporateOrderId: string | null;
  invoiceRef: string | null;
  currency: string;
  grossAmount: string;
  discountAmount: string;
  netAmount: string;
  refundedAmount: string;
  receivedAt: string;
  source: "online" | "manual";
  notes: string | null;
}

export interface AdminReferralRow {
  id: string;
  partnerId: string;
  partner: { name: string; code: string } | null;
  companyName: string;
  website: string | null;
  country: string | null;
  industry: string | null;
  contactName: string | null;
  contactTitle: string | null;
  contactEmail: string | null;
  contactPhone: string | null;
  estimatedEmployees: number | null;
  trainingInterests: string[];
  notes: string | null;
  contactConsent: boolean;
  source: string;
  status: string;
  statusLabel: string;
  flag: string | null;
  flagLabel: string | null;
  duplicateOfId: string | null;
  assignedTo: string | null;
  quoteCurrency: string | null;
  quoteSeats: number | null;
  quoteGross: string | null;
  quoteDiscount: string | null;
  quoteReference: string | null;
  attributionExpiresAt: string;
  firstPaidAt: string | null;
  commissionWindowEndsAt: string | null;
  disputeNote: string | null;
  adminNote: string | null;
  createdAt: string;
  live: boolean;
  payments: AdminPaymentRow[];
  commissionTotal: Money;
}

export interface AdminCommissionRow {
  id: string;
  referralId: string;
  partnerId: string;
  partner: { name: string; code: string } | null;
  companyName: string;
  invoiceRef: string | null;
  kind: string;
  currency: string;
  eligibleAmount: number;
  rate: number;
  amount: number;
  status: PartnerCommissionRow["status"];
  clearsAt: string | null;
  cleared: boolean;
  approvedAt: string | null;
  paidAt: string | null;
  payoutReference: string | null;
  notes: string | null;
  createdAt: string;
}

export interface AdminOverview {
  partners: AdminPartnerRow[];
  referrals: AdminReferralRow[];
  commissions: AdminCommissionRow[];
  settings: PartnerSettings;
}

const A = "/admin/corporate-referrals";

export async function fetchAdminOverview(): Promise<AdminOverview> {
  return (await axiosClient.get<AdminOverview>(A)).data;
}
export async function setPartnerStatus(id: string, status: string, note?: string): Promise<AdminOverview> {
  return (await axiosClient.post<AdminOverview>(`${A}/partners/${id}/status`, { status, note })).data;
}
export async function updateReferral(id: string, body: Record<string, unknown>): Promise<AdminOverview> {
  return (await axiosClient.patch<AdminOverview>(`${A}/referrals/${id}`, body)).data;
}
export async function recordPayment(id: string, body: Record<string, unknown>): Promise<AdminOverview & { reason: string | null }> {
  return (await axiosClient.post(`${A}/referrals/${id}/payments`, body)).data;
}
export async function recordRefund(paymentId: string, amount: number, note?: string): Promise<AdminOverview> {
  return (await axiosClient.post<AdminOverview>(`${A}/payments/${paymentId}/refunds`, { amount, note })).data;
}
export async function approveCommission(id: string, override = false): Promise<AdminOverview> {
  return (await axiosClient.post<AdminOverview>(`${A}/commissions/${id}/approve`, { override })).data;
}
export async function voidCommission(id: string, note: string): Promise<AdminOverview> {
  return (await axiosClient.post<AdminOverview>(`${A}/commissions/${id}/void`, { note })).data;
}
export async function payCommissions(body: { ids: string[]; payoutReference: string; paidAt: string; override?: boolean }): Promise<AdminOverview> {
  return (await axiosClient.post<AdminOverview>(`${A}/commissions/pay`, body)).data;
}
export async function emailCompany(id: string, kind: "assessment" | "quote_followup"): Promise<void> {
  await axiosClient.post(`${A}/referrals/${id}/email-company`, { kind });
}
export async function adminIntroduce(partnerId: string, body: Omit<IntroductionInput, "lawfulBasisConfirmed">): Promise<AdminOverview> {
  return (await axiosClient.post<AdminOverview>(`${A}/partners/${partnerId}/introductions`, body)).data;
}
export async function saveSettings(body: Partial<PartnerSettings>): Promise<AdminOverview> {
  return (await axiosClient.put<AdminOverview>(`${A}/settings`, body)).data;
}
export async function fetchReferralEvents(id: string): Promise<{ id: string; action: string; details: unknown; createdAt: string; actorUserId: string | null }[]> {
  return (await axiosClient.get(`${A}/referrals/${id}/events`)).data.events;
}
export async function downloadExport(kind: "partners" | "referrals" | "commissions"): Promise<void> {
  const res = await axiosClient.get(`${A}/export/${kind}`, { responseType: "blob" });
  const url = URL.createObjectURL(res.data as Blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `corporate-referral-${kind}-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

export function apiErrorMessage(err: unknown, fallback = "Something went wrong. Please try again."): string {
  const e = (err as { response?: { data?: { error?: { message?: string; details?: { fieldErrors?: Record<string, string[]> } } } } })?.response?.data?.error;
  const field = Object.values(e?.details?.fieldErrors ?? {})[0]?.[0];
  return field ?? e?.message ?? fallback;
}

export function formatMoney(currency: string, amount: number): string {
  const sym: Record<string, string> = { NGN: "₦", GHS: "GH₵", KES: "KSh ", ZAR: "R", GBP: "£" };
  const s = Math.abs(amount).toLocaleString("en-GB", { minimumFractionDigits: 0, maximumFractionDigits: 2 });
  return `${amount < 0 ? "-" : ""}${sym[currency] ?? `${currency} `}${s}`;
}

export function formatMoneyMap(m: Money | undefined): string {
  const parts = Object.entries(m ?? {}).filter(([, v]) => v !== 0);
  return parts.length ? parts.map(([c, v]) => formatMoney(c, v)).join(" + ") : "0";
}

export function formatDate(iso: string | null | undefined): string {
  return iso ? new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "–";
}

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
];
export const TRAINING_INTERESTS = [
  "CyberSecure Workforce",
  "AI Workflow Productivity & Process Transformation",
  "AI + Cybersecurity Professional Accelerator",
  "Not sure yet",
];
export const PAYOUT_CURRENCIES = ["NGN", "GHS", "KES", "ZAR", "GBP"];
