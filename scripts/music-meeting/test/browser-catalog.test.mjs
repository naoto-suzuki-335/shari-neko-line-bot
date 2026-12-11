import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const scriptPath = path.join(root, "docs/music-meeting/music-meeting.js");
const catalogPath = path.join(root, "docs/music-meeting/data/catalog.json");
const originalSource = await readFile(scriptPath, "utf8");
const cityPopCatalog = JSON.parse(await readFile(path.join(root, "docs/music-meeting/data/city-pop.json"), "utf8"));
const realCatalog = JSON.parse(await readFile(catalogPath, "utf8"));

function clone(value) { return structuredClone(value); }

function harness() {
  const marker = "  const required=Object.values(dom);";
  const injection = `
  Object.assign(globalThis.__hooks,{
    CATALOG_URL,ERROR_MESSAGE,ERROR_KIND,SelectionError,validateCatalog,validateCityPopCatalog,loadCatalog,nextTrack,chooseSeed,CITY_POP_CATALOG_URL,
    setGeneration:value=>{generation=value;},
    cancelPending:()=>{generation+=1;if(activeRequest)activeRequest.abort();activeRequest=null;catalogPromise=null;return generation;},
    clearCatalogCache:()=>{catalogCache.clear();catalogPromise=null;},
    setDrawState:value=>{candidates=value.candidates;remainingIds=value.remainingIds;currentTrackId=value.currentTrackId;},
    setCurrentTrackId:value=>{currentTrackId=value;},
    getDrawState:()=>({remainingIds:[...remainingIds],currentTrackId,currentArtistLabel:currentArtist?.label ?? null})
  });
  return;
${marker}`;
  assert.ok(originalSource.includes(marker));
  const scheduled = [];
  let fetchCalls = 0;
  let fetchImpl = async () => { throw new Error("fetch mock not set"); };
  const document = {
    getElementById: () => ({}),
    querySelectorAll: () => [],
    querySelector: () => null,
    documentElement: { scrollHeight: 0 }
  };
  const window = {
    setTimeout(callback, delay) {
      const id = scheduled.length + 1;
      scheduled.push({ id, delay });
      if (delay !== 15000) queueMicrotask(callback);
      return id;
    },
    clearTimeout() {},
    innerHeight: 0,
    scrollY: 0
  };
  const context = vm.createContext({
    __hooks: {}, AbortController, Date, Error, Map, Math, Number, Object, Promise, Set, String,
    Symbol, URL, window, document, fetch: (...args) => { fetchCalls += 1; return fetchImpl(...args); },
    requestAnimationFrame: () => {}, structuredClone
  });
  vm.runInContext(originalSource.replace(marker, injection), context, { filename: scriptPath });
  return {
    hooks: context.__hooks,
    scheduled,
    getFetchCalls() { return fetchCalls; },
    setFetch(value) { fetchImpl = value; }
  };
}

function response(body, { ok = true, jsonError = false } = {}) {
  return {
    ok,
    async json() {
      if (jsonError) throw new Error("invalid json detail");
      return clone(body);
    }
  };
}

async function loadWith(h, fetchImpl) {
  h.setFetch(fetchImpl);
  h.hooks.setGeneration(1);
  return h.hooks.loadCatalog(1);
}

test("固定URLをno-storeで1回取得し、正常カタログを受理する", async () => {
  const h = harness();
  const requests = [];
  const catalog = await loadWith(h, async (url, options) => {
    requests.push({ url, options });
    return response(realCatalog);
  });
  assert.equal(catalog.size, 15);
  assert.equal(requests.length, 1);
  assert.equal(requests[0].url, "./data/catalog.json");
  assert.equal(requests[0].options.cache, "no-store");
  assert.equal("credentials" in requests[0].options, false);
  assert.equal("headers" in requests[0].options, false);
});

test("初期化だけでは取得せず、同時取得は進行中Promiseを共有する", async () => {
  const h = harness();
  assert.equal(h.getFetchCalls(), 0);
  let resolveFetch;
  h.setFetch(() => new Promise(resolve => { resolveFetch = resolve; }));
  h.hooks.setGeneration(1);
  const first = h.hooks.loadCatalog(1);
  const second = h.hooks.loadCatalog(1);
  assert.equal(h.getFetchCalls(), 1);
  resolveFetch(response(realCatalog));
  const [firstCatalog, secondCatalog] = await Promise.all([first, second]);
  assert.equal(firstCatalog, secondCatalog);
  assert.equal(h.getFetchCalls(), 1);
});

test("世代変更時は旧取得を破棄し、新世代が旧Promiseを共有しない", async () => {
  const h = harness();
  let calls = 0;
  h.setFetch(async (_url, { signal }) => {
    calls += 1;
    if (calls === 1) {
      return new Promise((_resolve, reject) => {
        signal.addEventListener("abort", () => reject(new Error("aborted")), { once: true });
      });
    }
    return response(realCatalog);
  });
  h.hooks.setGeneration(1);
  const oldLoad = h.hooks.loadCatalog(1);
  const newGeneration = h.hooks.cancelPending();
  const newLoad = h.hooks.loadCatalog(newGeneration);
  assert.equal(await oldLoad, null);
  assert.equal((await newLoad).size, 15);
  assert.equal(calls, 2);
});

