import fs from "fs";
import path from "path";
import request from "supertest";
import { createApp } from "../../src/app";
import { FOOTER_YOUTUBE_LINK, YOUTUBE_CHANNEL_URL, YOUTUBE_VIDEOS } from "../../src/views/youtube";

// Paleon Training YouTube channel across the website (2026-12-06).
const app = createApp();
const MARKETING = path.join(__dirname, "../../src/marketing");

function videoLd(html: string): { id: string; name: string }[] {
  const out: { id: string; name: string }[] = [];
  for (const m of html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) {
    const data = JSON.parse(m[1]);
    for (const item of Array.isArray(data) ? data : [data]) {
      if (item["@type"] === "VideoObject") out.push({ id: item.embedUrl.split("/").pop(), name: item.name });
    }
  }
  return out;
}

function facades(html: string): string[] {
  return [...html.matchAll(/class="yt-facade"[^>]*data-yt-id="([^"]+)"/g)].map((m) => m[1]);
}

// Every video marked up must be shown on the page, and every video shown must be one we
// know is public on the channel.
function expectHonestVideoMarkup(html: string, expected: string[]): void {
  expect(facades(html).sort()).toEqual([...expected].sort());
  expect(videoLd(html).map((v) => v.id).sort()).toEqual([...expected].sort());
  for (const id of expected) expect(Object.keys(YOUTUBE_VIDEOS)).toContain(id);
  // Click-to-play: no YouTube player in the page as served.
  expect(html).not.toMatch(/<iframe[^>]*youtube/);
  expect(html).toContain('<link rel="stylesheet" href="/youtube.css">');
  expect(html).toContain('<script src="/youtube.js" defer></script>');
  // Links to YouTube open in a new tab.
  for (const m of html.matchAll(/<a [^>]*href="https:\/\/www\.youtube\.com[^"]*"[^>]*>/g)) {
    expect(m[0]).toContain('target="_blank"');
    expect(m[0]).toContain('rel="noopener"');
  }
}

describe("YouTube channel on the website", () => {
  it("corporate homepage: 'See How We Develop Workforce Skills' with three programme videos", async () => {
    const res = await request(app).get("/");
    expect(res.status).toBe(200);
    expect(res.text).toContain(">See How We Develop Workforce Skills</h2>");
    expect(res.text).toContain("Explore Our YouTube Channel");
    expect(res.text).toContain(">Explore Corporate Training</a>");
    expectHonestVideoMarkup(res.text, ["AMBT71iLKKQ", "VEeSwfpM4zE", "uk2ey1Spr9E"]);
    expect(res.text).toContain(FOOTER_YOUTUBE_LINK);
  });

  it.each(["ng", "za", "ke", "gh"])("/%s/corporate-training shows the same section", async (cc) => {
    const res = await request(app).get(`/${cc}/corporate-training`);
    expect(res.status).toBe(200);
    expect(res.text).toContain(">See How We Develop Workforce Skills</h2>");
    expectHonestVideoMarkup(res.text, ["AMBT71iLKKQ", "VEeSwfpM4zE", "uk2ey1Spr9E"]);
  });

  it.each(["ng", "za", "ke", "gh"])("/%s learner homepage: 'Learn More. Watch. Discover Paleon.' with the channel artwork", async (cc) => {
    const res = await request(app).get(`/${cc}`);
    expect(res.status).toBe(200);
    expect(res.text).toContain(">Learn More. Watch. Discover Paleon.</h2>");
    expect(res.text).toContain('src="/images/youtube/paleon-youtube-channel.jpg" alt="Paleon Training YouTube channel');
    expect(res.text).toContain(">Discover Our Courses</a>");
    expectHonestVideoMarkup(res.text, ["qfRIET8_Ws4"]);
    // The channel joins the organisation's sameAs profiles.
    expect(res.text).toContain(`"${YOUTUBE_CHANNEL_URL}"`);
    expect(res.text).toContain(FOOTER_YOUTUBE_LINK);
  });

  it.each([
    ["/cyber-security-fundamentals-course", "FFHzpor3GBc"],
    ["/hse-fundamentals-course", "9_tW4AmeMKE"],
    ["/digital-skills-nigeria-career-intelligence-guide", "qfRIET8_Ws4"],
  ])("%s embeds its own course video", async (url, id) => {
    const res = await request(app).get(url);
    expect(res.status).toBe(200);
    expectHonestVideoMarkup(res.text, [id]);
    expect(res.text).toContain('id="watch-title"');
  });

  it("adds the YouTube link to every static page footer, matching the shared footer", () => {
    const pages = fs.readdirSync(MARKETING).filter((f) => f.endsWith(".html"));
    const withSiteFooter = pages.filter((f) => fs.readFileSync(path.join(MARKETING, f), "utf8").includes('class="footer-legal"'));
    expect(withSiteFooter.length).toBeGreaterThanOrEqual(136);
    for (const f of withSiteFooter) {
      expect([f, fs.readFileSync(path.join(MARKETING, f), "utf8").includes(FOOTER_YOUTUBE_LINK)]).toEqual([f, true]);
    }
    for (const f of ["corporate-referral-programme.html", "corporate-referral-terms.html"]) {
      expect(fs.readFileSync(path.join(MARKETING, f), "utf8")).toContain(FOOTER_YOUTUBE_LINK);
    }
  });

  it("serves the player script, stylesheet and every thumbnail; nothing outside the folder", async () => {
    expect((await request(app).get("/youtube.js")).status).toBe(200);
    expect((await request(app).get("/youtube.css")).status).toBe(200);
    for (const file of [...Object.keys(YOUTUBE_VIDEOS), "paleon-youtube-channel"]) {
      const res = await request(app).get(`/images/youtube/${file}.jpg`);
      expect([file, res.status, res.headers["content-type"]]).toEqual([file, 200, "image/jpeg"]);
    }
    expect((await request(app).get("/images/youtube/..%2F..%2Fapp.js")).status).toBe(404);
  });

  it("allows the YouTube player in the content security policy", async () => {
    const csp = (await request(app).get("/")).headers["content-security-policy"];
    expect(csp).toMatch(/frame-src[^;]*https:\/\/www\.youtube\.com/);
  });

  it("lists the channel in llms.txt", async () => {
    expect((await request(app).get("/llms.txt")).text).toContain(`(${YOUTUBE_CHANNEL_URL})`);
  });
});
