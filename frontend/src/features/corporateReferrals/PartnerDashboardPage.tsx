import { FormEvent, ReactNode, useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  IntroductionInput,
  PAYOUT_CURRENCIES,
  PartnerDashboard,
  TRAINING_INTERESTS,
  apiErrorMessage,
  fetchPartnerDashboard,
  formatDate,
  formatMoney,
  formatMoneyMap,
  introduceCompany,
  savePayoutDetails,
  downloadCompanySheet,
} from "../../api/corporateReferrals.api";
import { Alert } from "../../components/ui/Alert";
import { Button } from "../../components/ui/Button";
import { Input } from "../../components/ui/Input";
import { Spinner } from "../../components/ui/Spinner";

// Corporate referral partner dashboard (2026-12-06): /partner. Everything here comes from
// GET /api/corporate-referrals/me; no figure is hard-coded.

const STATUS_STYLE: Record<string, string> = {
  new: "bg-blue-50 text-blue-800",
  under_review: "bg-amber-50 text-amber-800",
  contacted: "bg-sky-50 text-sky-800",
  needs_assessment: "bg-sky-50 text-sky-800",
  quotation_sent: "bg-indigo-50 text-indigo-800",
  negotiation: "bg-indigo-50 text-indigo-800",
  won: "bg-green-50 text-green-800",
  lost: "bg-gray-100 text-gray-700",
  rejected: "bg-gray-100 text-gray-700",
  commission_pending: "bg-amber-50 text-amber-800",
  commission_approved: "bg-emerald-50 text-emerald-800",
  commission_paid: "bg-green-100 text-green-900",
  pending: "bg-amber-50 text-amber-800",
  approved: "bg-emerald-50 text-emerald-800",
  paid: "bg-green-100 text-green-900",
  void: "bg-gray-100 text-gray-600",
};

const COMMISSION_LABEL: Record<string, string> = { pending: "Pending", approved: "Approved", paid: "Paid", void: "Cancelled" };
const textareaClass =
  "mt-1 w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500";

function Badge({ status, children }: { status: string; children: ReactNode }) {
  return <span className={`inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_STYLE[status] ?? "bg-gray-100 text-gray-700"}`}>{children}</span>;
}

// Small outline icon before each section title (2026-12-07), keyed by section id.
const SECTION_ICONS: Record<string, string> = {
  overview: "M3 21h18M6 17v-6M12 17V5M18 17v-9",
  referrals: "M4 21V5a1 1 0 0 1 1-1h9a1 1 0 0 1 1 1v16M15 9h4a1 1 0 0 1 1 1v11M3 21h18M8 8h3M8 12h3M8 16h3",
  commissions: "M3 12a9 9 0 1 0 2.6-6.4L3 8M3 3v5h5M12 7v5l3 3",
  introduce: "M15 19c0-3-2.7-5-6-5s-6 2-6 5M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6M19 8v6M16 11h6",
  payout: "M3 6h18v13H3zM3 10h18M7 15h4",
  resources: "M3 10v4h4l7 4V6l-7 4H3zM18 9a4 4 0 0 1 0 6",
  rules: "M9 3h6v3H9zM7 4.5H5V21h14V4.5h-2M8 11h8M8 15h8M8 19h5",
  pack: "M14 3H6v18h12V7zM14 3v4h4M12 10v7M9 14l3 3 3-3",
};

function SectionIcon({ id, small = false }: { id: string; small?: boolean }) {
  const d = SECTION_ICONS[id];
  if (!d) return null;
  return (
    <span className={`inline-flex shrink-0 items-center justify-center rounded-md bg-orange-50 text-orange-600 ${small ? "h-6 w-6" : "h-8 w-8"}`} aria-hidden="true">
      <svg viewBox="0 0 24 24" className={small ? "h-4 w-4" : "h-5 w-5"} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <path d={d} />
      </svg>
    </span>
  );
}

