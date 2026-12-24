import { playtest } from "./build-mode.js";
import { catalog } from "./catalog.js";
import { setupOfflinePanel } from "./offline-panel.js";
import { addProfile, readFamily, saveProgress, saveReadingAccess, selectProfile, StaleProgressError } from "./profile-store.js";
import { avatars, localId, profileLabel } from "./profiles.js";
import { letterFeedback, letterPictures } from "./letter-view.js";
import { nextGuidedStep } from "./number-path.js";
import { encounterFor, reduce, requireId, startSession, variantFor, walkRoute } from "./session.js";
const icons = {
    next: '<path d="m10 6 6 6-6 6M4 12h12"/>',
    back: '<path d="m14 6-6 6 6 6M8 12h12"/>',
    close: '<path d="m6 6 12 12M18 6 6 18"/>',
    book: '<path d="M12 5c-2-2-5-2-9-1v14c4-1 7-1 9 1 2-2 5-2 9-1V4c-4-1-7-1-9 1Zm0 0v14"/>',
    speaker: '<path d="M3 9v6h4l5 4V5L7 9H3Zm12-1a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14"/>',
    boat: '<path d="M4 13h16l-3 6H7l-3-6Zm8-9v9m0-8 5 6h-5M2 22c3-2 4 0 7 0s4-2 7 0 4 0 6 0"/>',
    letter: '<path d="M3 6h18v12H3zM3 7l9 6 9-6"/>',
    cart: '<path d="M3 7h17l-2 9H6L3 7Zm2 0V3h12v4M8 20h.1m8 0h.1"/>',
    check: '<path d="m5 12 4 4L19 6"/>',
    tree: '<path d="M12 2 6 10h3L4 16h6v5h4v-5h6l-5-6h3L12 2Z"/>',
};
function icon(name) {
    return `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name]}</svg>`;
}
function escape(value) {
    const entities = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
    return value.replace(/[&<>"']/g, (character) => entities[character]);
}
const stage = document.querySelector("#stage");
const villageTools = document.querySelector("#village-tools");
const announcer = document.querySelector("#announcement");
const saveNotice = document.querySelector("#save-notice");
const mountOfflinePanel = setupOfflinePanel();
const journalButton = document.querySelector('[data-action="journal"]');
const chooserButton = document.querySelector('[data-action="choose"]');
let family = { profiles: [] };
let panel = "loading";
let familyMessage = "";
let initialReadFailed = false;
let reportId;
let busy = false;
let holdTimer;
let pendingSave;
let session = startSession(catalog);
let audio;
let walking = false;
const playtestVariants = new Map();
function asset(id) {
    return "./media/" + catalog.assets[id].file;
}
function at({ x, y }) {
    return `--x:${x}%;--y:${y}%`;
}
function heading(title) {
    return `<h1 id="scene-title" tabindex="-1">${escape(title)}</h1>`;
}
function iconButton(name, action, glyph, primary = false) {
    return `<button type="button" class="button icon-button${primary ? " primary" : ""}" data-action="${action}" aria-label="${escape(name)}">${icon(glyph)}</button>`;
}
function spokenLine({ text, audio: clip }) {
    return `<div class="spoken-line">
    <button type="button" class="button icon-button speaker" data-action="listen" data-value="${escape(clip)}"
      aria-label="Listen">${icon("speaker")}</button>
    <p>${escape(text)}</p>
  </div>`;
}
function world() {
    const place = requireId(catalog.places, session.placeId);
    const landmark = requireId(place.landmarks, session.landmarkId);
    const effects = catalog.effects.filter((effect) => session.effects.includes(effect.id))
        .filter((effect) => effect.place === place.id)
        .map((effect) => `<span class="world-effect" role="img" aria-label="${escape(effect.label)}"
      style="${at(place.anchors[effect.anchor])}">${symbols(effect.quantity, effect.illustration)}</span>`).join("");
    const onMap = panel === "play" && session.screen.kind === "map";
    const profile = activeProfile();
    const avatar = profile ? avatars[profile.avatar] : null;
    const explorer = `<img class="walker" src="${asset(avatar?.asset ?? catalog.explorer)}" alt="${avatar?.name ?? "Fox"} explorer"
    draggable="false" style="${at(place.anchors[landmark.anchor])}">`;
    const markers = place.landmarks.filter((marker) => marker.touchAnchor || marker.encounter);
    const pins = markers.map((marker) => {
        const success = marker.encounter && session.discoveries.includes(requireId(catalog.outcomes, requireId(catalog.encounters, marker.encounter).outcome).discovery.id);
        return `<div class="pin-marker" style="${at(place.anchors[marker.touchAnchor ?? marker.anchor])}">
      <button type="button" class="button pin" data-action="walk" data-value="${escape(marker.id)}">${icon(success ? "check" : marker.icon ?? "boat")}${escape(marker.label)}</button>
      ${marker === landmark ? explorer : ""}
    </div>`;
    }).join("");
    return `<div class="world${onMap ? " world-interactive" : ""}">
    <img class="scene" src="${asset(place.artwork)}" alt="" draggable="false">
    ${effects}
    ${onMap ? `<section class="map-caption">${heading(place.label)}<p>Where would you like to help?</p>
      <p class="place-name">At ${escape(landmark.label)}</p></section>
    ${pins}${markers.includes(landmark) ? "" : explorer}` : ""}
  </div>`;
}
function symbols(count, illustration) {
    if (illustration === "letter")
        return icon("letter");
    return `<span class="symbols" aria-hidden="true">${`<i class="supply ${illustration}"></i>`.repeat(count)}</span>`;
}
function activityControls(hintOpen, showGuide, message) {
    return `<div class="activity-footer">
    <div class="actions"><button type="button" class="button" data-action="hint" aria-pressed="${hintOpen}">
      ${hintOpen ? "Hide hint" : "Hint"}</button>
      ${showGuide ? '<button type="button" class="button" data-action="guide">Do it together</button>' : ""}</div>
    <p class="message">${escape(message)}</p>
    ${iconButton("Continue", "submit", "next", true)}
  </div>`;
}
function ferrySupplies(label, count, variant) {
    const item = count === 1 ? variant.supplies.illustration : variant.supplies.item;
    return `<span class="supplies" role="img" aria-label="${label}: ${count} ${escape(item)}">
    <span>${label}</span>${symbols(count, variant.supplies.illustration)}</span>`;
}
function activity(screen) {
    const { visit } = screen;
    const encounter = encounterFor(catalog, visit);
    const variant = variantFor(catalog, visit);
    const guided = visit.support.includes("guided");
    const showGuide = !guided && (visit.hintOpen || visit.misses >= 2);
    const head = `<div class="activity-head">${iconButton("Back", "map", "back")}${heading(encounter.title)}</div>
    ${spokenLine(variant.prompt)}`;
    if (visit.activity === "word-picture" && variant.activity === "word-picture") {
        return `<section class="activity letter-activity" aria-labelledby="scene-title">
      ${head}
      ${letterPictures(variant, visit.letter, visit.hintOpen, guided, asset, escape)}
      ${activityControls(visit.hintOpen, showGuide, letterFeedback(variant, visit.notice, visit.hintOpen, guided))}
    </section>`;
    }
    if (visit.activity !== "number-path" || variant.activity !== "number-path") {
        throw new Error("The activity does not match the variant.");
    }
    const { position, hops } = visit.numberPath;
    const previous = hops.length ? hops.at(-2) ?? variant.start : null;
    const guidedStep = guided ? nextGuidedStep(variant, visit.numberPath) : undefined;
    const direction = Math.sign(variant.change);
    const boardLabel = variant.board === "line" ? "Number line" : "Number path";
    const showOnDock = direction < 0 && hops.length > 0;
    const trace = new Map(hops.map((_, index) => [index === 0 ? variant.start : hops[index - 1], index + 1]));
    const cells = Array.from({ length: variant.maximum - variant.minimum + 1 }, (_, index) => {
        const value = variant.minimum + index;
        const name = value === position ? "Cart on" : value === previous ? "Undo to" : "Move to";
        const hop = trace.get(value);
        return `<div class="step">
      ${hop ? `<span class="hop ${direction < 0 ? "left-hop" : ""}" aria-hidden="true"><b>${hop}</b></span>` : ""}
      ${position === value ? `<span class="cart">${icon("cart")}</span>` : ""}
      <button type="button" tabindex="-1" class="stone ${position === value ? "current" : ""}
        ${guidedStep === value ? "guided" : ""}" data-action="move" data-value="${value}"
        aria-label="${name} ${value}"${position === value ? ' aria-current="step"' : ""}>${value}</button>
      ${variant.start === value ? '<span class="start-label">Start</span>' :
            variant.board === "line" && value === 10 ? '<span class="ten-label">Ten</span>' : ""}
    </div>`;
    }).join("");
    let message = "";
    const overshot = hops.length > Math.abs(variant.change);
    if (visit.notice === "retry")
        message = overshot
            ? "Try going back one hop." : "Keep going. Count the hops and try again.";
    else if (visit.notice === "next")
        message = "Try one hop at a time.";
    else if (guided && guidedStep === undefined)
        message = "You made all the hops. Tap the arrow.";
    else if (guided)
        message = overshot
            ? "Try the marked spot to undo one hop." : "Try the marked spot. Count the hop.";
    else if (visit.hintOpen)
        message = variant.hint;
    return `<section class="activity" aria-labelledby="scene-title">
    ${head}
    <div class="board-meta">
      <div class="supply-groups">
        ${ferrySupplies("On the boat", position, variant)}
        ${showOnDock ? ferrySupplies("On the dock", hops.length, variant) : ""}
      </div>
      <span class="direction">${direction > 0 ? "Add →" : "← Take away"}</span></div>
    <div class="board" role="group" aria-label="${boardLabel}" aria-describedby="board-help" tabindex="0">
      <div class="rail ${variant.board}" style="--positions:${variant.maximum - variant.minimum + 1}">${cells}</div>
    </div>
    <p class="sr-only" id="board-help">Use arrow keys to move one spot. Tap the previous number to undo. Cart on
      ${position}. ${hops.length} ${hops.length === 1 ? "hop" : "hops"}.</p>
    ${activityControls(visit.hintOpen, showGuide, message)}
  </section>`;
}
function sheet(content, className = "") {
    return `<div class="shade"><section class="sheet ${className}" aria-labelledby="scene-title">${content}</section></div>`;
}
function activeProfile() {
    return family.profiles.find(({ id }) => id === family.activeId);
}
function replaceProfile(profile) {
    family = { ...family, profiles: family.profiles.map((item) => item.id === profile.id ? profile : item) };
}
function progressOf(value) {
    const { placeId, landmarkId, discoveries, effects, attempts, completions } = value;
    return { placeId, landmarkId, discoveries, effects, attempts, completions };
}
function restoreProfile(profile) {
    const { progress } = profile;
    const place = catalog.places.find(({ id }) => id === progress.placeId);
    const hasCheckpoint = place?.landmarks.some(({ id }) => id === progress.landmarkId);
    session = { ...progress, screen: { kind: "map" } };
    if (!hasCheckpoint) {
        session.placeId = catalog.start.place;
        session.landmarkId = catalog.start.landmark;
    }
    panel = "play";
}
async function loadProfiles() {
    panel = "loading";
    render();
    try {
        family = await readFamily();
        const profile = activeProfile();
        if (profile)
            restoreProfile(profile);
        else
            panel = "choose";
        initialReadFailed = false;
    }
    catch {
        initialReadFailed = true;
        panel = "choose";
    }
    render("#scene-title");
}
const assistanceLabels = {
    independent: "Independent",
    retried: "After a retry",
    hinted: "With a hint",
    guided: "Guided",
};
const accessLabels = {
    visual: "Visual",
    "directions-audio": "Directions audio",
    "narrated-target": "Target spoken",
    "screen-reader": "Screen reader declared",
    "device-read-aloud": "Device read-aloud declared",
};
function readingAccessForm(profile) {
    return `<form id="reading-access"><label for="reading-access-mode">Reading access</label>
    <select name="mode" id="reading-access-mode">
      <option value="" ${!profile.readingAccess ? "selected" : ""}>No access declaration</option>
      <option value="screen-reader" ${profile.readingAccess === "screen-reader" ? "selected" : ""}>Screen reader</option>
      <option value="device-read-aloud" ${profile.readingAccess === "device-read-aloud" ? "selected" : ""}>Device read-aloud</option>
    </select>
    <small>Choose any reading access this explorer uses.</small>
    <button class="button" type="submit">Save reading access</button></form>`;
}
function activityReport(profile) {
    const attempts = profile.progress.attempts.slice(-8).reverse();
    const rows = attempts.map((attempt) => {
        const encounter = catalog.encounters.find(({ id }) => id === attempt.encounterId);
        const access = attempt.access.map((mode) => accessLabels[mode]).join(" · ");
        let assistance = assistanceLabels[attempt.assistance];
        if (attempt.target === "R1" && attempt.assistance === "independent" &&
            attempt.access.some((mode) => ["screen-reader", "device-read-aloud", "narrated-target"].includes(mode))) {
            assistance = "With access support";
        }
        else if (attempt.target === "spoken-rhyme" && attempt.assistance === "independent") {
            assistance = "Listening practice";
        }
        const current = catalog.variants.find(v => v.id === attempt.variantId && v.revision === attempt.revision);
        const retired = current ? "" : `<small>${escape(attempt.context?.label ?? attempt.variantId)} · retired ·
      ${escape(attempt.context?.mode ?? attempt.target)} · revision ${attempt.revision}</small>`;
        let response;
        if ("choiceId" in attempt.response) {
            const variant = current;
            const choiceId = attempt.response.choiceId;
            const choice = variant?.activity === "word-picture" ? variant.choices.find(({ id }) => id === choiceId) : undefined;
            response = `Picked ${escape(attempt.context?.choice ?? choice?.label ?? choiceId)}`;
        }
        else {
            response = `Cart on ${attempt.response.position} · ${attempt.response.hops.length} hops`;
        }
        const help = attempt.support.length ? ` · Help used: ${attempt.support.join(", ")}` : "";
        return `<li><strong>${escape(encounter?.title ?? attempt.encounterId)}</strong>${retired}
      <span>${attempt.correct ? "Correct" : "Needs another try"} · ${assistance}</span>
      <small>${escape(attempt.band)} · ${escape(attempt.target === "spoken-rhyme" ? "Spoken rhyme" : attempt.target)} ·
      ${response} · ${access}${escape(help)}</small></li>`;
    }).join("");
    return `<section aria-label="Recent evidence"><h2>Recent evidence</h2>
    ${rows ? `<ul class="evidence-list">${rows}</ul>` : "<p>No attempts yet.</p>"}</section>`;
}
function profileButtons(action) {
    return family.profiles.map((profile) => `<button type="button" class="button explorer-choice"
    data-action="${action}" data-value="${escape(profile.id)}"
    ${action === "report" ? `aria-pressed="${profile.id === reportId}"` : ""}>
    <img src="${asset(avatars[profile.avatar].asset)}" alt="">
    ${escape(profileLabel(profile, family.profiles))}</button>`).join("");
}
function playtestPickers() {
    if (!playtest)
        return "";
    return catalog.encounters.filter(({ variants }) => (variants?.length ?? 0) > 1)
        .map((encounter) => {
        const label = `Test problem: ${encounter.title}`;
        const current = playtestVariants.get(encounter.id) ?? encounter.variant;
        const options = encounter.variants.map((id) => {
            const variant = requireId(catalog.variants, id);
            return `<option value="${escape(id)}"${id === current ? " selected" : ""}>${escape(variant.label ?? id)}</option>`;
        }).join("");
        return `<label class="playtest-picker">${escape(label)}
        <select data-playtest-encounter="${escape(encounter.id)}">${options}</select></label>`;
    }).join("");
}
function familyView() {
    if (panel === "loading")
        return sheet(`${heading("Opening Riverbend…")}`, "family");
    if (panel === "choose") {
        const body = initialReadFailed
            ? '<p>Saved explorers couldn’t be opened.</p><button class="button" data-action="load-profiles">Try again</button>'
            : family.profiles.length ? `<div class="profile-choices">${profileButtons("play-as")}</div>`
                : '<p>Ask a grown-up to add your first explorer.</p>';
        return sheet(`${heading("Choose your explorer")}${body}<p role="status">${escape(familyMessage)}</p>`, "family");
    }
    if (panel === "gate") {
        return sheet(`${heading("Grown-ups only")}<p>Press and hold for two seconds to open grown-up tools.</p>
      <div class="actions">
        <button class="button primary" data-action="hold" aria-describedby="hold-alternative">Hold for grown-up tools</button>
        ${iconButton("Back to explorers", "choose", "back")}
      </div>
      <details id="hold-alternative"><summary>I can’t press and hold</summary>
        <button class="button" type="button" data-action="open-tools">Open grown-up tools</button>
      </details>`, "family");
    }
    const selected = family.profiles.find(({ id }) => id === reportId);
    const choices = Object.entries(avatars).map(([id, avatar]) => `<label class="avatar-choice">
    <input type="radio" name="avatar" value="${id}" ${id === "fox" ? "checked" : ""}>
    <img src="${asset(avatar.asset)}" alt="">${avatar.name}</label>`).join("");
    return sheet(`${heading("Grown-up tools")}
    <div class="family-grid">
      <form id="new-explorer"><h2>Add an explorer</h2>
        <label for="nickname">Nickname</label>
        <input id="nickname" name="nickname" maxlength="28" autocomplete="off" required>
        <fieldset><legend>Avatar</legend><div class="profile-choices">${choices}</div></fieldset>
        <button type="submit" class="button primary">Add explorer</button>
      </form>
      <div class="reports">
        ${family.profiles.length ? `<div class="profile-choices">${profileButtons("report")}</div>` : ""}
        ${selected ? readingAccessForm(selected) + activityReport(selected) : "<p>Add an explorer to view their activity here.</p>"}
      </div>
    </div>
    ${playtestPickers()}
    <p role="status">${escape(familyMessage)}</p>
    <button class="button" data-action="choose">Back to explorers</button>
    <div data-offline-panel></div>`, "family");
}
function render(focus) {
    const screen = session.screen;
    const onMap = panel === "play" && screen.kind === "map";
    villageTools.hidden = !(onMap || (panel === "choose" && !initialReadFailed));
    journalButton.hidden = !onMap;
    chooserButton.hidden = !onMap;
    let body = "";
    if (panel !== "play") {
        body = familyView();
    }
    else if (screen.kind === "request") {
        const encounter = encounterFor(catalog, screen.visit);
        body = sheet(`<img class="portrait" src="${asset(encounter.resident.portrait)}" alt="">
      <div><p class="resident">${escape(encounter.resident.name)}</p>${heading(encounter.title)}
      ${spokenLine(encounter.request)}
      <div class="actions">${iconButton("Not now", "map", "close")}${iconButton("Start", "start", "next", true)}</div></div>`, "request");
    }
    else if (screen.kind === "activity") {
        body = `<div class="shade">${activity(screen)}</div>`;
    }
    else if (screen.kind === "result") {
        const outcome = requireId(catalog.outcomes, screen.outcomeId);
        body = sheet(`${heading(outcome.title)}<p>${escape(outcome.message)}</p><div class="actions">
      <button type="button" class="button" data-action="journal">${icon("book")}Journal</button>
      ${iconButton("Back to the village", "map", "next", true)}
      </div>`, "result");
    }
    else if (screen.kind === "journal") {
        const entries = catalog.outcomes.filter(({ discovery }) => session.discoveries.includes(discovery.id))
            .map(({ discovery }) => `<li>${icon("check")}${escape(discovery.name)}</li>`).join("");
        body = sheet(`${heading("Explorer Journal")}${entries ? `<ul class="journal">${entries}</ul>`
            : "<p>Your discoveries will go here.</p>"}${iconButton("Back to the village", "map", "back", true)}`, "result");
    }
    stage.innerHTML = world() + body;
    mountOfflinePanel(stage.querySelector("[data-offline-panel]"));
    stage.classList.toggle("activity-open", screen.kind === "activity");
    if (focus)
        stage.querySelector(focus)?.focus({ preventScroll: true });
}
function stopAudio() {
    audio?.pause();
    audio = undefined;
}
function say(clip) {
    stopAudio();
    const playback = new Audio(asset(clip));
    audio = playback;
    playback.play().catch(() => {
        if (audio === playback)
            announcer.textContent = "The voice could not play. You can still read the words.";
    });
}
function applySession(next, focus, submit) {
    const oldKind = session.screen.kind;
    const boardScroll = stage.querySelector(".board")?.scrollLeft ?? 0;
    const activityScroll = stage.querySelector(".activity")?.scrollTop ?? 0;
    session = next;
    if (oldKind !== session.screen.kind)
        stopAudio();
    const retry = submit && session.screen.kind === "activity";
    render(retry ? (session.screen.kind === "activity" && session.screen.visit.activity === "word-picture"
        ? '[data-action="picture"]' : '[data-action="submit"]') : focus);
    const board = stage.querySelector(".board");
    const sheet = stage.querySelector(".activity");
    if (board)
        board.scrollLeft = boardScroll;
    if (sheet)
        sheet.scrollTop = activityScroll;
    if (session.screen.kind === "activity" && session.screen.visit.activity === "word-picture") {
        const message = stage.querySelector(".message")?.textContent ?? "";
        const { choiceId } = session.screen.visit.letter;
        announcer.textContent = message || (choiceId ? `Selected ${choiceId}.` : "Choose a picture.");
    }
    if (session.screen.kind === "activity" && session.screen.visit.activity === "number-path") {
        const { position, hops } = session.screen.visit.numberPath;
        const message = stage.querySelector(".message")?.textContent ?? "";
        announcer.textContent = `Cart on ${position}. ${hops.length} ${hops.length === 1 ? "hop" : "hops"}. ${message}`;
        const current = board?.querySelector(".current");
        if (board && current) {
            const relativeLeft = current.getBoundingClientRect().left - board.getBoundingClientRect().left;
            if (relativeLeft < 0)
                board.scrollLeft += relativeLeft - 12;
            if (relativeLeft + current.offsetWidth > board.clientWidth) {
                board.scrollLeft += relativeLeft + current.offsetWidth - board.clientWidth + 12;
            }
        }
    }
}
function showSaveMessage(message, recovery) {
    saveNotice.hidden = message === "";
    saveNotice.innerHTML = `<span role="status">${escape(message)}</span>${recovery ?
        `<button class="button" type="button" data-action="${recovery}">${recovery === "retry-save" ? "Retry save" : "Reload"}</button>`
        : ""}`;
    if (recovery)
        saveNotice.querySelector("button")?.focus();
}
async function commitProgress() {
    if (busy || !pendingSave)
        return;
    const write = pendingSave;
    busy = true;
    showSaveMessage("Saving progress…");
    try {
        const saved = await saveProgress(write.profile, progressOf(write.next), write.id);
        replaceProfile(saved);
        pendingSave = undefined;
        applySession(write.next, write.focus, write.submit);
        showSaveMessage("");
        if (write.submit)
            announcer.textContent += " Progress saved.";
    }
    catch (error) {
        if (error instanceof StaleProgressError) {
            showSaveMessage("Progress changed in another tab. Reload to continue.", "reload");
        }
        else {
            showSaveMessage("Progress couldn’t be saved.", "retry-save");
        }
    }
    finally {
        busy = false;
    }
}
function update(action, focus = "#scene-title") {
    const next = reduce(catalog, session, action);
    if (next === session)
        return;
    const profile = activeProfile();
    const changedCheckpoint = action.type === "arrive" &&
        (next.placeId !== session.placeId || next.landmarkId !== session.landmarkId);
    const addedAttempt = action.type === "submit" && next.attempts.length > session.attempts.length;
    if (profile && (changedCheckpoint || addedAttempt)) {
        pendingSave = { profile, next, id: action.type === "submit" ? action.id : localId(), focus,
            submit: addedAttempt };
        void commitProgress();
    }
    else {
        applySession(next, focus, action.type === "submit");
    }
}
function openTools() {
    cancelHold();
    panel = "tools";
    familyMessage = "";
    reportId = activeProfile()?.id;
    render("#scene-title");
}
function startHold() {
    if (panel === "gate" && holdTimer === undefined)
        holdTimer = window.setTimeout(openTools, 2000);
}
function cancelHold() {
    clearTimeout(holdTimer);
    holdTimer = undefined;
}
async function playAs(id) {
    const profile = family.profiles.find((item) => item.id === id);
    if (!profile)
        return;
    busy = true;
    try {
        await selectProfile(id);
        family = { ...family, activeId: id };
        restoreProfile(profile);
        familyMessage = "";
        render("#scene-title");
    }
    catch (error) {
        familyMessage = error instanceof StaleProgressError ? "The village changed. Reload to continue." :
            "The explorer couldn’t be opened. Try again.";
        render('[data-action="play-as"]');
    }
    finally {
        busy = false;
    }
}
document.addEventListener("change", (event) => {
    const select = event.target;
    if (!playtest || panel !== "tools" || !(select instanceof HTMLSelectElement))
        return;
    const encounter = catalog.encounters.find(({ id }) => id === select.dataset.playtestEncounter);
    if (encounter?.variants?.includes(select.value))
        playtestVariants.set(encounter.id, select.value);
});
document.addEventListener("submit", async (event) => {
    if (!(event.target instanceof HTMLFormElement) || !["new-explorer", "reading-access"].includes(event.target.id))
        return;
    event.preventDefault();
    if (panel !== "tools" || busy)
        return;
    const form = new FormData(event.target);
    if (event.target.id === "reading-access") {
        const profile = family.profiles.find(({ id }) => id === reportId);
        if (!profile)
            return;
        const mode = form.get("mode");
        const access = mode === "screen-reader" || mode === "device-read-aloud" ? mode : undefined;
        busy = true;
        try {
            replaceProfile(await saveReadingAccess(profile, access, localId()));
            familyMessage = "Reading access saved.";
            render("#reading-access-mode");
        }
        catch {
            stage.querySelector('[role="status"]').textContent = "Reading access couldn’t be saved. Reload and try again.";
        }
        finally {
            busy = false;
        }
        return;
    }
    const nickname = String(form.get("nickname") ?? "").trim();
    const avatar = form.get("avatar");
    if (!nickname || typeof avatar !== "string" || !Object.hasOwn(avatars, avatar))
        return;
    const profile = {
        id: localId(), nickname, avatar: avatar, createdAt: Date.now(), revision: 0,
        progress: progressOf(startSession(catalog)),
    };
    busy = true;
    try {
        await addProfile(profile);
        family = { ...family, profiles: [...family.profiles, profile] };
        reportId = profile.id;
        familyMessage = `${nickname} was added.`;
        render("#nickname");
    }
    catch (error) {
        familyMessage = error instanceof StaleProgressError ? "The village changed. Reload to continue." :
            "The explorer couldn’t be saved. Try again.";
        stage.querySelector('[role="status"]').textContent = familyMessage;
    }
    finally {
        busy = false;
    }
});
async function walk(landmarkId) {
    if (walking)
        return;
    const place = requireId(catalog.places, session.placeId);
    const points = walkRoute(place, session.landmarkId, landmarkId);
    if (!points)
        return;
    walking = true;
    const map = stage.querySelector(".world-interactive");
    const explorer = map?.querySelector(".walker");
    if (map && explorer && points.length && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
        const bounds = map.getBoundingClientRect();
        const positionOnMap = (image) => {
            const portrait = image.getBoundingClientRect();
            // The free-standing portrait is translated by half its width and 60% of its height.
            return {
                x: (portrait.left + portrait.width / 2 - bounds.left) / bounds.width * 100,
                y: (portrait.top + portrait.height * .6 - bounds.top) / bounds.height * 100,
            };
        };
        const start = positionOnMap(explorer);
        const destination = map.querySelector(`.pin[data-value="${CSS.escape(landmarkId)}"]`)?.parentElement;
        if (destination) {
            // Use the same responsive parking layout as the stationary portrait.
            const parked = explorer.cloneNode(false);
            parked.style.visibility = "hidden";
            destination.append(parked);
            points[points.length - 1] = positionOnMap(parked);
            parked.remove();
        }
        map.append(explorer);
        explorer.classList.add("walker-moving");
        const route = [start, ...points];
        const animation = explorer.animate(route.map(({ x, y }) => ({
            left: x + "%", top: y + "%",
        })), { duration: 650, easing: "ease-in-out", fill: "forwards" });
        await animation.finished.catch(() => { });
    }
    walking = false;
    const encounterId = requireId(place.landmarks, landmarkId).encounter;
    const variantId = playtest && encounterId ? playtestVariants.get(encounterId) : undefined;
    update({ type: "arrive", landmarkId, variantId });
}
document.addEventListener("click", (event) => {
    const control = event.target.closest("button[data-action]");
    if (!control || walking || busy)
        return;
    const { action, value } = control.dataset;
    if (pendingSave) {
        if (action === "retry-save")
            void commitProgress();
        if (action === "reload")
            window.location.reload();
        return;
    }
    switch (action) {
        case "choose":
            stopAudio();
            cancelHold();
            panel = "choose";
            familyMessage = "";
            render("#scene-title");
            break;
        case "gate":
            panel = "gate";
            render("#scene-title");
            break;
        case "open-tools":
            if (panel === "gate")
                openTools();
            break;
        case "load-profiles":
            void loadProfiles();
            break;
        case "play-as":
            void playAs(value);
            break;
        case "report":
            if (panel === "tools") {
                reportId = value;
                render(`[data-action="report"][data-value="${value}"]`);
            }
            break;
        case "walk":
            void walk(value);
            break;
        case "listen": {
            const screen = session.screen;
            if (screen.kind === "activity" && screen.visit.activity === "word-picture" &&
                screen.visit.notice === "listen-first") {
                update({ type: "listen" }, '[data-action="listen"]');
            }
            else {
                session = reduce(catalog, session, { type: "listen" });
            }
            say(value);
            break;
        }
        case "picture":
            update({ type: "picture", choiceId: value }, `[data-action="picture"][data-value="${CSS.escape(value)}"]`);
            break;
        case "move":
            update({ type: "move", destination: Number(value) }, ".board");
            break;
        case "hint":
            update({ type: "hint" }, '[data-action="hint"]');
            break;
        case "guide": {
            if (session.screen.kind !== "activity")
                break;
            const variant = variantFor(catalog, session.screen.visit);
            update({ type: "guide" }, variant.activity === "word-picture" ? '[data-action="picture"]' : ".board");
            say(variant.guideAudio);
            break;
        }
        case "submit": {
            const profile = activeProfile();
            if (profile)
                update({ type: "submit", profileId: profile.id, id: localId(), submittedAt: Date.now(),
                    readingAccess: profile.readingAccess });
            break;
        }
        case "map":
        case "journal":
        case "start":
            update({ type: action });
            break;
    }
});
stage.addEventListener("keydown", (event) => {
    if (pendingSave || busy || panel !== "play" || !["ArrowLeft", "ArrowRight"].includes(event.key) ||
        !event.target.closest(".board") || session.screen.kind !== "activity" ||
        session.screen.visit.activity !== "number-path")
        return;
    event.preventDefault();
    const { position } = session.screen.visit.numberPath;
    update({ type: "move", destination: position + (event.key === "ArrowRight" ? 1 : -1) }, ".board");
});
stage.addEventListener("pointerdown", (event) => {
    const control = event.target.closest('[data-action="hold"]');
    if (!control || event.button !== 0)
        return;
    control.setPointerCapture(event.pointerId);
    startHold();
});
stage.addEventListener("pointerup", cancelHold);
stage.addEventListener("pointercancel", cancelHold);
stage.addEventListener("focusout", cancelHold);
stage.addEventListener("keydown", (event) => {
    if (event.target.matches('[data-action="hold"]') && ["Enter", " "].includes(event.key)) {
        event.preventDefault();
        startHold();
    }
});
stage.addEventListener("keyup", (event) => {
    if (["Enter", " "].includes(event.key))
        cancelHold();
});
window.addEventListener("blur", cancelHold);
void loadProfiles().then(() => {
    if (!initialReadFailed)
        navigator.serviceWorker?.controller?.postMessage("village-booted");
});
