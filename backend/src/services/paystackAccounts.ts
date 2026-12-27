import { config } from "../config";
import {
  COUNTRIES,
  COUNTRY_CODES,
  CountryCode,
  HOMEPAGE_COURSES,
  HomepageCourse,
  formatMoney,
  isCountryCode,
  isLive,
} from "../constants/countries";
import { COURSE_PRICES_NGN, INSTALMENT_DEPOSIT_NGN, PART_PLANS, PartPlan, getBalanceNgn } from "../constants/coursePricing";
import { INTL_COURSE_PRICES_USD, INTL_DEPOSIT_USD, worldCountry } from "../constants/worldCountries";

// Students worldwide (2026-12-15): a student from one of the register-only countries in
// worldCountries.ts checks out through "INTL" -- US dollars, card, through Flutterwave.
// INTL is a checkout account, not a market: it has no homepage and isn't in COUNTRY_CODES.
export const INTL = "INTL" as const;
export type CheckoutCountry = CountryCode | typeof INTL;

const INTL_CURRENCY = { code: "USD", symbol: "$", spaced: false };
// Payment questions from abroad go to the UK WhatsApp line.
const INTL_WHATSAPP_LINK = "https://wa.me/447508823495";

export function isCheckoutCountry(value: unknown): value is CheckoutCountry {
  return value === INTL || isCountryCode(value);
}

// Paystack per country (2026-10-30). Each country is its own Paystack account with its own
// secret key and currency (constants/countries.ts: site.currency, site.paystackSecretKeyEnv).
// A student checks out through their own country's account once that country is live.
// Students from a country that isn't live yet keep paying in Naira through Nigeria's
// account, as they could before the country homepages existed.

export function paystackSecretKey(country: CheckoutCountry): string {
  if (country === INTL) return ""; // US dollars go through Flutterwave only.
  // Nigeria reads config.paystackSecretKey so the existing tests (and Render's existing
  // PAYSTACK_SECRET_KEY) keep working.
  return country === "NG" ? config.paystackSecretKey : (config.paystackSecretKeys[country] ?? "");
}

export function paystackCurrency(country: CheckoutCountry): string {
  return country === INTL ? INTL_CURRENCY.code : COUNTRIES[country].site.currency.code;
}

/** The account a student from `studentCountry` pays through. */
export function checkoutCountryFor(studentCountry: string | null | undefined): CheckoutCountry {
  if (worldCountry(studentCountry)) return INTL;
  return isCountryCode(studentCountry) && isLive(studentCountry) ? studentCountry : "NG";
}

/** Countries whose Paystack key is set (the webhook accepts a signature from any of them). */
export function configuredPaystackCountries(): CountryCode[] {
  return COUNTRY_CODES.filter((code) => paystackSecretKey(code) !== "");
}

function isHomepageCourse(slug: string): slug is HomepageCourse {
  return (HOMEPAGE_COURSES as readonly string[]).includes(slug);
}

/** Full course price in the account's currency, or undefined if not set. */
export function coursePriceIn(country: CheckoutCountry, courseSlug: string): number | undefined {
  if (country === "NG") return COURSE_PRICES_NGN[courseSlug];
  if (country === INTL) return INTL_COURSE_PRICES_USD[courseSlug];
  const prices = COUNTRIES[country].site.coursePrices;
  return prices && isHomepageCourse(courseSlug) ? prices[courseSlug] : undefined;
}

export function depositIn(country: CheckoutCountry): number | null {
  if (country === INTL) return INTL_DEPOSIT_USD;
  return country === "NG" ? INSTALMENT_DEPOSIT_NGN : COUNTRIES[country].site.deposit;
}

/** Price minus deposit, or null when the course can't be paid in instalments there. */
export function balanceIn(country: CheckoutCountry, courseSlug: string): number | null {
  if (country === "NG") return getBalanceNgn(courseSlug);
  const price = coursePriceIn(country, courseSlug);
  const deposit = depositIn(country);
  if (price === undefined || deposit === null || price <= deposit) return null;
  return price - deposit;
}

/** The course's plan for paying the balance in parts; Nigeria only. */
export function partPlanIn(country: CheckoutCountry, courseSlug: string): PartPlan | null {
  return country === "NG" ? (PART_PLANS[courseSlug] ?? null) : null;
}

/** What's still owed after the deposit and `partsPaid` parts of the balance. */
export function remainingBalanceIn(country: CheckoutCountry, courseSlug: string, partsPaid: number): number | null {
  const balance = balanceIn(country, courseSlug);
  const plan = partPlanIn(country, courseSlug);
  if (balance === null || !plan) return balance;
  return Math.max(balance - partsPaid * plan.partNgn, 0);
}

export function moneyIn(country: CheckoutCountry, amount: number): string {
  if (country === INTL) return `$${amount.toLocaleString("en-GB")}`;
  return formatMoney(country, amount);
}

// --- Which gateway (2026-10-30) ---------------------------------------------------------
// Nigeria pays through Paystack; Ghana, Kenya and South Africa pay through one Flutterwave
// account, in their own currency (constants/countries.ts: site.gateway).

export type CheckoutGateway = "paystack" | "flutterwave";

export function checkoutGateway(country: CheckoutCountry): CheckoutGateway {
  return country === INTL ? "flutterwave" : COUNTRIES[country].site.gateway;
}

/** True when the gateway that `country` pays through has its key set. */
export function paymentsEnabledIn(country: CheckoutCountry): boolean {
  return checkoutGateway(country) === "flutterwave"
    ? config.flutterwave.secretKey !== ""
    : paystackSecretKey(country) !== "";
}

/** What the payment pages need to show prices in the checkout's own currency. */
export interface CheckoutInfo {
  country: CheckoutCountry;
  gateway: CheckoutGateway;
  currency: { code: string; symbol: string; spaced: boolean };
  /** "Naira", "cedis", "shillings", "rand". */
  currencyName: string;
  /** The country's WhatsApp line for payment questions. */
  whatsappLink: string;
}

export function checkoutInfo(country: CheckoutCountry): CheckoutInfo {
  if (country === INTL) {
    return { country, gateway: "flutterwave", currency: INTL_CURRENCY, currencyName: "US dollars", whatsappLink: INTL_WHATSAPP_LINK };
  }
  const { site, currencyName } = COUNTRIES[country];
  return {
    country,
    gateway: checkoutGateway(country),
    currency: site.currency,
    currencyName,
    whatsappLink: site.whatsapp.link,
  };
}

/** Flutterwave's payment_options for the checkout: card only for US dollars. */
export function flutterwavePaymentOptions(country: CheckoutCountry): string {
  return country === INTL ? "card" : (COUNTRIES[country].site.flutterwavePaymentOptions ?? "card");
}
