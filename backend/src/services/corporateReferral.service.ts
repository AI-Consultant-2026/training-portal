import bcrypt from "bcryptjs";
import crypto from "crypto";
import { Op } from "sequelize";
import { config } from "../config";
import { COUNTRIES } from "../constants/countries";
import {
  CorporateReferralSettings,
  DEFAULT_SETTINGS,
  FLAG_LABELS,
  FREE_EMAIL_DOMAINS,
  PARTNER_CODE_ALPHABET,
  PARTNER_CODE_PATTERN,
  PARTNER_CODE_PREFIX,
  REFERRAL_STATUS_LABELS,
  SETTINGS_KEY,
  TERMS_VERSION,
} from "../constants/corporateReferral";
import * as emails from "../emails";
import { COMPANY_SHEET_FILE, partnerPackAttachments, personalisedCompanySheet } from "../emails/partnerPack";
import type { AdminEmailKind, PartnerEmailData, PartnerEmailKind } from "../emails/templates/corporateReferral";
import {
  AppSetting,
  CorporateClient,
  CorporateOrder,
  CorporateReferral,
  CorporateReferralCommission,
  CorporateReferralEvent,
  CorporateReferralPartner,
  CorporateReferralPayment,
  Lead,
  User,
} from "../models";
import type { PartnerStatus, ReferralFlag, ReferralSource, ReferralStatus } from "../models/corporateReferral.model";
import { ApiError } from "../utils/ApiError";
import { logger } from "../utils/logger";
import { sendVerificationEmail } from "./auth.service";
import { generateAccessToken, issueRefreshToken } from "./token.service";

// ============================================================================================
// Paleon Corporate Training Referral Programme (2026-12-06)
//
// Flow: partner registers (pending) -> admin approves (active, gets code PCRxxxxxx and the link
// /corporate-training?ref=CODE) -> partner introduces a company (form) or the company arrives
// through the link (online order / enquiry carries the code) -> a CorporateReferral row holds
// the claim -> when Paleon RECEIVES money from that company (online order paid, or an invoice
// payment an admin records) a payment row + a PENDING commission line are created -> after the
// clearance period an admin approves it -> an admin records the payout (paid). Refunds reduce
// or void unpaid commission, or create a negative adjustment against paid commission.
//
// Commission is never created from a quotation: only received, eligible, ex-VAT money counts.
// The commission base is the net amount received (after the company's discount). Online
// corporate checkout prices never include VAT, so an order's total is already ex-VAT; admins
// enter ex-VAT figures for invoice payments.
//
// Attribution (owner, 2026-12-06): an introduction is credited for `attributionDays` (90) for
// the first paid order; once the company has paid, further payments within
// `repeatOrderMonths` (12) of the first payment also earn commission. The first valid claim wins;
// later claims by other partners are recorded as duplicates for admin review. Companies that
// are already Paleon customers are not eligible; companies already in the sales pipeline are
// flagged for review; partners can't refer themselves or their own employer.
// ============================================================================================

const round2 = (n: number) => Math.round(n * 100) / 100;
const num = (v: unknown) => Number(v ?? 0);

function addDays(d: Date, days: number): Date {
  return new Date(d.getTime() + days * 86_400_000);
}
function addMonths(d: Date, months: number): Date {
  const r = new Date(d);
  r.setMonth(r.getMonth() + months);
  return r;
}

// ---- settings ----------------------------------------------------------------------------

export async function getSettings(): Promise<CorporateReferralSettings> {
  const row = await AppSetting.findByPk(SETTINGS_KEY);
  const stored = (row?.value ?? {}) as Partial<CorporateReferralSettings>;
  return {
    ...DEFAULT_SETTINGS,
    ...stored,
    minimumPayout: { ...DEFAULT_SETTINGS.minimumPayout, ...(stored.minimumPayout ?? {}) },
  };
}

export async function updateSettings(patch: Partial<CorporateReferralSettings>, actorId: string) {
  const current = await getSettings();
  const next: CorporateReferralSettings = {
    ...current,
    ...patch,
    minimumPayout: { ...current.minimumPayout, ...(patch.minimumPayout ?? {}) },
  };
  if (!(next.commissionRate > 0 && next.commissionRate <= 0.5)) throw ApiError.badRequest("Commission rate must be between 0 and 50%");
  if (!(next.attributionDays >= 1 && next.attributionDays <= 730)) throw ApiError.badRequest("Attribution period must be 1–730 days");
  if (!(next.repeatOrderMonths >= 0 && next.repeatOrderMonths <= 60)) throw ApiError.badRequest("Repeat-order window must be 0–60 months");
  if (!(next.clearanceDays >= 0 && next.clearanceDays <= 180)) throw ApiError.badRequest("Clearance period must be 0–180 days");
  await AppSetting.upsert({ key: SETTINGS_KEY, value: next });
  await logEvent({ actorUserId: actorId, action: "settings_updated", details: { before: current, after: next } });
  return next;
}

// ---- helpers -----------------------------------------------------------------------------

const LEGAL_SUFFIXES = new Set([
  "ltd", "limited", "plc", "inc", "incorporated", "llc", "llp", "lp", "pty", "proprietary", "co", "company", "corp",
  "corporation", "the", "rc", "nig", "nigeria", "sa", "ke", "gh", "uk",
]);

/** "The ABC Company (Nigeria) Ltd." -> "abc". Used to spot the same company twice. */
export function companyKey(name: string): string {
  const words = name
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .split(" ")
    .filter(Boolean);
  const kept = words.filter((w) => !LEGAL_SUFFIXES.has(w));
  return (kept.length ? kept : words).join("");
}

