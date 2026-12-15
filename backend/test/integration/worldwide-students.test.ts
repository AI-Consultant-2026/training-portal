import bcrypt from "bcryptjs";
import request from "supertest";
import { createApp } from "../../src/app";
import { config } from "../../src/config";
import { Course, CourseModule, Enrollment, Lesson, Payment, User } from "../../src/models";

// Students worldwide (2026-12-15): the register page offers 40 more countries after the
// four markets, and students from them pay in US dollars by card through Flutterwave.

const app = createApp();
const HASH = "jest-flw-hash-world";

// Digital Marketing in US dollars (constants/worldCountries.ts): $110 = $15 deposit + $95.
const PRICE = 110;
const DEPOSIT = 15;
const BALANCE = 95;

const registration = { password: "Password123!", firstName: "Mwila", lastName: "Banda" };

async function makeUser(email: string, role: "student" | "instructor", country: string) {
  return User.create({
    email,
    passwordHash: await bcrypt.hash("Password123!", 4),
    firstName: "Mwila",
    lastName: "Banda",
    role,
    country,
    emailVerifiedAt: new Date(),
  });
}

async function setup(country = "ZM") {
  const instructor = await makeUser("world-instructor@example.com", "instructor", "NG");
  const course = await Course.create({
    title: "Digital Marketing",
    slug: "digital-marketing",
    durationWeeks: 8,
    status: "published",
    instructorId: instructor.id,
  });
  for (let n = 1; n <= 3; n++) {
    const day = await CourseModule.create({ courseId: course.id, title: `Day ${n}`, weekNumber: n });
    await Lesson.create({ moduleId: day.id, title: `Day ${n} Lesson 1`, order: 1 });
  }
  const student = await makeUser("world-student@example.com", "student", country);
  const login = await request(app).post("/api/auth/login").send({ email: student.email, password: "Password123!" });
  return { course, student, token: login.body.accessToken as string };
}

function json(body: unknown) {
  return new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });
}

describe("Register page countries", () => {
  it("lists the four markets, then English-speaking Africa, then the rest of the world", async () => {
    const res = await request(app).get("/api/countries");
    const codes = res.body.countries.map((c: { code: string }) => c.code);
    expect(codes).toHaveLength(44);
    expect(codes.slice(0, 5)).toEqual(["NG", "GH", "KE", "ZA", "BW"]);
    expect(codes.indexOf("ZM")).toBeLessThan(codes.indexOf("GB"));
    expect(codes.slice(-2)).toEqual(["AE", "DE"]);
    const groups = res.body.countries.map((c: { group: string }) => c.group);
    expect(groups.slice(0, 4)).toEqual(["markets", "markets", "markets", "markets"]);
    expect(groups.filter((g: string) => g === "africa")).toHaveLength(18);
    expect(groups.filter((g: string) => g === "world")).toHaveLength(22);

    const zambia = res.body.countries.find((c: { code: string }) => c.code === "ZM");
    expect(zambia).toMatchObject({ name: "Zambia", regionLabel: "Province", currencyName: "US dollars" });
    expect(zambia.regions).toEqual(expect.arrayContaining(["Lusaka", "Copperbelt"]));
    expect(zambia.regions).toHaveLength(10);
  });

  it("guesses a visitor from the UK or the US from Cloudflare's header", async () => {
    expect((await request(app).get("/api/countries").set("CF-IPCountry", "gb")).body.detected).toBe("GB");
    expect((await request(app).get("/api/countries").set("CF-IPCountry", "US")).body.detected).toBe("US");
    expect((await request(app).get("/api/countries").set("CF-IPCountry", "FR")).body.detected).toBeNull();
  });

  it("registers a Zambian student in Lusaka", async () => {
    const res = await request(app).post("/api/auth/register").send({
      ...registration,
      email: "jest-zambia-student@example.com",
      country: "ZM",
      location: "Lusaka",
      phone: "+260 97 123 4567",
    });
    expect(res.status).toBe(201);
    expect(res.body.user.country).toBe("ZM");
    const user = await User.findOne({ where: { email: "jest-zambia-student@example.com" } });
    expect(user?.location).toBe("Lusaka");
  });

  it("rejects a location from another country", async () => {
    const res = await request(app).post("/api/auth/register").send({
      ...registration,
      email: "jest-zambia-wrong@example.com",
      country: "ZM",
      location: "Lagos",
    });
    expect(res.status).toBe(400);
    expect(JSON.stringify(res.body)).toContain("Choose a location in your country");
  });

  it("rejects a country that isn't on the list", async () => {
    const res = await request(app).post("/api/auth/register").send({
      ...registration,
      email: "jest-france@example.com",
      country: "FR",
      location: "Lagos",
    });
    expect(res.status).toBe(400);
  });
});

