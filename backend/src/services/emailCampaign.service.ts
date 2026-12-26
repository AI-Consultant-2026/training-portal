import ExcelJS from "exceljs";
import { Op } from "sequelize";
import { escapeHtml } from "../emails/htmlWrapper";
import { CampaignFromAddress } from "../models/emailCampaign.model";
import { RecipientStatus } from "../models/emailCampaignRecipient.model";
import { config } from "../config";
import { EmailCampaign, EmailCampaignAttachment, EmailCampaignRecipient, sequelize, User } from "../models";
import { ApiError } from "../utils/ApiError";
import { emailAdapter, EmailMessage } from "../utils/email";
import { logger } from "../utils/logger";
import { createPacer } from "../utils/sendPacer";
import { emailUnsubscribeUrl, findSuppressedEmails } from "./emailUnsubscribe.service";
import { htmlToPlainText, inlineEmailStyles, looksLikeHtml, sanitizeCampaignHtml } from "../utils/email/campaignBodyHtml";

const REQUIRED_COLUMNS = ["Company", "Email", "Subject", "Contact Name"] as const;

// A synchronous single-request parse + one JSON response of the whole recipient list
// (see emailCampaigns.controller.ts) is the simplest thing that works and matches how
// /admin/leads and /admin/partners already work in this app (fetch-everything, no
// pagination). This is the point past which that stops being reasonable -- an admin
// with a bigger list needs to split it into multiple campaigns. Chosen generously above
// what a real partnership/outreach list is likely to contain, not an arbitrary round
// number.
const MAX_ROWS = 2000;

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const waitForSendSlot = createPacer(config.email.campaignIntervalMs);

// Attachments (2026-10-18). Kept well under the ~25MB message limit of most mail servers once
// base64-encoded (which adds a third), so a campaign with several files still gets delivered.
export const ATTACHMENT_TYPES = new Set([
  "application/pdf",
  "image/png",
  "image/jpeg",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
]);
export const MAX_ATTACHMENT_BYTES = 7 * 1024 * 1024;
const MAX_TOTAL_ATTACHMENT_BYTES = 10 * 1024 * 1024;
const MAX_ATTACHMENTS = 5;
const MAX_CC = 10;
// Every attribute except the file itself, for API responses.
const ATTACHMENT_META = ["id", "campaignId", "filename", "contentType", "sizeBytes", "createdAt"];

interface ParsedRow {
  rowNumber: number;
  company: string;
  email: string;
  subject: string;
  contactName: string;
}

export interface UploadSummary {
  campaignId: string;
  imported: number;
  valid: number;
  invalid: number;
  duplicates: number;
}

// Cheap spreadsheet-injection guard: if this value is ever re-exported into a CSV/XLSX
// for the admin to reopen in Excel, a cell starting with =, +, -, or @ can execute as a
// formula in the spreadsheet app. Nothing here re-exports data today, but storing it
// neutralised is free insurance against a future export feature forgetting this itself.
function neutralizeFormulaPrefix(value: string): string {
  return /^[=+\-@]/.test(value) ? `'${value}` : value;
}

function cellText(row: ExcelJS.Row, colNumber: number): string {
  const value = row.getCell(colNumber).value;
  if (value == null) return "";
  if (typeof value === "object") {
    const obj = value as unknown as Record<string, unknown>;
    if ("text" in obj) return String(obj.text ?? "").trim();
    if ("result" in obj) return String(obj.result ?? "").trim();
    if ("richText" in obj && Array.isArray(obj.richText)) {
      return (obj.richText as Array<{ text?: string }>).map((t) => t.text ?? "").join("").trim();
    }
  }
  return String(value).trim();
}

