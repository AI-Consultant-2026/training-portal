import { FormEvent, Fragment, ReactNode, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  AdminCommissionRow,
  AdminOverview,
  AdminReferralRow,
  PAYOUT_CURRENCIES,
  apiErrorMessage,
  approveCommission,
  downloadExport,
  emailCompany,
  fetchAdminOverview,
  fetchReferralEvents,
  formatDate,
  formatMoney,
  formatMoneyMap,
  payCommissions,
  recordPayment,
  recordRefund,
  saveSettings,
  setPartnerStatus,
  updateReferral,
  voidCommission,
} from "../../api/corporateReferrals.api";
import { Alert } from "../../components/ui/Alert";
import { Button } from "../../components/ui/Button";
import { Spinner } from "../../components/ui/Spinner";

// Corporate Training Referral Programme admin console (2026-12-06): /admin/corporate-referrals.
// Partners (approve/suspend), introductions (pipeline, quotes, payments, refunds, duplicates,
// disputes), commission (approve, void, pay) and settings. Online orders paid through
// Flutterwave create payments and commission automatically; invoice payments are recorded here.

type Tab = "partners" | "referrals" | "commissions" | "settings";
const inputClass = "w-full rounded-md border border-gray-300 px-2 py-1.5 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500";
const STATUSES: [string, string][] = [
  ["new", "New referral"],
  ["under_review", "Under review"],
  ["contacted", "Contacted"],
  ["needs_assessment", "Needs assessment"],
  ["quotation_sent", "Quotation sent"],
  ["negotiation", "Negotiation"],
  ["won", "Won"],
  ["lost", "Lost"],
  ["rejected", "Not eligible"],
];

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="flex flex-col gap-1 text-xs font-medium text-gray-600">
      {label}
      {children}
    </label>
  );
}

