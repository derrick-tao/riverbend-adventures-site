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
export async function addProfile(profile) {
    const db = await openDatabase();
    const transaction = db.transaction(profileStore, "readwrite", { durability: "strict" });
    transaction.objectStore(profileStore).add(profile);
    await commit(transaction);
}
export async function selectProfile(id) {
    const db = await openDatabase();
    const transaction = db.transaction(settingsStore, "readwrite", { durability: "strict" });
    transaction.objectStore(settingsStore).put(id, activeProfileKey);
    await commit(transaction);
}
export class StaleProgressError extends Error {
}
export function saveProgress(profile, progress, writeId) {
    return writeProfile(profile, { progress }, writeId);
}
export function saveReadingAccess(profile, readingAccess, writeId) {
    return writeProfile(profile, { readingAccess }, writeId);
}
async function writeProfile(profile, changes, writeId) {
    const db = await openDatabase();
    const transaction = db.transaction(profileStore, "readwrite", { durability: "strict" });
    const store = transaction.objectStore(profileStore);
    let saved;
    let stale = false;
    const read = store.get(profile.id);
    // Read and write in the same native transaction. A stale tab cannot replace newer evidence.
    read.onsuccess = () => {
        const current = read.result;
        if (current?.lastWriteId === writeId) {
            saved = current;
            return;
        }
        if (!current || current.revision !== profile.revision) {
            stale = true;
            transaction.abort();
            return;
        }
        saved = { ...current, revision: current.revision + 1, ...changes, lastWriteId: writeId };
        store.put(saved);
    };
    try {
        await commit(transaction);
    }
    catch (error) {
        if (stale)
            throw new StaleProgressError();
        throw error;
    }
    if (!saved)
        throw new Error("No progress was written");
    return saved;
}
export async function readPreparedChapter(scope) {
    const db = await openDatabase();
    const transaction = db.transaction(settingsStore);
    return readRequest(transaction.objectStore(settingsStore).get(`chapter:${scope}`));
}
export async function verifyChapterStorage(scope, prepared) {
    const db = await openDatabase();
    const transaction = db.transaction(settingsStore, "readwrite", { durability: "strict" });
    const settings = transaction.objectStore(settingsStore);
    if (prepared) {
        settings.put(prepared, `chapter:${scope}`);
    }
    else {
        const key = `chapter-probe:${scope}`;
        settings.put(true, key);
        settings.delete(key);
    }
    await commit(transaction);
}
