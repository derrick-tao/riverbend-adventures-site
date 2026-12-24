import { bandLabels, estimateTarget, isSkillTarget, recommendEncounter, usesAnswerDisclosingAccess } from "./adaptation.js";
import { playtest } from "./build-mode.js";
import { catalog } from "./catalog.js";
import { clubEncounters, clubSuggestion } from "./explorer-club.js";
import { setupOfflinePanel } from "./offline-panel.js";
import { villageReadiness, villageReadinessPolicy } from "./readiness.js";
import { addProfile, readFamily, saveProgress, saveReadingAccess, selectProfile, StaleProgressError } from "./profile-store.js";
import { availableAvatars, avatars, localId, profileLabel } from "./profiles.js";
import { letterFeedback, letterPictures } from "./letter-view.js";
import { storyView } from "./story-view.js";
import { signBoard, signStatus, signDescription } from "./sign.js";
import { markerLabel, trailBoard } from "./trail.js";
import { cargoBoard, ferryEvidence, ferryStatus, pathBoard } from "./ferry-view.js";
import { denominations, marketResponse } from "./market-round.js";
import { marketBoard, marketFeedback } from "./market-view.js";
import { currentWelcome, encounterFor, reduce, requireId, startSession, variantFor, walkRoute } from "./session.js";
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
    signpost: '<path d="M12 12v9M12 3v3M4 6h13l4 3-4 3H4z"/>',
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
const welcomeButton = document.querySelector('[data-action="welcome-open"]');
const suggestionButton = document.querySelector('[data-action="suggestion"]');
const clubButton = document.querySelector('[data-action="club-open"]');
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
const avatarKeys = availableAvatars(catalog.expandedRoster);
document.documentElement.classList.toggle("expanded-roster", !!catalog.expandedRoster);
function asset(id) {
    return "./media/" + catalog.assets[id].file;
}
function avatarPortrait(avatar) {
    const id = avatars[avatar].asset;
    return asset(Object.hasOwn(catalog.assets, id) ? id : catalog.explorer);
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
    if (!clip)
        return `<p class="spoken-line">${escape(text)}</p>`;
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
    const onTrail = panel === "play" && session.screen.kind === "activity" &&
        session.screen.visit.activity === "trail-markers" && !session.screen.visit.source;
    const profile = activeProfile();
    const avatar = profile ? avatars[profile.avatar] : null;
    const explorer = `<img class="walker" src="${profile ? avatarPortrait(profile.avatar) : asset(catalog.explorer)}" alt="${avatar?.name ?? "Fox"} explorer"
    draggable="false" style="${at(place.anchors[landmark.anchor])}">`;
    const markers = place.landmarks.filter((marker) => marker.touchAnchor || marker.encounter);
    const pins = markers.map((marker) => {
        const success = marker.encounter && session.discoveries.includes(requireId(catalog.outcomes, requireId(catalog.encounters, marker.encounter).outcome).discovery.id);
        return `<div class="pin-marker" style="${at(place.anchors[marker.touchAnchor ?? marker.anchor])}">
      <button type="button" class="button pin" data-action="walk" data-value="${escape(marker.id)}">${icon(success ? "check" : marker.icon ?? "boat")}${escape(marker.label)}</button>
      ${marker === landmark ? explorer : ""}
    </div>`;
    }).join("");
    return `<div class="world${onMap || onTrail ? " world-interactive" : ""}">
    <img class="scene" src="${asset(place.artwork)}" alt="" draggable="false">
    ${effects}
    ${onMap ? `<section class="map-caption${catalog.draft ? " map-caption-compact" : ""}">${heading(place.label)}
      ${catalog.draft ? "" : "<p>Where would you like to help?</p>"}
      <p class="place-name">At ${escape(landmark.label)}</p></section>
    ${pins}${markers.includes(landmark) ? "" : explorer}` : onTrail ? explorer : ""}
  </div>`;
}
function symbols(count, illustration) {
    if (illustration === "trail-marker")
        return '<span class="trail-marker" aria-hidden="true">❧</span>';
    if (illustration === "story-book")
        return icon("book");
    if (illustration === "signpost")
        return `<span class="signpost-effect">${icon("signpost")}</span>`;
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
function activity(screen) {
    const { visit } = screen;
    const encounter = encounterFor(catalog, visit);
    const variant = variantFor(catalog, visit);
    const guided = visit.support.includes("guided");
    const showGuide = !guided && (visit.hintOpen || visit.misses >= 2);
    const welcome = visit.source === "welcome";
    const back = welcome ? `<button type="button" class="button" data-action="welcome-pause">Pause welcome</button>`
        : visit.source === "club" ? iconButton("Back to Explorer Club", "club-back", "back") : iconButton("Back", "map", "back");
    const skip = welcome ? `<button type="button" class="button" data-action="welcome-skip">Skip welcome</button>` : "";
    const head = `<div class="activity-head${welcome ? " welcome-head" : ""}">${welcome ? heading(encounter.title) + back + skip : back + heading(encounter.title)}</div>
    ${spokenLine(variant.prompt)}`;
    if (visit.activity === "word-picture" && variant.activity === "word-picture") {
        return `<section class="activity letter-activity" aria-labelledby="scene-title">
      ${head}
      ${letterPictures(variant, visit.letter, visit.hintOpen, guided, asset, escape)}
      ${activityControls(visit.hintOpen, showGuide, letterFeedback(variant, visit.notice, visit.hintOpen, guided))}
    </section>`;
    }
    if (visit.activity === "story-detail" && variant.activity === "story-detail") {
        const message = visit.notice === "retry" ? "Read the story again and try another answer." :
            visit.notice === "pick" ? "Choose an answer first." : guided ? "Try the marked choice." :
                visit.hintOpen ? variant.hint : "";
        return `<section class="activity story-activity" aria-labelledby="scene-title">${head}
      ${storyView(variant, visit.story, guided, escape)}
      ${activityControls(visit.hintOpen, showGuide, message)}
    </section>`;
    }
    if (visit.activity === "trail-markers" && variant.activity === "trail-markers") {
        const message = visit.notice === "retry" ? "Look at the markers and try again." :
            visit.notice === "pick" ? "Choose a marker first." : guided ? "Try the marked choice." :
                visit.hintOpen ? variant.hint : "";
        return `<section class="activity trail-activity" aria-labelledby="scene-title">
      ${head}${trailBoard(variant, visit.choiceId, guided)}
      ${activityControls(visit.hintOpen, showGuide, message)}
    </section>`;
    }
    if (visit.activity === "market-pack" && variant.activity === "market-pack") {
        return `<section class="activity market-activity" aria-labelledby="scene-title">
      ${head}
      ${marketBoard(variant, visit.market, guided)}
      ${activityControls(visit.hintOpen, showGuide, marketFeedback(variant, visit.market, visit.notice === "retry", visit.hintOpen, guided))}
    </section>`;
    }
    if (visit.activity === "sign-shapes" && variant.activity === "sign-shapes") {
        const message = visit.notice === "retry" ? signDescription(variant).retry :
            visit.notice === "pick" ? (variant.mode === "compose" ? "Place all the pieces first." : "Choose a shape first.") :
                guided ? (variant.mode === "compose" ? "Try the marked layout." : "Try a marked shape.") :
                    visit.hintOpen ? variant.hint :
                        variant.mode === "compose" ? "Pick a piece, then tap the sign." : "";
        return `<section class="activity sign-activity" aria-labelledby="scene-title">
      ${head}${signBoard(variant, visit.sign, guided)}
      ${activityControls(visit.hintOpen, showGuide, message)}
    </section>`;
    }
    if (visit.activity !== "number-path" || variant.activity !== "number-path") {
        throw new Error("The activity does not match the variant.");
    }
    const round = visit.numberPath;
    const state = { guided, hintOpen: visit.hintOpen, notice: visit.notice };
    const board = variant.board === "grouped" && "stages" in round ? cargoBoard(variant, round, state, spokenLine, symbols)
        : variant.board !== "grouped" && !("stages" in round) ? pathBoard(variant, round, state, icon("cart"), symbols)
            : undefined;
    if (!board)
        throw new Error("The Ferry board does not match the variant.");
    return `<section class="activity" aria-labelledby="scene-title">
    ${head}
    ${board.html}
    ${activityControls(visit.hintOpen, showGuide, board.message)}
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
    const { placeId, landmarkId, discoveries, effects, attempts, completions, welcome, celebration } = value;
    return { placeId, landmarkId, discoveries, effects, attempts, completions, ...(welcome && { welcome }), ...(celebration && { celebration }) };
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
    "narrated-story": "Story narration",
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
function challengeReport(profile) {
    const welcome = currentWelcome(catalog, profile.progress);
    const status = welcome?.status === "skipped" ? "Welcome skipped" :
        welcome?.status === "complete" ? "Welcome complete" : welcome ? "Welcome in progress" : "Welcome available";
    const estimates = catalog.encounters.map(encounter => {
        const { target } = requireId(catalog.variants, encounter.variant);
        if (!isSkillTarget(target))
            return "";
        const estimate = estimateTarget(catalog, profile.progress.attempts, target);
        return `<li>${escape(encounter.title)} · ${bandLabels[estimate.band]} ·
      ${estimate.basis === "provisional" ? "Provisional" : "Adapted through play"}</li>`;
    }).join("");
    return `<section aria-label="Challenge estimates"><h2>Challenge estimates</h2>${catalog.welcome ? `<p>${status}</p>` : ""}<ul>${estimates}</ul></section>`;
}
function evidenceRow(attempt) {
    const encounter = catalog.encounters.find(({ id }) => id === attempt.encounterId);
    const access = attempt.access.map((mode) => accessLabels[mode]).join(" · ");
    const assistance = attempt.assistance === "independent" && attempt.target === "spoken-rhyme"
        ? "Listening practice"
        : attempt.assistance === "independent" && usesAnswerDisclosingAccess(attempt)
            ? "With access support" : assistanceLabels[attempt.assistance];
    const current = catalog.variants.find(v => v.id === attempt.variantId && v.revision === attempt.revision);
    const taskLabel = escape(attempt.context?.label ?? current?.label ?? current?.prompt.text ?? attempt.variantId);
    const task = current ? taskLabel : `${taskLabel} · retired ·
    ${escape(attempt.context?.mode ?? attempt.target)} · revision ${attempt.revision}`;
    let response;
    if ("choiceId" in attempt.response) {
        const variant = current;
        const choiceId = attempt.response.choiceId;
        const choice = variant?.activity === "word-picture" ? variant.choices.find(({ id }) => id === choiceId) : undefined;
        response = `Picked ${escape(attempt.context?.choice ?? choice?.label ?? choiceId)}`;
    }
    else if ("marketMode" in attempt.response) {
        response = marketResponse(attempt.response);
    }
    else if ("placements" in attempt.response) {
        response = `Placed ${attempt.response.placements.length} pieces`;
    }
    else {
        response = escape(ferryEvidence(attempt.response));
    }
    const stop = attempt.intermediateStop;
    const stage = stop ? `Stop ${stop.number} of ${stop.total} · ` : "";
    const help = attempt.support.length ? ` · Help used: ${attempt.support.join(", ")}` : "";
    const source = attempt.source === "welcome" ? "Welcome"
        : attempt.source === "club" ? "Explorer Club" : "Village";
    return `<li><strong>${escape(encounter?.title ?? attempt.encounterId)}</strong><small>${source}</small><small>${task}</small>
    <span>${stage}${attempt.correct ? "Correct" : "Needs another try"} · ${assistance}</span>
    <small>${escape(attempt.band)} · ${escape(attempt.target === "spoken-rhyme" ? "Spoken rhyme" : attempt.target)} ·
    ${response} · ${access}${escape(help)}</small></li>`;
}
function activityReport(profile) {
    const rows = profile.progress.attempts.slice(-8).reverse().map(evidenceRow).join("");
    return `<section aria-label="Recent evidence"><h2>Recent evidence</h2>
    ${rows ? `<ul class="evidence-list">${rows}</ul>` : "<p>No attempts yet.</p>"}</section>`;
}
function readinessReport(profile) {
    const { attempts, celebration } = profile.progress;
    const readiness = villageReadiness(catalog, attempts);
    const allReady = readiness.every(({ evidence }) => evidence);
    const rows = readiness.map(({ target, band, installed, evidence }) => {
        const encounter = catalog.encounters.find(entry => requireId(catalog.variants, entry.variant).target === target);
        const examples = evidence ? attempts.filter(attempt => evidence.evidenceIds.includes(attempt.id)) : [];
        return `<li><strong>${escape(encounter?.title ?? villageTargetLabels[target])}</strong>
      <span>${installed ? `${bandLabels[band]} · ${evidence ? "Evidence collected" :
            "Needs varied independent work and a fresh example at this band"}` : "Activity unavailable in this village package"}</span>
      ${examples.length ? `<details><summary>Supporting examples</summary>
        <ul class="evidence-list">${examples.map(evidenceRow).join("")}</ul></details>` : ""}</li>`;
    }).join("");
    return `<section aria-label="Village readiness"><h2>Village readiness</h2>
    <p>${allReady ? "All six village targets have qualifying evidence." :
        "Some village targets still need qualifying evidence."} Readiness policy version ${villageReadinessPolicy.version}.</p>
    ${celebration ? `<p>Village celebration earned under policy version ${celebration.policyVersion}.</p>` : ""}
    <ul class="evidence-list">${rows}</ul></section>`;
}
const villageTargetLabels = {
    M1: "Stock the Market", M2: "Prepare the Ferry", R1: "Deliver the Letter",
    R2: "Stories Under the Tree", L1: "Repair the Village Sign", L2: "The Mixed-Up Trail",
};
function profileButtons(action) {
    return family.profiles.map((profile) => `<button type="button" class="button explorer-choice"
    data-action="${action}" data-value="${escape(profile.id)}"
    ${action === "report" ? `aria-pressed="${profile.id === reportId}"` : ""}>
    <img src="${avatarPortrait(profile.avatar)}" alt="">
    ${escape(profileLabel(profile, family.profiles))}</button>`).join("");
}
function playtestPickers() {
    if (!playtest)
        return "";
    return catalog.encounters.filter(({ variants }) => (variants?.length ?? 0) > 1)
        .map((encounter) => {
        const label = `Test problem: ${encounter.title}`;
        const current = playtestVariants.get(encounter.id);
        const variants = encounter.variants.map(id => requireId(catalog.variants, id));
        const option = (variant) => {
            const label = variant.label ?? variant.id;
            const band = catalog.draft && variant.activity === "word-picture" ? variant.band + " · " : "";
            return `<option value="${escape(variant.id)}"${variant.id === current ? " selected" : ""}>${escape(band + label)}</option>`;
        };
        const bands = { K: "Kindergarten", G1: "Grade 1", G2: "Grade 2 intro" };
        const options = encounter.id === "prepare-ferry" ? Object.entries(bands).map(([band, name]) => {
            const cases = variants.filter(variant => variant.band === band);
            return cases.length ? `<optgroup label="${name}">${cases.map(option).join("")}</optgroup>` : "";
        }).join("") : variants.map(option).join("");
        return `<label class="playtest-picker">${escape(label)}
        <select data-playtest-encounter="${escape(encounter.id)}"><option value="">Automatic</option>${options}</select></label>`;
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
    const choices = avatarKeys.map(id => `<label class="avatar-choice">
    <input type="radio" name="avatar" value="${id}" ${id === "fox" ? "checked" : ""}>
    <img src="${avatarPortrait(id)}" alt="">${avatars[id].name}</label>`).join("");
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
        ${selected ? readingAccessForm(selected) + challengeReport(selected) + activityReport(selected) + readinessReport(selected) : "<p>Add an explorer to view their activity here.</p>"}
      </div>
    </div>
    ${playtestPickers()}
    <p role="status">${escape(familyMessage)}</p>
    <button class="button" data-action="choose">Back to explorers</button>
    <div data-offline-panel></div>`, "family");
}
function clubView() {
    const suggestion = clubSuggestion(catalog, session.attempts, activeProfile()?.id ?? "");
    const choices = clubEncounters(catalog);
    const recommended = choices.find(({ id }) => id === suggestion?.encounterId);
    const option = (encounter, suggested = false) => `<button type="button" class="button${suggested ? " primary" : ""}" data-action="club-start"
      data-value="${escape(encounter.id)}">${suggested ? "Try " : ""}${escape(encounter.title)}</button>`;
    return sheet(`${heading("Explorer Club")}
    ${recommended ? `<div class="actions" aria-label="Suggested activity" role="group">${option(recommended, true)}</div>` : ""}
    <div class="actions" aria-label="Other activities" role="group">
      ${choices.filter(choice => choice !== recommended).map(choice => option(choice)).join("")}
    </div>
    <div class="actions">${iconButton("Back to the village", "map", "back")}</div>`, "result");
}
function render(focus) {
    const screen = session.screen;
    const onMap = panel === "play" && screen.kind === "map";
    villageTools.hidden = !(onMap || (panel === "choose" && !initialReadFailed));
    const welcome = currentWelcome(catalog, session);
    welcomeButton.hidden = !onMap || !catalog.welcome || (!!welcome && welcome.status !== "in-progress");
    welcomeButton.textContent = welcome ? "Resume welcome" : "Welcome adventure";
    const place = requireId(catalog.places, session.placeId);
    const suggestion = onMap && catalog.welcome ? recommendEncounter(catalog, place.landmarks.filter(stop => walkRoute(place, session.landmarkId, stop.id) !== null), session.attempts, activeProfile()?.id ?? "") : undefined;
    suggestionButton.hidden = !suggestion;
    if (suggestion) {
        suggestionButton.dataset.value = suggestion.landmarkId;
        suggestionButton.textContent = "Try " + requireId(place.landmarks, suggestion.landmarkId).label;
    }
    clubButton.hidden = !onMap || !clubEncounters(catalog).length;
    journalButton.hidden = !onMap;
    chooserButton.hidden = !onMap;
    let body = "";
    if (panel !== "play") {
        body = familyView();
    }
    else if (screen.kind === "club") {
        body = clubView();
    }
    else if (screen.kind === "club-result") {
        const celebrating = session.celebration?.triggerAttemptId === screen.attempt.id;
        body = sheet(`${heading(celebrating ? "Riverbend Village Celebration!" : "Practice finished!")}
      ${celebrating ? '<p>Find your celebration in the journal!</p>' : ""}<div class="actions">
      ${celebrating ? `<button type="button" class="button" data-action="journal">${icon("book")}Journal</button>` : ""}
      ${iconButton("Back to the village", "map", "next", true)}
      <button type="button" class="button" data-action="club-back">Choose another activity</button>
    </div>`, "result");
    }
    else if (screen.kind === "welcome") {
        body = welcome?.status === "complete"
            ? sheet(`${heading("Welcome to Riverbend!")}<p>Explore the village and meet the neighbors.</p>
        <div class="actions">${iconButton("Back to the village", "map", "next", true)}</div>`, "result")
            : sheet(`${heading("Welcome adventure")}<p>${welcome ? "Ready for another stop?" :
                "Meet your neighbors and try a few village activities."}</p>
        <div class="actions">
          <button type="button" class="button primary" data-action="welcome-next">${welcome ? "Next stop" : "Start welcome"}</button>
          <button type="button" class="button" data-action="welcome-pause">${welcome ? "Pause welcome" : "Not now"}</button>
          <button type="button" class="button" data-action="welcome-skip">Skip welcome</button>
        </div>`, "result");
    }
    else if (screen.kind === "request") {
        const encounter = encounterFor(catalog, screen.visit);
        body = sheet(`<img class="portrait" src="${asset(encounter.resident.portrait)}" alt="">
      <div><p class="resident">${escape(encounter.resident.name)}</p>${heading(encounter.title)}
      ${spokenLine(encounter.request)}
      <div class="actions">${iconButton("Not now", "map", "close")}${iconButton("Start", "start", "next", true)}</div></div>`, encounter.activity === "market-pack" && !catalog.expandedRoster ? "request market-request" : "request");
    }
    else if (screen.kind === "activity") {
        body = screen.visit.activity === "trail-markers" && !screen.visit.source ? activity(screen) : `<div class="shade">${activity(screen)}</div>`;
    }
    else if (screen.kind === "result") {
        const outcome = requireId(catalog.outcomes, screen.outcomeId);
        const celebrating = session.celebration?.triggerAttemptId === screen.attempt.id;
        body = sheet(`${heading(celebrating ? "Riverbend Village Celebration!" : outcome.title)}
      <p>${escape(outcome.message)}</p>
      ${celebrating ? "<p>The neighbors are celebrating all the ways you helped Riverbend. Find your celebration in the journal!</p>" : ""}
      <div class="actions">
      <button type="button" class="button" data-action="journal">${icon("book")}Journal</button>
      ${iconButton("Back to the village", "map", "next", true)}
      </div>`, "result");
    }
    else if (screen.kind === "journal") {
        const discoveries = catalog.outcomes.filter(({ discovery }) => session.discoveries.includes(discovery.id))
            .map(({ discovery }) => `<li>${icon("check")}${escape(discovery.name)}</li>`).join("");
        const entries = discoveries + (session.celebration ? `<li>${icon("check")}Riverbend Village Celebration</li>` : "");
        const illustration = catalog.journalArtwork
            ? `<img class="journal-illustration" src="${asset(catalog.journalArtwork)}" alt="" width="96" height="96">` : "";
        body = sheet(`${heading("Explorer Journal")}${illustration}${entries ? `<ul class="journal">${entries}</ul>`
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
    if (!clip)
        return;
    const playback = new Audio(asset(clip));
    audio = playback;
    playback.play().catch(() => {
        if (audio === playback)
            announcer.textContent = "The voice could not play. You can still read the words.";
    });
}
function applySession(next, focus, submit) {
    const before = session.screen;
    const previousStop = before.kind === "activity" && before.visit.activity === "number-path" &&
        "stages" in before.visit.numberPath ? before.visit.numberPath.stages.length : undefined;
    const boardScroll = stage.querySelector(".board")?.scrollLeft ?? 0;
    const activityScroll = stage.querySelector(".activity")?.scrollTop ?? 0;
    session = next;
    if (before.kind !== session.screen.kind ||
        (previousStop !== undefined && next.screen.kind === "activity" && next.screen.visit.activity === "number-path" &&
            "stages" in next.screen.visit.numberPath && next.screen.visit.numberPath.stages.length !== previousStop))
        stopAudio();
    const retry = submit && session.screen.kind === "activity";
    render(retry ? (session.screen.kind === "activity" && session.screen.visit.activity === "word-picture"
        ? '[data-action="picture"]' : '[data-action="submit"]') : focus);
    const board = stage.querySelector(".board");
    if (focus.includes("ferry-") && !stage.querySelector(focus))
        stage.querySelector(".cargo-board")?.focus();
    const sheet = stage.querySelector(".activity");
    if (board && !focus.includes('[data-action="move"]'))
        board.scrollLeft = boardScroll;
    if (sheet)
        sheet.scrollTop = activityScroll;
    if (session.screen.kind === "activity" && session.screen.visit.activity === "word-picture") {
        const message = stage.querySelector(".message")?.textContent ?? "";
        const { choiceId } = session.screen.visit.letter;
        announcer.textContent = message || (choiceId ? `Selected ${choiceId}.` : "Choose a picture.");
    }
    if (session.screen.kind === "activity" && session.screen.visit.activity === "story-detail") {
        announcer.textContent = stage.querySelector(".message")?.textContent ?? "";
    }
    if (session.screen.kind === "activity" && session.screen.visit.activity === "trail-markers") {
        const label = markerLabel(session.screen.visit.choiceId ?? "");
        announcer.textContent = stage.querySelector(".message")?.textContent || (label ? `Selected ${label}.` : "Choose a marker.");
    }
    if (session.screen.kind === "activity" && session.screen.visit.activity === "market-pack") {
        const message = stage.querySelector(".message")?.textContent?.trim();
        const { market } = session.screen.visit;
        const count = market.marketMode === "columns" && focus.includes("market-column")
            ? marketColumnsForAnnouncement(market.columns, focus) : "";
        announcer.textContent = [count || (focus.includes("market-apple") ? "Apple moved." : ""), message].filter(Boolean).join(" ");
    }
    if (session.screen.kind === "activity" && session.screen.visit.activity === "sign-shapes") {
        const variant = variantFor(catalog, session.screen.visit);
        if (variant.activity === "sign-shapes") {
            const status = signStatus(variant, session.screen.visit.sign);
            const message = stage.querySelector(".message")?.textContent ?? "";
            announcer.textContent = [status, message].filter(Boolean).join(" ");
        }
    }
    if (session.screen.kind === "activity" && session.screen.visit.activity === "number-path") {
        const message = stage.querySelector(".message")?.textContent ?? "";
        announcer.textContent = ferryStatus(session.screen.visit.numberPath) + " " + message;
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
function marketColumnsForAnnouncement(columns, focus) {
    const column = denominations.find(id => focus.includes(`data-value="${id}"`));
    return column ? `${columns[column]} ${column} packed.` : "";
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
    if (profile && (changedCheckpoint || addedAttempt || next.welcome !== session.welcome)) {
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
    if (!encounter)
        return;
    if (select.value === "")
        playtestVariants.delete(encounter.id);
    else if (encounter.variants?.includes(select.value))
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
    if (!nickname || typeof avatar !== "string" || !avatarKeys.includes(avatar))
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
    update({ type: "arrive", landmarkId, variantId, seed: activeProfile()?.id });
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
        case "suggestion":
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
        case "story-prev":
        case "story-next":
            stopAudio();
            update({ type: "story-page", offset: action === "story-prev" ? -1 : 1 }, "#story-page-text");
            break;
        case "story-choice":
            update({ type: "story-choice", choiceId: value }, `[data-action="story-choice"][data-value="${CSS.escape(value)}"]`);
            break;
        case "story-narration":
            session = reduce(catalog, session, { type: "story-narration" });
            say(value);
            break;
        case "trail-choice":
            update({ type: "trail-choice", choiceId: value }, `[data-action="trail-choice"][data-value="${CSS.escape(value)}"]`);
            break;
        case "market-apple":
            update({ type: "market-apple", apple: Number(value) }, `[data-action="market-apple"][data-value="${Number(value)}"]`);
            break;
        case "market-column": {
            const column = value;
            const change = Number(control.dataset.change);
            if (!denominations.includes(column) || (change !== 1 && change !== -1))
                break;
            update({ type: "market-column", column, change }, `[data-action="market-column"][data-value="${column}"][data-change="${change}"]`);
            break;
        }
        case "sign-piece":
        case "sign-choice":
            update({ type: action, value: value }, `[data-action="${action}"][data-value="${CSS.escape(value)}"]`);
            break;
        case "sign-place":
            update({ type: action, value: Number(value) }, `[data-action="sign-place"][data-value="${CSS.escape(value)}"]`);
            break;
        case "sign-turn":
        case "sign-remove":
            update({ type: action }, `[data-action="${action}"]`);
            break;
        case "move":
            update({ type: "move", destination: Number(value) }, ".board");
            break;
        case "ferry-reset-start":
            update({ type: action }, '[data-action="move"]');
            break;
        case "ferry-cargo":
        case "ferry-trade": {
            const unit = control.dataset.unit === "tens" ? "tens" : "ones";
            const focus = `[data-action="${action}"][data-unit="${unit}"][data-value="${value ?? ""}"]:not(:disabled)`;
            update(action === "ferry-cargo" ? { type: action, unit, delta: value === "minus" ? -1 : 1 }
                : { type: action, unit }, focus);
            break;
        }
        case "hint":
            update({ type: "hint" }, '[data-action="hint"]');
            break;
        case "guide": {
            if (session.screen.kind !== "activity")
                break;
            const variant = variantFor(catalog, session.screen.visit);
            update({ type: "guide" }, variant.activity === "word-picture" ? '[data-action="picture"]' :
                variant.activity === "trail-markers" ? '[data-action="trail-choice"]' :
                    variant.activity === "story-detail" ? '[data-action="story-choice"]' :
                        variant.activity === "market-pack" ? ".market-guided, [data-action=submit]" :
                            variant.activity === "sign-shapes" ? (variant.mode === "compose" ? '[data-action="sign-piece"]' : '[data-action="sign-choice"]') :
                                ".board");
            if (variant.guideAudio)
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
        case "club-start":
            if (value)
                update({ type: action, encounterId: value, seed: activeProfile()?.id ?? "" });
            break;
        case "club-open":
        case "club-back":
        case "welcome-open":
        case "welcome-next":
        case "welcome-pause":
        case "welcome-skip":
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
    const round = session.screen.visit.numberPath;
    if ("stages" in round || round.position === undefined)
        return;
    event.preventDefault();
    update({ type: "move", destination: round.position + (event.key === "ArrowRight" ? 1 : -1) }, ".board");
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
