import { isSkillTarget, recommendEncounter, selectChallenge } from "./adaptation.js";
export function clubEncounters(catalog) {
    // Like village adaptation, Club is available in the expanded chapter with placement.
    if (!catalog.welcome)
        return [];
    const practice = new Set(catalog.variants.filter(variant => isSkillTarget(variant.target)).map(variant => variant.id));
    return catalog.encounters.filter(encounter => practice.has(encounter.variant));
}
export function clubSuggestion(catalog, attempts, seed, startingBand, exposed) {
    const choices = clubEncounters(catalog).map(({ id }) => ({ id, encounter: id }));
    return recommendEncounter(catalog, choices, attempts, seed, startingBand, exposed);
}
export function clubChallenge(catalog, encounterId, attempts, seed, startingBand, exposed, previousVariantId) {
    if (!clubEncounters(catalog).some(({ id }) => id === encounterId))
        return;
    return selectChallenge(catalog, encounterId, attempts, seed, startingBand, { exposed, previousVariantId });
}
