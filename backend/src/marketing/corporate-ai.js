// AI Workflow Productivity corporate pages (2026-11-02): every CTA preselects the enquiry
// form's intent and scrolls to it; the form posts to /api/leads/corporate. External file
// because the site's CSP blocks inline scripts.
(function () {
  "use strict";
  // GA4 (2026-11-08): which country an employer picks on the homepage's "Choose your
  // country" selector and footer, and clicks to the director resources.
  document.addEventListener("click", function (e) {
    if (!window.ptTrack || !e.target.closest) return;
    var pick = e.target.closest(".ca-choose [data-pick-country], .footer-country[data-pick-country], .country-menu-item[data-pick-country]");
    if (pick) window.ptTrack("corporate_country_select", { country: pick.getAttribute("data-pick-country"), link_location: pick.classList.contains("footer-country") ? "footer" : pick.classList.contains("country-menu-item") ? "header_menu" : "homepage_selector" });
    var res = e.target.closest('a[href^="/ai-cyber-readiness-check"], a[href="/ai-use-policy-template"], a[href="/board-cyber-risk-briefing"], a[href^="/corporate-guides"]');
    if (res) window.ptTrack("director_resource_click", { resource: res.getAttribute("href").split("?")[0].slice(1), page_path: location.pathname });
  });
  // Corporate Training Referral Programme (2026-12-06): a partner's link is
  // /corporate-training?ref=PCRXXXXXX (redirects here). The code is kept on this device for
  // 90 days (first-party only) and sent with an enquiry or online order so Paleon can credit
  // the partner who introduced the company. A newer link replaces an older one here; the
  // server still credits the first valid introduction.
  var REF_KEY = "pt_corp_ref", REF_DAYS = 90, REF_RE = /^PCR[2-9A-HJKMNP-Z]{6}$/;
  try {
    var refParam = (new URLSearchParams(location.search).get("ref") || "").trim().toUpperCase();
    if (REF_RE.test(refParam)) {
      localStorage.setItem(REF_KEY, JSON.stringify({ code: refParam, at: Date.now() }));
      document.cookie = REF_KEY + "=" + refParam + "; Max-Age=" + REF_DAYS * 86400 + "; Path=/; SameSite=Lax" + (location.protocol === "https:" ? "; Secure" : "");
    }
  } catch (e) { /* storage blocked: attribution falls back to the introduction form */ }
  window.ptCorporateRef = function () {
    try {
      var saved = JSON.parse(localStorage.getItem(REF_KEY) || "null");
      if (saved && REF_RE.test(saved.code) && Date.now() - saved.at < REF_DAYS * 86400000) return saved.code;
    } catch (e) { /* ignore */ }
    var m = document.cookie.match(/(?:^|; )pt_corp_ref=([A-Z0-9]+)/);
    return m && REF_RE.test(m[1]) ? m[1] : null;
  };
  var form = document.getElementById("caForm");
  if (!form) return;
  var submit = document.getElementById("caSubmit");
  var errorBox = document.getElementById("caError");
  var thanks = document.getElementById("caThanks");
  var programme = form.getAttribute("data-programme") || "ai-workflow";

  // Every CTA scrolls to the form (href #enquiry) and sets what the visitor wants
  // (2026-11-13): a proposal, a January 2027 company onboarding slot, or the free self-paced
  // leadership preview. The form's note and button change to match; the intent is sent with the lead.
  var intentInput = form.querySelector('[name="intent"]');
  var intentNote = document.getElementById("caIntent");
  var INTENTS = {
    proposal: { note: "", button: submit.getAttribute("data-default") || submit.textContent },
    reserve: { note: "", button: "Reserve our onboarding slot" },
    consultation: { note: "Tell us a little about your teams and we will arrange a short call with a training specialist.", button: "Ask for a call" },
  };
  // The places left come from the button that was clicked (data-places; one count shared by all programmes).
  function setIntent(name, places) {
    var it = INTENTS[name] || INTENTS.proposal;
    if (name === "reserve") {
      it.note = "Reserve a January 2027 company onboarding slot" + (places ? " (" + places + (places === "1" ? " slot" : " slots") + " left)" : "") + ". Each slot covers portal setup, your staff sign-up link and a manager login for one organisation. Tell us your organisation and headcount and we will confirm within one working day.";
    }
    var hasOption = intentInput.querySelector && intentInput.querySelector('option[value="' + name + '"]');
    intentInput.value = INTENTS[name] && (hasOption || !intentInput.querySelector) ? name : "proposal";
    intentNote.textContent = it.note;
    intentNote.hidden = !it.note;
    submit.textContent = it.button;
  }
  // The visitor can also change the enquiry type on the form itself.
  intentInput.addEventListener("change", function () {
    var slot = document.querySelector("[data-places]");
    setIntent(intentInput.value, slot ? slot.getAttribute("data-places") : null);
  });
  document.querySelectorAll("[data-intent]").forEach(function (el) {
    el.addEventListener("click", function () {
      setIntent(el.getAttribute("data-intent"), el.getAttribute("data-places"));
      if (window.ptTrack) window.ptTrack("corporate_cta_click", { intent: el.getAttribute("data-intent"), programme: programme, country: form.getAttribute("data-country") });
    });
  });
  document.querySelectorAll("[data-call-cta], [data-pilot-cta]").forEach(function (el) {
    el.addEventListener("click", function () {
      if (window.ptTrack) window.ptTrack("corporate_cta_click", { intent: el.hasAttribute("data-call-cta") ? "call" : "pilot", programme: programme, country: form.getAttribute("data-country") });
    });
  });

  function showError(msg) {
    errorBox.textContent = msg;
    errorBox.hidden = false;
  }

  var hc = window.PaleonHumanCheck ? window.PaleonHumanCheck.mount(form, submit) : null;
  form.addEventListener("submit", function (e) {
    e.preventDefault();
    errorBox.hidden = true;
    if (!form.checkValidity()) {
      var bad = form.querySelector(":invalid");
      if (bad && bad.name === "consent") showError("Please tick the box so we can reply to your enquiry.");
      else showError("Please fill in the required fields.");
      if (bad) bad.focus();
      return;
    }
    var fd = new FormData(form);
    var body = { consent: true, updates: fd.get("updates") === "on", page: location.pathname, programme: programme };
    ["name", "jobTitle", "organisation", "country", "email", "phone", "employees", "department", "requirement", "delivery", "message", "intent", "website"].forEach(function (k) {
      var v = fd.get(k);
      if (typeof v === "string" && v.trim() !== "") body[k] = v.trim();
    });
    var ref = window.ptCorporateRef && window.ptCorporateRef();
    if (ref) body.referralCode = ref;
    if (hc) hc.addTo(body);
    submit.disabled = true;
    fetch("/api/leads/corporate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    })
      .then(function (res) {
        if (!res.ok && hc) { var hcMsg = hc.failed(res.status); if (hcMsg) throw { userMessage: hcMsg }; }
        if (!res.ok) throw { userMessage: res.status === 429 ? "Too many attempts. Please try again in a few minutes." : "Please check your details and try again." };
        form.hidden = true;
        thanks.hidden = false;
        thanks.focus();
        if (window.ptTrack) window.ptTrack("generate_lead", { form: "corporate_" + programme.replace(/-/g, "_"), lead_type: "corporate", programme: programme, country: body.country, intent: body.intent, page_path: location.pathname });
      })
      .catch(function (err) {
        showError((err && err.userMessage) || "Something went wrong. Please email corporate@paleontraining.com.");
      })
      .then(function () { submit.disabled = false; });
  });
})();
