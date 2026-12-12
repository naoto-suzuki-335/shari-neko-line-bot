(() => {
  "use strict";

  const toggle = document.getElementById("eagle-toggle");
  const audio = document.getElementById("eagle-audio");
  const status = document.getElementById("eagle-status");
  const links = document.querySelectorAll("[data-stop-eagle]");
  const stream = links[0].href;
  let active = false;
  let attempt = 0;
  let timeoutId;

  function stop(message = "") {
    if (!active) {
      return;
    }
    active = false;
    attempt += 1;
    window.clearTimeout(timeoutId);
    audio.pause();
    audio.removeAttribute("src");
    audio.load();
    toggle.textContent = "ここで聴く";
    status.textContent = message;
  }

  function playbackFailed() {
    stop("再生できませんでした。公式配信からお試しください。");
  }

  function waitForPlayback() {
    if (!active) {
      return;
    }
    status.textContent = "接続中…";
    window.clearTimeout(timeoutId);
    timeoutId = window.setTimeout(playbackFailed, 12000);
  }

  toggle.addEventListener("click", async () => {
    if (active) {
      stop("停止しました。");
      return;
    }

    active = true;
    const currentAttempt = ++attempt;
    toggle.textContent = "停止";
    audio.src = stream;
    waitForPlayback();
    try {
      await audio.play();
    } catch {
      if (currentAttempt === attempt) {
        playbackFailed();
      }
    }
  });

  audio.addEventListener("playing", () => {
    if (active && !audio.paused) {
      window.clearTimeout(timeoutId);
      status.textContent = "ライブ再生中";
    }
  });
  audio.addEventListener("waiting", waitForPlayback);
  audio.addEventListener("error", playbackFailed);
  audio.addEventListener("ended", playbackFailed);
  links.forEach((link) => link.addEventListener("click", () => stop()));
  window.addEventListener("pagehide", () => stop());
  toggle.hidden = false;
})();
