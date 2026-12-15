import { Router } from "express";
import { COUNTRIES, COUNTRY_CODES, isLive, isStudentCountryCode } from "../constants/countries";
import { WORLD_COUNTRIES } from "../constants/worldCountries";

export const countriesRouter = Router();

// Public: the countries the register page offers, plus a best guess at the visitor's
// own. The guess comes from Cloudflare's CF-IPCountry header (paleontraining.com is
// behind Cloudflare); it's null when the header is missing (local dev) or the visitor is
// somewhere the register page doesn't list, and the page then defaults to Nigeria.
// Order (2026-12-15): the four markets, then English-speaking Africa, then the rest of
// the world. `group` lets the page head each part of the list.
countriesRouter.get("/", (req, res) => {
  const header = req.get("cf-ipcountry")?.toUpperCase();
  res.json({
    detected: isStudentCountryCode(header) ? header : null,
    // The register page only needs the form fields, not each country's homepage config.
    countries: [
      ...COUNTRY_CODES.map((code) => {
        const { site: _site, ...country } = COUNTRIES[code];
        return { ...country, live: isLive(code), group: "markets" };
      }),
      ...WORLD_COUNTRIES.map((c) => ({ ...c, currencyName: "US dollars", live: true })),
    ],
  });
});
