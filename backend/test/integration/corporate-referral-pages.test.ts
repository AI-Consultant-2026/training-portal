import request from "supertest";
import { createApp } from "../../src/app";

// Corporate Training Referral Programme public pages (2026-12-06).
const app = createApp();

describe("Corporate referral programme pages", () => {
  it("serves the programme page with the brief's hero, SEO and FAQ schema", async () => {
    const res = await request(app).get("/corporate-referral-programme");
    expect(res.status).toBe(200);
    const html = res.text;
    expect(html).toContain("<h1 class=\"title\" id=\"hero-title\">Earn 10% Commission Introducing Companies to Corporate Training</h1>");
    expect(html).toContain('href="/partners/register">Become a Referral Partner</a>');
    expect(html).toContain('href="#how">How It Works</a>');
    expect(html).toContain('<link rel="canonical" href="https://paleontraining.com/corporate-referral-programme">');
    expect(html).toMatch(/<meta property="og:title"/);
    expect(html).toContain('"@type": "FAQPage"');
    // Only the real corporate programmes, linked.
    for (const p of ["cybersecure-workforce", "ai-workflow-productivity", "ai-cybersecurity-professional-accelerator"]) {
      expect(html).toContain(`href="/ng/corporate-training/${p}"`);
    }
    expect(html).toContain("21 or more");
    expect(html).toContain('id="refCalc"');
    expect(html).toContain("Illustrative only");
    // No inline scripts (CSP): only JSON-LD and external files.
    expect(html.match(/<script(?![^>]*(src=|application\/ld\+json))[^>]*>/g)).toBeNull();
  });

  it("serves the terms page, marked for legal review", async () => {
    const res = await request(app).get("/corporate-referral-programme/terms");
    expect(res.status).toBe(200);
    expect(res.text).toContain("Draft for legal review");
    expect(res.text).toContain("does not guarantee a fixed payment date");
    expect(res.text).toContain("say you are Paleon's agent");
  });

  it("serves the calculator script and stylesheet, and lists both pages in the sitemap", async () => {
    expect((await request(app).get("/corporate-referral.js")).status).toBe(200);
    expect((await request(app).get("/corporate-referral.css")).status).toBe(200);
    const map = (await request(app).get("/sitemap.xml")).text;
    expect(map).toContain("https://paleontraining.com/corporate-referral-programme</loc>");
    expect(map).toContain("https://paleontraining.com/corporate-referral-programme/terms</loc>");
  });

  it("keeps the referral code when /corporate-training?ref= redirects", async () => {
    const res = await request(app).get("/corporate-training?ref=PCR7K3Q9X");
    expect(res.status).toBe(301);
    expect(res.headers.location).toBe("/?ref=PCR7K3Q9X");
  });

  // Partner pack + menu link (2026-12-07).
  it("serves only the listed partner pack files as downloads", async () => {
    const pdf = await request(app).get("/partner-pack/paleon-referral-partner-pack.pdf");
    expect(pdf.status).toBe(200);
    expect(pdf.headers["content-type"]).toContain("application/pdf");
    expect(pdf.headers["content-disposition"]).toContain("attachment");
    expect((await request(app).get("/partner-pack/paleon-corporate-training-company-sheet.pdf")).status).toBe(200);
    const docx = await request(app).get("/partner-pack/paleon-partner-introduction-templates.docx");
    expect(docx.status).toBe(200);
    expect(docx.headers["content-type"]).toContain("wordprocessingml");
    expect((await request(app).get("/partner-pack/partner-recruitment-emails.docx")).status).toBe(404);
    expect((await request(app).get("/partner-pack/..%2Fapp.ts")).status).toBe(404);
  });

  it("puts Become a Partner in the corporate menu on the homepage and corporate pages", async () => {
    for (const url of ["/", "/za/corporate-training"]) {
      const html = (await request(app).get(url)).text;
      const nav = html.slice(html.indexOf('id="navLinks"'), html.indexOf("</nav>", html.indexOf('id="navLinks"')));
      expect(nav).toContain('<a href="/partners/register">Become a Partner</a>');
    }
  });
});