/** Business domain from a website or an email address; null for personal mailboxes. */
export function domainFrom(value: string | null | undefined): string | null {
  if (!value) return null;
  const v = value.trim().toLowerCase();
  let host: string;
  if (v.includes("@")) host = v.split("@").pop() ?? "";
  else {
    try {
      host = new URL(/^https?:\/\//.test(v) ? v : `https://${v}`).hostname;
    } catch {
      return null;
    }
  }
  host = host.replace(/^www\./, "");
  if (!host.includes(".") || FREE_EMAIL_DOMAINS.has(host)) return null;
  return host;
}

function generateCode(): string {
  const bytes = crypto.randomBytes(6);
  let s = PARTNER_CODE_PREFIX;
  for (const b of bytes) s += PARTNER_CODE_ALPHABET[b % PARTNER_CODE_ALPHABET.length];
  return s;
}

async function uniqueCode(): Promise<string> {
  for (let i = 0; i < 8; i++) {
    const code = generateCode();
    if (!(await CorporateReferralPartner.findOne({ where: { code } }))) return code;
  }
  throw new Error("Could not generate a unique partner code");
}

export function referralLink(code: string): string {
  return `${config.corsOrigin.replace(/\/$/, "")}/corporate-training?ref=${code}`;
}

export function normaliseCode(code: unknown): string | null {
  if (typeof code !== "string") return null;
  const c = code.trim().toUpperCase();
  return PARTNER_CODE_PATTERN.test(c) ? c : null;
}

async function logEvent(e: {
  referralId?: string | null;
  partnerId?: string | null;
  actorUserId?: string | null;
  action: string;
  details?: Record<string, unknown> | null;
}) {
  try {
    await CorporateReferralEvent.create({
      referralId: e.referralId ?? null,
      partnerId: e.partnerId ?? null,
      actorUserId: e.actorUserId ?? null,
      action: e.action,
      details: e.details ?? null,
    });
  } catch (err) {
    logger.error(`Failed to write corporate referral event ${e.action}`, err);
  }
}

function money(currency: string, amount: number): string {
  const symbols: Record<string, string> = { NGN: "₦", GHS: "GH₵", KES: "KSh ", ZAR: "R", GBP: "£" };
  const sym = symbols[currency] ?? `${currency} `;
  return `${amount < 0 ? "-" : ""}${sym}${Math.abs(amount).toLocaleString("en-GB", { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
}

async function partnerUser(partner: CorporateReferralPartner): Promise<User> {
  const user = await User.findByPk(partner.userId);
  if (!user) throw new Error(`User missing for partner ${partner.id}`);
  return user;
}

async function emailPartner(partner: CorporateReferralPartner, kind: PartnerEmailKind, extra: Partial<PartnerEmailData> = {}) {
  try {
    const user = await partnerUser(partner);
    // The partner pack (2026-12-07): the whole pack on registration, and the company overview
    // again on approval, each with the partner's name and referral ID on the overview.
    if (kind === "registered" || kind === "approved") {
      const pack = await partnerPackAttachments({ name: `${user.firstName} ${user.lastName}`, code: partner.code, link: partner.status === "active" ? referralLink(partner.code) : undefined });
      extra = { ...extra, attachments: kind === "registered" ? pack : pack.filter((a) => a.filename === COMPANY_SHEET_FILE) };
    }
    await emails.sendPartnerEmail(kind, { to: user.email, firstName: user.firstName, ...extra });
  } catch (err) {
    logger.error(`Failed to email partner ${partner.id} (${kind})`, err);
  }
}

async function emailAdmin(kind: AdminEmailKind, lines: string[]) {
  try {
    await emails.sendReferralAdminEmail(kind, lines);
  } catch (err) {
    logger.error(`Failed to send referral admin email (${kind})`, err);
  }
}

// ---- partner registration ------------------------------------------------------------------

export interface PartnerProfileInput {
  phone: string;
  country: string;
  city: string;
  background: string;
  organisation?: string | null;
  introMethod: string;
  payoutCurrency?: string | null;
  acceptTerms: true;
}

export interface PartnerRegisterInput extends PartnerProfileInput {
  firstName: string;
  lastName: string;
  email: string;
  password: string;
}

async function createPartnerProfile(user: User, input: PartnerProfileInput): Promise<CorporateReferralPartner> {
  const partner = await CorporateReferralPartner.create({
    userId: user.id,
    code: await uniqueCode(),
    phone: input.phone.trim(),
    country: input.country.trim(),
    city: input.city.trim(),
    background: input.background.trim(),
    organisation: input.organisation?.trim() || null,
    introMethod: input.introMethod.trim(),
    payoutCurrency: input.payoutCurrency ?? null,
    payoutDetails: null,
    termsVersion: TERMS_VERSION,
    termsAcceptedAt: new Date(),
  });
  await user.update({ profileData: { ...(user.profileData ?? {}), corporateReferralPartner: true } });
  await logEvent({ partnerId: partner.id, actorUserId: user.id, action: "partner_registered", details: { termsVersion: TERMS_VERSION } });
  await emailPartner(partner, "registered");
  await emailAdmin("partner_registered", [
    `Partner: ${user.firstName} ${user.lastName} <${user.email}>`,
    `Phone: ${partner.phone}`,
    `Location: ${partner.city}, ${partner.country}`,
    `Background: ${partner.background}${partner.organisation ? ` at ${partner.organisation}` : ""}`,
    `How they'll introduce companies: ${partner.introMethod}`,
    "Approve or decline them on the Partners tab once their email is verified.",
  ]);
  return partner;
}

/** Public: new account + partner profile (pending). Returns tokens so the browser is signed in. */
export async function registerPartner(input: PartnerRegisterInput) {
  const email = input.email.trim().toLowerCase();
  if (await User.findOne({ where: { email } })) {
    throw ApiError.conflict("An account with this email already exists. Log in, then apply from your partner page.", {
      code: "ACCOUNT_EXISTS",
    });
  }
  const user = await User.create({
    email,
    passwordHash: await bcrypt.hash(input.password, config.bcryptSaltRounds),
    firstName: input.firstName.trim(),
    lastName: input.lastName.trim(),
    location: input.country.trim(),
    country: "NG",
    profileData: { phone: input.phone.trim() },
  } as never);
  const partner = await createPartnerProfile(user, input);
  sendVerificationEmail(user);
  return { user, partner, accessToken: generateAccessToken(user), refreshToken: await issueRefreshToken(user.id) };
}

/** A signed-in portal user applies to become a partner. */
export async function applyAsPartner(userId: string, input: PartnerProfileInput) {
  const user = await User.findByPk(userId);
  if (!user) throw ApiError.notFound("User not found");
  if (await CorporateReferralPartner.findOne({ where: { userId } })) throw ApiError.conflict("You are already registered as a referral partner");
  if (user.role === "admin") throw ApiError.forbidden("Paleon staff accounts can't be referral partners");
  return createPartnerProfile(user, input);
}

async function requirePartner(userId: string): Promise<CorporateReferralPartner> {
  const partner = await CorporateReferralPartner.findOne({ where: { userId } });
  if (!partner) throw ApiError.notFound("You are not registered as a referral partner", { code: "NOT_A_PARTNER" });
  return partner;
}

async function requireActivePartner(userId: string): Promise<{ partner: CorporateReferralPartner; user: User }> {
  const partner = await requirePartner(userId);
  if (partner.status !== "active") {
    throw ApiError.forbidden(
      partner.status === "pending"
        ? "Your partner account is waiting for approval. You can introduce companies once it is approved."
        : "Your partner account is not active.",
      { code: "PARTNER_NOT_ACTIVE" },
    );
  }
  return { partner, user: await partnerUser(partner) };
}

export async function updatePayoutDetails(
  userId: string,
  input: { payoutCurrency: string; details: Record<string, string> },
) {
  const partner = await requirePartner(userId);
  await partner.update({ payoutCurrency: input.payoutCurrency, payoutDetails: input.details });
  await logEvent({ partnerId: partner.id, actorUserId: userId, action: "payout_details_updated" });
  return partner;
}

// ---- attribution ---------------------------------------------------------------------------

interface CompanyIdentity {
  key: string;
  domain: string | null;
  email: string | null;
}

function identityOf(name: string, website?: string | null, email?: string | null): CompanyIdentity {
  return {
    key: companyKey(name),
    domain: domainFrom(website) ?? domainFrom(email),
    email: email?.trim().toLowerCase() || null,
  };
}

function matchWhere(id: CompanyIdentity) {
  const or: object[] = [{ companyKey: id.key }];
  if (id.domain) or.push({ companyDomain: id.domain });
  if (id.email) or.push({ contactEmail: id.email });
  return { [Op.or]: or };
}

/** Is this claim still inside its attribution / repeat-order window? */
export function claimIsLive(r: CorporateReferral, at = new Date()): boolean {
  if (r.status === "rejected") return false;
  if (r.flag === "duplicate" || r.flag === "existing_customer" || r.flag === "self_referral") return false;
  if (r.firstPaidAt) return Boolean(r.commissionWindowEndsAt && at <= r.commissionWindowEndsAt);
  return at <= r.attributionExpiresAt;
}

