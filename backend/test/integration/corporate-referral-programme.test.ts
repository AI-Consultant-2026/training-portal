import bcrypt from "bcryptjs";
import request from "supertest";
import { createApp } from "../../src/app";
import { config } from "../../src/config";
import { quoteCorporateOrder } from "../../src/constants/corporatePricing";
import {
  AppSetting,
  CorporateClient,
  CorporateOrder,
  CorporateReferral,
  CorporateReferralCommission,
  CorporateReferralPartner,
  Course,
  User,
} from "../../src/models";
import { generateAccessToken } from "../../src/services/token.service";
import { emailAdapter, MemoryEmailAdapter } from "../../src/utils/email";

// Corporate Training Referral Programme (2026-12-06). The ten owner-brief scenarios plus the
// partner/admin flows. NG CyberSecure Workforce list price: ₦55,000 per learner.

const app = createApp();
const mail = emailAdapter as MemoryEmailAdapter;
const HASH = "jest-flw-hash";
const SLUGS = ["cybersecure-workforce-essentials", "ai-workflow-productivity", "ai-cybersecurity-professional-accelerator"];
const DAY = 86_400_000;

function json(body: unknown) {
  return new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });
}

function mockFlutterwave() {
  let opened: Record<string, unknown> = {};
  jest.spyOn(global, "fetch").mockImplementation(async (input, init) => {
    const url = String(input);
    if (url.endsWith("/v3/payments")) {
      opened = JSON.parse(String((init as RequestInit).body));
      return json({ status: "success", data: { link: "https://checkout.flutterwave.com/v3/hosted/pay/corp" } });
    }
    if (/\/v3\/transactions\/\d+\/verify$/.test(url)) {
      return json({ status: "success", data: { id: 777, tx_ref: opened.tx_ref, status: "successful", currency: opened.currency, amount: opened.amount } });
    }
    throw new Error(`unexpected fetch ${url}`);
  });
}

async function makeCourses() {
  const instructor = await User.create({
    email: "corp-instructor@example.com",
    passwordHash: await bcrypt.hash("Password123!", 4),
    firstName: "Ada",
    lastName: "Obi",
    role: "instructor",
  });
  for (const slug of SLUGS) {
    await Course.create({ title: slug, slug, durationWeeks: 4, status: "published", instructorId: instructor.id, metadata: { corporate: true } });
  }
}

async function adminToken() {
  const admin = await User.create({
    email: "admin@paleontraining.com",
    passwordHash: await bcrypt.hash("Password123!", 4),
    firstName: "Paleon",
    lastName: "Admin",
    role: "admin",
    emailVerifiedAt: new Date(),
  } as never);
  return generateAccessToken(admin);
}

const PROFILE = {
  phone: "+234 803 000 0000",
  country: "Nigeria",
  city: "Lagos",
  background: "HR professional",
  organisation: "Talent Bridge Consulting",
  introMethod: "I advise HR directors at banks and telcos in Lagos.",
  payoutCurrency: "NGN",
  acceptTerms: true,
};

/** Registers a partner through the public endpoint, verifies the email and approves them. */
async function activePartner(admin: string, email: string, first = "Bola") {
  const reg = await request(app)
    .post("/api/corporate-referrals/register")
    .send({ firstName: first, lastName: "Partner", email, password: "Referral2026x", ...PROFILE });
  expect(reg.status).toBe(201);
  const token = reg.body.accessToken as string;
  const user = await User.findOne({ where: { email } });
  await user!.update({ emailVerifiedAt: new Date() } as never);
  const partner = await CorporateReferralPartner.findOne({ where: { userId: user!.id } });
  const ok = await request(app)
    .post(`/api/admin/corporate-referrals/partners/${partner!.id}/status`)
    .set("Authorization", `Bearer ${admin}`)
    .send({ status: "active" });
  expect(ok.status).toBe(200);
  return { token, partner: (await partner!.reload())!, user: user! };
}

