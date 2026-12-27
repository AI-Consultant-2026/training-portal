import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Route, Routes } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import * as coursesApi from "../../api/courses.api";
import * as enrollmentsApi from "../../api/enrollments.api";
import * as paymentsApi from "../../api/payments.api";
import { renderWithProviders } from "../../test/test-utils";
import { Course, PaymentQuote, User } from "../../types/api";
import { CardPaymentPage } from "./CardPaymentPage";

vi.mock("../../api/courses.api");
vi.mock("../../api/enrollments.api");
vi.mock("../../api/payments.api");

const STUDENT: User = {
  id: "student-1",
  email: "student@example.com",
  firstName: "Stu",
  lastName: "Dent",
  role: "student",
  status: "active",
  profileData: {},
  location: "Lagos",
  country: "NG",
  courseInterest: null,
  university: null,
  referralCode: null,
  emailVerifiedAt: "2026-01-01T00:00:00.000Z",
};

const COURSE = {
  id: "course-1",
  title: "HSE Fundamentals",
  slug: "hse-fundamentals",
  description: "",
  durationWeeks: 8,
  status: "published",
} as unknown as Course;

function quote(cardEnabled: boolean): PaymentQuote {
  return {
    baseAmountNgn: 100000,
    card: { currency: "NGN", amount: 100000, enabled: cardEnabled },
  };
}

type Enrollments = Awaited<ReturnType<typeof enrollmentsApi.fetchMyEnrollments>>;

function renderPage(q: PaymentQuote, enrollments: Enrollments = []) {
  vi.mocked(coursesApi.fetchCourseBySlug).mockResolvedValue(COURSE);
  vi.mocked(paymentsApi.fetchPaymentQuote).mockResolvedValue(q);
  vi.mocked(enrollmentsApi.fetchMyEnrollments).mockResolvedValue(enrollments);
  return renderWithProviders(
    <Routes>
      <Route path="/courses/:slug/pay/card" element={<CardPaymentPage />} />
    </Routes>,
    {
      route: `/courses/${COURSE.slug}/pay/card`,
      preloadedState: {
        auth: {
          user: STUDENT,
          accessToken: "token",
          status: "idle",
          bootstrapped: true,
          error: null,
          passwordReset: { status: "idle", error: null },
          emailVerification: { status: "idle", error: null, resendStatus: "idle" },
        },
      },
    },
  );
}

