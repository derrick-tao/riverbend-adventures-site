import { supportsSave } from "./offline-manifest.js";
import { attemptContext } from "./session.js";
const databaseName = "riverbend-local";
const profileStore = "profiles";
const settingsStore = "settings";
const activeProfileKey = "activeProfileId";
let connection;
function openDatabase() {
    connection ??= new Promise((resolve, reject) => {
        const open = indexedDB.open(databaseName, 1);
        open.onupgradeneeded = () => {
            open.result.createObjectStore(profileStore, { keyPath: "id" });
            open.result.createObjectStore(settingsStore);
        };
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
            const db = open.result;
            db.onversionchange = () => {
                db.close();
                connection = undefined;
            };
            resolve(db);
        };
    }).catch((error) => {
        connection = undefined;
        throw error;
    });
    return connection;
}
function readRequest(request) {
    return new Promise((resolve, reject) => {
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
    });
}
function commit(transaction) {
    return new Promise((resolve, reject) => {
        transaction.oncomplete = () => resolve();
        transaction.onabort = () => reject(transaction.error ?? new Error("Save interrupted"));
    });
}
export async function readFamily() {
    const db = await openDatabase();
    const transaction = db.transaction([profileStore, settingsStore]);
    const [profiles, activeId] = await Promise.all([
        readRequest(transaction.objectStore(profileStore).getAll()),
        readRequest(transaction.objectStore(settingsStore).get(activeProfileKey)),
    ]);
    profiles.sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id));
    return { profiles, activeId };
}
export class StaleProgressError extends Error {
}
// The worker stamps the document at navigation. A stale tab cannot adopt a newer
// generation by rereading profiles. Check it inside every user write transaction.
const scopeUrl = new URL("./", import.meta.url).href;
const generation = typeof document === "undefined" ? undefined :
    document.querySelector('meta[name="riverbend-generation"]')?.content;
