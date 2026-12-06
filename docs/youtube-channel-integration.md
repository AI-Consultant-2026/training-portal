# Paleon Training YouTube channel on paleontraining.com

6 December 2026 · branch `feat/youtube-channel` · channel: https://www.youtube.com/@PaleonTraining

## 1. Pages reviewed

- **Corporate homepage `/`** and the four country corporate pages (`/ng|za|ke|gh/corporate-training`).
- **The 12 corporate programme pages** (`/<cc>/corporate-training/<programme>`). Each already plays its own self-hosted Module 1 lesson video in the hero.
- **Learner homepages** `/ng`, `/za`, `/ke`, `/gh`.
- **The six individual course pages:**
  - Cyber Security Fundamentals
  - GIS and Drone Mapping
  - Digital Marketing
  - HSE Fundamentals
  - AI & Machine Learning Fundamentals
  - Data Analytics & BI
- **The Career Intelligence Hub:** the pillar guide `/digital-skills-nigeria-career-intelligence-guide` and the articles that share its template.
- **Header navigation, footers and structured data:**
  - footers: 136 static pages share one footer, and every server-rendered page uses another, also shared;
  - the organisation's `sameAs` profiles;
  - `llms.txt`, the sitemap and the Content Security Policy.
- **The channel itself:**
  - 55 public and scheduled videos;
  - 13 of them public on 6 Dec, checked with YouTube's oEmbed;
  - the channel banner and the custom thumbnails.

## 2. Where the channel now appears, and why

| Location | What | Why |
|---|---|---|
| **Footer of every public page** (136 static pages, all server-rendered pages, referral programme pages) | YouTube logo + "Subscribe on YouTube", opens the channel in a new tab | The one place every visitor can find the channel, without crowding any page. |
| **Corporate homepage `/` and `/ng, /za, /ke, /gh/corporate-training`** | New section **"See How We Develop Workforce Skills"**, placed after the three programmes and before "How it works". It has a featured video ("Is your team AI-ready?") plus the CyberSecure Workforce and Professional Accelerator videos. Buttons: **Explore Our YouTube Channel** and **Explore Corporate Training**, then a subscribe link and a link to the corporate playlists. | Decision-makers have just read about the programmes; short videos let them see the trainer and the approach before they compare prices. |
| **Learner homepages `/ng /za /ke /gh`** | New section **"Learn More. Watch. Discover Paleon."** after "Why Paleon". It holds the official channel banner (linked to the channel), the brief's supporting text, the "Your Degree Is Just the Start" Short, and the buttons **Explore Our YouTube Channel** and **Discover Our Courses**. | Builds trust with graduates at the point where they are weighing up Paleon, then sends them back to the courses. |
| **Cyber Security Fundamentals and HSE Fundamentals course pages** | A "Watch" section with each course's own one-minute video, after "How it's taught". | The brief asks for the actual course video where one exists. These are the only two courses with a public video today. |
| **Career Intelligence Hub** (pillar guide) | The graduate Short "Your degree is just the start", after "Why digital skills matter for Nigerian graduates". | The hub's readers are NYSC members and graduates, and the video speaks to exactly that point in the guide. |

### Placements deliberately left out

- **Header navigation:** the menus already carry courses, corporate training, the country picker and search. A YouTube item would crowd them on mobile, and the footer plus in-page sections already reach every visitor.
- **GIS, Digital Marketing, AI & ML and Data Analytics course pages:** they have no public video yet. The GIS Short goes live on 8 Dec, but it has the ".com.ng" narration issue. A generic channel banner here would repeat the same promotion across pages, which the brief asks to avoid.
- **Corporate programme pages:** each one already plays its own lesson video in the hero. Adding YouTube embeds as well would put two videos on one page.
- **Portal pages (React app):** these are mainly for signed-in learners and admins, and they have no site footer.
- **Pop-ups:** none.

## 3. Images, graphics and videos added

- **Channel artwork:** the official channel banner (`Paleon-YouTube-Channel-Banner-2560x1440.jpg`), cropped to its content area and saved as `/images/youtube/paleon-youtube-channel.jpg` (1200×491, 79 KB). It was not a stock image or a mock-up.
- **Thumbnails:** six custom thumbnails, self-hosted in `/images/youtube/<videoId>.jpg`.
  - The three long videos use YouTube's own frames, 960×540.
  - The three Shorts use their 9:16 artwork, 540×960.
  - Each file is 50–62 KB.
