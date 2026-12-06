import { FormEvent, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  PARTNER_BACKGROUNDS,
  PAYOUT_CURRENCIES,
  apiErrorMessage,
  applyAsPartner,
  registerPartner,
} from "../../api/corporateReferrals.api";
import { useAppDispatch, useAppSelector } from "../../app/hooks";
import { HumanCheckField, useHumanCheck } from "../../components/HumanCheck";
import { Alert } from "../../components/ui/Alert";
import { Button } from "../../components/ui/Button";
import { Input } from "../../components/ui/Input";
import { Select } from "../../components/ui/Select";
import { sessionStarted } from "../auth/authSlice";

// Corporate Training Referral Programme sign-up (2026-12-06): /partners/register.
// New visitors create a login and a partner profile in one step; signed-in users only add the
// partner profile. Either way the account is pending until Paleon approves it.

const textareaClass =
  "mt-1 w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500";

export function PartnerRegisterPage() {
  const user = useAppSelector((s) => s.auth.user);
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const hc = useHumanCheck();

  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [phone, setPhone] = useState("");
  const [country, setCountry] = useState("");
  const [city, setCity] = useState("");
  const [background, setBackground] = useState("");
  const [organisation, setOrganisation] = useState("");
  const [introMethod, setIntroMethod] = useState("");
  const [payoutCurrency, setPayoutCurrency] = useState("");
  const [acceptTerms, setAcceptTerms] = useState(false);
  const [honeypot, setHoneypot] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const profile = () => ({
    phone: phone.trim(),
    country: country.trim(),
    city: city.trim(),
    background,
    organisation: organisation.trim() || undefined,
    introMethod: introMethod.trim(),
    payoutCurrency: payoutCurrency || null,
    acceptTerms,
    ...(honeypot ? { website: honeypot } : {}),
  });

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!acceptTerms) {
      setError("Please accept the programme terms.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      if (user) {
        await applyAsPartner(profile());
      } else {
        const res = await registerPartner({ firstName: firstName.trim(), lastName: lastName.trim(), email: email.trim(), password, ...profile(), ...hc.fields() });
        dispatch(sessionStarted(res));
      }
      navigate("/partner?welcome=1");
    } catch (err) {
      setError(apiErrorMessage(err));
      if (!user) hc.reload();
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mx-auto max-w-2xl px-4 py-10">
      <p className="text-xs font-semibold uppercase tracking-wider text-orange-700">Corporate Training Referral Programme</p>
      <h1 className="mt-2 text-2xl font-bold text-gray-900">Become a referral partner</h1>
      <p className="mt-2 text-sm text-gray-600">
        Introduce organisations to Paleon's corporate training and earn 10% commission on the eligible training fees we receive from them.
        Every registration is reviewed; we email you when your account is approved.{" "}
        <a className="text-blue-700 underline" href="/corporate-referral-programme">
          How the programme works
        </a>
      </p>

      <form onSubmit={handleSubmit} className="mt-8 flex flex-col gap-5" noValidate>
        {user ? (
          <Alert variant="info" message={`You're signed in as ${user.email}. We'll add the partner programme to this account.`} />
        ) : (
          <fieldset className="flex flex-col gap-4">
            <legend className="mb-2 text-base font-semibold text-gray-900">Your login</legend>
            <div className="grid gap-4 sm:grid-cols-2">
              <Input id="pr-first" label="First name" value={firstName} onChange={(e) => setFirstName(e.target.value)} required autoComplete="given-name" />
              <Input id="pr-last" label="Last name" value={lastName} onChange={(e) => setLastName(e.target.value)} required autoComplete="family-name" />
            </div>
            <Input id="pr-email" type="email" label="Email address" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" />
            <Input
              id="pr-password"
              type="password"
              label="Password (at least 10 characters, letters and numbers)"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              minLength={10}
              autoComplete="new-password"
            />
            <p className="text-xs text-gray-500">
              Already have a Paleon login? <Link className="text-blue-700 underline" to="/login?next=%2Fpartners%2Fregister">Log in first</Link>, then come back here.
            </p>
          </fieldset>
        )}

        <fieldset className="flex flex-col gap-4">
          <legend className="mb-2 text-base font-semibold text-gray-900">About you</legend>
          <Input id="pr-phone" type="tel" label="Phone number (with country code)" value={phone} onChange={(e) => setPhone(e.target.value)} required autoComplete="tel" placeholder="+234 …" />
          <div className="grid gap-4 sm:grid-cols-2">
            <Input id="pr-country" label="Country" value={country} onChange={(e) => setCountry(e.target.value)} required autoComplete="country-name" />
            <Input id="pr-city" label="City" value={city} onChange={(e) => setCity(e.target.value)} required autoComplete="address-level2" />
          </div>
          <Select id="pr-background" label="Professional background" value={background} onChange={(e) => setBackground(e.target.value)} required>
            <option value="">Choose one</option>
            {PARTNER_BACKGROUNDS.map((b) => (
              <option key={b} value={b}>
                {b}
              </option>
            ))}
          </Select>
          <Input id="pr-org" label="Organisation or business (optional)" value={organisation} onChange={(e) => setOrganisation(e.target.value)} autoComplete="organization" />
          <div>
            <label htmlFor="pr-method" className="text-sm font-medium text-gray-700">
              How will you introduce companies to Paleon?
            </label>
            <textarea
              id="pr-method"
              className={textareaClass}
              rows={3}
              value={introMethod}
              onChange={(e) => setIntroMethod(e.target.value)}
              required
              minLength={10}
              maxLength={1000}
              placeholder="For example: I advise HR directors at manufacturing firms in Lagos and Abuja."
            />
          </div>
          <Select id="pr-currency" label="Preferred payout currency" value={payoutCurrency} onChange={(e) => setPayoutCurrency(e.target.value)}>
            <option value="">Decide later</option>
            {PAYOUT_CURRENCIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </Select>
          <p className="-mt-2 text-xs text-gray-500">You add your bank details on your dashboard after approval.</p>
        </fieldset>

        {/* Honeypot: hidden from people. */}
        <div aria-hidden="true" style={{ position: "absolute", left: "-9999px" }}>
          <label htmlFor="pr-website">Website</label>
          <input id="pr-website" tabIndex={-1} autoComplete="off" value={honeypot} onChange={(e) => setHoneypot(e.target.value)} />
        </div>

        <label className="flex items-start gap-3 text-sm text-gray-700">
          <input type="checkbox" className="mt-1" checked={acceptTerms} onChange={(e) => setAcceptTerms(e.target.checked)} required />
          <span>
            I have read and accept the{" "}
            <a className="text-blue-700 underline" href="/corporate-referral-programme/terms" target="_blank" rel="noopener">
              referral programme terms
            </a>
            . I understand I introduce companies only and must not make promises or act as Paleon's agent, and that Paleon uses my details as described in the{" "}
            <a className="text-blue-700 underline" href="/privacy" target="_blank" rel="noopener">
              Privacy Policy
            </a>
            .
          </span>
        </label>

        {!user && <HumanCheckField hc={hc} id="partnerHumanAnswer" />}
        {error && <Alert message={error} />}
        <Button type="submit" isLoading={saving} className="self-start px-6 py-3 text-base">
          Register as a partner
        </Button>
      </form>
    </div>
  );
}
