(() => {
  "use strict";

  let stopCurrent = null;
  let closeArchive = null;

  async function readTrack(stream, signal) {
    const response = await fetch(stream, {
      headers: { "Icy-MetaData": "1" },
      signal
    });
    const interval = Number(response.headers.get("icy-metaint"));
    if (!response.ok || !response.body || !Number.isInteger(interval) || interval < 1 || interval > 65536) {
      return null;
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let chunk = new Uint8Array();

    async function readBytes(length) {
      const bytes = new Uint8Array(length);
      for (let offset = 0; offset < length;) {
        if (!chunk.length) {
          const { done, value } = await reader.read();
          if (done) throw new Error("Incomplete ICY metadata");
          chunk = value;
        }
        const size = Math.min(chunk.length, length - offset);
        bytes.set(chunk.subarray(0, size), offset);
        chunk = chunk.subarray(size);
        offset += size;
      }
      return bytes;
    }

    try {
      for (let block = 0; block < 4; block += 1) {
        await readBytes(interval);
        const [size] = await readBytes(1);
        const metadata = decoder.decode(await readBytes(size * 16));
        const stationTitle = metadata.match(/StreamTitle='(.*?)';/)?.[1].trim();
        const [artist, ...parts] = stationTitle?.split(" - ") ?? [];
        const title = parts.join(" - ").trim();
        if (artist?.trim() && title) return { title, artist: artist.trim() };
      }
      return null;
    } finally {
      reader.releaseLock();
    }
  }

  async function readTrackApi(url, signal) {
    const response = await fetch(url, { signal });
    if (!response.ok) return null;

    const song = await response.json();
    if (song?.type !== "track") return null;
    const title = typeof song.title === "string" ? song.title.trim() : "";
    const artist = typeof song.artist === "string" ? song.artist.trim() : "";
    return title && artist ? { title, artist } : null;
  }

  function albumSearchUrl(song) {
    const searchUrl = new URL("https://www.google.com/search");
    searchUrl.searchParams.set("q", `${song.artist} ${song.title} album`.replace(/[`‘’]/g, "'"));
    return searchUrl.href;
  }

  function setupSongMemo(panel) {
    const template = document.getElementById("song-memo-template");
    panel.append(template.content.cloneNode(true));
    const storageKey = `sharineko-radio-${panel.dataset.songMemo}-memo`;
    const saveButton = panel.querySelector(".song-memo-save");
    const saveStatus = panel.querySelector("[data-save-status]");
    const summary = panel.querySelector("summary");
    const list = panel.querySelector(".song-memo-list");
    const empty = panel.querySelector("[data-memo-empty]");
    const listStatus = panel.querySelector("[data-list-status]");
    let currentSong = null;

    function readSongs() {
      const songs = JSON.parse(localStorage.getItem(storageKey) ?? "[]");
      if (!Array.isArray(songs)) return [];
      return songs.filter(song => typeof song?.title === "string" && typeof song?.artist === "string");
    }

    function sameSong(left, right) {
      return left.title === right.title && left.artist === right.artist;
    }

    function render() {
      try {
        const songs = readSongs();
        list.replaceChildren();
        empty.hidden = songs.length > 0;
        listStatus.textContent = "";
        for (const song of songs) {
          const item = document.createElement("li");
          const title = document.createElement("strong");
          title.textContent = `${song.title} — ${song.artist}`;
          const controls = document.createElement("div");
          controls.className = "controls";
          const search = document.createElement("a");
          search.href = albumSearchUrl(song);
          search.textContent = "Webで収録盤を探す ↗";
          search.setAttribute("aria-label", `${song.title}の収録盤をWebで探す`);
          const remove = document.createElement("button");
          remove.type = "button";
          remove.className = "listen";
          remove.textContent = "削除";
          remove.setAttribute("aria-label", `${song.title}を曲メモから削除`);
          remove.addEventListener("click", () => {
            try {
              const remaining = readSongs().filter(saved => !sameSong(saved, song));
              localStorage.setItem(storageKey, JSON.stringify(remaining));
              render();
              summary.focus();
              listStatus.textContent = "曲メモから削除しました。";
            } catch {
              listStatus.textContent = "曲メモを削除できませんでした。";
            }
          });
          controls.append(search, remove);
          item.append(title, controls);
          list.append(item);
        }
      } catch {
        empty.hidden = true;
        listStatus.textContent = "このブラウザーでは曲メモを読み込めませんでした。";
      }
    }

    saveButton.addEventListener("click", () => {
      if (!currentSong) return;
      try {
        const songs = readSongs();
        if (songs.some(song => sameSong(song, currentSong))) {
          saveStatus.textContent = "この曲は曲メモに保存済みです。";
          return;
        }
        localStorage.setItem(storageKey, JSON.stringify([currentSong, ...songs]));
        render();
        saveStatus.textContent = "曲メモに保存しました。";
      } catch {
        saveStatus.textContent = "このブラウザーでは曲メモに保存できませんでした。";
      }
    });

    window.addEventListener("storage", event => {
      if (event.key === storageKey || event.key === null) render();
    });
    window.addEventListener("pageshow", render);
    render();

    return song => {
      if (!song || !currentSong || !sameSong(currentSong, song)) saveStatus.textContent = "";
      currentSong = song;
      saveButton.hidden = !song;
    };
  }

  function setupPlayer(station) {
    const toggle = station.querySelector("button");
    const audio = station.querySelector("audio");
    const status = station.querySelector(".status");
    const track = station.querySelector(".track");
    const stream = station.dataset.stream;
    const trackApi = station.dataset.trackApi;
    const recordSearch = station.querySelector(".record-search");
    const memoPanel = station.querySelector("[data-song-memo]");
    const showMemoSong = memoPanel ? setupSongMemo(memoPanel) : null;
    let active = false;
    let attempt = 0;
    let timeoutId;
    let trackTimer;
    let trackRequest;

    function showTrack(song) {
      track.textContent = song ? `${song.title} — ${song.artist}` : "";
      track.hidden = !song;
      showMemoSong?.(song);
      if (!recordSearch) return;

      recordSearch.hidden = !song;
      if (song) {
        recordSearch.href = albumSearchUrl(song);
      } else {
        recordSearch.removeAttribute("href");
      }
    }

    function stopTrackLookup() {
      window.clearTimeout(trackTimer);
      trackTimer = undefined;
      trackRequest?.abort();
      trackRequest = undefined;
      showTrack(null);
    }

    async function updateTrack() {
      if (trackRequest || trackTimer !== undefined) return;
      const request = new AbortController();
      trackRequest = request;
      const deadline = window.setTimeout(() => request.abort(), 6000);
      let song = null;
      try {
        song = trackApi
          ? await readTrackApi(trackApi, request.signal)
          : await readTrack(stream, request.signal);
      } catch {
        // The audio element can keep playing if track metadata is unavailable.
      } finally {
        window.clearTimeout(deadline);
        request.abort();
      }
      if (trackRequest !== request) return;
      trackRequest = undefined;
      showTrack(song);
      trackTimer = window.setTimeout(() => {
        trackTimer = undefined;
        updateTrack();
      }, 15000);
    }

    function stop(message = "") {
      if (!active) {
        return;
      }
      stopCurrent = null;
      active = false;
      attempt += 1;
      window.clearTimeout(timeoutId);
      stopTrackLookup();
      audio.pause();
      audio.removeAttribute("src");
      audio.load();
      toggle.textContent = "ここで聴く";
      status.textContent = message;
    }

    function playbackFailed() {
      stop("再生できませんでした。「公式配信を開く」からお試しください。");
    }

    function waitForPlayback() {
      if (!active) {
        return;
      }
      status.textContent = "接続中…";
      stopTrackLookup();
      window.clearTimeout(timeoutId);
      timeoutId = window.setTimeout(playbackFailed, 12000);
    }

    toggle.addEventListener("click", async () => {
      if (active) {
        stop("停止しました。");
        return;
      }

      closeArchive?.();
      stopCurrent?.("停止しました。");
      stopCurrent = stop;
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
        updateTrack();
      }
    });
    audio.addEventListener("waiting", waitForPlayback);
    audio.addEventListener("error", playbackFailed);
    audio.addEventListener("ended", playbackFailed);
    toggle.hidden = false;
  }

  function setupArchive(toggle) {
    const panel = document.getElementById(toggle.getAttribute("aria-controls"));

    function close() {
      panel.replaceChildren();
      panel.hidden = true;
      toggle.setAttribute("aria-expanded", "false");
      toggle.textContent = "プレーヤーを開く";
      closeArchive = null;
    }

    toggle.addEventListener("click", () => {
      if (closeArchive === close) {
        close();
        return;
      }

      closeArchive?.();
      stopCurrent?.("停止しました。");
      const mixcloudFeed = toggle.dataset.archiveMixcloud;
      const playerUrl = mixcloudFeed
        ? new URL("https://www.mixcloud.com/widget/iframe/")
        : new URL("https://w.soundcloud.com/player/");
      playerUrl.search = new URLSearchParams(mixcloudFeed
        ? { feed: mixcloudFeed, hide_cover: "1" }
        : { url: toggle.dataset.archiveTrack, auto_play: "false", show_comments: "false" });
      const provider = mixcloudFeed ? "Mixcloud" : "SoundCloud";
      const iframe = document.createElement("iframe");
      iframe.title = toggle.closest("article").querySelector("h3").textContent + `の${provider}プレーヤー`;
      iframe.src = playerUrl.href;
      panel.append(iframe);
      panel.hidden = false;
      toggle.setAttribute("aria-expanded", "true");
      toggle.textContent = "プレーヤーを閉じる";
      closeArchive = close;
    });

    toggle.hidden = false;
  }

  function stopAllPlayback() {
    stopCurrent?.();
    closeArchive?.();
  }

  document.querySelectorAll("[data-stream]").forEach(setupPlayer);
  document.querySelectorAll("[data-archive-track], [data-archive-mixcloud]").forEach(setupArchive);
  document.querySelectorAll("[data-stop-radio]").forEach((link) => {
    link.addEventListener("click", stopAllPlayback);
  });
  window.addEventListener("pagehide", stopAllPlayback);
})();