- **The six public videos used:**
  - AMBT71iLKKQ: Corporate AI & Cybersecurity Training for Employers
  - VEeSwfpM4zE: CyberSecure Workforce
  - uk2ey1Spr9E: Professional Accelerator
  - qfRIET8_Ws4: Your Degree Is Just the Start
  - FFHzpor3GBc: Cybersecurity Fundamentals (Nigeria)
  - 9_tW4AmeMKE: HSE Fundamentals (Nigeria)

## 4. Links and calls to action

- **Explore Our YouTube Channel:** corporate and learner sections.
- **Explore Corporate Training:** corporate section, links to the prices on the same page.
- **Discover Our Courses:** learner section and the Career Intelligence Hub.
- **Subscribe to Paleon Training on YouTube:** uses `?sub_confirmation=1`, so YouTube shows the subscribe prompt.
- **Watch more Paleon Training videos on YouTube:** course pages and the Career Intelligence Hub.
- **Watch on YouTube:** in each video's caption.
- **Corporate training playlists:** a link to the channel's Playlists tab. I linked the tab rather than individual playlists because the playlist pages couldn't be confirmed by automated checks.

Every link to YouTube opens in a new tab with `rel="noopener"`, and carries "(opens in a new tab)" text for screen readers.

## 5. SEO and GEO

- **VideoObject structured data** for each video, output only on the page that shows it. A test checks that each page's markup and its visible videos are the same set. It includes the name, description, thumbnail, real upload date and duration (both read from the public watch page), and the embed and watch URLs.
- **Organisation `sameAs`:** now includes the YouTube channel on the learner homepages and on every corporate page. This tells search engines and AI answer engines that the channel belongs to Paleon Training.
- **`llms.txt`:** new "Videos" section describing the channel.
- **Content:** headings follow each page's existing H2 hierarchy, and anchor text is descriptive. Alt text describes each thumbnail and the channel banner.
- **Video sitemap:** not added. The videos are hosted on YouTube, which supplies the video data to Google itself, and the on-page VideoObject markup covers our pages. Add a video sitemap only if Search Console later shows our pages aren't picked up for video results.

## 6. Performance, mobile and accessibility

- **Click-to-play:**
  - Pages load only a lazy-loaded thumbnail plus a 1.4 KB script and a 3.7 KB stylesheet.
  - The YouTube player (about 1 MB) loads only when the visitor presses play.
  - Without JavaScript, the thumbnail simply opens the video on YouTube.
- **No layout shift:** images carry width and height, and the boxes use `aspect-ratio` (16:9 for videos, 9:16 for Shorts).
- **Responsive layout:**
  - Corporate section: one column on mobile, 2 + 1 on tablet, featured video plus a side column on desktop.
  - Learner section: stacks on mobile.
  - Shorts are capped at 300–340 px wide.
- **Accessibility:**
  - The play buttons are real links with descriptive labels, a visible focus ring, and support for keyboard and reduced-motion settings.
  - The player gets a title, and focus moves to it when it opens.
- **Security:** the Content Security Policy already allowed `www.youtube.com` frames and scripts. No inline scripts were added.

## 7. Tests

`backend/test/integration/youtube-channel.test.ts` has 16 tests, all passing. They cover:

- **Sections:** the corporate homepage and all 4 country corporate pages; all 4 learner homepages.
- **Videos:** the 3 course and hub pages, and that VideoObject markup matches exactly the videos shown. No YouTube iframe is in the page as served.
- **Links:** every YouTube link opens in a new tab.
- **Footers:** every static footer carries the same YouTube link as the shared footer.
- **Assets:** the thumbnails, script and stylesheet are served; path traversal is refused.
- **Policy and crawler file:** the CSP allows the YouTube player; `llms.txt` lists the channel.

## 8. Recommendations

1. **When scheduled videos go live (they run until 23 Jan), add them where they fit:**
   - **GIS Short (8 Dec):** the GIS course page, after the ".com.ng" narration is fixed.
   - **AI Workflow Productivity videos (8 Dec, 19 Dec):** add them to the corporate section to cover the third programme.
   - **Cybersecurity and HSE Shorts for Ghana, Kenya and South Africa (9–14 Dec):** the country course pages.
   - **"Earn 10% Commission Referring Companies…" (19 Dec):** `/corporate-referral-programme`.

   Add each one to `YOUTUBE_VIDEOS` in `backend/src/views/youtube.ts` with its thumbnail. The tests require the thumbnail file.
2. **Add a link back to the website in each video's description and in a pinned comment**, matching the page that embeds it, so traffic flows both ways.
3. **After a month, check YouTube Analytics' "External" traffic source and GA4 outbound clicks** to see which placements bring subscribers.
