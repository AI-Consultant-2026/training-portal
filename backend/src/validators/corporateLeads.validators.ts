import { z } from "zod";
import { COUNTRY_CODES } from "../constants/countries";

// The enquiry form on the AI Workflow Productivity corporate pages (2026-11-02):
// /ng, /za, /gh and /ke/corporate-training/ai-workflow-productivity.
// The option lists here and in views/corporateAiWorkflow.ts must match.

// Organisation size (the Readiness Check's "Number of employees").
export const CORPORATE_EMPLOYEE_BANDS = ["1–49", "50–249", "250–999", "1,000+"] as const;

// The enquiry form's "Staff to train" (owner, 2026-11-13): the same bands as the volume
// discount tiers, so an enquiry shows which price applies. The old organisation-size bands are
// still accepted from pages cached before the change.
// 2026-12-06: the volume discount became 5% for 21+ learners, so the bands now split at 20/21.
export const CORPORATE_HEADCOUNT_BANDS = ["1–20", "21–49", "50–199", "200+"] as const;
export const HEADCOUNT_BAND_LABELS: Record<(typeof CORPORATE_HEADCOUNT_BANDS)[number], string> = {
  "1–20": "1–20 learners (list price)",
  "21–49": "21–49 learners (5% off)",
  "50–199": "50–199 learners (5% off)",
  "200+": "200+ learners (5% off)",
};
/** Bands sent by pages cached before 2026-12-06; still accepted. */
export const LEGACY_HEADCOUNT_BANDS = ["1–9", "10–49"] as const;

export const CORPORATE_DEPARTMENTS = [
  "Whole organisation",
  "Leadership / Executive",
  "HR / Learning & Development",
  "Finance",
  "Operations",
  "Sales",
  "Marketing",
  "Customer Service",
  "Administration",
  "Procurement",
  "Project Management",
  "IT / Digital",
  "Other",
] as const;

export const CORPORATE_REQUIREMENTS = [
  "Executive AI briefing (self-paced)",
  "Department training",
  "Whole-workforce training",
  "AI Workflow Transformation Programme",
  "AI governance / policy module",
  "Review of current AI use",
  "Not sure yet",
] as const;

// The CyberSecure Workforce pages' options (2026-11-02):
// /ng, /za, /gh and /ke/corporate-training/cybersecure-workforce.
export const CYBERSECURE_REQUIREMENTS = [
  "Executive awareness module",
  "Department training",
  "Organisation-wide awareness programme",
  "Not sure yet",
] as const;

// The AI + Cybersecurity Professional Accelerator pages' options (2026-11-02):
// /ng, /za, /gh and /ke/corporate-training/ai-cybersecurity-professional-accelerator.
export const ACCELERATOR_REQUIREMENTS = [
  "Executive AI + Cybersecurity module",
  "Professional Accelerator for a team",
  "Department-specific programme",
  "Developing AI and cyber champions",
  "Not sure yet",
] as const;

// Any programme's options are accepted.
const ALL_REQUIREMENTS = Array.from(
  new Set<string>([...CORPORATE_REQUIREMENTS, ...CYBERSECURE_REQUIREMENTS, ...ACCELERATOR_REQUIREMENTS]),
) as [string, ...string[]];

// Which corporate programme the enquiry came from; older AI pages send none.
export const CORPORATE_PROGRAMMES = ["ai-workflow", "cybersecure-workforce", "ai-cyber-accelerator"] as const;
export type CorporateProgramme = (typeof CORPORATE_PROGRAMMES)[number];

// Corporate training is online only, per learner or in a private company portal (owner, 2026-11-13): never live,
// facilitator-led or hybrid. No form asks any more; kept so older leads still validate.
export const CORPORATE_DELIVERY = ["Online", "In-house", "Not sure"] as const;

// reserve = a January 2027 company onboarding slot, taster = the free self-paced leadership preview (2026-11-13).
export const CORPORATE_INTENTS = ["consultation", "proposal", "reserve", "taster"] as const;

// The words the visitor agreed to, saved with the lead.
export const CORPORATE_CONSENT_TEXT =
  "I agree that Paleon Training may use these details to respond to my enquiry, as described in the Privacy Policy.";

const PHONE_REGEX = /^[0-9+()\s-]{7,20}$/;
const short = (max = 150) => z.string().trim().min(1).max(max);
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => (v ? v : undefined));

export const corporateLeadSchema = z.object({
  body: z.object({
    name: short(),
    // Optional since the form was shortened (2026-11-13); older pages still send them.
    jobTitle: optionalText(150),
    organisation: short(200),
    // XX = another country (2026-11-13).
    country: z.enum([...COUNTRY_CODES, "XX"]),
    email: z.string().trim().email().max(200),
    phone: z
      .string()
      .trim()
      .optional()
      .transform((v) => (v ? v : undefined))
      .refine((v) => v === undefined || PHONE_REGEX.test(v), { message: "Invalid phone number" }),
    employees: z.enum([...CORPORATE_HEADCOUNT_BANDS, ...LEGACY_HEADCOUNT_BANDS, ...CORPORATE_EMPLOYEE_BANDS]),
    department: z.enum(CORPORATE_DEPARTMENTS).optional(),
    requirement: z.enum(ALL_REQUIREMENTS).optional(),
    delivery: z.enum(CORPORATE_DELIVERY).optional(),
    message: optionalText(3000),
    intent: z.enum(CORPORATE_INTENTS).default("consultation"),
    programme: z.enum(CORPORATE_PROGRAMMES).default("ai-workflow"),
    // Required: they must agree before we can reply.
    consent: z.literal(true, { errorMap: () => ({ message: "Please tick the box so we can reply to your enquiry" }) }),
    // Optional: occasional marketing updates.
    updates: z.boolean().optional(),
    // The page the form was sent from.
    page: optionalText(300),
    // Corporate referral partner code from ?ref= (2026-12-06); unknown codes are ignored.
    referralCode: optionalText(20),
    // Honeypot: hidden from people, so anything here is a bot.
    website: z.string().max(0).optional(),
  }),
});

export type CorporateLeadInput = z.infer<typeof corporateLeadSchema>["body"];

// The free leadership preview's one-step sign-up (2026-11-13): name, work email, organisation,
// country and which programme to open first. No headcount: it is not an enquiry.
export const corporatePreviewSchema = z.object({
  body: z.object({
    name: short(),
    jobTitle: optionalText(150),
    organisation: short(200),
    country: z.enum([...COUNTRY_CODES, "XX"]),
    email: z.string().trim().email().max(200),
    programme: z.enum(["cybersecure", "ai-workflow", "accelerator"]).default("cybersecure"),
    consent: z.literal(true, { errorMap: () => ({ message: "Please tick the box so we can send your preview" }) }),
    updates: z.boolean().optional(),
    page: optionalText(300),
    website: z.string().max(0).optional(),
  }),
});

export type CorporatePreviewInput = z.infer<typeof corporatePreviewSchema>["body"];
