import { config } from "../../config";
import { EmailMessage } from "../../utils/email";
import { wrapHtml } from "../htmlWrapper";
import { PARTNER_PACK_FILES, PARTNER_PACK_PATH } from "../partnerPack";

// Corporate Training Referral Programme emails (2026-12-06). Plain sentences, one per
// paragraph, like the other transactional emails. Every partner email links to /partner.

export type PartnerEmailKind =
  | "registered"
  | "approved"
  | "suspended"
  | "introduction_submitted"
  | "introduction_review"
  | "introduction_ineligible"
  | "referral_accepted"
  | "company_contacted"
  | "quotation_issued"
  | "sale_won"
  | "referral_lost"
  | "commission_pending"
  | "commission_approved"
  | "commission_paid"
  | "commission_adjusted";

export interface PartnerEmailData {
  to: string;
  firstName: string;
  company?: string;
  amount?: string;
  reason?: string;
  code?: string;
  link?: string;
  schedule?: string;
  /** Files to attach (the partner pack, with the company overview carrying the partner's name and ID). */
  attachments?: EmailMessage["attachments"];
}

const SIGN_OFF = "The Paleon Training corporate team\ncorporate@paleontraining.com";

function dashboardUrl(): string {
  return `${config.corsOrigin}/partner`;
}

function message(to: string, subject: string, lines: string[]): EmailMessage {
  const all = [...lines, SIGN_OFF];
  return { to, subject, text: all.join("\n\n"), html: wrapHtml(all) };
}

export function buildPartnerEmail(kind: PartnerEmailKind, d: PartnerEmailData): EmailMessage {
  const hi = `Hi ${d.firstName || "there"},`;
  const dash = `Your partner dashboard: ${dashboardUrl()}`;
  const c = d.company ?? "the company";
  switch (kind) {
    case "registered": {
      // The welcome email with the partner pack attached (2026-12-07): every new partner gets
      // the guide, the company overview and the introduction templates straight away, with
      // download links too in case their mail server strips attachments.
      const site = config.corsOrigin;
      return {
        ...message(d.to, "Welcome to the Paleon referral programme: your partner pack", [
          hi,
          "Thank you for registering for the Paleon Corporate Training Referral Programme, and welcome.",
          "You introduce organisations whose staff need practical cybersecurity and AI skills. Our corporate team does the selling, the training and the follow-up. You earn 10% of the training fees Paleon receives from the organisations you introduce, after any discount and excluding VAT.",
          "What happens next:",
          "1. Confirm your email address with the link we sent separately.",
          "2. Our team reviews every registration. We'll email you as soon as your account is approved, with your personal referral ID and link.",
          "3. Once you're approved, share your link or introduce companies from your partner dashboard, and add your bank details under Payout details.",
          "Your partner pack is attached to this email, so you can get started now. The company overview already has your name and referral ID on it:",
          ...PARTNER_PACK_FILES.map((f) => `• ${f.title}: ${f.description}.`),
          "Your introduction counts for 90 days for a company's first paid order, and its further orders within 12 months of that first payment also earn you commission.",
          "One golden rule: you introduce, and we sell. Please leave prices, quotations and promises to our corporate team.",
          "If the attachments don't come through, you can download the pack here:",
          ...PARTNER_PACK_FILES.map((f) => `${site}${PARTNER_PACK_PATH}/${f.file}`),
          "Any questions? Just reply to this email.",
          dash,
        ]),
        attachments: d.attachments,
      };
    }
    case "approved":
      return {
        ...message(d.to, "You're approved: your Paleon referral link is ready", [
        hi,
        "Your referral partner account has been approved.",
        `Your referral ID: ${d.code}`,
        `Your referral link: ${d.link}`,
        "Share the link with companies that need workforce training, or introduce a company directly from your dashboard. You earn 10% commission on the qualifying corporate training payments Paleon receives from companies you introduce.",
        "Attached is your company overview with your name, referral ID and referral link on it. Forward it to the organisations you introduce, so they can quote your ID when they contact us.",
        `Your partner pack (guide, company overview and introduction templates) is on your dashboard, and here: ${config.corsOrigin}${PARTNER_PACK_PATH}/${PARTNER_PACK_FILES[0].file}`,
        dash,
        ]),
        attachments: d.attachments,
      };
    case "suspended":
      return message(d.to, "Your Paleon referral partner account", [
        hi,
        "Your referral partner account is not active at the moment, so new introductions can't be credited to it.",
        d.reason ? `Reason: ${d.reason}` : "",
        "If you think this is a mistake, reply to this email.",
      ].filter(Boolean));
    case "introduction_submitted":
      return message(d.to, `Introduction received: ${c}`, [
        hi,
        `Thank you for introducing ${c}. It is now in our corporate sales pipeline and credited to you.`,
        "Our team will review it and contact the company. You can follow every stage on your dashboard, and we will email you when the status changes.",
        dash,
      ]);
    case "introduction_review":
      return message(d.to, `Introduction under review: ${c}`, [
        hi,
        `We have received your introduction of ${c}. ${d.reason ?? "It needs a quick check before we accept it."}`,
        "Our team will review it and let you know the outcome. Where two partners introduce the same company, the first valid introduction is credited.",
        dash,
      ]);
    case "introduction_ineligible":
      return message(d.to, `Introduction not eligible: ${c}`, [
        hi,
        `Thank you for introducing ${c}. Unfortunately it can't earn commission: ${d.reason ?? "it does not meet the programme terms"}.`,
        "You can see the programme rules on the terms page. Reply to this email if you think we have made a mistake.",
        dash,
      ]);
    case "referral_accepted":
      return message(d.to, `Accepted: ${c}`, [hi, `Your introduction of ${c} has been accepted and is credited to you.`, dash]);
    case "company_contacted":
      return message(d.to, `We've contacted ${c}`, [
        hi,
        `Our corporate team has contacted ${c} about their workforce training needs.`,
        dash,
      ]);
    case "quotation_issued":
      return message(d.to, `Quotation sent to ${c}`, [
        hi,
        `We have sent ${c} a quotation${d.amount ? ` of ${d.amount} (before VAT)` : ""}.`,
        "Commission is earned only when the company pays: a quotation on its own does not create commission.",
        dash,
      ]);
    case "sale_won":
      return message(d.to, `Good news: ${c} has bought training`, [
        hi,
        `${c} has placed a corporate training order with Paleon. Thank you for the introduction.`,
        "Commission is recorded as each payment is received; you will get a separate email for each.",
        dash,
      ]);
    case "referral_lost":
      return message(d.to, `Update on ${c}`, [
        hi,
        `${c} has decided not to go ahead for now${d.reason ? ` (${d.reason})` : ""}.`,
        "If they come back within the attribution period, the introduction is still credited to you.",
        dash,
      ]);
    case "commission_pending":
      return message(d.to, `Commission pending: ${d.amount}`, [
        hi,
        `We have received a payment from ${c}. Your commission of ${d.amount} is now pending.`,
        "Pending commission is approved once the payment has cleared and been reconciled (after the refund window).",
        dash,
      ]);
    case "commission_approved":
      return message(d.to, `Commission approved: ${d.amount}`, [
        hi,
        `Your commission of ${d.amount} for ${c} has been approved for payment.`,
        d.schedule ?? "",
        "Please make sure your payout details on the dashboard are correct.",
        dash,
      ].filter(Boolean));
    case "commission_paid":
      return message(d.to, `Commission paid: ${d.amount}`, [
        hi,
        `We have paid you ${d.amount} in referral commission${d.reason ? ` (reference ${d.reason})` : ""}.`,
        "Thank you for introducing companies to Paleon.",
        dash,
      ]);
    case "commission_adjusted":
      return message(d.to, `Commission adjusted: ${c}`, [
        hi,
        `${c} received a refund, so the commission on that payment has been adjusted by ${d.amount}.`,
        "Refunded amounts do not earn commission. If the commission was already paid, the adjustment is deducted from your next payout.",
        dash,
      ]);
  }
}