const COMPANY = {
  companyName: "Zenith Logistics Ltd",
  website: "https://www.zenithlogistics.example",
  country: "Nigeria",
  industry: "Logistics",
  contactName: "Chidi Okafor",
  contactTitle: "HR Director",
  contactEmail: "chidi@zenithlogistics.example",
  contactPhone: "+234 802 111 2222",
  estimatedEmployees: 40,
  trainingInterests: ["CyberSecure Workforce"],
  notes: "Expanding; worried about phishing.",
  contactConsent: true,
  lawfulBasisConfirmed: true,
};

function introduce(token: string, body: Record<string, unknown> = {}) {
  return request(app).post("/api/corporate-referrals/introductions").set("Authorization", `Bearer ${token}`).send({ ...COMPANY, ...body });
}

/** A company buys online through the partner's link; returns the order once paid. */
async function buyThroughLink(code: string | null, seats: number, organisation = "Zenith Logistics Ltd", email = "chidi@zenithlogistics.example") {
  mockFlutterwave();
  const res = await request(app)
    .post("/api/corporate/orders")
    .send({ organisation, contactName: "Chidi Okafor", contactEmail: email, consent: true, region: "NG", programme: "cybersecure", seats, referralCode: code });
  expect(res.status).toBe(201);
  const hook = await request(app)
    .post("/api/payments/flutterwave/webhook")
    .set("verif-hash", HASH)
    .send({ event: "charge.completed", data: { id: 777, tx_ref: res.body.txRef, status: "successful" } });
  expect(hook.body.outcome).toBe("paid");
  jest.restoreAllMocks();
  return (await CorporateOrder.findOne({ where: { txRef: res.body.txRef } }))!;
}

const commissionsFor = (partnerId: string) => CorporateReferralCommission.findAll({ where: { partnerId }, order: [["createdAt", "ASC"]] });