function Section({ id, title, children, intro }: { id: string; title: string; intro?: ReactNode; children: ReactNode }) {
  return (
    <section id={id} className="mt-10" aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`} className="flex items-center gap-2 text-lg font-semibold text-gray-900">
        <SectionIcon id={id} />
        {title}
      </h2>
      {intro && <div className="mt-1 text-sm text-gray-600">{intro}</div>}
      <div className="mt-4">{children}</div>
    </section>
  );
}

const EMPTY_INTRO = {
  companyName: "",
  website: "",
  country: "",
  industry: "",
  contactName: "",
  contactTitle: "",
  contactEmail: "",
  contactPhone: "",
  estimatedEmployees: "",
  notes: "",
};

export function PartnerDashboardPage() {
  const [params] = useSearchParams();
  const [data, setData] = useState<PartnerDashboard | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);

  useEffect(() => {
    fetchPartnerDashboard()
      .then(setData)
      .catch((err) => setError(apiErrorMessage(err, "Couldn't load your partner dashboard.")));
  }, []);

  function copy(text: string, what: string) {
    void navigator.clipboard?.writeText(text).then(() => {
      setCopied(what);
      window.setTimeout(() => setCopied(null), 2000);
    });
  }

  if (error) return <div className="mx-auto max-w-5xl px-4 py-10"><Alert message={error} /></div>;
  if (!data) return <div className="flex justify-center py-16"><Spinner /></div>;

  const { partner, settings } = data;
  const ratePct = Math.round(settings.commissionRate * 1000) / 10;

  if (!partner) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-10">
        <h1 className="text-2xl font-bold text-gray-900">Corporate referral partner dashboard</h1>
        <p className="mt-3 text-gray-700">You're not registered as a referral partner yet. Partners earn {ratePct}% commission on the eligible training fees Paleon receives from companies they introduce.</p>
        <div className="mt-6 flex flex-wrap gap-3">
          <Link to="/partners/register" className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700">Become a referral partner</Link>
          <a href="/corporate-referral-programme" className="rounded-md bg-gray-200 px-4 py-2 text-sm font-medium text-gray-900 hover:bg-gray-300">How it works</a>
        </div>
      </div>
    );
  }

  const o = data.overview!;
  const referrals = data.referrals ?? [];
  const commissions = data.commissions ?? [];
  const active = partner.status === "active";
  const shareText = `If your organisation is planning staff training in cybersecurity or AI, Paleon Training runs practical online programmes for teams (5% off for more than 20 employees): ${partner.link}`;

  return (
    <div className="mx-auto max-w-6xl px-4 py-8">
      <p className="text-xs font-semibold uppercase tracking-wider text-orange-700">Corporate Training Referral Programme</p>
      <div className="mt-1 flex flex-wrap items-baseline justify-between gap-3">
        <h1 className="text-2xl font-bold text-gray-900">Partner dashboard</h1>
        <p className="text-sm text-gray-600">
          {partner.name} · Referral ID <span className="font-mono font-semibold text-gray-900">{partner.code}</span>
        </p>
      </div>

      <div className="mt-4 flex flex-col gap-3">
        {params.get("welcome") && <Alert variant="success" message="Thank you for registering. We'll email you when your account is approved." />}
        {!partner.emailVerified && <Alert variant="info" message="Please confirm your email address using the link we sent you. We can approve your account once it's confirmed." />}
        {partner.status === "pending" && <Alert variant="info" message="Your partner account is waiting for approval by our team. Your referral link starts working once it's approved." />}
        {(partner.status === "suspended" || partner.status === "deactivated") && (
          <Alert message={`Your partner account is ${partner.status}. New introductions can't be credited to it.${partner.statusNote ? ` Note: ${partner.statusNote}` : ""}`} />
        )}
      </div>

      <PartnerPack />

      {active && (
        <div className="mt-6 rounded-lg border border-orange-200 bg-orange-50 p-4">
          <p className="text-sm font-medium text-gray-900">Your referral link</p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <code className="break-all rounded bg-white px-2 py-1 text-sm text-gray-900">{partner.link}</code>
            <Button type="button" variant="secondary" onClick={() => copy(partner.link, "link")}>{copied === "link" ? "Copied" : "Copy link"}</Button>
            <a className="rounded-md bg-green-600 px-3 py-2 text-sm font-medium text-white hover:bg-green-700" href={`https://wa.me/?text=${encodeURIComponent(shareText)}`} target="_blank" rel="noopener">WhatsApp</a>
            <a className="rounded-md bg-sky-700 px-3 py-2 text-sm font-medium text-white hover:bg-sky-800" href={`https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(partner.link)}`} target="_blank" rel="noopener">LinkedIn</a>
            <a className="rounded-md bg-gray-700 px-3 py-2 text-sm font-medium text-white hover:bg-gray-800" href={`mailto:?subject=${encodeURIComponent("Staff training in cybersecurity and AI")}&body=${encodeURIComponent(shareText)}`}>Email</a>
          </div>
          <p className="mt-2 text-xs text-gray-600">Companies that enquire or buy through this link within {settings.attributionDays} days are credited to you. You can also introduce a company directly below.</p>
        </div>
      )}

      {/* Simplified 2026-12-07: what partners care about, in plain words. The sales
          pipeline detail stays in the companies table below. */}
      <Section id="overview" title="Overview">
        <div className="overflow-x-auto rounded-lg border border-gray-200 bg-white">
          <table className="min-w-full divide-y divide-gray-200 text-sm">
            <thead className="bg-gray-50 text-left text-xs font-medium uppercase tracking-wide text-gray-500">
              <tr>
                <th scope="col" className="px-3 py-2">Item</th>
                <th scope="col" className="px-3 py-2 text-right">Amount</th>
                <th scope="col" className="px-3 py-2">What it means</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {[
                ["Companies introduced", o.companiesIntroduced, "Companies linked to your referral ID"],
                ["Companies that paid", o.salesCompleted, "Companies that have bought training"],
                ["Commission on hold", formatMoneyMap(o.pending), `Held for ${settings.clearanceDays} days after the company pays`],
                ["Commission due to you", formatMoneyMap(o.approved), "We'll pay this to you soon"],
                ["Commission paid to you", formatMoneyMap(o.paid), "Already sent to you"],
              ].map(([label, value, meaning]) => (
                <tr key={String(label)}>
                  <th scope="row" className="px-3 py-2 text-left font-medium text-gray-900">{label}</th>
                  <td className="px-3 py-2 text-right font-semibold tabular-nums text-gray-900">{value}</td>
                  <td className="px-3 py-2 text-gray-600">{meaning}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>

      <Section id="referrals" title="Your referred companies" intro="Every company linked to your referral ID, when it was introduced, where it is in our sales process, and the commission it has earned you.">
        {referrals.length === 0 ? (
          <p className="text-sm text-gray-600">No companies yet. Share your link or introduce a company below.</p>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-gray-200 bg-white">
            <table className="min-w-full divide-y divide-gray-200 text-sm">
              <thead className="bg-gray-50 text-left text-xs font-medium uppercase tracking-wide text-gray-500">
                <tr>
                  <th className="px-3 py-2">Company</th>
                  <th className="px-3 py-2">Introduced</th>
                  <th className="px-3 py-2">Status</th>
                  <th className="px-3 py-2">First paid</th>
                  <th className="px-3 py-2">Last payment</th>
                  <th className="px-3 py-2 text-right">Revenue received</th>
                  <th className="px-3 py-2 text-right">Your commission</th>
                  <th className="px-3 py-2">Credited until</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {referrals.map((r) => (
                  <tr key={r.id} className="align-top">
                    <td className="px-3 py-2">
                      <p className="font-medium text-gray-900">{r.companyName}</p>
                      <p className="text-xs text-gray-500">
                        {r.source === "link" ? "Via your link" : r.source === "admin" ? "Recorded by Paleon" : "Your introduction"}
                        {r.estimatedEmployees ? ` · ${r.estimatedEmployees} employees` : ""}
                      </p>
                      {r.flagLabel && <p className="mt-1 text-xs text-amber-700">{r.flagLabel}</p>}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2">{formatDate(r.introducedAt)}</td>
                    <td className="px-3 py-2"><Badge status={r.status}>{r.statusLabel}</Badge></td>
                    <td className="whitespace-nowrap px-3 py-2">{formatDate(r.firstPaidAt)}</td>
                    <td className="whitespace-nowrap px-3 py-2">{formatDate(r.lastPaymentAt)}</td>
                    <td className="whitespace-nowrap px-3 py-2 text-right">{formatMoneyMap(r.revenueReceived)}</td>
                    <td className="whitespace-nowrap px-3 py-2 text-right">
                      <span className="font-medium text-gray-900">{formatMoneyMap(r.actualCommission)}</span>
                      {r.potentialCommission && Object.keys(r.actualCommission).length === 0 && (
                        <p className="text-xs text-gray-500">Potential: {formatMoney(r.potentialCommission.currency, r.potentialCommission.amount)}</p>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2 text-xs text-gray-600">{formatDate(r.commissionWindowEndsAt ?? r.attributionExpiresAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="mt-2 text-xs text-gray-500">"Potential" is {ratePct}% of a quotation and is not earned until the company pays. "Credited until" is the end of the {settings.attributionDays}-day introduction period, or of the {settings.repeatOrderMonths}-month repeat-order period once the company has paid.</p>
      </Section>

      <Section id="commissions" title="Commission history" intro="One line for each payment Paleon received from your companies.">
        {commissions.length === 0 ? (
          <p className="text-sm text-gray-600">No commission yet. Commission appears here when a company you introduced pays.</p>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-gray-200 bg-white">
            <table className="min-w-full divide-y divide-gray-200 text-sm">
              <thead className="bg-gray-50 text-left text-xs font-medium uppercase tracking-wide text-gray-500">
                <tr>
                  <th className="px-3 py-2">Payment received</th>
                  <th className="px-3 py-2">Company</th>
                  <th className="px-3 py-2">Invoice / order</th>
                  <th className="px-3 py-2 text-right">Training value</th>
                  <th className="px-3 py-2 text-right">Discount</th>
                  <th className="px-3 py-2 text-right">Eligible revenue</th>
                  <th className="px-3 py-2 text-right">Rate</th>
                  <th className="px-3 py-2 text-right">Commission</th>
                  <th className="px-3 py-2">Status</th>
                  <th className="px-3 py-2">Paid</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {commissions.map((c) => (
                  <tr key={c.id}>
                    <td className="whitespace-nowrap px-3 py-2">{formatDate(c.paymentReceivedAt ?? c.createdAt)}</td>
                    <td className="px-3 py-2">
                      {c.companyName}
                      {c.kind === "refund_adjustment" && <p className="text-xs text-amber-700">Refund adjustment</p>}
                    </td>
                    <td className="px-3 py-2 font-mono text-xs">{c.invoiceRef ?? "–"}</td>
                    <td className="whitespace-nowrap px-3 py-2 text-right">{c.grossRevenue !== null ? formatMoney(c.currency, c.grossRevenue) : "–"}</td>
                    <td className="whitespace-nowrap px-3 py-2 text-right">{c.discount ? formatMoney(c.currency, -c.discount) : "–"}</td>
                    <td className="whitespace-nowrap px-3 py-2 text-right">{formatMoney(c.currency, c.eligibleRevenue)}</td>
                    <td className="px-3 py-2 text-right">{c.ratePercent}%</td>
                    <td className="whitespace-nowrap px-3 py-2 text-right font-medium">{formatMoney(c.currency, c.amount)}</td>
                    <td className="px-3 py-2">
                      <Badge status={c.status}>{COMMISSION_LABEL[c.status]}</Badge>
                      {c.status === "pending" && c.clearsAt && <p className="mt-1 text-xs text-gray-500">Clears {formatDate(c.clearsAt)}</p>}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2 text-xs">
                      {c.paidAt ? (
                        <>
                          {formatDate(c.paidAt)}
                          {c.payoutReference && <span className="block font-mono text-gray-500">{c.payoutReference}</span>}
                        </>
                      ) : (
                        "–"
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="mt-2 text-xs text-gray-500">{settings.payoutSchedule}</p>
      </Section>

      {active && <IntroduceForm onDone={setData} />}
      <PayoutDetailsForm data={data} onSaved={setData} />
      <Resources link={partner.link} code={partner.code} name={partner.name} active={active} copy={copy} copied={copied} />

      <Section id="rules" title="Programme rules in brief">
        <ul className="list-disc space-y-1 pl-5 text-sm text-gray-700">
          <li>{ratePct}% commission on eligible net training revenue Paleon receives (after discounts; excluding VAT, refunds and chargebacks). Quotations never earn commission.</li>
          <li>An introduction is credited for {settings.attributionDays} days for the first paid order; further orders within {settings.repeatOrderMonths} months of the first payment also count.</li>
          <li>The first valid introduction of a company is credited. Existing Paleon customers and self-referrals don't qualify.</li>
          <li>Commission is approved {settings.clearanceDays} days after the payment is received, then paid by {settings.payoutMethods.join(" or ").toLowerCase()}.</li>
          <li>You introduce; Paleon sells. Don't make promises or act as Paleon's agent.</li>
        </ul>
        <p className="mt-2 text-sm"><a className="text-blue-700 underline" href="/corporate-referral-programme/terms">Full programme terms</a></p>
      </Section>
    </div>
  );
}

function IntroduceForm({ onDone }: { onDone: (d: PartnerDashboard) => void }) {
  const [f, setF] = useState(EMPTY_INTRO);
  const [interests, setInterests] = useState<string[]>([]);
  const [consent, setConsent] = useState<"yes" | "no" | "">("");
  const [lawful, setLawful] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const set = (k: keyof typeof EMPTY_INTRO) => (e: { target: { value: string } }) => setF((s) => ({ ...s, [k]: e.target.value }));

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setDone(null);
    if (!interests.length) return setError("Choose at least one programme the company is interested in.");
    if (!consent) return setError("Tell us whether the company has agreed to be contacted by Paleon.");
    if (!lawful) return setError("Please confirm you're allowed to share these contact details with Paleon.");
    setSaving(true);
    try {
      const body: IntroductionInput = {
        ...f,
        website: f.website || undefined,
        notes: f.notes || undefined,
        estimatedEmployees: Number(f.estimatedEmployees),
        trainingInterests: interests,
        contactConsent: consent === "yes",
        lawfulBasisConfirmed: true,
      };
      const res = await introduceCompany(body);
      onDone(res.dashboard);
      setDone(
        res.status === "rejected"
          ? `${f.companyName} can't earn commission (see the table above). We've emailed you the reason.`
          : res.flag
            ? `Thank you. ${f.companyName} needs a quick check by our team before it's accepted; we'll email you.`
            : `Thank you. ${f.companyName} is now credited to you and our team has been notified.`,
      );
      setF(EMPTY_INTRO);
      setInterests([]);
      setConsent("");
      setLawful(false);
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Section id="introduce" title="Introduce a company" intro="Tell us about an organisation that needs staff training. Our corporate team contacts them; you don't need to sell.">
      <form onSubmit={submit} className="grid gap-4 rounded-lg border border-gray-200 bg-white p-5 md:grid-cols-2" noValidate>
        <Input id="in-company" label="Company name" value={f.companyName} onChange={set("companyName")} required />
        <Input id="in-website" label="Company website (optional)" value={f.website} onChange={set("website")} placeholder="www.example.com" />
        <Input id="in-country" label="Country" value={f.country} onChange={set("country")} required />
        <Input id="in-industry" label="Industry" value={f.industry} onChange={set("industry")} required />
        <Input id="in-contact" label="Contact person" value={f.contactName} onChange={set("contactName")} required />
        <Input id="in-title" label="Their job title" value={f.contactTitle} onChange={set("contactTitle")} required />
        <Input id="in-email" type="email" label="Business email" value={f.contactEmail} onChange={set("contactEmail")} required />
        <Input id="in-phone" type="tel" label="Business phone" value={f.contactPhone} onChange={set("contactPhone")} required />
        <Input id="in-employees" type="number" min={1} label="Estimated employees to train" value={f.estimatedEmployees} onChange={set("estimatedEmployees")} required />
        <fieldset className="md:col-span-2">
          <legend className="text-sm font-medium text-gray-700">Training they're interested in</legend>
          <div className="mt-2 flex flex-wrap gap-4">
            {TRAINING_INTERESTS.map((t) => (
              <label key={t} className="flex items-center gap-2 text-sm text-gray-700">
                <input type="checkbox" checked={interests.includes(t)} onChange={(e) => setInterests((s) => (e.target.checked ? [...s, t] : s.filter((x) => x !== t)))} />
                {t}
              </label>
            ))}
          </div>
        </fieldset>
        <div className="md:col-span-2">
          <label htmlFor="in-notes" className="text-sm font-medium text-gray-700">Notes for our team (optional)</label>
          <textarea id="in-notes" rows={3} className={textareaClass} value={f.notes} onChange={set("notes")} maxLength={3000} placeholder="What they need, timing, who else is involved…" />
        </div>
        <fieldset className="md:col-span-2">
          <legend className="text-sm font-medium text-gray-700">Has the contact agreed that Paleon may get in touch with them directly?</legend>
          <div className="mt-2 flex gap-6 text-sm">
            <label className="flex items-center gap-2"><input type="radio" name="consent" checked={consent === "yes"} onChange={() => setConsent("yes")} /> Yes, they're expecting to hear from Paleon</label>
            <label className="flex items-center gap-2"><input type="radio" name="consent" checked={consent === "no"} onChange={() => setConsent("no")} /> Not yet</label>
          </div>
        </fieldset>
        <label className="flex items-start gap-3 text-sm text-gray-700 md:col-span-2">
          <input type="checkbox" className="mt-1" checked={lawful} onChange={(e) => setLawful(e.target.checked)} />
          <span>I confirm I'm allowed to share this person's business contact details with Paleon for this introduction.</span>
        </label>
        <p className="text-xs text-gray-500 md:col-span-2">
          Privacy notice: Paleon Training uses these details to respond to your introduction and discuss training with the company, as described in our <a className="underline" href="/privacy" target="_blank" rel="noopener">Privacy Policy</a>. We email the company directly only if you tell us they agreed, and they can opt out at any time. Your referral ID is attached automatically.
        </p>
        {error && <div className="md:col-span-2"><Alert message={error} /></div>}
        {done && <div className="md:col-span-2"><Alert variant="success" message={done} /></div>}
        <div className="md:col-span-2">
          <Button type="submit" isLoading={saving}>Submit introduction</Button>
        </div>
      </form>
    </Section>
  );
}

function PayoutDetailsForm({ data, onSaved }: { data: PartnerDashboard; onSaved: (d: PartnerDashboard) => void }) {
  const p = data.partner!;
  const d = p.payoutDetails ?? {};
  const [currency, setCurrency] = useState(p.payoutCurrency ?? "");
  const [accountName, setAccountName] = useState(d.accountName ?? "");
  const [bankName, setBankName] = useState(d.bankName ?? "");
  const [accountNumber, setAccountNumber] = useState(d.accountNumber ?? "");
  const [branch, setBranch] = useState(d.branchOrSortCode ?? "");
  const [notes, setNotes] = useState(d.notes ?? "");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [saving, setSaving] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setMsg(null);
    try {
      onSaved(await savePayoutDetails({ payoutCurrency: currency, details: { accountName, bankName, accountNumber, branchOrSortCode: branch, notes } }));
      setMsg({ ok: true, text: "Payout details saved." });
    } catch (err) {
      setMsg({ ok: false, text: apiErrorMessage(err) });
    } finally {
      setSaving(false);
    }
  }

  return (
    <Section id="payout" title="Payout details" intro="Where we pay your approved commission. Only you and Paleon's finance team can see these.">
      <form onSubmit={submit} className="grid gap-4 rounded-lg border border-gray-200 bg-white p-5 md:grid-cols-2">
        <div className="flex flex-col gap-1">
          <label htmlFor="po-currency" className="text-sm font-medium text-gray-700">Payout currency</label>
          <select id="po-currency" className="rounded-md border border-gray-300 px-3 py-2 text-sm" value={currency} onChange={(e) => setCurrency(e.target.value)} required>
            <option value="">Choose</option>
            {PAYOUT_CURRENCIES.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </div>
        <Input id="po-name" label="Account holder name" value={accountName} onChange={(e) => setAccountName(e.target.value)} required />
        <Input id="po-bank" label="Bank name" value={bankName} onChange={(e) => setBankName(e.target.value)} required />
        <Input id="po-number" label="Account number" value={accountNumber} onChange={(e) => setAccountNumber(e.target.value)} required inputMode="numeric" />
        <Input id="po-branch" label="Branch / sort code (if needed)" value={branch} onChange={(e) => setBranch(e.target.value)} />
        <Input id="po-notes" label="Notes (optional)" value={notes} onChange={(e) => setNotes(e.target.value)} />
        {msg && <div className="md:col-span-2"><Alert variant={msg.ok ? "success" : "error"} message={msg.text} /></div>}
        <div className="md:col-span-2"><Button type="submit" isLoading={saving}>Save payout details</Button></div>
      </form>
    </Section>
  );
}

// The partner pack (2026-12-07): the same three files new partners are emailed when they
// register, served by the backend at /partner-pack/<file>.
const PARTNER_PACK = [
  { file: "paleon-referral-partner-pack.pdf", title: "Partner pack", kind: "PDF", text: "How the programme works, prices, commission examples and getting paid." },
  { file: "paleon-corporate-training-company-sheet.pdf", title: "Company overview", kind: "PDF", text: "A one-page sheet with your name and referral ID on it, to forward to the organisations you introduce." },
  { file: "paleon-partner-introduction-templates.docx", title: "Introduction templates", kind: "Word", text: "Ready-to-use email, WhatsApp and LinkedIn messages." },
];

function PartnerPack() {
  return (
    <section aria-labelledby="partner-pack-title" className="mt-6 rounded-lg border border-gray-200 bg-white p-4">
      <h2 id="partner-pack-title" className="flex items-center gap-2 text-sm font-semibold text-gray-900"><SectionIcon id="pack" small />Your partner pack</h2>
      <ul className="mt-3 grid gap-3 md:grid-cols-3">
        {PARTNER_PACK.map((p) => (
          <li key={p.file}>
            {p.file === "paleon-corporate-training-company-sheet.pdf" ? (
              // Personalised with the partner's name and referral ID, so it needs their login.
              <button type="button" className="block h-full w-full rounded-md border border-gray-200 p-3 text-left hover:border-blue-400 hover:bg-blue-50" onClick={() => void downloadCompanySheet().catch(() => window.location.assign(`/partner-pack/${p.file}`))}>
                <span className="text-sm font-medium text-blue-700 underline">{p.title}</span>
                <span className="ml-1 text-xs text-gray-500">({p.kind})</span>
                <span className="mt-1 block text-xs text-gray-600">{p.text}</span>
              </button>
            ) : (
              <a className="block h-full rounded-md border border-gray-200 p-3 hover:border-blue-400 hover:bg-blue-50" href={`/partner-pack/${p.file}`} download>
                <span className="text-sm font-medium text-blue-700 underline">{p.title}</span>
                <span className="ml-1 text-xs text-gray-500">({p.kind})</span>
                <span className="mt-1 block text-xs text-gray-600">{p.text}</span>
              </a>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

function Resources({ link, code, name, active, copy, copied }: { link: string; code: string; name: string; active: boolean; copy: (t: string, w: string) => void; copied: string | null }) {
  const yourLink = active ? link : "[your referral link]";
  // Who the message is for (2026-12-07): typed once, filled into every template.
  const [recipient, setRecipient] = useState("");
  const them = recipient.trim() || "[Name]";
  const templates = [
    {
      id: "intro-email",
      title: "Email introduction",
      text: `Hello ${them},\n\nI'd like to introduce you to Paleon Training. They run practical online training for staff in cybersecurity awareness and safe, productive use of AI, and organisations training more than 20 employees get 5% off.\n\nYou can see the programmes here: ${yourLink}\n\nIf you contact them, please mention my referral ID ${code}.\n\nIf it's useful, I can ask their corporate team to contact you directly.\n\nBest regards,\n${name}`,
    },
    {
      id: "whatsapp",
      title: "WhatsApp message",
      text: `Hi ${them}, your team might find this useful: Paleon Training's online staff training in cybersecurity and AI, with 5% off for more than 20 employees. ${yourLink} (my referral ID: ${code})`,
    },
    {
      id: "linkedin",
      title: "LinkedIn post",
      text: `Phishing and careless use of AI tools are two of the biggest risks organisations face from their own staff. Paleon Training runs practical online programmes that fix both. If your organisation is planning staff training, have a look: ${yourLink}`,
    },
  ];
  return (
    <Section id="resources" title="Marketing resources" intro="Copy-and-paste messages and links. Describe the programmes only as they're described on Paleon's website; don't quote prices or promise outcomes.">
      {/* Your link and ID to copy on their own (2026-12-07). */}
      <div className="mb-4 grid gap-3 rounded-lg border border-orange-200 bg-orange-50 p-4 md:grid-cols-[2fr_1fr]">
        <div>
          <p className="text-sm font-semibold text-gray-900">Your referral link</p>
          {active ? (
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <code className="break-all rounded bg-white px-2 py-1 text-sm text-gray-900">{link}</code>
              <Button type="button" variant="secondary" onClick={() => copy(link, "res-link")}>{copied === "res-link" ? "Copied" : "Copy link"}</Button>
            </div>
          ) : (
            <p className="mt-2 text-sm text-gray-600">Your link appears here as soon as your account is approved.</p>
          )}
        </div>
        <div>
          <p className="text-sm font-semibold text-gray-900">Your referral ID</p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <code className="rounded bg-white px-2 py-1 font-mono text-sm font-semibold text-gray-900">{code}</code>
            <Button type="button" variant="secondary" onClick={() => copy(code, "res-code")}>{copied === "res-code" ? "Copied" : "Copy ID"}</Button>
          </div>
          <p className="mt-1 text-xs text-gray-600">Companies can quote this when they contact us.</p>
        </div>
      </div>
      <div className="mb-4 max-w-md">
        <Input id="res-recipient" label="Who are you sending it to?" value={recipient} onChange={(e) => setRecipient(e.target.value)} placeholder="Their first name, e.g. Ngozi" maxLength={60} autoComplete="off" />
        <p className="mt-1 text-xs text-gray-600">Their name goes into the messages below. Your own name and referral ID are already filled in.</p>
      </div>
      <div className="grid gap-4 md:grid-cols-3">
        {templates.map((t) => (
          <div key={t.id} className="flex flex-col rounded-lg border border-gray-200 bg-white p-4">
            <p className="text-sm font-semibold text-gray-900">{t.title}</p>
            <pre className="mt-2 flex-1 whitespace-pre-wrap font-sans text-xs text-gray-700">{t.text}</pre>
            <Button type="button" variant="secondary" className="mt-3 self-start" onClick={() => copy(t.text, t.id)}>{copied === t.id ? "Copied" : "Copy"}</Button>
          </div>
        ))}
      </div>
      <ul className="mt-4 list-disc space-y-1 pl-5 text-sm">
        <li><a className="text-blue-700 underline" href="/">Corporate training homepage (programmes and prices)</a></li>
        <li><a className="text-blue-700 underline" href="/ai-cyber-readiness-check">Free AI &amp; Cyber Readiness Check to share with directors</a></li>
        <li><a className="text-blue-700 underline" href="/corporate-referral-programme">Referral programme page</a></li>
      </ul>
    </Section>
  );
}
