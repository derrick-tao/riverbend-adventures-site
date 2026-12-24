const workerUrl = new URL("./offline-worker.js", import.meta.url).href;
const standalone = matchMedia("(display-mode: standalone)").matches ||
    navigator.standalone === true;
const statusText = {
    reload: "A new village is ready. Reopen to use it.",
    ready: "Ready to play offline",
    unprepared: "The village still needs its offline download.",
    repair: "The offline village needs repair.",
    "save-unavailable": "Explorer storage could not be checked. Try again after checking device storage.",
};
async function controllingWorker() {
    const serviceWorkers = navigator.serviceWorker;
    const getController = () => serviceWorkers.controller?.scriptURL === workerUrl
        ? serviceWorkers.controller : null;
    const existing = getController();
    if (existing)
        return existing;
    await serviceWorkers.register(workerUrl, { type: "module", updateViaCache: "none" });
    return new Promise((resolve, reject) => {
        const update = () => {
            const current = getController();
            if (current) {
                stop();
                resolve(current);
            }
        };
        const stop = () => {
            clearTimeout(timer);
            serviceWorkers.removeEventListener("controllerchange", update);
        };
        const timer = window.setTimeout(() => {
            stop();
            reject(new Error("Reopen Riverbend while online to set up offline play."));
        }, 8000);
        serviceWorkers.addEventListener("controllerchange", update);
        update();
    });
}
async function askWorker(operation, onProgress) {
    const worker = await controllingWorker();
    const channel = new MessageChannel();
    return new Promise((resolve, reject) => {
        let timer;
        const restartTimer = () => {
            clearTimeout(timer);
            timer = window.setTimeout(() => {
                channel.port1.close();
                reject(new Error("The village check could not finish. Try again."));
            }, 30_000);
        };
        channel.port1.onmessage = ({ data }) => {
            if (data.type === "progress") {
                restartTimer();
                onProgress?.(data);
                return;
            }
            clearTimeout(timer);
            channel.port1.close();
            if (data.type === "status" && navigator.serviceWorker.controller === worker)
                resolve(data.chapter);
            else
                reject(new Error(data.type === "error" ? data.message : "The offline app changed. Reopen Riverbend and try again."));
        };
        restartTimer();
        worker.postMessage(operation, [channel.port2]);
    });
}
function formatSize(bytes) {
    return bytes >= 1_000_000 ? `${(bytes / 1_000_000).toFixed(1)} MB` : `${Math.ceil(bytes / 1000)} KB`;
}
function make(tag, text) {
    const element = document.createElement(tag);
    if (text)
        element.textContent = text;
    return element;
}
export function setupOfflinePanel() {
    const section = make("section");
    section.className = "offline-panel";
    section.setAttribute("aria-label", "Offline village");
    let working = false;
    let chapter = { state: "unprepared" };
    let progress;
    let storage;
    let error = "";
    let checked = false;
    let estimate;
    function render() {
        const heading = make("h2", "Offline village");
        section.replaceChildren(heading);
        if (!standalone) {
            section.append(make("p", "Online preview. On iPhone or iPad, add Riverbend to the Home Screen and open it from its icon to prepare for offline play."));
            return;
        }
        if (!isSecureContext || !navigator.serviceWorker) {
            section.append(make("p", "Open Riverbend over HTTPS to prepare for offline play."));
            return;
        }
        const status = make("p", progress ? `Downloading ${formatSize(progress.loaded)} of ${formatSize(progress.total)}…`
            : working ? "Checking the village files…" : error || statusText[chapter.state]);
        status.id = "offline-status";
        status.setAttribute("role", "status");
        section.append(status);
        if (!working && chapter.state === "ready") {
            if (error)
                section.append(make("p", "Your current village is still available."));
            else if (chapter.updateId)
                section.append(make("p", "A village update is available."));
            else if (checked)
                section.append(make("p", "Your village is up to date."));
        }
        const size = progress?.total ?? chapter.size;
        if (size !== undefined)
            section.append(make("p", `Package size: ${formatSize(size)}`));
        if (estimate !== undefined && (chapter.state !== "ready" || chapter.updateId) && !working) {
            section.append(make("p", `Estimated space for Riverbend: ${formatSize(estimate)}`));
        }
        if (progress) {
            const indicator = make("progress");
            indicator.setAttribute("aria-labelledby", "offline-status");
            indicator.max = progress.total;
            indicator.value = progress.loaded;
            section.append(indicator);
        }
        if (!working) {
            const button = make("button");
            button.type = "button";
            button.className = "button";
            if (chapter.state === "reload") {
                button.textContent = "Open updated village";
                button.onclick = () => location.reload();
            }
            else if (chapter.state === "ready" && (!chapter.updateId || error)) {
                button.textContent = "Check for updates";
                button.onclick = () => { void check(true); };
            }
            else if (chapter.state === "save-unavailable") {
                button.textContent = "Try again";
                button.onclick = () => { void check(); };
            }
            else {
                button.textContent = chapter.updateId ? "Download update" : error ? "Try again" :
                    chapter.state === "repair" ? "Repair the village" : "Prepare for offline play";
                button.onclick = () => { void prepare(); };
            }
            section.append(button);
        }
        if (storage !== undefined) {
            section.append(make("p", storage ? "Persistent storage granted. Device storage settings still apply."
                : "Persistent storage was unavailable. The device may clear data."));
        }
        section.append(make("p", "Village downloads replace game files. Explorers and progress are saved separately on this device. If the device clears its local data, reopen Riverbend online to download the village again."));
    }
    async function check(updates = false) {
        checked = updates;
        working = true;
        error = "";
        render();
        try {
            chapter = await askWorker(updates ? "check-update" : "check-chapter");
            const results = await Promise.allSettled([
                navigator.storage?.persisted?.(),
                navigator.storage?.estimate?.(),
            ]);
            if (results[0].status === "fulfilled")
                storage = results[0].value;
            const usage = results[1].status === "fulfilled" ? results[1].value : undefined;
            if (usage?.quota !== undefined && usage.usage !== undefined)
                estimate = Math.max(0, usage.quota - usage.usage);
        }
        catch (failure) {
            error = failure.message;
        }
        finally {
            working = false;
            render();
        }
    }
    async function prepare() {
        if (working)
            return;
        working = true;
        error = "";
        render();
        const persist = navigator.storage?.persist?.().then((granted) => { storage = granted; render(); }, () => { });
        try {
            const operation = chapter.updateId ? { operation: "install-update", updateId: chapter.updateId } : "prepare-chapter";
            chapter = await askWorker(operation, (current) => { progress = current; render(); });
        }
        catch (failure) {
            error = failure.message;
        }
        finally {
            working = false;
            progress = undefined;
            render();
            await persist;
        }
    }
    render();
    if (standalone && isSecureContext && navigator.serviceWorker) {
        void check();
        navigator.serviceWorker.addEventListener("controllerchange", () => {
            if (!working)
                void check();
        });
    }
    return (slot) => { if (slot)
        slot.replaceWith(section); };
}
