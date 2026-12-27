"use strict";

(() => {
  const card = document.querySelector(".sake-memo-card");
  if (!card) return;

  const video = card.querySelector("video");
  const toggle = card.querySelector("button");
  const icon = toggle.querySelector("span");
  const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
  let intersecting = false;
  let userPaused = false;

  function updateToggle() {
    const playing = !video.paused && !video.hidden;
    toggle.setAttribute("aria-label", playing ? "お酒メモの動画を一時停止" : "お酒メモの動画を再生");
    icon.textContent = playing ? "Ⅱ" : "▶";
  }

  function playPreview() {
    if (motion.matches || !intersecting || userPaused) return;
    if (!video.getAttribute("src")) video.src = video.dataset.src;
    video.hidden = false;
    video.play().catch(() => {
      if (video.paused) video.hidden = true;
      updateToggle();
    });
  }

  function updatePlayback() {
    toggle.hidden = motion.matches || !intersecting || Boolean(video.error);
    if (motion.matches) video.hidden = true;
    if (toggle.hidden) video.pause();
    else playPreview();
    updateToggle();
  }

  video.addEventListener("playing", () => {
    if (motion.matches || !intersecting || userPaused) {
      video.pause();
      return;
    }
    video.hidden = false;
    updateToggle();
  });
  video.addEventListener("pause", updateToggle);
  video.addEventListener("error", () => {
    video.hidden = true;
    toggle.hidden = true;
  });
  toggle.addEventListener("click", () => {
    userPaused = !video.paused && !video.hidden;
    if (userPaused) video.pause();
    else playPreview();
  });
  motion.addEventListener("change", updatePlayback);

  if ("IntersectionObserver" in window) {
    const preview = video.parentElement;
    new IntersectionObserver(([entry]) => {
      intersecting = entry.isIntersecting;
      updatePlayback();
    }, { threshold: 0.2 }).observe(preview);
  } else {
    intersecting = true;
    updatePlayback();
  }
})();
