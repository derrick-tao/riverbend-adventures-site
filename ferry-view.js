import { cargoTotal, groupedStageTarget } from "./ferry-cargo.js";
import { nextGuidedStep } from "./number-path.js";
const escape = (text) => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;").replaceAll('"', "&quot;");
function supplies(label, count, { supplies: cargo }, symbols) {
    return `<span class="supplies" role="img" aria-label="${label}: ${count} ${count === 1 ? cargo.illustration : escape(cargo.item)}">
    <span>${label}</span>${symbols(count, cargo.illustration)}</span>`;
}
function hopCount(count) {
    return `${count} ${count === 1 ? "hop" : "hops"}`;
}
export function ferryStatus(round) {
    if ("stages" in round)
        return `Stop ${round.stages.length + 1}. Boat total ${cargoTotal(round.cargo)}.`;
    if (round.position === undefined)
        return "Choose the starting number.";
    return `Cart on ${round.position}. ${hopCount(round.hops.length)}.`;
}
export function ferryEvidence(round) {
    if ("stages" in round) {
        return round.stages.map((cargo, index) => `Stop ${index + 1}: ${cargoTotal(cargo)} (${cargo.tens} tens, ${cargo.ones} ones)`).join(" · ");
    }
    const placed = `Cart on ${round.position} · ${hopCount(round.hops.length)}`;
    return round.start === undefined ? placed : `Start ${round.start} · ${placed}`;
}
export function pathBoard(variant, round, support, cart, symbols) {
    const { position, hops } = round;
    const start = variant.unknown === "start" ? round.start : variant.start;
    const previous = hops.length ? hops.at(-2) ?? start : undefined;
    const guideReset = support.guided && variant.unknown === "start" && start !== undefined && start !== variant.start;
    const guidedStep = support.guided && !guideReset ? nextGuidedStep(variant, round) : undefined;
    const finish = variant.unknown && variant.unknown !== "result" ? variant.start + variant.change : undefined;
    const direction = Math.sign(variant.change);
    const boardLabel = variant.board === "line" ? "Number line" : "Number path";
    const trace = new Map(hops.map((_, index) => [index === 0 ? start : hops[index - 1], index + 1]));
    const size = variant.maximum - variant.minimum + 1;
    const cells = Array.from({ length: size }, (_, index) => {
        const value = variant.minimum + index;
        const name = position === undefined ? "Start at" : value === position ? "Cart on" : value === previous ? "Undo to" : "Move to";
        const hop = trace.get(value);
        const label = value === start ? "Start" : value === finish ? "Finish" : variant.board === "line" && value === 10 ? "Ten" : "";
        return `<div class="step">
      ${hop ? `<span class="hop ${direction < 0 ? "left-hop" : ""}" aria-hidden="true"><b>${hop}</b></span>` : ""}
      ${position === value ? `<span class="cart">${cart}</span>` : ""}
      <button type="button" tabindex="${position === undefined ? 0 : -1}" class="stone ${position === value ? "current" : ""}
        ${guidedStep === value ? "guided" : ""}" data-action="move" data-value="${value}"
        aria-label="${name} ${value}${value === finish ? ", given finish" : ""}"${position === value ? ' aria-current="step"' : ""}>${value}</button>
      ${label ? `<span class="${label === "Ten" ? "ten-label" : "start-label"}">${label}</span>` : ""}
    </div>`;
    }).join("");
    let message = "";
    const overshot = hops.length > Math.abs(variant.change);
    if (support.notice === "retry") {
        if (variant.unknown === "start")
            message = "Check where you started and how many hops you made.";
        else if (variant.unknown === "change")
            message = "Check the finish. Count the hops you need to land there.";
        else
            message = overshot ? "Try going back one hop." : "Keep going. Count the hops and try again.";
    }
    else if (support.notice === "next")
        message = "Try one hop at a time.";
    else if (guideReset)
        message = "Change your start, then try the marked spot.";
    else if (support.guided && position === undefined)
        message = "Try the marked spot as your starting number.";
    else if (support.guided && guidedStep === undefined)
        message = "You made all the hops. Tap the arrow.";
    else if (support.guided)
        message = overshot
            ? "Try the marked spot to undo one hop." : "Try the marked spot. Count the hop.";
    else if (support.hintOpen)
        message = variant.hint;
    else if (position === undefined)
        message = "Choose the starting number.";
    const html = `<div class="board-meta">
    <div class="supply-groups">
      ${position === undefined ? "" : supplies("On the boat", position, variant, symbols)}
      ${direction < 0 && hops.length ? supplies("On the dock", hops.length, variant, symbols) : ""}
    </div>
    ${finish !== undefined ? `<span class="direction">Finish at ${finish}</span>` : ""}
    ${variant.unknown === "change" ? `<span class="direction">${hopCount(hops.length)}</span>` : ""}
    ${variant.unknown === "start" && position !== undefined
        ? `<button type="button" class="button ${guideReset ? "ferry-guided" : ""}" data-action="ferry-reset-start">Change start</button>` : ""}
    <span class="direction">${direction > 0 ? "Add →" : "← Take away"}</span></div>
  <div class="board" role="group" aria-label="${boardLabel}" aria-describedby="board-help" tabindex="0">
    <div class="rail ${variant.board}" style="--positions:${size}">${cells}</div>
  </div>
  <p class="sr-only" id="board-help">${position === undefined ? "Choose a numbered spot as your start." :
        `Use arrow keys to move one spot. Tap the previous number to undo. ${ferryStatus(round)}`}</p>`;
    return { html, message };
}
export function cargoBoard(variant, round, support, spokenLine, symbols) {
    const { cargo, stages } = round;
    const total = cargoTotal(cargo);
    const difference = support.guided ? groupedStageTarget(variant, stages.length) - total : 0;
    const guidedUnit = Math.abs(difference) >= 10 && (difference > 0 || cargo.tens > 0) ? "tens" : "ones";
    const guideTrade = difference < 0 && guidedUnit === "ones" && cargo.ones === 0;
    const group = (unit, label, item, count) => `<div class="cargo-group">
    <div><strong>${count} ${count === 1 ? item : label}</strong>
    <div class="cargo-pieces" aria-hidden="true">${unit === "tens"
        ? '<span class="cargo-bundle">10</span>'.repeat(count)
        : symbols(count % 10, variant.supplies.illustration) +
            (count >= 10 ? `<span>${Math.floor(count / 10)} × 10 singles</span>` : "")}</div></div>
    <div class="actions">
      ${["minus", "plus"].map(operation => {
        const minus = operation === "minus";
        const guided = !guideTrade && guidedUnit === unit && (minus ? difference < 0 : difference > 0);
        const disabled = minus ? count === 0 : total + (unit === "tens" ? 10 : 1) > 99;
        return `<button type="button" data-action="ferry-cargo" data-unit="${unit}" data-value="${operation}"
          class="button ${guided ? "ferry-guided" : ""}" ${disabled ? "disabled" : ""}
          aria-label="${minus ? "Remove" : "Add"} a ${item}">${minus ? "−" : "+"}</button>`;
    }).join("")}
    </div>
  </div>`;
    const message = support.notice === "retry" ? "Count the boat cargo again. Check what changed at this stop."
        : support.guided ? difference ? guideTrade ? "Open a bundle, then remove singles." : "Try the marked cargo button."
            : "The total is ready. Tap the arrow."
            : support.hintOpen ? variant.hint : "";
    const html = `<div class="cargo-board" role="group" aria-label="Boat cargo" tabindex="-1">
    <div class="cargo-header"><strong>Stop ${stages.length + 1} of ${variant.stages.length}</strong>
      ${stages.length ? `<span>Last stop total ${cargoTotal(stages[stages.length - 1])}</span>` : ""}
      <strong>Boat total ${total}</strong></div>
    ${spokenLine(variant.stages[stages.length].prompt)}
    ${group("tens", "bundles of ten", "bundle of ten", cargo.tens)}
    ${group("ones", "singles", "single", cargo.ones)}
    <div class="actions">
      <button type="button" class="button ${guideTrade ? "ferry-guided" : ""}" data-action="ferry-trade" data-unit="ones"
        data-value="" ${cargo.tens === 0 ? "disabled" : ""}>Open a bundle</button>
      <button type="button" class="button" data-action="ferry-trade" data-unit="tens"
        data-value="" ${cargo.ones < 10 ? "disabled" : ""}>Bundle ten singles</button>
    </div>
  </div>`;
    return { html, message };
}