export type AdminEmailKind =
  | "partner_registered"
  | "introduction"
  | "duplicate"
  | "quotation"
  | "payment_received"
  | "commission_awaiting_approval"
  | "commission_payment_due";

export function buildReferralAdminEmail(kind: AdminEmailKind, lines: string[]): EmailMessage {
  const subjects: Record<AdminEmailKind, string> = {
    partner_registered: "New referral partner registration",
    introduction: "New corporate introduction from a referral partner",
    duplicate: "Possible duplicate referral",
    quotation: "Referral quotation updated",
    payment_received: "Payment received from a referred company",
    commission_awaiting_approval: "Referral commission awaiting approval",
    commission_payment_due: "Referral commission approved: payment due",
  };
  const all = [...lines, `Manage it at ${config.corsOrigin}/admin/corporate-referrals`];
  return {
    to: config.corporateEnquiriesEmail,
    subject: `[Referral programme] ${subjects[kind]}${lines[0] ? `: ${lines[0].replace(/^[^:]*:\s*/, "").slice(0, 60)}` : ""}`,
    text: all.join("\n\n"),
    html: wrapHtml(all),
  };
}

export type CompanyEmailKind = "introduction" | "assessment" | "quote_followup";

export function buildReferralCompanyEmail(
  kind: CompanyEmailKind,
  d: { to: string; contactName: string | null; company: string; partnerName: string },
): EmailMessage {
  const hi = `Dear ${d.contactName?.split(/\s+/)[0] || "Sir or Madam"},`;
  const corporate = `${config.corsOrigin}/corporate-training`;
  if (kind === "introduction") {
    return message(d.to, `${d.partnerName} introduced ${d.company} to Paleon Training`, [
      hi,
      `${d.partnerName} has introduced ${d.company} to Paleon Training and told us your organisation may be interested in workforce training. They let us know you were happy for us to get in touch.`,
      "Paleon provides practical online training for staff: CyberSecure Workforce, AI Workflow Productivity and the AI + Cybersecurity Professional Accelerator. Organisations training more than 20 employees receive a 5% discount on eligible training fees.",
      `You can see the programmes and prices here: ${corporate}`,
      "A member of our corporate team will be in touch shortly. If you would rather not hear from us, just reply to say so and we won't contact you again.",
    ]);
  }
  if (kind === "assessment") {
    return message(d.to, `${d.company}: a short workforce training assessment`, [
      hi,
      `Thank you for your interest in training for ${d.company}. To recommend the right programme, we'd like a 20-minute call about your team: how many staff, which roles, and what you most want them to be able to do.`,
      "Reply with two or three times that suit you, or with the best number to call.",
      `Programmes and prices: ${corporate}`,
    ]);
  }
  return message(d.to, `${d.company}: following up on your training proposal`, [
    hi,
    `I'm following up on the training proposal we sent for ${d.company}. Do you have any questions, or would it help to adjust the number of learners or the programme?`,
    "Orders for more than 20 learners receive a 5% discount on eligible training fees. Reply to this email and we'll take it from there.",
  ]);
}
