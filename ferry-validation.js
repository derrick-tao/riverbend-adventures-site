import { groupedStageTarget } from "./ferry-cargo.js";
export function validateFerry(variant, checkAudio) {
    const { id, revision, target, band, board, start, hint, supplies } = variant;
    if (target !== "M2" || !hint.trim() || !Number.isSafeInteger(revision) || revision < 1 ||
        !Number.isSafeInteger(start) || !["box", "lantern"].includes(supplies.illustration) || !supplies.item.trim()) {
        throw new Error(`Invalid Ferry problem: ${id}`);
    }
    if (board === "grouped") {
        if (band !== "G2" || start < 0 || start > 99 || variant.stages.length < 1 || variant.stages.length > 2 ||
            variant.stages.some(({ change, prompt }, index) => !Number.isSafeInteger(change) || change === 0 ||
                !prompt.text.trim() || groupedStageTarget(variant, index) < 0 || groupedStageTarget(variant, index) > 99 ||
                (!prompt.audio && !variant.draft)))
            throw new Error(`Invalid grouped Ferry problem: ${id}`);
        for (const { prompt } of variant.stages)
            if (prompt.audio)
                checkAudio(prompt.audio);
        return;
    }
    const { minimum, maximum, change, unknown } = variant;
    const endpoint = start + change;
    if (!["K", "G1", "G2"].includes(band) || !["path", "line"].includes(board) ||
        ![minimum, maximum, change].every(Number.isSafeInteger) || minimum < 0 ||
        maximum > (band === "K" ? 10 : 20) || minimum >= maximum || start < minimum || start > maximum ||
        change === 0 || endpoint < minimum || endpoint > maximum ||
        (unknown !== undefined && !["result", "change", "start"].includes(unknown))) {
        throw new Error(`Invalid number path: ${id}`);
    }
}
