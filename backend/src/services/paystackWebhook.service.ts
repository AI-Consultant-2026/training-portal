import crypto from "crypto";
import { fn, col, where as sqlWhere } from "sequelize";
import { COURSE_PRICES_NGN } from "../constants/coursePricing";
import { CountryCode } from "../constants/countries";
import * as emails from "../emails";
import { Course, Enrollment, Payment, User, sequelize } from "../models";
import { logger } from "../utils/logger";
import { sendPartConfirmedEmailIfPossible, setDepositPaid, setPaymentConfirmed } from "./admin.service";
import { ApiChargeKind, INSTALMENT_NOTES, PAYSTACK_INIT_REFERENCE_PREFIX } from "./payment.service";
import {
  CheckoutCountry,
  configuredPaystackCountries,
  coursePriceIn,
  depositIn,
  moneyIn,
  partPlanIn,
  paystackCurrency,
  paystackSecretKey,
  remainingBalanceIn,
} from "./paystackAccounts";

// Automatic payment confirmation from Paystack (2026-09-28). Students pay on a Paystack
// Payment Page (see paystackPaymentLinks.ts), which can't carry our enrolment id, so a
// charge.success event is matched by the payer's email (their Paleon account) plus the
// amount (the course price). Anything that doesn't match exactly one unpaid enrolment is
// left for the team to confirm by hand, with an email so it isn't missed.

export const PAYSTACK_REFERENCE_PREFIX = "paystack:";

export function isPaystackConfigured(): boolean {
  return configuredPaystackCountries().length > 0;
}

// Paystack signs the raw request body with HMAC-SHA512 using the account's secret key and
// sends the hex digest in the x-paystack-signature header. Each country is its own Paystack
// account (2026-10-30), all pointing at this one webhook URL, so the key that matches says
// which country's account sent the event. Returns null for a bad signature.
export function signingCountry(rawBody: Buffer, signature: string | undefined): CountryCode | null {
  if (!signature) return null;
  const given = Buffer.from(signature, "utf8");
  for (const country of configuredPaystackCountries()) {
    const expected = crypto.createHmac("sha512", paystackSecretKey(country)).update(rawBody).digest("hex");
    const wanted = Buffer.from(expected, "utf8");
    if (given.length === wanted.length && crypto.timingSafeEqual(given, wanted)) return country;
  }
  return null;
}

export function isValidSignature(rawBody: Buffer, signature: string | undefined): boolean {
  return signingCountry(rawBody, signature) !== null;
}

interface PaystackChargeData {
  reference?: string;
  status?: string;
  currency?: string;
  // Both in kobo. requested_amount is the price before any fees passed on to the customer.
  amount?: number;
  requested_amount?: number;
  customer?: { email?: string };
  // Set by startInstalmentPayment; Paystack echoes it back (sometimes as a JSON string).
  metadata?: unknown;
}

export interface InstalmentMetadata {
  enrollmentId: string;
  instalment: ApiChargeKind;
}

export function readInstalmentMetadata(raw: unknown): InstalmentMetadata | null {
  let meta = raw;
  if (typeof meta === "string") {
    try {
      meta = JSON.parse(meta);
    } catch {
      return null;
    }
  }
  if (!meta || typeof meta !== "object") return null;
  const { enrollmentId, instalment } = meta as Record<string, unknown>;
  if (typeof enrollmentId !== "string" || (instalment !== "deposit" && instalment !== "part" && instalment !== "balance" && instalment !== "full")) {
    return null;
  }
  return { enrollmentId, instalment };
}

export type WebhookOutcome = "ignored" | "duplicate" | "confirmed" | "already_paid" | "unmatched";