/** The first live claim on a company, whichever partner holds it. */
export async function findLiveClaim(id: CompanyIdentity, at = new Date()): Promise<CorporateReferral | null> {
  const rows = await CorporateReferral.findAll({ where: matchWhere(id), order: [["createdAt", "ASC"]] });
  return rows.find((r) => claimIsLive(r, at)) ?? null;
}

async function isExistingCustomer(id: CompanyIdentity, exceptReferralId?: string): Promise<boolean> {
  const clients = await CorporateClient.findAll({ attributes: ["name", "contactEmail", "emailDomain", "clientType"] });
  for (const c of clients) {
    if (c.clientType && c.clientType !== "company") continue;
    if (companyKey(c.name) === id.key) return true;
    if (id.domain && (domainFrom(c.contactEmail) === id.domain || c.emailDomain === id.domain)) return true;
  }
  const paid = await CorporateOrder.findAll({ where: { status: "paid", orderType: "company" }, attributes: ["organisation", "contactEmail", "referralId"] });
  return paid.some(
    (o) =>
      (!exceptReferralId || o.referralId !== exceptReferralId) &&
      (companyKey(o.organisation) === id.key || (id.domain !== null && domainFrom(o.contactEmail) === id.domain)),
  );
}

const CORPORATE_LEAD_SOURCES = ["corporate-ai-workflow", "cybersecure-workforce", "ai-cyber-accelerator", "ai-cyber-readiness"];

async function isExistingProspect(id: CompanyIdentity, lookbackDays: number, excludeLeadId?: string | null): Promise<boolean> {
  const since = addDays(new Date(), -lookbackDays);
  const leads = await Lead.findAll({
    where: { createdAt: { [Op.gte]: since }, source: { [Op.or]: [{ [Op.in]: CORPORATE_LEAD_SOURCES }, { [Op.like]: "corporate%" }] } },
    attributes: ["id", "email", "sector", "source"],
  });
  return leads.some(
    (l) =>
      l.id !== excludeLeadId &&
      l.source !== "corporate-referral" &&
      ((id.domain !== null && domainFrom(l.email) === id.domain) || (l.sector ? companyKey(l.sector) === id.key : false)),
  );
}

function isSelfReferral(id: CompanyIdentity, partner: CorporateReferralPartner, user: User): boolean {
  const own = user.email.toLowerCase();
  if (id.email && id.email === own) return true;
  const ownDomain = domainFrom(own);
  if (ownDomain && id.domain === ownDomain) return true;
  if (partner.organisation && companyKey(partner.organisation) === id.key) return true;
  return false;
}

// ---- introductions -------------------------------------------------------------------------

export interface IntroductionInput {
  companyName: string;
  website?: string | null;
  country: string;
  industry: string;
  contactName: string;
  contactTitle: string;
  contactEmail: string;
  contactPhone: string;
  estimatedEmployees: number;
  trainingInterests: string[];
  notes?: string | null;
  contactConsent: boolean;
  lawfulBasisConfirmed: true;
}

/** Leads store a 2-letter code: the four markets by name or code, anything else "XX". */
function leadCountry(country: string | null): string {
  const c = (country ?? "").trim().toLowerCase();
  for (const [code, info] of Object.entries(COUNTRIES)) {
    if (c === code.toLowerCase() || c === info.name.toLowerCase()) return code;
  }
  return "XX";
}

async function createLeadFor(referral: CorporateReferral, partnerName: string): Promise<string | null> {
  if (!referral.contactEmail || !referral.contactName) return null;
  const now = new Date();
  try {
    const lead = await Lead.create({
      name: referral.contactName,
      email: referral.contactEmail,
      phone: referral.contactPhone,
      course: "Corporate referral",
      source: "corporate-referral",
      sector: referral.companyName,
      interest: referral.trainingInterests.join(", ") || null,
      country: leadCountry(referral.country),
      marketingConsentAt: null,
      details: {
        organisation: referral.companyName,
        employees: String(referral.estimatedEmployees ?? ""),
        referredBy: partnerName,
        referralId: referral.id,
        ...(referral.contactTitle ? { jobTitle: referral.contactTitle } : {}),
      },
      // A referred company is not a learner: stamp the nurture emails as done so they skip it.
      welcomeEmailSentAt: now,
      followUp1SentAt: now,
      followUp2SentAt: now,
      followUp3SentAt: now,
    } as never);
    return lead.id;
  } catch (err) {
    logger.error(`Failed to create lead for corporate referral ${referral.id}`, err);
    return null;
  }
}

/** The partner's introduction form. Scenario rules are in the header comment. */
export async function introduceCompany(userId: string, input: IntroductionInput) {
  const { partner, user } = await requireActivePartner(userId);
  if (!user.emailVerifiedAt) throw ApiError.forbidden("Please verify your email address first.", { code: "EMAIL_NOT_VERIFIED" });
  const settings = await getSettings();
  const id = identityOf(input.companyName, input.website, input.contactEmail);
  const now = new Date();

  // The same partner introducing the same company again: refuse, nothing is created.
  const mine = await CorporateReferral.findAll({ where: { ...matchWhere(id), partnerId: partner.id } });
  if (mine.some((r) => r.status !== "rejected" && claimIsLive(r, now))) {
    throw ApiError.conflict("You have already introduced this company. You can follow it on your dashboard.", {
      code: "DUPLICATE_INTRODUCTION",
    });
  }

  let status: ReferralStatus = "new";
  let flag: ReferralFlag | null = null;
  let duplicateOfId: string | null = null;
  const claim = await findLiveClaim(id, now);
  if (claim && claim.partnerId !== partner.id) {
    status = "under_review";
    flag = "duplicate";
    duplicateOfId = claim.id;
  } else if (isSelfReferral(id, partner, user)) {
    status = "rejected";
    flag = "self_referral";
  } else if (await isExistingCustomer(id)) {
    status = "rejected";
    flag = "existing_customer";
  } else if (await isExistingProspect(id, settings.attributionDays)) {
    status = "under_review";
    flag = "existing_prospect";
  }

  const referral = await CorporateReferral.create({
    partnerId: partner.id,
    companyName: input.companyName.trim(),
    companyKey: id.key,
    companyDomain: id.domain,
    website: input.website?.trim() || null,
    country: input.country,
    industry: input.industry,
    contactName: input.contactName.trim(),
    contactTitle: input.contactTitle.trim(),
    contactEmail: id.email,
    contactPhone: input.contactPhone.trim(),
    estimatedEmployees: input.estimatedEmployees,
    trainingInterests: input.trainingInterests,
    notes: input.notes?.trim() || null,
    contactConsent: input.contactConsent,
    source: "introduction",
    status,
    flag,
    duplicateOfId,
    attributionExpiresAt: addDays(now, settings.attributionDays),
    statusChangedAt: now,
  });
  await logEvent({
    referralId: referral.id,
    partnerId: partner.id,
    actorUserId: userId,
    action: "introduction_submitted",
    details: { status, flag, duplicateOfId, lawfulBasisConfirmed: true, contactConsent: input.contactConsent },
  });

  const partnerName = `${user.firstName} ${user.lastName}`;
  const summary = [
    `Company: ${referral.companyName}${referral.website ? ` (${referral.website})` : ""}, ${referral.country}, ${referral.industry}`,
    `Contact: ${referral.contactName}, ${referral.contactTitle} <${referral.contactEmail}> ${referral.contactPhone}`,
    `Estimated employees to train: ${referral.estimatedEmployees}`,
    `Interests: ${referral.trainingInterests.join(", ") || "not given"}`,
    `Introduced by: ${partnerName} (${partner.code})`,
    referral.notes ? `Notes: ${referral.notes}` : "",
    `Company agreed to be contacted: ${referral.contactConsent ? "yes" : "no — the partner will introduce us first"}`,
  ].filter(Boolean);

  if (status === "rejected") {
    await emailPartner(partner, "introduction_ineligible", { company: referral.companyName, reason: FLAG_LABELS[flag!].toLowerCase() });
    return referral;
  }
  await referral.update({ leadId: await createLeadFor(referral, partnerName) });

  if (flag === "duplicate") {
    const first = await CorporateReferral.findByPk(duplicateOfId!);
    const firstPartner = first ? await CorporateReferralPartner.findByPk(first.partnerId) : null;
    await emailAdmin("duplicate", [
      `Company: ${referral.companyName}`,
      `New claim by ${partnerName} (${partner.code}); first claim by partner ${firstPartner?.code ?? "?"} on ${first?.createdAt.toISOString().slice(0, 10)}.`,
      "The first valid introduction is credited. Resolve it on the Introductions tab.",
      ...summary,
    ]);
    await emailPartner(partner, "introduction_review", {
      company: referral.companyName,
      reason: "Another partner introduced this company before you, so it is under review.",
    });
  } else {
    await emailAdmin("introduction", [
      ...summary,
      flag === "existing_prospect" ? "NOTE: this company is already in the sales pipeline (a recent enquiry). Decide whether to accept it." : "",
    ].filter(Boolean));
    if (flag === "existing_prospect") {
      await emailPartner(partner, "introduction_review", {
        company: referral.companyName,
        reason: "The company had already been in touch with Paleon recently, so we need to check it first.",
      });
    } else {
      await emailPartner(partner, "introduction_submitted", { company: referral.companyName });
    }
    if (referral.contactConsent && referral.contactEmail && flag === null) {
      await emails.sendReferralCompanyEmail("introduction", {
        to: referral.contactEmail,
        contactName: referral.contactName,
        company: referral.companyName,
        partnerName,
      });
    }
  }
  return referral;
}