describe("CardPaymentPage", () => {
  it("shows an unavailable notice with a contact address while the course has no Paystack link", async () => {
    renderPage(quote(false));

    expect(await screen.findByText(/payment isn.t available for this course yet/i)).toBeInTheDocument();
    expect(screen.getByText("hello@paleontraining.com")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /with Paystack/i })).not.toBeInTheDocument();
  });

  it("shows the Naira price with no card fields of its own, and sends the student to Paystack", async () => {
    const assign = vi.fn();
    vi.stubGlobal("location", { ...window.location, assign });
    vi.mocked(paymentsApi.startCardPayment).mockResolvedValue({
      paymentLink: "https://paystack.com/pay/hse",
    } as Awaited<ReturnType<typeof paymentsApi.startCardPayment>>);
    renderPage(quote(true));

    const pay = await screen.findByRole("button", { name: /Pay \u20A6100,000 with Paystack/ });
    expect(screen.queryByLabelText(/card number/i)).not.toBeInTheDocument();
    expect(screen.getByText("student@example.com")).toBeInTheDocument();
    expect(screen.queryByText(/GBP/)).not.toBeInTheDocument();

    await userEvent.click(pay);

    await waitFor(() => expect(assign).toHaveBeenCalledWith("https://paystack.com/pay/hse"));
    expect(paymentsApi.startCardPayment).toHaveBeenCalledWith(COURSE.id);
    vi.unstubAllGlobals();
  });

  it("stays on the page and shows the error if the payment can't be started", async () => {
    vi.mocked(paymentsApi.startCardPayment).mockRejectedValue({
      response: { data: { error: { message: "Please verify your email before enrolling in a course" } } },
    });
    renderPage(quote(true));

    await userEvent.click(await screen.findByRole("button", { name: /with Paystack/i }));

    expect(await screen.findByText(/verify your email/i)).toBeInTheDocument();
  });

  it("offers a deposit option and opens Paystack checkout for it", async () => {
    const assign = vi.fn();
    Object.defineProperty(window, "location", { value: { ...window.location, assign }, writable: true });
    vi.mocked(paymentsApi.startInstalmentPayment).mockResolvedValue({
      paymentLink: "https://checkout.paystack.com/xyz",
    } as Awaited<ReturnType<typeof paymentsApi.startInstalmentPayment>>);
    renderPage({
      ...quote(true),
      instalment: { depositNgn: 20000, balanceNgn: 80000, unlockedDays: 2, enabled: true },
    });

    const depositButton = await screen.findByRole("button", { name: /pay \u20A620,000 deposit with paystack/i });
    expect(screen.getByText(/balance of \u20A680,000/i)).toBeInTheDocument();
    await userEvent.click(depositButton);

    await waitFor(() => expect(paymentsApi.startInstalmentPayment).toHaveBeenCalledWith("course-1", "deposit"));
    await waitFor(() => expect(assign).toHaveBeenCalledWith("https://checkout.paystack.com/xyz"));
  });

  it("lets a student who has paid the deposit pay the next part, or everything left", async () => {
    const assign = vi.fn();
    Object.defineProperty(window, "location", { value: { ...window.location, assign }, writable: true });
    vi.mocked(paymentsApi.startInstalmentPayment).mockResolvedValue({
      paymentLink: "https://checkout.flutterwave.com/part",
    } as Awaited<ReturnType<typeof paymentsApi.startInstalmentPayment>>);
    renderPage({
      ...quote(true),
      instalment: {
        depositNgn: 20000,
        balanceNgn: 60000,
        unlockedDays: 4,
        enabled: true,
        parts: { partNgn: 20000, totalParts: 4, paidParts: 1, nextUnlockedDays: 6 },
      },
    }, [
      { id: "e1", courseId: "course-1", paymentConfirmed: false, depositPaidAt: "2026-12-27T00:00:00Z", status: "active" },
    ] as unknown as Enrollments);

    expect(await screen.findByText(/Opens Days 5\u20136/)).toBeInTheDocument();
    expect(screen.getByText(/3 payments of \u20A620,000 left/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /pay \u20A660,000/i })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /pay \u20A620,000 with/i }));
    await waitFor(() => expect(paymentsApi.startInstalmentPayment).toHaveBeenCalledWith("course-1", "part"));
    await waitFor(() => expect(assign).toHaveBeenCalledWith("https://checkout.flutterwave.com/part"));
  });

  it("applies a discount code to the full payment and sends it with the checkout", async () => {
    const user = userEvent.setup();
    renderPage(quote(true));
    await screen.findByText(/have a discount code/i);
    vi.mocked(paymentsApi.fetchPaymentQuote).mockResolvedValueOnce({
      ...quote(true),
      discount: { code: "FULLPAY15", percentOff: 15, originalAmount: 100000, amount: 85000 },
    });
    vi.mocked(paymentsApi.startCardPayment).mockReturnValue(new Promise(() => {}));

    await user.type(screen.getByLabelText(/have a discount code/i), "fullpay15");
    await user.click(screen.getByRole("button", { name: /apply/i }));

    expect(await screen.findByText(/code FULLPAY15: 15% off/i)).toBeInTheDocument();
    expect(paymentsApi.fetchPaymentQuote).toHaveBeenLastCalledWith(COURSE.id, "FULLPAY15");
    await user.click(screen.getByRole("button", { name: /pay .*85,000/i }));
    await waitFor(() => expect(paymentsApi.startCardPayment).toHaveBeenCalledWith(COURSE.id, "FULLPAY15"));
  });

  it("shows why a code was rejected", async () => {
    const user = userEvent.setup();
    renderPage(quote(true));
    await screen.findByText(/have a discount code/i);
    vi.mocked(paymentsApi.fetchPaymentQuote).mockRejectedValueOnce({
      response: { data: { error: { message: "This discount code isn't valid or has expired." } } },
    });
    await user.type(screen.getByLabelText(/have a discount code/i), "NOPE");
    await user.click(screen.getByRole("button", { name: /apply/i }));
    expect(await screen.findByText(/isn.t valid or has expired/i)).toBeInTheDocument();
  });
});
