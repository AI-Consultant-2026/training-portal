import fs from "fs";
import path from "path";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { logger } from "../utils/logger";

// Referral partner pack (2026-12-07): the documents every new referral partner receives,
// attached to the registration email and downloadable at /partner-pack/<file> (linked from
// the email and the partner dashboard). The files live in marketing/partner-pack, which the
// build copies to dist/marketing, so this path works from src/ and from dist/ alike.
// The PDFs are built from ~/Desktop/Paleon Corporate Referral Partner Pack/src (prices are
// hard-coded there: rebuild and replace these files when corporate prices change).
export const PARTNER_PACK_DIR = path.join(__dirname, "..", "marketing", "partner-pack");
export const PARTNER_PACK_PATH = "/partner-pack";

export interface PartnerPackFile {
  file: string;
  title: string;
  description: string;
  contentType: string;
}

export const PARTNER_PACK_FILES: PartnerPackFile[] = [
  {
    file: "paleon-referral-partner-pack.pdf",
    title: "Partner pack (PDF)",
    description: "how the programme works, the programmes and prices, commission examples, who to introduce and how you get paid",
    contentType: "application/pdf",
  },
  {
    file: "paleon-corporate-training-company-sheet.pdf",
    title: "Company overview (PDF)",
    description: "a one-page sheet you can forward to the organisations you introduce",
    contentType: "application/pdf",
  },
  {
    file: "paleon-partner-introduction-templates.docx",
    title: "Introduction templates (Word)",
    description: "ready-to-use email, WhatsApp and LinkedIn messages",
    contentType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  },
];

export function isPartnerPackFile(name: string): boolean {
  return PARTNER_PACK_FILES.some((f) => f.file === name);
}

export const COMPANY_SHEET_FILE = "paleon-corporate-training-company-sheet.pdf";

type Attachment = { filename: string; content: Buffer; contentType: string };

export interface Referrer {
  name: string;
  code: string;
}

// Where "Introduced by:" leaves room for the partner (2026-12-07), in PDF points from the
// bottom-left of the A4 page. Measured from the sheet's source (src/02-company-introduction-
// sheet.html, slot #refslot) with pdftotext -bbox: re-measure if that layout changes.
const SLOT = { x: 123, baseline: 81.6, maxWidth: 420, size: 10.5, minSize: 7 };

// The standard PDF fonts only cover Latin-1: drop accents (Adébáyọ̀ -> Adebayo) and replace
// anything else, so an unusual character never stops the sheet being made.
function latin1(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\x20-\x7e\xa0-\xff]/g, "?")
    .replace(/\s+/g, " ")
    .trim();
}

/** The company overview with "Introduced by: <name> · Referral ID <code>" filled in. */
export async function personalisedCompanySheet(referrer: Referrer): Promise<Buffer> {
  const base = fs.readFileSync(path.join(PARTNER_PACK_DIR, COMPANY_SHEET_FILE));
  const doc = await PDFDocument.load(base);
  const page = doc.getPage(0);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const text = `${latin1(referrer.name)}  \u00b7  Referral ID ${latin1(referrer.code)}`;
  let size = SLOT.size;
  while (size > SLOT.minSize && bold.widthOfTextAtSize(text, size) > SLOT.maxWidth) size -= 0.5;
  page.drawText(text, { x: SLOT.x, y: SLOT.baseline, size, font: bold, color: rgb(0x0b / 255, 0x1f / 255, 0x3a / 255) });
  doc.setTitle(`Paleon Training corporate staff training - introduced by ${latin1(referrer.name)}`);
  return Buffer.from(await doc.save());
}

let cached: Attachment[] | null = null;

/** The pack files as they are on disk. A missing file is logged and left out, so the email still goes. */
function plainAttachments(): Attachment[] {
  if (cached) return cached;
  const out: Attachment[] = [];
  for (const f of PARTNER_PACK_FILES) {
    try {
      out.push({ filename: f.file, content: fs.readFileSync(path.join(PARTNER_PACK_DIR, f.file)), contentType: f.contentType });
    } catch (err) {
      logger.error(`Partner pack file missing: ${f.file}`, err);
    }
  }
  if (out.length === PARTNER_PACK_FILES.length) cached = out;
  return out;
}

/**
 * The pack as email attachments. With a referrer, the company overview carries their name
 * and referral ID; if that fails the blank sheet goes instead, so the email always goes.
 */
export async function partnerPackAttachments(referrer?: Referrer): Promise<Attachment[]> {
  const files = plainAttachments();
  if (!referrer) return files;
  try {
    const sheet = await personalisedCompanySheet(referrer);
    return files.map((a) => (a.filename === COMPANY_SHEET_FILE ? { ...a, content: sheet } : a));
  } catch (err) {
    logger.error("Could not personalise the company overview", err);
    return files;
  }
}
