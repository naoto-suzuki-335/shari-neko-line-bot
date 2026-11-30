import assert from "node:assert/strict";
import test from "node:test";

import worker, { ARTISTS, buildUpstreamUrl } from "../src/index.js";

const ALLOWED_ORIGIN = "https://naoto-suzuki-335.github.io";
const ENV = Object.freeze({ ALLOWED_ORIGIN });
const ENDPOINT = "https://proxy.example/v1/search";
const originalFetch = globalThis.fetch;

function request(query = "artistId=117982008", options = {}) {
  return new Request(`${ENDPOINT}${query ? `?${query}` : ""}`, {
    method: options.method || "GET",
    headers: { Origin: options.origin || ALLOWED_ORIGIN }
  });
}

async function withFetch(mock, callback) {
  globalThis.fetch = mock;
  try {
    return await callback();
  } finally {
    globalThis.fetch = originalFetch;
  }
}

test("15件すべてのartistIdから固定upstream URLを生成する", () => {
  assert.equal(Object.keys(ARTISTS).length, 15);
  for (const [artistId, term] of Object.entries(ARTISTS)) {
    const url = buildUpstreamUrl(artistId);
    assert.equal(url.origin + url.pathname, "https://itunes.apple.com/search");
    assert.deepEqual(Object.fromEntries(url.searchParams), {
      term,
      country: "jp",
      media: "music",
      entity: "song",
      attribute: "artistTerm",
      explicit: "No",
      limit: "25"
    });
  }
});

test("15件すべてのartistIdをhandlerが受理する", async () => {
  let calls = 0;
  await withFetch(async () => {
    calls += 1;
    return new Response('{"resultCount":0,"results":[]}', { status: 200 });
  }, async () => {
    for (const artistId of Object.keys(ARTISTS)) {
      const result = await worker.fetch(request(`artistId=${artistId}`), ENV);
      assert.equal(result.status, 200);
    }
  });
  assert.equal(calls, 15);
});

test("未登録または欠損artistIdは400でupstreamを呼ばない", async () => {
  let calls = 0;
  await withFetch(async () => { calls += 1; }, async () => {
    assert.equal((await worker.fetch(request("artistId=999"), ENV)).status, 400);
    assert.equal((await worker.fetch(request(""), ENV)).status, 400);
  });
  assert.equal(calls, 0);
});

test("空文字または重複artistIdは400でupstreamを呼ばない", async () => {
  let calls = 0;
  await withFetch(async () => { calls += 1; }, async () => {
    assert.equal((await worker.fetch(request("artistId="), ENV)).status, 400);
    assert.equal((await worker.fetch(request("artistId=39042&artistId=117975"), ENV)).status, 400);
    assert.equal((await worker.fetch(request("artistId=39042&artistId=39042"), ENV)).status, 400);
  });
  assert.equal(calls, 0);
});

test("任意URLやtermはupstream指定に使用しない", async () => {
  let fetchedUrl = "";
  await withFetch(async (url) => {
    fetchedUrl = String(url);
    return new Response('{"resultCount":0,"results":[]}', { status: 200 });
  }, async () => {
    const result = await worker.fetch(request("artistId=39042&term=Injected&url=https%3A%2F%2Fevil.example&diagnostic=1"), ENV);
    assert.equal(result.status, 200);
    assert.equal(result.headers.get("X-Shari-Diagnostic"), null);
  });
  const url = new URL(fetchedUrl);
  assert.equal(url.origin + url.pathname, "https://itunes.apple.com/search");
  assert.equal(url.searchParams.get("term"), "Burt Bacharach");
  assert.equal(url.searchParams.has("url"), false);
  assert.equal(url.searchParams.has("diagnostic"), false);
});

test("許可Origin、OPTIONS、POSTを制御する", async () => {
  const allowed = await withFetch(async () => new Response("{}"), () => worker.fetch(request(), ENV));
  assert.equal(allowed.headers.get("Access-Control-Allow-Origin"), ALLOWED_ORIGIN);

  const forbidden = await worker.fetch(request(undefined, { origin: "https://evil.example" }), ENV);
  assert.equal(forbidden.status, 403);
  assert.equal(forbidden.headers.get("Access-Control-Allow-Origin"), null);

  const preflight = await worker.fetch(request(undefined, { method: "OPTIONS" }), ENV);
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get("Access-Control-Allow-Origin"), ALLOWED_ORIGIN);

  const post = await worker.fetch(request(undefined, { method: "POST" }), ENV);
  assert.equal(post.status, 405);

  const missingOrigin = await worker.fetch(new Request(ENDPOINT), ENV);
  assert.equal(missingOrigin.status, 403);

  const otherPath = await worker.fetch(new Request("https://proxy.example/other", {
    headers: { Origin: ALLOWED_ORIGIN }
  }), ENV);
  assert.equal(otherPath.status, 404);
  assert.equal(otherPath.headers.get("Access-Control-Allow-Origin"), ALLOWED_ORIGIN);
});

test("ALLOWED_ORIGIN未設定時はfail closed", async () => {
  assert.equal((await worker.fetch(request(), {})).status, 403);
  assert.equal((await worker.fetch(request(), undefined)).status, 403);
});

