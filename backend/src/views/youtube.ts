// Kept free of imports from the page views (they import this file).
const ORIGIN = "https://paleontraining.com";
function escapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

// Paleon Training YouTube channel on the website (2026-12-06).
//
// Videos are shown as a lightweight "click to play" facade: a self-hosted thumbnail linked
// to the video on YouTube. /youtube.js swaps it for the YouTube player only when the visitor
// presses play, so pages don't load YouTube's player (about 1 MB of script) on arrival.
// Without JavaScript the link simply opens the video on YouTube in a new tab.
//
// Only videos that are PUBLIC on the channel go here: a scheduled video embeds as
// "Video unavailable" until it goes live. Thumbnails in marketing/images/youtube/<id>.jpg are
// the channel's own (long videos: YouTube's maxres frame at 960x540; Shorts: the 9:16 artwork
// from ~/Desktop/Paleon Training – YouTube Thumbnails at 540x960). uploadDate and duration
// were read from each public watch page and feed the VideoObject structured data, which is only
// output on a page that actually shows the video.

export const YOUTUBE_CHANNEL_URL = "https://www.youtube.com/@PaleonTraining";
export const YOUTUBE_SUBSCRIBE_URL = `${YOUTUBE_CHANNEL_URL}?sub_confirmation=1`;
export const YOUTUBE_PLAYLISTS_URL = `${YOUTUBE_CHANNEL_URL}/playlists`;
export const YOUTUBE_CHANNEL_IMAGE = "/images/youtube/paleon-youtube-channel.jpg";

export type YouTubeVideoId = keyof typeof YOUTUBE_VIDEOS;

interface YouTubeVideo {
  title: string;
  description: string;
  /** ISO 8601 upload date from the public watch page. */
  uploadDate: string;
  seconds: number;
  short: boolean;
  /** Describes the thumbnail for screen readers. */
  alt: string;
}

export const YOUTUBE_VIDEOS = {
  AMBT71iLKKQ: {
    title: "Corporate AI & Cybersecurity Training for Employers",
    description:
      "Is your team AI-ready? An introduction to Paleon Training's online AI and cybersecurity training for employers' staff in Nigeria, South Africa, Kenya and Ghana.",
    uploadDate: "2026-11-24T09:22:44-08:00",
    seconds: 77,
    short: false,
    alt: "Paleon Training video: Is your team AI-ready? AI and cybersecurity training for your staff",
  },
  VEeSwfpM4zE: {
    title: "Cybersecurity Awareness Training for Employees: CyberSecure Workforce",
    description:
      "How the CyberSecure Workforce programme trains every employee to spot phishing, protect data and report incidents, online and self-paced.",
    uploadDate: "2026-12-06T01:30:04-08:00",
    seconds: 107,
    short: false,
    alt: "Paleon Training video: Cybersecurity awareness training for employees, CyberSecure Workforce",
  },
  uk2ey1Spr9E: {
    title: "AI + Cybersecurity Training for Employees: Professional Accelerator",
    description:
      "How the AI + Cybersecurity Professional Accelerator develops professionals who can lead secure, responsible AI adoption.",
    uploadDate: "2026-12-04T01:30:36-08:00",
    seconds: 111,
    short: false,
    alt: "Paleon Training video: AI and cybersecurity Professional Accelerator for employees",
  },
  qfRIET8_Ws4: {
    title: "Digital Skills Courses for Graduates: Your Degree Is Just the Start",
    description:
      "Why graduates need practical digital skills alongside their degree, and how Paleon Training's online courses help them become job-ready.",
    uploadDate: "2026-12-04T09:00:22-08:00",
    seconds: 56,
    short: true,
    alt: "Paleon Training Short: Your degree is just the start, digital skills for graduates",
  },
  FFHzpor3GBc: {
    title: "Cybersecurity Fundamentals Course for Graduates in Nigeria",
    description:
      "A one-minute look at Paleon Training's online Cyber Security Fundamentals course for graduates, and how it builds proof employers can see.",
    uploadDate: "2026-12-05T09:00:23-08:00",
    seconds: 65,
    short: true,
    alt: "Paleon Training Short: Cybersecurity Fundamentals course for graduates in Nigeria",
  },
  "9_tW4AmeMKE": {
    title: "HSE Fundamentals Course for Graduates in Nigeria: CV & Job Support",
    description:
      "A one-minute look at Paleon Training's online HSE Fundamentals course for graduates, with CV and job support when you finish.",
    uploadDate: "2026-12-06T09:00:04-08:00",
    seconds: 74,
    short: true,
    alt: "Paleon Training Short: HSE Fundamentals course for graduates in Nigeria with CV and job support",
  },
} satisfies Record<string, YouTubeVideo>;

