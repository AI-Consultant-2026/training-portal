// The single source of truth for course prices (in Naira, Paleon Training's home
// currency) -- the /api/payments/quote endpoint is the only thing that should read this;
// everything else (both payment pages, the course detail page's "Pay for course" button)
// gets its price from that endpoint so there's nowhere else for pricing to drift.
// Keep in sync with course records/slugs in the database.
export const COURSE_PRICES_NGN: Record<string, number> = {
  "cyber-security-fundamentals": 200_000,
  "digital-marketing": 150_000,
  "gis-and-drone-mapping": 200_000,
  "hse-fundamentals": 100_000,
  "ai-machine-learning-fundamentals": 240_000,
  "data-analytics-business-intelligence": 250_000,
  "renewable-energy-digital-systems": 250_000,
  "social-media-management-content": 150_000,
};

// Instalment option (2026-10-11): a student can start with a small deposit instead of the
// full price. The deposit unlocks the first DEPOSIT_UNLOCKED_DAYS days (modules, in course
// order); paying the balance (price minus deposit) unlocks every other day, the capstone,
// the certificate and the attendance record, and is what qualifies a referral -- exactly
// like a full payment. One flat deposit for every course keeps the offer easy to say.
export const INSTALMENT_DEPOSIT_NGN = 20_000;
export const DEPOSIT_UNLOCKED_DAYS = 2;

export function getBalanceNgn(courseSlug: string): number | null {
  const price = COURSE_PRICES_NGN[courseSlug];
  if (price === undefined || price <= INSTALMENT_DEPOSIT_NGN) return null;
  return price - INSTALMENT_DEPOSIT_NGN;
}

// Balance in parts (2026-12-27): on these courses a Nigerian student who has paid the
// deposit can pay the balance ₦20,000 at a time instead of all at once. Each part opens
// more days; the last part completes the price, exactly like paying the whole balance.
// `unlockedDays[n]` is how many days are open after n + 1 parts, for every part but the last.
// HSE: deposit = Days 1-2, then Days 3-4, Days 5-6, Day 7, and Day 8 with the final assessment.
export interface PartPlan {
  partNgn: number;
  totalParts: number;
  unlockedDays: number[];
}

export const PART_PLANS: Record<string, PartPlan> = {
  "hse-fundamentals": { partNgn: 20_000, totalParts: 4, unlockedDays: [4, 6, 7] },
};

/** How many days a deposit plus `partsPaid` parts opens (every day is open once paid in full). */
export function unlockedDaysAfter(courseSlug: string | undefined, partsPaid: number): number {
  const plan = courseSlug ? PART_PLANS[courseSlug] : undefined;
  if (!plan || partsPaid <= 0) return DEPOSIT_UNLOCKED_DAYS;
  return plan.unlockedDays[Math.min(partsPaid, plan.unlockedDays.length) - 1];
}
