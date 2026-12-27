import bcrypt from "bcryptjs";
import request from "supertest";
import { createApp } from "../../src/app";
import { config } from "../../src/config";
import { Course, CourseModule, Enrollment, Lesson, Payment, User } from "../../src/models";
import { emailAdapter, MemoryEmailAdapter } from "../../src/utils/email";

// Balance in parts (2026-12-27): HSE is ₦20,000 deposit + four parts of ₦20,000.

const app = createApp();
const mem = emailAdapter as MemoryEmailAdapter;

async function makeUser(email: string, role: "student" | "instructor" | "admin", country = "NG") {
  return User.create({
    email,
    passwordHash: await bcrypt.hash("Password123!", 4),
    firstName: "Ada",
    lastName: "Obi",
    role,
    country,
    emailVerifiedAt: new Date(),
  });
}
async function login(email: string) {
  return (await request(app).post("/api/auth/login").send({ email, password: "Password123!" })).body.accessToken as string;
}
async function setup(slug = "hse-fundamentals", country = "NG") {
  const instructor = await makeUser("parts-inst@example.com", "instructor");
  const course = await Course.create({ title: "HSE Fundamentals", slug, durationWeeks: 8, status: "published", instructorId: instructor.id });
  const lessons: Lesson[] = [];
  for (let n = 1; n <= 8; n++) {
    const day = await CourseModule.create({ courseId: course.id, title: `Day ${n}`, weekNumber: n });
    lessons.push(await Lesson.create({ moduleId: day.id, title: `Day ${n} Lesson 1`, order: 1 }));
  }
  const student = await makeUser("parts-student@example.com", "student", country);
  const token = await login(student.email);
  const enrollment = await Enrollment.create({ courseId: course.id, studentId: student.id, depositPaidAt: new Date() });
  mem.clear();
  return { course, lessons, student, token, enrollment };
}

// Stands in for Flutterwave: remembers each checkout and reports it as paid.
const charges: { tx_ref: string; amount: number; currency: string }[] = [];
function mockFlutterwave() {
  jest.spyOn(global, "fetch").mockImplementation(async (url, init) => {
    const u = String(url);
    let body: unknown;
    if (u.endsWith("/v3/payments")) {
      const sent = JSON.parse(String(init!.body));
      charges.push({ tx_ref: sent.tx_ref, amount: sent.amount, currency: sent.currency });
      body = { status: "success", data: { link: "https://checkout.flutterwave.com/x" } };
    } else {
      const id = Number(/transactions\/(\d+)\/verify/.exec(u)![1]);
      body = { status: "success", data: { id, status: "successful", ...charges[id - 1] } };
    }
    return new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });
  });
}

