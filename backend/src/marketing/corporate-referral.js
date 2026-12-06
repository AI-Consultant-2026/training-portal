// Corporate Training Referral Programme page (2026-12-06): the illustrative commission
// calculator. Mirrors the rules on the server: 5% company discount for 21+ employees, 10%
// commission on the amount paid. External file because the site's CSP blocks inline scripts.
(function () {
  "use strict";
  var form = document.getElementById("refCalc");
  if (!form) return;
  var DISCOUNT_MIN = 21, DISCOUNT = 0.05, RATE = 0.1;
  var SYMBOL = { NGN: "₦", GHS: "GH₵", KES: "KSh ", ZAR: "R", GBP: "£" };
  var el = function (id) { return document.getElementById(id); };
  function money(cur, n) {
    return SYMBOL[cur] + n.toLocaleString("en-GB", { minimumFractionDigits: 0, maximumFractionDigits: cur === "GBP" ? 2 : 0 });
  }
  function update() {
    var n = Math.max(0, Math.floor(Number(el("rc-employees").value) || 0));
    var cost = Math.max(0, Number(el("rc-cost").value) || 0);
    var cur = el("rc-currency").value;
    var gross = n * cost;
    var hasDiscount = n >= DISCOUNT_MIN;
    var disc = hasDiscount ? gross * DISCOUNT : 0;
    var net = gross - disc;
    el("rc-gross").textContent = money(cur, gross);
    el("rc-disc-label").textContent = hasDiscount ? "Company discount (5%, 21+ employees)" : "Company discount (none for 20 or fewer)";
    el("rc-disc").textContent = disc ? "−" + money(cur, disc) : money(cur, 0);
    el("rc-net").textContent = money(cur, net);
    el("rc-comm").textContent = money(cur, Math.round(net * RATE * 100) / 100);
  }
  form.addEventListener("input", update);
  form.addEventListener("change", update);
  form.addEventListener("submit", function (e) { e.preventDefault(); });
  update();
})();
