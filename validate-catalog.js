function ids(entries, kind) {
    const result = new Set(entries.map((entry) => entry.id));
    if (result.has("") || result.size !== entries.length)
        throw new Error(`Missing or duplicate ${kind} ID`);
    return result;
}
function pointIsUsable({ x, y }) {
    return [x, y].every((value) => Number.isFinite(value) && value >= 0 && value <= 100);
}
export function validateCatalog(catalog) {
    if (catalog.schemaVersion !== 1 || !Number.isSafeInteger(catalog.revision) || catalog.revision < 1) {
        throw new Error("Unsupported catalog schema or revision");
    }
    function media(id, kind) {
        if (!Object.hasOwn(catalog.assets, id) || catalog.assets[id].kind !== kind) {
            throw new Error(`Missing ${kind} asset: ${id}`);
        }
    }
    for (const [id, { file, revision }] of Object.entries(catalog.assets)) {
        if (!id || !/^[\w-]+\.[\w]+$/.test(file) || !Number.isSafeInteger(revision) || revision < 1) {
            throw new Error(`Invalid asset record: ${id}`);
        }
    }
    const variantIds = ids(catalog.variants, "variant");
    const outcomeIds = ids(catalog.outcomes, "outcome");
    const encounterIds = ids(catalog.encounters, "encounter");
    const effectIds = ids(catalog.effects, "effect");
    ids(catalog.places, "place");
    ids(catalog.outcomes.map(({ discovery }) => discovery), "discovery");
    media(catalog.explorer, "image");
    const startPlace = catalog.places.find(({ id }) => id === catalog.start.place);
    if (!startPlace?.landmarks.some(({ id }) => id === catalog.start.landmark)) {
        throw new Error("Missing starting landmark");
    }
    for (const place of catalog.places) {
        media(place.artwork, "image");
        const landmarks = ids(place.landmarks, "landmark");
        if (!Object.values(place.anchors).every(pointIsUsable))
            throw new Error(`Invalid anchor in ${place.id}`);
        for (const landmark of place.landmarks) {
            if (!Object.hasOwn(place.anchors, landmark.anchor) ||
                (landmark.touchAnchor && !Object.hasOwn(place.anchors, landmark.touchAnchor)) ||
                (landmark.encounter && !encounterIds.has(landmark.encounter))) {
                throw new Error(`Invalid landmark reference: ${landmark.id}`);
            }
        }
        for (const { from, to, via = [] } of place.routes) {
            if (!landmarks.has(from) || !landmarks.has(to) || from === to || !via.every(pointIsUsable)) {
                throw new Error(`Invalid route in ${place.id}: ${from} to ${to}`);
            }
        }
        if (place === startPlace) {
            const reachable = new Set([catalog.start.landmark]);
            let priorSize;
            do {
                priorSize = reachable.size;
                for (const { from, to } of place.routes) {
                    if (reachable.has(from))
                        reachable.add(to);
                    if (reachable.has(to))
                        reachable.add(from);
                }
            } while (reachable.size !== priorSize);
            if (reachable.size !== landmarks.size)
                throw new Error(`Unreachable landmark in ${place.id}`);
        }
    }
    for (const variant of catalog.variants) {
        const { id, revision, activity, band, prompt, guideAudio } = variant;
        media(prompt.audio, "audio");
        media(guideAudio, "audio");
        if (activity === "word-picture") {
            const choices = ids(variant.choices, "picture choice");
            const labels = new Set(variant.choices.map(({ label }) => label.trim().toLowerCase()));
            const images = new Set(variant.choices.map(({ image }) => image));
            const printedWord = variant.word.trim().toLowerCase();
            if (!Number.isSafeInteger(revision) || revision < 1 || !["K", "G1"].includes(band) ||
                choices.size !== 3 || !choices.has(variant.answer) || labels.size !== choices.size || labels.has("") ||
                images.size !== choices.size || !printedWord || !prompt.text.trim() ||
                prompt.audio === guideAudio || !["decode", "rhyme"].includes(variant.mode) ||
                (variant.mode === "decode" && (variant.target !== "R1" || variant.parts?.join("") !== printedWord ||
                    variant.parts.some((part) => !part.trim()))) ||
                (variant.mode === "rhyme" && variant.target !== "spoken-rhyme")) {
                throw new Error(`Invalid word-picture problem: ${id}`);
            }
            for (const { image } of variant.choices)
                media(image, "image");
            continue;
        }
        const { board, minimum, maximum, start, change } = variant;
        const endpoint = start + change;
        if (activity !== "number-path" || !["K", "G1", "G2"].includes(band) || !["path", "line"].includes(board) ||
            ![revision, minimum, maximum, start, change].every(Number.isSafeInteger) ||
            revision < 1 || minimum < 0 || maximum > 20 || minimum >= maximum || start < minimum || start > maximum ||
            change === 0 || endpoint < minimum || endpoint > maximum) {
            throw new Error(`Invalid number path: ${id}`);
        }
    }
    for (const encounter of catalog.encounters) {
        const allowed = encounter.variants ?? [encounter.variant];
        if (!allowed.includes(encounter.variant) || new Set(allowed).size !== allowed.length ||
            allowed.some((variant) => !variantIds.has(variant)) || !outcomeIds.has(encounter.outcome)) {
            throw new Error(`Invalid encounter reference: ${encounter.id}`);
        }
        media(encounter.request.audio, "audio");
        media(encounter.resident.portrait, "image");
    }
    for (const outcome of catalog.outcomes) {
        if (!effectIds.has(outcome.effect))
            throw new Error(`Missing effect for outcome ${outcome.id}`);
    }
    for (const effect of catalog.effects) {
        const place = catalog.places.find(({ id }) => id === effect.place);
        if (!place || !Object.hasOwn(place.anchors, effect.anchor))
            throw new Error(`Missing effect anchor: ${effect.id}`);
        if (!["box", "lantern", "letter"].includes(effect.illustration) ||
            !Number.isSafeInteger(effect.quantity) || effect.quantity < 1 || effect.quantity > 20) {
            throw new Error(`Invalid effect illustration or quantity: ${effect.id}`);
        }
    }
}