/**
 * A company arrived with a partner's code (online order or enquiry form). Returns the claim the
 * order/enquiry belongs to: an existing live claim on the company (first wins, whoever holds
 * it), else a new link referral for the code's partner, else null.
 */
export async function attributeCompany(input: {
  code?: string | null;
  companyName: string;
  contactName?: string | null;
  contactEmail?: string | null;
  contactPhone?: string | null;
  country?: string | null;
  estimatedEmployees?: number | null;
  trainingInterests?: string[];
  leadId?: string | null;
  source: string;
}): Promise<CorporateReferral | null> {
  const id = identityOf(input.companyName, null, input.contactEmail);
  const now = new Date();
  const claim = await findLiveClaim(id, now);
  if (claim) return claim;

  const code = normaliseCode(input.code);
  if (!code) return null;
  const partner = await CorporateReferralPartner.findOne({ where: { code } });
  if (!partner || partner.status !== "active") return null;
  const user = await partnerUser(partner);
  if (isSelfReferral(id, partner, user)) {
    await logEvent({ partnerId: partner.id, action: "link_self_referral_ignored", details: { company: input.companyName, source: input.source } });
    return null;
  }
  if (await isExistingCustomer(id)) {
    await logEvent({ partnerId: partner.id, action: "link_existing_customer_ignored", details: { company: input.companyName, source: input.source } });
    return null;
  }
  const settings = await getSettings();
  const prospect = await isExistingProspect(id, settings.attributionDays, input.leadId);
  const referral = await CorporateReferral.create({
    partnerId: partner.id,
    companyName: input.companyName.trim(),
    companyKey: id.key,
    companyDomain: id.domain,
    website: null,
    country: input.country ?? null,
    industry: null,
    contactName: input.contactName ?? null,
    contactTitle: null,
    contactEmail: id.email,
    contactPhone: input.contactPhone ?? null,
    estimatedEmployees: input.estimatedEmployees ?? null,
    trainingInterests: input.trainingInterests ?? [],
    notes: `Arrived through the partner's referral link (${input.source}).`,
    contactConsent: true,
    source: "link" as ReferralSource,
    status: prospect ? "under_review" : "new",
    flag: prospect ? "existing_prospect" : null,
    leadId: input.leadId ?? null,
    attributionExpiresAt: addDays(now, settings.attributionDays),
    statusChangedAt: now,
  });
  await logEvent({ referralId: referral.id, partnerId: partner.id, action: "link_referral_created", details: { source: input.source, prospect } });
  await emailPartner(partner, prospect ? "introduction_review" : "introduction_submitted", {
    company: referral.companyName,
    reason: prospect ? "The company had already been in touch with Paleon recently, so we need to check it first." : undefined,
  });
  await emailAdmin("introduction", [
    `Company: ${referral.companyName} (came through a referral link, ${input.source})`,
    `Contact: ${referral.contactName ?? ""} <${referral.contactEmail ?? ""}>`,
    `Partner: ${user.firstName} ${user.lastName} (${partner.code})`,
    prospect ? "NOTE: this company was already in the sales pipeline. Decide whether to accept it." : "",
  ].filter(Boolean));
  return referral;
}

// ---- payments & commission ------------------------------------------------------------------

/** Window check for a payment received at `at`. */
function paymentInWindow(r: CorporateReferral, at: Date): boolean {
  if (r.firstPaidAt) return Boolean(r.commissionWindowEndsAt && at <= r.commissionWindowEndsAt);
  return at <= r.attributionExpiresAt;
}

export interface PaymentInput {
  currency: string;
  grossAmount: number;
  discountAmount: number;
  /** Ex-VAT amount actually received. Defaults to gross - discount. */
  netAmount?: number;
  receivedAt: Date;
  invoiceRef?: string | null;
  notes?: string | null;
  source: "online" | "manual";
  corporateOrderId?: string | null;
  recordedBy?: string | null;
}

/**
 * Records money received from a referred company and, if eligible, a PENDING commission line.
 * Partial payments: call once per payment; each earns commission on its own amount.
 */
