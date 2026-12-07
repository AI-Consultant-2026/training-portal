import * as Sentry from "@sentry/node";
import compression from "compression";
import cookieParser from "cookie-parser";
import cors from "cors";
import express from "express";
import fs from "fs";
import helmet from "helmet";
import { getPublicCoursePreview } from "./services/course.service";
import { renderPreviewPage } from "./services/previewPage.service";
import morgan from "morgan";
import path from "path";
import { config } from "./config";
import { formatRewardMoney, REFEREE_REWARD_NGN, REFERRER_REWARD_NGN, rewardsForCountry } from "./constants/referral";
import { errorHandler } from "./middleware/errorHandler";
import { notFound } from "./middleware/notFound";
import { apiRouter } from "./routes";
import { shareLinksRouter } from "./routes/shareLinks.routes";
import { User } from "./models";
import { normaliseCode } from "./services/referral.service";
import { COUNTRIES, HOMEPAGE_COURSES, MARKET_ORDER, depositLabel, isCountryCode } from "./constants/countries";
import { renderCountryAmbassadors } from "./views/countryAmbassadors";
import { renderCountryCourse } from "./views/countryCourse";
import { COUNTRY_COOKIE, renderCountryHome } from "./views/countryHome";
import { CORPORATE_HUB_PATH, corporateAiPath, renderCorporateAiWorkflow, renderCorporateHub } from "./views/corporateAiWorkflow";
import { PARTNER_PACK_DIR, PARTNER_PACK_PATH, isPartnerPackFile } from "./emails/partnerPack";
import { renderCorporateCheckoutComplete } from "./views/corporateCheckout";
import * as corporateOrderService from "./services/corporateOrder.service";
import { PROMOTION_AI_PATH, renderPromotionAiWorkflow } from "./views/promotionAiWorkflow";
import { cyberSecurePath, renderCyberSecure } from "./views/corporateCyberSecure";
import { cyberLandingPath, renderCyberLanding } from "./views/cybersecureLanding";
import { aiLandingPath, renderAiLanding } from "./views/aiWorkflowLanding";
import { accLandingPath, renderAccLanding } from "./views/acceleratorLanding";
import { renderSector, renderSectorsIndex, SECTORS_PATH } from "./views/corporateSectors";
import { renderPreviewModule, renderPreviewSignup } from "./views/corporatePreview";
import { ONLINE_STAFF_TRAINING_PATH, renderOnlineStaffTraining } from "./views/onlineStaffTraining";
import { PREVIEW_PATH } from "./views/corporateOffers";
import { PREVIEW_PROGRAMMES, isValidPreviewToken } from "./services/corporatePreview.service";
import { BROCHURE_BASE, BUSINESS_CASE_BASE, HOW_IT_WORKS_PDF_BASE, parseHowItWorksSlug, parsePdfSlug } from "./views/corporateOffers";
import {
  SAMPLE_ATTENDANCE_PATH,
  SAMPLE_CERTIFICATE_PATH,
  streamSampleAttendance,
  streamSampleCertificate,
} from "./services/corporateSamples.service";
import { streamBrochurePdf, streamBusinessCasePdf, streamHowItWorksPdf } from "./services/corporateBrochure.service";
import { acceleratorPath, renderAccelerator } from "./views/corporateAccelerator";
import { countryCorporatePath } from "./views/corporateLocal";
import { COUNTRY_CORPORATE_CODES, renderCountryCorporate } from "./views/countryCorporate";
import { renderCountryUniversities, universitiesPath } from "./views/countryUniversities";
import { careersResourcesPath, renderCountryCareersResources } from "./views/countryCareersResources";
import { getGroupDiscountTiers } from "./services/universityPricing.service";
import {
  AI_POLICY_PATH,
  BOARD_BRIEFING_PATH,
  READINESS_PATH,
  renderAiPolicyTemplate,
  renderBoardCyberBriefing,
  renderReadinessCheck,
} from "./views/directorResources";
import { GUIDES_PATH, renderGuide, renderGuidesHub } from "./views/corporateGuides";
import { flagSvg } from "./views/flags";
import * as paymentsController from "./controllers/payments.controller";

