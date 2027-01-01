import { isBand } from "./adaptation.js";
const kindergarten = ["count", "load", "unload", "fill"];
const gradeOne = ["facts", "missing", "equality", "stories", "strategy"];
const gradeTwo = [...gradeOne, "stops"];
export const mathPracticeRevision = 1;
const labels = {
    count: "Count the cargo", load: "Load the boat", unload: "Unload the boat", fill: "Fill the crate rack",
    facts: "Facts", missing: "Missing Number", equality: "True or False", stories: "Stories",
    strategy: "Strategies", stops: "Two-stop delivery",
};
export const defaultMathPracticeSettings = {
    level: "automatic",
    byBand: {
        K: { count: 5, ceiling: 5 },
        G1: { count: 10, ceiling: 20 },
        G2: { count: 10, ceiling: 100 },
    },
};
const record = (value) => !!value && typeof value === "object";
const integer = (value, min, max) => typeof value === "number" && Number.isInteger(value) && value >= min && value <= max;
export function validMathPracticeLimits(value) {
    return record(value) && integer(value.count, 1, 30) && integer(value.ceiling, 5, 100);
}
export function validMathPracticeSettings(value) {
    if (!record(value) || !(value.level === "automatic" || isBand(value.level)) || !record(value.byBand))
        return false;
    return validMathPracticeLimits(value.byBand.K) && validMathPracticeLimits(value.byBand.G1) &&
        validMathPracticeLimits(value.byBand.G2);
}
export function mathPracticeSkills(band) {
    switch (band) {
        case "K": return kindergarten;
        case "G1": return gradeOne;
        case "G2": return gradeTwo;
    }
}
export const mathPracticeSkillLabel = (skill) => labels[skill];
export const isMathPracticeSkill = (value) => kindergarten.includes(value) || gradeTwo.includes(value);
export const isMathPracticeMode = (value) => value === "mixed" || isMathPracticeSkill(value);
export const mathSpeechPhrases = {
    "count-cargo": "How many crates are on the dock?",
    "moss-starts-with": "Moss starts with",
    crate: "crate.",
    crates: "crates.",
    loads: "He loads",
    "more-crate": "more crate.",
    "more-crates": "more crates.",
    unloads: "He unloads",
    "count-boat": "How many crates are on board now?",
    "count-left": "How many crates stay on board?",
    "rack-holds": "The rack holds",
    "fill-rack": "How many more crates will fill it?",
    plus: "plus",
    minus: "minus",
    equals: "equals",
    blank: "blank",
    "true-or-false": "Is this true or false?",
    make: "Make",
    first: "first.",
    "first-stop": "at the first stop.",
    "second-stop": "at the second stop.",
    "after-first-stop": "How many crates after the first stop?",
    "after-second-stop": "How many crates after the second stop?",
    "some-crates": "some crates.",
    "ends-with": "He ends with",
    "how-many-load": "How many crates did he load?",
    "how-many-unload": "How many crates did he unload?",
    "how-many": "How many more?",
    split: "Split",
    "finish-sum": "Finish the sum.",
    "hint-count": "Count each crate once. Count any bundles by tens first.",
    "hint-empty": "Count the empty spaces. Count any empty bundles by tens first.",
    "hint-join": "Count the first group, then keep counting through the second group.",
    "hint-take": "Start with the crates on board. Remove the crates to unload, then count what remains.",
    "hint-split": "Start with the second group. Take away the crates you already used.",
    "hint-compare": "Work out each side separately. Then compare the totals.",
    "hint-start-at": "Start at",
    "hint-forward": "Hop forward",
    "hint-backward": "Hop backward",
    "hint-times": "times.",
    "hint-until": "until you reach",
    "hint-track": "Keep track of how many hops you make.",
};
const speech = (...tokens) => tokens.map(String);
const crate = (value) => value === 1 ? "crate" : "crates";
const more = (value) => value === 1 ? "more-crate" : "more-crates";
const crates = (value) => `${value} ${value === 1 ? "crate" : "crates"}`;
function calculate(operation, a, b) {
    return operation === "add" ? a + b : a - b;
}
/** Key the mathematical task. Audio, option order, and the selected ceiling have no effect on identity. */
function stemKey(stem) {
    switch (stem.skill) {
        case "count": return `count:quantity:${stem.count}`;
        case "fill": return `fill:rack:${stem.size},${stem.filled}`;
        case "strategy": return `strategy:make:${stem.a},${stem.b},${stem.target}`;
        case "stops": return `stops:load-unload:${stem.a},${stem.b},${stem.c}`;
        case "equality": {
            const expression = (a, b) => stem.operation === "add"
                ? `${Math.min(a, b)},${Math.max(a, b)}` : `${a},${b}`;
            return `equality:${stem.operation}:${[expression(stem.a, stem.b), expression(stem.c, stem.d)].sort().join(",")}`;
        }
        default: {
            const { operation, a, b, unknown } = stem;
            if (operation === "add" && unknown !== "result") {
                return `${stem.skill}:add-part:${unknown === "first" ? [b, a].join(",") : [a, b].join(",")}`;
            }
            const values = operation === "add" && unknown === "result" ? [Math.min(a, b), Math.max(a, b)] : [a, b];
            return `${stem.skill}:${operation}-${unknown}:${values.join(",")}`;
        }
    }
}
function stems(skill, ceiling) {
    if (skill === "count")
        return Array.from({ length: ceiling }, (_, i) => ({ skill, count: i + 1 }));
    const result = [];
    if (skill === "fill") {
        for (let size = 5; size <= ceiling; size++) {
            if (size !== ceiling && size !== 5 && size % 10 !== 0)
                continue;
            for (let filled = 0; filled < size; filled++)
                result.push({ skill, size, filled });
        }
        return result;
    }
    if (skill === "strategy") {
        for (let a = 2; a < ceiling; a++) {
            const target = ceiling < 10 ? 5 : Math.ceil((a + 1) / 10) * 10;
            if (target <= a)
                continue;
            for (let b = target - a; b <= Math.min(a, ceiling - a); b++) {
                result.push({ skill, a, b, target });
            }
        }
        return result;
    }
    if (skill === "stops") {
        for (let a = 1; a < ceiling; a++) {
            for (let b = 1; b <= Math.min(12, ceiling - a); b++) {
                const total = a + b;
                const amountToUnload = new Set([1, Math.max(1, Math.floor(total / 3)), Math.max(1, Math.floor(total / 2))]);
                for (const c of amountToUnload)
                    result.push({ skill, a, b, c });
            }
        }
        return result;
    }
    for (let total = 2; total <= ceiling; total++) {
        for (let b = 1; b < total; b++) {
            if (skill === "equality") {
                const a = total - b;
                if (a <= b) {
                    result.push({ skill, operation: "add", a, b, c: a - 1, d: b + 1 });
                    if (b > 1)
                        result.push({ skill, operation: "add", a, b, c: a - 1, d: b });
                }
                if (b > 1) {
                    result.push({ skill, operation: "subtract", a: total, b, c: total - 1, d: b - 1 });
                    result.push({ skill, operation: "subtract", a: total, b, c: total - 1, d: b });
                }
                continue;
            }
            if (skill !== "unload" && b <= total - b) {
                if (skill === "missing") {
                    const a = total - b;
                    result.push(b % 2 === 0 ? { skill, operation: "add", a, b, unknown: "second" }
                        : { skill, operation: "add", a: b, b: a, unknown: "first" });
                    if (a !== b)
                        result.push(b % 2 === 0 ? { skill, operation: "add", a, b, unknown: "first" }
                            : { skill, operation: "add", a: b, b: a, unknown: "second" });
                }
                else {
                    result.push({ skill, operation: "add", a: total - b, b, unknown: "result" });
                }
                if (skill === "stories")
                    result.push({ skill, operation: "add", a: b, b: total - b, unknown: "second" });
            }
            if (skill !== "load") {
                result.push({ skill, operation: "subtract", a: total, b, unknown: skill === "missing" ? "second" : "result" });
                if (skill === "missing")
                    result.push({ skill, operation: "subtract", a: total, b, unknown: "first" });
                if (skill === "stories")
                    result.push({ skill, operation: "subtract", a: total, b, unknown: "second" });
            }
        }
    }
    return result;
}
const route = (from, direction, end) => ({ kind: "route", from, direction, ...end });
const frame = (size, filled) => ({ kind: "frame", size, filled });
const groups = (...cargo) => ({ kind: "groups", groups: cargo });
const onboard = (count) => ({ label: "On the boat", count, role: "onboard" });
const extra = (count, operation) => operation === "add"
    ? { label: "To load", count, role: "added" } : { label: "To unload", count, role: "removed" };
