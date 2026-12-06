# Paleon Corporate Training Referral Programme: launch pack

Built 6 December 2026 on branch `feat/corporate-referral`. This covers what was built, how admins and partners use it, the test report, and the launch checklist.

## 1. What it does

- **Partners** (HR professionals, recruiters, consultants and others) register at `/partners/register`. Paleon approves each one. Approved partners get a referral ID (`PCRxxxxxx`) and a link: `https://paleontraining.com/corporate-training?ref=PCRxxxxxx`.
- **Companies** are attributed to a partner in three ways:
  - they arrive through the link, then send an enquiry or buy online;
  - the partner submits the introduction form on `/partner`;
  - an admin records the introduction.
- **Commission** is 10% of eligible net training revenue Paleon actually receives: after the company's discount, and excluding VAT, refunds and chargebacks.
  - Each payment, including part-payments, creates its own **pending** commission line.
  - After the clearance period (30 days), an admin **approves** it.
  - The admin then records the bank transfer, which marks it **paid**.
  - A quotation never creates commission.
- **Company discount:** 5% for 21 or more learners on one order; none for 20 or fewer. This replaced the old 10/20/30% tiers everywhere on the site. The all-three bundle stays at 15%, and the bigger discount applies (they don't stack).
- **Attribution:**
  - An introduction holds for 90 days for the company's first paid order.
  - After the first payment, further orders within 12 months also earn commission.
  - The first valid introduction wins.
  - All three periods (90 days, 12 months and the 30-day clearance) are set in admin Settings.

### Pages

| Page | Who | What |
|---|---|---|
| `/corporate-referral-programme` | Public | Landing page: hero, how it works, programmes, discount, calculator, who can join, FAQ (with FAQ schema). Linked from `/` and in the sitemap. |
| `/corporate-referral-programme/terms` | Public | Programme terms, marked **draft for legal review**. |
| `/partners/register` | Public | Partner sign-up: login details, profile, terms, human check and honeypot. |
| `/partner` | Partners (login) | The dashboard. It shows overview figures, every company linked to the partner's code (introduced, first paid and last payment dates, status, revenue received, commission earned, credited-until date) and the commission history (payment date, invoice, value, discount, eligible revenue, rate, commission, status, paid date and reference). It also has the referral link with copy/share buttons, the introduction form, payout details, message templates and the rules. |
| `/admin/corporate-referrals` | Admins | Tabs for Introductions, Partners, Commission and Settings, plus CSV exports. |

## 2. Admin instructions (`/admin/corporate-referrals`; also linked from `/admin`)

1. **Approve partners (Partners tab).**
   - A new registration emails corporate@. Open the partner's row to read their background and how they will introduce companies, then click **Approve**.
   - Approval needs the partner's email to be verified. Once approved, they are emailed their ID and link.
   - **Suspend** and **Deactivate** stop new introductions being credited. Both ask for a reason, which is emailed to the partner.
2. **Work introductions (Introductions tab).** Every new introduction emails corporate@ with the company details.
   - **Pipeline:** set the status (New → Under review → Contacted → Needs assessment → Quotation sent → Negotiation → Won/Lost), who it's assigned to, and an internal note. The partner is emailed on Contacted, Quotation sent, Lost and Not eligible.
   - **Duplicates & review filter:** introductions flagged *Another partner introduced this company first* or *Already in Paleon's sales pipeline*. The panel shows the first claim.
     - Click **Not eligible** for a later duplicate.
     - Click **Accept (clear flag)** only when the earlier claim isn't valid.
   - **Existing customers and self-referrals** are rejected automatically; the partner is emailed why.
   - **Disputes:** click **Mark disputed** and write a note. Commission on a disputed introduction can't be approved until you click **Resolve dispute**. **Reassign** moves an introduction to another partner while none of its commission is approved yet.
   - **Quotation:** record the learners, value, discount and reference. This shows the partner a *potential* commission; it creates no commission.
   - **Email company:** sends the needs-assessment or quotation follow-up email. It only works when the partner confirmed the company agreed to be contacted.
   - **History:** the full audit log of every change.
3. **Payments.**
   - **Online Flutterwave orders** are recorded automatically when paid. This works whether the company used the partner's link or was introduced through the form under the same name or email domain.
   - **Invoice or bank-transfer payments:** open the introduction and use **Record a payment received**. Enter amounts **excluding VAT**. For a part-payment, enter only what was received.
   - If you mark an invoice order paid in `/admin/corporate-orders`, it is recorded automatically; don't enter it twice.
   - **Refunds:** click **Record refund** next to the payment. Unpaid commission is reduced, or voided if fully refunded. Commission already paid gets a negative adjustment line, which you net off against the next payout.
4. **Commission (Commission tab).**
   - **Pending:** **Approve** once the line shows *cleared*. Approving early asks for confirmation. **Void** needs a reason.
   - **Approved:** tick the lines for one partner in one currency, enter the bank-transfer reference and date, then click **Mark paid**. The partner is emailed.
   - Transfer the money yourself first. The system records payouts; it doesn't send money.
5. **Settings:** commission rate, attribution days, repeat-order months, clearance days, minimum payout per currency, payout schedule text and payout methods. Changes apply to new introductions and payments, and are logged.
6. **Exports:** CSV of partners, introductions or commission (bank details are left out of the partners export).

## 3. Partner instructions (send with the approval)

1. Register at paleontraining.com/partners/register and confirm your email address. We review every registration and email you when you're approved.
2. Log in at paleontraining.com/login, then open **Partner dashboard** in the menu (or go to paleontraining.com/partner).
3. Share your referral link (copy, WhatsApp, LinkedIn or email buttons), or use **Introduce a company** to tell us about an organisation. Only share someone's details if they've agreed, and tell us whether they're happy for us to contact them.
4. Follow each company in **Your referred companies**: when you introduced it, its status, when it paid, and the commission it has earned you.
5. Add your bank details under **Payout details**.
6. Commission is pending when the company pays, approved after the payment clears, then paid by bank transfer. Paleon confirms the payment date on approval.
7. Don't quote prices, make promises or present yourself as Paleon's agent. Our corporate team does the selling.

## 4. Test report (6 December 2026)

**Backend integration tests:** `backend/test/integration/corporate-referral-programme.test.ts` has 24 tests, all passing.

| # | Scenario | Result |
|---|---|---|
| 1 | 10 employees (NG CyberSecure, ₦55,000): no discount, ₦550,000, commission ₦55,000 | Pass |
| 2 | 20 employees: no discount, ₦1,100,000, commission ₦110,000 | Pass |
| 3 | 21 employees: 5% off (₦52,250 each), ₦1,097,250, commission ₦109,725 | Pass |
| 4 | 50 employees: 5% off, ₦2,612,500, commission ₦261,250 | Pass |
| 5 | Partial payment: invoice paid 50% then 50%; commission line on each (₦104,500 + ₦104,500) | Pass |
| 6 | Full payment: both lines approved after clearance, paid in one payout; dashboard shows ₦209,000 paid | Pass |
| 7 | Refund: partial refund cuts pending commission (₦55,000 → ₦44,000); refund after payout creates a −₦44,000 adjustment; over-refund refused | Pass |
| 8 | Two partners, same company (different spelling, same domain): second flagged duplicate, admin alerted; company buys through the 2nd partner's link and the 1st partner is credited | Pass |
| 9 | Existing customer: introduction rejected, partner told; later link order earns nothing | Pass |
| 10 | Duplicate lead: same partner, same company again → refused (409), nothing created | Pass |

The same file also tests these:
- A quotation creates no commission.
- Approval before clearance is refused.
- A company introduced by form that buys online without the link is still credited.
- A payment after the attribution period earns nothing.
- A partner is pending until approved, can't introduce while pending, and needs a verified email before approval.
- The terms must be accepted, and an email that already has an account is refused.
- A suspended partner's link stops attributing new companies.
- Partners are refused from the admin API.
- Introductions create a lead, notify sales and email the company only with consent.
- A settings change alters the rate on new commission; out-of-range settings are rejected.
- The CSV export neutralises spreadsheet formulas.

**Other tests:**
- `corporate-referral-pages.test.ts` (4 tests) covers the landing page content, SEO, FAQ schema and the no-inline-script rule; the terms page; the sitemap; and `?ref=` surviving the `/corporate-training` redirect.
- Pricing tests were updated for 5% at 21+: `corporateOrders`, `corporate-conversion` and `corporate-home-links`.
- The other backend suites were run in batches (the full suite runs out of memory in one process), plus 88 unit tests and the 65 frontend tests. All pass except `trainer-standards.test.ts`, which **fails on origin/main too** (18 tests); it is not caused by this change.
- Frontend type-check, lint and production build pass.
- **Manual check:** on the local stack, a test partner was approved, introduced 3 companies, got a quotation and 2 invoice payments, and had one commission approved and paid. The dashboard showed all figures and dates correctly, and the calculator worked.

## 5. Launch checklist

- [ ] **Legal review of the terms page** (`backend/src/marketing/corporate-referral-terms.html`). Points to confirm:
  - governing law and terms for GH/KE/ZA partners;
  - tax withholding on commission;
  - the 60-day query window and the 6-month clawback (both proposed defaults);
  - partner data-sharing wording under NDPA, POPIA, the Kenya DPA and the Ghana DPA.
  Then remove the "Draft for legal review" banner and bump `TERMS_VERSION` in `backend/src/constants/corporateReferral.ts`.
- [ ] Update the Privacy Policy to mention partner data and the 90-day `pt_corp_ref` browser identifier (first-party; set when someone opens a partner's link).
- [ ] Confirm the payout schedule wording and minimum payouts in Settings.
- [ ] Note that the **company discount is now 5% for 21+ learners** everywhere, replacing the 10/20/30% tiers. Re-check printed brochures (`~/Desktop/Paleon Corporate Brochures`), scheduled corporate emails and proposals that still quote the old tiers.
- [ ] Push. The migration `20261206010000-corporate-referral-programme` runs on deploy.
- [ ] After deploy, check these:
  - `/corporate-referral-programme` and `/partners/register` load;
  - registering a test partner emails corporate@;
  - approve and then deactivate the test partner.
- [ ] Request indexing for `/corporate-referral-programme` in Search Console.
- [ ] Announce to the ZA partners already agreed (10% fee, 23 Nov) and invite them to register.

## 6. Not automated (by design or for later)

- **Payouts are manual:** pay by bank transfer, then record it. There is no payment integration, and no bank or payment credentials were added.
- **Flutterwave refunds are not detected automatically:** record them on the payment.
- **Invoice payments:** recorded by an admin, or automatically when an invoice order is marked paid in `/admin/corporate-orders`.
- **Partner tax documents and statements:** not generated. Use the CSV export.
- **Reference video:** the brief's video (youtu.be/HLjplz0prXY) couldn't be accessed, so it wasn't reviewed; the build follows the written brief.
