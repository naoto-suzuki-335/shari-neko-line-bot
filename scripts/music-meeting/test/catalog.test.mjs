import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, readdir, rename, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import {
  API_ENDPOINT, API_PARAMETERS, ARTISTS, CATALOG_OUTPUT_PATH,
  REQUEST_INTERVAL_MS, REQUEST_TIMEOUT_MS, SCHEMA_VERSION,
  buildSearchUrl, validateArtistConfiguration
} from "../catalog-config.mjs";
import { collectCatalog, generateCatalog, writeCatalogAtomically } from "../generate-catalog.mjs";
import { validateApiPayload, validateAppleUrl, validateCatalog } from "../validate-catalog.mjs";

const EXPECTED_ARTISTS = [
  ["Carpenters", 117982008], ["Burt Bacharach", 39042], ["Bill Evans", 117975],
  ["Pat Metheny", 113526], ["Jim Hall", 125367], ["Keith Jarrett", 72348],
  ["Stevie Wonder", 46726], ["Jamiroquai", 475902], ["The Brand New Heavies", 4392985],
  ["Steely Dan", 59606], ["Donny Hathaway", 259459], ["Joni Mitchell", 203373],
  ["Chick Corea", 117338], ["John Coltrane", 120199], ["Jeff Beck", 476310]
];
const REAL_FILE_SYSTEM = { mkdir, readFile, rename, rm, writeFile };

function apiTrack(artist, trackId = artist.primaryArtistId * 10) {
  return {
    wrapperType: "track", kind: "song", trackExplicitness: "notExplicit",
    trackId, artistId: artist.primaryArtistId, trackName: `Track ${trackId}`,
    artistName: artist.searchTerm, collectionName: `Album ${trackId}`,
    primaryGenreName: "Jazz",
    previewUrl: `https://audio-ssl.itunes.apple.com/audio/${trackId}.m4a`,
    artworkUrl100: `https://is1-ssl.mzstatic.com/image/${trackId}/100x100bb.jpg`,
    trackViewUrl: `https://music.apple.com/jp/album/example/${trackId}`,
    rawFieldMustNotBeSaved: "must not be saved"
  };
}

function mockResponse(artist, extraResults = []) {
  const results = [apiTrack(artist), ...extraResults];
  return { ok: true, status: 200, json: async () => ({ resultCount: results.length, results }) };
}

function inertTimers() {
  let nextId = 0;
  const scheduled = [];
  const cleared = [];
  return {
    scheduled, cleared,
    setTimeoutImpl(callback, milliseconds) {
      const id = ++nextId;
      scheduled.push({ id, callback, milliseconds });
      return id;
    },
    clearTimeoutImpl(id) { cleared.push(id); }
  };
}

async function makeCatalog(generatedAt = "2026-12-02T01:02:03.000Z") {
  let callIndex = 0;
  const timers = inertTimers();
  return collectCatalog({
    sleep: async () => {},
    fetchImpl: async () => mockResponse(ARTISTS[callIndex++]),
    now: () => new Date(generatedAt),
    setTimeoutImpl: timers.setTimeoutImpl,
    clearTimeoutImpl: timers.clearTimeoutImpl
  });
}

async function withTemporaryCatalog(callback) {
  const directory = await mkdtemp(path.join(os.tmpdir(), "music-catalog-test-"));
  const outputPath = path.join(directory, "catalog.json");
  await writeFile(outputPath, "existing catalog\n", "utf8");
  try { await callback({ directory, outputPath }); }
  finally { await rm(directory, { recursive: true, force: true }); }
}