test("upstream 200のJSON本文を返し、1回だけfetchする", async () => {
  const body = '{"resultCount":0,"results":[]}';
  let calls = 0;
  const result = await withFetch(async (_url, options) => {
    calls += 1;
    assert.equal(options.redirect, "manual");
    return new Response(body, { status: 200, headers: { "Content-Type": "application/json" } });
  }, () => worker.fetch(request(), ENV));
  assert.equal(calls, 1);
  assert.equal(result.status, 200);
  assert.equal(await result.text(), body);
  assert.match(result.headers.get("Content-Type"), /^application\/json/);
  assert.equal(result.headers.get("Cache-Control"), "no-store");
});

for (const body of ["<html>not json</html>", "{invalid json"] ) {
  test("upstream 200の不正JSONは固定503", async () => {
    let calls = 0;
    const result = await withFetch(async () => {
      calls += 1;
      return new Response(body, { status: 200, headers: { "Content-Type": "text/html" } });
    }, () => worker.fetch(request(), ENV));
    assert.equal(calls, 1);
    assert.equal(result.status, 503);
    assert.equal(await result.text(), '{"error":"upstream_unavailable"}');
    assert.equal(result.headers.get("Access-Control-Allow-Origin"), ALLOWED_ORIGIN);
    assert.equal(result.headers.get("Cache-Control"), "no-store");
  });
}

for (const status of [301, 404, 500]) {
  test(`upstream ${status}は詳細を隠した503`, async () => {
    let calls = 0;
    const result = await withFetch(async () => {
      calls += 1;
      return new Response("upstream-secret-body", { status });
    }, () => worker.fetch(request(), ENV));
    const body = await result.text();
    assert.equal(calls, 1);
    assert.equal(result.status, 503);
    assert.equal(result.headers.get("Cache-Control"), "no-store");
    assert.equal(body, '{"error":"upstream_unavailable"}');
    assert.doesNotMatch(body, /upstream-secret-body|itunes\.apple\.com/);
  });
}

test("upstream fetch例外は例外文を隠した503で再試行しない", async () => {
  let calls = 0;
  const result = await withFetch(async () => {
    calls += 1;
    throw new Error("private exception detail");
  }, () => worker.fetch(request(), ENV));
  const body = await result.text();
  assert.equal(calls, 1);
  assert.equal(result.status, 503);
  assert.equal(body, '{"error":"upstream_unavailable"}');
  assert.doesNotMatch(body, /private exception detail|https?:\/\//);
});

test("通常リクエストの503には診断ヘッダーを付けない", async () => {
  const result = await withFetch(async () => {
    throw new Error("private exception detail");
  }, () => worker.fetch(request(), ENV));
  assert.equal(result.status, 503);
  assert.equal(result.headers.get("X-Shari-Diagnostic"), null);
  assert.equal(await result.text(), '{"error":"upstream_unavailable"}');
});

const diagnosticCases = [
  ["FETCH", async () => { throw new Error("private exception detail"); }],
  ["REDIRECT", async () => new Response("private redirect body", { status: 302, headers: { Location: "https://private.example/path" } })],
  ["HTTP_403", async () => new Response("private forbidden body", { status: 403 })],
  ["HTTP_404", async () => new Response("private missing body", { status: 404 })],
  ["HTTP_429", async () => new Response("private rate limit body", { status: 429 })],
  ["HTTP_OTHER_4XX", async () => new Response("private client error body", { status: 418 })],
  ["HTTP_5XX", async () => new Response("private 500 body", { status: 500 })],
  ["HTTP_OTHER", async () => ({ status: 0, ok: false })],
  ["JSON", async () => new Response("private invalid json", { status: 200 })]
];

for (const [code, mock] of diagnosticCases) {
  test(`diagnostic=1の503を${code}へ固定分類する`, async () => {
    let calls = 0;
    const result = await withFetch(async (...args) => {
      calls += 1;
      return mock(...args);
    }, () => worker.fetch(request("artistId=117982008&diagnostic=1"), ENV));
    const body = await result.text();
    assert.equal(calls, 1);
    assert.equal(result.status, 503);
    assert.equal(result.headers.get("X-Shari-Diagnostic"), code);
    assert.equal(result.headers.get("Cache-Control"), "no-store");
    assert.equal(result.headers.get("Access-Control-Allow-Origin"), ALLOWED_ORIGIN);
    assert.equal(body, '{"error":"upstream_unavailable"}');
    assert.doesNotMatch(body, /private|itunes\.apple\.com|https?:\/\/|404|500/);
    assert.doesNotMatch(result.headers.get("X-Shari-Diagnostic"), /private|https?:\/\//);
  });
}

test("代表的な全応答にno-storeが付く", async () => {
  const responses = [
    await worker.fetch(request("artistId=999"), ENV),
    await worker.fetch(request(undefined, { method: "OPTIONS" }), ENV),
    await worker.fetch(request(undefined, { method: "POST" }), ENV),
    await worker.fetch(request(undefined, { origin: "https://evil.example" }), ENV),
    await worker.fetch(new Request("https://proxy.example/other", { headers: { Origin: ALLOWED_ORIGIN } }), ENV)
  ];
  for (const result of responses) assert.equal(result.headers.get("Cache-Control"), "no-store");
});
