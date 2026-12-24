import { canonicalProblem, chapterSize, isCompatibleChapter } from "./offline-manifest.js";
import { activateChapter, clientChapter, finishBoot, previousChapter, recoverChapter, readPreparedChapter, verifyChapterStorage } from "./profile-store.js";
import { validateCatalog } from "./validate-catalog.js";

const scope = self.registration.scope;
const manifestUrl = new URL("chapter-manifest.json", scope);
const prefix = "riverbend-update:" + encodeURIComponent(scope) + ":";
let staging = false;
let cleaning;

// Let the normal worker lifecycle drain clients of an older worker first.
self.addEventListener("activate", event => event.waitUntil(self.clients.claim()));

async function hash(bytes) {
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
}

async function fetchManifest() {
  const response = await fetch(manifestUrl, { cache: "no-store", redirect: "error" });
  if (!response.ok) throw new Error("The village download is unavailable. Reconnect and try again.");
  const manifest = await response.json();
  if (!isCompatibleChapter(manifest) || manifest.updates !== 1) {
    throw new Error("This village download needs a compatible app. Reload Riverbend while online.");
  }
  const { id, ...body } = manifest;
  if (id !== await hash(new TextEncoder().encode(JSON.stringify(body)))) {
    throw new Error("The village manifest failed verification.");
  }
  return manifest;
}

async function matchesFile(bytes, file) {
  return bytes.byteLength === file.size && await hash(bytes) === file.sha256;
}

async function verifyPackage(prepared, shellOnly = false) {
  if (!isCompatibleChapter(prepared.manifest) || !await caches.has(prepared.cacheName)) return false;
  const cache = await caches.open(prepared.cacheName);
  for (const file of prepared.manifest.files) {
    if (shellOnly && !/\.(?:html|css|js)$/.test(file.path)) continue;
    const response = await cache.match(new URL(file.path, scope));
    if (!response || !await matchesFile(await response.arrayBuffer(), file)) return false;
  }
  return true;
}

// #8 packages contain a JSON literal. Never execute a staged module to plan a migration.
async function readCatalog(prepared) {
  const file = prepared.manifest.files.find(f => f.path === "catalog.js");
  const response = await caches.match(new URL("catalog.js", scope), { cacheName: prepared.cacheName });
  const bytes = await response?.arrayBuffer();
  if (!file || !bytes || !await matchesFile(bytes, file)) throw new Error("Missing village catalog.");
  const source = new TextDecoder().decode(bytes);
  const match = /^export const catalog = (.*);\s*$/.exec(source);
  if (!match) throw new Error("Unsupported village catalog.");
  return JSON.parse(match[1]);
}

// Follow the package's static, same-directory module imports from both entry
// points. These are the single-line declarations emitted in Riverbend builds.
async function hasRuntimeModules(cacheName, paths) {
  const cache = await caches.open(cacheName);
  const modules = new Set(["app.js", "offline-worker.js"]);
  for (const path of modules) {
    if (!paths.has(path)) return false;
    const response = await cache.match(new URL(path, scope));
    if (!response) return false;
    const source = await response.text();
    for (const [, specifier] of source.matchAll(/^import (?:.*? from )?["']([^"'\r\n]+)["'];?$/gm)) {
      if (!/^\.\/[\w-]+\.js$/.test(specifier)) return false;
      modules.add(specifier.slice(2));
    }
  }
  return true;
}

async function validateCandidate(candidate, active) {
  const catalog = await readCatalog(candidate);
  validateCatalog(catalog);
  const { files, variants, catalogRevision } = candidate.manifest;
  const paths = new Set(files.map(file => file.path));
  if (catalog.revision !== catalogRevision || catalog.variants.length !== variants.length ||
      catalog.variants.some(v => !variants.some(entry => entry.id === v.id &&
        entry.revision === v.revision && entry.handler === v.activity)) ||
      Object.values(catalog.assets).some(asset => !paths.has("media/" + asset.file)) ||
      !await hasRuntimeModules(candidate.cacheName, paths)) {
    throw new Error("The village download is incomplete.");
  }
  for (const variant of catalog.variants) {
    const same = entry => entry.id === variant.id && entry.revision === variant.revision;
    const original = active?.manifest.variants.find(same)?.problemSha256;
    const declared = variants.find(same).problemSha256;
    const actual = await hash(new TextEncoder().encode(canonicalProblem(variant)));
    if ((declared && declared !== actual) || (original && original !== actual)) {
      throw new Error(`Conflicting problem identity for ${variant.id} revision ${variant.revision}.`);
    }
  }
  return catalog;
}