describe("Paying the balance in parts", () => {
  const original = { ...config.flutterwave };
  beforeEach(() => {
    charges.length = 0;
    config.flutterwave.secretKey = "FLWSECK_TEST-jest";
    config.flutterwave.secretHash = "hash";
    mockFlutterwave();
  });
  afterEach(() => jest.restoreAllMocks());
  afterAll(() => Object.assign(config.flutterwave, original));

  const start = (token: string, courseId: string, kind: string) =>
    request(app).post("/api/payments/instalment").set("Authorization", `Bearer ${token}`).send({ courseId, kind });
  const webhook = (id: number) =>
    request(app).post("/api/payments/flutterwave/webhook").set("verif-hash", "hash").send({ event: "charge.completed", data: { id } });
  const verify = (token: string, id: number) =>
    request(app).post("/api/payments/instalment/verify").set("Authorization", `Bearer ${token}`).send({ transactionId: String(id) });
  const quote = async (token: string, courseId: string) =>
    (await request(app).get(`/api/payments/quote/${courseId}`).set("Authorization", `Bearer ${token}`)).body.quote.instalment;
  const openDays = async (token: string, lessons: Lesson[]) => {
    let open = 0;
    for (const l of lessons) {
      if ((await request(app).get(`/api/lessons/${l.id}`).set("Authorization", `Bearer ${token}`)).status === 200) open += 1;
    }
    return open;
  };

  it("opens Days 1-2, 4, 6, 7, then everything, and totals ₦100,000", async () => {
    const { course, lessons, token, enrollment } = await setup();
    expect(await openDays(token, lessons)).toBe(2);
    expect(await quote(token, course.id)).toMatchObject({
      balanceNgn: 80_000,
      unlockedDays: 2,
      parts: { partNgn: 20_000, totalParts: 4, paidParts: 0, nextUnlockedDays: 4 },
    });
    const days = [4, 6, 7, 8];
    for (let n = 1; n <= 4; n++) {
      expect((await start(token, course.id, "part")).status).toBe(201);
      expect(charges[n - 1]).toMatchObject({ amount: 20_000, currency: "NGN" });
      expect((await webhook(n)).status).toBe(200);
      expect(await openDays(token, lessons)).toBe(days[n - 1]);
      await enrollment.reload();
      expect(enrollment.paymentConfirmed).toBe(n === 4);
      if (n < 4) expect((await quote(token, course.id)).balanceNgn).toBe(80_000 - n * 20_000);
    }
    expect(20_000 + charges.reduce((sum, c) => sum + c.amount, 0)).toBe(100_000);
    expect(mem.sentMessages.filter((m) => m.subject.startsWith("Payment received"))).toHaveLength(3);
  });

  it("counts a part once when the webhook and the student's return arrive together", async () => {
    const { course, token, enrollment } = await setup();
    await start(token, course.id, "part");
    await Promise.all([webhook(1), verify(token, 1), webhook(1), verify(token, 1)]);
    await webhook(1);
    await enrollment.reload();
    expect(enrollment.instalmentPartsPaid).toBe(1);
    expect(await Payment.count({ where: { enrollmentId: enrollment.id, status: "succeeded" } })).toBe(1);
  });

  it("charges only what's left when the rest is paid at once", async () => {
    const { course, token, enrollment } = await setup();
    await start(token, course.id, "part");
    await webhook(1);
    await start(token, course.id, "balance");
    expect(charges[1].amount).toBe(60_000);
    await webhook(2);
    await enrollment.reload();
    expect(enrollment.paymentConfirmed).toBe(true);
  });

  it("tells the team about a part paid on a course that's already paid in full", async () => {
    const { course, token, enrollment } = await setup();
    await start(token, course.id, "part");
    await enrollment.update({ paymentConfirmed: true });
    await webhook(1);
    await enrollment.reload();
    expect(enrollment.instalmentPartsPaid).toBe(0);
    expect(mem.sentMessages.some((m) => /needs manual confirmation/.test(m.subject))).toBe(true);
  });

  it("isn't offered on other courses, or before the deposit", async () => {
    const { course, token, enrollment } = await setup("digital-marketing");
    expect((await quote(token, course.id)).parts).toBeUndefined();
    expect((await start(token, course.id, "part")).status).toBe(400);
    await enrollment.update({ depositPaidAt: null });
    expect((await start(token, course.id, "part")).status).toBe(400);
  });

  it("isn't offered outside Nigeria", async () => {
    const { course, token } = await setup("hse-fundamentals", "GH");
    expect((await quote(token, course.id)).parts).toBeUndefined();
    expect((await start(token, course.id, "part")).status).toBe(400);
  });

  it("lets an admin set the parts by hand, but not the full price", async () => {
    const { lessons, token, enrollment } = await setup();
    await makeUser("parts-admin@example.com", "admin");
    const admin = await login("parts-admin@example.com");
    const set = (partsPaid: number, t = admin) =>
      request(app).patch(`/api/admin/enrollments/${enrollment.id}/parts`).set("Authorization", `Bearer ${t}`).send({ partsPaid });
    expect((await set(2)).status).toBe(200);
    expect(await openDays(token, lessons)).toBe(6);
    expect((await set(4)).status).toBe(400);
    expect((await set(1, token)).status).toBe(403);
  });
});
