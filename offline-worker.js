import { chapterSize, isCompatibleChapter } from "./offline-manifest.js";
import { readPreparedChapter, verifyChapterStorage } from "./profile-store.js";

const scope = self.registration.scope;
const manifestUrl = new URL("chapter-manifest.json", scope);
let preparing = false;
let unavailableShell;

self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

async function fetchManifest() {
  const response = await fetch(manifestUrl, { cache: "no-store", redirect: "error" });
  if (!response.ok) throw new Error("The village download is unavailable. Reconnect and try again.");
  const manifest = await response.json();
  if (!isCompatibleChapter(manifest)) throw new Error("This village download needs a compatible app. Reload Riverbend while online.");
  return manifest;
}

async function matchesFile(bytes, file) {
  if (bytes.byteLength !== file.size) return false;
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  const actual = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
  return actual === file.sha256;
}

async function verifyPackage(prepared) {
  if (!isCompatibleChapter(prepared.manifest)) return false;
  if (!await caches.has(prepared.cacheName)) return false;
  const cache = await caches.open(prepared.cacheName);
  for (const file of prepared.manifest.files) {
    const response = await cache.match(new URL(file.path, scope));
    if (!response || !await matchesFile(await response.arrayBuffer(), file)) return false;
  }
  return true;
}

async function checkChapter() {
  let prepared;
  try {
    prepared = await readPreparedChapter(scope);
  } catch {
    return { state: "save-unavailable" };
  }
  if (!prepared) {
    const size = await fetchManifest().then(chapterSize).catch(() => undefined);
    return { state: "unprepared", size };
  }
  if (!await verifyPackage(prepared)) {
    const size = await fetchManifest().then(chapterSize).catch(() => undefined);
    return { state: "repair", size };
  }
  const size = chapterSize(prepared.manifest);
  try {
    await verifyChapterStorage(scope);
  } catch {
    return { state: "save-unavailable", size };
  }
  return { state: "ready", size };
}

async function download(port) {
  if (preparing) throw new Error("A village download is already running. Check again when it finishes.");
  preparing = true;
  let candidate;
  try {
    const manifest = await fetchManifest();
    const total = chapterSize(manifest);
    candidate = `riverbend-${manifest.id}-${crypto.randomUUID()}`;
    const cache = await caches.open(candidate);
    let loaded = 0;
    port.postMessage({ type: "progress", loaded, total });
    for (const file of manifest.files) {
      const url = new URL(file.path, scope);
      const response = await fetch(url, { cache: "no-store", redirect: "error" });
      if (response.status !== 200) throw new Error("A required village file is unavailable. Reconnect and try again.");
      const bytes = await response.arrayBuffer();
      if (!await matchesFile(bytes, file)) throw new Error("A village file failed verification. Try downloading again.");
      await cache.put(url, new Response(bytes, {
        headers: { "Content-Type": file.type, "Content-Length": String(file.size) },
      }));
      loaded += file.size;
      port.postMessage({ type: "progress", loaded, total });
    }
    const prepared = { manifest, cacheName: candidate };
    if (!await verifyPackage(prepared)) throw new Error("The village files could not be checked. Try downloading again.");
    try {
      await verifyChapterStorage(scope, prepared);
    } catch {
      throw new Error("Explorer storage could not be verified. Check available space and try again.");
    }
    candidate = undefined;
    return { state: "ready", size: total };
  } catch (error) {
    if (candidate) await caches.delete(candidate).catch(() => {});
    if (error.name === "QuotaExceededError") {
      throw new Error("There isn’t enough storage for the village. Free space and try again.");
    }
    throw error;
  } finally {
    preparing = false;
  }
}

self.addEventListener("message", (event) => {
  if (!event.ports[0] || !["check-chapter", "prepare-chapter"].includes(event.data)) return;
  const port = event.ports[0];
  event.waitUntil((event.data === "prepare-chapter" ? download(port) : checkChapter()).then(
    (chapter) => port.postMessage({ type: "status", chapter }),
    (error) => port.postMessage({
      type: "error",
      message: error instanceof TypeError
        ? "The village download is unavailable. Reconnect and try again."
        : error.message,
    }),
  ));
});

async function serveRange(response, header) {
  const range = /^bytes=(\d*)-(\d*)$/i.exec(header);
  if (!range || (!range[1] && !range[2])) return response;
  const bytes = await response.arrayBuffer();
  const length = bytes.byteLength;
  const start = range[1] ? Number(range[1]) : Math.max(0, length - Number(range[2]));
  const end = range[1] && range[2] ? Math.min(Number(range[2]), length - 1) : length - 1;
  const headers = new Headers({ "Accept-Ranges": "bytes" });
  if (!Number.isSafeInteger(start) || start >= length || end < start) {
    headers.set("Content-Range", `bytes */${length}`);
    return new Response(null, { status: 416, headers });
  }
  headers.set("Content-Type", response.headers.get("Content-Type") || "application/octet-stream");
  headers.set("Content-Range", `bytes ${start}-${end}/${length}`);
  headers.set("Content-Length", String(end - start + 1));
  return new Response(bytes.slice(start, end + 1), { status: 206, headers });
}

async function fromPackage(path, request) {
  const prepared = await readPreparedChapter(scope).catch(() => undefined);
  if (!prepared || !isCompatibleChapter(prepared.manifest)
    || !prepared.manifest.files.some((file) => file.path === path)) return undefined;
  if (unavailableShell === prepared.cacheName || !await caches.has(prepared.cacheName)) return undefined;
  const cache = await caches.open(prepared.cacheName);
  if (path === "index.html" && request.mode === "navigate") {
    // A damaged shell cannot show the repair view. Use the network for it, or the reconnect page offline.
    for (const file of prepared.manifest.files.filter(({ path: name }) => /\.(?:html|css|js)$/.test(name))) {
      const resource = await cache.match(new URL(file.path, scope));
      if (!resource || !await matchesFile(await resource.arrayBuffer(), file)) {
        unavailableShell = prepared.cacheName;
        return undefined;
      }
    }
  }
  const response = await cache.match(new URL(path, scope));
  const range = request.headers.get("Range");
  return response && range && response.headers.get("Content-Type")?.startsWith("audio/")
    ? serveRange(response, range) : response;
}

async function serve(path, request) {
  const cached = await fromPackage(path, request).catch(() => undefined);
  if (cached) return cached;
  try {
    return await fetch(request);
  } catch (error) {
    if (request.mode !== "navigate") throw error;
    return new Response(
      '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Riverbend needs a connection</title><main><h1>Riverbend needs a connection</h1><p>Go online and reopen Riverbend to repair the village. Downloading the village replaces the game files. Explorer progress is saved separately on this device.</p></main></html>',
      { status: 503, headers: { "Content-Type": "text/html; charset=utf-8" } },
    );
  }
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || !url.href.startsWith(scope)) return;
  let path = url.pathname.slice(new URL(scope).pathname.length);
  if (!path && request.mode === "navigate") path = "index.html";
  if (!path || path === "chapter-manifest.json") return;
  event.respondWith(serve(path, request));
});