export async function recordPayment(referralId: string, p: PaymentInput) {
  const referral = await CorporateReferral.findByPk(referralId);
  if (!referral) throw ApiError.notFound("Referral not found");
  const net = round2(p.netAmount ?? p.grossAmount - p.discountAmount);
  if (!(net > 0)) throw ApiError.badRequest("The amount received must be more than zero");
  if (p.discountAmount < 0 || p.discountAmount > p.grossAmount) throw ApiError.badRequest("The discount can't be more than the training value");
  if (p.corporateOrderId && (await CorporateReferralPayment.findOne({ where: { corporateOrderId: p.corporateOrderId } }))) {
    return { payment: null, commission: null, reason: "already recorded" as const };
  }
  const settings = await getSettings();
  const partner = await CorporateReferralPartner.findByPk(referral.partnerId);
  if (!partner) throw new Error("Partner missing");

  const payment = await CorporateReferralPayment.create({
    referralId: referral.id,
    corporateOrderId: p.corporateOrderId ?? null,
    invoiceRef: p.invoiceRef ?? null,
    currency: p.currency,
    grossAmount: round2(p.grossAmount),
    discountAmount: round2(p.discountAmount),
    netAmount: net,
    receivedAt: p.receivedAt,
    source: p.source,
    notes: p.notes ?? null,
    recordedBy: p.recordedBy ?? null,
  });

  // Why a payment might not earn commission.
  let ineligible: string | null = null;
  if (referral.status === "rejected" || ["duplicate", "existing_customer", "self_referral"].includes(referral.flag ?? "")) {
    ineligible = "the introduction is not eligible";
  } else if (!paymentInWindow(referral, p.receivedAt)) {
    ineligible = referral.firstPaidAt ? "the repeat-order window has ended" : "the attribution period had ended";
  }

  const firstPayment = !referral.firstPaidAt && !ineligible;
  if (firstPayment) {
    await referral.update({
      firstPaidAt: p.receivedAt,
      commissionWindowEndsAt: addMonths(p.receivedAt, settings.repeatOrderMonths),
      status: "won",
      statusChangedAt: new Date(),
    });
  }
  await logEvent({
    referralId: referral.id,
    partnerId: partner.id,
    actorUserId: p.recordedBy ?? null,
    action: "payment_recorded",
    details: { paymentId: payment.id, currency: p.currency, net, source: p.source, ineligible },
  });

  const amountLabel = money(p.currency, net);
  await emailAdmin("payment_received", [
    `Company: ${referral.companyName}`,
    `Received: ${amountLabel} ex-VAT (${p.source === "online" ? "online order" : "recorded by an admin"}${p.invoiceRef ? `, ${p.invoiceRef}` : ""})`,
    ineligible ? `No commission: ${ineligible}.` : `Partner ${partner.code} earns ${money(p.currency, round2(net * settings.commissionRate))} (pending).`,
  ]);
  if (ineligible) return { payment, commission: null, reason: ineligible };

  const commission = await CorporateReferralCommission.create({
    referralId: referral.id,
    partnerId: partner.id,
    paymentId: payment.id,
    kind: "commission",
    currency: p.currency,
    eligibleAmount: net,
    rate: settings.commissionRate,
    amount: round2(net * settings.commissionRate),
    status: "pending",
    clearsAt: addDays(p.receivedAt, settings.clearanceDays),
  });
  await logEvent({ referralId: referral.id, partnerId: partner.id, action: "commission_created", details: { commissionId: commission.id, amount: num(commission.amount) } });
  if (firstPayment) await emailPartner(partner, "sale_won", { company: referral.companyName });
  await emailPartner(partner, "commission_pending", { company: referral.companyName, amount: money(p.currency, num(commission.amount)) });
  await emailAdmin("commission_awaiting_approval", [
    `Company: ${referral.companyName}`,
    `Commission: ${money(p.currency, num(commission.amount))} for partner ${partner.code}, can be approved from ${commission.clearsAt!.toISOString().slice(0, 10)}.`,
  ]);
  return { payment, commission, reason: null };
}

/** A refund to the company: unpaid commission shrinks (or is voided); paid commission gets a negative adjustment. */
export async function recordRefund(paymentId: string, amount: number, note: string | null, actorId: string | null) {
  const payment = await CorporateReferralPayment.findByPk(paymentId);
  if (!payment) throw ApiError.notFound("Payment not found");
  const remaining = round2(num(payment.netAmount) - num(payment.refundedAmount));
  if (!(amount > 0) || amount > remaining + 0.001) throw ApiError.badRequest(`Refund must be between 0 and ${remaining}`);
  await payment.update({ refundedAmount: round2(num(payment.refundedAmount) + amount) });
  const referral = (await CorporateReferral.findByPk(payment.referralId))!;
  const partner = (await CorporateReferralPartner.findByPk(referral.partnerId))!;

  const commission = await CorporateReferralCommission.findOne({ where: { paymentId, kind: "commission" } });
  let change = 0;
  if (commission && commission.status !== "void") {
    const rate = num(commission.rate);
    if (commission.status === "paid") {
      change = -round2(amount * rate);
      await CorporateReferralCommission.create({
        referralId: referral.id,
        partnerId: partner.id,
        paymentId,
        kind: "refund_adjustment",
        currency: commission.currency,
        eligibleAmount: -round2(amount),
        rate,
        amount: change,
        status: "pending",
        clearsAt: new Date(),
        notes: note ?? "Refund on a payment whose commission was already paid",
      });
    } else {
      const eligible = round2(num(payment.netAmount) - num(payment.refundedAmount));
      const newAmount = round2(eligible * rate);
      change = round2(newAmount - num(commission.amount));
      await commission.update({
        eligibleAmount: eligible,
        amount: newAmount,
        status: newAmount <= 0 ? "void" : commission.status,
        notes: [commission.notes, `Refund of ${amount}${note ? `: ${note}` : ""}`].filter(Boolean).join(" | "),
      });
    }
  }
  await logEvent({ referralId: referral.id, partnerId: partner.id, actorUserId: actorId, action: "refund_recorded", details: { paymentId, amount, commissionChange: change, note } });
  if (change !== 0) await emailPartner(partner, "commission_adjusted", { company: referral.companyName, amount: money(payment.currency, change) });
  return { payment, commissionChange: change };
}

/** Hook: an online corporate order has just been paid and set up (corporateOrder.service). */
export async function onCorporateOrderPaid(order: CorporateOrder, amountReceived: number, listTotal: number) {
  if (order.orderType !== "company") return;
  let referralId = order.referralId;
  if (!referralId) {
    // The company may have been introduced (form) without using the link: match it now.
    const claim = await findLiveClaim(identityOf(order.organisation, null, order.contactEmail), order.paidAt ?? new Date());
    if (!claim) return;
    referralId = claim.id;
    await order.update({ referralId });
  }
  const net = Math.min(amountReceived, Number(order.total));
  await recordPayment(referralId, {
    currency: order.currency,
    grossAmount: Math.max(listTotal, net),
    discountAmount: Math.max(0, round2(listTotal - Number(order.total))),
    netAmount: net,
    receivedAt: order.paidAt ?? new Date(),
    invoiceRef: order.txRef,
    source: "online",
    corporateOrderId: order.id,
  });
}

// ---- admin: commissions --------------------------------------------------------------------

