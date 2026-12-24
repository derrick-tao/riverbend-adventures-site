import { testSaveMigration } from "./build-mode.js";
export const chapterCompatibility = {
    workerProtocol: 1,
    shellRevision: 1,
    contentSchema: 1,
    saveRevision: 1,
};
const supportedHandlers = new Set(["number-path", "word-picture", "trail-markers", "story-detail", "market-pack", "sign-shapes"]);
const requiredShell = ["index.html", "app.js", "styles.css", "manifest.webmanifest", "offline-worker.js", "build-mode.js"];
const hash = /^[0-9a-f]{64}$/;
const packagedPath = /^(?:[a-zA-Z0-9_-]+\/)*[a-zA-Z0-9_-]+(?:\.[a-zA-Z0-9_-]+)+$/;
const contentTypes = new Set([
    "text/html; charset=utf-8", "text/javascript; charset=utf-8", "text/css; charset=utf-8",
    "application/manifest+json", "image/jpeg", "image/png", "audio/mp4", "font/woff2",
]);
// An untrusted manifest alone cannot opt a production worker into revision 2.
export function supportsSave(manifest) {
    const revision = manifest.compatibility.saveRevision;
    return revision === 1 || (revision === 2 && testSaveMigration && manifest.testSaveMigration === true);
}
// Shared by the authoring verifier and the worker. Omit the key and template
// provenance, sort object keys recursively, and preserve array order.
export function canonicalProblem({ id, revision, template, ...problem }) {
    return JSON.stringify(problem, (_, value) => {
        if (!value || typeof value !== "object" || Array.isArray(value))
            return value;
        return Object.fromEntries(Object.keys(value).sort().map(key => [key, value[key]]));
    });
}
export function isCompatibleChapter(value) {
    const manifest = value;
    if (!manifest || typeof manifest.id !== "string" || !hash.test(manifest.id)
        || manifest.chapter !== "riverbend-village" || manifest.canonical !== "./"
        || !Number.isSafeInteger(manifest.catalogRevision) || !manifest.compatibility
        || !Object.entries(chapterCompatibility).every(([key, version]) => key === "saveRevision" ? supportsSave(manifest) :
            manifest.compatibility?.[key] === version)
        || !Array.isArray(manifest.handlers) || !manifest.handlers.length
        || !manifest.handlers.every((handler) => supportedHandlers.has(handler))
        || !Array.isArray(manifest.variants) || !manifest.variants.length
        || !Array.isArray(manifest.files))
        return false;
    const variantIds = new Set();
    const handlers = new Set(manifest.handlers);
    for (const variant of manifest.variants) {
        if (!variant || typeof variant.id !== "string" || !variant.id || variantIds.has(variant.id)
            || !Number.isSafeInteger(variant.revision) || variant.revision < 1 || !handlers.has(variant.handler))
            return false;
        if (variant.problemSha256 !== undefined &&
            (typeof variant.problemSha256 !== "string" || !hash.test(variant.problemSha256)))
            return false;
        variantIds.add(variant.id);
    }
    const paths = new Set();
    for (const file of manifest.files) {
        if (!file || typeof file.path !== "string" || !packagedPath.test(file.path)
            || paths.has(file.path) || !Number.isSafeInteger(file.size) || file.size < 1
            || typeof file.sha256 !== "string" || !hash.test(file.sha256) || !contentTypes.has(file.type))
            return false;
        if ((file.path.endsWith(".js") && file.type !== "text/javascript; charset=utf-8") ||
            (file.path.endsWith(".html") && file.type !== "text/html; charset=utf-8") ||
            (file.path.endsWith(".css") && file.type !== "text/css; charset=utf-8") ||
            (file.path.endsWith(".m4a") && file.type !== "audio/mp4"))
            return false;
        paths.add(file.path);
    }
    return requiredShell.every((path) => paths.has(path));
}
export function chapterSize(manifest) {
    return manifest.files.reduce((size, file) => size + file.size, 0);
}