export function createApp() {
  const app = express();

  // Render (and most PaaS deploys) sit in front of this app as a single reverse proxy
  // hop. Without this, Express's req.ip resolves to the proxy's own address for every
  // request, which silently turns the per-IP auth rate limiter below into one shared
  // limit across every real user on the site instead of a per-user one.
  app.set("trust proxy", 1);

  // Default CSP blocks framing/scripting anything outside this origin, which silently
  // broke every embedded lesson video: youtube.com/iframe_api (loaded via a <script>
  // tag for CheckpointVideoPlayer) and the youtube.com/embed/... iframe itself (both
  // the checkpoint player and the plain fallback embed) were being blocked by
  // script-src/frame-src 'self' with no console-visible error on our own domain --
  // only reproducible by actually loading a lesson video in a browser against the
  // deployed app, since local dev serves the frontend through Vite instead of this
  // Express app and never applies this CSP at all.
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          ...helmet.contentSecurityPolicy.getDefaultDirectives(),
          "frame-src": ["'self'", "https://www.youtube.com"],
          // googletagmanager.com / google-analytics.com: GA4 via /analytics.js (only
          // loaded once GA4_MEASUREMENT_ID is set). connect.facebook.net / facebook.com: the
          // Meta Pixel, same file, only once META_PIXEL_ID is set and the visitor accepts.
          // connect-src and img-src aren't in helmet's defaults (they fall back to
          // default-src 'self'), so they're listed here.
          "script-src": [
            "'self'",
            "https://www.youtube.com",
            "https://www.googletagmanager.com",
            "https://connect.facebook.net",
          ],
          "connect-src": [
            "'self'",
            "https://*.google-analytics.com",
            "https://*.analytics.google.com",
            "https://*.googletagmanager.com",
            "https://www.facebook.com",
            "https://connect.facebook.net",
            // Sentry browser error reports (frontend/src/instrument.ts, only active once
            // VITE_SENTRY_DSN is set). US-region DSNs use *.ingest.sentry.io, EU-region
            // ones *.ingest.de.sentry.io.
            "https://*.ingest.sentry.io",
            "https://*.ingest.de.sentry.io",
          ],
          "img-src": [
            "'self'",
            "data:",
            "https://*.google-analytics.com",
            "https://*.googletagmanager.com",
            "https://www.facebook.com",
          ],
          // blob: lets /refer/me play an ambassador's personalised video, which the page
          // fetches with their login and plays from memory (ShareKit.tsx). Without it
          // media-src falls back to default-src 'self' and the player stays blank.
          "media-src": ["'self'", "blob:"],
        },
      },
      // helmet's default is "no-referrer", which strips the Referer header from the
      // page's requests -- including the embedded YouTube player's. YouTube's embed
      // policy requires a referrer to identify the embedding site, and rejects
      // referrer-less embeds with onError code 153 ("video player configuration error"),
      // which phones hit far more than desktop (the lesson/intro videos fell back to
      // "This video can't be played here" on mobile only). This sends only our own
      // origin, cross-origin, and nothing at all on downgrades.
      referrerPolicy: { policy: "strict-origin-when-cross-origin" },
    }),
  );
  // Our public /images/ files appear in emails (campaigns, signatures). helmet's
  // Cross-Origin-Resource-Policy: same-origin makes browser-based webmail such as
  // Roundcube refuse to display them, so this folder alone allows cross-origin use.
  app.use("/images", (_req, res, next) => {
    res.set("Cross-Origin-Resource-Policy", "cross-origin");
    next();
  });
  // gzip/brotli for the text-heavy marketing HTML/CSS/JS below (fonts are already
  // compressed woff2 and get skipped automatically based on content-type).
  app.use(compression());
  app.use(cors({ origin: config.corsOrigin, credentials: true }));
  // Paystack's webhook needs the raw body to check its signature, so it's registered before
  // express.json() parses (and discards) the original bytes. Server-to-server: no auth/CORS.
  app.post(
    "/api/payments/paystack/webhook",
    express.raw({ type: "*/*", limit: "1mb" }),
    paymentsController.paystackWebhook,
  );
  app.use(express.json());
  app.use(cookieParser());

  if (config.nodeEnv !== "test") {
    app.use(morgan(config.nodeEnv === "development" ? "dev" : "combined"));
  }

  app.use("/api", apiRouter);

  // SEO crawl directives + sitemap for the public marketing pages below. Static files
  // (not routes under /api) so search engines can fetch them without auth.
  app.get("/robots.txt", (req, res) => {
    res.type("text/plain").sendFile(path.join(__dirname, "marketing", "robots.txt"));
  });
  // llms.txt (2026-11-10): a plain-text map of the site for AI answer engines (ChatGPT,
  // Perplexity, Claude): the corporate programmes, country pages, director tools and guides.
  app.get("/llms.txt", (req, res) => {
    res.set("Cache-Control", "public, max-age=86400");
    res.type("text/plain").sendFile(path.join(__dirname, "marketing", "llms.txt"));
  });
  app.get("/sitemap.xml", (req, res) => {
    res.type("application/xml").sendFile(path.join(__dirname, "marketing", "sitemap.xml"));
  });
  // Duplicated at frontend/public/favicon.svg for the SPA build (Vite copies that dir
  // verbatim into dist, which becomes ./public below in production). Routed explicitly
  // here too so the marketing pages get a favicon in local dev as well, where ./public
  // doesn't exist yet -- same reasoning as welcome.js et al. below.
  app.get("/favicon.svg", (req, res) => {
    res.type("image/svg+xml").sendFile(path.join(__dirname, "marketing", "favicon.svg"));
  });
  // Site search widget (shared CSS/JS + generated index, loaded on every public
  // marketing page). The index is built from the same pages listed in sitemap.xml
  // plus /terms and /privacy -- see content-drafts/ for the generation script.
  app.get("/search-widget.css", (req, res) => {
    res.type("text/css").sendFile(path.join(__dirname, "marketing", "search-widget.css"));
  });
  app.get("/search.js", (req, res) => {
    res.type("application/javascript").sendFile(path.join(__dirname, "marketing", "search.js"));
  });
  // Floating "Chat with Paleon on WhatsApp" button, same shared-asset pattern as search.
  app.get("/whatsapp-float.css", (req, res) => {
    res.type("text/css").sendFile(path.join(__dirname, "marketing", "whatsapp-float.css"));
  });
  app.get("/refer-posts.js", (req, res) => {
    res.type("application/javascript").sendFile(path.join(__dirname, "marketing", "refer-posts.js"));
  });
  app.get("/zoom-countdown.js", (req, res) => {
    res.type("application/javascript").sendFile(path.join(__dirname, "marketing", "zoom-countdown.js"));
  });
  app.get("/whatsapp-float.js", (req, res) => {
    res.type("application/javascript").sendFile(path.join(__dirname, "marketing", "whatsapp-float.js"));
  });
  // "Send this email with..." chooser (Gmail / Outlook / Yahoo / email app / copy) for
  // mailto: links, which do nothing on computers with no mail app set up.
  app.get("/email-links.js", (req, res) => {
    res.type("application/javascript").sendFile(path.join(__dirname, "marketing", "email-links.js"));
  });
  app.get("/search-index.json", (req, res) => {
    res.type("application/json").sendFile(path.join(__dirname, "marketing", "search-index.json"));
  });

  // Country homepages (2026-10-30), rendered from constants/countries.ts by
  // views/countryHome.ts: /ng, /za, /ke and /gh, plus the hub at "/" (the same page with
  // the country picker, showing the visitor's remembered country or Nigeria). Never
  // redirects by IP: the CDN's country header only drives a dismissible "Looks like you're
  // in ..." banner. Every other existing path stays Nigerian, so old links keep working;
  // /welcome (the previous homepage) moves permanently to /ng, query string and all.
  const visitorCountry = (req: express.Request) => {
    const header = req.get("cf-ipcountry")?.toUpperCase();
    return isCountryCode(header) ? header : null;
  };
  const chosenCountry = (req: express.Request) => {
    const cookie = String(req.cookies?.[COUNTRY_COOKIE] ?? "").toUpperCase();
    return isCountryCode(cookie) ? cookie : null;
  };
  const sendCountryPage = (res: express.Response, html: string) => {
    // Varies by visitor (banner, remembered country), so no shared caching.
    res.set("Cache-Control", "private, no-cache");
    res.vary("Cookie");
    res.vary("CF-IPCountry");
    res.type("html").send(html);
  };
  // "/" is the corporate training homepage since 2026-11-08 (CORPORATE_HUB_PATH, below);
  // the learner homepages stay at /ng, /za, /ke and /gh.
  for (const code of MARKET_ORDER) {
    const { path: folder } = COUNTRIES[code].site;
    app.get(folder, (req, res) => {
      sendCountryPage(
        res,
        renderCountryHome({ country: code, hub: false, detected: visitorCountry(req), chosen: chosenCountry(req) }),
      );
    });
    if (code === "NG") continue;
    // The course pages in the country's currency, with local context (2026-10-30).
    // Nigeria's are the static /<course>-course pages.
    for (const slug of HOMEPAGE_COURSES) {
      app.get(`${folder}/${slug}-course`, (req, res) => {
        res.type("html").send(renderCountryCourse(code, slug));
      });
    }
    // The full ambassador programme page, in the country's currency (2026-10-30).
    app.get(`${folder}/ambassadors`, (req, res) => {
      res.type("html").send(renderCountryAmbassadors(code));
    });
  }
  // Free resources for university careers offices and student bodies (2026-11-17):
  // /ng, /za, /ke and /gh/careers-office-resources.
  for (const code of MARKET_ORDER) {
    app.get(careersResourcesPath(code), (req, res) => {
      res.type("html").send(renderCountryCareersResources(code));
    });
  }
  // Universities buy places for their students (2026-11-15): /ng, /za, /ke and
  // /gh/universities, priced with the group discount tiers set in /admin.
  for (const code of MARKET_ORDER) {
    app.get(universitiesPath(code), async (req, res, next) => {
      try {
        res.set("Cache-Control", "no-cache");
        res.type("html").send(renderCountryUniversities(code, await getGroupDiscountTiers()));
      } catch (err) {
        next(err);
      }
    });
  }
  // The AI Workflow Productivity corporate pages, one per country (2026-11-02):
  // /ng, /za, /gh and /ke/corporate-training/ai-workflow-productivity.
  for (const code of MARKET_ORDER) {
    app.get(corporateAiPath(code), (req, res) => {
      res.type("html").send(renderCorporateAiWorkflow(code));
    });
  }
  // The CyberSecure Workforce corporate pages, one per country (2026-11-02):
  // /ng, /za, /gh and /ke/corporate-training/cybersecure-workforce.
  for (const code of MARKET_ORDER) {
    app.get(cyberSecurePath(code), (req, res) => {
      res.type("html").send(renderCyberSecure(code));
    });
  }
  // AI Workflow Productivity landing pages for buyers, one per country (2026-11-23):
  // /ng, /za, /gh and /ke/ai-workflow-productivity.
  for (const code of MARKET_ORDER) {
    app.get(aiLandingPath(code), (req, res) => {
      res.type("html").send(renderAiLanding(code));
    });
  }
  // AI + Cybersecurity Professional Accelerator landing pages for buyers, one per country
  // (2026-11-23): /ng, /za, /gh and /ke/ai-cybersecurity-accelerator.
  for (const code of MARKET_ORDER) {
    app.get(accLandingPath(code), (req, res) => {
      res.type("html").send(renderAccLanding(code));
    });
  }
  // CyberSecure Workforce landing pages for buyers, one per country (2026-11-23):
  // /ng, /za, /gh and /ke/cybersecure-workforce.
  for (const code of MARKET_ORDER) {
    app.get(cyberLandingPath(code), (req, res) => {
      res.type("html").send(renderCyberLanding(code));
    });
  }
  // The AI + Cybersecurity Professional Accelerator corporate pages, one per country (2026-11-02):
  // /ng, /za, /gh and /ke/corporate-training/ai-cybersecurity-professional-accelerator.
  for (const code of MARKET_ORDER) {
    app.get(acceleratorPath(code), (req, res) => {
      res.type("html").send(renderAccelerator(code));
    });
  }
  // The corporate training pages for each country: /za, /ke and /gh/corporate-training
  // (2026-11-08) and /ng/corporate-training (2026-11-09, replacing the static
  // /corporate-training-nigeria, which 301s below).
  for (const code of COUNTRY_CORPORATE_CODES) {
    app.get(countryCorporatePath(code), (req, res) => {
      res.type("html").send(renderCountryCorporate(code));
    });
  }
  // The corporate training hub linking them (2026-11-02), the homepage since 2026-11-08.
  // Its old address redirects here, keeping ?country=.
  app.get("/corporate-training", (req, res) => {
    const query = req.originalUrl.indexOf("?");
    res.redirect(301, query === -1 ? "/" : "/" + req.originalUrl.slice(query));
  });
  // The corporate sector pages (2026-11-13): an index and one page per sector, for all four
  // countries (?country= or the remembered country sets prices and the data protection law).
  // Free leadership preview (2026-11-13): one-step sign-up, then module 1 of each programme
  // behind the signed link the sign-up returns.
  // Online staff training for companies (2026-11-14, SEO for company managers and HR).
  app.get(ONLINE_STAFF_TRAINING_PATH, (req, res) => {
    res.set("Cache-Control", "private, no-cache");
    res.vary("Cookie");
    res.type("html").send(renderOnlineStaffTraining(chosenCountry(req)));
  });
  app.get(PREVIEW_PATH, (req, res) => {
    const asked = String(req.query.country ?? "").toUpperCase();
    const prog = String(req.query.programme ?? "");
    res.set("Cache-Control", "private, no-cache");
    res.vary("Cookie");
    res.type("html").send(
      renderPreviewSignup(
        isCountryCode(asked) ? asked : null,
        (PREVIEW_PROGRAMMES as string[]).includes(prog) ? (prog as (typeof PREVIEW_PROGRAMMES)[number]) : null,
        chosenCountry(req),
      ),
    );
  });
  app.get(`${PREVIEW_PATH}/:programme`, (req, res, next) => {
    const prog = req.params.programme;
    if (!(PREVIEW_PROGRAMMES as string[]).includes(prog)) return next();
    const token = typeof req.query.t === "string" ? req.query.t : "";
    const valid = isValidPreviewToken(token);
    res.set("Cache-Control", "private, no-store");
    res.set("X-Robots-Tag", "noindex");
    res.status(valid ? 200 : 403).type("html").send(
      renderPreviewModule(prog as (typeof PREVIEW_PROGRAMMES)[number], valid ? token : null, chosenCountry(req)),
    );
  });
  app.get("/corporate-preview.js", (req, res) => {
    res.type("application/javascript").sendFile(path.join(__dirname, "marketing", "corporate-preview.js"));
  });
  app.get(SECTORS_PATH, (req, res) => {
    const asked = String(req.query.country ?? "").toUpperCase();
    res.set("Cache-Control", "private, no-cache");
    res.vary("Cookie");
    res.type("html").send(renderSectorsIndex(isCountryCode(asked) ? asked : null, chosenCountry(req)));
  });
  app.get(`${SECTORS_PATH}/:slug`, (req, res, next) => {
    const asked = String(req.query.country ?? "").toUpperCase();
    const html = renderSector(req.params.slug, isCountryCode(asked) ? asked : null, chosenCountry(req));
    if (!html) return next();
    res.set("Cache-Control", "private, no-cache");
    res.vary("Cookie");
    res.type("html").send(html);
  });
  // The PDFs a corporate buyer can forward for sign-off (2026-11-13): a brochure and a
  // one-page business case per programme and country, built from the live price table.
  const sendCorporatePdf =
    (stream: typeof streamBrochurePdf, kind: string) => (req: express.Request, res: express.Response, next: express.NextFunction) => {
      const parsed = parsePdfSlug(req.params.slug);
      if (!parsed) return next();
      res.set("Cache-Control", "public, max-age=3600");
      res.type("application/pdf");
      res.set("Content-Disposition", `inline; filename="paleon-${kind}-${req.params.slug}.pdf"`);
      stream(parsed.programme, parsed.code, res);
    };
  app.get(`${BROCHURE_BASE}/:slug([a-z-]+)\\.pdf`, sendCorporatePdf(streamBrochurePdf, "brochure"));
  app.get(`${BUSINESS_CASE_BASE}/:slug([a-z-]+)\\.pdf`, sendCorporatePdf(streamBusinessCasePdf, "business-case"));
  // How the company portal works, one page per country (owner, 2026-11-14).
  app.get(`${HOW_IT_WORKS_PDF_BASE}-:cc([a-z]{2})\\.pdf`, (req, res, next) => {
    const code = parseHowItWorksSlug(req.params.cc);
    if (!code) return next();
    res.set("Cache-Control", "public, max-age=3600");
    res.type("application/pdf");
    res.set("Content-Disposition", `inline; filename="paleon-how-the-company-portal-works-${req.params.cc}.pdf"`);
    streamHowItWorksPdf(code, res);
  });
  // Example certificate and attendance record, watermarked SAMPLE (2026-11-13).
  for (const [path, stream, name] of [
    [SAMPLE_CERTIFICATE_PATH, streamSampleCertificate, "paleon-sample-certificate.pdf"],
    [SAMPLE_ATTENDANCE_PATH, streamSampleAttendance, "paleon-sample-attendance-record.pdf"],
  ] as const) {
    app.get(path, (_req, res) => {
      res.set("Cache-Control", "public, max-age=3600");
      res.type("application/pdf");
      res.set("Content-Disposition", `inline; filename="${name}"`);
      stream(res);
    });
  }
  // Where Flutterwave returns a company after buying learner places (2026-11-12). The
  // payment is checked with Flutterwave here too, in case the webhook is late.
  app.get("/corporate-checkout/complete", async (req, res, next) => {
    try {
      const result = await corporateOrderService.handleCheckoutReturn(req.query);
      res.set("Cache-Control", "no-store");
      res.type("html").send(renderCorporateCheckoutComplete(result));
    } catch (err) {
      next(err);
    }
  });
  // The same for university places (2026-11-15), worded for students.
  app.get("/university-checkout/complete", async (req, res, next) => {
    try {
      const result = await corporateOrderService.handleCheckoutReturn(req.query);
      res.set("Cache-Control", "no-store");
      res.type("html").send(renderCorporateCheckoutComplete(result, true));
    } catch (err) {
      next(err);
    }
  });
  app.get(CORPORATE_HUB_PATH, (req, res) => {
    const asked = String(req.query.country ?? "").toUpperCase();
    res.set("Cache-Control", "private, no-cache");
    res.vary("Cookie");
    res.vary("CF-IPCountry");
    res.type("html").send(renderCorporateHub(isCountryCode(asked) ? asked : null, chosenCountry(req), visitorCountry(req)));
  });
  // AI Workflow programme promotion page with the programme video (2026-11-07), linked
  // from the hub. Express routing is case-insensitive, so the lowercase URL works too.
  app.get(PROMOTION_AI_PATH, (req, res) => {
    res.type("html").send(renderPromotionAiWorkflow());
  });
  // Free resources for directors (2026-11-08): the readiness check keeps ?country= (or the
  // remembered country) for its programme links and form; the two articles are general.
  app.get(READINESS_PATH, (req, res) => {
    const asked = String(req.query.country ?? "").toUpperCase();
    res.set("Cache-Control", "private, no-cache");
    res.vary("Cookie");
    res.type("html").send(renderReadinessCheck(isCountryCode(asked) ? asked : null, chosenCountry(req)));
  });
  app.get(AI_POLICY_PATH, (req, res) => {
    res.set("Cache-Control", "private, no-cache");
    res.vary("Cookie");
    res.type("html").send(renderAiPolicyTemplate(chosenCountry(req)));
  });
  app.get(BOARD_BRIEFING_PATH, (req, res) => {
    res.set("Cache-Control", "private, no-cache");
    res.vary("Cookie");
    res.type("html").send(renderBoardCyberBriefing(chosenCountry(req)));
  });
  // Corporate guides (2026-11-09): the hub and one article per guide.
  app.get(GUIDES_PATH, (req, res) => {
    res.set("Cache-Control", "private, no-cache");
    res.vary("Cookie");
    res.type("html").send(renderGuidesHub(chosenCountry(req)));
  });
  app.get(`${GUIDES_PATH}/:slug`, (req, res, next) => {
    const html = renderGuide(req.params.slug, chosenCountry(req));
    if (!html) return next();
    res.set("Cache-Control", "private, no-cache");
    res.vary("Cookie");
    res.type("html").send(html);
  });
  app.get("/readiness-check.js", (req, res) => {
    res.type("application/javascript").sendFile(path.join(__dirname, "marketing", "readiness-check.js"));
  });
  app.get("/corporate-ai.css", (req, res) => {
    res.type("text/css").sendFile(path.join(__dirname, "marketing", "corporate-ai.css"));
  });
  app.get("/corporate-ai.js", (req, res) => {
    res.type("application/javascript").sendFile(path.join(__dirname, "marketing", "corporate-ai.js"));
  });
  app.get("/corporate-buy.js", (req, res) => {
    res.type("application/javascript").sendFile(path.join(__dirname, "marketing", "corporate-buy.js"));
  });
  // Paleon Training YouTube videos (2026-12-06): click-to-play facade and the channel's own
  // thumbnails (named by video ID, so the pattern allows capitals and underscores).
  app.get("/youtube.css", (req, res) => {
    res.type("text/css").sendFile(path.join(__dirname, "marketing", "youtube.css"));
  });
  app.get("/youtube.js", (req, res) => {
    res.type("application/javascript").sendFile(path.join(__dirname, "marketing", "youtube.js"));
  });
  app.get("/images/youtube/:file([A-Za-z0-9_-]+\\.jpg)", (req, res) => {
    res.set("Cache-Control", "public, max-age=86400");
    res.type("image/jpeg").sendFile(path.join(__dirname, "marketing", "images", "youtube", req.params.file));
  });
  // University places (2026-11-15).
  app.get("/university-buy.js", (req, res) => {
    res.type("application/javascript").sendFile(path.join(__dirname, "marketing", "university-buy.js"));
  });
  app.get("/universities.css", (req, res) => {
    res.type("text/css").sendFile(path.join(__dirname, "marketing", "universities.css"));
  });
  // Their photos. The pattern keeps this from serving anything outside that folder.
  app.get("/images/corporate-ai/:file([a-z0-9-]+\\.jpg)", (req, res) => {
    res.set("Cache-Control", "public, max-age=86400");
    res.type("image/jpeg").sendFile(path.join(__dirname, "marketing", "images", "corporate-ai", req.params.file));
  });
  // The Accelerator photos, same rule.
  app.get("/images/accelerator/:file([a-z0-9-]+\\.jpg)", (req, res) => {
    res.set("Cache-Control", "public, max-age=86400");
    res.type("image/jpeg").sendFile(path.join(__dirname, "marketing", "images", "accelerator", req.params.file));
  });
  // The CyberSecure Workforce photos, same rule.
  app.get("/images/cybersecure/:file([a-z0-9-]+\\.jpg)", (req, res) => {
    res.set("Cache-Control", "public, max-age=86400");
    res.type("image/jpeg").sendFile(path.join(__dirname, "marketing", "images", "cybersecure", req.params.file));
  });
  // Trainer headshots (2026-11-09), same rule.
  app.get("/images/team/:file([a-z0-9-]+\\.jpg)", (req, res) => {
    res.set("Cache-Control", "public, max-age=86400");
    res.type("image/jpeg").sendFile(path.join(__dirname, "marketing", "images", "team", req.params.file));
  });
  const permanentRedirect = (to: string) => (req: express.Request, res: express.Response) => {
    const query = req.originalUrl.indexOf("?");
    res.redirect(301, query === -1 ? to : to + req.originalUrl.slice(query));
  };
  // Nigeria's ambassador programme page moved to /ng/ambassadors like the other countries (2026-10-31).
  app.get("/ambassadors", permanentRedirect("/ng/ambassadors"));
  app.get("/welcome", permanentRedirect("/ng"));
  // The one-day-old country landing pages (2026-10-29) became the country homepages.
  app.get("/ghana", permanentRedirect("/gh"));
  app.get("/kenya", permanentRedirect("/ke"));
  app.get("/south-africa", permanentRedirect("/za"));
  app.get("/country-home.css", (req, res) => {
    res.type("text/css").sendFile(path.join(__dirname, "marketing", "country-home.css"));
  });
  app.get("/country-home.js", (req, res) => {
    res.type("application/javascript").sendFile(path.join(__dirname, "marketing", "country-home.js"));
  });
  // Shared by every marketing page's inline @font-face rules (same two font files,
  // byte-for-byte) -- extracted out of the HTML so browsers cache them once across
  // pages instead of re-downloading ~80KB of base64 on every single page load.
  app.get("/fonts/:file(source-serif-4-variable.woff2|source-sans-3-variable.woff2)", (req, res) => {
    res.set("Cache-Control", "public, max-age=31536000, immutable");
    res.type("font/woff2").sendFile(path.join(__dirname, "marketing", "fonts", req.params.file));
  });
  app.get("/executive-training", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "executive-training.html"));
  });
  app.get("/executive-training.js", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "executive-training.js"));
  });
  // Partner-facing explainer of the enrolment/payment/access pipeline -- static, no
  // form, so unlike the pages above it needs no companion .js file.
  app.get("/trainingportalprocess", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "trainingportalprocess.html"));
  });
  // Corporate B2B sales proposal (sector bundles, seat pricing, ITF levy-reimbursement
  // case, wider business-case section) -- same "public but unlisted" pattern as
  // /financing below: robots noindex, no nav link, not in sitemap.xml, reachable only
  // by anyone sent the direct URL. Static, no companion .js file.
  app.get("/paleon-training-proposal", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "paleon-training-proposal.html"));
  });
  // Investment case for the founding partners' funding round -- public but unlisted
  // (no nav link, robots noindex) and not linked from any other page; static, no
  // companion .js file, same as trainingportalprocess above.
  app.get("/financing", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "financing.html"));
  });
  // Founding-team responsibility breakdown (Ken/Edmond/Chuks, by function and
  // sector) -- same "public but unlisted" pattern as /financing above: contains
  // real names, robots noindex, no nav link, not in sitemap.xml.
  app.get("/management-roles", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "management-roles.html"));
  });
  // Individual sector-partner proposals (Kayode Akiode / Oil & Gas, Chukwuka Ugha /
  // Banking) -- same "public but unlisted" pattern as /financing above: real names,
  // robots noindex, no nav link, not in sitemap.xml, reachable only via direct URL.
  app.get("/KAkiode-proposal", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "KAkiode-proposal.html"));
  });
  app.get("/CUgha-proposal", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "CUgha-proposal.html"));
  });
  // Delta State Government proposal (Graduate Digital Skills Employability Programme)
  // -- same unlisted pattern: robots noindex, no nav link, not in sitemap.xml.
  app.get("/DSG-Proposal", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "DSG-Proposal.html"));
  });
  // Lagos State Government proposal -- same unlisted pattern.
  app.get("/LSG-Proposal", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "LSG-Proposal.html"));
  });
  // One-page graduate skills pilot for Ministers (2026-10-19), linked from Ken Uwotu's
  // LinkedIn Featured section -- same unlisted pattern: robots noindex, not in sitemap.xml.
  app.get("/graduate-skills-pilot", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "graduate-skills-pilot.html"));
  });
  // Official proposal to the Nigerian Youth Academy (2026-10-22), sent after NiYA asked
  // for one on LinkedIn -- same unlisted pattern: robots noindex, not in sitemap.xml.
  app.get("/NiYA-Proposal", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "NiYA-Proposal.html"));
  });
  // Preview of the HSE taster course offered to NiYA in Part A of that proposal -- same
  // unlisted pattern. The folder is also the SCORM 1.2 package for learn.niya.gov.ng
  // (scripts/build-niya-hse-taster-scorm.sh), so the page links its files relatively
  // and must be served with a trailing slash.
  const niyaTasterDir = path.join(__dirname, "marketing", "niya-hse-taster");
  app.get("/niya-hse-taster", (req, res) => {
    if (!req.path.endsWith("/")) {
      const query = req.originalUrl.slice(req.path.length);
      return res.redirect(301, `/niya-hse-taster/${query}`);
    }
    res.sendFile(path.join(niyaTasterDir, "index.html"));
  });
  app.get("/niya-hse-taster/:file(taster\\.(?:css|js))", (req, res) => {
    res.sendFile(path.join(niyaTasterDir, req.params.file));
  });
  app.get("/niya-hse-taster/images/:file([a-z-]+\\.svg)", (req, res) => {
    res.sendFile(path.join(niyaTasterDir, "images", req.params.file), (err) => {
      if (err) res.sendStatus(404);
    });
  });
  // Public latest-jobs board (2026-10-22): newest Nigerian oil & gas, banking and ICT
  // vacancies, filtered client-side. latest-jobs.json is rebuilt from MyJobMag every morning
  // by backend/scripts/build-nigeria-jobs.py (GitHub refresh-jobs-boards workflow, since
  // 2026-10-30). Listed in sitemap.xml, allowed in robots.txt.
  app.get("/latest-jobs-board", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "latest-jobs-board.html"));
  });
  app.get("/latest-jobs-board.js", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "latest-jobs-board.js"));
  });
  app.get("/latest-jobs.json", (req, res) => {
    res.type("application/json").sendFile(path.join(__dirname, "marketing", "latest-jobs.json"));
  });
  // Private universities jobs board (2026-11-17): a copy of /latest-jobs-board for sharing
  // with universities. Reuses latest-jobs-board.js + /latest-jobs.json so it refreshes daily
  // with the public board. Unlisted: noindex, not in sitemap, robots.txt or search-index.
  app.get("/universities-jobs-board", (req, res) => {
    res.set("X-Robots-Tag", "noindex, nofollow");
    res.sendFile(path.join(__dirname, "marketing", "universities-jobs-board.html"));
  });
  // Kenyan latest-jobs board (2026-10-30): same page as /latest-jobs-board for energy,
  // banking and ICT vacancies in Kenya. ke-latest-jobs.json is rebuilt from MyJobMag Kenya
  // by backend/scripts/build-kenya-jobs.py. Listed in sitemap.xml.
  app.get("/ke/latest-jobs-board", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "ke-latest-jobs-board.html"));
  });
  app.get("/ke-latest-jobs-board.js", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "ke-latest-jobs-board.js"));
  });
  app.get("/ke-latest-jobs.json", (req, res) => {
    res.type("application/json").sendFile(path.join(__dirname, "marketing", "ke-latest-jobs.json"));
  });
  // Ghanaian latest-jobs board (2026-10-30): mining, oil, banking and ICT vacancies in
  // Ghana, regions in place of counties. gh-latest-jobs.json is rebuilt from Jobberman
  // Ghana and JobWeb Ghana by backend/scripts/build-ghana-jobs.py. Listed in sitemap.xml.
  app.get("/gh/latest-jobs-board", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "gh-latest-jobs-board.html"));
  });
  app.get("/gh-latest-jobs-board.js", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "gh-latest-jobs-board.js"));
  });
  app.get("/gh-latest-jobs.json", (req, res) => {
    res.type("application/json").sendFile(path.join(__dirname, "marketing", "gh-latest-jobs.json"));
  });
  // South African latest-jobs board (2026-10-30): mining, oil, energy, banking and ICT
  // vacancies by province. za-latest-jobs.json is rebuilt from MyJobMag South Africa by
  // backend/scripts/build-south-africa-jobs.py. Listed in sitemap.xml.
  app.get("/za/latest-jobs-board", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "za-latest-jobs-board.html"));
  });
  app.get("/za-latest-jobs-board.js", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "za-latest-jobs-board.js"));
  });
  app.get("/za-latest-jobs.json", (req, res) => {
    res.type("application/json").sendFile(path.join(__dirname, "marketing", "za-latest-jobs.json"));
  });
  // Job board for the NiYA proposal (2026-10-24): every open Nigerian vacancy in a Paleon
  // course field (oil & gas, banking, telecoms), Apply links straight to the employer.
  // niya-proposal-jobs.json is rebuilt by backend/scripts/build-niya-proposal-jobs.py.
  // Same unlisted pattern as /NiYA-Proposal: robots noindex, not in sitemap.xml.
  app.get("/Niya-proposal-Job-board", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "Niya-proposal-Job-board.html"));
  });
  app.get("/Niya-proposal-Job-board.js", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "Niya-proposal-Job-board.js"));
  });
  app.get("/niya-proposal-jobs.json", (req, res) => {
    res.type("application/json").sendFile(path.join(__dirname, "marketing", "niya-proposal-jobs.json"));
  });
  // Zoom attendance register (2026-10-08) -- unlisted (robots noindex, not in the
  // sitemap); attendees are sent the link at the end of a Saturday Zoom session. The
  // form posts to /api/zoom-attendees and admins see sign-ins at /admin/zoom-attendees.
  // Express routing is case-insensitive, so /Zoom-Attendees works too. The page was
  // first published as /Zooom-Attendees; that address permanently redirects here so
  // links already shared keep working.
  // One-minute clip page (2026-10-11) linked from the ambassador intro email's "Watch first"
  // button; the clip itself is served by the /videos/home route below.
  app.get("/your-cv-says", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "your-cv-says.html"));
  });
  app.get("/zoom-attendees", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "zoom-attendees.html"));
  });
  app.get("/zooom-attendees", (req, res) => {
    res.redirect(301, "/zoom-attendees");
  });
  // Human check for the public forms (2026-11-26), loaded before each form's own script.
  app.get("/human-check.js", (req, res) => {
    res.type("application/javascript").sendFile(path.join(__dirname, "marketing", "human-check.js"));
  });
  app.get("/zoom-attendees.js", (req, res) => {
    res.type("application/javascript").sendFile(path.join(__dirname, "marketing", "zoom-attendees.js"));
  });
  app.get("/images/zoom-attendees/:file([a-z0-9-]+\\.jpg)", (req, res) => {
    res.set("Cache-Control", "public, max-age=604800");
    res.type("image/jpeg").sendFile(path.join(__dirname, "marketing", "images", "zoom-attendees", req.params.file));
  });
  // Internal outreach playbook (directory blurbs, social posts, press release, pitch
  // email templates) for promoting the SEO guide pages below -- same "public but
  // unlisted" pattern as /financing above: robots noindex, no nav link, not in
  // sitemap.xml, reachable only by anyone who has the direct URL.
  app.get("/marketingPlaybook.html", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "marketingPlaybook.html"));
  });
  // SEO content page targeting long-tail "how do I get an oil & gas job in Nigeria"
  // searches -- reuses trainingportalprocess.html's design system (same <style> block,
  // same class names) rather than a new one, so it reads as the same publication.
  // Linked from welcome.html's footer, listed in sitemap.xml, allowed in robots.txt.
  app.get("/oil-and-gas-careers-nigeria", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "oil-and-gas-careers-nigeria.html"));
  });
  // The old static Nigeria corporate training page: replaced on 2026-11-09 by
  // /ng/corporate-training (views/countryCorporate.ts). 301 keeps its search ranking.
  app.get("/corporate-training-nigeria", (req, res) => {
    const query = req.originalUrl.indexOf("?");
    res.redirect(301, "/ng/corporate-training" + (query >= 0 ? req.originalUrl.slice(query) : ""));
  });
  // Sector-specific spoke off corporate-training-nigeria.html above (the hub) -- targets
  // "cybersecurity training for banks in Nigeria" / "telecom staff technical training
  // Nigeria" style searches specifically, cross-linking back to the hub for the full
  // catalog/pricing rather than duplicating it.
  app.get("/banking-telecom-training-nigeria", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "banking-telecom-training-nigeria.html"));
  });
  // General job-seeker hub, same design system as the pages above -- targets broad
  // "digital skills needed to get a job in Nigeria" / "how to become employable after
  // NYSC" searches, and cross-links into oil-and-gas-careers-nigeria.html as the one
  // sector-specific job-seeker spoke that exists so far.
  app.get("/digital-skills-jobs-nigeria", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "digital-skills-jobs-nigeria.html"));
  });
  // Dual-audience spoke (job-seeker "HSE officer" + employer "HSE training") off both
  // oil-and-gas-careers-nigeria.html and corporate-training-nigeria.html -- same design
  // system, targets "HSE training providers oil and gas companies Nigeria" and
  // "how to become an HSE officer in Nigeria" searches specifically.
  app.get("/hse-training-nigeria", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "hse-training-nigeria.html"));
  });
  // University partnerships page -- public, indexed, recruiting the first real
  // university partners; no partner logos are shown yet (none confirmed), the
  // page is honest about that and invites universities to be among the first.
  // Support page (2026-09-20): how candidates report an issue by email. Static; linked
  // from the welcome page menu and footer, every marketing page's footer, and the app navbar.
  app.get("/support", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "support.html"));
  });
  app.get("/images/support-example-screenshot.jpg", (req, res) => {
    res.set("Cache-Control", "public, max-age=86400");
    res.type("image/jpeg").sendFile(path.join(__dirname, "marketing", "images", "support-example-screenshot.jpg"));
  });
  // Google Analytics 4 + Meta Pixel + consent banner (2026-09-25, Pixel 2026-09-26), loaded
  // by every public marketing page and the React app. While neither GA4_MEASUREMENT_ID nor
  // META_PIXEL_ID is set this serves a no-op stub, so pages' ptTrack() calls are harmless
  // and nothing loads from Google or Meta.
  let analyticsJs: string | null = null;
  app.get("/analytics.js", (req, res) => {
    res.set("Cache-Control", "public, max-age=3600");
    res.type("application/javascript");
    const { ga4MeasurementId, metaPixelId } = config.analytics;
    if (!ga4MeasurementId && !metaPixelId) {
      return res.send("/* analytics off: GA4_MEASUREMENT_ID and META_PIXEL_ID not set */window.ptTrack=function(){};window.ptConsent={open:function(){}};");
    }
    if (!analyticsJs) {
      analyticsJs = fs
        .readFileSync(path.join(__dirname, "marketing", "analytics.js"), "utf8")
        .replace(/__GA4_MEASUREMENT_ID__/g, ga4MeasurementId)
        .replace(/__META_PIXEL_ID__/g, metaPixelId);
    }
    return res.send(analyticsJs);
  });

  // Public Refer & Earn landing page (2026-09-25). Students' own code/stats dashboard is the
  // SPA route /refer/me. The reward amounts are filled in here from constants/referral.ts
  // (the programme's single source of truth) so the page can never drift from what the
  // app actually pays; the file itself only holds {{REFERRER_REWARD}}/{{REFEREE_REWARD}}.
  // Opened with ?code=PLN... (e.g. from /refer/me), the page quotes that ambassador's
  // rewards in their own country's money (2026-10-30); one copy is kept per currency.
  // refer-posts.js swaps the same amounts when a code is typed in instead.
  const referPageHtml = new Map<string, string>();
  app.get("/refer", async (req, res, next) => {
    try {
      let rewards = rewardsForCountry("NG");
      if (typeof req.query.code === "string" && req.query.code) {
        const owner = await User.findOne({
          where: { referralCode: normaliseCode(req.query.code) },
          attributes: ["country"],
        });
        if (owner) rewards = rewardsForCountry(owner.country);
      }
      let html = referPageHtml.get(rewards.currency);
      if (!html) {
        html = fs
          .readFileSync(path.join(__dirname, "marketing", "refer.html"), "utf8")
          .replace(/\{\{REFERRER_REWARD\}\}/g, formatRewardMoney(rewards.currency, rewards.referrer))
          .replace(/\{\{REFEREE_REWARD\}\}/g, formatRewardMoney(rewards.currency, rewards.referee))
          .replace(/\{\{DEPOSIT\}\}/g, depositLabel(rewards.country));
        referPageHtml.set(rewards.currency, html);
      }
      res.type("html").send(html);
    } catch (err) {
      next(err);
    }
  });
  // Student Ambassador Programme page (2026-09-26): the detailed version of /refer, for
  // recruiting ambassadors and for presenting on their welcome call (ambassadors.js adds a
  // one-section-per-screen present mode). Amounts come from constants/referral.ts, like /refer.
  let ambassadorsPageHtml: string | null = null;
  app.get("/ng/ambassadors", (req, res) => {
    if (!ambassadorsPageHtml) {
      const naira = (n: number) => `\u20A6${n.toLocaleString("en-NG")}`;
      ambassadorsPageHtml = fs
        .readFileSync(path.join(__dirname, "marketing", "ambassadors.html"), "utf8")
        .replace(/\{\{REFERRER_REWARD_X5\}\}/g, naira(REFERRER_REWARD_NGN * 5))
        .replace(/\{\{REFERRER_REWARD_X10\}\}/g, naira(REFERRER_REWARD_NGN * 10))
        .replace(/\{\{REFERRER_REWARD\}\}/g, naira(REFERRER_REWARD_NGN))
        .replace(/\{\{REFEREE_REWARD\}\}/g, naira(REFEREE_REWARD_NGN))
        .replace("{{TITLE_FLAG}}", flagSvg("NG", "title-flag"));
    }
    res.type("html").send(ambassadorsPageHtml);
  });
  app.get("/ambassadors.js", (req, res) => {
    res.type("application/javascript").sendFile(path.join(__dirname, "marketing", "ambassadors.js"));
  });
  // New-ambassador walkthrough (2026-10-02): an interactive, screenshot-led tour of getting a
  // PLN code and being paid in airtime or data. Amounts are filled in from constants/referral.ts
  // like /refer and /ambassadors; the step-by-step behaviour is in ambassador-walkthrough.js.
  let ambassadorWalkthroughHtml: string | null = null;
  app.get("/ambassador-walkthrough", (req, res) => {
    if (!ambassadorWalkthroughHtml) {
      const naira = (n: number) => `\u20A6${n.toLocaleString("en-NG")}`;
      ambassadorWalkthroughHtml = fs
        .readFileSync(path.join(__dirname, "marketing", "ambassador-walkthrough.html"), "utf8")
        .replace(/\{\{REFERRER_REWARD\}\}/g, naira(REFERRER_REWARD_NGN))
        .replace(/\{\{REFEREE_REWARD\}\}/g, naira(REFEREE_REWARD_NGN));
    }
    res.type("html").send(ambassadorWalkthroughHtml);
  });
  app.get("/ambassador-walkthrough.js", (req, res) => {
    res.type("application/javascript").sendFile(path.join(__dirname, "marketing", "ambassador-walkthrough.js"));
  });
  // Its screenshots. The pattern keeps this from serving anything outside that folder.
  app.get("/images/ambassador-walkthrough/:file([a-z0-9-]+\\.jpg)", (req, res) => {
    res.set("Cache-Control", "public, max-age=86400");
    res.type("image/jpeg").sendFile(path.join(__dirname, "marketing", "images", "ambassador-walkthrough", req.params.file));
  });
  // Corporate Training Referral Programme (2026-12-06): the public page, its terms and their
  // assets. Partner sign-up (/partners/register) and the dashboard (/partner) are React pages.
  app.get("/corporate-referral-programme", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "corporate-referral-programme.html"));
  });
  app.get("/corporate-referral-programme/terms", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "corporate-referral-terms.html"));
  });
  app.get("/corporate-referral.css", (req, res) => {
    res.type("text/css").sendFile(path.join(__dirname, "marketing", "corporate-referral.css"));
  });
  app.get("/corporate-referral.js", (req, res) => {
    res.type("application/javascript").sendFile(path.join(__dirname, "marketing", "corporate-referral.js"));
  });
  app.get("/consultancy", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "consultancy.html"));
  });
  // Consultancy page photos. The pattern keeps this from serving anything outside that folder.
  app.get("/images/consultancy/:file([a-z0-9-]+\\.jpg)", (req, res) => {
    res.set("Cache-Control", "public, max-age=86400");
    res.type("image/jpeg").sendFile(path.join(__dirname, "marketing", "images", "consultancy", req.params.file));
  });
  app.get("/university-partners", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "university-partners.html"));
  });
  // The founder bio page was removed at the site owner's request; send old links and
  // search-engine results for it to the home page instead of a dead end.
  app.get("/about/ken-uwotu", (req, res) => {
    res.redirect(301, "/");
  });
  // The GEO/AI-search pillar page (2026-09-13): the primary page targeting "digital
  // skills training Nigeria" and its variants, hub-linked from and to every guide page
  // above rather than a standalone spoke -- see the GEO report for why.
  app.get("/digital-skills-training-nigeria", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "digital-skills-training-nigeria.html"));
  });
  // Employability content cluster (2026-09-15): 5 SEO/GEO articles converted from
  // approved Markdown drafts in content-drafts/employability-content-cluster/, reusing
  // the same shared design system (same <style> block, same component classes) as the
  // guide pages above. Cross-linked with each other and with the existing hub/spoke
  // guides and the pillar page above; linked from welcome.html's footer Guides list.
  app.get("/degree-but-no-job-nigeria", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "degree-but-no-job-nigeria.html"));
  });
  app.get("/nysc-digital-skills", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "nysc-digital-skills.html"));
  });
  // Career Intelligence Hub Pillar 2 -- Best Courses After NYSC (broader than
  // Pillar 10, which is Paleon-course-specific and timed during service).
  app.get("/best-courses-after-nysc", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "best-courses-after-nysc.html"));
  });
  // Career Intelligence Hub Pillar 10 -- Paleon-course-specific comparison,
  // deliberately narrower than Pillar 2 (best-courses-after-nysc).
  app.get("/courses-for-nysc-corps-members", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "courses-for-nysc-corps-members.html"));
  });
  // Career Intelligence Hub Pillar 11 -- the "Build"/"Prove" stages of
  // Learn -> Build -> Prove -> Get Ready, made concrete for NYSC.
  app.get("/nysc-portfolio-building", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "nysc-portfolio-building.html"));
  });
  // Career Intelligence Hub Pillar 12 -- the last of the 4 Month 2 NYSC-family
  // pillars. HowTo schema for the 8-step roadmap.
  app.get("/nysc-to-employment-roadmap", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "nysc-to-employment-roadmap.html"));
  });
  // Career Intelligence Hub Pillar 4 -- highest-priority remaining pillar,
  // since Pillars 2, 11, and 12 all already link to it.
  app.get("/how-to-build-a-graduate-cv-nigeria", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "how-to-build-a-graduate-cv-nigeria.html"));
  });
  // Career Intelligence Hub Pillar 5 -- job-seeker-side companion to the B2B
  // /corporate-training-nigeria and /banking-telecom-training-nigeria pages.
  app.get("/digital-skills-employers-want-nigeria", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "digital-skills-employers-want-nigeria.html"));
  });
  // Career Intelligence Hub Pillar 6 -- narrower skills taxonomy than the
  // /oil-and-gas-careers-nigeria hub; scope difference stated explicitly.
  app.get("/digital-skills-for-oil-and-gas-nigeria", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "digital-skills-for-oil-and-gas-nigeria.html"));
  });
  // Career Intelligence Hub Pillar 7 -- security/compliance vs.
  // marketing/content as two genuinely different banking career tracks.
  app.get("/digital-skills-for-banking-nigeria", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "digital-skills-for-banking-nigeria.html"));
  });
  // Career Intelligence Hub Pillar 8 -- the last /career-guides/ pillar.
  // Honest about thinner search-demand evidence for this exact intersection.
  app.get("/digital-skills-for-telecommunications-nigeria", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "digital-skills-for-telecommunications-nigeria.html"));
  });
  // Career Intelligence Hub Pillar 13 -- standalone GIS career guide,
  // names QGIS/ArcGIS as real entities per the architecture doc's
  // GIS -> QGIS -> Surveying -> Geospatial data entity chain.
  app.get("/gis-careers-nigeria", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "gis-careers-nigeria.html"));
  });
  // Career Intelligence Hub Pillar 14 -- names the real NCAA regulator
  // honestly without fabricating licensing specifics it can't verify.
  app.get("/drone-mapping-careers-nigeria", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "drone-mapping-careers-nigeria.html"));
  });
  // Career Intelligence Hub Pillar 16 -- near-empty-autocomplete topic, written
  // for durable authority rather than a claim of proven high search demand.
  app.get("/cybersecurity-oil-and-gas-nigeria", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "cybersecurity-oil-and-gas-nigeria.html"));
  });
  // Career Intelligence Hub Pillar 17 -- the last of all 17 pillars. Clarifies
  // honestly that the Renewable Energy Digital Systems course covers the
  // digital/monitoring side, not hands-on electrical installation.
  app.get("/renewable-energy-careers-nigeria", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "renewable-energy-careers-nigeria.html"));
  });
  // Career Intelligence Hub -- Tier 1 supporting articles (highest priority,
  // from the 94-article content database). Each links up to its pillar.
  app.get("/high-income-skills-without-a-degree-nigeria", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "high-income-skills-without-a-degree-nigeria.html"));
  });
  app.get("/lucrative-digital-skills-to-learn-in-nigeria", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "lucrative-digital-skills-to-learn-in-nigeria.html"));
  });
  app.get("/what-to-do-after-nysc", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "what-to-do-after-nysc.html"));
  });
  app.get("/best-skill-for-corps-members", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "best-skill-for-corps-members.html"));
  });
  app.get("/cv-with-no-work-experience-nigeria", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "cv-with-no-work-experience-nigeria.html"));
  });
  app.get("/high-demand-tech-skills-nigeria", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "high-demand-tech-skills-nigeria.html"));
  });
  app.get("/high-paying-skills-to-learn-in-nigeria", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "high-paying-skills-to-learn-in-nigeria.html"));
  });
  app.get("/warri-oil-and-gas-jobs", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "warri-oil-and-gas-jobs.html"));
  });
  app.get("/oil-and-gas-entry-level-jobs-nigeria", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "oil-and-gas-entry-level-jobs-nigeria.html"));
  });
  // Public course pages (2026-09-24): one indexable page per course, since the SPA's
  // /courses/* routes are behind login and disallowed in robots.txt.
  app.get("/cyber-security-fundamentals-course", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "cyber-security-fundamentals-course.html"));
  });
  app.get("/gis-and-drone-mapping-course", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "gis-and-drone-mapping-course.html"));
  });
  app.get("/digital-marketing-course", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "digital-marketing-course.html"));
  });
  app.get("/hse-fundamentals-course", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "hse-fundamentals-course.html"));
  });
  app.get("/ai-machine-learning-fundamentals-course", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "ai-machine-learning-fundamentals-course.html"));
  });
  app.get("/data-analytics-business-intelligence-course", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "data-analytics-business-intelligence-course.html"));
  });
  // Oil & gas content cluster (2026-09-24): two new pages alongside the expanded
  // /digital-skills-for-oil-and-gas-nigeria and /gis-mapping-oil-and-gas-nigeria.
  app.get("/nysc-digital-skills-oil-and-gas-career", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "nysc-digital-skills-oil-and-gas-career.html"));
  });
  app.get("/practical-digital-skills-nigerian-graduates", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "practical-digital-skills-nigerian-graduates.html"));
  });
  // Per-page share images (og:image) for the rest of the public marketing pages.
  app.get("/images/og/:file([a-z0-9-]+\\.jpg)", (req, res) => {
    res.set("Cache-Control", "public, max-age=86400");
    res.type("image/jpeg").sendFile(path.join(__dirname, "marketing", "images", "og", req.params.file));
  });
  // Approved learner testimonials widget for the marketing pages (2026-09-25).
  app.get("/learner-voices.js", (req, res) => {
    res.type("application/javascript").sendFile(path.join(__dirname, "marketing", "learner-voices.js"));
  });
  // Images embedded in Admin Email Client campaigns (2026-10-02). Campaign bodies may
  // only reference images under /images/ on this site (see campaignBodyHtml.ts), and
  // they need to stay put after sending because mail clients fetch them when opened.
  app.get("/images/email/:file([a-z0-9-]+\\.jpg)", (req, res) => {
    res.set("Cache-Control", "public, max-age=86400");
    res.type("image/jpeg").sendFile(path.join(__dirname, "marketing", "images", "email", req.params.file));
  });
  // Country flag cards in the corporate@ email signature (2026-12-02). Mail clients
  // fetch them every time an email is opened, so the file names must not change.
  app.get("/images/email-signature/:file([a-z0-9-]+\\.png)", (req, res) => {
    res.set("Cache-Control", "public, max-age=86400");
    res.type("image/png").sendFile(path.join(__dirname, "marketing", "images", "email-signature", req.params.file));
  });
  // Ambassador video pack on /refer/me (2026-10-05): the 10 Paleon promo videos (720p,
  // ~2-3MB each) plus their poster frames. sendFile handles Range requests, which the
  // <video> player needs for seeking. ?download=1 makes the browser save the file instead
  // of playing it (an <a download> is ignored cross-origin, e.g. in local dev).
  // Cross-Origin-Resource-Policy is relaxed so the Vite dev server's page can play them.
  app.get("/videos/ambassador/:file([0-9]{2}-[a-z0-9-]+\\.(?:mp4|jpg))", (req, res) => {
    const file = req.params.file;
    res.set("Cache-Control", "public, max-age=86400");
    res.set("Cross-Origin-Resource-Policy", "cross-origin");
    if (req.query.download === "1") {
      res.attachment(`paleon-${file}`);
    }
    res.sendFile(path.join(__dirname, "marketing", "videos", "ambassador", file));
  });
  // Homepage hero video (2026-10-07): "Your Degree May Not Be Enough" (720p, ~6MB) and its
  // poster. Same Range-capable sendFile as the ambassador pack above.
  app.get("/videos/home/:file([a-z0-9-]+\\.(?:mp4|jpg))", (req, res) => {
    res.set("Cache-Control", "public, max-age=86400");
    res.set("Cross-Origin-Resource-Policy", "cross-origin");
    res.sendFile(path.join(__dirname, "marketing", "videos", "home", req.params.file));
  });
  // Corporate hub programme videos (2026-11-06): one ~8MB 720p intro per programme on
  // /corporate-training, plus branded poster images. Same Range-capable sendFile.
  app.get("/videos/corporate/:file([a-z0-9-]+\\.(?:mp4|jpg))", (req, res) => {
    res.set("Cache-Control", "public, max-age=86400");
    res.set("Cross-Origin-Resource-Policy", "cross-origin");
    res.sendFile(path.join(__dirname, "marketing", "videos", "corporate", req.params.file));
  });
  // Ambassador share links (2026-10-06): a public page per share card / promo video whose
  // og:image is the card, so the picture shows up in a WhatsApp, Facebook, LinkedIn or X
  // post on its own. See services/shareLink.service.ts.
  app.use("/s", shareLinksRouter);
  // Sample certificate images for the course pages' "Before you enrol" section
  // (2026-09-25), generated from the real certificate PDF by
  // scripts/generate-sample-certificates.ts.
  app.get("/images/certificates/:file(sample-[a-z0-9-]+\\.jpg)", (req, res) => {
    res.set("Cache-Control", "public, max-age=86400");
    res.type("image/jpeg").sendFile(path.join(__dirname, "marketing", "images", "certificates", req.params.file));
  });
  // Article featured / og:image files. Whitelisted by pattern so the route can't be
  // used to read anything outside images/articles/.
  app.get("/images/articles/:file([a-z0-9-]+\\.jpg)", (req, res) => {
    res.set("Cache-Control", "public, max-age=86400");
    res.type("image/jpeg").sendFile(path.join(__dirname, "marketing", "images", "articles", req.params.file));
  });
  // Homepage section photos (e.g. the #graduates "500,000 graduates" section).
  app.get("/images/home/:file([a-z0-9-]+\\.jpg)", (req, res) => {
    res.set("Cache-Control", "public, max-age=86400");
    res.type("image/jpeg").sendFile(path.join(__dirname, "marketing", "images", "home", req.params.file));
  });
  app.get("/gis-mapping-oil-and-gas-nigeria", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "gis-mapping-oil-and-gas-nigeria.html"));
  });
  app.get("/oil-and-gas-jobs-in-warri-delta-state", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "oil-and-gas-jobs-in-warri-delta-state.html"));
  });
  app.get("/how-to-get-a-bank-job-in-nigeria", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "how-to-get-a-bank-job-in-nigeria.html"));
  });
  app.get("/fintech-jobs-nigeria", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "fintech-jobs-nigeria.html"));
  });
  app.get("/side-hustle-during-nysc", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "side-hustle-during-nysc.html"));
  });
  app.get("/return-from-nysc-jobless-what-to-do", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "return-from-nysc-jobless-what-to-do.html"));
  });
  app.get("/what-you-get-from-a-gis-and-drone-mapping-course", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "what-you-get-from-a-gis-and-drone-mapping-course.html"));
  });
  app.get("/hse-jobs-in-nigeria-oil-and-gas-companies", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "hse-jobs-in-nigeria-oil-and-gas-companies.html"));
  });
  // Career Intelligence Hub -- Tier 2/3 supporting articles (74-article batch,
  // 73 new + 1 already-existing page reconciled from the content database).
  app.get("/digital-skills-for-students-nigeria", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "digital-skills-for-students-nigeria.html"));
  });
  app.get("/free-vs-paid-digital-skills-training-nigeria", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "free-vs-paid-digital-skills-training-nigeria.html"));
  });
  app.get("/tech-skills-vs-degree-nigeria", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "tech-skills-vs-degree-nigeria.html"));
  });
  app.get("/digital-literacy-vs-digital-skills-nigeria", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "digital-literacy-vs-digital-skills-nigeria.html"));
  });
  app.get("/short-courses-in-nigeria-what-to-check", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "short-courses-in-nigeria-what-to-check.html"));
  });
  app.get("/certificate-courses-vs-digital-skills-nigeria", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "certificate-courses-vs-digital-skills-nigeria.html"));
  });
  app.get("/online-courses-with-certificate-nigeria", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "online-courses-with-certificate-nigeria.html"));
  });
  app.get("/professional-certification-courses-nigeria", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "professional-certification-courses-nigeria.html"));
  });
  app.get("/how-to-get-a-remote-job-in-nigeria", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "how-to-get-a-remote-job-in-nigeria.html"));
  });
  app.get("/entry-level-jobs-in-nigeria-no-experience", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "entry-level-jobs-in-nigeria-no-experience.html"));
  });
  app.get("/linkedin-profile-tips-nigerian-graduates", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "linkedin-profile-tips-nigerian-graduates.html"));
  });
  app.get("/interview-prep-for-digital-roles-nigeria", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "interview-prep-for-digital-roles-nigeria.html"));
  });
  app.get("/how-to-get-a-job-in-nigeria-online", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "how-to-get-a-job-in-nigeria-online.html"));
  });
  app.get("/unemployment-among-nigerian-graduates-context", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "unemployment-among-nigerian-graduates-context.html"));
  });
  app.get("/cv-mistakes-nigerian-graduates-make", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "cv-mistakes-nigerian-graduates-make.html"));
  });
  app.get("/how-to-list-nysc-on-your-cv", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "how-to-list-nysc-on-your-cv.html"));
  });
  app.get("/portfolio-vs-cv-nigeria", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "portfolio-vs-cv-nigeria.html"));
  });
  app.get("/skills-companies-are-looking-for-nigeria", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "skills-companies-are-looking-for-nigeria.html"));
  });
  app.get("/most-marketable-skills-in-nigeria", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "most-marketable-skills-in-nigeria.html"));
  });
  app.get("/employer-demand-digital-marketing-nigeria", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "employer-demand-digital-marketing-nigeria.html"));
  });
  app.get("/what-employers-like-shell-and-chevron-screen-for", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "what-employers-like-shell-and-chevron-screen-for.html"));
  });
  app.get("/top-skills-employers-want-in-2026", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "top-skills-employers-want-in-2026.html"));
  });
  app.get("/niger-delta-oil-and-gas-companies-jobs", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "niger-delta-oil-and-gas-companies-jobs.html"));
  });
  app.get("/how-to-get-a-job-in-oil-and-gas-in-nigeria", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "how-to-get-a-job-in-oil-and-gas-in-nigeria.html"));
  });
  app.get("/oil-and-gas-training-institute-in-nigeria", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "oil-and-gas-training-institute-in-nigeria.html"));
  });
  app.get("/oil-and-gas-companies-in-warri", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "oil-and-gas-companies-in-warri.html"));
  });
  app.get("/cyber-security-course-for-bankers", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "cyber-security-course-for-bankers.html"));
  });
  app.get("/digital-marketing-jobs-in-banks-nigeria", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "digital-marketing-jobs-in-banks-nigeria.html"));
  });
  app.get("/digital-transformation-in-banking-nigeria", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "digital-transformation-in-banking-nigeria.html"));
  });
  app.get("/banking-jobs-in-nigeria-2026", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "banking-jobs-in-nigeria-2026.html"));
  });
  app.get("/it-jobs-in-nigerian-banks", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "it-jobs-in-nigerian-banks.html"));
  });
  app.get("/telecom-jobs-in-nigeria", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "telecom-jobs-in-nigeria.html"));
  });
  app.get("/network-security-jobs-in-nigeria", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "network-security-jobs-in-nigeria.html"));
  });
  app.get("/corporate-communication-jobs-in-nigeria", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "corporate-communication-jobs-in-nigeria.html"));
  });
  app.get("/digital-marketing-telecom-nigeria", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "digital-marketing-telecom-nigeria.html"));
  });
  app.get("/network-engineer-jobs-nigeria", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "network-engineer-jobs-nigeria.html"));
  });
  app.get("/what-next-after-nysc", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "what-next-after-nysc.html"));
  });
  app.get("/how-to-make-money-during-nysc", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "how-to-make-money-during-nysc.html"));
  });
  app.get("/saed-vs-independent-digital-skills-training", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "saed-vs-independent-digital-skills-training.html"));
  });
  app.get("/nysc-corpers-jobs-lagos-abuja", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "nysc-corpers-jobs-lagos-abuja.html"));
  });
  app.get("/nysc-cds-skill-acquisition", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "nysc-cds-skill-acquisition.html"));
  });
  app.get("/corper-business-ideas", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "corper-business-ideas.html"));
  });
  app.get("/free-skill-acquisition-for-corpers-comparison", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "free-skill-acquisition-for-corpers-comparison.html"));
  });
  app.get("/documenting-cds-projects-for-your-portfolio", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "documenting-cds-projects-for-your-portfolio.html"));
  });
  app.get("/free-tools-to-host-your-portfolio-nigeria", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "free-tools-to-host-your-portfolio-nigeria.html"));
  });
  app.get("/life-after-nysc-what-to-expect", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "life-after-nysc-what-to-expect.html"));
  });
  app.get("/nysc-graduate-trainee-jobs-guide", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "nysc-graduate-trainee-jobs-guide.html"));
  });
  app.get("/what-is-gis-course", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "what-is-gis-course.html"));
  });
  app.get("/qgis-vs-arcgis-for-beginners-nigeria", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "qgis-vs-arcgis-for-beginners-nigeria.html"));
  });
  app.get("/gis-analyst-jobs-in-nigeria", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "gis-analyst-jobs-in-nigeria.html"));
  });
  app.get("/is-gis-a-good-career", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "is-gis-a-good-career.html"));
  });
  app.get("/geospatial-data-in-agriculture-and-infrastructure-nigeria", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "geospatial-data-in-agriculture-and-infrastructure-nigeria.html"));
  });
  app.get("/gis-companies-in-nigeria", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "gis-companies-in-nigeria.html"));
  });
  app.get("/drone-survey-cost-nigeria", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "drone-survey-cost-nigeria.html"));
  });
  app.get("/ncaa-drone-regulations-overview", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "ncaa-drone-regulations-overview.html"));
  });
  app.get("/drone-technology-in-oil-and-gas-nigeria", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "drone-technology-in-oil-and-gas-nigeria.html"));
  });
  app.get("/hse-officer-salary-in-nigeria", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "hse-officer-salary-in-nigeria.html"));
  });
  app.get("/is-nebosh-igc-worth-it", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "is-nebosh-igc-worth-it.html"));
  });
  app.get("/how-much-is-hse-courses-in-nigeria", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "how-much-is-hse-courses-in-nigeria.html"));
  });
  app.get("/online-hse-certification-in-nigeria", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "online-hse-certification-in-nigeria.html"));
  });
  app.get("/safety-officer-vs-hse-officer-nigeria", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "safety-officer-vs-hse-officer-nigeria.html"));
  });
  app.get("/nebosh-igc-training-in-nigeria", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "nebosh-igc-training-in-nigeria.html"));
  });
  app.get("/cyber-security-courses-in-nigeria-and-fees", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "cyber-security-courses-in-nigeria-and-fees.html"));
  });
  app.get("/where-can-i-study-cyber-security-in-nigeria", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "where-can-i-study-cyber-security-in-nigeria.html"));
  });
  app.get("/free-cyber-security-training-in-nigeria-comparison", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "free-cyber-security-training-in-nigeria-comparison.html"));
  });
  app.get("/cyber-security-training-centres-in-nigeria", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "cyber-security-training-centres-in-nigeria.html"));
  });
  app.get("/what-is-a-soc-analyst", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "what-is-a-soc-analyst.html"));
  });
  app.get("/network-security-basics-for-beginners-nigeria", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "network-security-basics-for-beginners-nigeria.html"));
  });
  app.get("/cloud-security-basics-for-beginners-nigeria", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "cloud-security-basics-for-beginners-nigeria.html"));
  });
  app.get("/solar-energy-training-in-nigeria", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "solar-energy-training-in-nigeria.html"));
  });
  app.get("/renewable-energy-job-opportunities-guide", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "renewable-energy-job-opportunities-guide.html"));
  });
  app.get("/gis-for-solar-site-assessment-nigeria", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "gis-for-solar-site-assessment-nigeria.html"));
  });
  app.get("/renewable-energy-vs-oil-and-gas-career-comparison", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "renewable-energy-vs-oil-and-gas-career-comparison.html"));
  });
  app.get("/oil-gas-banking-telecoms-digital-skills", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "oil-gas-banking-telecoms-digital-skills.html"));
  });
  app.get("/four-digital-skills-nigerian-graduates", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "four-digital-skills-nigerian-graduates.html"));
  });
  // Renamed from /six-digital-skills-nigerian-graduates when the catalog dropped to four
  // courses -- a permanent redirect keeps old links, bookmarks and search results working.
  app.get("/six-digital-skills-nigerian-graduates", (req, res) => {
    res.redirect(301, "/four-digital-skills-nigerian-graduates");
  });
  app.get("/graduate-to-job-ready-nigeria", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "graduate-to-job-ready-nigeria.html"));
  });
  // Press releases (2026-09-15) announcing the curriculum's completion and
  // the employability content hub's publication above -- two individual flat-route
  // pages (not one combined listing), matching this site's one-URL-per-topic convention
  // for every other marketing page; NewsArticle JSON-LD rather than Article, since these
  // are dated announcements rather than evergreen guide content.
  app.get("/paleon-training-four-course-digital-skills-curriculum", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "paleon-training-four-course-digital-skills-curriculum.html"));
  });
  // Renamed from /paleon-training-six-course-digital-skills-curriculum when the catalog
  // dropped to four courses -- a permanent redirect keeps old links and search results working.
  app.get("/paleon-training-six-course-digital-skills-curriculum", (req, res) => {
    res.redirect(301, "/paleon-training-four-course-digital-skills-curriculum");
  });
  app.get("/paleon-training-employability-content-hub", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "paleon-training-employability-content-hub.html"));
  });
  app.get("/digital-skills-nigeria-career-intelligence-guide", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "digital-skills-nigeria-career-intelligence-guide.html"));
  });
  // Legal pages -- static, no companion .js file, linked from the welcome page footer.
  app.get("/terms", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "terms.html"));
  });
  app.get("/privacy", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "privacy.html"));
  });
  // Sector-specific corporate/government sales briefs -- public but unlisted (no nav
  // link, robots noindex, not in sitemap.xml), same pattern as /financing above; each
  // is a standalone one-off pitch document, not part of the SEO hub/spoke set. Each
  // page's SVG-chart-building script is a separate .js file (not inline) because
  // helmet's CSP here is script-src 'self' with no unsafe-inline -- an inline <script>
  // gets silently blocked, same issue as bridge36.js previously.
  app.get("/oil-sector", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "oil-sector.html"));
  });
  app.get("/oil-sector.js", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "oil-sector.js"));
  });
  app.get("/banking-sector", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "banking-sector.html"));
  });
  app.get("/banking-sector.js", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "banking-sector.js"));
  });
  app.get("/telecom-sector", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "telecom-sector.html"));
  });
  app.get("/telecom-sector.js", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "telecom-sector.js"));
  });
  app.get("/delta-state-government", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "delta-state-government.html"));
  });
  app.get("/delta-state-government.js", (req, res) => {
    res.sendFile(path.join(__dirname, "marketing", "delta-state-government.js"));
  });
  // ECOBA proposal demo (2026-10-25), built by Paleon Consultancy: a whole folder served at
  // /ecoba-directory/ -- index.html is the admin console (sign-in first), directory.html the
  // member directory, all sample data. Unlisted like the sector briefs: robots noindex, not
  // in sitemap.xml. Scripts are external files for the same CSP reason. express.static
  // redirects /ecoba-directory to /ecoba-directory/ so the pages' relative links resolve.
  app.use("/ecoba-directory", express.static(path.join(__dirname, "marketing", "ecoba-directory")));
  // Data Analytics & Business Intelligence course files (2026-10-31): the fictional practice
  // datasets the lessons and assignments link to, one by one or as a single zip. Public on
  // purpose (teaching data only, nothing personal), downloaded rather than shown inline.
  app.get("/course-files/data-analytics/:file([a-z0-9_-]+\\.(?:csv|db|sql|zip))", (req, res) => {
    res.set("Cache-Control", "public, max-age=86400");
    res.download(path.join(__dirname, "marketing", "course-files", "data-analytics", req.params.file), req.params.file, (err) => {
      if (err && !res.headersSent) res.status(404).send("Not found");
    });
  });

  // Referral partner pack (2026-12-07): the guide, company overview and introduction
  // templates new partners are emailed, also downloadable from the email and the partner
  // dashboard. Only the listed files are served.
  app.get(`${PARTNER_PACK_PATH}/:file`, (req, res) => {
    if (!isPartnerPackFile(req.params.file)) {
      res.status(404).send("Not found");
      return;
    }
    res.set("Cache-Control", "public, max-age=3600");
    res.download(path.join(PARTNER_PACK_DIR, req.params.file), req.params.file, (err) => {
      if (err && !res.headersSent) res.status(404).send("Not found");
    });
  });

  // Only present in the production Docker image (the frontend build gets copied to
  // backend/public there); local dev serves the frontend separately via Vite, so this
  // directory never exists outside that image and these routes are simply skipped.
  const publicDir = path.join(__dirname, "..", "public");
  const indexHtmlPath = path.join(publicDir, "index.html");
  if (fs.existsSync(publicDir)) {
    app.use(express.static(publicDir));
    // Kept in sync with frontend/src/routes/AppRouter.tsx's top-level route segments.
    // Without this allowlist every unmatched path (a typo, an old bookmark, a bot
    // probing /cgi-bin) got served the SPA shell with an unconditional 200 -- a soft
    // 404 that search engines happily index as a real page under the site's title
    // (confirmed indexed in Google as "Paleon Training" / "Page not found" for
    // /cgi-bin during the 2026-09-13 GEO audit). A path in this list still gets 200 and
    // renders normally client-side, including that route's own not-found/auth states;
    // anything else gets the same SPA shell but a real 404 status, which is what fixes
    // the indexing problem without changing what any real user sees.
    const knownAppRouteSegments = new Set([
      "login",
      "register",
      "forgot-password",
      "reset-password",
      "verify-email",
      "courses",
      "preview",
      "lessons",
      "dashboard",
      "refer",
      "partner",
      "partners",
      "sponsor",
      "assignments",
      "capstones",
      "quizzes",
      "instructor",
      "admin",
      "company",
    ]);
    // Free-lesson pages are server-rendered for crawlers (see previewPage.service.ts);
    // an unknown or unpublished course gets the SPA shell with a 404 status.
    app.get("/preview/:slug", async (req, res, next) => {
      if (!fs.existsSync(indexHtmlPath)) return next();
      try {
        const preview = await getPublicCoursePreview(req.params.slug);
        const asked = String(req.query.country ?? "").toUpperCase();
        const html = renderPreviewPage(fs.readFileSync(indexHtmlPath, "utf8"), req.params.slug, preview, isCountryCode(asked) ? asked : null);
        res.set("Cache-Control", "public, max-age=300");
        return res.type("html").send(html);
      } catch {
        // Unknown/unpublished course: same SPA shell (it shows its own "couldn't find
        // that course" message) but a real 404, not a soft 200.
        return res.status(404).sendFile(indexHtmlPath);
      }
    });
    app.get("*", (req, res, next) => {
      if (req.method !== "GET" || req.path.startsWith("/api") || !fs.existsSync(indexHtmlPath)) {
        return next();
      }
      const firstSegment = req.path.split("/")[1] ?? "";
      if (!knownAppRouteSegments.has(firstSegment)) {
        res.status(404);
      }
      return res.sendFile(indexHtmlPath);
    });
  }

  app.use(notFound);
  // Reports 5xx errors to Sentry (a no-op when SENTRY_DSN isn't set, see
  // instrument.ts) before errorHandler below turns them into a JSON response --
  // must come after notFound/routes and before errorHandler, not instead of it.
  Sentry.setupExpressErrorHandler(app);
  app.use(errorHandler);

  return app;
}