// `country` is the Paystack account the event came from; its charges are in its currency.
export async function handlePaystackEvent(
  event: { event?: string; data?: PaystackChargeData },
  country: CountryCode = "NG",
): Promise<WebhookOutcome> {
  const data = event.data ?? {};
  const currency = paystackCurrency(country);
  if (event.event !== "charge.success" || data.status !== "success" || data.currency !== currency) {
    return "ignored";
  }
  const reference = data.reference ?? "";
  const email = (data.customer?.email ?? "").trim();
  // In the account currency's main unit (Paystack sends kobo, pesewas or cents).
  const amount = Math.round((data.requested_amount ?? data.amount ?? 0) / 100);
  if (!reference || !email || amount <= 0) return "ignored";

  // Paystack retries a webhook until it gets a 200, so the same charge can arrive twice.
  const gatewayReference = PAYSTACK_REFERENCE_PREFIX + reference;
  if (await Payment.findOne({ where: { gatewayReference } })) return "duplicate";

  const unmatched = async (reason: string): Promise<WebhookOutcome> => {
    logger.warn(`Paystack payment ${reference} not confirmed automatically: ${reason}`);
    await emails.sendPaystackUnmatchedEmail({ reference, email, amount: moneyIn(country, amount), reason });
    return "unmatched";
  };

  // Instalment charges (deposit or balance) name their enrolment, so no guessing is needed.
  const instalment = readInstalmentMetadata(data.metadata);
  if (instalment) {
    return applyApiCharge(
      instalment,
      { email, amount, gatewayReference, pendingReference: PAYSTACK_INIT_REFERENCE_PREFIX + reference, country },
      unmatched,
    );
  }

  // Fixed-price Payment Pages (paystackPaymentLinks.ts) only exist on Nigeria's account.
  if (country !== "NG") return unmatched("a charge without an enrolment from a non-Nigerian Paystack account");
  const amountNgn = amount;

  const student = await User.findOne({
    where: [sqlWhere(fn("lower", col("email")), email.toLowerCase()), { role: "student" }],
  });
  if (!student) return unmatched("no student account uses this email");

  const enrollments = await Enrollment.findAll({
    where: { studentId: student.id },
    include: [{ model: Course, as: "course" }],
  });
  const priceOf = (e: Enrollment) => {
    const course = (e as Enrollment & { course?: Course }).course;
    return course ? COURSE_PRICES_NGN[course.slug] : undefined;
  };
  const priced = enrollments.filter((e) => priceOf(e) === amountNgn);
  const unpaid = priced.filter((e) => !e.paymentConfirmed);

  if (unpaid.length === 0) {
    if (priced.length > 0) {
      // Their course at this price is already confirmed (e.g. an admin ticked it before the
      // webhook arrived). Record the charge against it so a retry is a no-op.
      await recordSucceededPayment(priced[0], amountNgn, gatewayReference);
      return "already_paid";
    }
    return unmatched(`no unpaid course at ₦${amountNgn.toLocaleString("en-NG")} on this account`);
  }
  if (unpaid.length > 1) {
    return unmatched("more than one unpaid course on this account has this price");
  }

  const enrollment = unpaid[0];
  await recordSucceededPayment(enrollment, amountNgn, gatewayReference);
  // Same path as the admin's "Paid" checkbox: unlocks lessons, credits any referral and
  // emails the student.
  await setPaymentConfirmed(enrollment.id, true);
  return "confirmed";
}

// Turns the pending payment made when the student clicked Pay into a succeeded one, or
// records a new one if there isn't one (e.g. they reached the Paystack page another way).
async function recordSucceededPayment(enrollment: Enrollment, amountNgn: number, gatewayReference: string) {
  const pending = await Payment.findOne({
    where: { enrollmentId: enrollment.id, method: "card", status: "pending" },
  });
  if (pending) {
    await pending.update({ status: "succeeded", amount: amountNgn, gatewayReference });
    return;
  }
  await Payment.create({
    enrollmentId: enrollment.id,
    studentId: enrollment.studentId,
    method: "card",
    status: "succeeded",
    currency: "NGN",
    amount: amountNgn,
    baseAmountNgn: amountNgn,
    billingCountry: "",
    gatewayReference,
  });
}

