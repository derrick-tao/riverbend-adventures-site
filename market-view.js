import { guideMarket, marketColumns, marketLabel, marketLimit, marketTotal } from "./market-round.js";
export function marketBoard(variant, round, guided) {
    const next = guided ? guideMarket(variant, round) : undefined;
    if (round.marketMode === "count") {
        const apples = variant.apples ?? [];
        const apple = (id, packed) => `<button type="button"
      class="button market-apple${next?.type === "market-apple" && next.apple === id ? " market-guided" : ""}"
      data-action="market-apple" data-value="${id}" aria-label="${packed ? "Return" : "Pack"} apple ${id}">
      <i class="supply apple" aria-hidden="true"></i></button>`;
        return `<div class="market-bench">
      <div class="market-tray" role="group" aria-label="Apples on the stall">
        <b>Stall</b><div>${apples.filter(id => !round.apples.includes(id)).map(id => apple(id, false)).join("")}</div>
      </div>
      <div class="market-tray market-basket" role="group" aria-label="Apples in the basket">
        <b>Basket</b><div>${round.apples.map(id => apple(id, true)).join("")}</div>
      </div>
    </div>`;
    }
    return `<div class="market-bench" role="group" aria-label="Apple packing columns">
    ${marketColumns(variant).map(column => {
        const count = round.columns[column];
        const control = (change, unavailable) => `<button type="button"
        class="button market-step${next?.type === "market-column" && next.column === column &&
            next.change === change ? " market-guided" : ""}"
        data-action="market-column" data-value="${column}" data-change="${change}"
        aria-label="${marketLabel(column, change)}" aria-disabled="${unavailable}">
        ${change === 1 ? "+" : "−"}</button>`;
        return `<div class="market-column" role="group" aria-label="${column}">
        <b>${column}</b>
        <div class="market-quantity"><i class="market-unit ${column}" aria-hidden="true"></i>
          <span aria-label="${count} ${column} packed">${count}</span></div>
        <div class="market-controls">${control(-1, count === 0)}${control(1, count >= marketLimit(variant, column))}</div>
      </div>`;
    }).join("")}
  </div>`;
}
export function marketFeedback(variant, round, retry, hint, guided) {
    if (guided) {
        const next = guideMarket(variant, round);
        if (!next)
            return "The order is packed. Tap the arrow.";
        if (next.type === "market-column")
            return `Try the marked control. ${marketLabel(next.column, next.change)}.`;
        return round.marketMode === "count" && round.apples.includes(next.apple)
            ? "Return the marked apple to the stall." : "Pack the marked apple and count each apple in the basket.";
    }
    if (retry) {
        const total = marketTotal(round);
        if (total === variant.quantity) {
            return variant.band === "G1" ? "Try packing a group of ten." : "Check the hundreds, then the tens and ones.";
        }
        return total < variant.quantity
            ? "There’s room for more apples in this order." : "Try putting back some apples.";
    }
    return hint ? variant.hint : "";
}