test("固定15件、artistId、検索語を厳密に検証する", () => {
  assert.equal(ARTISTS.length, 15);
  assert.deepEqual(ARTISTS.map((artist) => [artist.searchTerm, artist.primaryArtistId]), EXPECTED_ARTISTS);
  for (const artist of ARTISTS) assert.deepEqual([...artist.allowedArtistIds], [artist.primaryArtistId]);
  assert.equal(validateArtistConfiguration(), ARTISTS);
  const duplicateId = ARTISTS.map((artist) => ({ ...artist, allowedArtistIds: [...artist.allowedArtistIds] }));
  duplicateId[1].primaryArtistId = duplicateId[0].primaryArtistId;
  duplicateId[1].allowedArtistIds = [duplicateId[0].primaryArtistId];
  assert.throws(() => validateArtistConfiguration(duplicateId), /Invalid artist configuration/);
  const duplicateTerm = ARTISTS.map((artist) => ({ ...artist, allowedArtistIds: [...artist.allowedArtistIds] }));
  duplicateTerm[1].searchTerm = duplicateTerm[0].searchTerm;
  assert.throws(() => validateArtistConfiguration(duplicateTerm), /Invalid artist configuration/);
  assert.throws(() => validateArtistConfiguration(ARTISTS.slice(0, 14)), /Invalid artist configuration/);
  assert.throws(() => validateArtistConfiguration([...ARTISTS, ARTISTS[0]]), /Invalid artist configuration/);
});

test("固定endpointと固定API条件だけでURLを生成する", () => {
  for (const artist of ARTISTS) {
    const url = buildSearchUrl(artist);
    assert.equal(url.origin + url.pathname, API_ENDPOINT);
    assert.deepEqual(Object.fromEntries(url.searchParams), { term: artist.searchTerm, ...API_PARAMETERS });
  }
  assert.throws(() => buildSearchUrl({ ...ARTISTS[0] }), /Unknown artist configuration/);
  assert.equal(CATALOG_OUTPUT_PATH,
    fileURLToPath(new URL("../../../docs/music-meeting/data/catalog.json", import.meta.url)));
});

test("15件を直列取得し要求開始間隔を4秒以上にする", async () => {
  const events = [];
  const timers = inertTimers();
  const signals = new Set();
  let active = 0;
  const catalog = await collectCatalog({
    sleep: async (milliseconds) => events.push(["sleep", milliseconds]),
    fetchImpl: async (url, options) => {
      assert.equal(active, 0);
      active += 1;
      const index = events.filter(([type]) => type === "fetch").length;
      const artist = ARTISTS[index];
      events.push(["fetch", new URL(url).searchParams.get("term")]);
      assert.equal(options.redirect, "manual");
      assert.equal(options.signal instanceof AbortSignal, true);
      assert.equal(options.signal.aborted, false);
      signals.add(options.signal);
      active -= 1;
      return mockResponse(artist);
    },
    now: () => new Date("2026-12-02T00:00:00.000Z"),
    setTimeoutImpl: timers.setTimeoutImpl,
    clearTimeoutImpl: timers.clearTimeoutImpl
  });
  assert.equal(events.filter(([type]) => type === "fetch").length, 15);
  assert.deepEqual(events.filter(([type]) => type === "sleep"), Array(14).fill(["sleep", REQUEST_INTERVAL_MS]));
  const expectedEvents = [["fetch", ARTISTS[0].searchTerm]];
  for (const artist of ARTISTS.slice(1)) expectedEvents.push(["sleep", REQUEST_INTERVAL_MS], ["fetch", artist.searchTerm]);
  assert.deepEqual(events, expectedEvents);
  assert.equal(REQUEST_INTERVAL_MS >= 4000, true);
  assert.equal(signals.size, 15);
  assert.deepEqual(timers.scheduled.map(({ milliseconds }) => milliseconds), Array(15).fill(REQUEST_TIMEOUT_MS));
  assert.deepEqual(timers.cleared, timers.scheduled.map(({ id }) => id));
  assert.equal(catalog.schemaVersion, SCHEMA_VERSION);
  assert.equal(catalog.generatedAt, "2026-12-02T00:00:00.000Z");
  assert.equal("expiresAt" in catalog, false);
});