async function writeFamily(change) {
    const db = await openDatabase();
    const tx = db.transaction([profileStore, settingsStore], "readwrite", { durability: "strict" });
    const settings = tx.objectStore(settingsStore);
    const read = settings.get("chapter:" + scopeUrl);
    let stale = false;
    read.onsuccess = () => {
        if (read.result?.generation !== generation || (read.result && !supportsSave(read.result.manifest))) {
            stale = true;
            tx.abort();
        }
        else {
            // Never roll back over even one acknowledged post-activation write.
            settings.delete("previous:" + scopeUrl);
            change(tx.objectStore(profileStore), settings, read.result?.manifest.compatibility.saveRevision ?? 1);
        }
    };
    try {
        await commit(tx);
    }
    catch (error) {
        if (stale)
            throw new StaleProgressError();
        throw error;
    }
}
export async function addProfile(profile) {
    await writeFamily((profiles, _, saveRevision) => profiles.add({ ...profile, saveRevision }));
}
export async function selectProfile(id) {
    let found = false;
    await writeFamily((profiles, settings) => {
        const read = profiles.getKey(id);
        read.onsuccess = () => {
            if (read.result === undefined)
                return;
            settings.put(id, activeProfileKey);
            found = true;
        };
    });
    if (!found)
        throw new StaleProgressError();
}
export async function deleteProfile(id) {
    await writeFamily((profiles, settings) => {
        profiles.delete(id);
        const active = settings.get(activeProfileKey);
        active.onsuccess = () => {
            if (active.result === id)
                settings.delete(activeProfileKey);
        };
    });
}
export function saveProgress(profile, progress, writeId) {
    return writeProfile(profile, { progress }, writeId);
}
export function saveReadingAccess(profile, readingAccess, writeId) {
    return writeProfile(profile, { readingAccess }, writeId);
}
export function saveAvatar(profile, avatar, writeId) {
    return writeProfile(profile, { avatar }, writeId);
}
async function writeProfile(profile, changes, writeId) {
    let saved;
    await writeFamily((store, _, saveRevision) => {
        const read = store.get(profile.id);
        read.onsuccess = () => {
            const current = read.result;
            if ((current?.saveRevision ?? 1) !== saveRevision)
                return;
            if (current?.lastWriteId === writeId) {
                saved = current;
            }
            else if (current && current.revision === profile.revision) {
                saved = { ...current, revision: current.revision + 1, ...changes, lastWriteId: writeId };
                store.put(saved);
            }
        };
    });
    if (!saved)
        throw new StaleProgressError();
    return saved;
}
export async function readPreparedChapter(scope) {
    const db = await openDatabase();
    const transaction = db.transaction(settingsStore);
    return readRequest(transaction.objectStore(settingsStore).get(`chapter:${scope}`));
}
export async function verifyChapterStorage(scope) {
    const db = await openDatabase();
    const transaction = db.transaction(settingsStore, "readwrite", { durability: "strict" });
    const settings = transaction.objectStore(settingsStore);
    const key = `chapter-probe:${scope}`;
    settings.put(true, key);
    settings.delete(key);
    await commit(transaction);
}
function migrate(profile, before, after, current, saveRevision) {
    const { progress } = profile;
    const here = after.places.find(place => place.id === progress.placeId);
    const valid = here?.landmarks.some(stop => stop.id === progress.landmarkId && !stop.destination);
    const attempts = progress.attempts.map(attempt => {
        if (attempt.profileId !== profile.id)
            throw new Error("Mismatched explorer history");
        if (attempt.context)
            return attempt;
        // The deployed catalog used imports. If no safe literal exists, use only
        // the verified candidate's exact counterpart of an installed problem.
        const source = before ?? after;
        const installed = current?.manifest.variants.find(v => v.id === attempt.variantId && v.revision === attempt.revision);
        const variant = source.variants.find(v => v.id === attempt.variantId && v.revision === attempt.revision);
        const encounter = source.encounters.find(e => e.id === attempt.encounterId);
        const context = variant && attemptContext(variant, attempt.response, attempt.storyQuestion);
        if (!variant || !context || installed?.handler !== variant.activity ||
            variant.band !== attempt.band || variant.target !== attempt.target ||
            !encounter || !(encounter.variants ?? [encounter.variant]).includes(variant.id) ||
            ("choiceId" in attempt.response ? !context.choice : "placements" in attempt.response
                ? variant.activity !== "sign-shapes" || variant.mode !== "compose" : variant.activity !== "number-path")) {
            throw new Error(`Cannot preserve explorer history for ${attempt.variantId} revision ${attempt.revision}. ` +
                "This update needs the original problem.");
        }
        return { ...attempt, context };
    });
    return { ...profile, saveRevision, revision: profile.revision + 1, progress: {
            ...progress, attempts,
            placeId: valid ? progress.placeId : after.start.place,
            landmarkId: valid ? progress.landmarkId : after.start.landmark,
        } };
}
// No network or cache awaits while the native transaction owns the latest saves.
export async function activateChapter(scope, expected, candidate, before, after) {
    const db = await openDatabase();
    const tx = db.transaction([settingsStore, profileStore], "readwrite", { durability: "strict" });
    const settings = tx.objectStore(settingsStore);
    const store = tx.objectStore(profileStore);
    const key = "chapter:" + scope;
    const read = settings.get(key);
    let failure;
    read.onsuccess = () => {
        const current = read.result;
        const from = current?.manifest.compatibility.saveRevision ?? 1;
        const to = candidate.manifest.compatibility.saveRevision;
        if (current?.cacheName !== expected?.cacheName || !supportsSave(candidate.manifest) ||
            (current && !supportsSave(current.manifest)) ||
            (to === 2 && !current?.manifest.testSaveMigration) || to < from) {
            tx.abort();
            return;
        }
        if (!current && from === to) {
            settings.put(candidate, key);
            return;
        }
        const all = store.getAll();
        all.onsuccess = () => {
            const profiles = all.result;
            let migrated;
            try {
                migrated = profiles.map(profile => {
                    if ((profile.saveRevision ?? 1) !== from)
                        throw new Error("Incompatible explorer save revision.");
                    return migrate(profile, before, after, current, to);
                });
            }
            catch (error) {
                failure = error;
                return tx.abort();
            }
            if (current)
                settings.put({ current, profiles, replacement: candidate.cacheName }, "previous:" + scope);
            for (const profile of migrated)
                store.put(profile);
            settings.put(candidate, key);
        };
    };
    try {
        await commit(tx);
    }
    catch (error) {
        throw failure ?? error;
    }
}
export async function previousChapter(scope) {
    const db = await openDatabase();
    return readRequest(db.transaction(settingsStore).objectStore(settingsStore).get("previous:" + scope));
}
// Recheck both keys after cache verification. A boot, write or competing
// activation invalidates this rollback, even if the same content returns.
export async function recoverChapter(scope, expected) {
    const db = await openDatabase();
    const tx = db.transaction([settingsStore, profileStore], "readwrite", { durability: "strict" });
    const settings = tx.objectStore(settingsStore);
    const active = settings.get("chapter:" + scope);
    const prior = settings.get("previous:" + scope);
    prior.onsuccess = () => {
        const previous = prior.result;
        if (active.result?.cacheName !== expected.replacement || previous?.replacement !== expected.replacement)
            return;
        const profiles = tx.objectStore(profileStore);
        for (const profile of previous.profiles)
            profiles.put(profile);
        settings.put({ ...previous.current, generation: crypto.randomUUID() }, "chapter:" + scope);
        settings.delete("previous:" + scope);
    };
    await commit(tx);
}
// Client bindings survive service worker suspension and replacement.
export async function clientChapter(scope, id, bind = false) {
    const db = await openDatabase();
    const tx = db.transaction(settingsStore, bind ? "readwrite" : "readonly");
    const settings = tx.objectStore(settingsStore);
    const key = `pin:${scope}:${id}`;
    const read = settings.get(key);
    let chapter;
    read.onsuccess = () => {
        chapter = read.result;
        if (!chapter) {
            const active = settings.get("chapter:" + scope);
            active.onsuccess = () => {
                chapter = active.result;
                if (bind && id && chapter)
                    settings.put(chapter, key);
            };
        }
    };
    await commit(tx);
    return chapter;
}
export async function finishBoot(scope, active, soleClient) {
    const db = await openDatabase();
    const tx = db.transaction(settingsStore, "readwrite");
    const settings = tx.objectStore(settingsStore);
    const prefix = `pin:${scope}:`;
    const read = settings.get("chapter:" + scope);
    read.onsuccess = () => {
        if (read.result?.cacheName !== active.cacheName)
            return tx.abort();
        settings.delete("previous:" + scope);
        if (!soleClient)
            return;
        const keys = settings.getAllKeys(IDBKeyRange.bound(prefix, prefix + "\uffff"));
        keys.onsuccess = () => {
            for (const key of keys.result)
                if (key !== prefix + soleClient)
                    settings.delete(key);
        };
    };
    await commit(tx);
}
