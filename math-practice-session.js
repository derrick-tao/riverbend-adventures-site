import { estimateTarget, isBand } from "./adaptation.js";
import { createMathPracticeProblems, defaultMathPracticeSettings, isMathPracticeProblem, mathPracticeRevision, mathPracticeSkillLabel, mathPracticeSkills, validMathPracticeLimits, validMathPracticeSettings, } from "./math-practice.js";
import { awardVillageCelebration, villageReadinessPolicy } from "./readiness.js";
export function hasMathPractice(catalog) {
    return catalog.mathPractice?.revision === mathPracticeRevision &&
        catalog.assets[catalog.mathPractice.audio]?.kind === "audio";
}
export function mathPracticeSettings(progress) {
    const saved = progress.mathPractice?.settings;
    if (validMathPracticeSettings(saved))
        return saved;
    // Older explorers and partial settings inherit each missing level's defaults.
    const partial = saved;
    const defaults = defaultMathPracticeSettings.byBand;
    const limits = (band) => {
        const value = partial?.byBand?.[band];
        return validMathPracticeLimits(value) ? value : defaults[band];
    };
    return { level: isBand(partial?.level) ? partial.level : "automatic",
        byBand: { K: limits("K"), G1: limits("G1"), G2: limits("G2") } };
}
export function mathPracticeBand(catalog, progress) {
    const { level } = mathPracticeSettings(progress);
    return level !== "automatic" ? level : estimateTarget(catalog, progress.attempts, "M2", progress.startingBand).band;
}
const checkedSets = new WeakMap();
function compatibleSet(set) {
    if (typeof set !== "object" || set === null)
        return false;
    const cached = checkedSets.get(set);
    if (cached !== undefined)
        return cached;
    const valid = validMathPracticeLimits(set.limits) && Array.isArray(set.problems) &&
        set.problems.length === set.limits.count && Number.isInteger(set.index) && set.index >= 0 &&
        set.index < set.problems.length && Number.isInteger(set.step) && set.step >= 0 &&
        set.problems.every(problem => isMathPracticeProblem(problem) && problem.band === set.band &&
            problem.ceiling === set.limits.ceiling && (set.mode === "mixed" || problem.skill === set.mode)) &&
        set.step < set.problems[set.index].steps.length;
    checkedSets.set(set, valid);
    return valid;
}
export function availableMathPracticeSet(progress) {
    const set = progress.mathPractice?.set;
    return set && !set.finished && compatibleSet(set) ? set : undefined;
}
export function mathPracticeResetRequired(progress) {
    const set = progress.mathPractice?.set;
    return Boolean(set && !set.finished && !compatibleSet(set));
}
function canOpen(catalog, session, from) {
    const { screen } = session;
    if (from === "club")
        return screen.kind === "club";
    if (screen.kind === "result")
        return screen.attempt.encounterId === "prepare-ferry";
    if (screen.kind !== "request" || screen.visit.encounterId !== "prepare-ferry")
        return false;
    const encounter = catalog.encounters.find(entry => entry.id === "prepare-ferry");
    const outcome = catalog.outcomes.find(entry => entry.id === encounter?.outcome);
    return Boolean(outcome && session.discoveries.includes(outcome.discovery.id));
}
function setProgress(session, progress, screen) {
    return { ...session, mathPractice: progress, ...(screen && { screen }) };
}
function replayed(session, problem) {
    return session.attempts.some(attempt => attempt.mathPractice?.problem.key === problem.key);
}
function remember(recent = [], key) {
    return [...recent.filter(previous => previous !== key), key].slice(-90);
}
function submit(catalog, session, screen, set, action) {
    const problem = set.problems[set.index];
    const step = problem.steps[set.step];
    const { answer } = action;
    if (set.resolved || typeof answer !== typeof step.answer ||
        (typeof answer === "number" && (!Number.isSafeInteger(answer) || answer < 0 ||
            (step.choices && !step.choices.includes(answer)))) ||
        session.attempts.some(attempt => attempt.id === action.id))
        return session;
    const correct = answer === step.answer;
    const revealed = !correct && typeof step.answer === "boolean";
    const practice = session.mathPractice ?? {};
    const missed = practice.missed ?? [];
    const assistance = set.hinted ? "hinted" : set.attempts ? "retried" : "independent";
    const terminal = set.step === problem.steps.length - 1;
    const access = ["visual", ...(set.narrated ? ["directions-audio"] : []),
        ...(set.manipulated ? ["math-manipulative"] : [])];
    const attempt = {
        id: action.id, profileId: action.profileId, submittedAt: action.submittedAt,
        ...(screen.from === "club" && { source: "club" }),
        ...(set.replay && { practice: "replay" }),
        context: { activity: "math-practice", label: step.equation ? problem.prompt + " " + step.equation : problem.prompt,
            mode: mathPracticeSkillLabel(problem.skill) },
        encounterId: "prepare-ferry",
        variantId: problem.key,
        revision: problem.revision,
        target: problem.target,
        band: problem.band,
        response: { mathAnswer: answer },
        correct,
        ...(!terminal && { intermediateStop: { number: set.step + 1, total: problem.steps.length } }),
        assistance,
        support: set.hinted ? ["hint"] : [],
        access,
        mathPractice: { problem, step: set.step, entry: screen.from, setId: set.id },
    };
    const attempts = [...session.attempts, attempt];
    const missedThisSet = set.missedThisSet ?? [];
    const nextMissed = !correct && !missed.includes(problem.skill) ? [...missed, problem.skill]
        : correct && terminal && !set.replay && assistance === "independent" && !missedThisSet.includes(problem.skill)
            ? missed.filter(skill => skill !== problem.skill) : missed;
    const next = { ...set, attempts: set.attempts + Number(!correct),
        missedThisSet: !correct && !missedThisSet.includes(problem.skill) ? [...missedThisSet, problem.skill] : missedThisSet,
        hintOpen: false, resolved: correct || revealed, feedback: correct ? "correct" : revealed ? "revealed" : "retry" };
    const celebration = awardVillageCelebration(catalog, attempts, session.celebration, villageReadinessPolicy, session.startingBand);
    return setProgress({ ...session, attempts, celebration }, { ...practice, missed: nextMissed, set: next });
}
export function reduceMathPractice(catalog, session, action) {
    if (!hasMathPractice(catalog))
        return session;
    const progress = session.mathPractice ?? {};
    if (action.type === "math-open") {
        return canOpen(catalog, session, action.from)
            ? { ...session, screen: { kind: "math-practice", from: action.from, page: "choose" } } : session;
    }
    const screen = session.screen;
    if (screen.kind !== "math-practice")
        return session;
    if (action.type === "math-leave")
        return { ...session, screen: { kind: "map" } };
    if (action.type === "math-choose")
        return { ...session, screen: { ...screen, page: "choose", choosingNew: true } };
    if (action.type === "math-resume") {
        return screen.page === "choose" && availableMathPracticeSet(session)
            ? { ...session, screen: { ...screen, page: "play" } } : session;
    }
    if (action.type === "math-start") {
        if (screen.page === "play")
            return session;
        const band = mathPracticeBand(catalog, session);
        if (action.mode !== "mixed" && !mathPracticeSkills(band).includes(action.mode)) {
            return { ...session, screen: { ...screen, page: "choose" } };
        }
        const limits = mathPracticeSettings(session).byBand[band];
        const { mode, seed } = action;
        const problems = createMathPracticeProblems({ band, mode, limits, seed,
            recentProblemKeys: progress.recent, missedSkills: progress.missed });
        const set = { id: seed, mode, band, limits, problems, index: 0, step: 0, attempts: 0,
            hinted: false, hintOpen: false, narrated: false, manipulated: false, resolved: false, finished: false,
            replay: replayed(session, problems[0]), missedThisSet: [] };
        return setProgress(session, { ...progress, set, recent: remember(progress.recent, problems[0].key) }, { ...screen, page: "play" });
    }
    const set = availableMathPracticeSet(session);
    if (!set || screen.page !== "play")
        return session;
    if (action.type === "math-next") {
        if (!set.resolved)
            return session;
        const problem = set.problems[set.index];
        if (set.step < problem.steps.length - 1) {
            const next = { ...set, step: set.step + 1, hintOpen: false, resolved: false, feedback: undefined };
            return setProgress(session, { ...progress, set: next });
        }
        const index = set.index + 1;
        if (index === set.problems.length) {
            return setProgress(session, { ...progress, set: { ...set, finished: true } }, { ...screen, page: "complete" });
        }
        const nextProblem = set.problems[index];
        const next = { ...set, index, step: 0, attempts: 0, hinted: false, hintOpen: false, narrated: false,
            manipulated: false, resolved: false, feedback: undefined, replay: replayed(session, nextProblem) };
        return setProgress(session, { ...progress, recent: remember(progress.recent, nextProblem.key), set: next });
    }
    if (action.type === "math-answer")
        return submit(catalog, session, screen, set, action);
    if (set.resolved && action.type !== "math-listen")
        return session;
    if (action.type === "math-hint") {
        return setProgress(session, { ...progress, set: { ...set, hinted: true, hintOpen: !set.hintOpen } });
    }
    if (action.type === "math-listen" && !set.narrated) {
        return setProgress(session, { ...progress, set: { ...set, narrated: true } });
    }
    if (action.type === "math-tool" && !set.manipulated) {
        return setProgress(session, { ...progress, set: { ...set, manipulated: true } });
    }
    return session;
}
