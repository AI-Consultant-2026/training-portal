import { useEffect, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { createSponsorLink, fetchPaymentQuote, startCardPayment, startInstalmentPayment } from "../../api/payments.api";
import { PAYMENT_CONFIRMATION_PROMISE } from "./paymentCopy";
import { useAppDispatch, useAppSelector } from "../../app/hooks";
import { Alert } from "../../components/ui/Alert";
import { Button } from "../../components/ui/Button";
import { Spinner } from "../../components/ui/Spinner";
import { PaymentQuote } from "../../types/api";
import { fetchCourseBySlug } from "../courses/coursesSlice";
import { fetchMyEnrollments } from "../enrollments/enrollmentsSlice";
import { track } from "../../lib/analytics";
import { PaymentTrustStrip } from "./PaymentTrustStrip";
import { countryName } from "../../api/countries.api";
import { formatPrice, gatewayName, isFlutterwave } from "./checkout";

// Card payments are taken in Naira on Paystack, so card details are never entered on
// Paleon's own site. Paying in full goes to the course's Paystack Payment Page; paying in
// instalments (2026-10-11) opens Paystack checkout for a deposit that unlocks the first
// days, then later for the balance. The webhook confirms payments, matched by the email
// the student pays with (or, for instalments, the enrolment id the charge carries).
// A live Ghana, Kenya or South Africa (2026-10-30) pays in its own currency on Flutterwave
// instead, deposit, balance or full price, each confirmed automatically.
export function CardPaymentPage() {
  const { slug } = useParams<{ slug: string }>();
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { selectedCourse: course } = useAppSelector((state) => state.courses);
  const { user } = useAppSelector((state) => state.auth);
  const { items: enrollments } = useAppSelector((state) => state.enrollments);
  const myEnrollment = course ? enrollments.find((e) => e.courseId === course.id) : undefined;
  const depositPaid = !!myEnrollment?.depositPaidAt && !myEnrollment?.paymentConfirmed;

  const [quote, setQuote] = useState<PaymentQuote | null>(null);
  const [quoteError, setQuoteError] = useState(false);
  const [starting, setStartingKind] = useState<"full" | "deposit" | "part" | "balance" | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Discount code (2026-11-18): lowers the pay-in-full price only. A link can carry it as
  // ?code=FULLPAY15 so it's applied as soon as the page loads.
  const [codeInput, setCodeInput] = useState(searchParams.get("code") ?? "");
  const [appliedCode, setAppliedCode] = useState<string | null>(null);
  const [codeError, setCodeError] = useState<string | null>(null);
  const [applying, setApplying] = useState(false);

  useEffect(() => {
    if (slug) dispatch(fetchCourseBySlug(slug));
    dispatch(fetchMyEnrollments());
  }, [dispatch, slug]);

  useEffect(() => {
    if (!course) return;
    setQuoteError(false);
    fetchPaymentQuote(course.id)
      .then(setQuote)
      .catch(() => setQuoteError(true));
    const fromLink = searchParams.get("code")?.trim();
    if (fromLink) void applyCode(fromLink);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [course]);

  async function applyCode(raw: string) {
    if (!course) return;
    const code = raw.trim();
    if (!code) return;
    setApplying(true);
    setCodeError(null);
    try {
      const discounted = await fetchPaymentQuote(course.id, code);
      setQuote(discounted);
      setAppliedCode(discounted.discount?.code ?? code.toUpperCase());
      setCodeInput(discounted.discount?.code ?? code.toUpperCase());
      track("discount_code_applied", { code: discounted.discount?.code, course_slug: course.slug });
    } catch (err) {
      setCodeError(
        (err as { response?: { data?: { error?: { message?: string } } } })?.response?.data?.error?.message ??
          "Couldn't check this code. Please try again.",
      );
    } finally {
      setApplying(false);
    }
  }

  async function removeCode() {
    if (!course) return;
    setAppliedCode(null);
    setCodeInput("");
    setCodeError(null);
    setQuote(await fetchPaymentQuote(course.id).catch(() => quote));
  }

  async function handlePay(kind: "full" | "deposit" | "part" | "balance") {
    if (!course) return;
    setStartingKind(kind);
    setError(null);
    try {
      const { paymentLink } =
        kind === "full"
          ? await (appliedCode ? startCardPayment(course.id, appliedCode) : startCardPayment(course.id))
          : await startInstalmentPayment(course.id, kind);
      const value =
        kind === "full"
          ? (quote?.discount?.amount ?? quote?.card.amount)
          : kind === "deposit"
            ? quote?.instalment?.depositNgn
            : kind === "part"
              ? quote?.instalment?.parts?.partNgn
              : quote?.instalment?.balanceNgn;
      track("card_payment_started", { currency: quote?.card.currency ?? "NGN", value, course_slug: course.slug, plan: kind });
      window.location.assign(paymentLink);
    } catch (err) {
      const message =
        (err as { response?: { data?: { error?: { message?: string } } } })?.response?.data?.error
          ?.message ?? "Could not start this payment. Please try again.";
      setError(message);
      setStartingKind(null);
    }
  }

  if (!course) {
    return (
      <div className="flex justify-center py-16">
        <Spinner />
      </div>
    );
  }

  // No Paystack link for this course (e.g. an archived course): nothing to pay here, so
  // point to support instead of a button that would only be rejected.
  if (quote && !quote.card.enabled) {
    return (
      <div className="mx-auto mt-16 max-w-md px-6 text-center" role="status">
        <h1 className="text-2xl font-semibold text-gray-900">Payment isn&rsquo;t available for this course yet</h1>
        <p className="mt-3 text-gray-600">
          If you&rsquo;d like to take {course.title}, contact us at{" "}
          <span className="font-medium text-gray-800">hello@paleontraining.com</span> and we&rsquo;ll help you get
          started.
        </p>
        <Button className="mt-6" onClick={() => navigate(`/courses/${course.slug}`)}>
          Back to course
        </Button>
      </div>
    );
  }

  const money = (n: number) => formatPrice(quote?.checkout, n);
  const gateway = gatewayName(quote?.checkout);
  const flutterwave = isFlutterwave(quote?.checkout);
  // A student from a country that isn't live yet still pays the Naira price on Paystack.
  const payingFromAbroad = !!user?.country && user.country !== "NG" && (quote?.checkout?.country ?? "NG") === "NG";
  const instalment = quote?.instalment?.enabled ? quote.instalment : null;
  const parts = instalment?.parts ?? null;
  const partsLeft = parts ? parts.totalParts - parts.paidParts : 0;

  return (
    <div className="mx-auto mt-10 max-w-md px-6 pb-16">
      <h1 className="text-2xl font-semibold text-gray-900">
        {depositPaid ? "Pay your balance" : flutterwave ? "Pay for your course" : "Pay by card"}
      </h1>
      <p className="mt-1 text-sm text-gray-500">{course.title}</p>

      {!quote ? (
        <div className="mt-4 rounded-lg border border-gray-200 bg-gray-50 p-4 text-sm">
          {quoteError ? <Alert message="Couldn't load pricing for this course. Please try again." /> : <Spinner />}
        </div>
      ) : depositPaid && instalment && parts && partsLeft > 1 ? (
        <div className="mt-4 space-y-3">
          <p className="text-sm text-gray-600">
            Days 1&ndash;{instalment.unlockedDays} are open. You have {money(instalment.balanceNgn)} left to pay.
          </p>
          <div className="rounded-lg border-2 border-blue-600 bg-white p-4 text-sm">
            <p className="text-base font-semibold text-gray-900">Pay the next {money(parts.partNgn)}</p>
            <p className="mt-1 text-gray-600">
              {parts.nextUnlockedDays === instalment.unlockedDays + 1
                ? <>Opens Day {parts.nextUnlockedDays}.</>
                : <>Opens Days {instalment.unlockedDays + 1}&ndash;{parts.nextUnlockedDays}.</>}{" "}
              {partsLeft} payments of {money(parts.partNgn)} left. Same total price, no extra fees.
            </p>
            <Button
              className="mt-3 w-full"
              onClick={() => handlePay("part")}
              isLoading={starting === "part"}
              disabled={starting !== null}
            >
              Pay {money(parts.partNgn)} with {gateway}
            </Button>
          </div>
          <div className="rounded-lg border border-gray-200 bg-gray-50 p-4 text-sm">
            <p className="text-base font-semibold text-gray-900">Or pay everything left: {money(instalment.balanceNgn)}</p>
            <p className="mt-1 text-gray-600">Opens every remaining day and the final assessment straight away.</p>
            <Button
              variant="secondary"
              className="mt-3 w-full"
              onClick={() => handlePay("balance")}
              isLoading={starting === "balance"}
              disabled={starting !== null}
            >
              Pay {money(instalment.balanceNgn)} with {gateway}
            </Button>
          </div>
        </div>
      ) : depositPaid && instalment ? (
        <div className="mt-4 rounded-lg border border-gray-200 bg-gray-50 p-4 text-sm">
          <p className="text-base font-semibold text-gray-900">Balance: {money(instalment.balanceNgn)}</p>
          <p className="mt-1 text-gray-600">
            {parts ? (
              <>
                Days 1&ndash;{instalment.unlockedDays} are open. This last payment opens the rest of the course and the
                final assessment, which you pass to get your certificate.
              </>
            ) : (
              <>
                Your {money(instalment.depositNgn)} deposit is paid and Days 1&ndash;{instalment.unlockedDays} are open.
                Paying the balance unlocks every remaining day, the capstone project and your certificate.
              </>
            )}
          </p>
          <Button
            className="mt-4 w-full"
            onClick={() => handlePay("balance")}
            isLoading={starting === "balance"}
            disabled={starting !== null}
          >
            Pay {money(instalment.balanceNgn)} with {gateway}
          </Button>
        </div>
      ) : (
        <div className="mt-4 space-y-3">
          {instalment && (
            <div className="rounded-lg border-2 border-blue-600 bg-white p-4 text-sm">
              <p className="text-base font-semibold text-gray-900">
                Start with {money(instalment.depositNgn)}
              </p>
              <p className="mt-1 text-gray-600">
                {parts ? (
                  <>
                    Pay {money(instalment.depositNgn)} today to unlock Days 1&ndash;{instalment.unlockedDays}. Then pay{" "}
                    {money(parts.partNgn)} at a time, whenever you&rsquo;re ready, to open the next days:{" "}
                    {parts.totalParts} more payments. Or pay the balance of {money(instalment.balanceNgn)} in one go.
                    Same total price, no extra fees.
                  </>
                ) : (
                  <>
                    Pay {money(instalment.depositNgn)} today to unlock Days 1&ndash;{instalment.unlockedDays}. Pay the
                    balance of {money(instalment.balanceNgn)} whenever you&rsquo;re ready to carry on. It unlocks the
                    rest of the course, the capstone project and your certificate. Same total price, no extra fees.
                  </>
                )}
              </p>
              <Button
                className="mt-3 w-full"
                onClick={() => handlePay("deposit")}
                isLoading={starting === "deposit"}
                disabled={starting !== null}
              >
                Pay {money(instalment.depositNgn)} deposit with {gateway}
              </Button>
            </div>
          )}
          <div
            className={`rounded-lg p-4 text-sm ${
              quote.discount ? "border-2 border-green-600 bg-white" : "border border-gray-200 bg-gray-50"
            }`}
          >
            {quote.discount ? (
              <>
                <p className="text-base font-semibold text-gray-900">
                  Pay in full: <span className="text-gray-400 line-through">{money(quote.discount.originalAmount)}</span>{" "}
                  {money(quote.discount.amount)}
                </p>
                <p className="mt-1 font-medium text-green-700">
                  Code {quote.discount.code}: {quote.discount.percentOff}% off. You save{" "}
                  {money(quote.discount.originalAmount - quote.discount.amount)}.
                </p>
              </>
            ) : (
              <p className="text-base font-semibold text-gray-900">Pay in full: {money(quote.card.amount)}</p>
            )}
            <p className="mt-1 text-gray-600">Unlocks the whole course straight away.</p>
            <Button
              variant={instalment && !quote.discount ? "secondary" : "primary"}
              className="mt-3 w-full"
              onClick={() => handlePay("full")}
              isLoading={starting === "full"}
              disabled={starting !== null}
            >
              Pay {money(quote.discount?.amount ?? quote.card.amount)} with {gateway}
            </Button>

            <form
              className="mt-4 border-t border-gray-200 pt-3"
              onSubmit={(e) => {
                e.preventDefault();
                void applyCode(codeInput);
              }}
            >
              <label htmlFor="discount-code" className="block text-sm font-medium text-gray-700">
                Have a discount code?
              </label>
              {appliedCode ? (
                <p className="mt-1 text-gray-600">
                  <span className="font-mono font-semibold text-gray-900">{appliedCode}</span> applied to the full
                  payment.{" "}
                  <button type="button" onClick={removeCode} className="text-blue-600 hover:underline">
                    Remove
                  </button>
                </p>
              ) : (
                <div className="mt-1 flex gap-2">
                  <input
                    id="discount-code"
                    value={codeInput}
                    onChange={(e) => setCodeInput(e.target.value.toUpperCase())}
                    maxLength={40}
                    autoComplete="off"
                    placeholder="Enter code"
                    className="min-w-0 flex-1 rounded-md border border-gray-300 px-3 py-2 text-sm uppercase focus:border-blue-500 focus:outline-none"
                  />
                  <Button type="submit" variant="secondary" isLoading={applying} disabled={!codeInput.trim()}>
                    Apply
                  </Button>
                </div>
              )}
              {codeError && <p className="mt-1 text-sm text-red-600">{codeError}</p>}
              <p className="mt-1 text-xs text-gray-500">Discount codes apply to paying in full only.</p>
            </form>
          </div>
        </div>
      )}

      {payingFromAbroad && (
        <div className="mt-6 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900" role="note">
          <p className="font-semibold">Paying from {countryName(user?.country)}?</p>
          <p className="mt-1">
            Prices are in Naira (&#8358;). Your bank converts the amount to your own currency at its rate when you pay
            by Visa or Mastercard, so check that your card is enabled for international online payments. Mobile money
            isn&rsquo;t available yet. If your card is declined, message us on{" "}
            <a href="https://wa.me/447508823495" className="font-medium underline" target="_blank" rel="noopener noreferrer">
              WhatsApp
            </a>{" "}
            and we&rsquo;ll help.
          </p>
        </div>
      )}

      {flutterwave ? (
        <ol className="mt-6 list-decimal space-y-2 pl-5 text-sm text-gray-700">
          <li>
            You&rsquo;ll pay on <strong>Flutterwave</strong>&rsquo;s secure page, in {quote?.checkout?.currencyName}.
            Your payment details go to Flutterwave only, never to Paleon Training.
          </li>
          <li>
            Your payment unlocks the course automatically, usually within a few minutes. Meanwhile, the
            course&rsquo;s first lesson is already open.
          </li>
        </ol>
      ) : (
      <ol className="mt-6 list-decimal space-y-2 pl-5 text-sm text-gray-700">
        <li>
          You&rsquo;ll pay on <strong>Paystack</strong>&rsquo;s secure page, in Naira. Your card details go to
          Paystack only, never to Paleon Training.
        </li>
        <li>
          Pay with the email on your Paleon account
          {user?.email ? (
            <>
              : <strong className="break-all">{user.email}</strong>
            </>
          ) : null}{" "}
          so we can match your payment to you.
        </li>
        <li>
          {instalment
            ? "Deposit and balance payments unlock automatically within a few minutes. "
            : ""}
          A full payment is confirmed {PAYMENT_CONFIRMATION_PROMISE} at the latest (Monday to Friday, Nigerian time).
          Meanwhile, the course&rsquo;s first lesson is already open.
        </li>
      </ol>
      )}

      {error && (
        <div className="mt-4">
          <Alert message={error} />
        </div>
      )}

      {quote && instalment && <SponsorShare courseId={course.id} courseTitle={course.title} />}

      <PaymentTrustStrip courseSlug={course.slug} checkout={quote?.checkout} className="mt-6" />
    </div>
  );
}

// "Ask a sponsor to pay" (2026-10-12): a link to a public page where a parent, relative or
// employer can pay by card for this student's course (see SponsorPage).
function SponsorShare({ courseId, courseTitle }: { courseId: string; courseTitle: string }) {
  const [url, setUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function getLink() {
    setLoading(true);
    setError(null);
    try {
      const result = await createSponsorLink(courseId);
      setUrl(result.url);
      track("sponsor_link_created", { course_id: courseId });
    } catch (err) {
      setError(
        (err as { response?: { data?: { error?: { message?: string } } } })?.response?.data?.error?.message ??
          "Could not create the link. Please try again.",
      );
    } finally {
      setLoading(false);
    }
  }

  async function copy() {
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  const message = url
    ? `Hello, I'd like to take the ${courseTitle} course with Paleon Training to build job-ready skills. ` +
      `Could you help me pay for it? You can pay securely by card here, and it goes straight to my account: ${url}`
    : "";

  return (
    <div className="mt-6 rounded-lg border border-gray-200 bg-gray-50 p-4 text-sm">
      <p className="text-base font-semibold text-gray-900">Is someone else paying?</p>
      <p className="mt-1 text-gray-600">
        Send a parent, relative or sponsor a secure link. They can pay the deposit or the full fee by card, and the
        course unlocks on your account.
      </p>
      {!url ? (
        <Button variant="secondary" className="mt-3 w-full" onClick={getLink} isLoading={loading}>
          Get a payment link for my sponsor
        </Button>
      ) : (
        <div className="mt-3 space-y-2">
          <p className="break-all rounded border border-gray-200 bg-white px-3 py-2 text-xs text-gray-800">{url}</p>
          <div className="flex flex-wrap gap-2">
            <a
              href={`https://wa.me/?text=${encodeURIComponent(message)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="rounded-md bg-green-600 px-4 py-2 text-sm font-medium text-white hover:bg-green-700"
            >
              Send on WhatsApp
            </a>
            <Button variant="secondary" onClick={copy}>
              {copied ? "Copied" : "Copy link"}
            </Button>
          </div>
        </div>
      )}
      {error && (
        <div className="mt-2">
          <Alert message={error} />
        </div>
      )}
    </div>
  );
}
