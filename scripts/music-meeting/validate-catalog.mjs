import {
  API_ENDPOINT,
  API_PARAMETERS,
  ARTISTS,
  SCHEMA_VERSION,
  URL_HOSTS
} from "./catalog-config.mjs";

function isPositiveSafeInteger(value) {
  return Number.isSafeInteger(value) && value > 0;
}

function isNonEmptyString(value) {
  return typeof value === "string" && value.trim() !== "";
}

function hasExactKeys(value, required, optional = []) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const keys = Object.keys(value).sort();
  const allowed = [...required, ...optional].sort();
  return keys.length >= required.length
    && keys.every((key) => allowed.includes(key))
    && required.every((key) => keys.includes(key));
}

export function validateAppleUrl(value, expectedHost) {
  if (!isNonEmptyString(value)) return null;
  const authority = value.match(/^https:\/\/([^/?#]*)(?:[/?#]|$)/i);
  if (!authority || authority[1].toLowerCase() !== expectedHost) return null;
  try {
    const url = new URL(value);
    if (
      url.protocol !== "https:"
      || url.hostname !== expectedHost
      || url.port !== ""
      || url.username !== ""
      || url.password !== ""
    ) return null;
    return url.href;
  } catch (_error) {
    return null;
  }
}

export function validateApiPayload(payload, artist) {
  if (
    !payload
    || typeof payload !== "object"
    || !Number.isSafeInteger(payload.resultCount)
    || payload.resultCount < 0
    || !Array.isArray(payload.results)
    || payload.resultCount !== payload.results.length
  ) throw new Error("Invalid API response");

  const tracks = new Map();
  for (const item of payload.results) {
    if (
      !item
      || typeof item !== "object"
      || item.wrapperType !== "track"
      || item.kind !== "song"
      || item.trackExplicitness !== "notExplicit"
      || !isPositiveSafeInteger(item.trackId)
      || !isPositiveSafeInteger(item.artistId)
      || !artist.allowedArtistIds.includes(item.artistId)
      || !isNonEmptyString(item.trackName)
      || !isNonEmptyString(item.artistName)
      || !isNonEmptyString(item.collectionName)
    ) continue;

    const previewUrl = validateAppleUrl(item.previewUrl, URL_HOSTS.preview);
    const artworkUrl100 = validateAppleUrl(item.artworkUrl100, URL_HOSTS.artwork);
    const trackViewUrl = validateAppleUrl(item.trackViewUrl, URL_HOSTS.track);
    if (!previewUrl || !artworkUrl100 || !trackViewUrl || tracks.has(item.trackId)) continue;

    const track = {
      trackId: item.trackId,
      artistId: item.artistId,
      trackName: item.trackName.trim(),
      artistName: item.artistName.trim(),
      collectionName: item.collectionName.trim(),
      previewUrl,
      artworkUrl100,
      trackViewUrl
    };
    if (isNonEmptyString(item.primaryGenreName)) {
      track.primaryGenreName = item.primaryGenreName.trim();
    }
    tracks.set(track.trackId, track);
  }
  return [...tracks.values()];
}

function validateCatalogTrack(track, artist) {
  if (!hasExactKeys(
    track,
    ["trackId", "artistId", "trackName", "artistName", "collectionName", "previewUrl", "artworkUrl100", "trackViewUrl"],
    ["primaryGenreName"]
  )) return false;
  if (
    !isPositiveSafeInteger(track.trackId)
    || !isPositiveSafeInteger(track.artistId)
    || !artist.allowedArtistIds.includes(track.artistId)
    || !isNonEmptyString(track.trackName)
    || !isNonEmptyString(track.artistName)
    || !isNonEmptyString(track.collectionName)
    || ("primaryGenreName" in track && !isNonEmptyString(track.primaryGenreName))
  ) return false;
  return Boolean(
    validateAppleUrl(track.previewUrl, URL_HOSTS.preview)
    && validateAppleUrl(track.artworkUrl100, URL_HOSTS.artwork)
    && validateAppleUrl(track.trackViewUrl, URL_HOSTS.track)
  );
}

export function validateCatalog(catalog) {
  if (!hasExactKeys(catalog, ["schemaVersion", "generatedAt", "source", "artists"])) {
    throw new Error("Invalid catalog structure");
  }
  if (catalog.schemaVersion !== SCHEMA_VERSION || !isNonEmptyString(catalog.generatedAt)) {
    throw new Error("Invalid catalog metadata");
  }
  const generated = new Date(catalog.generatedAt);
  if (Number.isNaN(generated.valueOf()) || generated.toISOString() !== catalog.generatedAt) {
    throw new Error("Invalid generatedAt");
  }
  const expectedSource = { endpoint: API_ENDPOINT, ...API_PARAMETERS };
  if (!hasExactKeys(catalog.source, Object.keys(expectedSource))) {
    throw new Error("Invalid catalog source");
  }
  for (const [key, value] of Object.entries(expectedSource)) {
    if (catalog.source[key] !== value) throw new Error("Unexpected catalog source");
  }
  if (!Array.isArray(catalog.artists) || catalog.artists.length !== ARTISTS.length) {
    throw new Error("Invalid catalog artists");
  }

  for (let index = 0; index < ARTISTS.length; index += 1) {
    const expected = ARTISTS[index];
    const entry = catalog.artists[index];
    if (!hasExactKeys(entry, ["searchTerm", "primaryArtistId", "allowedArtistIds", "tracks"])) {
      throw new Error("Invalid catalog artist entry");
    }
    if (
      entry.searchTerm !== expected.searchTerm
      || entry.primaryArtistId !== expected.primaryArtistId
      || !Array.isArray(entry.allowedArtistIds)
      || entry.allowedArtistIds.length !== expected.allowedArtistIds.length
      || entry.allowedArtistIds.some((id, idIndex) => id !== expected.allowedArtistIds[idIndex])
      || !Array.isArray(entry.tracks)
      || entry.tracks.length === 0
    ) throw new Error("Catalog artist configuration mismatch");

    const ids = new Set();
    for (const track of entry.tracks) {
      if (!validateCatalogTrack(track, expected) || ids.has(track.trackId)) {
        throw new Error("Invalid catalog track");
      }
      ids.add(track.trackId);
    }
  }
  return catalog;
}