test("15秒タイムアウトで中止し、自動再試行せずタイマーを解放する", async () => {
  let calls = 0;
  let timeoutCallback;
  const cleared = [];
  await assert.rejects(collectCatalog({
    sleep: async () => {},
    fetchImpl: async (_url, { signal }) => {
      calls += 1;
      queueMicrotask(timeoutCallback);
      return new Promise((_resolve, reject) => {
        signal.addEventListener("abort", () => reject(new Error("private network detail")), { once: true });
      });
    },
    setTimeoutImpl(callback, milliseconds) {
      assert.equal(milliseconds, REQUEST_TIMEOUT_MS);
      timeoutCallback = callback;
      return 77;
    },
    clearTimeoutImpl(id) { cleared.push(id); }
  }), /Apple API request failed/);
  assert.equal(calls, 1);
  assert.deepEqual(cleared, [77]);
});

test("redirectと非2xxを失敗扱いにし、自動再試行しない", async () => {
  for (const status of [301, 404, 500]) {
    let calls = 0;
    const timers = inertTimers();
    await assert.rejects(collectCatalog({
      sleep: async () => {},
      fetchImpl: async () => { calls += 1; return { ok: false, status, json: async () => ({ private: "body" }) }; },
      setTimeoutImpl: timers.setTimeoutImpl,
      clearTimeoutImpl: timers.clearTimeoutImpl
    }), /Apple API returned an error/);
    assert.equal(calls, 1);
    assert.deepEqual(timers.cleared, [1]);
  }
});

test("不正候補を除外し、検証済み最小項目だけを保存対象にする", () => {
  const artist = ARTISTS[0];
  const valid = apiTrack(artist, 101);
  const explicit = { ...apiTrack(artist, 102), trackExplicitness: "explicit" };
  const wrongArtist = { ...apiTrack(artist, 103), artistId: 115059 };
  const wrongHost = { ...apiTrack(artist, 104), previewUrl: "https://evil.example/audio.m4a" };
  const duplicate = { ...apiTrack(artist, 101), trackName: "Duplicate" };
  const tracks = validateApiPayload({ resultCount: 5, results: [valid, explicit, wrongArtist, wrongHost, duplicate] }, artist);
  assert.equal(tracks.length, 1);
  assert.deepEqual(Object.keys(tracks[0]).sort(), [
    "artistId", "artistName", "artworkUrl100", "collectionName", "previewUrl",
    "primaryGenreName", "trackId", "trackName", "trackViewUrl"
  ].sort());
  assert.equal("rawFieldMustNotBeSaved" in tracks[0], false);
});

test("URLを元authorityとURLオブジェクトの両方で厳密に検証する", () => {
  const host = "audio-ssl.itunes.apple.com";
  assert.equal(validateAppleUrl(`https://${host}/audio.m4a`, host), `https://${host}/audio.m4a`);
  for (const value of [
    `https://${host}:443/audio.m4a`, `https://${host}:444/audio.m4a`,
    `https://user@${host}/audio.m4a`, `https://${host}.example.com/audio.m4a`,
    `https://example.com/${host}/audio.m4a`, `https://${host}\\@example.com/audio.m4a`
  ]) assert.equal(validateAppleUrl(value, host), null);
});

test("APIトップレベルとカタログの不明キー・欠損・余分を拒否する", async () => {
  assert.throws(() => validateApiPayload({ resultCount: 1, results: [] }, ARTISTS[0]), /Invalid API response/);
  assert.throws(() => validateApiPayload({ resultCount: -1, results: [] }, ARTISTS[0]), /Invalid API response/);
  const catalog = await makeCatalog();
  assert.throws(() => validateCatalog({ ...catalog, unknown: true }), /Invalid catalog structure/);
  assert.throws(() => validateCatalog({ ...catalog, source: { ...catalog.source, unknown: true } }), /Invalid catalog source/);
  assert.throws(() => validateCatalog({ ...catalog, artists: catalog.artists.slice(0, 14) }), /Invalid catalog artists/);
  assert.throws(() => validateCatalog({ ...catalog, artists: [...catalog.artists, catalog.artists[0]] }), /Invalid catalog artists/);
  const emptyTracks = structuredClone(catalog);
  emptyTracks.artists[0].tracks = [];
  assert.throws(() => validateCatalog(emptyTracks), /Catalog artist configuration mismatch/);
  const unknownTrackKey = structuredClone(catalog);
  unknownTrackKey.artists[0].tracks[0].unknown = true;
  assert.throws(() => validateCatalog(unknownTrackKey), /Invalid catalog track/);
});