const PLAY_ICON = `<svg viewBox="0 0 68 48" width="68" height="48" aria-hidden="true" focusable="false"><path class="yt-play-bg" d="M66.5 7.7a8.6 8.6 0 0 0-6-6C55.2.3 34 .3 34 .3S12.8.3 7.5 1.7a8.6 8.6 0 0 0-6 6C.1 13 .1 24 .1 24s0 11 1.4 16.3a8.6 8.6 0 0 0 6 6C12.8 47.7 34 47.7 34 47.7s21.2 0 26.5-1.4a8.6 8.6 0 0 0 6-6C67.9 35 67.9 24 67.9 24s0-11-1.4-16.3Z"/><path fill="#fff" d="M45 24 27 14v20z"/></svg>`;

/** The YouTube logo mark in its official colours, for links to the channel. */
export const YOUTUBE_ICON = `<svg class="yt-icon" viewBox="0 0 28 20" width="24" height="17" aria-hidden="true" focusable="false" style="flex:none;vertical-align:-3px"><path fill="#FF0000" d="M27.4 3.1A3.5 3.5 0 0 0 25 .6C22.8 0 14 0 14 0S5.2 0 3 .6A3.5 3.5 0 0 0 .6 3.1C0 5.3 0 10 0 10s0 4.7.6 6.9A3.5 3.5 0 0 0 3 19.4c2.2.6 11 .6 11 .6s8.8 0 11-.6a3.5 3.5 0 0 0 2.4-2.5C28 14.7 28 10 28 10s0-4.7-.6-6.9Z"/><path fill="#fff" d="m11.2 14.3 7.3-4.3-7.3-4.3v8.6Z"/></svg>`;

/** The footer link to the channel, shared by every page footer. */
export const FOOTER_YOUTUBE_LINK = `<a class="footer-youtube" href="${YOUTUBE_CHANNEL_URL}" target="_blank" rel="noopener" aria-label="Paleon Training on YouTube (opens in a new tab)" style="display:inline-flex;align-items:center;gap:8px">${YOUTUBE_ICON}<span>Subscribe on YouTube</span></a>`;

export function watchUrl(id: YouTubeVideoId): string {
  return `https://www.youtube.com/watch?v=${id}`;
}