async function parseExcelBuffer(buffer: Buffer): Promise<ParsedRow[]> {
  const workbook = new ExcelJS.Workbook();
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- exceljs's bundled
    // Buffer type param doesn't line up with this project's @types/node Buffer; a plain
    // Node Buffer works fine at runtime.
    await workbook.xlsx.load(buffer as any);
  } catch {
    throw ApiError.badRequest("This does not appear to be a valid .xlsx file.");
  }

  const sheet = workbook.worksheets[0];
  if (!sheet) {
    throw ApiError.badRequest("The uploaded spreadsheet has no worksheet.");
  }

  const columnIndex = new Map<string, number>();
  sheet.getRow(1).eachCell((cell, colNumber) => {
    const value = String(cell.value ?? "").trim();
    if (value) columnIndex.set(value, colNumber);
  });

  const missing = REQUIRED_COLUMNS.filter((col) => !columnIndex.has(col));
  if (missing.length > 0) {
    throw ApiError.badRequest(
      `The spreadsheet is missing required column(s): ${missing.join(", ")}. Expected columns: ${REQUIRED_COLUMNS.join(", ")}.`,
    );
  }

  const companyCol = columnIndex.get("Company") as number;
  const emailCol = columnIndex.get("Email") as number;
  const subjectCol = columnIndex.get("Subject") as number;
  const contactNameCol = columnIndex.get("Contact Name") as number;

  const rows: ParsedRow[] = [];
  for (let r = 2; r <= sheet.rowCount; r++) {
    const row = sheet.getRow(r);
    const company = cellText(row, companyCol);
    const email = cellText(row, emailCol);
    const subject = cellText(row, subjectCol);
    const contactName = cellText(row, contactNameCol);

    if (!company && !email && !subject && !contactName) continue; // ignore fully empty rows

    if (rows.length >= MAX_ROWS) {
      throw ApiError.badRequest(
        `This spreadsheet has more than ${MAX_ROWS} contact rows. Split it into files of up to ${MAX_ROWS} rows and upload them as separate campaigns.`,
      );
    }

    rows.push({
      rowNumber: r,
      company: neutralizeFormulaPrefix(company),
      email,
      subject: neutralizeFormulaPrefix(subject),
      contactName: neutralizeFormulaPrefix(contactName),
    });
  }

  return rows;
}

function classifyRow(
  row: ParsedRow,
  seenEmails: Set<string>,
): { status: RecipientStatus; errors: string[] } {
  const errors: string[] = [];
  if (!row.company) errors.push("Company name is missing.");
  if (!row.contactName) errors.push("Contact Name is missing.");
  if (!row.subject) errors.push("Subject is missing.");
  if (!row.email) {
    errors.push("This contact does not have an email address.");
  } else if (!EMAIL_REGEX.test(row.email)) {
    errors.push("This does not appear to be a valid email address.");
  }

  if (errors.length > 0) {
    return { status: "invalid", errors };
  }

  const normalizedEmail = row.email.toLowerCase();
  if (seenEmails.has(normalizedEmail)) {
    return {
      status: "duplicate",
      errors: ["This email address appears more than once in the uploaded spreadsheet."],
    };
  }
  seenEmails.add(normalizedEmail);
  return { status: "pending", errors: [] };
}

export async function uploadCampaign(
  createdBy: string,
  file: { buffer: Buffer; originalname: string },
): Promise<UploadSummary> {
  if (!file.originalname.toLowerCase().endsWith(".xlsx")) {
    throw ApiError.badRequest("Please upload a .xlsx file.");
  }

  const rows = await parseExcelBuffer(file.buffer);
  if (rows.length === 0) {
    throw ApiError.badRequest("The spreadsheet has no contact rows to import.");
  }

  const seenEmails = new Set<string>();
  const suppressed = await findSuppressedEmails(rows.map((r) => r.email));
  let validCount = 0;
  let invalidCount = 0;
  let duplicateCount = 0;

  const recipientRows = rows.map((row) => {
    let { status, errors } = classifyRow(row, seenEmails);
    // Opted-out addresses are unsendable, so they're counted with the invalid rows.
    if ((status === "pending" || status === "duplicate") && suppressed.has(row.email.toLowerCase())) {
      status = "unsubscribed";
      errors = ["This address has unsubscribed from Paleon Training emails."];
    }
    if (status === "pending") validCount++;
    else if (status === "unsubscribed") invalidCount++;
    else if (status === "invalid") invalidCount++;
    else if (status === "duplicate") duplicateCount++;
    return {
      rowNumber: row.rowNumber,
      company: row.company,
      email: row.email,
      contactName: row.contactName,
      subject: row.subject,
      status,
      isSelected: status === "pending",
      validationErrors: errors,
    };
  });

  const campaign = await EmailCampaign.create({
    createdBy,
    originalFilename: file.originalname,
    status: "draft",
    totalRecipients: rows.length,
    validRecipients: validCount,
    invalidRecipients: invalidCount,
    duplicateRecipients: duplicateCount,
  });

  await EmailCampaignRecipient.bulkCreate(
    recipientRows.map((r) => ({ ...r, campaignId: campaign.id })),
  );

  return {
    campaignId: campaign.id,
    imported: rows.length,
    valid: validCount,
    invalid: invalidCount,
    duplicates: duplicateCount,
  };
}

