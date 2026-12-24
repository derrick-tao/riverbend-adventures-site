export const picnicDeliveries = {
    basket: { from: "stock-market", to: "prepare-ferry", landmark: "ferry-dock",
        pickup: "Carry basket to Moss", give: "Give Moss the basket", heading: "Apples for Moss",
        thanks: "Thanks for the apples!", reminder: "Take the basket of apples to Moss at Ferry Dock.",
        waiting: "Moss is here to take the picnic basket.", ready: "The boat is ready. The apples can go to the picnic.",
        invitation: "Would you like to help with the boat?", start: "Help with the boat" },
    invitation: { from: "deliver-letter", to: "stories-under-the-tree", landmark: "story-tree",
        pickup: "Carry invitation to Alder", give: "Give Alder the invitation", heading: "An invitation for Alder",
        thanks: "Thanks for the invitation!", reminder: "Take the picnic invitation to Alder at the Story Tree.",
        waiting: "Alder is here to take the picnic invitation.", ready: "You’ve already helped me with a story.",
        invitation: "I have a story to share with you.", start: "Read a story" },
};
export const picnicInvitation = "Would you like to take this picnic invitation to Alder at the Story Tree?";
export const picnicClue = "Tansy is getting a sign and trail markers ready for the picnic.";
// These saved outcome and discovery IDs also identify pictures from older packages.
const contributions = [
    { encounter: "stock-market", outcome: "market-packed", discovery: "market-order", label: "Apples", image: "apple" },
    { encounter: "prepare-ferry", outcome: "boat-prepared", discovery: "boat-ready", label: "Lanterns", image: "lantern" },
    { encounter: "deliver-letter", outcome: "letter-delivered", discovery: "letter-delivered", label: "Invitation", image: "letter" },
    { encounter: "stories-under-the-tree", outcome: "story-shared", discovery: "story-shared", label: "Story", image: "story-book" },
    { encounter: "repair-village-sign", outcome: "sign-repaired", discovery: "workshop-discovery", label: "Sign", image: "signpost" },
    { encounter: "mixed-up-trail", outcome: "trail-restored", discovery: "trail-restored", label: "Trail markers", image: "trail-marker" },
];
export function picnicAvailable(catalog, placeId) {
    return !!catalog.expandedRoster && placeId === "riverbend-village";
}
function contributionReady(progress, picture) {
    return progress.discoveries.includes(picture.discovery) ||
        progress.completions.some(completion => completion.outcomeId === picture.outcome);
}
export function picnicPictures(progress) {
    return contributions.map(picture => ({ ...picture, ready: contributionReady(progress, picture) }));
}
export function picnicContributionReady(progress, encounterId) {
    const picture = contributions.find(picture => picture.encounter === encounterId);
    return !!picture && contributionReady(progress, picture);
}
export function picnicMemoryReady(progress) {
    return !!progress.picnic?.memory || contributions.every(picture => contributionReady(progress, picture));
}
export function picnicEncounter(encounterId) {
    return contributions.some(picture => picture.encounter === encounterId);
}
const surprises = {
    "prepare-ferry": "dock",
    "stock-market": "market",
    "stories-under-the-tree": "book",
};
export function picnicSurprise(progress, encounterId) {
    if (encounterId && Object.hasOwn(surprises, encounterId) && picnicContributionReady(progress, encounterId)) {
        return surprises[encounterId];
    }
}
export const dockBoxes = 3;