export async function approveCommission(id: string, actorId: string, override = false) {
  const c = await CorporateReferralCommission.findByPk(id);
  if (!c) throw ApiError.notFound("Commission not found");
  if (c.status !== "pending") throw ApiError.conflict(`This commission is already ${c.status}`);
  if (c.clearsAt && c.clearsAt > new Date() && !override) {
    throw ApiError.conflict(`The payment hasn't cleared yet: this can be approved from ${c.clearsAt.toISOString().slice(0, 10)}.`, {
      code: "NOT_CLEARED",
    });
  }
  const referral = (await CorporateReferral.findByPk(c.referralId))!;
  if (referral.flag === "duplicate" || referral.flag === "disputed") {
    throw ApiError.conflict("Resolve the duplicate or dispute on this introduction before approving commission");
  }
  await c.update({ status: "approved", approvedAt: new Date(), approvedBy: actorId });
  await logEvent({ referralId: c.referralId, partnerId: c.partnerId, actorUserId: actorId, action: "commission_approved", details: { commissionId: id, override } });
  const partner = (await CorporateReferralPartner.findByPk(c.partnerId))!;
  const settings = await getSettings();
  if (num(c.amount) > 0) {
    await emailPartner(partner, "commission_approved", { company: referral.companyName, amount: money(c.currency, num(c.amount)), schedule: settings.payoutSchedule });
  }
  await emailAdmin("commission_payment_due", [
    `Partner: ${partner.code}`,
    `Company: ${referral.companyName}`,
    `Amount: ${money(c.currency, num(c.amount))}`,
  ]);
  return c;
}

export async function voidCommission(id: string, note: string, actorId: string) {
  const c = await CorporateReferralCommission.findByPk(id);
  if (!c) throw ApiError.notFound("Commission not found");
  if (c.status === "paid") throw ApiError.conflict("Paid commission can't be voided; record a refund instead");
  await c.update({ status: "void", notes: [c.notes, `Voided: ${note}`].filter(Boolean).join(" | ") });
  await logEvent({ referralId: c.referralId, partnerId: c.partnerId, actorUserId: actorId, action: "commission_voided", details: { commissionId: id, note } });
  return c;
}

/** Records one payout to a partner covering several approved lines (same partner, same currency). */
export async function markCommissionsPaid(
  ids: string[],
  input: { payoutReference: string; paidAt: Date; override?: boolean },
  actorId: string,
) {
  const lines = await CorporateReferralCommission.findAll({ where: { id: ids } });
  if (lines.length !== ids.length) throw ApiError.badRequest("Some commission lines were not found");
  if (lines.some((l) => l.status !== "approved")) throw ApiError.conflict("Only approved commission can be marked paid");
  const partners = new Set(lines.map((l) => l.partnerId));
  const currencies = new Set(lines.map((l) => l.currency));
  if (partners.size !== 1 || currencies.size !== 1) throw ApiError.badRequest("A payout covers one partner in one currency");
  const currency = lines[0].currency;
  const total = round2(lines.reduce((s, l) => s + num(l.amount), 0));
  const settings = await getSettings();
  const min = settings.minimumPayout[currency] ?? 0;
  if (total <= 0) throw ApiError.badRequest("The payout total must be more than zero");
  if (total < min && !input.override) {
    throw ApiError.conflict(`This payout (${money(currency, total)}) is below the minimum payout of ${money(currency, min)}`, { code: "BELOW_MINIMUM" });
  }
  for (const l of lines) await l.update({ status: "paid", paidAt: input.paidAt, payoutReference: input.payoutReference });
  const partner = (await CorporateReferralPartner.findByPk(lines[0].partnerId))!;
  await logEvent({ partnerId: partner.id, actorUserId: actorId, action: "commission_paid", details: { ids, total, currency, reference: input.payoutReference } });
  await emailPartner(partner, "commission_paid", { amount: money(currency, total), reason: input.payoutReference });
  return { total, currency };
}

// ---- admin: partners & introductions ------------------------------------------------------

export async function setPartnerStatus(id: string, status: PartnerStatus, note: string | null, actorId: string) {
  const partner = await CorporateReferralPartner.findByPk(id);
  if (!partner) throw ApiError.notFound("Partner not found");
  const user = await partnerUser(partner);
  if (status === "active" && !user.emailVerifiedAt) {
    throw ApiError.conflict("This partner hasn't verified their email address yet", { code: "EMAIL_NOT_VERIFIED" });
  }
  const was = partner.status;
  await partner.update({
    status,
    statusNote: note,
    ...(status === "active" && !partner.approvedAt ? { approvedAt: new Date(), approvedBy: actorId } : {}),
  });
  await logEvent({ partnerId: id, actorUserId: actorId, action: "partner_status", details: { from: was, to: status, note } });
  if (status === "active" && was !== "active") await emailPartner(partner, "approved", { code: partner.code, link: referralLink(partner.code) });
  if ((status === "suspended" || status === "deactivated") && was === "active") await emailPartner(partner, "suspended", { reason: note ?? undefined });
  return partner;
}

export interface ReferralUpdate {
  status?: ReferralStatus;
  assignedTo?: string | null;
  adminNote?: string | null;
  lostReason?: string | null;
  clearFlag?: boolean;
  flag?: ReferralFlag | null;
  disputeNote?: string | null;
  reassignToPartnerId?: string;
  attributionExpiresAt?: Date;
  quote?: { currency: string; seats: number; gross: number; discount: number; reference?: string | null } | null;
}

const PARTNER_STATUS_EMAILS: Partial<Record<ReferralStatus, PartnerEmailKind>> = {
  contacted: "company_contacted",
  quotation_sent: "quotation_issued",
  lost: "referral_lost",
  rejected: "introduction_ineligible",
};

export async function updateReferral(id: string, u: ReferralUpdate, actorId: string) {
  const r = await CorporateReferral.findByPk(id);
  if (!r) throw ApiError.notFound("Introduction not found");
  const before = r.toJSON();
  const changes: Partial<CorporateReferral> = {};
  if (u.assignedTo !== undefined) changes.assignedTo = u.assignedTo;
  if (u.adminNote !== undefined) changes.adminNote = u.adminNote;
  if (u.disputeNote !== undefined) changes.disputeNote = u.disputeNote;
  if (u.attributionExpiresAt) changes.attributionExpiresAt = u.attributionExpiresAt;
  if (u.flag !== undefined) changes.flag = u.flag;
  if (u.clearFlag) {
    changes.flag = null;
    changes.duplicateOfId = null;
  }
  if (u.reassignToPartnerId && u.reassignToPartnerId !== r.partnerId) {
    const to = await CorporateReferralPartner.findByPk(u.reassignToPartnerId);
    if (!to) throw ApiError.badRequest("Partner to reassign to was not found");
    if ((await CorporateReferralCommission.count({ where: { referralId: id, status: ["approved", "paid"] } })) > 0) {
      throw ApiError.conflict("Commission on this introduction is already approved or paid; it can't be reassigned");
    }
    changes.partnerId = to.id;
    await CorporateReferralCommission.update({ partnerId: to.id }, { where: { referralId: id, status: "pending" } });
  }
  if (u.quote) {
    changes.quoteCurrency = u.quote.currency;
    changes.quoteSeats = u.quote.seats;
    changes.quoteGross = String(round2(u.quote.gross));
    changes.quoteDiscount = String(round2(u.quote.discount));
    changes.quoteReference = u.quote.reference ?? null;
  }
  const statusChanged = u.status && u.status !== r.status;
  if (statusChanged) {
    changes.status = u.status;
    changes.statusChangedAt = new Date();
  }
  await r.update(changes);
  await logEvent({ referralId: id, partnerId: r.partnerId, actorUserId: actorId, action: "referral_updated", details: { before, changes } });

  const partner = (await CorporateReferralPartner.findByPk(r.partnerId))!;
  const accepted =
    (statusChanged && ["new", "under_review"].includes(String(before.status)) && !["rejected", "lost"].includes(u.status!)) ||
    (u.clearFlag && before.flag);
  if (accepted) await emailPartner(partner, "referral_accepted", { company: r.companyName });
  if (statusChanged) {
    const kind = PARTNER_STATUS_EMAILS[u.status!];
    if (kind) {
      const quoteNet = r.quoteGross ? num(r.quoteGross) - num(r.quoteDiscount) : null;
      await emailPartner(partner, kind, {
        company: r.companyName,
        amount: quoteNet && r.quoteCurrency ? money(r.quoteCurrency, quoteNet) : undefined,
        reason: u.status === "lost" ? u.lostReason ?? undefined : u.status === "rejected" ? (r.adminNote ?? "it does not meet the programme terms") : undefined,
      });
    }
  }
  if (u.quote) {
    await emailAdmin("quotation", [
      `Company: ${r.companyName}`,
      `Quotation: ${u.quote.seats} learners, ${money(u.quote.currency, u.quote.gross)} less ${money(u.quote.currency, u.quote.discount)} discount${u.quote.reference ? ` (${u.quote.reference})` : ""}`,
      `Potential commission if paid in full: ${money(u.quote.currency, round2((u.quote.gross - u.quote.discount) * (await getSettings()).commissionRate))}`,
    ]);
  }
  return r;
}

