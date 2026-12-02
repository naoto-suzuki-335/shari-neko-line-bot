import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { pathToFileURL } from "node:url";

import {
  API_ENDPOINT,
  API_PARAMETERS,
  ARTISTS,
  CATALOG_OUTPUT_PATH,
  REQUEST_INTERVAL_MS,
  REQUEST_TIMEOUT_MS,
  SCHEMA_VERSION,
  buildSearchUrl,
  validateArtistConfiguration
} from "./catalog-config.mjs";
import { validateApiPayload, validateCatalog } from "./validate-catalog.mjs";

const defaultSleep = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));
const DEFAULT_FILE_SYSTEM = Object.freeze({ mkdir, readFile, rename, rm, writeFile });

function catalogSource() {
  return { endpoint: API_ENDPOINT, ...API_PARAMETERS };
}

export async function collectCatalog({
  fetchImpl = globalThis.fetch,
  sleep = defaultSleep,
  now = () => new Date(),
  setTimeoutImpl = globalThis.setTimeout,
  clearTimeoutImpl = globalThis.clearTimeout
} = {}) {
  if (typeof fetchImpl !== "function") throw new Error("fetch is unavailable");
  if (typeof setTimeoutImpl !== "function" || typeof clearTimeoutImpl !== "function") {
    throw new Error("Timer is unavailable");
  }
  validateArtistConfiguration();
  const artists = [];

  for (let index = 0; index < ARTISTS.length; index += 1) {
    if (index > 0) await sleep(REQUEST_INTERVAL_MS);
    const artist = ARTISTS[index];
    const controller = new AbortController();
    const timeoutId = setTimeoutImpl(() => controller.abort(), REQUEST_TIMEOUT_MS);
    let response;
    try {
      try {
        response = await fetchImpl(buildSearchUrl(artist), {
          method: "GET",
          redirect: "manual",
          signal: controller.signal
        });
      } catch (_error) {
        throw new Error("Apple API request failed");
      }
      if (!response || !response.ok || response.status < 200 || response.status >= 300) {
        throw new Error("Apple API returned an error");
      }

      let payload;
      try {
        payload = await response.json();
      } catch (_error) {
        throw new Error("Apple API returned invalid JSON");
      }
      const tracks = validateApiPayload(payload, artist);
      if (tracks.length === 0) throw new Error("No valid catalog tracks");
      artists.push({
        searchTerm: artist.searchTerm,
        primaryArtistId: artist.primaryArtistId,
        allowedArtistIds: [...artist.allowedArtistIds],
        tracks
      });
    } finally {
      clearTimeoutImpl(timeoutId);
    }
  }

  const generatedAt = now();
  if (!(generatedAt instanceof Date) || Number.isNaN(generatedAt.valueOf())) {
    throw new Error("Invalid generation time");
  }
  return validateCatalog({
    schemaVersion: SCHEMA_VERSION,
    generatedAt: generatedAt.toISOString(),
    source: catalogSource(),
    artists
  });
}

export async function writeCatalogAtomically(
  catalog,
  outputPath = CATALOG_OUTPUT_PATH,
  { fileSystem = DEFAULT_FILE_SYSTEM, createTemporaryId = randomUUID } = {}
) {
  validateCatalog(catalog);
  const directory = path.dirname(outputPath);
  const temporaryPath = path.join(
    directory,
    `.${path.basename(outputPath)}.${process.pid}.${createTemporaryId()}.tmp`
  );
  await fileSystem.mkdir(directory, { recursive: true });
  try {
    await fileSystem.writeFile(temporaryPath, `${JSON.stringify(catalog, null, 2)}\n`, {
      encoding: "utf8",
      flag: "wx"
    });
    const written = JSON.parse(await fileSystem.readFile(temporaryPath, "utf8"));
    validateCatalog(written);
    await fileSystem.rename(temporaryPath, outputPath);
  } catch (error) {
    await fileSystem.rm(temporaryPath, { force: true });
    throw error;
  }
}

export async function generateCatalog(options = {}) {
  const catalog = await collectCatalog(options);
  await writeCatalogAtomically(
    catalog,
    options.outputPath ?? CATALOG_OUTPUT_PATH,
    options.writeOptions
  );
  return catalog;
}

const invokedPath = process.argv[1] ? pathToFileURL(path.resolve(process.argv[1])).href : "";
if (invokedPath === import.meta.url) {
  generateCatalog()
    .then(() => process.stdout.write("Music catalog generated.\n"))
    .catch(() => {
      process.stderr.write("Music catalog generation failed.\n");
      process.exitCode = 1;
    });
}