test("固定相対URLをページURL基準で解決し、リポジトリ名を埋め込まない", () => {
  const h = harness();
  assert.equal(h.hooks.CATALOG_URL, "./data/catalog.json");
  assert.equal(
    new URL(h.hooks.CATALOG_URL, "https://example.test/music-meeting/").pathname,
    "/music-meeting/data/catalog.json"
  );
  assert.equal(
    new URL(
      h.hooks.CATALOG_URL,
      "https://naoto-suzuki-335.github.io/shari-neko-line-bot/music-meeting/"
    ).pathname,
    "/shari-neko-line-bot/music-meeting/data/catalog.json"
  );
  assert.equal(h.hooks.CATALOG_URL.includes("shari-neko-line-bot"), false);
  assert.equal(/[?#]/.test(h.hooks.CATALOG_URL), false);
});

test("ネットワークエラーだけ500ms、1000ms後に最大3要求する", async () => {
  const h = harness();
  let calls = 0;
  const catalog = await loadWith(h, async () => {
    calls += 1;
    if (calls < 3) throw new TypeError("network detail");
    return response(realCatalog);
  });
  assert.equal(catalog.size, 15);
  assert.equal(calls, 3);
  assert.deepEqual(h.scheduled.filter(item => item.delay !== 15000).map(item => item.delay), [500, 1000]);

  const failed = harness();
  let failedCalls = 0;
  await assert.rejects(loadWith(failed, async () => { failedCalls += 1; throw new TypeError("network detail"); }));
  assert.equal(failedCalls, 3);
});

test("HTTPとJSON解析失敗は再試行しない", async () => {
  for (const fetchImpl of [
    async () => response({}, { ok: false }),
    async () => response({}, { jsonError: true })
  ]) {
    const h = harness();
    let calls = 0;
    await assert.rejects(loadWith(h, async (...args) => { calls += 1; return fetchImpl(...args); }));
    assert.equal(calls, 1);
  }
});

test("schemaVersion、generatedAt、sourceの不一致を拒否する", () => {
  const h = harness();
  for (const catalog of [
    { ...clone(realCatalog), schemaVersion: 2 },
    { ...clone(realCatalog), generatedAt: "invalid" },
    { ...clone(realCatalog), source: { ...realCatalog.source, limit: "24" } },
    { ...clone(realCatalog), unknown: true }
  ]) assert.equal(h.hooks.validateCatalog(catalog), null);
});

test("アーティストの欠損、余分、重複、固定値不一致を拒否する", () => {
  const h = harness();
  const missing = clone(realCatalog); missing.artists.pop();
  const extra = clone(realCatalog); extra.artists.push(clone(extra.artists[0]));
  const duplicate = clone(realCatalog); duplicate.artists[1] = clone(duplicate.artists[0]);
  const wrongTerm = clone(realCatalog); wrongTerm.artists[0].searchTerm = "Other";
  const wrongId = clone(realCatalog); wrongId.artists[0].primaryArtistId = 1;
  const unknown = clone(realCatalog); unknown.artists[0].unknown = true;
  for (const catalog of [missing, extra, duplicate, wrongTerm, wrongId, unknown]) {
    assert.equal(h.hooks.validateCatalog(catalog), null);
  }
});

test("一部の不正候補を除外し、全候補不正と候補0件を拒否する", () => {
  const h = harness();
  const partial = clone(realCatalog);
  partial.artists[0].tracks[0].unknown = true;
  const validated = h.hooks.validateCatalog(partial);
  assert.ok(validated);
  assert.equal(validated.get(partial.artists[0].primaryArtistId).length, partial.artists[0].tracks.length - 1);
  const empty = clone(realCatalog); empty.artists[0].tracks = [];
  const allInvalid = clone(realCatalog); allInvalid.artists[0].tracks.forEach(track => { track.trackName = ""; });
  assert.equal(h.hooks.validateCatalog(empty), null);
  assert.equal(h.hooks.validateCatalog(allInvalid), null);
});

test("用途別host、userinfo、明示portを拒否する", () => {
  const mutations = [
    track => { track.previewUrl = "https://example.com/audio.m4a"; },
    track => { track.previewUrl = "https://user@audio-ssl.itunes.apple.com/audio.m4a"; },
    track => { track.previewUrl = "https://audio-ssl.itunes.apple.com:443/audio.m4a"; },
    track => { track.artworkUrl100 = "https://music.apple.com/image.jpg"; },
    track => { track.trackViewUrl = "https://music.apple.com.example.com/track"; }
  ];
  for (const mutate of mutations) {
    const h = harness();
    const catalog = clone(realCatalog);
    catalog.artists[0].tracks = [clone(catalog.artists[0].tracks[0])];
    mutate(catalog.artists[0].tracks[0]);
    assert.equal(h.hooks.validateCatalog(catalog), null);
  }
});

test("正常取得後はメモリ再利用し、明示破棄後だけ再取得する", async () => {
  const h = harness();
  let calls = 0;
  h.setFetch(async () => { calls += 1; return response(realCatalog); });
  h.hooks.setGeneration(1);
  const first = await h.hooks.loadCatalog(1);
  const second = await h.hooks.loadCatalog(1);
  assert.equal(first, second);
  assert.equal(calls, 1);
  h.hooks.clearCatalogCache();
  await h.hooks.loadCatalog(1);
  assert.equal(calls, 2);
});

test("気分変更と再抽選はカタログを破棄せずfetchしない", () => {
  const clearSelectionSource = originalSource.slice(
    originalSource.indexOf("function clearSelection"),
    originalSource.indexOf("function reset")
  );
  const rerollSource = originalSource.slice(
    originalSource.indexOf("function handleReroll"),
    originalSource.indexOf("function clearSelection")
  );
  assert.equal(/fetch\(|loadCatalog\(|catalogCache\s*=\s*null/.test(clearSelectionSource), false);
  assert.match(clearSelectionSource, /catalogPromise=null/);
  assert.equal(/fetch\(|loadCatalog\(/.test(rerollSource), false);
  assert.match(originalSource, /dom\.retry\.addEventListener\("click",\(\)=>\{catalogCache\.delete\(.*catalogPromise=null;/);
});

test("棚全体を一巡して同じアーティストの別曲と別アーティストを選ぶ", () => {
  const h = harness();
  const artistA = { label: "Artist A" };
  const artistB = { label: "Artist B" };
  const values = [
    { artist: artistA, track: { trackId: 1 } },
    { artist: artistA, track: { trackId: 2 } },
    { artist: artistB, track: { trackId: 3 } }
  ];
  h.hooks.setDrawState({ candidates: values, remainingIds: [1, 2, 3], currentTrackId: null });
  const firstRound = [];
  for (let index=0;index<3;index+=1) {
    const track=h.hooks.nextTrack();
    firstRound.push({ trackId:track.trackId, artistLabel:h.hooks.getDrawState().currentArtistLabel });
    h.hooks.setCurrentTrackId(track.trackId);
  }
  assert.equal(new Set(firstRound.map(entry=>entry.trackId)).size, 3);
  assert.deepEqual(firstRound.filter(entry=>entry.artistLabel==="Artist A").map(entry=>entry.trackId).sort(), [1, 2]);
  assert.equal(firstRound.some(entry=>entry.artistLabel==="Artist B" && entry.trackId===3), true);
  const afterRound=h.hooks.nextTrack().trackId;
  assert.notEqual(afterRound, firstRound.at(-1).trackId);
  h.hooks.setDrawState({ candidates: [{ artist:artistA, track:{ trackId:9 } }], remainingIds: [9], currentTrackId: 9 });
  assert.equal(h.hooks.nextTrack().trackId, 9);
});

test("正式エラー文を維持し、禁止APIとApple直接検索を含まない", () => {
  const h = harness();
  assert.equal(h.hooks.ERROR_MESSAGE, "選曲はただいま毛づくろい中です。");
  assert.equal(originalSource.includes("fetch(apiUrl"), false);
  assert.equal(originalSource.includes("URLSearchParams"), false);
  assert.equal(/localStorage|sessionStorage|indexedDB|caches\.open|\.play\(/.test(originalSource), false);
  assert.equal(/artwork\.alt=`/.test(originalSource), false);
  assert.equal((originalSource.match(/\bfetch\(/g) || []).length, 1);
});

test("シティポップ棚は専用データを読み、既存棚やおまかせの対象と混ざらない", async () => {
  const h = harness();
  const { CATALOG_URL, CITY_POP_CATALOG_URL, chooseSeed, loadCatalog } = h.hooks;
  assert.equal(chooseSeed("city-pop").shelf.label, "エモいシティポップ");
  assert.equal(chooseSeed("night").shelf.label, "夜にゆっくり聴きたい");
  assert.equal(chooseSeed("omakase").shelf.artistKeys.length, 3);

  const requests = [];
  h.hooks.setGeneration(1);
  h.setFetch(async url => {
    requests.push(url);
    return response(url === CITY_POP_CATALOG_URL ? cityPopCatalog : realCatalog);
  });
  assert.equal((await loadCatalog(1, CITY_POP_CATALOG_URL)).length, cityPopCatalog.length);
  assert.equal((await loadCatalog(1)).size, 15);
  await loadCatalog(1, CITY_POP_CATALOG_URL);
  assert.deepEqual(requests, [CITY_POP_CATALOG_URL, CATALOG_URL]);
  assert.equal(h.hooks.validateCityPopCatalog([...cityPopCatalog, cityPopCatalog[0]]), null);
});