async function checkChapter(clientId, updates) {
  const active = await readPreparedChapter(scope);
  if (!active) {
    const size = await fetchManifest().then(chapterSize).catch(() => undefined);
    return { state: "unprepared", size };
  }
  const pinned = await clientChapter(scope, clientId, true);
  if (pinned?.cacheName !== active.cacheName) return { state: "reload" };
  if (!await verifyPackage(active)) return { state: "repair" };
  const size = chapterSize(active.manifest);
  try {
    await verifyChapterStorage(scope);
  } catch {
    return { state: "save-unavailable", size };
  }
  if (updates) {
    const next = await fetchManifest();
    if (next.compatibility.saveRevision < active.manifest.compatibility.saveRevision) {
      throw new Error("This version cannot read your newer explorer saves.");
    }
    if (next.id !== active.manifest.id) return { state: "ready", size: chapterSize(next), updateId: next.id };
  }
  return { state: "ready", size };
}

async function download(port, clientId, updateId) {
  if (staging) throw new Error("A village download is already running. Check again when it finishes.");
  staging = true;
  let pending;
  try {
    await cleaning;
    const active = await readPreparedChapter(scope);
    if (active && (await clientChapter(scope, clientId, true))?.cacheName !== active.cacheName) {
      return { state: "reload" };
    }
    const manifest = await fetchManifest();
    if (updateId && (!active || manifest.id !== updateId)) throw new Error("The update changed. Check again.");
    if (!updateId && active && await verifyPackage(active)) return { state: "ready", size: chapterSize(active.manifest) };
    const total = chapterSize(manifest);
    pending = prefix + crypto.randomUUID();
    const cache = await caches.open(pending);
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
    const candidate = { manifest, cacheName: pending, generation: active ? crypto.randomUUID() : undefined };
    if (active && !active.manifest.updates) candidate.legacyCache = active.cacheName;
    if (!await verifyPackage(candidate)) throw new Error("The village files could not be checked. Try downloading again.");
    const after = await validateCandidate(candidate, active);
    const before = active && await readCatalog(active).catch(() => undefined);
    if (active) {
      // Include pages opened before the first install, which had no navigation binding.
      const windows = await self.clients.matchAll({ type: "window" });
      if (!active.manifest.updates && windows.some(client => client.id !== clientId)) {
        throw new Error("Close other Riverbend windows before updating this older village.");
      }
      for (const client of windows) await clientChapter(scope, client.id, true);
    }
    await activateChapter(scope, active, candidate, before, after);
    pending = undefined;
    return { state: active ? "reload" : "ready", size: total };
  } catch (error) {
    if (pending) await caches.delete(pending).catch(() => {});
    if (error.name === "QuotaExceededError") throw new Error("There isn’t enough storage for the village. Free space and try again.");
    throw error;
  } finally {
    staging = false;
  }
}

