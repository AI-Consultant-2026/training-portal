// Click-to-play YouTube videos (2026-12-06): a thumbnail linked to the video on YouTube is
// swapped for the YouTube player only when the visitor presses play, so pages don't load the
// player up front. Ctrl/Cmd/Shift/middle-click still open the video on YouTube in a new tab.
(function () {
  "use strict";
  function play(link) {
    var id = link.getAttribute("data-yt-id");
    if (!/^[A-Za-z0-9_-]{11}$/.test(id || "")) return false;
    var frame = document.createElement("div");
    frame.className = "yt-frame";
    var iframe = document.createElement("iframe");
    iframe.src = "https://www.youtube.com/embed/" + id + "?autoplay=1&rel=0&playsinline=1";
    iframe.title = link.getAttribute("data-yt-title") || "Paleon Training video";
    iframe.allow = "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share";
    iframe.allowFullscreen = true;
    iframe.referrerPolicy = "strict-origin-when-cross-origin";
    frame.appendChild(iframe);
    link.parentNode.replaceChild(frame, link);
    iframe.focus();
    return true;
  }
  document.addEventListener("click", function (e) {
    var link = e.target.closest ? e.target.closest("a.yt-facade") : null;
    if (!link || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    if (play(link)) e.preventDefault();
  });
})();
