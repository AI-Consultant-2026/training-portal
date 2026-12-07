import fs from "fs";
import path from "path";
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

let cached: { filename: string; content: Buffer; contentType: string }[] | null = null;

/** The pack as email attachments. A missing file is logged and left out, so the email still goes. */
export function partnerPackAttachments(): { filename: string; content: Buffer; contentType: string }[] {
  if (cached) return cached;
  const out: { filename: string; content: Buffer; contentType: string }[] = [];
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