export async function listCampaigns() {
  return EmailCampaign.findAll({
    order: [["createdAt", "DESC"]],
    include: [{ model: User, as: "creator", attributes: ["firstName", "lastName", "email"] }],
  });
}

export async function getCampaign(id: string) {
  const campaign = await EmailCampaign.findByPk(id, {
    include: [
      { model: EmailCampaignRecipient, as: "recipients" },
      { model: EmailCampaignAttachment, as: "attachments", attributes: ATTACHMENT_META },
      { model: User, as: "creator", attributes: ["firstName", "lastName", "email"] },
    ],
  });
  if (!campaign) throw ApiError.notFound("Campaign not found");
  campaign.recipients?.sort((a, b) => a.rowNumber - b.rowNumber);
  campaign.attachments?.sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
  return campaign;
}

export interface UpdateCampaignInput {
  fromEmail?: CampaignFromAddress;
  bodyTemplate?: string;
  // Comma/semicolon/space-separated; "" clears it.
  ccEmails?: string;
}

// Returns the cleaned, comma-joined list, or null when empty.
export function normalizeCcEmails(raw: string): string | null {
  const emails = raw
    .split(/[\s,;]+/)
    .map((e) => e.trim())
    .filter(Boolean);
  const bad = emails.filter((e) => !EMAIL_REGEX.test(e));
  if (bad.length > 0) {
    throw ApiError.badRequest(`These CC addresses don't look valid: ${bad.join(", ")}`);
  }
  const unique = [...new Map(emails.map((e) => [e.toLowerCase(), e])).values()];
  if (unique.length > MAX_CC) {
    throw ApiError.badRequest(`A campaign can CC at most ${MAX_CC} addresses.`);
  }
  return unique.length > 0 ? unique.join(", ") : null;
}

export async function updateCampaign(id: string, input: UpdateCampaignInput) {
  const campaign = await EmailCampaign.findByPk(id);
  if (!campaign) throw ApiError.notFound("Campaign not found");
  if (campaign.status !== "draft") {
    throw ApiError.conflict("This campaign has already been sent or is sending, and can no longer be edited.");
  }
  const { ccEmails, ...rest } = input;
  Object.assign(campaign, rest);
  if (ccEmails !== undefined) campaign.ccEmails = normalizeCcEmails(ccEmails);
  await campaign.save();
  return campaign;
}

async function requireDraftCampaign(campaignId: string): Promise<EmailCampaign> {
  const campaign = await EmailCampaign.findByPk(campaignId);
  if (!campaign) throw ApiError.notFound("Campaign not found");
  if (campaign.status !== "draft") {
    throw ApiError.conflict("This campaign has already been sent or is sending.");
  }
  return campaign;
}

