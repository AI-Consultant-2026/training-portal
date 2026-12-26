import "dotenv/config";

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

const nodeEnv = process.env.NODE_ENV ?? "development";

export const config = {
  nodeEnv,
  port: Number(process.env.PORT ?? 4000),
  corsOrigin: process.env.CORS_ORIGIN ?? "http://localhost:5173",
  bcryptSaltRounds: Number(process.env.BCRYPT_SALT_ROUNDS ?? 10),
  jwt: {
    accessSecret: requireEnv("JWT_ACCESS_SECRET"),
    accessExpiresIn: process.env.JWT_ACCESS_EXPIRES_IN ?? "15m",
    refreshExpiresInDays: parseRefreshDays(process.env.JWT_REFRESH_EXPIRES_IN ?? "7d"),
  },
  storageDriver: process.env.STORAGE_DRIVER ?? "local",
  uploadRoot: process.env.UPLOAD_ROOT ?? "/app/uploads",
  // Intentionally always optional/defaulted, even in production, unlike jwt.accessSecret above:
  // no real SMTP provider has been chosen yet (a deliberate follow-up, not done this pass), and
  // email sends are already best-effort/non-fatal (see backend/src/emails/index.ts) - the app
  // must still boot and serve traffic with email silently no-op'ing until a provider is set.
  email: {
    smtpHost: process.env.SMTP_HOST ?? "mailhog",
    smtpPort: Number(process.env.SMTP_PORT ?? 1025),
    smtpSecure: (process.env.SMTP_SECURE ?? "false") === "true",
    smtpUser: process.env.SMTP_USER ?? "",
    smtpPass: process.env.SMTP_PASS ?? "",
    fromAddress: process.env.EMAIL_FROM_ADDRESS ?? "no-reply@trainingportal.local",
    // Gap between campaign emails, across all campaigns: 45 seconds = at most 80 an hour.
    campaignIntervalMs:
      process.env.NODE_ENV === "test" ? 0 : (Number(process.env.SEND_INTERVAL_SECONDS) || 45) * 1000,
  },
  leadsNotifyEmail: process.env.LEADS_NOTIFY_EMAIL ?? "hello@paleontraining.com",
  // Where corporate training enquiries (the AI Workflow Productivity pages) are sent.
  corporateEnquiriesEmail: process.env.CORPORATE_ENQUIRIES_EMAIL ?? "corporate@paleontraining.com",
  // Where the in-portal "Report a problem" form sends reports (2026-09-25).
  supportEmail: process.env.SUPPORT_EMAIL ?? "support@paleontraining.com",
  // Optional, same reasoning as `email` above: error tracking is genuinely off (not
  // silently broken) until a Sentry project exists and this is set -- see
  // src/instrument.ts, which no-ops entirely when this is empty.
  sentryDsn: process.env.SENTRY_DSN ?? "",
  // Paystack secret key (sk_live_... / sk_test_...), used only to verify the signature on
  // Paystack's webhook calls (2026-09-28). Optional: unset = the webhook refuses every
  // call with 503 and payments are confirmed by hand on /admin/candidates, as before.
  // Nigeria's account. PAYSTACK_SECRET_KEY_NG wins if set; PAYSTACK_SECRET_KEY is the
  // name Render already uses, so production keeps working unchanged.
  paystackSecretKey: process.env.PAYSTACK_SECRET_KEY_NG || process.env.PAYSTACK_SECRET_KEY || "",
  // Every other country is its own Paystack account in its own currency (2026-10-30); the
  // env var names come from constants/countries.ts (PAYSTACK_SECRET_KEY_GH, _KE, _ZA).
  // Unset = that country can't take payments yet. See services/paystackAccounts.ts.
  paystackSecretKeys: {
    GH: process.env.PAYSTACK_SECRET_KEY_GH ?? "",
    KE: process.env.PAYSTACK_SECRET_KEY_KE ?? "",
    ZA: process.env.PAYSTACK_SECRET_KEY_ZA ?? "",
  } as Record<string, string>,
  // Flutterwave (2026-10-30): one account takes payments for Ghana, Kenya and South Africa
  // in cedis, shillings and rand (Nigeria stays on Paystack). Optional: unset = those
  // countries can't take payments. A test key (FLWSECK_TEST-...) uses Flutterwave's test
  // mode on the same API. The secret hash is the one typed into Flutterwave's dashboard
  // (Settings > Webhooks); Flutterwave sends it back in the verif-hash header.
  flutterwave: {
    secretKey: process.env.FLUTTERWAVE_SECRET_KEY ?? "",
    secretHash: process.env.FLUTTERWAVE_SECRET_HASH ?? "",
  },
  // Countries to treat as live on top of the ones marked live in constants/countries.ts,
  // e.g. "KE" or "KE,GH" (2026-10-30). Lets a country open for payments from Render's
  // Environment page, and lets the checkout be tested locally, without a code change.
  liveCountries: (process.env.LIVE_COUNTRIES ?? "")
    .split(",")
    .map((code) => code.trim().toUpperCase())
    .filter(Boolean),
  // VTpass (2026-10-02): sends referral airtime/data rewards from /admin/referrals. Optional:
  // with no keys the "Send airtime/data" button is hidden and rewards are paid by hand as
  // before. VTPASS_ENV defaults to sandbox, so real money only moves once it is set to
  // "live" deliberately.
  vtpass: {
    apiKey: process.env.VTPASS_API_KEY ?? "",
    secretKey: process.env.VTPASS_SECRET_KEY ?? "",
    publicKey: process.env.VTPASS_PUBLIC_KEY ?? "",
    live: process.env.VTPASS_ENV === "live",
    // Only if VTpass ever moves its API host; otherwise leave unset.
    baseUrlOverride: process.env.VTPASS_BASE_URL ?? "",
  },
  // VTU.ng (2026-10-07): replaces VTpass for referral rewards when both are set, because it
  // needs no business KYC. It logs in with the VTU.ng account's own username/email and
  // password (the account needs the Reseller role and "Enable API Access" turned on).
  // There is no sandbox: once these are set, every send spends real money.
  vtung: {
    username: process.env.VTUNG_USERNAME ?? "",
    password: process.env.VTUNG_PASSWORD ?? "",
  },
  analytics: {
    // Google Analytics 4 Measurement ID ("G-XXXXXXXXXX"). Unset or malformed = analytics
    // off: /analytics.js serves a no-op stub, so no Google script loads and no consent
    // banner shows. See marketing/analytics.js for the consent behaviour.
    ga4MeasurementId: /^G-[A-Z0-9]{4,}$/.test(process.env.GA4_MEASUREMENT_ID ?? "")
      ? (process.env.GA4_MEASUREMENT_ID as string)
      : "",
    // Meta Pixel ID (digits only, from Meta Events Manager), for measuring Facebook/Instagram
    // ads (2026-09-26). Unset or malformed = no Pixel. Only loads after the visitor accepts
    // cookies -- see marketing/analytics.js.
    metaPixelId: /^\d{10,20}$/.test(process.env.META_PIXEL_ID ?? "") ? (process.env.META_PIXEL_ID as string) : "",
  },
};

function parseRefreshDays(value: string): number {
  const match = /^(\d+)d$/.exec(value);
  return match ? Number(match[1]) : 7;
}
