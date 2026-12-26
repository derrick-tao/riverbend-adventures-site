export const denominations = ["hundreds", "tens", "ones"];
const worth = { hundreds: 100, tens: 10, ones: 1 };
const names = { hundreds: "a hundred", tens: "a ten", ones: "one" };
export function startMarket(variant) {
    return variant.packing === "count"
        ? { marketMode: "count", apples: [] }
        : { marketMode: "columns", columns: { hundreds: 0, tens: 0, ones: 0 } };
}
export function marketColumns(variant) {
    if (variant.crateOnly)
        return ["tens"];
    return variant.band === "G2" ? denominations : ["tens", "ones"];
}
export function marketLabel(column, change) {
    return (change === 1 ? "Pack " : "Return ") + names[column];
}
export function marketLimit(variant, column) {
    return Math.floor(variant.quantity / worth[column]) + 1;
}
export function marketTotal(round) {
    return round.marketMode === "count" ? round.apples.length
        : denominations.reduce((sum, column) => sum + round.columns[column] * worth[column], 0);
}
function canonical(variant, column) {
    const count = Math.floor(variant.quantity / worth[column]);
    return marketColumns(variant)[0] === column ? count : count % 10;
}
export function marketCorrect(variant, round) {
    if (marketTotal(round) !== variant.quantity)
        return false;
    return variant.packing !== "canonical" || round.marketMode === "columns" &&
        marketColumns(variant).every(column => round.columns[column] === canonical(variant, column));
}
export function moveMarket(variant, round, move) {
    if (round.marketMode === "count" && move.type === "market-apple" && variant.apples?.includes(move.apple)) {
        return { ...round, apples: round.apples.includes(move.apple)
                ? round.apples.filter(apple => apple !== move.apple) : [...round.apples, move.apple] };
    }
    if (round.marketMode === "columns" && move.type === "market-column" && marketColumns(variant).includes(move.column)) {
        const count = round.columns[move.column] + move.change;
        if (count >= 0 && count <= marketLimit(variant, move.column)) {
            return { ...round, columns: { ...round.columns, [move.column]: count } };
        }
    }
    return round;
}
export function guideMarket(variant, round) {
    if (marketCorrect(variant, round))
        return;
    if (round.marketMode === "count") {
        const apple = round.apples.length > variant.quantity
            ? round.apples.at(-1) : variant.apples?.find(item => !round.apples.includes(item));
        return apple === undefined ? undefined : { type: "market-apple", apple };
    }
    for (const column of marketColumns(variant)) {
        const count = round.columns[column];
        const expected = canonical(variant, column);
        if (count !== expected)
            return { type: "market-column", column, change: count < expected ? 1 : -1 };
    }
}
export function marketResponse(round) {
    const total = marketTotal(round);
    if (round.marketMode === "count")
        return `${total} apples`;
    return `${total} apples · ${round.columns.hundreds} hundreds, ${round.columns.tens} tens, ${round.columns.ones} ones`;
}