describe("Corporate Training Referral Programme", () => {
  const original = { ...config.flutterwave };
  let admin: string;
  beforeEach(async () => {
    config.flutterwave.secretKey = "FLWSECK_TEST-jest";
    config.flutterwave.secretHash = HASH;
    await makeCourses();
    admin = await adminToken();
    mail.clear();
  });
  afterEach(async () => {
    jest.restoreAllMocks();
    await AppSetting.destroy({ where: { key: "corporateReferral" } });
  });
  afterAll(() => {
    config.flutterwave.secretKey = original.secretKey;
    config.flutterwave.secretHash = original.secretHash;
  });

  describe("company discount: 5% for 21 or more learners", () => {
    it.each([
      [10, 55000, 550000, 0],
      [20, 55000, 1100000, 0],
      [21, 52250, 1097250, 5],
      [50, 52250, 2612500, 5],
    ])("%i employees", (seats, unit, total, pct) => {
      expect(quoteCorporateOrder("NG", "cybersecure", seats)).toMatchObject({ unitPrice: unit, total, discountPercent: pct });
    });
  });

  describe("commission on employee counts (scenarios 1-4)", () => {
    it.each([
      [10, 55000],
      [20, 110000],
      [21, 109725],
      [50, 261250],
    ])("%i employees through the referral link earn 10%% of the amount paid", async (seats, commission) => {
      const { partner } = await activePartner(admin, "bola@example.com");
      const order = await buyThroughLink(partner.code, seats);
      expect(order.referralCode).toBe(partner.code);
      const lines = await commissionsFor(partner.id);
      expect(lines).toHaveLength(1);
      expect(lines[0]).toMatchObject({ status: "pending", kind: "commission", currency: "NGN" });
      expect(Number(lines[0].amount)).toBe(commission);
      expect(Number(lines[0].eligibleAmount)).toBe(commission * 10);
      const referral = await CorporateReferral.findByPk(lines[0].referralId);
      expect(referral).toMatchObject({ status: "won", source: "link" });
      expect(referral!.commissionWindowEndsAt!.getTime()).toBeGreaterThan(Date.now() + 360 * DAY);
    });
  });

  it("a quotation never creates commission", async () => {
    const { token, partner } = await activePartner(admin, "bola@example.com");
    const intro = await introduce(token);
    expect(intro.status).toBe(201);
    const res = await request(app)
      .patch(`/api/admin/corporate-referrals/referrals/${intro.body.referralId}`)
      .set("Authorization", `Bearer ${admin}`)
      .send({ status: "quotation_sent", quote: { currency: "NGN", seats: 40, gross: 2200000, discount: 110000, reference: "Q-001" } });
    expect(res.status).toBe(200);
    expect(await commissionsFor(partner.id)).toHaveLength(0);
    const dash = await request(app).get("/api/corporate-referrals/me").set("Authorization", `Bearer ${token}`);
    expect(dash.body.referrals[0]).toMatchObject({ status: "quotation_sent", potentialCommission: { currency: "NGN", amount: 209000 } });
    expect(dash.body.overview.pending).toEqual({});
  });

  it("partial payments each earn commission on what was received (scenario 5), then full payment completes it (scenario 6)", async () => {
    const { token, partner } = await activePartner(admin, "bola@example.com");
    const intro = await introduce(token);
    const id = intro.body.referralId;
    const pay = (net: number, ref: string) =>
      request(app)
        .post(`/api/admin/corporate-referrals/referrals/${id}/payments`)
        .set("Authorization", `Bearer ${admin}`)
        .send({ currency: "NGN", grossAmount: net, discountAmount: 0, receivedAt: new Date(Date.now() - 40 * DAY).toISOString(), invoiceRef: ref });

    // Invoice: ₦2,090,000 ex-VAT (40 learners, 5% off), paid 50% then 50%.
    expect((await pay(1045000, "INV-1 part 1")).status).toBe(201);
    let lines = await commissionsFor(partner.id);
    expect(lines.map((l) => Number(l.amount))).toEqual([104500]);
    expect((await pay(1045000, "INV-1 part 2")).status).toBe(201);
    lines = await commissionsFor(partner.id);
    expect(lines.map((l) => Number(l.amount))).toEqual([104500, 104500]);

    // Both payments are past the 30-day clearance, so they can be approved, then paid in one payout.
    for (const l of lines) {
      const r = await request(app).post(`/api/admin/corporate-referrals/commissions/${l.id}/approve`).set("Authorization", `Bearer ${admin}`).send({});
      expect(r.status).toBe(200);
    }
    const paid = await request(app)
      .post("/api/admin/corporate-referrals/commissions/pay")
      .set("Authorization", `Bearer ${admin}`)
      .send({ ids: lines.map((l) => l.id), payoutReference: "BT-0001", paidAt: new Date().toISOString() });
    expect(paid.status).toBe(200);
    const dash = await request(app).get("/api/corporate-referrals/me").set("Authorization", `Bearer ${token}`);
    expect(dash.body.overview).toMatchObject({ paid: { NGN: 209000 }, pending: {}, revenue: { NGN: 2090000 }, salesCompleted: 1 });
    expect(dash.body.referrals[0]).toMatchObject({ companyName: "Zenith Logistics Ltd", status: "commission_paid", actualCommission: { NGN: 209000 } });
    expect(dash.body.referrals[0].firstPaidAt).toBeTruthy();
    expect(dash.body.commissions[0]).toMatchObject({ status: "paid", payoutReference: "BT-0001" });
    expect(mail.sentMessages.some((m) => m.subject.startsWith("Commission paid"))).toBe(true);
  });

  it("commission can't be approved before the payment clears", async () => {
    const { partner } = await activePartner(admin, "bola@example.com");
    await buyThroughLink(partner.code, 10);
    const [line] = await commissionsFor(partner.id);
    const r = await request(app).post(`/api/admin/corporate-referrals/commissions/${line.id}/approve`).set("Authorization", `Bearer ${admin}`).send({});
    expect(r.status).toBe(409);
    expect(r.body.error.details.code).toBe("NOT_CLEARED");
  });

  it("refunds reduce pending commission and claw back paid commission (scenario 7)", async () => {
    const { partner } = await activePartner(admin, "bola@example.com");
    await buyThroughLink(partner.code, 10); // ₦550,000 -> ₦55,000 pending
    const overview = await request(app).get("/api/admin/corporate-referrals").set("Authorization", `Bearer ${admin}`);
    const paymentId = overview.body.referrals[0].payments[0].id;

    // Partial refund before approval: commission recalculated on what's left.
    await request(app).post(`/api/admin/corporate-referrals/payments/${paymentId}/refunds`).set("Authorization", `Bearer ${admin}`).send({ amount: 110000, note: "2 learners cancelled" });
    let [line] = await commissionsFor(partner.id);
    expect(Number(line.amount)).toBe(44000);
    expect(line.status).toBe("pending");

    // Approve (override clearance), pay, then a further refund: a negative adjustment.
    await request(app).post(`/api/admin/corporate-referrals/commissions/${line.id}/approve`).set("Authorization", `Bearer ${admin}`).send({ override: true });
    await request(app)
      .post("/api/admin/corporate-referrals/commissions/pay")
      .set("Authorization", `Bearer ${admin}`)
      .send({ ids: [line.id], payoutReference: "BT-2", paidAt: new Date().toISOString() });
    const r = await request(app).post(`/api/admin/corporate-referrals/payments/${paymentId}/refunds`).set("Authorization", `Bearer ${admin}`).send({ amount: 440000 });
    expect(r.status).toBe(200);
    const lines = await commissionsFor(partner.id);
    expect(lines.map((l) => [l.kind, l.status, Number(l.amount)])).toEqual([
      ["commission", "paid", 44000],
      ["refund_adjustment", "pending", -44000],
    ]);
    // A full refund of an unpaid line voids it.
    const over = await request(app).post(`/api/admin/corporate-referrals/payments/${paymentId}/refunds`).set("Authorization", `Bearer ${admin}`).send({ amount: 1 });
    expect(over.status).toBe(400);
  });

  it("two partners introducing the same company: the first is credited (scenario 8)", async () => {
    const a = await activePartner(admin, "first@example.com", "First");
    const b = await activePartner(admin, "second@example.com", "Second");
    expect((await introduce(a.token)).body).toMatchObject({ status: "new", flag: null });
    // Same company, different spelling and the same business domain.
    const second = await introduce(b.token, { companyName: "ZENITH LOGISTICS LIMITED", contactEmail: "hr@zenithlogistics.example", website: null });
    expect(second.status).toBe(201);
    expect(second.body).toMatchObject({ status: "under_review", flag: "duplicate" });
    expect(mail.sentMessages.some((m) => m.subject.includes("Possible duplicate referral"))).toBe(true);

    // The company buys through partner B's link: still credited to A.
    await buyThroughLink(b.partner.code, 21);
    expect(await commissionsFor(b.partner.id)).toHaveLength(0);
    const [line] = await commissionsFor(a.partner.id);
    expect(Number(line.amount)).toBe(109725);
  });

  it("an existing customer can't be referred (scenario 9)", async () => {
    await CorporateClient.create({ name: "Zenith Logistics Plc", country: "NG", contactEmail: "it@zenithlogistics.example", joinCode: "ZEN123" } as never);
    const { token, partner } = await activePartner(admin, "bola@example.com");
    const res = await introduce(token);
    expect(res.body).toMatchObject({ status: "rejected", flag: "existing_customer" });
    expect(mail.sentMessages.some((m) => m.subject.startsWith("Introduction not eligible"))).toBe(true);
    // Their next online order through the link earns nothing either.
    await buyThroughLink(partner.code, 30);
    expect(await commissionsFor(partner.id)).toHaveLength(0);
  });

  it("the same partner can't introduce the same company twice (scenario 10: duplicate lead)", async () => {
    const { token } = await activePartner(admin, "bola@example.com");
    expect((await introduce(token)).status).toBe(201);
    const again = await introduce(token, { contactEmail: "chidi@zenithlogistics.example", companyName: "Zenith Logistics" });
    expect(again.status).toBe(409);
    expect(again.body.error.details.code).toBe("DUPLICATE_INTRODUCTION");
    expect(await CorporateReferral.count()).toBe(1);
  });

  it("an introduced company that buys online without the link is still credited", async () => {
    const { token, partner } = await activePartner(admin, "bola@example.com");
    await introduce(token);
    await buyThroughLink(null, 10);
    expect(await commissionsFor(partner.id)).toHaveLength(1);
  });

  it("payments after the attribution period earn nothing", async () => {
    const { token, partner } = await activePartner(admin, "bola@example.com");
    const intro = await introduce(token);
    await CorporateReferral.update({ attributionExpiresAt: new Date(Date.now() - DAY) }, { where: { id: intro.body.referralId } });
    const res = await request(app)
      .post(`/api/admin/corporate-referrals/referrals/${intro.body.referralId}/payments`)
      .set("Authorization", `Bearer ${admin}`)
      .send({ currency: "NGN", grossAmount: 550000, receivedAt: new Date().toISOString() });
    expect(res.body.reason).toBe("the attribution period had ended");
    expect(await commissionsFor(partner.id)).toHaveLength(0);
  });

  describe("partner accounts", () => {
    it("a new partner is pending, can't introduce companies, and must verify email before approval", async () => {
      const reg = await request(app)
        .post("/api/corporate-referrals/register")
        .send({ firstName: "Tola", lastName: "New", email: "tola@example.com", password: "Referral2026x", ...PROFILE });
      expect(reg.status).toBe(201);
      const dash = await request(app).get("/api/corporate-referrals/me").set("Authorization", `Bearer ${reg.body.accessToken}`);
      expect(dash.body.partner).toMatchObject({ status: "pending", emailVerified: false });
      expect(dash.body.partner.code).toMatch(/^PCR[2-9A-HJKMNP-Z]{6}$/);
      expect((await introduce(reg.body.accessToken)).status).toBe(403);
      const approve = await request(app)
        .post(`/api/admin/corporate-referrals/partners/${dash.body.partner.id}/status`)
        .set("Authorization", `Bearer ${admin}`)
        .send({ status: "active" });
      expect(approve.status).toBe(409);
      // The welcome email carries the partner pack (2026-12-07).
      const welcome = mail.sentMessages.find((m) => m.to === "tola@example.com" && m.subject.includes("your partner pack"));
      expect(welcome).toBeDefined();
      expect(welcome!.attachments?.map((a) => a.filename)).toEqual([
        "paleon-referral-partner-pack.pdf",
        "paleon-corporate-training-company-sheet.pdf",
        "paleon-partner-introduction-templates.docx",
      ]);
      expect(welcome!.attachments!.every((a) => a.content.length > 10_000)).toBe(true);
      expect(welcome!.attachments![0].content.subarray(0, 4).toString()).toBe("%PDF");
      expect(welcome!.text).toContain("Confirm your email address");
      expect(welcome!.text).toContain("/partner-pack/paleon-referral-partner-pack.pdf");
      expect(welcome!.text).toContain("10% of the training fees");
      // The company overview carries the partner's name and referral ID (2026-12-07).
      const sheet = welcome!.attachments!.find((a) => a.filename === "paleon-corporate-training-company-sheet.pdf")!;
      const { PDFDocument } = await import("pdf-lib");
      expect((await PDFDocument.load(sheet.content)).getTitle()).toBe("Paleon Training corporate staff training - introduced by Tola New");
      expect((await PDFDocument.load(sheet.content)).getPageCount()).toBe(1);
      const own = await request(app).get("/api/corporate-referrals/me/company-sheet").set("Authorization", `Bearer ${reg.body.accessToken}`);
      expect(own.status).toBe(200);
      expect(own.headers["content-type"]).toContain("application/pdf");
      expect((await request(app).get("/api/corporate-referrals/me/company-sheet")).status).toBe(401);
      expect(mail.sentMessages.some((m) => m.subject.includes("[Referral programme] New referral partner registration"))).toBe(true);
    });

    it("requires accepting the terms, and refuses an email that already has an account", async () => {
      const noTerms = await request(app)
        .post("/api/corporate-referrals/register")
        .send({ firstName: "Tola", lastName: "New", email: "tola@example.com", password: "Referral2026x", ...PROFILE, acceptTerms: false });
      expect(noTerms.status).toBe(400);
      await activePartner(admin, "bola@example.com");
      const dup = await request(app)
        .post("/api/corporate-referrals/register")
        .send({ firstName: "Bola", lastName: "Again", email: "bola@example.com", password: "Referral2026x", ...PROFILE });
      expect(dup.status).toBe(409);
    });

    it("a suspended partner's link no longer attributes new companies", async () => {
      const { partner } = await activePartner(admin, "bola@example.com");
      await request(app).post(`/api/admin/corporate-referrals/partners/${partner.id}/status`).set("Authorization", `Bearer ${admin}`).send({ status: "suspended", note: "test" });
      await buyThroughLink(partner.code, 10);
      expect(await CorporateReferral.count()).toBe(0);
    });

    it("partners can't open the admin console", async () => {
      const { token } = await activePartner(admin, "bola@example.com");
      expect((await request(app).get("/api/admin/corporate-referrals").set("Authorization", `Bearer ${token}`)).status).toBe(403);
    });
  });

  it("introducing a company creates a sales lead, tells sales, and emails the company only with consent", async () => {
    const { token } = await activePartner(admin, "bola@example.com");
    mail.clear();
    await introduce(token);
    expect(mail.sentMessages.map((m) => m.to)).toEqual(
      expect.arrayContaining([config.corporateEnquiriesEmail, "bola@example.com", "chidi@zenithlogistics.example"]),
    );
    mail.clear();
    await introduce(token, { companyName: "Other Co", website: "other.example", contactEmail: "md@other.example", contactConsent: false });
    expect(mail.sentMessages.map((m) => m.to)).not.toContain("md@other.example");
    const referral = await CorporateReferral.findOne({ where: { companyName: "Other Co" } });
    expect(referral!.leadId).toBeTruthy();
  });

  it("settings change the rate for new commission and are validated", async () => {
    const bad = await request(app).put("/api/admin/corporate-referrals/settings").set("Authorization", `Bearer ${admin}`).send({ commissionRate: 0.9 });
    expect(bad.status).toBe(400);
    const ok = await request(app).put("/api/admin/corporate-referrals/settings").set("Authorization", `Bearer ${admin}`).send({ commissionRate: 0.12 });
    expect(ok.body.settings.commissionRate).toBe(0.12);
    const { partner } = await activePartner(admin, "bola@example.com");
    await buyThroughLink(partner.code, 10);
    expect(Number((await commissionsFor(partner.id))[0].amount)).toBe(66000);
  });

  it("exports CSV with formula injection neutralised", async () => {
    const { token } = await activePartner(admin, "bola@example.com");
    await introduce(token, { companyName: "=HYPERLINK(\"x\")", website: "evil.example", contactEmail: "a@evil.example" });
    const res = await request(app).get("/api/admin/corporate-referrals/export/referrals").set("Authorization", `Bearer ${admin}`);
    expect(res.status).toBe(200);
    expect(res.text).toContain(`"'=HYPERLINK(""x"")"`);
  });
});