// Applies a charge that names its enrolment (a deposit, balance or sponsor's full payment)
// from either gateway. `amount` is in the charge's own currency (the `country`'s).
// `pendingReference` is the pending payment recorded when the checkout opened, and
// `gatewayReference` the succeeded payment's idempotency key. `email` is checked against
// the enrolled student's, or null to skip that check (Flutterwave: the charge was looked
// up by our own tx_ref, which already ties it to the pending payment).
export async function applyApiCharge(
  meta: InstalmentMetadata,
  charge: { email: string | null; amount: number; gatewayReference: string; pendingReference: string; country: CheckoutCountry },
  unmatched: (reason: string) => Promise<WebhookOutcome>,
): Promise<WebhookOutcome> {
  const enrollment = await Enrollment.findByPk(meta.enrollmentId, { include: [{ model: Course, as: "course" }] });
  const course = enrollment ? (enrollment as Enrollment & { course?: Course }).course : undefined;
  if (!enrollment || !course) return unmatched(`instalment ${meta.instalment} for an enrolment that no longer exists`);

  const student = await User.findByPk(enrollment.studentId);
  if (!student || (charge.email !== null && student.email.toLowerCase() !== charge.email.toLowerCase())) {
    return unmatched(`instalment ${meta.instalment} paid with an email that isn't the enrolled student's`);
  }

  const pending = await Payment.findOne({ where: { gatewayReference: charge.pendingReference } });
  // A full payment opened with a discount code (2026-11-18) expects the discounted amount
  // the server set when it opened the checkout, recorded on the pending payment.
  const discountedFull = meta.instalment === "full" && pending?.discountCode ? Number(pending.amount) : null;
  const expected =
    meta.instalment === "deposit"
      ? depositIn(charge.country)
      : meta.instalment === "full"
        ? (discountedFull ?? coursePriceIn(charge.country, course.slug) ?? null)
        : meta.instalment === "part"
          ? (partPlanIn(charge.country, course.slug)?.partNgn ?? null)
          : remainingBalanceIn(charge.country, course.slug, enrollment.instalmentPartsPaid);
  if (expected === null || charge.amount !== expected) {
    return unmatched(
      `instalment ${meta.instalment} of ${moneyIn(charge.country, charge.amount)} doesn't match the expected amount`,
    );
  }

  if (meta.instalment === "part") return applyPart(enrollment, course.slug, charge, unmatched);

  if (pending) {
    await pending.update({ status: "succeeded", amount: charge.amount, gatewayReference: charge.gatewayReference });
  } else {
    await Payment.create({
      enrollmentId: enrollment.id,
      studentId: enrollment.studentId,
      method: "card",
      status: "succeeded",
      currency: paystackCurrency(charge.country),
      amount: charge.amount,
      baseAmountNgn: charge.country === "NG" ? charge.amount : 0,
      billingCountry: charge.country,
      gatewayReference: charge.gatewayReference,
      notes: INSTALMENT_NOTES[meta.instalment],
    });
  }

  if (enrollment.paymentConfirmed) return "already_paid";
  if (meta.instalment === "deposit") {
    if (enrollment.depositPaidAt) return "already_paid";
    await setDepositPaid(enrollment.id, true);
    return "confirmed";
  }
  // The balance (or a sponsor's full payment) completes the price: same path as a full
  // payment (unlocks everything, credits any referral, emails the student).
  await setPaymentConfirmed(enrollment.id, true);
  return "confirmed";
}

// One part of the balance (2026-12-27). Unlike a deposit or balance, applying the same part
// twice would open days that haven't been paid for, and the webhook and the student's return
// can arrive together. So the pending payment is claimed and the part counted in one
// transaction: whoever changes the pending payment first counts it, and the other finds
// nothing left to claim.
async function applyPart(
  enrollment: Enrollment,
  courseSlug: string,
  charge: { amount: number; gatewayReference: string; pendingReference: string; country: CheckoutCountry },
  unmatched: (reason: string) => Promise<WebhookOutcome>,
): Promise<WebhookOutcome> {
  const result = await sequelize.transaction(async (transaction) => {
    const [claimed] = await Payment.update(
      { status: "succeeded", amount: charge.amount, gatewayReference: charge.gatewayReference },
      { where: { gatewayReference: charge.pendingReference, enrollmentId: enrollment.id, status: "pending" }, transaction },
    );
    if (claimed === 0) return "not_claimed" as const;
    const locked = await Enrollment.findByPk(enrollment.id, { transaction, lock: transaction.LOCK.UPDATE });
    if (!locked || locked.paymentConfirmed || !locked.depositPaidAt) return "not_owed" as const;
    locked.instalmentPartsPaid += 1;
    await locked.save({ transaction });
    return locked.instalmentPartsPaid;
  });

  if (result === "not_claimed") {
    const applied = await Payment.findOne({ where: { gatewayReference: charge.gatewayReference } });
    return applied ? "duplicate" : unmatched("a part of the balance with no checkout on record");
  }
  if (result === "not_owed") {
    return unmatched("a part of the balance was paid on a course that is already paid in full (or has no deposit)");
  }
  const plan = partPlanIn(charge.country, courseSlug);
  if (plan && result >= plan.totalParts) {
    await setPaymentConfirmed(enrollment.id, true);
  } else {
    await sendPartConfirmedEmailIfPossible(enrollment.id);
  }
  return "confirmed";
}