describe("US dollar checkout for students worldwide", () => {
  const original = { ...config.flutterwave };
  beforeEach(() => {
    config.flutterwave.secretKey = "FLWSECK_TEST-jest";
    config.flutterwave.secretHash = HASH;
  });
  afterEach(() => {
    jest.restoreAllMocks();
  });
  afterAll(() => {
    config.flutterwave.secretKey = original.secretKey;
    config.flutterwave.secretHash = original.secretHash;
  });

  it("quotes a Zambian student in US dollars on Flutterwave", async () => {
    const { course, token } = await setup();
    const res = await request(app).get(`/api/payments/quote/${course.id}`).set("Authorization", `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body.quote).toEqual({
      checkout: {
        country: "INTL",
        gateway: "flutterwave",
        currency: { code: "USD", symbol: "$", spaced: false },
        currencyName: "US dollars",
        whatsappLink: "https://wa.me/447508823495",
      },
      baseAmountNgn: PRICE,
      card: { currency: "USD", amount: PRICE, enabled: true },
      instalment: { depositNgn: DEPOSIT, balanceNgn: BALANCE, unlockedDays: 2, enabled: true },
    });
  });

  it("takes the deposit in US dollars by card and confirms it from the webhook", async () => {
    const { course, student, token } = await setup("GB");
    let txRef = "";
    const mock = jest.spyOn(global, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.endsWith("/v3/payments")) {
        txRef = JSON.parse(String((init as RequestInit).body)).tx_ref;
        return json({ status: "success", data: { link: "https://checkout.flutterwave.com/v3/hosted/pay/usd" } });
      }
      if (/\/v3\/transactions\/\d+\/verify$/.test(url)) {
        return json({ status: "success", data: { id: 777, tx_ref: txRef, status: "successful", currency: "USD", amount: DEPOSIT } });
      }
      throw new Error(`unexpected fetch ${url}`);
    });

    const start = await request(app)
      .post("/api/payments/instalment")
      .set("Authorization", `Bearer ${token}`)
      .send({ courseId: course.id, kind: "deposit" });
    expect(start.status).toBe(201);
    const sent = JSON.parse(String((mock.mock.calls[0][1] as RequestInit).body));
    expect(sent).toMatchObject({ amount: DEPOSIT, currency: "USD", payment_options: "card" });

    const enrollment = await Enrollment.findOne({ where: { courseId: course.id, studentId: student.id } });
    const pending = await Payment.findOne({ where: { enrollmentId: enrollment!.id } });
    expect(pending).toMatchObject({ status: "pending", currency: "USD", billingCountry: "INTL" });

    const hook = await request(app)
      .post("/api/payments/flutterwave/webhook")
      .set("verif-hash", HASH)
      .send({ event: "charge.completed", data: { id: 777, status: "successful" } });
    expect(hook.body.outcome).toBe("confirmed");
    await enrollment!.reload();
    expect(enrollment!.depositPaidAt).not.toBeNull();
  });

  it("gives the free preview the US dollar price for the new countries", async () => {
    const { course } = await setup();
    const day1 = await CourseModule.findOne({ where: { courseId: course.id, weekNumber: 1 } });
    await Lesson.update({ content: "Free lesson" }, { where: { moduleId: day1!.id } });
    const res = await request(app).get(`/api/courses/${course.slug}/preview`);
    expect(res.status).toBe(200);
    expect(res.body.localPrices.ZM).toMatchObject({ price: PRICE, deposit: DEPOSIT, checkout: { country: "INTL" } });
    expect(res.body.localPrices.DE.checkout.currency.code).toBe("USD");
  });
});
