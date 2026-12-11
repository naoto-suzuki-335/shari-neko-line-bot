(() => {
  "use strict";

  if (window.__sharinekoMusicMeetingInitialized) return;
  window.__sharinekoMusicMeetingInitialized = true;

  const CATALOG_URL = "./data/catalog.json";
  const CITY_POP_CATALOG_URL = "./data/city-pop.json";
  const SCHEMA_VERSION = 1;
  const CATALOG_SOURCE = Object.freeze({ endpoint:"https://itunes.apple.com/search", country:"jp", media:"music", entity:"song", attribute:"artistTerm", explicit:"No", limit:"25" });
  const REQUEST_TIMEOUT_MS = 15000;
  const NET_RETRY_DELAYS_MS = Object.freeze([500,1000]);
  const ERROR_MESSAGE = "選曲はただいま毛づくろい中です。";
  const NO_CANDIDATES_MESSAGE = "候補を見つけられませんでした。もう一度試すか、気分を選び直してください。";
  const ERROR_KIND = Object.freeze({ net:Symbol("net"), timeout:Symbol("timeout"), http:Symbol("http"), json:Symbol("json"), noCandidates:Symbol("noCandidates"), invalidResponse:Symbol("invalidResponse"), render:Symbol("render") });
  class SelectionError extends Error { constructor(kind) { super(); this.name="SelectionError"; this.kind=kind; } }
  const HOSTS = Object.freeze({ preview:"audio-ssl.itunes.apple.com", artwork:"is1-ssl.mzstatic.com", track:"music.apple.com" });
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
  const cityPopShelf = Object.freeze({ label:"エモいシティポップ" });
  const dom = {
    form:document.getElementById("music-form"), start:document.getElementById("music-start"), status:document.getElementById("music-status"), retry:document.getElementById("music-retry"), result:document.getElementById("music-result"), artwork:document.getElementById("music-artwork"), selection:document.getElementById("music-selection"), track:document.getElementById("music-track"), artist:document.getElementById("music-artist"), album:document.getElementById("music-album"), genreRow:document.getElementById("music-genre-row"), genre:document.getElementById("music-genre"), preview:document.getElementById("music-preview"), appleLink:document.getElementById("music-apple-link"), singleNote:document.getElementById("music-single-note"), reroll:document.getElementById("music-reroll"), reset:document.getElementById("music-reset")
  };
  let activeRequest = null;
  const catalogCache = new Map();
  let catalogPromise = null;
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
  function hasExactKeys(value, required, optional) {
    if (!value || typeof value !== "object" || Array.isArray(value)) return false;
    const keys=Object.keys(value).sort(), allowed=[...required,...optional].sort();
    return keys.length>=required.length && keys.every(key=>allowed.includes(key)) && required.every(key=>keys.includes(key));
  }
  function validateCatalogTrack(item, artist) {
    if (!hasExactKeys(item,["trackId","artistId","trackName","artistName","collectionName","previewUrl","artworkUrl100","trackViewUrl"],["primaryGenreName"]) || !isSafeInteger(item.trackId) || !isSafeInteger(item.artistId) || !artist.allowedArtistIds.includes(item.artistId) || !nonEmpty(item.trackName) || !nonEmpty(item.artistName) || !nonEmpty(item.collectionName) || ("primaryGenreName" in item && !nonEmpty(item.primaryGenreName))) return null;
    const previewUrl=validUrl(item.previewUrl,HOSTS.preview), artworkUrl=validUrl(item.artworkUrl100,HOSTS.artwork), trackUrl=validUrl(item.trackViewUrl,HOSTS.track);
    return previewUrl && artworkUrl && trackUrl ? Object.freeze({ trackId:item.trackId, trackName:item.trackName.trim(), artistName:item.artistName.trim(), collectionName:item.collectionName.trim(), genreName:nonEmpty(item.primaryGenreName) ? item.primaryGenreName.trim() : null, previewUrl, artworkUrl, trackUrl }) : null;
  }
  function validateCatalog(payload) {
    if (!hasExactKeys(payload,["schemaVersion","generatedAt","source","artists"],[]) || payload.schemaVersion!==SCHEMA_VERSION || !nonEmpty(payload.generatedAt)) return null;
    const generatedAt=new Date(payload.generatedAt); if (Number.isNaN(generatedAt.valueOf()) || generatedAt.toISOString()!==payload.generatedAt) return null;
    const sourceKeys=Object.keys(CATALOG_SOURCE);
    if (!hasExactKeys(payload.source,sourceKeys,[]) || sourceKeys.some(key=>payload.source[key]!==CATALOG_SOURCE[key])) return null;
    const expectedArtists=Object.values(artists);
    if (!Array.isArray(payload.artists) || payload.artists.length!==expectedArtists.length) return null;
    const catalog=new Map(), seenTerms=new Set(), seenIds=new Set();
    for (let index=0;index<expectedArtists.length;index+=1) {
      const expected=expectedArtists[index], entry=payload.artists[index];
      if (!hasExactKeys(entry,["searchTerm","primaryArtistId","allowedArtistIds","tracks"],[]) || entry.searchTerm!==expected.term || entry.primaryArtistId!==expected.primaryArtistId || seenTerms.has(entry.searchTerm) || seenIds.has(entry.primaryArtistId) || !Array.isArray(entry.allowedArtistIds) || entry.allowedArtistIds.length!==expected.allowedArtistIds.length || entry.allowedArtistIds.some((id,idIndex)=>id!==expected.allowedArtistIds[idIndex]) || !Array.isArray(entry.tracks)) return null;
      seenTerms.add(entry.searchTerm); seenIds.add(entry.primaryArtistId);
      const unique=new Map();
      entry.tracks.forEach(item=>{const track=validateCatalogTrack(item,expected);if(track&&!unique.has(track.trackId))unique.set(track.trackId,track);});
      if (unique.size===0) return null;
      catalog.set(expected.primaryArtistId,Object.freeze([...unique.values()]));
    }
    return catalog;
  }
  function validateCityPopCatalog(payload) {
    if (!Array.isArray(payload) || payload.length === 0) return null;
    const artistsSeen = new Set();
    const tracksSeen = new Set();
    const entries = [];
    for (const item of payload) {
      if (!isSafeInteger(item?.artistId) || artistsSeen.has(item.artistId)) return null;
      const track = validateCatalogTrack(item, { allowedArtistIds: [item.artistId] });
      if (!track || tracksSeen.has(track.trackId) || !new URL(track.trackUrl).pathname.startsWith("/jp/")) return null;
      artistsSeen.add(item.artistId);
      tracksSeen.add(track.trackId);
      entries.push({ artist: { label: track.artistName }, track });
    }
    return entries;
  }
  function chooseSeed(mood) {
    if (mood === "city-pop") return { shelf: cityPopShelf };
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
  function renderError() { dom.status.textContent=ERROR_MESSAGE; dom.retry.hidden=false; dom.retry.disabled=false; }
  function renderNoCandidates() { dom.status.textContent=NO_CANDIDATES_MESSAGE; dom.retry.hidden=false; dom.retry.disabled=false; }
  function renderTrack(track) {
    clearAudio(); currentTrackId=track.trackId; dom.artwork.src=track.artworkUrl; dom.artwork.alt="アルバムアートワーク"; dom.selection.textContent=currentShelf === cityPopShelf ? `${currentShelf.label}の棚から` : `${currentShelf.label}／${currentArtist.label}の棚から`; dom.track.textContent=track.trackName; dom.artist.textContent=track.artistName; dom.album.textContent=track.collectionName; dom.genre.textContent=track.genreName || ""; dom.genreRow.hidden=!track.genreName; dom.preview.src=track.previewUrl; dom.appleLink.href=track.trackUrl; dom.singleNote.hidden=candidates.length !== 1; dom.result.hidden=false; dom.status.textContent="今日の一曲です。"; scheduleResultScroll(track.trackId);
  }
  function nextTrack(initialArtist) {
    if (candidates.length === 0) return null;
    if (remainingIds.length === 0) {
      remainingIds = candidates.map(({ track }) => track.trackId).filter(id => id !== currentTrackId);
      if (remainingIds.length === 0) remainingIds = [currentTrackId];
    }
    const available = candidates.filter(({ track }) => remainingIds.includes(track.trackId));
    const artist = initialArtist ?? randomItem([...new Set(available.map(entry => entry.artist))]);
    const selection = randomItem(available.filter(entry => entry.artist === artist));
    if (!selection) return null;
    currentArtist = selection.artist;
    remainingIds = remainingIds.filter(id => id !== selection.track.trackId);
    return selection.track;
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
  async function fetchCatalog(requestGeneration, catalogUrl) {
    const controller=new AbortController(); let timeoutFired=false; activeRequest=controller;
    const timeout=window.setTimeout(()=>{timeoutFired=true;controller.abort();},REQUEST_TIMEOUT_MS);
    try {
      const response=await fetch(catalogUrl,{signal:controller.signal,cache:"no-store"});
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
  async function loadCatalog(requestGeneration, catalogUrl = CATALOG_URL) {
    if (catalogCache.has(catalogUrl)) return catalogCache.get(catalogUrl);
    if (catalogPromise) return catalogPromise;
    const pending=(async()=>{
      let payload=null, attempt=0;
      while (attempt<3) {
        attempt+=1;
        try { payload=await fetchCatalog(requestGeneration,catalogUrl); }
        catch (error) {
          if (error instanceof SelectionError && error.kind===ERROR_KIND.net && attempt<3) { if (!await waitForRetry(NET_RETRY_DELAYS_MS[attempt-1],requestGeneration)) return null; continue; }
          throw error;
        }
        break;
      }
      if (requestGeneration!==generation || payload===null) return null;
      const validated = catalogUrl === CITY_POP_CATALOG_URL ? validateCityPopCatalog(payload) : validateCatalog(payload);
      if (!validated) throw new SelectionError(ERROR_KIND.invalidResponse);
      catalogCache.set(catalogUrl, validated);
      return validated;
    })();
    catalogPromise=pending;
    try { return await pending; }
    finally { if (catalogPromise===pending) catalogPromise=null; }
  }
  async function search(seed) {
    if (isLoading) return;
    if (activeRequest) activeRequest.abort();
    const requestGeneration=++generation; lastSelection=seed; dom.retry.hidden=true; dom.status.textContent="一曲相談しています…"; setLoading(true); setRerollBusy(true);
    try {
      const isCityPop = seed.shelf === cityPopShelf;
      const catalog=await loadCatalog(requestGeneration,isCityPop ? CITY_POP_CATALOG_URL : CATALOG_URL); if (requestGeneration!==generation || catalog===null) return;
      currentShelf = seed.shelf;
      candidates = isCityPop ? catalog : currentShelf.artistKeys.flatMap(key => {
        const artist = artists[key];
        return catalog.get(artist.primaryArtistId).map(track => ({ artist, track }));
      });
      remainingIds = candidates.map(({ track }) => track.trackId);
      currentTrackId = null;
      const track = nextTrack(seed.artist);
      if (!track) throw new SelectionError(ERROR_KIND.invalidResponse);
      try { renderTrack(track); } catch (_error) { throw new SelectionError(ERROR_KIND.render); }
    } catch (error) { if (requestGeneration===generation) { if (error instanceof SelectionError && error.kind===ERROR_KIND.noCandidates) renderNoCandidates(); else renderError(); } }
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
  function clearSelection() { generation+=1; if(activeRequest) activeRequest.abort(); activeRequest=null; catalogPromise=null; setLoading(false); candidates=[]; remainingIds=[]; currentTrackId=null; currentShelf=null; currentArtist=null; lastSelection=null; scrollGeneration+=1; clearAudio(); dom.result.hidden=true; dom.retry.hidden=true; dom.status.textContent=""; setRerollBusy(false); }
  function reset() { generation+=1; if(activeRequest) activeRequest.abort(); activeRequest=null; catalogPromise=null; setLoading(false); candidates=[]; remainingIds=[]; currentTrackId=null; currentShelf=null; currentArtist=null; lastSelection=null; scrollGeneration+=1; clearAudio(); dom.result.hidden=true; dom.retry.hidden=true; dom.status.textContent=""; setRerollBusy(false); document.querySelectorAll('input[name="mood"]').forEach(input=>{input.checked=false;}); }
  const required=Object.values(dom);
  if (required.some(value=>!value) || !validConfiguration()) { if(dom.status) dom.status.textContent=ERROR_MESSAGE; return; }
  setRerollBusy(false);
  dom.form.addEventListener("submit",event=>{event.preventDefault();startSelected();});
  document.querySelectorAll('input[name="mood"]').forEach(input=>input.addEventListener("change",clearSelection));
  dom.retry.addEventListener("click",()=>{catalogCache.delete(lastSelection?.shelf === cityPopShelf ? CITY_POP_CATALOG_URL : CATALOG_URL);catalogPromise=null;if(lastSelection) search(lastSelection); else startSelected();});
  dom.reroll.addEventListener("click",handleReroll);
  dom.reset.addEventListener("click",reset);
})();
