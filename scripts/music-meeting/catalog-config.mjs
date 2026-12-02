import { fileURLToPath } from "node:url";

export const SCHEMA_VERSION = 1;
export const REQUEST_INTERVAL_MS = 4000;
export const REQUEST_TIMEOUT_MS = 15000;
export const API_ENDPOINT = "https://itunes.apple.com/search";
export const CATALOG_OUTPUT_PATH = fileURLToPath(
  new URL("../../docs/music-meeting/data/catalog.json", import.meta.url)
);

export const API_PARAMETERS = Object.freeze({
  country: "jp",
  media: "music",
  entity: "song",
  attribute: "artistTerm",
  explicit: "No",
  limit: "25"
});

export const URL_HOSTS = Object.freeze({
  api: "itunes.apple.com",
  preview: "audio-ssl.itunes.apple.com",
  artwork: "is1-ssl.mzstatic.com",
  track: "music.apple.com"
});

const ARTIST_IDENTITIES = Object.freeze([
  ["Carpenters", 117982008],
  ["Burt Bacharach", 39042],
  ["Bill Evans", 117975],
  ["Pat Metheny", 113526],
  ["Jim Hall", 125367],
  ["Keith Jarrett", 72348],
  ["Stevie Wonder", 46726],
  ["Jamiroquai", 475902],
  ["The Brand New Heavies", 4392985],
  ["Steely Dan", 59606],
  ["Donny Hathaway", 259459],
  ["Joni Mitchell", 203373],
  ["Chick Corea", 117338],
  ["John Coltrane", 120199],
  ["Jeff Beck", 476310]
]);

export const ARTISTS = Object.freeze(ARTIST_IDENTITIES.map(([searchTerm, primaryArtistId]) => Object.freeze({
  searchTerm,
  primaryArtistId,
  allowedArtistIds: Object.freeze([primaryArtistId])
})));

export function validateArtistConfiguration(artists = ARTISTS) {
  if (!Array.isArray(artists) || artists.length !== ARTIST_IDENTITIES.length) {
    throw new Error("Invalid artist configuration");
  }
  const searchTerms = new Set();
  const artistIds = new Set();
  for (let index = 0; index < ARTIST_IDENTITIES.length; index += 1) {
    const artist = artists[index];
    const [expectedTerm, expectedId] = ARTIST_IDENTITIES[index];
    if (
      !artist
      || typeof artist !== "object"
      || Object.keys(artist).sort().join(",") !== "allowedArtistIds,primaryArtistId,searchTerm"
      || artist.searchTerm !== expectedTerm
      || artist.primaryArtistId !== expectedId
      || !Array.isArray(artist.allowedArtistIds)
      || artist.allowedArtistIds.length !== 1
      || artist.allowedArtistIds[0] !== expectedId
      || searchTerms.has(artist.searchTerm)
      || artistIds.has(artist.primaryArtistId)
    ) throw new Error("Invalid artist configuration");
    searchTerms.add(artist.searchTerm);
    artistIds.add(artist.primaryArtistId);
  }
  return artists;
}

export function buildSearchUrl(artist) {
  if (!ARTISTS.includes(artist)) throw new Error("Unknown artist configuration");
  const url = new URL(API_ENDPOINT);
  url.searchParams.set("term", artist.searchTerm);
  for (const [name, value] of Object.entries(API_PARAMETERS)) {
    url.searchParams.set(name, value);
  }
  if (url.protocol !== "https:" || url.hostname !== URL_HOSTS.api || url.port !== "") {
    throw new Error("Invalid API endpoint configuration");
  }
  return url;
}