test("trackIdは現行抽選単位に合わせアーティスト内で重複排除する", async () => {
  const catalog = await makeCatalog();
  catalog.artists[1].tracks[0].trackId = catalog.artists[0].tracks[0].trackId;
  assert.equal(validateCatalog(catalog), catalog);
  const duplicateWithinArtist = structuredClone(catalog);
  duplicateWithinArtist.artists[0].tracks.push(structuredClone(duplicateWithinArtist.artists[0].tracks[0]));
  assert.throws(() => validateCatalog(duplicateWithinArtist), /Invalid catalog track/);
});

test("通信失敗時は再試行せず既存catalogを変更しない", async () => {
  await withTemporaryCatalog(async ({ directory, outputPath }) => {
    let calls = 0;
    const timers = inertTimers();
    await assert.rejects(generateCatalog({
      outputPath, sleep: async () => {},
      fetchImpl: async () => {
        calls += 1;
        if (calls === 5) throw new Error("network detail");
        return mockResponse(ARTISTS[calls - 1]);
      },
      setTimeoutImpl: timers.setTimeoutImpl,
      clearTimeoutImpl: timers.clearTimeoutImpl
    }), /Apple API request failed/);
    assert.equal(calls, 5);
    assert.equal(await readFile(outputPath, "utf8"), "existing catalog\n");
    assert.deepEqual(await readdir(directory), ["catalog.json"]);
  });
});

test("成功時だけ既存catalogを置換し一時ファイルを残さない", async () => {
  await withTemporaryCatalog(async ({ directory, outputPath }) => {
    const catalog = await makeCatalog();
    await writeCatalogAtomically(catalog, outputPath);
    const written = JSON.parse(await readFile(outputPath, "utf8"));
    assert.equal(validateCatalog(written), written);
    assert.deepEqual(await readdir(directory), ["catalog.json"]);
  });
});

test("検証・書込・再読込・置換の失敗時は旧内容を保ち一時ファイルを消す", async (t) => {
  const catalog = await makeCatalog();
  const cases = [
    { name: "validation", value: { ...catalog, unknown: true }, fileSystem: REAL_FILE_SYSTEM },
    { name: "write", value: catalog, fileSystem: { ...REAL_FILE_SYSTEM, writeFile: async () => { throw new Error("write failed"); } } },
    { name: "reread", value: catalog, fileSystem: {
      ...REAL_FILE_SYSTEM,
      readFile: async (filePath, encoding) => {
        if (String(filePath).endsWith(".tmp")) throw new Error("read failed");
        return readFile(filePath, encoding);
      }
    } },
    { name: "replace", value: catalog, fileSystem: { ...REAL_FILE_SYSTEM, rename: async () => { throw new Error("replace failed"); } } }
  ];
  for (const scenario of cases) {
    await t.test(scenario.name, async () => {
      await withTemporaryCatalog(async ({ directory, outputPath }) => {
        await assert.rejects(writeCatalogAtomically(scenario.value, outputPath, {
          fileSystem: scenario.fileSystem,
          createTemporaryId: () => `${scenario.name}-id`
        }));
        assert.equal(await readFile(outputPath, "utf8"), "existing catalog\n");
        assert.deepEqual(await readdir(directory), ["catalog.json"]);
      });
    });
  }
});