function equation(operation, a, b, result) {
    return `${a ?? "□"} ${operation === "add" ? "+" : "−"} ${b ?? "□"} = ${result ?? "□"}`;
}
function equationSpeech(operation, a, b, result) {
    return speech(a, operation === "add" ? "plus" : "minus", b, "equals", result);
}
function story(stem) {
    const { a, b, operation, unknown } = stem;
    const total = calculate(operation, a, b);
    const adding = operation === "add";
    if (unknown === "result") {
        return {
            prompt: `Moss starts with ${crates(a)}. He ${adding ? "loads " + crates(b) + " more" : "unloads " + crates(b)}. ${adding ? "How many crates are on board now?" : "How many crates stay on board?"}`,
            tokens: speech("moss-starts-with", a, crate(a), adding ? "loads" : "unloads", b, adding ? more(b) : crate(b), adding ? "count-boat" : "count-left"),
        };
    }
    return {
        prompt: `Moss starts with ${crates(a)}. He ${adding ? "loads" : "unloads"} some crates and ends with ${crates(total)}. How many did he ${adding ? "load" : "unload"}?`,
        tokens: speech("moss-starts-with", a, crate(a), adding ? "loads" : "unloads", "some-crates", "ends-with", total, crate(total), adding ? "how-many-load" : "how-many-unload"),
    };
}
function present(stem) {
    switch (stem.skill) {
        case "count": {
            const cargo = [{ label: "On the dock", count: stem.count, role: "onboard" }];
            return {
                prompt: "How many crates are on the dock?", speech: speech("count-cargo"), cargo,
                steps: [{ answer: stem.count, hint: { text: "Count each crate once. Count any bundles by tens first.",
                            visual: groups(...cargo) } }],
            };
        }
        case "fill": {
            const { size, filled } = stem;
            return {
                prompt: `This rack holds ${crates(size)}. How many more crates will fill it?`,
                speech: speech("rack-holds", size, crate(size), "fill-rack"),
                cargo: [{ label: "Filled spaces", count: filled, role: "onboard" },
                    { label: "Empty spaces", count: size - filled, role: "spaces" }],
                steps: [{ answer: size - filled, hint: {
                            text: "Count the empty spaces. For a group of ten empty spaces, count by tens first.", visual: frame(size, filled),
                        } }],
            };
        }
        case "equality": {
            const { operation, a, b, c, d } = stem;
            const first = calculate(operation, a, b);
            const second = calculate(operation, c, d);
            const sign = operation === "add" ? "+" : "−";
            const token = operation === "add" ? "plus" : "minus";
            return {
                prompt: "Is this true or false?", speech: speech("true-or-false", a, token, b, "equals", c, token, d),
                steps: [{ equation: `${a} ${sign} ${b} = ${c} ${sign} ${d}`, answer: first === second,
                        hint: { text: "Work out each side separately. Then compare the totals.",
                            visual: groups({ label: "Left side", count: a, role: "onboard" }, extra(b, operation), { label: "Right side", count: c, role: "onboard" }, extra(d, operation)) } }],
                explanation: `The left side is ${first}. The right side is ${second}.`,
            };
        }
        case "strategy": {
            const { a, b, target } = stem;
            const used = target - a;
            const leftover = b - used;
            return {
                prompt: `Find ${a} + ${b} by making ${target} first.`,
                speech: speech(a, "plus", b, "make", target, "first"),
                steps: [
                    { equation: equation("add", a, undefined, target), answer: used,
                        speech: equationSpeech("add", a, "blank", target),
                        hint: { text: "Count the empty spaces needed to finish the next group.", visual: frame(target, a) } },
                    { equation: `${b} = ${used} + □`, answer: leftover, speech: speech(b, "equals", used, "plus", "blank"),
                        hint: { text: "Split the second group. Take away only the crates you already used.",
                            visual: groups({ label: "Second group", count: b }, { label: "Already used", count: used, role: "removed" }) } },
                    { equation: equation("add", target, leftover, undefined), answer: a + b,
                        speech: equationSpeech("add", target, leftover, "blank"),
                        hint: { text: "Count on from the new group by the amount that is left.", visual: route(target, "forward", { hops: leftover }) } },
                ],
            };
        }
        case "stops": {
            const { a, b, c } = stem;
            return {
                prompt: `Moss starts with ${crates(a)}. He loads ${crates(b)} at the first stop and unloads ${crates(c)} at the second stop.`,
                speech: speech("moss-starts-with", a, crate(a), "loads", b, crate(b), "first-stop", "unloads", c, crate(c), "second-stop"),
                steps: [
                    { prompt: "How many crates after the first stop?", equation: equation("add", a, b, undefined),
                        answer: a + b, speech: speech("after-first-stop"),
                        hint: { text: "Add what Moss loads at the first stop.", visual: groups(onboard(a), extra(b, "add")) } },
                    { prompt: "How many crates after the second stop?", equation: equation("subtract", a + b, c, undefined),
                        answer: a + b - c, speech: speech("after-second-stop"),
                        hint: { text: "Start with the first stop total and remove the crates Moss unloads.", visual: route(a + b, "backward", { hops: c }) } },
                ],
            };
        }
        default: {
            const { skill, a, b, operation, unknown } = stem;
            const result = calculate(operation, a, b);
            const addition = operation === "add";
            const cargo = [onboard(a), extra(b, operation)];
            const known = unknown === "first" ? b : a;
            const hint = unknown === "result"
                ? { text: addition ? "Count on from the larger group." : "Count backward from the starting group.",
                    visual: route(addition ? Math.max(a, b) : a, addition ? "forward" : "backward", { hops: addition ? Math.min(a, b) : b }) }
                : operation === "subtract" && unknown === "first"
                    ? { text: "Start with what is left. Put back the amount that was taken away.", visual: route(result, "forward", { hops: b }) }
                    : { text: addition ? "Count up from the known part to the total. Track your hops."
                            : "Count down from the starting amount to what is left. Track your hops.",
                        visual: route(known, addition ? "forward" : "backward", { to: result }) };
            const answer = unknown === "first" ? a : unknown === "second" ? b : result;
            if (skill === "load" || skill === "unload" || skill === "stories") {
                const described = story(stem);
                return {
                    prompt: described.prompt, speech: described.tokens, cargo: unknown === "result" ? cargo : undefined,
                    steps: [{ answer, hint: unknown === "result" ? {
                                text: addition ? "Count the crates on board, then keep counting the crates to load."
                                    : "Move or cross out the crates to unload, then count those still on board.",
                                visual: groups(...cargo),
                            } : hint }],
                };
            }
            return {
                prompt: skill === "missing" ? "Find the missing number." : "Solve the equation.",
                speech: equationSpeech(operation, unknown === "first" ? "blank" : a, unknown === "second" ? "blank" : b, unknown === "result" ? "blank" : result),
                steps: [{ answer, equation: equation(operation, unknown === "first" ? undefined : a, unknown === "second" ? undefined : b, unknown === "result" ? undefined : result), hint }],
            };
        }
    }
}
function choices(answer, ceiling, random) {
    const nearby = [answer - 1, answer + 1, answer - 2, answer + 2].filter(n => integer(n, 0, ceiling));
    return shuffle([answer, ...nearby.slice(0, 2)], random);
}
function buildProblem(stem, band, ceiling, random) {
    const { skill } = stem;
    const content = present(stem);
    return {
        key: stemKey(stem), revision: mathPracticeRevision, band, ceiling, skill,
        target: skill === "count" ? "M1" : "M2", title: labels[skill], ...content,
        steps: band === "K" ? content.steps.map(step => ({ ...step, choices: choices(Number(step.answer), ceiling, random) }))
            : content.steps,
    };
}
function indexStems(skill, ceiling) {
    const index = new Map();
    for (const stem of stems(skill, ceiling)) {
        const key = stemKey(stem);
        if (!index.has(key))
            index.set(key, stem);
    }
    return index;
}
function seedRandom(seed) {
    let state = 2166136261;
    for (const char of String(seed))
        state = Math.imul(state ^ char.charCodeAt(0), 16777619);
    return () => {
        state = (state + 0x6d2b79f5) | 0;
        let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
        mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed);
        return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
    };
}
function shuffle(items, random) {
    const result = [...items];
    for (let index = result.length - 1; index > 0; index--) {
        const other = Math.floor(random() * (index + 1));
        [result[index], result[other]] = [result[other], result[index]];
    }
    return result;
}
function category(stem) {
    if (stem.skill === "equality") {
        return `${stem.operation}:${calculate(stem.operation, stem.a, stem.b) === calculate(stem.operation, stem.c, stem.d)}`;
    }
    if ("operation" in stem)
        return `${stem.operation}:${stem.unknown}:${Math.max(stem.a, calculate(stem.operation, stem.a, stem.b)) <= 10}`;
    return stem.skill;
}
function makeDeck(skill, ceiling, random) {
    const groupsByCategory = new Map();
    for (const stem of shuffle([...indexStems(skill, ceiling).values()], random)) {
        const variant = category(stem);
        const group = groupsByCategory.get(variant);
        if (group)
            group.push(stem);
        else
            groupsByCategory.set(variant, [stem]);
    }
    return { groups: groupsByCategory, categories: new Map() };
}
function chooseStem(deck, recent, inSet, last) {
    const candidate = [...deck.groups].map(([variant, stems]) => {
        const score = (stem) => {
            const key = stemKey(stem);
            return [key === last ? 1 : 0, inSet.get(key) ?? -1, recent.get(key) ?? -1];
        };
        const best = stems.reduce((current, next) => compare(score(next), score(current)) < 0 ? next : current);
        const [repeat, thisSet, earlier] = score(best);
        return { variant, stem: best, rank: [repeat, Number(thisSet >= 0), Number(earlier >= 0),
                deck.categories.get(variant) ?? 0, thisSet, earlier] };
    }).sort((a, b) => compare(a.rank, b.rank))[0];
    deck.categories.set(candidate.variant, (deck.categories.get(candidate.variant) ?? 0) + 1);
    return candidate.stem;
}
function compare(left, right) {
    return left.reduce((order, component, index) => order || component - right[index], 0);
}
export function createMathPracticeProblems({ band, mode, limits, seed, recentProblemKeys = [], missedSkills = [] }) {
    if (!isBand(band) || !validMathPracticeLimits(limits) || !isMathPracticeMode(mode))
        return [];
    const skills = mathPracticeSkills(band);
    if (mode !== "mixed" && !skills.includes(mode))
        return [];
    const random = seedRandom(seed);
    const recent = new Map(recentProblemKeys.map((key, index) => [key, index]));
    const inSet = new Map();
    const focus = mode === "mixed" ? [...skills] : [mode];
    const skillHistory = new Map(recentProblemKeys.map((key, index) => [key.split(":")[0], index]));
    const due = [...new Set(missedSkills)].filter(skill => focus.includes(skill));
    const order = shuffle(focus, random).sort((left, right) => (skillHistory.get(left) ?? -1) - (skillHistory.get(right) ?? -1));
    const schedule = [];
    if (mode === "mixed") {
        while (schedule.length < limits.count) {
            const priority = schedule.length === 0 ? due : [];
            const unused = schedule.length === 0 ? order : shuffle(focus, random);
            schedule.push(...priority, ...unused.filter(skill => !priority.includes(skill)));
        }
    }
    else {
        schedule.push(...Array.from({ length: limits.count }, () => mode));
    }
    const decks = new Map();
    let last = recentProblemKeys.at(-1);
    const problems = schedule.slice(0, limits.count).map((skill, index) => {
        let deck = decks.get(skill);
        if (!deck) {
            deck = makeDeck(skill, limits.ceiling, random);
            decks.set(skill, deck);
        }
        const stem = chooseStem(deck, recent, inSet, last);
        const problem = buildProblem(stem, band, limits.ceiling, random);
        last = problem.key;
        inSet.set(problem.key, index);
        return problem;
    });
    // Keep difficulty coverage and selection priority, then vary the order without creating adjacent repeats.
    const queues = new Map();
    for (const problem of shuffle(problems, random)) {
        const queue = queues.get(problem.key);
        if (queue)
            queue.push(problem);
        else
            queues.set(problem.key, [problem]);
    }
    const arranged = [];
    last = recentProblemKeys.at(-1);
    while (queues.size) {
        const sorted = shuffle([...queues], random).sort(([, left], [, right]) => right.length - left.length);
        const [key, queue] = sorted.find(([candidate]) => candidate !== last) ?? sorted[0];
        arranged.push(queue.pop());
        if (!queue.length)
            queues.delete(key);
        last = key;
    }
    return arranged;
}
const reviewedIndexes = new Map();
function reviewedStem(skill, ceiling, key) {
    const indexKey = `${ceiling}:${skill}`;
    let index = reviewedIndexes.get(indexKey);
    if (!index) {
        // An explorer usually plays from only a handful of configured ceilings.
        if (reviewedIndexes.size >= 24)
            reviewedIndexes.delete(reviewedIndexes.keys().next().value);
        index = indexStems(skill, ceiling);
        reviewedIndexes.set(indexKey, index);
    }
    return index.get(key);
}
function canonicalValue(value) {
    if (Array.isArray(value))
        return value.map(canonicalValue);
    if (!record(value))
        return value;
    return Object.fromEntries(Object.keys(value).sort().map(key => [key, canonicalValue(value[key])]));
}
export function isMathPracticeProblem(value) {
    if (!record(value) || value.revision !== mathPracticeRevision || !isBand(value.band) ||
        !integer(value.ceiling, 5, 100) || !isMathPracticeSkill(value.skill) ||
        !mathPracticeSkills(value.band).includes(value.skill) || typeof value.key !== "string" ||
        !Array.isArray(value.steps))
        return false;
    const stem = reviewedStem(value.skill, value.ceiling, value.key);
    if (!stem)
        return false;
    const expected = buildProblem(stem, value.band, value.ceiling, () => 0);
    const normalize = (problem) => ({
        ...problem,
        steps: problem.steps.map(step => ({ ...step, choices: step.choices && [...step.choices].sort((a, b) => a - b) })),
    });
    try {
        return JSON.stringify(canonicalValue(normalize(value))) ===
            JSON.stringify(canonicalValue(normalize(expected)));
    }
    catch {
        return false;
    }
}
export function mathPracticeFerryEvidenceKey(start, change, unknown) {
    if (change > 0 && unknown === "result") {
        return JSON.stringify(["ferry", Math.min(start, change), [Math.max(start, change), unknown]]);
    }
    if (change > 0 && unknown === "start") {
        return JSON.stringify(["ferry", change, [start, "change"]]);
    }
    return JSON.stringify(["ferry", start, [change, unknown]]);
}
export function mathPracticeEvidenceKey(problem) {
    const stem = reviewedStem(problem.skill, problem.ceiling, problem.key);
    switch (stem?.skill) {
        case "count": return JSON.stringify(["market", stem.count, "count"]);
        case "fill": return mathPracticeFerryEvidenceKey(stem.filled, stem.size - stem.filled, "change");
        case "stops": return JSON.stringify(["ferry", stem.a, [stem.b, -stem.c]]);
        case "load":
        case "unload":
        case "facts":
        case "missing":
        case "stories":
            return mathPracticeFerryEvidenceKey(stem.a, stem.operation === "add" ? stem.b : -stem.b, stem.unknown === "first" ? "start" : stem.unknown === "second" ? "change" : "result");
        default: return "math:" + problem.key;
    }
}
export function mathPracticeEvidenceEligible(problem) {
    const stem = reviewedStem(problem.skill, problem.ceiling, problem.key);
    if (!stem || stem.skill === "equality" || stem.skill === "strategy")
        return false;
    const highest = stem.skill === "count" ? stem.count : stem.skill === "fill" ? stem.size
        : stem.skill === "stops" ? stem.a + stem.b : Math.max(stem.a, calculate(stem.operation, stem.a, stem.b));
    switch (problem.band) {
        case "K": return highest <= 10;
        case "G1": return highest >= 10 && highest <= 20;
        case "G2": return highest >= 20;
    }
}
export function mathPracticeHintSpeech(problem, stepIndex) {
    const visual = problem.steps[stepIndex]?.hint.visual;
    switch (visual?.kind) {
        case "frame": return speech("hint-empty");
        case "route": {
            const direction = visual.direction === "forward" ? "hint-forward" : "hint-backward";
            if (visual.to !== undefined) {
                return speech("hint-start-at", visual.from, direction, "hint-until", visual.to, "hint-track");
            }
            if (visual.hops !== undefined)
                return speech("hint-start-at", visual.from, direction, visual.hops, "hint-times");
            return speech("hint-start-at", visual.from, direction);
        }
        case "groups":
            if (problem.skill === "count")
                return speech("hint-count");
            if (problem.skill === "equality")
                return speech("hint-compare");
            if (problem.skill === "strategy")
                return speech("hint-split");
            return speech(visual.groups.some(group => group.role === "removed") ? "hint-take" : "hint-join");
        default: return [];
    }
}
function validateProblem(problem) {
    const withinCeiling = (value) => integer(value, 0, problem.ceiling);
    const validTokens = (tokens = []) => tokens.every(token => Object.hasOwn(mathSpeechPhrases, token) || /^(0|[1-9]\d*)$/.test(token) && withinCeiling(Number(token)));
    const validVisual = (visual) => {
        switch (visual?.kind) {
            case "route": return withinCeiling(visual.from) && withinCeiling(visual.to ?? 0) && withinCeiling(visual.hops ?? 0);
            case "frame": return withinCeiling(visual.size) && integer(visual.filled, 0, visual.size);
            case "groups": return visual.groups.every(group => withinCeiling(group.count));
            case undefined: return true;
        }
    };
    const validSteps = problem.steps.every((step, index) => {
        const values = step.equation?.match(/\d+/g) ?? [];
        const hintSpeech = mathPracticeHintSpeech(problem, index);
        const validChoices = !step.choices || step.choices.length === 3 && new Set(step.choices).size === 3 &&
            step.choices.every(withinCeiling) && typeof step.answer === "number" && step.choices.includes(step.answer);
        return (typeof step.answer === "boolean" || withinCeiling(step.answer)) && validChoices &&
            validTokens(step.speech) && hintSpeech.length > 0 && validTokens(hintSpeech) && validVisual(step.hint.visual) &&
            values.every(value => withinCeiling(Number(value)));
    });
    if (!problem.steps.length || !validSteps || !validTokens(problem.speech) ||
        ![problem.prompt, problem.explanation ?? ""].every(line => (line.match(/\d+/g) ?? []).every(value => withinCeiling(Number(value)))) ||
        (problem.cargo && !problem.cargo.every(group => withinCeiling(group.count)))) {
        throw new Error(`Math practice content is invalid: ${problem.band}/${problem.ceiling}/${problem.key}`);
    }
}
export function validateMathPracticeContent() {
    let reviewedProblems = 0;
    let ceilingChecks = 0;
    for (let ceiling = 5; ceiling <= 100; ceiling++) {
        for (const band of ["K", "G1", "G2"]) {
            for (const skill of mathPracticeSkills(band)) {
                const variants = indexStems(skill, ceiling);
                if (!variants.size)
                    throw new Error(`No math practice content for ${band}/${ceiling}/${skill}`);
                ceilingChecks++;
                for (const stem of variants.values()) {
                    validateProblem(buildProblem(stem, band, ceiling, () => 0));
                    reviewedProblems++;
                }
            }
        }
    }
    return { reviewedProblems, ceilingChecks };
}