export async function addAttachment(
  campaignId: string,
  file: { buffer: Buffer; originalname: string; mimetype: string },
) {
  await requireDraftCampaign(campaignId);
  if (!ATTACHMENT_TYPES.has(file.mimetype)) {
    throw ApiError.badRequest("Attach a PDF, Word document, PNG or JPEG file.");
  }
  if (file.buffer.length === 0) throw ApiError.badRequest("This file is empty.");
  if (file.buffer.length > MAX_ATTACHMENT_BYTES) {
    throw ApiError.badRequest("Each attachment must be 7MB or smaller.");
  }
  const existing = await EmailCampaignAttachment.findAll({ where: { campaignId }, attributes: ["sizeBytes"] });
  if (existing.length >= MAX_ATTACHMENTS) {
    throw ApiError.badRequest(`A campaign can have at most ${MAX_ATTACHMENTS} attachments.`);
  }
  const total = existing.reduce((sum, a) => sum + a.sizeBytes, 0) + file.buffer.length;
  if (total > MAX_TOTAL_ATTACHMENT_BYTES) {
    throw ApiError.badRequest("Attachments in one campaign can add up to 10MB at most.");
  }
  // Keep only the base name, without characters that confuse mail apps.
  const filename =
    (file.originalname.split(/[\\/]/).pop() ?? "")
      .replace(/[\u0000-\u001f"<>|]/g, "")
      .trim()
      .slice(-150) || "attachment";
  const attachment = await EmailCampaignAttachment.create({
    campaignId,
    filename,
    contentType: file.mimetype,
    sizeBytes: file.buffer.length,
    data: file.buffer,
  });
  const { data: _data, ...meta } = attachment.get({ plain: true });
  return meta;
}

export async function removeAttachment(campaignId: string, attachmentId: string): Promise<void> {
  await requireDraftCampaign(campaignId);
  const deleted = await EmailCampaignAttachment.destroy({ where: { id: attachmentId, campaignId } });
  if (deleted === 0) throw ApiError.notFound("Attachment not found");
}

async function loadAttachments(campaignId: string): Promise<NonNullable<EmailMessage["attachments"]>> {
  const rows = await EmailCampaignAttachment.findAll({ where: { campaignId }, order: [["createdAt", "ASC"]] });
  return rows.map((a) => ({ filename: a.filename, content: a.data, contentType: a.contentType }));
}

export async function setRecipientSelected(campaignId: string, recipientId: string, isSelected: boolean) {
  const campaign = await EmailCampaign.findByPk(campaignId);
  if (!campaign) throw ApiError.notFound("Campaign not found");
  if (campaign.status !== "draft") {
    throw ApiError.conflict("This campaign has already been sent or is sending.");
  }
  const recipient = await EmailCampaignRecipient.findOne({ where: { id: recipientId, campaignId } });
  if (!recipient) throw ApiError.notFound("Recipient not found");
  if (isSelected && recipient.status === "invalid") {
    throw ApiError.badRequest("Invalid records cannot be selected for sending.");
  }
  if (isSelected && recipient.status === "unsubscribed") {
    throw ApiError.badRequest("This address has unsubscribed and cannot be selected for sending.");
  }
  recipient.isSelected = isSelected;
  await recipient.save();
  return recipient;
}

// Deletes a campaign and (via ON DELETE CASCADE) its recipient rows / delivery log.
// Allowed for drafts and finished campaigns, but never while a send is in progress --
// the in-process worker would be writing to rows that vanish under it. The status check
// is part of the DELETE itself, so a send that starts at the same moment can't slip past.
export async function deleteCampaign(campaignId: string): Promise<void> {
  const deleted = await EmailCampaign.destroy({
    where: { id: campaignId, status: { [Op.ne]: "sending" } },
  });
  if (deleted > 0) return;
  const campaign = await EmailCampaign.findByPk(campaignId);
  if (!campaign) throw ApiError.notFound("Campaign not found");
  throw ApiError.conflict("This campaign is still sending. Wait until it finishes, then delete it.");
}

export async function removeRecipient(campaignId: string, recipientId: string): Promise<void> {
  const campaign = await EmailCampaign.findByPk(campaignId);
  if (!campaign) throw ApiError.notFound("Campaign not found");
  if (campaign.status !== "draft") {
    throw ApiError.conflict("This campaign has already been sent or is sending.");
  }
  const recipient = await EmailCampaignRecipient.findOne({ where: { id: recipientId, campaignId } });
  if (!recipient) throw ApiError.notFound("Recipient not found");

  const countField =
    recipient.status === "pending"
      ? ("validRecipients" as const)
      : recipient.status === "invalid" || recipient.status === "unsubscribed"
        ? ("invalidRecipients" as const)
        : recipient.status === "duplicate"
          ? ("duplicateRecipients" as const)
          : null;

  await recipient.destroy();
  campaign.totalRecipients -= 1;
  if (countField) campaign[countField] -= 1;
  await campaign.save();
}

function personalize(template: string, vars: { contactName: string; company: string }): string {
  return template
    // Function replacements, so a "$&" / "$1" in a spreadsheet cell is inserted literally
    // instead of being read as a String.replace pattern.
    .replace(/\{\{\s*Contact Name\s*\}\}/gi, () => vars.contactName)
    .replace(/\{\{\s*Company\s*\}\}/gi, () => vars.company);
}

// Escaping happens AFTER personalisation, on the fully merged string -- so a malicious
// value in an uploaded Company/Contact Name cell (e.g. "<script>...") is escaped exactly
// like the admin's own template text, closing off HTML injection via spreadsheet data.
function wrapBodyHtml(inner: string): string {
  return `<div style="font-family: -apple-system, Helvetica, Arial, sans-serif; color: #111827; font-size: 15px; line-height: 1.5;">
${inner}
</div>`;
}

function renderBodyHtml(personalizedText: string): string {
  const paragraphs = personalizedText
    .split(/\n{2,}/)
    .map((para) => escapeHtml(para).replace(/\n/g, "<br>"));
  return wrapBodyHtml(paragraphs.map((p) => `<p style="margin: 0 0 16px;">${p}</p>`).join("\n"));
}

interface RecipientLike {
  email: string;
  company: string;
  contactName: string;
  subject: string;
}

// Every campaign email carries an unsubscribe link and List-Unsubscribe headers (2026-09-26),
// so mail apps can show their own button. The footer is added after the admin's body and is
// not editable from Compose.
function withUnsubscribe(message: EmailMessage): EmailMessage {
  const url = emailUnsubscribeUrl(message.to);
  const footerText = `You're receiving this email from Paleon Training. To stop receiving these emails, unsubscribe here: ${url}`;
  const footerHtml = `<p style="margin: 24px 0 0; padding-top: 12px; border-top: 1px solid #e5e7eb; font-size: 12px; color: #6b7280;">You're receiving this email from Paleon Training. <a href="${escapeHtml(url)}" style="color: #6b7280;">Unsubscribe</a></p>`;
  return {
    ...message,
    text: `${message.text}\n\n--\n${footerText}`,
    // Inside wrapBodyHtml's outer <div>, so the footer picks up the same font.
    html: message.html.replace(/<\/div>\s*$/, `${footerHtml}\n</div>`),
    headers: {
      ...message.headers,
      "List-Unsubscribe": `<${url}>`,
      "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
    },
  };
}

export function buildEmailForRecipient(
  campaign: { fromEmail: string; bodyTemplate: string; ccEmails?: string | null },
  recipient: RecipientLike,
): EmailMessage {
  const message = withUnsubscribe(buildCampaignBody(campaign, recipient));
  return campaign.ccEmails ? { ...message, cc: campaign.ccEmails } : message;
}

function buildCampaignBody(
  campaign: { fromEmail: string; bodyTemplate: string },
  recipient: RecipientLike,
): EmailMessage {
  const vars = { contactName: recipient.contactName, company: recipient.company };
  const personalizedSubject = personalize(recipient.subject, vars);

  // Formatted body from the Compose editor: sanitise the admin's markup first, then merge
  // in HTML-escaped spreadsheet values (quotes too, in case a variable sits in a link).
  if (looksLikeHtml(campaign.bodyTemplate)) {
    const escapeValue = (v: string) => escapeHtml(v).replace(/"/g, "&quot;");
    const html = personalize(sanitizeCampaignHtml(campaign.bodyTemplate), {
      contactName: escapeValue(vars.contactName),
      company: escapeValue(vars.company),
    });
    return {
      to: recipient.email,
      subject: personalizedSubject,
      text: htmlToPlainText(html),
      html: wrapBodyHtml(inlineEmailStyles(html)),
      from: campaign.fromEmail,
    };
  }

  // Plain-text body (campaigns saved before the formatting editor existed).
  const personalizedText = personalize(campaign.bodyTemplate, vars);
  return {
    to: recipient.email,
    subject: personalizedSubject,
    text: personalizedText,
    html: renderBodyHtml(personalizedText),
    from: campaign.fromEmail,
  };
}

function requireDraftReadyToCompose(campaign: EmailCampaign): asserts campaign is EmailCampaign & {
  fromEmail: string;
  bodyTemplate: string;
} {
  if (!campaign.fromEmail || !campaign.bodyTemplate) {
    throw ApiError.badRequest("Select a sender address and write the email body first.");
  }
}

export async function previewRecipientEmail(campaignId: string, recipientId: string): Promise<EmailMessage> {
  const campaign = await EmailCampaign.findByPk(campaignId);
  if (!campaign) throw ApiError.notFound("Campaign not found");
  requireDraftReadyToCompose(campaign);
  const recipient = await EmailCampaignRecipient.findOne({ where: { id: recipientId, campaignId } });
  if (!recipient) throw ApiError.notFound("Recipient not found");
  return buildEmailForRecipient(campaign, recipient);
}

export async function sendTestEmail(
  campaignId: string,
  testEmail: string,
  sampleRecipientId?: string,
): Promise<void> {
  const campaign = await EmailCampaign.findByPk(campaignId);
  if (!campaign) throw ApiError.notFound("Campaign not found");
  requireDraftReadyToCompose(campaign);

  // Built as a plain object, not `{ ...recipientModelInstance }` -- spreading a
  // Sequelize model instance does not reliably copy its attributes as own enumerable
  // properties, which silently produced a `subject: undefined` here at runtime.
  function toRecipientLike(r: EmailCampaignRecipient): RecipientLike {
    return { email: r.email, company: r.company, contactName: r.contactName, subject: r.subject };
  }

  let sample: RecipientLike;
  if (sampleRecipientId) {
    const recipient = await EmailCampaignRecipient.findOne({
      where: { id: sampleRecipientId, campaignId },
    });
    if (!recipient) throw ApiError.notFound("Sample recipient not found");
    sample = toRecipientLike(recipient);
  } else {
    const recipient = await EmailCampaignRecipient.findOne({
      where: { campaignId, status: "pending" },
      order: [["rowNumber", "ASC"]],
    });
    sample = recipient
      ? toRecipientLike(recipient)
      : {
          email: testEmail,
          company: "Example Company",
          contactName: "Example Contact",
          subject: "Example subject",
        };
  }

  // A test goes only to the admin's test address: never copy the campaign's real CC list.
  const { cc: _cc, ...message } = buildEmailForRecipient(campaign, { ...sample, email: testEmail });
  const attachments = await loadAttachments(campaignId);
  // Section 9: this must fail loudly, unlike most transactional sends elsewhere in this
  // app (emails/index.ts's sendEmail() wrapper swallows and logs) -- the admin clicked
  // "Send test" specifically to find out whether sending actually works.
  await emailAdapter.send({
    ...message,
    subject: `[TEST] ${message.subject}`,
    ...(attachments.length > 0 ? { attachments } : {}),
  });
}

export async function confirmSend(campaignId: string): Promise<void> {
  const campaign = await EmailCampaign.findByPk(campaignId);
  if (!campaign) throw ApiError.notFound("Campaign not found");
  requireDraftReadyToCompose(campaign);

  const selectedCount = await EmailCampaignRecipient.count({
    where: { campaignId, isSelected: true, status: { [Op.in]: ["pending", "duplicate"] } },
  });
  if (selectedCount === 0) {
    throw ApiError.badRequest("No recipients are selected to send to.");
  }

  // Atomic guard against double-clicking "Confirm & Send" or a duplicate submission from
  // a page refresh: only the request that actually flips draft -> sending wins; any
  // other concurrent/duplicate request sees affectedCount 0 and is rejected outright.
  // One transaction, so the scheduler can never see a "sending" campaign with nothing
  // queued yet and mark it completed.
  await sequelize.transaction(async (transaction) => {
    const [affectedCount] = await EmailCampaign.update(
      { status: "sending", scheduledAt: null },
      { where: { id: campaignId, status: "draft" }, transaction },
    );
    if (affectedCount === 0) {
      throw ApiError.conflict("This campaign has already been sent or is currently sending.");
    }
    // Selected duplicate rows are being sent because the admin explicitly opted in
    // (see setRecipientSelected) -- promote them to "queued" alongside ordinary valid rows.
    await EmailCampaignRecipient.update(
      { status: "queued" },
      { where: { campaignId, isSelected: true, status: { [Op.in]: ["pending", "duplicate"] } }, transaction },
    );
    // Valid rows the admin explicitly deselected are "skipped", not silently left "pending".
    await EmailCampaignRecipient.update(
      { status: "skipped" },
      { where: { campaignId, isSelected: false, status: "pending" }, transaction },
    );
  });

  processCampaignSend(campaignId).catch((err) => {
    logger.error(`Campaign ${campaignId} processing crashed`, err);
  });
}

// Scheduled sending (2026-11-11). A draft can be queued for a set time; the in-process job in
// jobs/emailCampaignSchedule.job.ts calls runDueScheduledCampaigns() every 30 seconds, which
// starts each due draft through confirmSend() -- the same checks as clicking "Confirm & Send"
// (body and sender set, recipients selected, unsubscribes re-checked per recipient at send time).
// The campaign stays an editable draft while scheduled.
export async function scheduleCampaign(campaignId: string, sendAt: Date, userId: string) {
  const campaign = await EmailCampaign.findByPk(campaignId);
  if (!campaign) throw ApiError.notFound("Campaign not found");
  if (campaign.status !== "draft") {
    throw ApiError.conflict("This campaign has already been sent or is sending.");
  }
  requireDraftReadyToCompose(campaign);
  if (Number.isNaN(sendAt.getTime()) || sendAt.getTime() < Date.now() + 60_000) {
    throw ApiError.badRequest("Choose a send time at least a minute from now.");
  }
  const selectedCount = await EmailCampaignRecipient.count({
    where: { campaignId, isSelected: true, status: { [Op.in]: ["pending", "duplicate"] } },
  });
  if (selectedCount === 0) throw ApiError.badRequest("No recipients are selected to send to.");
  campaign.scheduledAt = sendAt;
  campaign.scheduledBy = userId;
  await campaign.save();
  return campaign;
}

export async function unscheduleCampaign(campaignId: string) {
  const campaign = await EmailCampaign.findByPk(campaignId);
  if (!campaign) throw ApiError.notFound("Campaign not found");
  campaign.scheduledAt = null;
  campaign.scheduledBy = null;
  await campaign.save();
  return campaign;
}

export async function runDueScheduledCampaigns(now: Date = new Date()): Promise<{ started: number; failed: number }> {
  if (stopping) return { started: 0, failed: 0 };
  const due = await EmailCampaign.findAll({
    where: { status: "draft", scheduledAt: { [Op.lte]: now } },
    order: [["scheduledAt", "ASC"]],
  });
  let started = 0;
  let failed = 0;
  for (const campaign of due) {
    // Claim it by clearing the schedule first, so a slow run can't start it twice.
    const [claimed] = await EmailCampaign.update(
      { scheduledAt: null },
      { where: { id: campaign.id, status: "draft", scheduledAt: { [Op.lte]: now } } },
    );
    if (claimed === 0) continue;
    try {
      await confirmSend(campaign.id);
      started += 1;
      logger.info(`Scheduled campaign ${campaign.id} (${campaign.originalFilename}) started sending`);
    } catch (err) {
      failed += 1;
      logger.error(`Scheduled campaign ${campaign.id} (${campaign.originalFilename}) could not start`, err);
    }
  }
  return { started, failed };
}

// Campaigns this process is currently working through.
const activeCampaigns = new Set<string>();
let stopping = false;

// On shutdown, finish the email in hand but start no more; the replacement process
// carries on with whatever is still queued.
export function stopSending(): void {
  stopping = true;
}

// An email still marked "sending" after this long belongs to a process that died mid-send.
const ABANDONED_SEND_MS = 5 * 60 * 1000;

// Deliberately not awaited by its callers (confirmSend / resumeInterruptedCampaigns) --
// the HTTP request that triggers a send returns immediately with status "sending", and
// the frontend polls GET /admin/email-campaigns/:id for progress. There's no separate
// job queue in this app (no Redis/Bull); this in-process loop is the pragmatic equivalent.
//
// Emails go out one at a time, spaced by the shared pacer. A batch of 80 takes about an
// hour, so a deploy can easily land in the middle and leave two processes briefly
// running: each recipient is therefore claimed atomically, so only one process sends it.
export async function processCampaignSend(
  campaignId: string,
  waitForTurn: () => Promise<void> = waitForSendSlot,
): Promise<void> {
  if (activeCampaigns.has(campaignId)) return;
  activeCampaigns.add(campaignId);
  try {
    await sendQueuedRecipients(campaignId, waitForTurn);
  } finally {
    activeCampaigns.delete(campaignId);
  }
}

async function sendQueuedRecipients(campaignId: string, waitForTurn: () => Promise<void>): Promise<void> {
  const campaign = await EmailCampaign.findByPk(campaignId);
  if (!campaign || !campaign.fromEmail || !campaign.bodyTemplate) return;
  const { fromEmail, bodyTemplate, ccEmails } = campaign;
  // Loaded once and reused for every recipient.
  const attachments = await loadAttachments(campaignId);

  await EmailCampaignRecipient.update(
    { status: "queued" },
    { where: { campaignId, status: "sending", updatedAt: { [Op.lt]: new Date(Date.now() - ABANDONED_SEND_MS) } } },
  );
  const recipients = await EmailCampaignRecipient.findAll({
    where: { campaignId, status: "queued" },
    order: [["rowNumber", "ASC"]],
  });

  for (const recipient of recipients) {
    await waitForTurn();
    if (stopping) return;
    // Checked per email: someone may unsubscribe while the batch is still going out.
    if ((await findSuppressedEmails([recipient.email])).has(recipient.email.toLowerCase())) {
      await EmailCampaignRecipient.update(
        {
          status: "unsubscribed",
          errorMessage: "Not sent: this address has unsubscribed from Paleon Training emails.",
        },
        { where: { id: recipient.id, status: "queued" } },
      );
      continue;
    }
    const [claimed] = await EmailCampaignRecipient.update(
      { status: "sending" },
      { where: { id: recipient.id, status: "queued" } },
    );
    if (claimed === 0) continue;
    try {
      const message = buildEmailForRecipient({ fromEmail, bodyTemplate, ccEmails }, recipient);
      await emailAdapter.send(attachments.length > 0 ? { ...message, attachments } : message);
      await EmailCampaignRecipient.update(
        { status: "sent", sentAt: new Date(), errorMessage: null },
        { where: { id: recipient.id } },
      );
      await EmailCampaign.increment("sentCount", { where: { id: campaignId } });
    } catch (err) {
      // One recipient failing must never stop the rest of the campaign (section 25).
      await EmailCampaignRecipient.update(
        { status: "failed", errorMessage: err instanceof Error ? err.message : "Failed to send this email." },
        { where: { id: recipient.id } },
      );
      await EmailCampaign.increment("failedCount", { where: { id: campaignId } });
      logger.error(`Failed to send campaign ${campaignId} email to ${recipient.email}`, err);
    }
  }

  // Another process may still have an email in hand; the scheduler finishes up later.
  const unfinished = await EmailCampaignRecipient.count({
    where: { campaignId, status: { [Op.in]: ["queued", "sending"] } },
  });
  if (unfinished > 0) return;
  await EmailCampaign.update({ status: "completed" }, { where: { id: campaignId } });
}

// Called at server boot and on every scheduler pass. A send that was in progress when a
// process stopped otherwise leaves its campaign stuck on "sending" forever with
// recipients stranded -- this picks those up. Campaigns already running here are skipped.
export async function resumeInterruptedCampaigns(): Promise<void> {
  if (stopping) return;
  const unfinished = await EmailCampaign.findAll({ where: { status: "sending" } });
  for (const campaign of unfinished) {
    if (activeCampaigns.has(campaign.id)) continue;
    logger.info(`Resuming interrupted email campaign ${campaign.id}`);
    processCampaignSend(campaign.id).catch((err) => {
      logger.error(`Failed to resume campaign ${campaign.id}`, err);
    });
  }
}
