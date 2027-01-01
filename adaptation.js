import { isMathPracticeProblem, mathPracticeEvidenceEligible, mathPracticeEvidenceKey, mathPracticeFerryEvidenceKey } from "./math-practice.js";
const bands = ["K", "G1", "G2"];
export const bandLabels = { K: "Kindergarten", G1: "Grade 1", G2: "Grade 2 intro" };
export function isBand(value) {
    return bands.some(band => band === value);
}
const readAloud = ["screen-reader", "device-read-aloud", "narrated-target"];
const narratedStory = [...readAloud, "narrated-story"];
const targets = {
    M1: { K: [], G1: [], G2: [] },
    M2: { K: [], G1: [], G2: [] },
    R1: { K: readAloud, G1: readAloud, G2: readAloud },
    R2: { K: readAloud, G1: narratedStory, G2: narratedStory },
    L1: { K: [], G1: [], G2: readAloud },
    L2: { K: [], G1: [], G2: [] },
};
export const learningPolicy = {
    revision: 1,
    defaultBand: "K",
    independentExamplesToPromote: 2,
    eligibleAssistance: "independent",
    targets,
};
export function isSkillTarget(target) {
    return target !== "spoken-rhyme";
}
export function usesAnswerDisclosingAccess(attempt) {
    const { target, band } = attempt;
    if (!isSkillTarget(target))
        return false;
    const excluded = targets[target][band];
    return attempt.access.some(mode => excluded.includes(mode));
}
function finishesProblem(attempt) {
    return !attempt.intermediateStop && (!attempt.storyQuestion || attempt.storyQuestion.number === attempt.storyQuestion.total);
}
export function eligibleIndependent(attempt) {
    return attempt.practice !== "replay" && isSkillTarget(attempt.target) && attempt.correct && finishesProblem(attempt) &&
        attempt.assistance === learningPolicy.eligibleAssistance && attempt.support.length === 0 &&
        !usesAnswerDisclosingAccess(attempt);
}
// Count the task itself. A new ID, changed distractors or reordered choices
// alone do not turn the same task into an independent example.
export function exampleKey(variant) {
    switch (variant.activity) {
        case "number-path": return variant.board === "grouped"
            ? JSON.stringify(["ferry", variant.start, variant.stages.map(stage => stage.change)])
            : mathPracticeFerryEvidenceKey(variant.start, variant.change, variant.unknown ?? "result");
        case "word-picture": return "letter:" + variant.word.toLowerCase();
        case "market-pack": return JSON.stringify(["market", variant.quantity, variant.packing]);
        case "story-detail": return JSON.stringify(["story", variant.pages, variant.question]);
        case "sign-shapes":
            // The rotated boards accept the same placements and turns.
            return "sign:" + (variant.mode === "compose"
                ? (variant.layout === "square" || variant.layout === "diamond" ? "two-triangles" : "square-and-triangles")
                : variant.sides);
        case "trail-markers": return JSON.stringify(variant.mode === "clues" ? ["trail", variant.shape, variant.symbol]
            : ["trail", variant.mode, variant.repeat, variant.slot]);
    }
}
function revisionKey(id, revision) {
    return id + ":" + revision;
}
function installedVariants(catalog) {
    return new Map(catalog.variants.map(variant => [revisionKey(variant.id, variant.revision), variant]));
}
function reviewedPracticeKey(catalog, attempt) {
    const recorded = attempt.mathPractice;
    const problem = recorded?.problem;
    if (!recorded || !problem || problem.revision !== catalog.mathPractice?.revision ||
        problem.revision !== attempt.revision || problem.key !== attempt.variantId ||
        problem.target !== attempt.target || problem.band !== attempt.band || !isMathPracticeProblem(problem) ||
        !mathPracticeEvidenceEligible(problem) || !("mathAnswer" in attempt.response))
        return;
    const step = problem.steps[recorded.step];
    if (!step || recorded.step !== problem.steps.length - 1 ||
        attempt.correct !== (step.answer === attempt.response.mathAnswer))
        return;
    return mathPracticeEvidenceKey(problem);
}
export function attemptExampleKey(catalog, attempt) {
    if (attempt.mathPractice)
        return reviewedPracticeKey(catalog, attempt);
    const variant = catalog.variants.find(entry => entry.id === attempt.variantId && entry.revision === attempt.revision);
    return variant && exampleKey(variant);
}
function* learningExamples(catalog, attempts, target) {
    const installed = installedVariants(catalog);
    const coachedCases = new Set();
    for (const attempt of attempts) {
        if (attempt.target !== target)
            continue;
        const variant = installed.get(revisionKey(attempt.variantId, attempt.revision));
        const key = attempt.mathPractice ? reviewedPracticeKey(catalog, attempt)
            : variant?.target === target && variant.band === attempt.band ? exampleKey(variant) : undefined;
        if (!key)
            continue;
        if (attempt.assistance === "guided" || attempt.support.includes("guided"))
            coachedCases.add(key);
        if (eligibleIndependent(attempt) && !coachedCases.has(key))
            yield { attempt, key };
    }
}
/** Distinct installed examples in submission order. Welcome evidence seeds placement. */
export function independentExamples(catalog, attempts, target, band) {
    const examples = new Map();
    for (const { attempt, key } of learningExamples(catalog, attempts, target)) {
        if (attempt.band === band && attempt.source !== "welcome" && !examples.has(key))
            examples.set(key, attempt);
    }
    return [...examples.values()];
}
export function estimateTarget(catalog, attempts, target, startingBand = learningPolicy.defaultBand) {
    let index = bands.indexOf(startingBand);
    let basis = "provisional";
    let evidenceIds = [];
    const independent = new Map();
    for (const { attempt, key } of learningExamples(catalog, attempts, target)) {
        const rank = bands.indexOf(attempt.band);
        if (attempt.source === "welcome") {
            if (rank > index) {
                index = rank;
                basis = "provisional";
                evidenceIds = [attempt.id];
                independent.clear();
            }
            else if (rank === index && !evidenceIds.length) {
                evidenceIds = [attempt.id];
            }
            continue;
        }
        if (rank !== index || index === bands.length - 1)
            continue;
        if (!independent.has(key))
            independent.set(key, attempt.id);
        if (independent.size >= learningPolicy.independentExamplesToPromote) {
            index++;
            basis = "promoted";
            evidenceIds = [...independent.values()];
            independent.clear();
        }
    }
    return { band: bands[index], basis, evidenceIds };
}
function encounterCases(catalog, encounter) {
    const ids = encounter.variants ?? [encounter.variant];
    return catalog.variants.filter(variant => ids.includes(variant.id));
}
function compareId(a, b) {
    return a < b ? -1 : a === b ? 0 : 1;
}
// A stable order for equally suitable choices; the seed is local to the explorer.
function tieBreak(key, seed) {
    let hash = 2166136261;
    for (const character of seed + "|" + key)
        hash = Math.imul(hash ^ character.charCodeAt(0), 16777619);
    return hash >>> 0;
}
/** Select from an installed encounter. Club can use the same catalog and evidence. */
export function selectChallenge(catalog, encounterId, attempts, seed, startingBand, options) {
    const encounter = catalog.encounters.find(entry => entry.id === encounterId);
    if (!encounter)
        return;
    const cases = encounterCases(catalog, encounter);
    const initial = cases.find(entry => entry.id === encounter.variant);
    if (!initial || !isSkillTarget(initial.target))
        return;
    const target = initial.target;
    const estimate = estimateTarget(catalog, attempts, target, startingBand);
    const goal = bands.indexOf(estimate.band);
    const history = attempts.filter(attempt => attempt.target === target);
    const installed = installedVariants(catalog);
    const lastSeen = new Map();
    history.forEach((attempt, index) => {
        const variant = installed.get(revisionKey(attempt.variantId, attempt.revision));
        lastSeen.set(variant ? exampleKey(variant) : reviewedPracticeKey(catalog, attempt) ?? attempt.variantId, index);
    });
    const lastFinish = history.filter(attempt => attempt.source !== "welcome" && attempt.correct && finishesProblem(attempt)).at(-1);
    const previousId = options?.previousVariantId ?? history.at(-1)?.variantId;
    const previous = cases.find(variant => variant.id === previousId);
    const previousExample = previous && exampleKey(previous);
    const afterGuidance = lastFinish?.assistance === "guided";
    const seen = (variant) => {
        const key = exampleKey(variant);
        return Math.max(lastSeen.get(key) ?? -1, lastSeen.get(variant.id) ?? -1, options?.exposed?.includes(key) ? history.length : -1);
    };
    const distance = (variant) => Math.abs(bands.indexOf(variant.band) - goal);
    const scoreSeed = [seed, catalog.revision, learningPolicy.revision, encounterId].join("|");
    const matchesOperation = (variant) => {
        if (!options?.operation)
            return true;
        if (variant.activity !== "number-path")
            return false;
        const sign = options.operation === "add" ? 1 : -1;
        return variant.board === "grouped" ? variant.stages.every(({ change }) => Math.sign(change) === sign)
            : Math.sign(variant.change) === sign;
    };
    const matches = cases.filter(variant => variant.target === target && matchesOperation(variant) &&
        (!options?.variantId || options.variantId === variant.id) && (!options?.fresh || seen(variant) < 0));
    const books = matches.filter(variant => variant.activity === "story-detail" && variant.book && distance(variant) === 0);
    const candidates = !options?.variantId && books.length ? books : matches;
    if (!candidates.length)
        return;
    const sameBandFresh = candidates.some(variant => distance(variant) === 0 && seen(variant) < 0);
    const needsFresh = afterGuidance && !sameBandFresh;
    const variant = candidates.sort((left, right) => (needsFresh ? Number(seen(left) >= 0) - Number(seen(right) >= 0) : 0) ||
        distance(left) - distance(right) ||
        Number(exampleKey(left) === previousExample) - Number(exampleKey(right) === previousExample) ||
        Number(left.id === previousId) - Number(right.id === previousId) ||
        Number(seen(left) >= 0) - Number(seen(right) >= 0) ||
        (!history.length && !previousId ? Number(right.id === initial.id) - Number(left.id === initial.id) : 0) ||
        tieBreak(left.id, scoreSeed) - tieBreak(right.id, scoreSeed) ||
        compareId(left.id, right.id))[0];
    return { target, estimate, variant, fresh: seen(variant) < 0, afterGuidance };
}
/** Callers pass currently reachable encounter stops. The suggestion never gates them. */
export function recommendEncounter(catalog, stops, attempts, seed, startingBand, exposed) {
    const lastVisited = new Map();
    attempts.forEach((attempt, index) => {
        if (attempt.source !== "welcome" && isSkillTarget(attempt.target))
            lastVisited.set(attempt.target, index);
    });
    const suggestions = stops.flatMap(({ id, encounter }) => {
        if (!encounter)
            return [];
        const choice = selectChallenge(catalog, encounter, attempts, seed, startingBand, { exposed });
        return choice ? [{ ...choice, encounterId: encounter, landmarkId: id }] : [];
    });
    const priority = (choice) => choice.fresh && choice.afterGuidance ? 0 : choice.fresh ? 1 : 2;
    return suggestions.sort((a, b) => priority(a) - priority(b) ||
        (lastVisited.get(a.target) ?? -1) - (lastVisited.get(b.target) ?? -1) ||
        tieBreak(a.encounterId, seed) - tieBreak(b.encounterId, seed) ||
        compareId(a.encounterId, b.encounterId))[0];
}