export function AdminCorporateReferralsPage() {
  const [data, setData] = useState<AdminOverview | null>(null);
  const [tab, setTab] = useState<Tab>("referrals");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    fetchAdminOverview()
      .then(setData)
      .catch((err) => setError(apiErrorMessage(err, "Couldn't load the referral programme.")));
  }, []);

  async function run(action: () => Promise<AdminOverview | void>, ok?: string) {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await action();
      if (res) setData(res);
      if (ok) setNotice(ok);
      return true;
    } catch (err) {
      setError(apiErrorMessage(err));
      return false;
    } finally {
      setBusy(false);
    }
  }

  if (!data) return <div className="flex justify-center py-16">{error ? <Alert message={error} /> : <Spinner />}</div>;

  const pendingPartners = data.partners.filter((p) => p.status === "pending").length;
  const review = data.referrals.filter((r) => r.flag && r.flag !== "existing_customer" && r.flag !== "self_referral" && r.status !== "rejected").length;
  const approvable = data.commissions.filter((c) => c.status === "pending" && c.cleared).length;
  const toPay = data.commissions.filter((c) => c.status === "approved").length;

  return (
    <div className="mx-auto max-w-7xl px-4 py-8">
      <Link to="/admin" className="text-sm text-blue-700 underline">← Admin</Link>
      <div className="mt-2 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Corporate referral programme</h1>
          <p className="text-sm text-gray-600">
            {Math.round(data.settings.commissionRate * 1000) / 10}% commission · {data.settings.attributionDays}-day attribution · {data.settings.repeatOrderMonths}-month repeat orders · {data.settings.clearanceDays}-day clearance ·{" "}
            <a className="underline" href="/corporate-referral-programme" target="_blank" rel="noopener">public page</a>
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {(["partners", "referrals", "commissions"] as const).map((k) => (
            <Button key={k} variant="secondary" onClick={() => run(() => downloadExport(k))}>Export {k} (CSV)</Button>
          ))}
        </div>
      </div>

      <div className="mt-6 flex flex-wrap gap-1 border-b border-gray-200" role="tablist">
        {(
          [
            ["referrals", `Introductions (${data.referrals.length})${review ? ` · ${review} to review` : ""}`],
            ["partners", `Partners (${data.partners.length})${pendingPartners ? ` · ${pendingPartners} pending` : ""}`],
            ["commissions", `Commission${approvable || toPay ? ` · ${approvable} to approve, ${toPay} to pay` : ""}`],
            ["settings", "Settings"],
          ] as [Tab, string][]
        ).map(([k, label]) => (
          <button
            key={k}
            role="tab"
            aria-selected={tab === k}
            onClick={() => setTab(k)}
            className={`rounded-t-md px-4 py-2 text-sm font-medium ${tab === k ? "border border-b-white border-gray-200 bg-white text-gray-900" : "text-gray-600 hover:text-gray-900"}`}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="mt-4 flex flex-col gap-2">
        {error && <Alert message={error} />}
        {notice && <Alert variant="success" message={notice} />}
      </div>

      {tab === "partners" && <PartnersTab data={data} run={run} busy={busy} />}
      {tab === "referrals" && <ReferralsTab data={data} run={run} busy={busy} />}
      {tab === "commissions" && <CommissionsTab data={data} run={run} busy={busy} />}
      {tab === "settings" && <SettingsTab data={data} run={run} busy={busy} />}
    </div>
  );
}

type TabProps = { data: AdminOverview; run: (a: () => Promise<AdminOverview | void>, ok?: string) => Promise<boolean>; busy: boolean };

function PartnersTab({ data, run, busy }: TabProps) {
  const [open, setOpen] = useState<string | null>(null);
  if (!data.partners.length) return <p className="mt-6 text-sm text-gray-600">No partners have registered yet.</p>;
  return (
    <div className="mt-4 overflow-x-auto rounded-lg border border-gray-200 bg-white">
      <table className="min-w-full divide-y divide-gray-200 text-sm">
        <thead className="bg-gray-50 text-left text-xs font-medium uppercase text-gray-500">
          <tr>
            <th className="px-3 py-2">Partner</th><th className="px-3 py-2">ID</th><th className="px-3 py-2">Status</th><th className="px-3 py-2">Registered</th>
            <th className="px-3 py-2 text-right">Intros / won</th><th className="px-3 py-2 text-right">Pending</th><th className="px-3 py-2 text-right">Approved</th><th className="px-3 py-2 text-right">Paid</th><th className="px-3 py-2">Actions</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100">
          {data.partners.map((p) => (
            <Fragment key={p.id}>
              <tr className="align-top">
                <td className="px-3 py-2">
                  <button className="text-left font-medium text-blue-700 underline" onClick={() => setOpen(open === p.id ? null : p.id)}>{p.name}</button>
                  <p className="text-xs text-gray-500">{p.email}{p.emailVerified ? "" : " · email not verified"}</p>
                </td>
                <td className="px-3 py-2 font-mono text-xs">{p.code}</td>
                <td className="px-3 py-2 capitalize">{p.status}</td>
                <td className="whitespace-nowrap px-3 py-2">{formatDate(p.createdAt)}</td>
                <td className="px-3 py-2 text-right">{p.introductions} / {p.won}</td>
                <td className="whitespace-nowrap px-3 py-2 text-right">{formatMoneyMap(p.pending)}</td>
                <td className="whitespace-nowrap px-3 py-2 text-right">{formatMoneyMap(p.approved)}</td>
                <td className="whitespace-nowrap px-3 py-2 text-right">{formatMoneyMap(p.paid)}</td>
                <td className="px-3 py-2">
                  <div className="flex flex-wrap gap-1">
                    {p.status !== "active" && <Button disabled={busy} className="px-2 py-1 text-xs" onClick={() => run(() => setPartnerStatus(p.id, "active"), `${p.name} approved; we've emailed them their link.`)}>Approve</Button>}
                    {p.status === "active" && (
                      <Button disabled={busy} variant="secondary" className="px-2 py-1 text-xs" onClick={() => { const note = window.prompt("Reason for suspending (sent to the partner):") ?? undefined; if (note !== undefined) void run(() => setPartnerStatus(p.id, "suspended", note || undefined), "Partner suspended."); }}>Suspend</Button>
                    )}
                    {p.status !== "deactivated" && (
                      <Button disabled={busy} variant="danger" className="px-2 py-1 text-xs" onClick={() => { const note = window.prompt("Reason for deactivating:") ?? undefined; if (note !== undefined) void run(() => setPartnerStatus(p.id, "deactivated", note || undefined), "Partner deactivated."); }}>Deactivate</Button>
                    )}
                  </div>
                </td>
              </tr>
              {open === p.id && (
                <tr className="bg-gray-50">
                  <td colSpan={9} className="px-3 py-3 text-xs text-gray-700">
                    <p><b>Phone:</b> {p.phone} · <b>Location:</b> {p.city}, {p.country} · <b>Background:</b> {p.background}{p.organisation ? ` at ${p.organisation}` : ""}</p>
                    <p className="mt-1"><b>How they'll introduce companies:</b> {p.introMethod}</p>
                    <p className="mt-1"><b>Payout:</b> {p.payoutCurrency ?? "–"} {p.payoutDetails ? `· ${p.payoutDetails.accountName}, ${p.payoutDetails.bankName}, ${p.payoutDetails.accountNumber}${p.payoutDetails.branchOrSortCode ? `, ${p.payoutDetails.branchOrSortCode}` : ""}` : "· no bank details yet"}</p>
                    {p.statusNote && <p className="mt-1"><b>Status note:</b> {p.statusNote}</p>}
                  </td>
                </tr>
              )}
            </Fragment>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ReferralsTab({ data, run, busy }: TabProps) {
  const [filter, setFilter] = useState<"all" | "review" | "open" | "won" | "closed">("all");
  const [open, setOpen] = useState<string | null>(null);
  const rows = useMemo(
    () =>
      data.referrals.filter((r) => {
        if (filter === "review") return Boolean(r.flag) && r.status !== "rejected";
        if (filter === "open") return !["won", "lost", "rejected"].includes(r.status);
        if (filter === "won") return r.status === "won";
        if (filter === "closed") return ["lost", "rejected"].includes(r.status);
        return true;
      }),
    [data.referrals, filter],
  );
  return (
    <div className="mt-4">
      <div className="flex flex-wrap gap-2 text-sm">
        {(["all", "review", "open", "won", "closed"] as const).map((f) => (
          <button key={f} onClick={() => setFilter(f)} className={`rounded-full px-3 py-1 ${filter === f ? "bg-gray-900 text-white" : "bg-gray-100 text-gray-700"}`}>
            {f === "review" ? "Duplicates & review" : f[0].toUpperCase() + f.slice(1)}
          </button>
        ))}
      </div>
      {!rows.length ? (
        <p className="mt-6 text-sm text-gray-600">No introductions here.</p>
      ) : (
        <div className="mt-3 flex flex-col gap-3">
          {rows.map((r) => (
            <div key={r.id} className="rounded-lg border border-gray-200 bg-white">
              <button className="flex w-full flex-wrap items-center justify-between gap-2 px-4 py-3 text-left" onClick={() => setOpen(open === r.id ? null : r.id)} aria-expanded={open === r.id}>
                <span>
                  <span className="font-medium text-gray-900">{r.companyName}</span>
                  <span className="ml-2 text-xs text-gray-500">{r.partner ? `${r.partner.name} (${r.partner.code})` : ""} · {r.source} · {formatDate(r.createdAt)}</span>
                  {r.flagLabel && <span className="ml-2 rounded bg-amber-100 px-2 py-0.5 text-xs text-amber-800">{r.flagLabel}</span>}
                  {!r.live && r.status !== "rejected" && <span className="ml-2 rounded bg-gray-100 px-2 py-0.5 text-xs text-gray-600">attribution ended</span>}
                </span>
                <span className="text-sm">
                  <span className="rounded bg-gray-100 px-2 py-0.5 text-xs">{r.statusLabel}</span>
                  <span className="ml-3 font-medium">{formatMoneyMap(r.commissionTotal)}</span>
                </span>
              </button>
              {open === r.id && <ReferralDetail r={r} data={data} run={run} busy={busy} />}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function ReferralDetail({ r, data, run, busy }: { r: AdminReferralRow } & TabProps) {
  const [status, setStatus] = useState(r.status);
  const [assignedTo, setAssignedTo] = useState(r.assignedTo ?? "");
  const [adminNote, setAdminNote] = useState(r.adminNote ?? "");
  const [lostReason, setLostReason] = useState("");
  const [disputeNote, setDisputeNote] = useState(r.disputeNote ?? "");
  const [q, setQ] = useState({ currency: r.quoteCurrency ?? "NGN", seats: String(r.quoteSeats ?? r.estimatedEmployees ?? ""), gross: r.quoteGross ?? "", discount: r.quoteDiscount ?? "0", reference: r.quoteReference ?? "" });
  const [pay, setPay] = useState({ currency: r.quoteCurrency ?? "NGN", grossAmount: "", discountAmount: "0", netAmount: "", receivedAt: new Date().toISOString().slice(0, 10), invoiceRef: "", notes: "" });
  const [events, setEvents] = useState<{ id: string; action: string; createdAt: string; details: unknown }[] | null>(null);
  const [reassign, setReassign] = useState("");
  const firstClaim = r.duplicateOfId ? data.referrals.find((x) => x.id === r.duplicateOfId) : null;

  const saveStatus = (e: FormEvent) => {
    e.preventDefault();
    void run(() => updateReferral(r.id, { status, assignedTo: assignedTo || null, adminNote: adminNote || null, lostReason: lostReason || null, disputeNote: disputeNote || null }), "Introduction updated; the partner is emailed about status changes.");
  };
  const saveQuote = (e: FormEvent) => {
    e.preventDefault();
    void run(() => updateReferral(r.id, { status: "quotation_sent", quote: { currency: q.currency, seats: Number(q.seats), gross: Number(q.gross), discount: Number(q.discount || 0), reference: q.reference || null } }), "Quotation recorded. No commission is created until payment is received.");
  };
  const savePayment = async (e: FormEvent) => {
    e.preventDefault();
    const body = { currency: pay.currency, grossAmount: Number(pay.grossAmount), discountAmount: Number(pay.discountAmount || 0), ...(pay.netAmount ? { netAmount: Number(pay.netAmount) } : {}), receivedAt: pay.receivedAt, invoiceRef: pay.invoiceRef || null, notes: pay.notes || null };
    let reason: string | null = null;
    const ok = await run(async () => { const res = await recordPayment(r.id, body); reason = res.reason; return res; });
    if (ok) window.alert(reason ? `Payment recorded. No commission: ${reason}.` : "Payment recorded and commission created (pending).");
  };

  return (
    <div className="grid gap-6 border-t border-gray-100 px-4 py-4 lg:grid-cols-2">
      <div className="text-sm text-gray-700">
        <p><b>Contact:</b> {r.contactName ?? "–"}{r.contactTitle ? `, ${r.contactTitle}` : ""} · {r.contactEmail ?? "–"} · {r.contactPhone ?? "–"}</p>
        <p className="mt-1"><b>Company:</b> {r.website ?? "no website"} · {r.country ?? "–"} · {r.industry ?? "–"} · {r.estimatedEmployees ?? "?"} employees</p>
        <p className="mt-1"><b>Interests:</b> {r.trainingInterests.join(", ") || "–"}</p>
        <p className="mt-1"><b>Agreed to be contacted:</b> {r.contactConsent ? "yes" : "not yet: ask the partner first"}</p>
        {r.notes && <p className="mt-1"><b>Partner notes:</b> {r.notes}</p>}
        <p className="mt-1"><b>Credited until:</b> {formatDate(r.commissionWindowEndsAt ?? r.attributionExpiresAt)}{r.firstPaidAt ? ` (first paid ${formatDate(r.firstPaidAt)})` : ""}</p>
        {firstClaim && (
          <p className="mt-2 rounded bg-amber-50 p-2 text-amber-900">
            First introduced by {firstClaim.partner?.name} ({firstClaim.partner?.code}) on {formatDate(firstClaim.createdAt)}, status {firstClaim.statusLabel}. The first valid introduction is credited: reject this one, or clear the flag only if the first claim isn't valid.
          </p>
        )}
        {r.flag && r.status !== "rejected" && (
          <div className="mt-2 flex flex-wrap gap-2">
            <Button disabled={busy} className="px-2 py-1 text-xs" onClick={() => run(() => updateReferral(r.id, { clearFlag: true, status: r.status === "under_review" ? "new" : r.status }), "Flag cleared; the partner has been told it's accepted.")}>Accept (clear flag)</Button>
            <Button disabled={busy} variant="secondary" className="px-2 py-1 text-xs" onClick={() => run(() => updateReferral(r.id, { status: "rejected", adminNote: adminNote || r.flagLabel }), "Marked not eligible; the partner has been emailed.")}>Not eligible</Button>
          </div>
        )}
        <div className="mt-3 flex flex-wrap gap-2">
          <Button disabled={busy || !r.contactConsent} variant="secondary" className="px-2 py-1 text-xs" onClick={() => run(() => emailCompany(r.id, "assessment"), "Needs-assessment email sent to the company.")}>Email company: needs assessment</Button>
          <Button disabled={busy || !r.contactConsent} variant="secondary" className="px-2 py-1 text-xs" onClick={() => run(() => emailCompany(r.id, "quote_followup"), "Quotation follow-up sent to the company.")}>Email company: quote follow-up</Button>
          <Button variant="secondary" className="px-2 py-1 text-xs" onClick={() => fetchReferralEvents(r.id).then(setEvents)}>History</Button>
        </div>
        {events && (
          <ol className="mt-3 max-h-48 overflow-y-auto rounded bg-gray-50 p-2 text-xs">
            {events.map((ev) => <li key={ev.id}>{new Date(ev.createdAt).toLocaleString("en-GB")}: {ev.action.replace(/_/g, " ")}</li>)}
          </ol>
        )}

        <h3 className="mt-5 text-sm font-semibold text-gray-900">Payments received</h3>
        {r.payments.length === 0 ? <p className="text-xs text-gray-500">None yet.</p> : (
          <table className="mt-1 w-full text-xs">
            <thead className="text-left text-gray-500"><tr><th>Date</th><th>Ref</th><th className="text-right">Net (ex-VAT)</th><th className="text-right">Refunded</th><th></th></tr></thead>
            <tbody>
              {r.payments.map((p) => (
                <tr key={p.id}>
                  <td>{formatDate(p.receivedAt)}</td>
                  <td className="font-mono">{p.invoiceRef ?? p.source}</td>
                  <td className="text-right">{formatMoney(p.currency, Number(p.netAmount))}</td>
                  <td className="text-right">{Number(p.refundedAmount) ? formatMoney(p.currency, Number(p.refundedAmount)) : "–"}</td>
                  <td className="text-right">
                    <button className="text-blue-700 underline" disabled={busy} onClick={() => { const amt = window.prompt(`Refund amount in ${p.currency} (ex-VAT):`); if (!amt) return; const note = window.prompt("Reason (optional):") ?? undefined; void run(() => recordRefund(p.id, Number(amt), note || undefined), "Refund recorded and commission adjusted."); }}>Record refund</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <div className="flex flex-col gap-5">
        <form onSubmit={saveStatus} className="grid grid-cols-2 gap-3 rounded border border-gray-200 p-3">
          <p className="col-span-2 text-sm font-semibold text-gray-900">Pipeline</p>
          <Field label="Status">
            <select className={inputClass} value={status} onChange={(e) => setStatus(e.target.value)}>
              {STATUSES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </Field>
          <Field label="Assigned to"><input className={inputClass} value={assignedTo} onChange={(e) => setAssignedTo(e.target.value)} /></Field>
          {status === "lost" && <div className="col-span-2"><Field label="Why lost (sent to partner)"><input className={inputClass} value={lostReason} onChange={(e) => setLostReason(e.target.value)} /></Field></div>}
          <div className="col-span-2"><Field label="Internal note"><textarea className={inputClass} rows={2} value={adminNote} onChange={(e) => setAdminNote(e.target.value)} /></Field></div>
          <div className="col-span-2"><Field label="Dispute note"><textarea className={inputClass} rows={2} value={disputeNote} onChange={(e) => setDisputeNote(e.target.value)} placeholder="Record any dispute about who introduced this company" /></Field></div>
          <div className="col-span-2 flex flex-wrap gap-2">
            <Button type="submit" disabled={busy} className="px-3 py-1.5 text-xs">Save</Button>
            {r.flag !== "disputed" ? (
              <Button type="button" variant="secondary" disabled={busy} className="px-3 py-1.5 text-xs" onClick={() => run(() => updateReferral(r.id, { flag: "disputed", disputeNote: disputeNote || "Disputed" }), "Marked as disputed: its commission can't be approved until resolved.")}>Mark disputed</Button>
            ) : (
              <Button type="button" variant="secondary" disabled={busy} className="px-3 py-1.5 text-xs" onClick={() => run(() => updateReferral(r.id, { clearFlag: true }), "Dispute resolved.")}>Resolve dispute</Button>
            )}
          </div>
          <div className="col-span-2 flex items-end gap-2">
            <Field label="Reassign to partner (before commission is approved)">
              <select className={inputClass} value={reassign} onChange={(e) => setReassign(e.target.value)}>
                <option value="">Choose a partner</option>
                {data.partners.filter((p) => p.id !== r.partnerId).map((p) => <option key={p.id} value={p.id}>{p.name} ({p.code})</option>)}
              </select>
            </Field>
            <Button type="button" variant="secondary" disabled={busy || !reassign} className="px-3 py-1.5 text-xs" onClick={() => run(() => updateReferral(r.id, { reassignToPartnerId: reassign }), "Introduction reassigned.")}>Reassign</Button>
          </div>
        </form>

        <form onSubmit={saveQuote} className="grid grid-cols-2 gap-3 rounded border border-gray-200 p-3">
          <p className="col-span-2 text-sm font-semibold text-gray-900">Quotation <span className="font-normal text-gray-500">(never creates commission)</span></p>
          <Field label="Currency"><select className={inputClass} value={q.currency} onChange={(e) => setQ({ ...q, currency: e.target.value })}>{PAYOUT_CURRENCIES.map((c) => <option key={c}>{c}</option>)}</select></Field>
          <Field label="Learners"><input className={inputClass} type="number" min={1} value={q.seats} onChange={(e) => setQ({ ...q, seats: e.target.value })} required /></Field>
          <Field label="Training value (ex-VAT)"><input className={inputClass} type="number" min={0} step="any" value={q.gross} onChange={(e) => setQ({ ...q, gross: e.target.value })} required /></Field>
          <Field label="Discount"><input className={inputClass} type="number" min={0} step="any" value={q.discount} onChange={(e) => setQ({ ...q, discount: e.target.value })} /></Field>
          <div className="col-span-2"><Field label="Quotation reference"><input className={inputClass} value={q.reference} onChange={(e) => setQ({ ...q, reference: e.target.value })} /></Field></div>
          <p className="col-span-2 text-xs text-gray-500">Discount rule: 5% off for 21 or more learners; none for 20 or fewer.</p>
          <div className="col-span-2"><Button type="submit" disabled={busy} className="px-3 py-1.5 text-xs">Save quotation</Button></div>
        </form>

        <form onSubmit={savePayment} className="grid grid-cols-2 gap-3 rounded border border-gray-200 p-3">
          <p className="col-span-2 text-sm font-semibold text-gray-900">Record a payment received (invoice / bank transfer)</p>
          <p className="col-span-2 text-xs text-gray-500">Online Flutterwave orders are recorded automatically. Enter amounts excluding VAT. For a part-payment, enter only what was received.</p>
          <Field label="Currency"><select className={inputClass} value={pay.currency} onChange={(e) => setPay({ ...pay, currency: e.target.value })}>{PAYOUT_CURRENCIES.map((c) => <option key={c}>{c}</option>)}</select></Field>
          <Field label="Date received"><input className={inputClass} type="date" value={pay.receivedAt} onChange={(e) => setPay({ ...pay, receivedAt: e.target.value })} required /></Field>
          <Field label="Training value of this payment"><input className={inputClass} type="number" min={0} step="any" value={pay.grossAmount} onChange={(e) => setPay({ ...pay, grossAmount: e.target.value })} required /></Field>
          <Field label="Discount within it"><input className={inputClass} type="number" min={0} step="any" value={pay.discountAmount} onChange={(e) => setPay({ ...pay, discountAmount: e.target.value })} /></Field>
          <Field label="Net received (blank = value − discount)"><input className={inputClass} type="number" min={0} step="any" value={pay.netAmount} onChange={(e) => setPay({ ...pay, netAmount: e.target.value })} /></Field>
          <Field label="Invoice reference"><input className={inputClass} value={pay.invoiceRef} onChange={(e) => setPay({ ...pay, invoiceRef: e.target.value })} /></Field>
          <div className="col-span-2"><Field label="Notes"><input className={inputClass} value={pay.notes} onChange={(e) => setPay({ ...pay, notes: e.target.value })} /></Field></div>
          <div className="col-span-2"><Button type="submit" disabled={busy} className="px-3 py-1.5 text-xs">Record payment</Button></div>
        </form>
      </div>
    </div>
  );
}

function CommissionsTab({ data, run, busy }: TabProps) {
  const [filter, setFilter] = useState<"pending" | "approved" | "paid" | "void" | "all">("pending");
  const [selected, setSelected] = useState<string[]>([]);
  const [ref, setRef] = useState("");
  const [paidAt, setPaidAt] = useState(new Date().toISOString().slice(0, 10));
  const rows = data.commissions.filter((c) => filter === "all" || c.status === filter);
  const chosen = data.commissions.filter((c) => selected.includes(c.id));
  const payTotal = chosen.reduce((s, c) => s + c.amount, 0);

  const pay = (override = false) =>
    run(() => payCommissions({ ids: selected, payoutReference: ref, paidAt, override }), "Payout recorded; the partner has been emailed.").then((ok) => ok && setSelected([]));

  return (
    <div className="mt-4">
      <div className="flex flex-wrap gap-2 text-sm">
        {(["pending", "approved", "paid", "void", "all"] as const).map((f) => (
          <button key={f} onClick={() => { setFilter(f); setSelected([]); }} className={`rounded-full px-3 py-1 ${filter === f ? "bg-gray-900 text-white" : "bg-gray-100 text-gray-700"}`}>{f[0].toUpperCase() + f.slice(1)}</button>
        ))}
      </div>
      {filter === "approved" && (
        <div className="mt-3 flex flex-wrap items-end gap-3 rounded border border-gray-200 bg-white p-3 text-sm">
          <span>{selected.length} selected · {chosen[0] ? formatMoney(chosen[0].currency, payTotal) : "–"}</span>
          <Field label="Payout reference (bank transfer)"><input className={inputClass} value={ref} onChange={(e) => setRef(e.target.value)} /></Field>
          <Field label="Date paid"><input className={inputClass} type="date" value={paidAt} onChange={(e) => setPaidAt(e.target.value)} /></Field>
          <Button disabled={busy || !selected.length || !ref} onClick={() => void pay()}>Mark paid</Button>
          <span className="text-xs text-gray-500">One partner, one currency per payout.</span>
        </div>
      )}
      {!rows.length ? <p className="mt-6 text-sm text-gray-600">Nothing here.</p> : (
        <div className="mt-3 overflow-x-auto rounded-lg border border-gray-200 bg-white">
          <table className="min-w-full divide-y divide-gray-200 text-sm">
            <thead className="bg-gray-50 text-left text-xs font-medium uppercase text-gray-500">
              <tr>
                {filter === "approved" && <th className="px-3 py-2"></th>}
                <th className="px-3 py-2">Created</th><th className="px-3 py-2">Partner</th><th className="px-3 py-2">Company</th><th className="px-3 py-2">Ref</th>
                <th className="px-3 py-2 text-right">Eligible</th><th className="px-3 py-2 text-right">Rate</th><th className="px-3 py-2 text-right">Commission</th><th className="px-3 py-2">Status</th><th className="px-3 py-2">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {rows.map((c: AdminCommissionRow) => (
                <tr key={c.id}>
                  {filter === "approved" && (
                    <td className="px-3 py-2"><input type="checkbox" aria-label="Select for payout" checked={selected.includes(c.id)} onChange={(e) => setSelected((s) => (e.target.checked ? [...s, c.id] : s.filter((x) => x !== c.id)))} /></td>
                  )}
                  <td className="whitespace-nowrap px-3 py-2">{formatDate(c.createdAt)}</td>
                  <td className="px-3 py-2">{c.partner ? `${c.partner.name} (${c.partner.code})` : "–"}</td>
                  <td className="px-3 py-2">{c.companyName}{c.kind === "refund_adjustment" && <span className="block text-xs text-amber-700">Refund adjustment</span>}</td>
                  <td className="px-3 py-2 font-mono text-xs">{c.invoiceRef ?? "–"}</td>
                  <td className="whitespace-nowrap px-3 py-2 text-right">{formatMoney(c.currency, c.eligibleAmount)}</td>
                  <td className="px-3 py-2 text-right">{Math.round(c.rate * 1000) / 10}%</td>
                  <td className="whitespace-nowrap px-3 py-2 text-right font-medium">{formatMoney(c.currency, c.amount)}</td>
                  <td className="px-3 py-2 text-xs">
                    <span className="capitalize">{c.status}</span>
                    {c.status === "pending" && <span className="block text-gray-500">{c.cleared ? "cleared" : `clears ${formatDate(c.clearsAt)}`}</span>}
                    {c.status === "paid" && <span className="block text-gray-500">{formatDate(c.paidAt)} · {c.payoutReference}</span>}
                  </td>
                  <td className="px-3 py-2">
                    <div className="flex flex-wrap gap-1">
                      {c.status === "pending" && (
                        <Button disabled={busy} className="px-2 py-1 text-xs" onClick={() => {
                          const override = !c.cleared && window.confirm("This payment hasn't cleared yet. Approve anyway?");
                          if (!c.cleared && !override) return;
                          void run(() => approveCommission(c.id, override), "Commission approved; the partner has been emailed.");
                        }}>Approve</Button>
                      )}
                      {(c.status === "pending" || c.status === "approved") && (
                        <Button disabled={busy} variant="secondary" className="px-2 py-1 text-xs" onClick={() => { const note = window.prompt("Why is this commission being voided?"); if (note) void run(() => voidCommission(c.id, note), "Commission voided."); }}>Void</Button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function SettingsTab({ data, run, busy }: TabProps) {
  const s = data.settings;
  const [rate, setRate] = useState(String(Math.round(s.commissionRate * 1000) / 10));
  const [days, setDays] = useState(String(s.attributionDays));
  const [months, setMonths] = useState(String(s.repeatOrderMonths));
  const [clear, setClear] = useState(String(s.clearanceDays));
  const [schedule, setSchedule] = useState(s.payoutSchedule);
  const [methods, setMethods] = useState(s.payoutMethods.join(", "));
  const [mins, setMins] = useState<Record<string, string>>(Object.fromEntries(PAYOUT_CURRENCIES.map((c) => [c, String(s.minimumPayout[c] ?? 0)])));

  const submit = (e: FormEvent) => {
    e.preventDefault();
    void run(
      () =>
        saveSettings({
          commissionRate: Number(rate) / 100,
          attributionDays: Number(days),
          repeatOrderMonths: Number(months),
          clearanceDays: Number(clear),
          payoutSchedule: schedule,
          payoutMethods: methods.split(",").map((m) => m.trim()).filter(Boolean),
          minimumPayout: Object.fromEntries(Object.entries(mins).map(([k, v]) => [k, Number(v || 0)])),
        }),
      "Settings saved. They apply to new introductions and new payments; existing commission is unchanged.",
    );
  };
  return (
    <form onSubmit={submit} className="mt-4 grid max-w-3xl gap-4 rounded-lg border border-gray-200 bg-white p-5 md:grid-cols-2">
      <Field label="Commission rate (%)"><input className={inputClass} type="number" min={0.1} max={50} step="0.1" value={rate} onChange={(e) => setRate(e.target.value)} /></Field>
      <Field label="Attribution period (days)"><input className={inputClass} type="number" min={1} max={730} value={days} onChange={(e) => setDays(e.target.value)} /></Field>
      <Field label="Repeat orders after first payment (months)"><input className={inputClass} type="number" min={0} max={60} value={months} onChange={(e) => setMonths(e.target.value)} /></Field>
      <Field label="Clearance before approval (days)"><input className={inputClass} type="number" min={0} max={180} value={clear} onChange={(e) => setClear(e.target.value)} /></Field>
      <div className="md:col-span-2"><Field label="Payout schedule (shown to partners; don't promise a date you can't keep)"><textarea className={inputClass} rows={2} value={schedule} onChange={(e) => setSchedule(e.target.value)} /></Field></div>
      <div className="md:col-span-2"><Field label="Payout methods (comma-separated)"><input className={inputClass} value={methods} onChange={(e) => setMethods(e.target.value)} /></Field></div>
      <fieldset className="md:col-span-2">
        <legend className="text-xs font-medium text-gray-600">Minimum payout per currency (0 = none)</legend>
        <div className="mt-1 grid grid-cols-5 gap-2">
          {PAYOUT_CURRENCIES.map((c) => (
            <Field key={c} label={c}><input className={inputClass} type="number" min={0} value={mins[c]} onChange={(e) => setMins({ ...mins, [c]: e.target.value })} /></Field>
          ))}
        </div>
      </fieldset>
      <p className="text-xs text-gray-500 md:col-span-2">The company discount (5% for 21+ learners) is part of corporate pricing, not a referral setting. Changes are logged.</p>
      <div className="md:col-span-2"><Button type="submit" disabled={busy}>Save settings</Button></div>
    </form>
  );
}
