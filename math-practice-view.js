import { bandLabels, isBand } from "./adaptation.js";
import { mathPracticeSkillLabel, mathPracticeSkills, validMathPracticeSettings, } from "./math-practice.js";
const bands = ["K", "G1", "G2"];
const escape = (text) => text.replace(/[&<>"']/g, character => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
})[character]);
export function emptyMathPracticeDraft() {
    return { answer: "", hintOpen: false, marked: new Set(), splitBundles: 0 };
}
function button(action, text, primary = false, extra = "") {
    return `<button class="button${primary ? " primary" : ""}" type="button" data-action="${action}"${extra ? ` ${extra}` : ""}>${escape(text)}</button>`;
}
function heading(text) {
    return `<h1 id="scene-title" tabindex="-1">${escape(text)}</h1>`;
}
export function mathModeLabel(mode) {
    return mode === "mixed" ? "Mixed delivery" : mathPracticeSkillLabel(mode);
}
function choices(band) {
    return `<div class="math-modes" aria-label="Math practice sets" role="group">
    ${["mixed", ...mathPracticeSkills(band)].map(mode => button("math-start", mathModeLabel(mode), mode === "mixed", `data-value="${mode}"`)).join("")}</div>`;
}
export function mathChooser(band, set, choosingNew, resetRequired) {
    const resume = !!set && !choosingNew;
    return `${heading("Math practice")}
    ${resetRequired && !set ? '<p>The old set needs a fresh start. Choose a new set to keep playing.</p>' : ""}
    ${resume ? `<p>Pick up where you left off, or choose a fresh set.</p>
      <div class="actions">${button("math-resume", "Resume", true)}${button("math-choose", "Start a new set")}</div>` : choices(band)}
    <div class="actions">${button("math-leave", "Back to the village")}</div>`;
}
export function mathComplete(set) {
    const count = set.problems.length;
    return `${heading("Delivery complete!")}
    <p>You finished ${count} ${count === 1 ? "problem" : "problems"}.</p>
    <div class="actions">${button("math-again", "Another set", true)}
    ${button("math-choose", "Choose a different set")}${button("math-leave", "Back to the village")}</div>`;
}
export function mathSettingsForm(settings) {
    const options = ["automatic", ...bands].map((level) => `<option value="${level}"${level === settings.level ? " selected" : ""}>
      ${level === "automatic" ? "Automatic" : bandLabels[level]}</option>`).join("");
    const fields = bands.map((band) => `<fieldset class="math-setting-row">
    <legend>${bandLabels[band]}</legend>
    <label>Questions per set<input name="${band}-count" type="number" inputmode="numeric" min="1" max="30" step="1"
      value="${settings.byBand[band].count}" required aria-describedby="math-count-help"></label>
    <label>Highest number<input name="${band}-ceiling" type="number" inputmode="numeric" min="5" max="100" step="1"
      value="${settings.byBand[band].ceiling}" required aria-describedby="math-ceiling-help"></label>
    </fieldset>`).join("");
    return `<form id="math-settings">
    <h2>Math settings</h2>
    <label for="math-level">Math level</label>
    <select id="math-level" name="math-level" aria-describedby="math-level-help">${options}</select>
    <small id="math-level-help">Automatic follows the explorer’s math progress. Changes apply to the next set.</small>
    <div class="math-settings-fields">${fields}</div>
    <small id="math-count-help">Questions per set can be from 1 to 30.</small>
    <small id="math-ceiling-help">The highest number can be from 5 to 100.</small>
    <button class="button" type="submit">Save math settings</button>
    <p class="message" data-math-settings-status role="status"></p>
  </form>`;
}
export function readMathSettings(form) {
    const level = form.get("math-level");
    if (level !== "automatic" && !isBand(level))
        return;
    const read = (band) => ({ count: Number(form.get(`${band}-count`)), ceiling: Number(form.get(`${band}-ceiling`)) });
    const settings = { level, byBand: { K: read("K"), G1: read("G1"), G2: read("G2") } };
    return validMathPracticeSettings(settings) ? settings : undefined;
}
function answerText(answer) {
    return typeof answer === "boolean" ? answer ? "True" : "False" : String(answer);
}
function equation(text, answer) {
    return text.split("□").map(escape).join(`<span class="math-blank" aria-label="${answer ? `Answer ${escape(answer)}` : "Blank"}">${escape(answer || "?")}</span>`);
}
function problemHeading(set, problem) {
    const stepLabel = problem.steps.length > 1 ? ` · Step ${set.step + 1} of ${problem.steps.length}` : "";
    const complete = set.index + Number(set.resolved && set.step === problem.steps.length - 1);
    return `<div class="math-progress">
    <span>Problem ${set.index + 1} of ${set.problems.length}${stepLabel}</span>
    <progress aria-label="Problems finished" value="${complete}" max="${set.problems.length}"></progress>
  </div>`;
}
function answerControls(draft, answers) {
    if (answers) {
        return `<div class="math-answers" aria-label="Choose an answer" role="group">
      ${answers.map(answer => button("math-pick", answerText(answer), false, `data-value="${answer}" aria-pressed="${draft.answer === String(answer)}"`)).join("")}
    </div>`;
    }
    return `<div class="math-keypad" aria-label="Number pad" role="group">
    ${["1", "2", "3", "4", "5", "6", "7", "8", "9", "", "0", "delete"].map(value => !value ? "<span aria-hidden=\"true\"></span>" :
        button("math-digit", value === "delete" ? "⌫" : value, false, `data-value="${value}"${value === "delete" ? ' aria-label="Erase last digit"' : ""}`)).join("")}
    </div>`;
}
function cargoValues(count, splitBundles = 0) {
    const tens = count <= 10 ? 0 : Math.max(0, Math.floor(count / 10) - splitBundles);
    return [...Array(tens).fill(10), ...Array(count - tens * 10).fill(1)];
}
function cargoGroups(groups, draft, interactive = false, highlighted = false) {
    return `<div class="math-visual-groups${highlighted ? " math-visual-highlight" : ""}">${groups.map((group, groupIndex) => {
        const isUnload = group.role === "onboard" && groups.some(value => value.role === "removed");
        const track = interactive && (!groups.some(value => value.role === "removed") || isUnload);
        const values = cargoValues(group.count, isUnload ? draft.splitBundles : 0);
        const tens = values.filter(value => value === 10).length;
        const tiles = values.map((units, index) => {
            const unitIndex = units === 10 ? index : index - tens;
            const id = `${groupIndex}-${unitIndex}-${units}`;
            const toggled = draft.marked.has(id);
            const name = group.role === "spaces" ? units === 10 ? "Ten empty spaces" : "Empty space" :
                units === 10 ? "Bundle of ten crates" : "Crate";
            const label = track ? `${isUnload ? "Unload" : "Mark"} ${name.toLowerCase()}` : name;
            const style = `math-cargo${units === 10 ? " math-bundle" : ""}${group.role === "spaces" ? " math-empty-slot" : ""}`;
            return track
                ? `<button type="button" class="${style}" data-action="math-mark" data-value="${id}" aria-label="${label}" aria-pressed="${toggled}">${units === 10 ? "10" : ""}${toggled ? isUnload ? " ×" : " ✓" : ""}</button>`
                : `<span class="${style}" role="img" aria-label="${name}">${units === 10 ? "10" : ""}</span>`;
        }).join("");
        const bundleToSplit = Array.from({ length: tens }, (_, index) => index)
            .reverse().find(index => !draft.marked.has(`${groupIndex}-${index}-10`));
        const canSplit = isUnload && track && draft.splitBundles === 0 && bundleToSplit !== undefined;
        return `<div class="math-cargo-group" role="group" aria-label="${escape(group.label)}">
      <span class="math-visual-label">${escape(group.label)}</span><div class="math-cargo-pieces">${tiles}</div>
      ${canSplit ? button("math-split", "Split a bundle", false, `data-value="${groupIndex}-${bundleToSplit}-${tens - 1}"`) : ""}
    </div>`;
    }).join("")}</div>`;
}
function hintView(hint, draft, sharedCargo) {
    const visual = hint.visual;
    let graphic = "";
    if (visual?.kind === "groups") {
        if (!sharedCargo)
            graphic = cargoGroups(visual.groups, draft);
    }
    else if (visual?.kind === "route") {
        const end = visual.to === undefined ? "?" : String(visual.to);
        const back = visual.direction === "backward";
        const direction = back ? "Count back" : "Count on";
        const startLabel = `<span>${visual.from}<span class="sr-only"> (start)</span></span>`;
        const endLabel = `<span>${end}<span class="sr-only"> (finish)</span></span>`;
        graphic = `<div class="math-hop" role="group" aria-label="${direction}">
      ${back ? endLabel : startLabel}
      <span class="math-hop-line" aria-hidden="true">${back ? "←" : "→"}</span>
      ${back ? startLabel : endLabel}
    </div>${visual.hops === undefined ? "" : `<p>${visual.hops} ${visual.hops === 1 ? "hop" : "hops"}</p>`}`;
    }
    else if (visual?.kind === "frame") {
        const blocks = Math.ceil(visual.size / 10);
        graphic = `<div class="math-frames" role="group" aria-label="Cargo frames">${Array.from({ length: blocks }, (_, block) => {
            const size = Math.min(10, visual.size - block * 10);
            return `<div class="math-frame" role="group" aria-label="Frame">
        ${Array.from({ length: size }, (_, slot) => {
                const filled = block * 10 + slot < visual.filled;
                return `<span class="math-frame-slot${filled ? " filled" : ""}" role="img" aria-label="${filled ? "Crate" : "Empty space"}"></span>`;
            }).join("")}</div>`;
        }).join("")}</div>`;
    }
    return `<p>${escape(hint.text)}</p>${graphic}${button("math-listen-hint", "Listen to hint")}`;
}
export function mathPlay(set, draft) {
    const problem = set.problems[set.index];
    const step = problem.steps[set.step];
    const displayedAnswer = set.resolved ? answerText(step.answer) : draft.answer;
    const prompt = step.prompt && step.prompt !== problem.prompt ? `<p>${escape(step.prompt)}</p>` : "";
    const equations = problem.steps.slice(0, set.step + 1).map((line, index) => line.equation ?
        `<p class="math-equation">${equation(line.equation, index < set.step ? answerText(line.answer) : displayedAnswer)}</p>` : "").join("");
    const hintGroups = step.hint.visual?.kind === "groups" ? step.hint.visual.groups : [];
    const sharedCargo = !!problem.cargo?.length && hintGroups.length === problem.cargo.length &&
        problem.cargo.every(({ label, count, role }, index) => label === hintGroups[index].label && count === hintGroups[index].count && role === hintGroups[index].role);
    const cargo = problem.cargo && cargoGroups(problem.cargo, draft, !set.resolved, draft.hintOpen && sharedCargo);
    const explanation = problem.explanation ?? `The statement is ${answerText(step.answer).toLowerCase()}.`;
    const response = set.resolved && typeof step.answer === "boolean"
        ? `${set.feedback === "revealed" ? "Not quite." : "That’s right."} ${explanation}`
        : set.feedback === "correct" ? "That’s right!" : set.feedback === "retry" ? "Try again, or ask Moss for a hint." : "";
    return `<header class="math-practice-head">${heading(problem.title)}
    ${button("math-listen", "Listen")}</header>
    ${problemHeading(set, problem)}
    <div class="math-work">
      <div class="math-prompt-board">
        <p>${escape(problem.prompt)}</p>${prompt}${equations}${cargo ?? ""}
        ${!equations ? `<output class="math-response" aria-label="Your answer">${escape(displayedAnswer || "—")}</output>` : ""}
        <aside id="math-hint" class="math-hint" aria-label="Moss's hint"${draft.hintOpen && !set.resolved ? "" : " hidden"}>
          ${draft.hintOpen && !set.resolved ? hintView(step.hint, draft, sharedCargo) : ""}
        </aside>
      </div>
      ${!set.resolved ? answerControls(draft, typeof step.answer === "boolean" ? [true, false] : step.choices) : ""}
    </div>
    <p class="message math-feedback">${escape(response)}</p>
    <div class="activity-footer math-controls">
      ${button("math-leave", "Back to the village")}
      <div class="actions">${set.resolved ? button("math-next", set.step + 1 === problem.steps.length && set.index + 1 === set.problems.length ?
        "Finish delivery" : "Continue", true) : `${button("math-hint", draft.hintOpen ? "Hide hint" : "Hint", false, `aria-expanded="${draft.hintOpen}" aria-controls="math-hint"`)}
          ${button("math-answer", "Check", true, draft.answer ? "" : "disabled")}`}</div>
    </div>`;
}