// Legacy names have no scope component. Unknown, empty or mixed caches on
// this origin may belong to another Pages app. Require positive URL evidence.
const legacyName = /^riverbend-[a-f0-9]{64}-[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
async function ownedOrphan(name, paths) {
  if (!legacyName.test(name)) return false;
  const requests = await (await caches.open(name)).keys();
  return requests.length > 0 && requests.every(request => {
    if (!request.url.startsWith(scope)) return false;
    const path = request.url.slice(scope.length);
    return paths.has(path) || /^media\/[\w-]+\.(?:jpg|jpeg|png|m4a)$/.test(path);
  });
}

// A verified launch with loaded profiles is the first safe time to forget the
// prior snapshot. Be conservative about other open windows, including old shells.
async function cleanup(clientId) {
  const active = await readPreparedChapter(scope);
  if (!active || (await clientChapter(scope, clientId))?.cacheName !== active.cacheName ||
      !await verifyPackage(active)) return;
  const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
  const alone = !windows.some(client => client.url.startsWith(scope) && client.id !== clientId);
  await finishBoot(scope, active, alone ? clientId : undefined);
  if (!alone) return;
  const paths = new Set(active.manifest.files.map(file => file.path));
  paths.add("ferry-data.js"); // The deployed catalog imported this module.
  const names = await caches.keys();
  for (const name of names) {
    if (name === active.cacheName) continue;
    if (name.startsWith(prefix) || name === active.legacyCache || await ownedOrphan(name, paths)) await caches.delete(name);
  }
}

self.addEventListener("message", event => {
  const id = event.source?.id;
  if (!id) return;
  if (event.data === "village-booted") {
    if (!staging && !cleaning) {
      cleaning = cleanup(id).catch(() => {}).finally(() => { cleaning = undefined; });
      event.waitUntil(cleaning);
    }
    return;
  }
  const port = event.ports[0];
  if (!port) return;
  let task;
  switch (event.data?.operation ?? event.data) {
    case "check-chapter": task = checkChapter(id, false); break;
    case "check-update": task = checkChapter(id, true); break;
    case "prepare-chapter": task = download(port, id); break;
    case "install-update": task = download(port, id, event.data.updateId); break;
    default: return;
  }
  event.waitUntil(task.then(
    chapter => port.postMessage({ type: "status", chapter }),
    error => port.postMessage({ type: "error", message: error instanceof TypeError
      ? "The village download is unavailable. Reconnect and try again." : error.message }),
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

function recovery() {
  return new Response(`<!doctype html><html lang="en"><meta charset="utf-8">
    <meta name="viewport" content="width=device-width,initial-scale=1"><title>Riverbend needs a connection</title>
    <main><h1>Riverbend needs a connection</h1>
    <p>Go online to repair the village. This restores game files. Explorer progress is stored separately.</p>
    <button>Repair the village</button><p role="status"></p></main>
    <script>document.querySelector("button").onclick = () => {
      const channel = new MessageChannel();
      channel.port1.onmessage = ({data}) => {
        if (data.type === "status") location.reload();
        else document.querySelector("[role=status]").textContent = data.message || "Downloading…";
      };
      navigator.serviceWorker.controller.postMessage("prepare-chapter", [channel.port2]);
    };</script></html>`, { status: 503, headers: { "Content-Type": "text/html; charset=utf-8" } });
}

// Protocol 1 predates the update button. Leave its cached scripts, artwork
// and catalog together. Mount only in the old standalone grown-up panel.
function legacyControls() {
  const button = document.createElement("button");
  const message = document.createElement("p");
  button.className = "button";
  button.textContent = "Check for updates";
  message.setAttribute("role", "status");
  let updateId;
  button.onclick = () => {
    button.disabled = true;
    const channel = new MessageChannel();
    channel.port1.onmessage = ({ data }) => {
      if (data.type === "progress") {
        message.textContent = "Downloading " + Math.round(100 * data.loaded / data.total) + "%";
        return;
      }
      channel.port1.close();
      button.disabled = false;
      updateId = data.chapter?.updateId;
      if (data.chapter?.state === "reload") {
        message.textContent = "A new village is ready.";
        button.textContent = "Open updated village";
        button.onclick = () => location.reload();
      } else {
        message.textContent = data.type === "error" ? data.message + " Your current village is still available." :
          updateId ? "Update size: " + Math.ceil(data.chapter.size / 1000) + " KB" : "Your village is up to date.";
        button.textContent = updateId ? "Download update" : "Check for updates";
      }
    };
    navigator.serviceWorker.controller.postMessage(updateId ? { operation: "install-update", updateId } :
      "check-update", [channel.port2]);
  };
  new MutationObserver(() => {
    const panel = document.querySelector(".offline-panel");
    if (panel && !button.isConnected && panel.querySelector("[role=status]")?.textContent === "Ready to play offline") {
      panel.append(message, button);
    }
  }).observe(document.body, { childList: true, subtree: true });
}

async function serve(path, event) {
  const { request } = event;
  const navigation = request.mode === "navigate";
  const id = navigation ? event.resultingClientId : event.clientId;
  if (navigation) {
    const prior = await previousChapter(scope);
    if (prior) {
      const active = await readPreparedChapter(scope);
      if (active?.cacheName === prior.replacement && !await verifyPackage(active) && await verifyPackage(prior.current)) {
        await recoverChapter(scope, prior);
      }
    }
  }
  const prepared = await clientChapter(scope, id, navigation);
  if (!prepared) return fetch(request);
  if (navigation && !await verifyPackage(prepared, true)) return recovery();
  // A pinned package never fills a cache miss from a different network release.
  const response = await caches.match(new URL(path, scope), { cacheName: prepared.cacheName });
  if (!response) return navigation ? recovery() : Response.error();
  if (navigation && (prepared.generation || !prepared.manifest.updates)) {
    let html = await response.text();
    if (prepared.generation) html = html.replace("<head>",
      `<head><meta name="riverbend-generation" content="${prepared.generation}">`);
    if (!prepared.manifest.updates) html = html.replace("</body>", `<script>(${legacyControls})();</script></body>`);
    return new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8" } });
  }
  const range = request.headers.get("Range");
  return range && response.headers.get("Content-Type")?.startsWith("audio/")
    ? serveRange(response, range) : response;
}

self.addEventListener("fetch", event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || !url.href.startsWith(scope)) return;
  let path = url.pathname.slice(new URL(scope).pathname.length);
  if (!path && request.mode === "navigate") path = "index.html";
  if (!path || path === "chapter-manifest.json") return;
  event.respondWith(serve(path, event).catch(() => request.mode === "navigate" ? recovery() : Response.error()));
});