export async function emailCompany(id: string, kind: "assessment" | "quote_followup", actorId: string) {
  const r = await CorporateReferral.findByPk(id);
  if (!r) throw ApiError.notFound("Introduction not found");
  if (!r.contactEmail) throw ApiError.badRequest("This introduction has no contact email");
  if (!r.contactConsent) throw ApiError.conflict("The company hasn't agreed to be contacted yet");
  const partner = (await CorporateReferralPartner.findByPk(r.partnerId))!;
  const user = await partnerUser(partner);
  await emails.sendReferralCompanyEmail(kind, {
    to: r.contactEmail,
    contactName: r.contactName,
    company: r.companyName,
    partnerName: `${user.firstName} ${user.lastName}`,
  });
  await logEvent({ referralId: id, partnerId: r.partnerId, actorUserId: actorId, action: `company_email_${kind}` });
}

/** Admin creates an introduction on a partner's behalf (e.g. introduced by email). Same rules, no partner email checks. */
export async function adminCreateReferral(partnerId: string, input: Omit<IntroductionInput, "lawfulBasisConfirmed">, actorId: string) {
  const partner = await CorporateReferralPartner.findByPk(partnerId);
  if (!partner) throw ApiError.notFound("Partner not found");
  const settings = await getSettings();
  const id = identityOf(input.companyName, input.website, input.contactEmail);
  const claim = await findLiveClaim(id);
  const now = new Date();
  const referral = await CorporateReferral.create({
    partnerId,
    companyName: input.companyName.trim(),
    companyKey: id.key,
    companyDomain: id.domain,
    website: input.website ?? null,
    country: input.country,
    industry: input.industry,
    contactName: input.contactName,
    contactTitle: input.contactTitle,
    contactEmail: id.email,
    contactPhone: input.contactPhone,
    estimatedEmployees: input.estimatedEmployees,
    trainingInterests: input.trainingInterests,
    notes: input.notes ?? null,
    contactConsent: input.contactConsent,
    source: "admin",
    status: claim ? "under_review" : "new",
    flag: claim && claim.partnerId !== partnerId ? "duplicate" : (await isExistingCustomer(id)) ? "existing_customer" : null,
    duplicateOfId: claim && claim.partnerId !== partnerId ? claim.id : null,
    attributionExpiresAt: addDays(now, settings.attributionDays),
    statusChangedAt: now,
  });
  await logEvent({ referralId: referral.id, partnerId, actorUserId: actorId, action: "admin_created_referral" });
  return referral;
}

// ---- read models ---------------------------------------------------------------------------

function commissionStage(lines: CorporateReferralCommission[]): string | null {
  const live = lines.filter((l) => l.status !== "void" && l.kind === "commission");
  if (!live.length) return null;
  if (live.some((l) => l.status === "pending")) return "commission_pending";
  if (live.some((l) => l.status === "approved")) return "commission_approved";
  return "commission_paid";
}

function sumBy<T>(rows: T[], cur: (r: T) => string, amt: (r: T) => number) {
  const out: Record<string, number> = {};
  for (const r of rows) out[cur(r)] = round2((out[cur(r)] ?? 0) + amt(r));
  return out;
}

/** The partner's own company overview, with their name and referral ID filled in (2026-12-07). */
export async function partnerCompanySheet(userId: string): Promise<Buffer | null> {
  const partner = await CorporateReferralPartner.findOne({ where: { userId } });
  if (!partner) return null;
  const user = await partnerUser(partner);
  return personalisedCompanySheet({ name: `${user.firstName} ${user.lastName}`, code: partner.code, link: partner.status === "active" ? referralLink(partner.code) : undefined });
}