function duration(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

/** A click-to-play video (needs /youtube.css and /youtube.js on the page). */
export function videoFacade(id: YouTubeVideoId, opts: { caption?: boolean; eager?: boolean } = {}): string {
  const v: YouTubeVideo = YOUTUBE_VIDEOS[id];
  const [w, h] = v.short ? [540, 960] : [960, 540];
  const caption =
    opts.caption === false
      ? ""
      : `<figcaption class="yt-caption"><span class="yt-caption-title">${escapeHtml(v.title)}</span> <span class="yt-caption-meta">${v.short ? "Short" : "Video"} &middot; ${duration(v.seconds)} &middot; <a href="${watchUrl(id)}" target="_blank" rel="noopener">Watch on YouTube<span class="yt-sr"> (opens in a new tab)</span></a></span></figcaption>`;
  return `<figure class="yt-video ${v.short ? "yt-short" : "yt-wide"}">
    <a class="yt-facade" href="${watchUrl(id)}" target="_blank" rel="noopener" data-yt-id="${id}" data-yt-title="${escapeHtml(v.title)}" aria-label="Play video: ${escapeHtml(v.title)} (${duration(v.seconds)})">
      <img src="/images/youtube/${id}.jpg?v=20261207" alt="${escapeHtml(v.alt)}" width="${w}" height="${h}"${opts.eager ? "" : ' loading="lazy"'} decoding="async">
      <span class="yt-play">${PLAY_ICON}</span>
    </a>
    ${caption}
  </figure>`;
}

/** schema.org VideoObject for a video shown on the page. */
export function videoObjectLd(id: YouTubeVideoId): object {
  const v: YouTubeVideo = YOUTUBE_VIDEOS[id];
  return {
    "@context": "https://schema.org",
    "@type": "VideoObject",
    name: v.title,
    description: v.description,
    thumbnailUrl: [`${ORIGIN}/images/youtube/${id}.jpg`, `https://i.ytimg.com/vi/${id}/hqdefault.jpg`],
    uploadDate: v.uploadDate,
    duration: `PT${Math.floor(v.seconds / 60)}M${v.seconds % 60}S`,
    contentUrl: watchUrl(id),
    embedUrl: `https://www.youtube.com/embed/${id}`,
    publisher: {
      "@type": "Organization",
      name: "Paleon Training",
      url: `${ORIGIN}/`,
      sameAs: [YOUTUBE_CHANNEL_URL],
    },
  };
}

export function videoLdScript(ids: YouTubeVideoId[]): string {
  const data = ids.map(videoObjectLd);
  return `<script type="application/ld+json">${JSON.stringify(data.length === 1 ? data[0] : data).replace(/</g, "\\u003c")}</script>`;
}

export const YOUTUBE_HEAD = '<link rel="stylesheet" href="/youtube.css">';
export const YOUTUBE_SCRIPT = '<script src="/youtube.js" defer></script>';

/** Adds the stylesheet, structured data and script for the videos a page shows. */
export function withYouTube(html: string, ids: YouTubeVideoId[]): string {
  return html
    .replace("</head>", `${YOUTUBE_HEAD}\n${videoLdScript(ids)}\n</head>`)
    .replace("</body>", `${YOUTUBE_SCRIPT}\n</body>`);
}

function channelButtons(primaryClass: string, secondary: { href: string; label: string; cls: string }): string {
  return `<div class="yt-actions">
        <a class="btn ${primaryClass} yt-btn" href="${YOUTUBE_CHANNEL_URL}" target="_blank" rel="noopener">${YOUTUBE_ICON}<span>Explore Our YouTube Channel</span><span class="yt-sr"> (opens in a new tab)</span></a>
        <a class="btn ${secondary.cls}" href="${secondary.href}">${secondary.label}</a>
      </div>
      <p class="yt-subscribe"><a href="${YOUTUBE_SUBSCRIBE_URL}" target="_blank" rel="noopener">Subscribe to Paleon Training on YouTube<span class="yt-sr"> (opens in a new tab)</span></a> for new videos every week.</p>`;
}

/** Corporate homepage and /<cc>/corporate-training: "See How We Develop Workforce Skills". */
export const CORPORATE_VIDEO_IDS: YouTubeVideoId[] = ["AMBT71iLKKQ", "VEeSwfpM4zE", "uk2ey1Spr9E"];

export function corporateVideosSection(enquiryHref: string): string {
  const [featured, ...more] = CORPORATE_VIDEO_IDS;
  return `<section class="section section-paper ca-section yt-section" id="videos" aria-labelledby="videos-title">
    <div class="wrap">
      <span class="section-eyebrow">Watch our training videos</span>
      <h2 class="section-title" id="videos-title">See How We Develop Workforce Skills</h2>
      <p class="section-lead yt-lead">Short videos for business owners, HR directors and L&amp;D managers: how our online programmes build AI productivity, cybersecurity awareness and secure AI leadership in your workforce. More on our YouTube channel, from spotting phishing emails to keeping client data out of free AI tools.</p>
      <div class="yt-grid-corp">
        <div class="yt-feature">${videoFacade(featured)}</div>
        <div class="yt-side">${more.map((id) => videoFacade(id)).join("\n")}</div>
      </div>
      ${channelButtons("btn-ink", { href: enquiryHref, label: "Explore Corporate Training", cls: "btn-outline-dark" })}
      <p class="yt-more">Browse the <a href="${YOUTUBE_PLAYLISTS_URL}" target="_blank" rel="noopener">corporate training playlists on YouTube<span class="yt-sr"> (opens in a new tab)</span></a>: AI and business productivity, cybersecurity awareness, and workforce development.</p>
    </div>
  </section>`;
}

/** Learner homepages /ng /gh /ke /za: "Learn More. Watch. Discover Paleon." */
export const LEARNER_VIDEO_IDS: YouTubeVideoId[] = ["qfRIET8_Ws4"];

export function learnerVideosSection(coursesHref: string): string {
  return `<section class="section section-paper yt-section" id="videos" aria-labelledby="videos-title">
    <div class="wrap yt-learner">
      <div class="yt-learner-copy">
        <span class="section-eyebrow">Paleon Training on YouTube</span>
        <h2 class="section-title" id="videos-title">Learn More. Watch. Discover Paleon.</h2>
        <p class="section-lead">Discover practical insights, explore our training programmes and learn how Paleon Training is helping individuals and organisations develop the digital and professional skills needed for today&rsquo;s workplace.</p>
        <a class="yt-channel-card" href="${YOUTUBE_CHANNEL_URL}" target="_blank" rel="noopener">
          <img src="${YOUTUBE_CHANNEL_IMAGE}" alt="Paleon Training YouTube channel: AI, cybersecurity and digital skills training for employers, staff and graduates in Nigeria, Ghana, Kenya and South Africa" width="1200" height="491" loading="lazy" decoding="async">
          <span class="yt-channel-name">${YOUTUBE_ICON}<span>youtube.com/@PaleonTraining</span><span class="yt-sr"> (opens in a new tab)</span></span>
        </a>
        ${channelButtons("btn-ink", { href: coursesHref, label: "Discover Our Courses", cls: "btn-outline-dark" })}
      </div>
      <div class="yt-learner-video">${videoFacade("qfRIET8_Ws4")}</div>
    </div>
  </section>`;
}
