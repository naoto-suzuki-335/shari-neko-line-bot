(() => {
  "use strict";

  if (window.__sharinekoMusicMeetingInitialized) return;
  window.__sharinekoMusicMeetingInitialized = true;

  const API_ENDPOINT = "https://itunes.apple.com/search";
  const REQUEST_TIMEOUT_MS = 15000;
  const NET_RETRY_DELAYS_MS = Object.freeze([500,1000]);
  const ERROR_MESSAGE = "選曲はただいま毛づくろい中です。";
  const NO_CANDIDATES_MESSAGE = "候補を見つけられませんでした。もう一度試すか、気分を選び直してください。";
  const ERROR_KIND = Object.freeze({ net:Symbol("net"), timeout:Symbol("timeout"), http:Symbol("http"), json:Symbol("json"), noCandidates:Symbol("noCandidates"), invalidResponse:Symbol("invalidResponse"), render:Symbol("render") });
  const DIAGNOSTIC_CODE = Object.freeze({ net:"NET", timeout:"TIMEOUT", http:"HTTP", json:"JSON", validation:"VALIDATION", noCandidates:"NO_CANDIDATES", render:"RENDER", recovered2:"RECOVERED_2", recovered3:"RECOVERED_3" });
  class SelectionError extends Error { constructor(kind) { super(); this.name="SelectionError"; this.kind=kind; } }
  const HOSTS = Object.freeze({ api:"itunes.apple.com", preview:"audio-ssl.itunes.apple.com", artwork:"is1-ssl.mzstatic.com", track:"music.apple.com" });
  const artists = Object.freeze({
    carpenters:Object.freeze({ label:"Carpenters", term:"Carpenters", primaryArtistId:117982008, allowedArtistIds:Object.freeze([117982008]) }),
    burtBacharach:Object.freeze({ label:"Burt Bacharach", term:"Burt Bacharach", primaryArtistId:39042, allowedArtistIds:Object.freeze([39042]) }),
    billEvans:Object.freeze({ label:"Bill Evans", term:"Bill Evans", primaryArtistId:117975, allowedArtistIds:Object.freeze([117975]) }),
    patMetheny:Object.freeze({ label:"Pat Metheny", term:"Pat Metheny", primaryArtistId:113526, allowedArtistIds:Object.freeze([113526]) }),
    jimHall:Object.freeze({ label:"Jim Hall", term:"Jim Hall", primaryArtistId:125367, allowedArtistIds:Object.freeze([125367]) }),
    keithJarrett:Object.freeze({ label:"Keith Jarrett", term:"Keith Jarrett", primaryArtistId:72348, allowedArtistIds:Object.freeze([72348]) }),
    stevieWonder:Object.freeze({ label:"Stevie Wonder", term:"Stevie Wonder", primaryArtistId:46726, allowedArtistIds:Object.freeze([46726]) }),
    jamiroquai:Object.freeze({ label:"Jamiroquai", term:"Jamiroquai", primaryArtistId:475902, allowedArtistIds:Object.freeze([475902]) }),
    brandNewHeavies:Object.freeze({ label:"The Brand New Heavies", term:"The Brand New Heavies", primaryArtistId:4392985, allowedArtistIds:Object.freeze([4392985]) }),
    steelyDan:Object.freeze({ label:"Steely Dan", term:"Steely Dan", primaryArtistId:59606, allowedArtistIds:Object.freeze([59606]) }),
    donnyHathaway:Object.freeze({ label:"Donny Hathaway", term:"Donny Hathaway", primaryArtistId:259459, allowedArtistIds:Object.freeze([259459]) }),
    joniMitchell:Object.freeze({ label:"Joni Mitchell", term:"Joni Mitchell", primaryArtistId:203373, allowedArtistIds:Object.freeze([203373]) }),
    chickCorea:Object.freeze({ label:"Chick Corea", term:"Chick Corea", primaryArtistId:117338, allowedArtistIds:Object.freeze([117338]) }),
    johnColtrane:Object.freeze({ label:"John Coltrane", term:"John Coltrane", primaryArtistId:120199, allowedArtistIds:Object.freeze([120199]) }),
    jeffBeck:Object.freeze({ label:"Jeff Beck", term:"Jeff Beck", primaryArtistId:476310, allowedArtistIds:Object.freeze([476310]) })
  });
  const shelves = Object.freeze({
    break:Object.freeze({ label:"ひと息つきたい", artistKeys:Object.freeze(["carpenters","burtBacharach","billEvans"]) }),
    focus:Object.freeze({ label:"静かに集中したい", artistKeys:Object.freeze(["patMetheny","jimHall","keithJarrett"]) }),
    energy:Object.freeze({ label:"少し元気がほしい", artistKeys:Object.freeze(["stevieWonder","jamiroquai","brandNewHeavies"]) }),
    night:Object.freeze({ label:"夜にゆっくり聴きたい", artistKeys:Object.freeze(["steelyDan","donnyHathaway","joniMitchell"]) }),
    immerse:Object.freeze({ label:"音楽に浸りたい", artistKeys:Object.freeze(["chickCorea","johnColtrane","jeffBeck"]) })
  });
  const shelfKeys = Object.freeze(Object.keys(shelves));
  const dom = {
    form:document.getElementById("music-form"), start:document.getElementById("music-start"), status:document.getElementById("music-status"), retry:document.getElementById("music-retry"), result:document.getElementById("music-result"), artwork:document.getElementById("music-artwork"), selection:document.getElementById("music-selection"), track:document.getElementById("music-track"), artist:document.getElementById("music-artist"), album:document.getElementById("music-album"), genreRow:document.getElementById("music-genre-row"), genre:document.getElementById("music-genre"), preview:document.getElementById("music-preview"), appleLink:document.getElementById("music-apple-link"), singleNote:document.getElementById("music-single-note"), reroll:document.getElementById("music-reroll"), reset:document.getElementById("music-reset")
  };
  const debugMode = new URLSearchParams(window.location.search).get("debug") === "1";
  const debugStatus = debugMode ? document.createElement("p") : null;
  if (debugStatus) { debugStatus.className="status"; debugStatus.hidden=true; dom.status.after(debugStatus); }
  let activeRequest = null;
  let generation = 0;
  let isLoading = false;
  let rerollBusy = false;
  let candidates = [];
  let remainingIds = [];
  let currentTrackId = null;
  let currentShelf = null;
  let currentArtist = null;
  let lastSelection = null;
  let scrollGeneration = 0;

  function randomItem(values) { return values[Math.floor(Math.random() * values.length)]; }
  function isSafeInteger(value) { return Number.isSafeInteger(value) && value > 0; }
  function nonEmpty(value) { return typeof value === "string" && value.trim() !== ""; }
  function validUrl(value, host) {
    if (!nonEmpty(value)) return null;
    try {
      const authority=value.match(/^https:\/\/([^/?#]*)(?:[/?#]|$)/i);
      if (!authority || authority[1].toLowerCase() !== host) return null;
      const url = new URL(value);
      return url.protocol === "https:" && url.hostname === host && url.port === "" && url.username === "" && url.password === "" ? url.href : null;
    } catch (_error) { return null; }
  }
  function validConfiguration() {
    if (Object.keys(artists).length !== 15 || shelfKeys.length !== 5) return false;
    return Object.entries(artists).every(([key, artist]) => nonEmpty(key) && nonEmpty(artist.label) && nonEmpty(artist.term) && isSafeInteger(artist.primaryArtistId) && artist.allowedArtistIds.length > 0 && artist.allowedArtistIds.includes(artist.primaryArtistId) && new Set(artist.allowedArtistIds).size === artist.allowedArtistIds.length) && shelfKeys.every(key => shelves[key].artistKeys.length > 0 && shelves[key].artistKeys.every(artistKey => artists[artistKey]));
  }
  function buildApiUrl(artist) {
    const url = new URL(API_ENDPOINT);
    url.searchParams.set("term", artist.term); url.searchParams.set("country", "jp"); url.searchParams.set("media", "music"); url.searchParams.set("entity", "song"); url.searchParams.set("attribute", "artistTerm"); url.searchParams.set("explicit", "No"); url.searchParams.set("limit", "25");
    if (url.hostname !== HOSTS.api) throw new Error("Invalid endpoint");
    return url.href;
  }
  function validateTrack(item, artist) {
    if (!item || typeof item !== "object" || item.wrapperType !== "track" || item.kind !== "song" || item.trackExplicitness !== "notExplicit" || !isSafeInteger(item.trackId) || !isSafeInteger(item.artistId) || !artist.allowedArtistIds.includes(item.artistId) || !nonEmpty(item.trackName) || !nonEmpty(item.artistName) || !nonEmpty(item.collectionName)) return null;
    const previewUrl=validUrl(item.previewUrl,HOSTS.preview), artworkUrl=validUrl(item.artworkUrl100,HOSTS.artwork), trackUrl=validUrl(item.trackViewUrl,HOSTS.track);
    return previewUrl && artworkUrl && trackUrl ? Object.freeze({ trackId:item.trackId, trackName:item.trackName.trim(), artistName:item.artistName.trim(), collectionName:item.collectionName.trim(), genreName:nonEmpty(item.primaryGenreName) ? item.primaryGenreName.trim() : null, previewUrl, artworkUrl, trackUrl }) : null;
  }
  function validatePayload(payload, artist) {
    if (!payload || typeof payload !== "object" || !Number.isSafeInteger(payload.resultCount) || payload.resultCount < 0 || !Array.isArray(payload.results) || payload.resultCount !== payload.results.length) return null;
    const unique = new Map();
    payload.results.forEach(item => { const track=validateTrack(item,artist); if (track && !unique.has(track.trackId)) unique.set(track.trackId,track); });
    return [...unique.values()];
  }
  function chooseSeed(mood) {
    const shelfKey = mood === "omakase" ? randomItem(shelfKeys) : mood;
    const shelf = shelves[shelfKey];
    if (!shelf) return null;
    const artist = artists[randomItem(shelf.artistKeys)];
    return artist ? { shelf, artist } : null;
  }
  function setLoading(value) {
    isLoading=value; dom.start.disabled=value; dom.retry.disabled=value; document.querySelectorAll('input[name="mood"]').forEach(input => { input.disabled=value; });
  }
  function setRerollBusy(value) {
    rerollBusy=value; const unavailable=value || candidates.length===0 || dom.result.hidden; dom.reroll.setAttribute("aria-disabled",String(unavailable)); dom.reroll.classList.toggle("is-busy",value);
  }
  function clearAudio() { try { dom.preview.pause(); } catch (_error) {} dom.preview.removeAttribute("src"); dom.preview.load(); }
  function clearDiagnostic() { if (!debugStatus) return; debugStatus.textContent=""; debugStatus.hidden=true; }
  function renderDiagnostic(artist, code) { if (!debugStatus) return; debugStatus.textContent=`診断: ${artist.label} / ${code}`; debugStatus.hidden=false; }
  function renderError(artist, code) { dom.status.textContent=ERROR_MESSAGE; renderDiagnostic(artist,code); dom.retry.hidden=false; dom.retry.disabled=false; }
  function renderNoCandidates(artist) { dom.status.textContent=NO_CANDIDATES_MESSAGE; renderDiagnostic(artist,DIAGNOSTIC_CODE.noCandidates); dom.retry.hidden=false; dom.retry.disabled=false; }
  function renderTrack(track) {
    clearAudio(); currentTrackId=track.trackId; dom.artwork.src=track.artworkUrl; dom.artwork.alt=`${track.trackName}、${track.artistName}のアートワーク`; dom.selection.textContent=`${currentShelf.label}／${currentArtist.label}の棚から`; dom.track.textContent=track.trackName; dom.artist.textContent=track.artistName; dom.album.textContent=track.collectionName; dom.genre.textContent=track.genreName || ""; dom.genreRow.hidden=!track.genreName; dom.preview.src=track.previewUrl; dom.appleLink.href=track.trackUrl; dom.singleNote.hidden=candidates.length !== 1; dom.result.hidden=false; dom.status.textContent="今日の一曲です。"; scheduleResultScroll(track.trackId);
  }
  function nextTrack() {
    if (candidates.length === 0) return null;
    if (candidates.length === 1) return candidates[0];
    if (remainingIds.length === 0) remainingIds=candidates.map(track=>track.trackId).filter(id=>id!==currentTrackId);
    const id=randomItem(remainingIds); remainingIds=remainingIds.filter(value=>value!==id); return candidates.find(track=>track.trackId===id) || null;
  }
  function scheduleResultScroll(trackId) {
    const token=++scrollGeneration;
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (token!==scrollGeneration || currentTrackId!==trackId || dom.result.hidden) return;
      const rect=dom.result.getBoundingClientRect(); const inner=window.innerHeight || 0; const visual=window.visualViewport && window.visualViewport.height ? window.visualViewport.height : inner; const height=Math.min(inner || visual,visual || inner); if (!height || (rect.top>=0 && rect.bottom<=height)) return;
      const maxScroll=Math.max(0,document.documentElement.scrollHeight-height); const target=Math.min(maxScroll,Math.max(0,window.scrollY+rect.top-16)); const reduce=window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      try { window.scrollTo({ top:target, behavior:reduce?"auto":"smooth" }); } catch (_error) { try { window.scrollTo(0,target); } catch (_ignored) {} }
    }));
  }
  function isCurrentRequest(requestGeneration, controller) { return requestGeneration===generation && activeRequest===controller; }
  async function fetchPayload(apiUrl, requestGeneration) {
    const controller=new AbortController(); let timeoutFired=false; activeRequest=controller;
    const timeout=window.setTimeout(()=>{timeoutFired=true;controller.abort();},REQUEST_TIMEOUT_MS);
    try {
      const response=await fetch(apiUrl,{signal:controller.signal});
      if (!isCurrentRequest(requestGeneration,controller)) return null;
      if (!response.ok) throw new SelectionError(ERROR_KIND.http);
      try { return await response.json(); } catch (_error) { throw new SelectionError(ERROR_KIND.json); }
    } catch (error) {
      if (!isCurrentRequest(requestGeneration,controller)) return null;
      if (timeoutFired) throw new SelectionError(ERROR_KIND.timeout);
      if (error instanceof SelectionError) throw error;
      throw new SelectionError(ERROR_KIND.net);
    } finally {
      window.clearTimeout(timeout);
      if (activeRequest===controller) activeRequest=null;
    }
  }
  function waitForRetry(delay, requestGeneration) { return new Promise(resolve=>window.setTimeout(()=>resolve(requestGeneration===generation),delay)); }
  async function search(seed) {
    if (isLoading) return;
    if (activeRequest) activeRequest.abort();
    const requestGeneration=++generation; lastSelection=seed; dom.retry.hidden=true; clearDiagnostic(); dom.status.textContent="一曲相談しています…"; setLoading(true); setRerollBusy(true);
    try {
      const apiUrl=buildApiUrl(seed.artist);
      let payload=null, attempt=0;
      while (attempt<3) {
        attempt+=1;
        try { payload=await fetchPayload(apiUrl,requestGeneration); }
        catch (error) {
          if (error instanceof SelectionError && error.kind===ERROR_KIND.net && attempt<3) { if (!await waitForRetry(NET_RETRY_DELAYS_MS[attempt-1],requestGeneration)) return; continue; }
          throw error;
        }
        break;
      }
      if (requestGeneration!==generation || payload===null) return;
      const nextCandidates=validatePayload(payload,seed.artist); if (nextCandidates===null) throw new SelectionError(ERROR_KIND.invalidResponse); if (nextCandidates.length===0) throw new SelectionError(ERROR_KIND.noCandidates);
      currentShelf=seed.shelf; currentArtist=seed.artist; candidates=nextCandidates; remainingIds=candidates.map(track=>track.trackId); currentTrackId=null; const track=nextTrack(); if (!track) throw new SelectionError(ERROR_KIND.invalidResponse);
      try { renderTrack(track); } catch (_error) { throw new SelectionError(ERROR_KIND.render); }
      if (attempt===2) renderDiagnostic(seed.artist,DIAGNOSTIC_CODE.recovered2); else if (attempt===3) renderDiagnostic(seed.artist,DIAGNOSTIC_CODE.recovered3);
    } catch (error) { if (requestGeneration===generation) { if (error instanceof SelectionError && error.kind===ERROR_KIND.noCandidates) renderNoCandidates(seed.artist); else if (error instanceof SelectionError && error.kind===ERROR_KIND.timeout) renderError(seed.artist,DIAGNOSTIC_CODE.timeout); else if (error instanceof SelectionError && error.kind===ERROR_KIND.http) renderError(seed.artist,DIAGNOSTIC_CODE.http); else if (error instanceof SelectionError && error.kind===ERROR_KIND.json) renderError(seed.artist,DIAGNOSTIC_CODE.json); else if (error instanceof SelectionError && error.kind===ERROR_KIND.invalidResponse) renderError(seed.artist,DIAGNOSTIC_CODE.validation); else if (error instanceof SelectionError && error.kind===ERROR_KIND.render) renderError(seed.artist,DIAGNOSTIC_CODE.render); else renderError(seed.artist,DIAGNOSTIC_CODE.net); } }
    finally { if (requestGeneration===generation) { activeRequest=null; setLoading(false); setRerollBusy(false); } }
  }
  function selectedMood() { const input=document.querySelector('input[name="mood"]:checked'); return input ? input.value : ""; }
  function startSelected() { const seed=chooseSeed(selectedMood()); if (!seed) { dom.status.textContent="気分を選んでください。"; return; } search(seed); }
  function handleReroll() {
    if (rerollBusy || isLoading || candidates.length===0) return;
    setRerollBusy(true);
    try { const track=nextTrack(); if (track) renderTrack(track); }
    finally { setRerollBusy(false); }
  }
  function clearSelection() { generation+=1; if(activeRequest) activeRequest.abort(); activeRequest=null; setLoading(false); candidates=[]; remainingIds=[]; currentTrackId=null; currentShelf=null; currentArtist=null; lastSelection=null; scrollGeneration+=1; clearAudio(); dom.result.hidden=true; dom.retry.hidden=true; dom.status.textContent=""; clearDiagnostic(); setRerollBusy(false); }
  function reset() { generation+=1; if(activeRequest) activeRequest.abort(); activeRequest=null; setLoading(false); candidates=[]; remainingIds=[]; currentTrackId=null; currentShelf=null; currentArtist=null; lastSelection=null; scrollGeneration+=1; clearAudio(); dom.result.hidden=true; dom.retry.hidden=true; dom.status.textContent=""; clearDiagnostic(); setRerollBusy(false); document.querySelectorAll('input[name="mood"]').forEach(input=>{input.checked=false;}); }
  const required=Object.values(dom);
  if (required.some(value=>!value) || !validConfiguration()) { if(dom.status) dom.status.textContent=ERROR_MESSAGE; return; }
  setRerollBusy(false);
  dom.form.addEventListener("submit",event=>{event.preventDefault();startSelected();});
  document.querySelectorAll('input[name="mood"]').forEach(input=>input.addEventListener("change",clearSelection));
  dom.retry.addEventListener("click",()=>{if(lastSelection) search(lastSelection); else startSelected();});
  dom.reroll.addEventListener("click",handleReroll);
  dom.reset.addEventListener("click",reset);
})();
