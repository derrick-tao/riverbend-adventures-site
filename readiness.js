import { eligibleIndependent, estimateTarget, independentExamples, attemptExampleKey } from "./adaptation.js";
const bands = ["K", "G1", "G2"];
export const villageTargets = ["M1", "M2", "R1", "R2", "L1", "L2"];
const provisionalThresholds = {
    K: { examples: 2, transferBand: "K" },
    G1: { examples: 2, transferBand: "G1" },
    G2: { examples: 2, transferBand: "G2" },
};
export const villageReadinessPolicy = {
    version: 1,
    targets: {
        M1: provisionalThresholds, M2: provisionalThresholds, R1: provisionalThresholds,
        R2: provisionalThresholds, L1: provisionalThresholds, L2: provisionalThresholds,
    },
};
export function villageReadiness(catalog, attempts, policy = villageReadinessPolicy, startingBand) {
    const variants = new Map(catalog.variants.map(variant => [variant.id, variant]));
    return villageTargets.map(target => {
        const { band } = estimateTarget(catalog, attempts, target, startingBand);
        const installed = catalog.encounters.some(encounter => variants.get(encounter.variant)?.target === target);
        if (!installed)
            return { target, band, installed };
        const { examples, transferBand } = policy.targets[target][band];
        const eligible = new Set(bands.slice(0, bands.indexOf(band) + 1).flatMap(exampleBand => independentExamples(catalog, attempts, target, exampleBand).map(attempt => attempt.id)));
        const earlier = new Map();
        for (const attempt of attempts) {
            if (!eligible.has(attempt.id))
                continue;
            const key = attemptExampleKey(catalog, attempt);
            if (!key || earlier.has(key))
                continue;
            const previous = [...earlier.values()].filter(example => !attempt.mathPractice || example.mathPractice?.setId !== attempt.mathPractice.setId);
            if (attempt.practice !== "continuation" && attempt.band === transferBand && previous.length >= examples - 1) {
                const evidenceIds = [...previous.slice(previous.length - examples + 1).map(example => example.id), attempt.id];
                return { target, band, installed, evidence: { target, band, evidenceIds } };
            }
            earlier.set(key, attempt);
        }
        return { target, band, installed };
    });
}
/** Called when committing a new terminal attempt. An existing award stays part of the story. */
export function awardVillageCelebration(catalog, attempts, existing, policy = villageReadinessPolicy, startingBand) {
    if (existing)
        return existing;
    const latest = attempts.at(-1);
    if (!latest || latest.source === "welcome" || !eligibleIndependent(latest))
        return;
    const targets = villageReadiness(catalog, attempts, policy, startingBand).flatMap(({ evidence }) => evidence ? [evidence] : []);
    if (targets.length === villageTargets.length) {
        return { awardedAt: latest.submittedAt, triggerAttemptId: latest.id, policyVersion: policy.version, targets };
    }
}