export async function partnerDashboard(userId: string) {
  const partner = await CorporateReferralPartner.findOne({ where: { userId } });
  const settings = await getSettings();
  const publicSettings = {
    commissionRate: settings.commissionRate,
    attributionDays: settings.attributionDays,
    repeatOrderMonths: settings.repeatOrderMonths,
    clearanceDays: settings.clearanceDays,
    minimumPayout: settings.minimumPayout,
    payoutSchedule: settings.payoutSchedule,
    payoutMethods: settings.payoutMethods,
  };
  if (!partner) return { partner: null, settings: publicSettings };
  const user = await partnerUser(partner);
  const referrals = await CorporateReferral.findAll({ where: { partnerId: partner.id }, order: [["createdAt", "DESC"]] });
  const commissions = await CorporateReferralCommission.findAll({ where: { partnerId: partner.id }, order: [["createdAt", "DESC"]] });
  const payments = referrals.length
    ? await CorporateReferralPayment.findAll({ where: { referralId: referrals.map((r) => r.id) } })
    : [];
  const byReferral = (id: string) => commissions.filter((c) => c.referralId === id);
  const live = commissions.filter((c) => c.status !== "void");

  const stage = (s: string[]) => referrals.filter((r) => s.includes(r.status)).length;
  return {
    settings: publicSettings,
    partner: {
      id: partner.id,
      code: partner.code,
      status: partner.status,
      statusNote: partner.statusNote,
      link: referralLink(partner.code),
      emailVerified: Boolean(user.emailVerifiedAt),
      name: `${user.firstName} ${user.lastName}`,
      email: user.email,
      phone: partner.phone,
      country: partner.country,
      city: partner.city,
      payoutCurrency: partner.payoutCurrency,
      payoutDetails: partner.payoutDetails,
      termsVersion: partner.termsVersion,
    },
    overview: {
      companiesIntroduced: referrals.filter((r) => r.status !== "rejected").length,
      newLeads: stage(["new", "under_review"]),
      contacted: stage(["contacted", "needs_assessment", "negotiation"]),
      quotations: stage(["quotation_sent"]),
      salesCompleted: stage(["won"]),
      revenue: sumBy(payments, (p) => p.currency, (p) => num(p.netAmount) - num(p.refundedAmount)),
      pending: sumBy(live.filter((c) => c.status === "pending"), (c) => c.currency, (c) => num(c.amount)),
      approved: sumBy(live.filter((c) => c.status === "approved"), (c) => c.currency, (c) => num(c.amount)),
      paid: sumBy(live.filter((c) => c.status === "paid"), (c) => c.currency, (c) => num(c.amount)),
      lifetime: sumBy(live, (c) => c.currency, (c) => num(c.amount)),
    },
    referrals: referrals.map((r) => {
      const lines = byReferral(r.id);
      const st = r.status === "won" ? commissionStage(lines) ?? "won" : r.status;
      const quoteNet = r.quoteGross ? num(r.quoteGross) - num(r.quoteDiscount) : null;
      return {
        id: r.id,
        companyName: r.companyName,
        introducedAt: r.createdAt,
        source: r.source,
        estimatedEmployees: r.estimatedEmployees,
        trainingInterests: r.trainingInterests,
        status: st,
        statusLabel: REFERRAL_STATUS_LABELS[st] ?? st,
        flagLabel: r.flag ? FLAG_LABELS[r.flag] : null,
        potentialCommission: quoteNet && r.quoteCurrency ? { currency: r.quoteCurrency, amount: round2(quoteNet * settings.commissionRate) } : null,
        actualCommission: sumBy(lines.filter((l) => l.status !== "void"), (l) => l.currency, (l) => num(l.amount)),
        firstPaidAt: r.firstPaidAt,
        lastPaymentAt: payments.filter((p) => p.referralId === r.id).reduce<Date | null>((m, p) => (!m || p.receivedAt > m ? p.receivedAt : m), null),
        revenueReceived: sumBy(payments.filter((p) => p.referralId === r.id), (p) => p.currency, (p) => num(p.netAmount) - num(p.refundedAmount)),
        attributionExpiresAt: r.attributionExpiresAt,
        commissionWindowEndsAt: r.commissionWindowEndsAt,
        lastUpdate: r.updatedAt,
      };
    }),
    commissions: commissions.map((c) => {
      const r = referrals.find((x) => x.id === c.referralId);
      const p = payments.find((x) => x.id === c.paymentId);
      return {
        id: c.id,
        companyName: r?.companyName ?? "",
        invoiceRef: p?.invoiceRef ?? null,
        kind: c.kind,
        currency: c.currency,
        grossRevenue: p ? num(p.grossAmount) : null,
        discount: p ? num(p.discountAmount) : null,
        eligibleRevenue: num(c.eligibleAmount),
        ratePercent: round2(num(c.rate) * 100),
        amount: num(c.amount),
        status: c.status,
        paymentReceivedAt: p?.receivedAt ?? null,
        clearsAt: c.clearsAt,
        approvedAt: c.approvedAt,
        paidAt: c.paidAt,
        payoutReference: c.payoutReference,
        createdAt: c.createdAt,
      };
    }),
  };
}

export async function adminOverview() {
  const [partners, referrals, commissions, payments, settings] = await Promise.all([
    CorporateReferralPartner.findAll({ include: [{ model: User, as: "user", attributes: ["firstName", "lastName", "email", "emailVerifiedAt"] }], order: [["createdAt", "DESC"]] }),
    CorporateReferral.findAll({ order: [["createdAt", "DESC"]] }),
    CorporateReferralCommission.findAll({ order: [["createdAt", "DESC"]] }),
    CorporateReferralPayment.findAll({ order: [["receivedAt", "DESC"]] }),
    getSettings(),
  ]);
  const partnerName = new Map<string, { name: string; code: string }>();
  const partnerRows = partners.map((p) => {
    const u = (p as unknown as { user: User }).user;
    partnerName.set(p.id, { name: `${u.firstName} ${u.lastName}`, code: p.code });
    const mine = referrals.filter((r) => r.partnerId === p.id);
    const lines = commissions.filter((c) => c.partnerId === p.id && c.status !== "void");
    return {
      id: p.id,
      code: p.code,
      status: p.status,
      statusNote: p.statusNote,
      name: `${u.firstName} ${u.lastName}`,
      email: u.email,
      emailVerified: Boolean(u.emailVerifiedAt),
      phone: p.phone,
      country: p.country,
      city: p.city,
      background: p.background,
      organisation: p.organisation,
      introMethod: p.introMethod,
      payoutCurrency: p.payoutCurrency,
      payoutDetails: p.payoutDetails,
      createdAt: p.createdAt,
      approvedAt: p.approvedAt,
      introductions: mine.length,
      won: mine.filter((r) => r.status === "won").length,
      pending: sumBy(lines.filter((c) => c.status === "pending"), (c) => c.currency, (c) => num(c.amount)),
      approved: sumBy(lines.filter((c) => c.status === "approved"), (c) => c.currency, (c) => num(c.amount)),
      paid: sumBy(lines.filter((c) => c.status === "paid"), (c) => c.currency, (c) => num(c.amount)),
    };
  });
  const referralRows = referrals.map((r) => ({
    ...r.toJSON(),
    partner: partnerName.get(r.partnerId) ?? null,
    flagLabel: r.flag ? FLAG_LABELS[r.flag] : null,
    statusLabel: REFERRAL_STATUS_LABELS[r.status] ?? r.status,
    live: claimIsLive(r),
    payments: payments.filter((p) => p.referralId === r.id).map((p) => p.toJSON()),
    commissionTotal: sumBy(commissions.filter((c) => c.referralId === r.id && c.status !== "void"), (c) => c.currency, (c) => num(c.amount)),
  }));
  const commissionRows = commissions.map((c) => ({
    ...c.toJSON(),
    amount: num(c.amount),
    eligibleAmount: num(c.eligibleAmount),
    rate: num(c.rate),
    partner: partnerName.get(c.partnerId) ?? null,
    companyName: referrals.find((r) => r.id === c.referralId)?.companyName ?? "",
    invoiceRef: payments.find((p) => p.id === c.paymentId)?.invoiceRef ?? null,
    cleared: !c.clearsAt || c.clearsAt <= new Date(),
  }));
  return { partners: partnerRows, referrals: referralRows, commissions: commissionRows, settings };
}

export async function referralEvents(referralId: string) {
  return CorporateReferralEvent.findAll({ where: { referralId }, order: [["createdAt", "ASC"]] });
}

function csvCell(v: unknown): string {
  const s = v === null || v === undefined ? "" : v instanceof Date ? v.toISOString() : typeof v === "object" ? JSON.stringify(v) : String(v);
  // Neutralise spreadsheet formulas, then quote.
  const safe = /^[=+\-@]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
}

export async function exportCsv(kind: "partners" | "referrals" | "commissions"): Promise<string> {
  const o = await adminOverview();
  let rows: Record<string, unknown>[];
  if (kind === "partners") {
    rows = o.partners.map(({ payoutDetails: _p, ...rest }) => rest);
  } else if (kind === "referrals") {
    rows = o.referrals.map((r) => {
      const { payments: _pay, partner, ...rest } = r as Record<string, unknown> & { partner: { name: string; code: string } | null };
      return { ...rest, partner: partner ? `${partner.name} (${partner.code})` : "" };
    });
  } else {
    rows = o.commissions.map((c) => ({ ...c, partner: c.partner ? `${c.partner.name} (${c.partner.code})` : "" }));
  }
  if (!rows.length) return "";
  const cols = Object.keys(rows[0]);
  return [cols.map(csvCell).join(","), ...rows.map((r) => cols.map((k) => csvCell(r[k])).join(","))].join("\n");
}
