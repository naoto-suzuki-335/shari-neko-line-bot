const UPSTREAM_ENDPOINT = "https://itunes.apple.com/search";

const ARTISTS = Object.freeze({
  "117982008": "Carpenters",
  "39042": "Burt Bacharach",
  "117975": "Bill Evans",
  "113526": "Pat Metheny",
  "125367": "Jim Hall",
  "72348": "Keith Jarrett",
  "46726": "Stevie Wonder",
  "475902": "Jamiroquai",
  "4392985": "The Brand New Heavies",
  "59606": "Steely Dan",
  "259459": "Donny Hathaway",
  "203373": "Joni Mitchell",
  "117338": "Chick Corea",
  "120199": "John Coltrane",
  "476310": "Jeff Beck"
});

const JSON_HEADERS = Object.freeze({
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store"
});

const ERROR_BODIES = Object.freeze({
  forbidden: JSON.stringify({ error: "forbidden" }),
  invalidRequest: JSON.stringify({ error: "invalid_request" }),
  methodNotAllowed: JSON.stringify({ error: "method_not_allowed" }),
  notFound: JSON.stringify({ error: "not_found" }),
  unavailable: JSON.stringify({ error: "upstream_unavailable" })
});

function response(body, status, extraHeaders = {}) {
  return new Response(body, {
    status,
    headers: { ...JSON_HEADERS, ...extraHeaders }
  });
}

function corsHeaders(origin) {
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "GET, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Vary": "Origin"
  };
}

function unavailableResponse(cors, diagnostic, code) {
  return response(ERROR_BODIES.unavailable, 503, {
    ...cors,
    ...(diagnostic ? { "X-Shari-Diagnostic": code } : {})
  });
}

function httpDiagnostic(status) {
  if (status === 403) return "HTTP_403";
  if (status === 404) return "HTTP_404";
  if (status === 429) return "HTTP_429";
  if (status >= 400 && status < 500) return "HTTP_OTHER_4XX";
  if (status >= 500 && status < 600) return "HTTP_5XX";
  return "HTTP_OTHER";
}

function buildUpstreamUrl(artistId) {
  const term = ARTISTS[artistId];
  if (!term) return null;

  const url = new URL(UPSTREAM_ENDPOINT);
  url.searchParams.set("term", term);
  url.searchParams.set("country", "jp");
  url.searchParams.set("media", "music");
  url.searchParams.set("entity", "song");
  url.searchParams.set("attribute", "artistTerm");
  url.searchParams.set("explicit", "No");
  url.searchParams.set("limit", "25");
  return url;
}

async function handleRequest(request, env) {
  const url = new URL(request.url);
  const diagnostic = url.searchParams.getAll("diagnostic").includes("1");
  const allowedOrigin = typeof env?.ALLOWED_ORIGIN === "string" ? env.ALLOWED_ORIGIN : "";
  const origin = request.headers.get("Origin") || "";
  if (!allowedOrigin || origin !== allowedOrigin) {
    return response(ERROR_BODIES.forbidden, 403);
  }

  const cors = corsHeaders(origin);
  if (url.pathname !== "/v1/search") {
    return response(ERROR_BODIES.notFound, 404, cors);
  }
  if (request.method === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers: { "Cache-Control": "no-store", ...cors }
    });
  }
  if (request.method !== "GET") {
    return response(ERROR_BODIES.methodNotAllowed, 405, {
      ...cors,
      "Allow": "GET, OPTIONS"
    });
  }

  const artistIds = url.searchParams.getAll("artistId");
  const upstreamUrl = artistIds.length === 1 ? buildUpstreamUrl(artistIds[0]) : null;
  if (!upstreamUrl) {
    return response(ERROR_BODIES.invalidRequest, 400, cors);
  }

  let upstream;
  try {
    upstream = await fetch(upstreamUrl.href, {
      method: "GET",
      redirect: "manual"
    });
  } catch (_error) {
    return unavailableResponse(cors, diagnostic, "FETCH");
  }

  if (upstream.status >= 300 && upstream.status < 400) {
    return unavailableResponse(cors, diagnostic, "REDIRECT");
  }
  if (!upstream.ok) {
    return unavailableResponse(cors, diagnostic, httpDiagnostic(upstream.status));
  }

  let body;
  try {
    body = await upstream.text();
    JSON.parse(body);
  } catch (_error) {
    return unavailableResponse(cors, diagnostic, "JSON");
  }

  return new Response(body, {
    status: 200,
    headers: { ...JSON_HEADERS, ...cors }
  });
}

export { ARTISTS, buildUpstreamUrl, handleRequest };

export default {
  fetch(request, env) {
    return handleRequest(request, env);
  }
};
