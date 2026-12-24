const markers = {
    leaf: { label: "Leaf", glyph: "❧" },
    shell: { label: "Shell", glyph: "◔" },
    star: { label: "Star", glyph: "★" },
    "triangle-leaf": { label: "Triangle with leaf", glyph: "❧", shape: "triangle", symbol: "leaf" },
    "triangle-star": { label: "Triangle with star", glyph: "★", shape: "triangle", symbol: "star" },
    "square-leaf": { label: "Square with leaf", glyph: "❧", shape: "square", symbol: "leaf" },
    "square-star": { label: "Square with star", glyph: "★", shape: "square", symbol: "star" },
};
export function markerLabel(id) {
    return Object.hasOwn(markers, id) ? markers[id].label : undefined;
}
function isPatternMarker(marker) {
    return typeof marker === "string" && Object.hasOwn(markers, marker) && !("shape" in markers[marker]);
}
export function validateTrail(variant) {
    const { id, answer, options, band } = variant;
    const invalid = () => { throw new Error(`Invalid trail problem: ${id}`); };
    if (variant.target !== "L2" || !variant.hint.trim() || options.length < 3 || options.length > 4 ||
        !options.every(markerLabel) || new Set(options).size !== options.length || !options.includes(answer))
        invalid();
    if (variant.mode === "clues") {
        if (band !== "G2" || !options.every(marker => "shape" in markers[marker]))
            invalid();
        const matching = options.filter(marker => markers[marker].shape === variant.shape && markers[marker].symbol === variant.symbol);
        if (matching.length !== 1 || matching[0] !== answer)
            invalid();
        return;
    }
    const { repeat, shown, slot, mode } = variant;
    if ((band !== "K" && band !== "G1") || (band === "K" && (mode !== "extend" || repeat.length !== 2)) ||
        !["extend", "repair"].includes(mode) || repeat.length < 2 || repeat.length > 3 ||
        new Set(repeat).size < 2 || !repeat.every(isPatternMarker) || !options.every(isPatternMarker) ||
        shown.some(marker => marker !== null && !isPatternMarker(marker)) ||
        !Number.isInteger(slot) || slot < repeat.length || slot >= shown.length ||
        shown.length > 7 || shown.length < repeat.length * 2 ||
        (mode === "extend" ? shown[slot] !== null || slot !== shown.length - 1 :
            shown[slot] === null || shown[slot] === answer) ||
        shown.some((marker, i) => i !== slot && marker !== repeat[i % repeat.length]) ||
        answer !== repeat[slot % repeat.length])
        invalid();
}
const common = { activity: "trail-markers", target: "L2", revision: 1 };
const patternOptions = ["leaf", "shell", "star"];
const clueOptions = ["triangle-star", "square-leaf", "triangle-leaf", "square-star"];
const trailVariants = [
    { ...common, id: "trail-k-next", band: "K", label: "K · Leaf and shell", mode: "extend", repeat: ["leaf", "shell"],
        shown: ["leaf", "shell", "leaf", "shell", null], slot: 4, answer: "leaf", options: patternOptions,
        prompt: { text: "Which marker goes next?" }, hint: "Say the first two markers. Then say them again." },
    { ...common, id: "trail-k-next-stars", band: "K", label: "K · Shell and star", mode: "extend", repeat: ["shell", "star"],
        shown: ["shell", "star", "shell", "star", "shell", null], slot: 5, answer: "star", options: patternOptions,
        prompt: { text: "Which marker goes next?" }, hint: "Look for the same two markers again." },
    { ...common, id: "trail-g1-repair", band: "G1", label: "Grade 1 · Fix the repeat", mode: "repair", repeat: ["leaf", "leaf", "star"],
        shown: ["leaf", "leaf", "star", "leaf", "leaf", "shell"], slot: 5, answer: "star", options: patternOptions,
        prompt: { text: "Which marker should replace the last one?" }, hint: "Compare the first three markers with the next three." },
    { ...common, id: "trail-g1-next", band: "G1", label: "Grade 1 · Three-marker repeat", mode: "extend", repeat: ["star", "shell", "leaf"],
        shown: ["star", "shell", "leaf", "star", "shell", "leaf", null], slot: 6, answer: "star", options: patternOptions,
        prompt: { text: "Which marker goes next?" }, hint: "Find the group of three that repeats." },
    { ...common, id: "trail-g2-find", band: "G2", label: "Grade 2 · Triangle and leaf", mode: "clues", shape: "triangle", symbol: "leaf",
        answer: "triangle-leaf", options: clueOptions, prompt: { text: "Find a triangle with a leaf on it." }, hint: "First look for triangles. Then check the picture inside." },
    { ...common, id: "trail-g2-find-star", band: "G2", label: "Grade 2 · Square and star", mode: "clues", shape: "square", symbol: "star",
        answer: "square-star", options: clueOptions, prompt: { text: "Find a square with a star on it." }, hint: "A marker has to match both clues." },
];
const encounter = {
    activity: "trail-markers", id: "mixed-up-trail", title: "The Mixed-Up Trail",
    resident: { name: "Messenger", portrait: "rabbit-explorer" },
    request: { text: "A trail marker is out of place. Can you help?" },
    variant: trailVariants[0].id, variants: trailVariants.map(({ id }) => id),
    outcome: "trail-markers-restored",
};
const effect = {
    id: "trail-marker-restored", place: "riverbend-village", anchor: "trail-effect",
    label: "Trail marker restored", illustration: "trail-marker", quantity: 1,
};
const outcome = {
    id: encounter.outcome, title: "The trail is ready!", message: "The markers can guide explorers again.",
    effect: effect.id, discovery: { id: "trail-restored", name: "Trail restored" },
};
export function applyTrailExpansion(catalog) {
    return {
        ...catalog, draft: true,
        places: catalog.places.map(place => place.id !== "riverbend-village" ? place : {
            ...place, anchors: { ...place.anchors, "trail-path": { x: 22, y: 77 }, "trail-effect": { x: 12, y: 68 } },
            landmarks: [...place.landmarks, { id: "trail", label: "Trail", anchor: "trail-path", icon: "tree", encounter: encounter.id }],
            routes: [...place.routes, ...["home", "village-path", "ferry-dock"].map(from => ({
                    from, to: "trail", via: [{ x: 38, y: 68 }, { x: 29, y: 73 }],
                }))],
        }),
        variants: [...catalog.variants, ...trailVariants],
        encounters: [...catalog.encounters, encounter],
        effects: [...catalog.effects, effect],
        outcomes: [...catalog.outcomes, outcome],
    };
}
function picture(id) {
    const marker = markers[id];
    const shape = "shape" in marker ? ` trail-${marker.shape}` : "";
    return `<span class="trail-marker${shape}" aria-hidden="true">${marker.glyph}</span>`;
}
export function trailBoard(variant, choice, guided) {
    const examples = variant.mode === "clues" ? "" : `<ol class="trail-sequence" aria-label="Marker pattern">${variant.shown.map((marker, i) => `<li class="${i === variant.slot ? "trail-slot" : ""}" aria-label="${marker ? markers[marker].label : "Missing marker"}${i === variant.slot ? ", replace this marker" : ""}">${marker ? picture(marker) : "?"}</li>`).join("")}</ol>`;
    return `${examples}<div class="trail-options" role="group" aria-label="Trail markers">${variant.options.map(id => {
        const { label } = markers[id];
        return `<button type="button" class="button trail-option${guided && id === variant.answer ? " guided" : ""}"
      aria-pressed="${id === choice}" data-action="trail-choice" data-value="${id}">${picture(id)}${label}</button>`;
    }).join("")}</div>`;
}
