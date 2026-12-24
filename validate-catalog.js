import { pictureBank, rhymeAnswers } from "./letter-content.js";
import { avatars } from "./profiles.js";
import { walkRoute } from "./session.js";
function ids(entries, kind) {
    const result = new Set(entries.map((entry) => entry.id));
    if ([...result].some(id => typeof id !== "string" || !/^[a-z][a-z0-9-]*$/.test(id)) || result.size !== entries.length) {
        throw new Error(`Missing or duplicate ${kind} ID`);
    }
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
    for (const [id, { kind, file, revision }] of Object.entries(catalog.assets)) {
        const validFile = kind === "audio" ? /^[\w-]+\.m4a$/.test(file) :
            kind === "image" && /^[\w-]+\.(jpe?g|png)$/.test(file);
        if (!id.trim() || !validFile || !Number.isSafeInteger(revision) || revision < 1) {
            throw new Error(`Invalid asset record: ${id}`);
        }
    }
    ids(pictureBank, "picture");
    const variantIds = ids(catalog.variants, "variant");
    const outcomeIds = ids(catalog.outcomes, "outcome");
    const encounterIds = ids(catalog.encounters, "encounter");
    const effectIds = ids(catalog.effects, "effect");
    ids(catalog.places, "place");
    ids(catalog.outcomes.map(({ discovery }) => discovery), "discovery");
    media(catalog.explorer, "image");
    for (const avatar of Object.values(avatars))
        media(avatar.asset, "image");
    const assigned = new Set();
    const startPlace = catalog.places.find(({ id }) => id === catalog.start.place);
    if (!startPlace?.landmarks.some(({ id }) => id === catalog.start.landmark)) {
        throw new Error("Missing starting landmark");
    }
    for (const place of catalog.places) {
        if (!place.label.trim() || !place.landmarks.length)
            throw new Error(`Empty place: ${place.id}`);
        media(place.artwork, "image");
        const landmarks = ids(place.landmarks, "landmark");
        if (!Object.values(place.anchors).every(pointIsUsable))
            throw new Error(`Invalid anchor in ${place.id}`);
        const targets = new Set();
        for (const landmark of place.landmarks) {
            if (landmark.encounter)
                assigned.add(landmark.encounter);
            if (landmark.destination) {
                const destination = landmark.destination;
                const stop = catalog.places.find(p => p.id === destination.place)?.landmarks.find(l => l.id === destination.landmark);
                if (!landmark.touchAnchor || landmark.encounter || !stop || stop.destination || destination.place === place.id) {
                    throw new Error(`Invalid destination: ${landmark.id}`);
                }
            }
            if (!landmark.label.trim() || !Object.hasOwn(place.anchors, landmark.anchor) ||
                (landmark.icon !== undefined && !["boat", "letter", "tree", "back"].includes(landmark.icon)) ||
                (landmark.touchAnchor !== undefined && !Object.hasOwn(place.anchors, landmark.touchAnchor)) ||
                (landmark.encounter !== undefined && !encounterIds.has(landmark.encounter))) {
                throw new Error(`Invalid landmark reference: ${landmark.id}`);
            }
            if (landmark.touchAnchor || landmark.encounter) {
                const { x, y } = place.anchors[landmark.touchAnchor ?? landmark.anchor];
                const center = x + "/" + y;
                if (targets.has(center))
                    throw new Error(`Overlapping touch centers: ${landmark.id}`);
                targets.add(center);
            }
        }
        const routes = new Set();
        for (const { from, to, via = [] } of place.routes) {
            const key = [from, to].sort().join("/");
            if (routes.has(key))
                throw new Error(`Duplicate route in ${place.id}: ${key}`);
            routes.add(key);
            if (!landmarks.has(from) || !landmarks.has(to) || from === to || !via.every(pointIsUsable)) {
                throw new Error(`Invalid route in ${place.id}: ${from} to ${to}`);
            }
        }
    }
    validateTravel(catalog);
    for (const variant of catalog.variants) {
        const { id, revision, activity, band, prompt, guideAudio } = variant;
        if (!["number-path", "word-picture"].includes(activity))
            throw new Error(`Unsupported handler: ${activity}`);
        if (!prompt.text.trim())
            throw new Error(`Missing prompt: ${id}`);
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
                (variant.mode === "decode" && (variant.target !== "R1" || variant.answer !== printedWord ||
                    variant.parts?.join("") !== printedWord ||
                    variant.parts.some((part) => !part.trim()))) ||
                (variant.mode === "rhyme" && (variant.target !== "spoken-rhyme" ||
                    variant.answer !== rhymeAnswers[printedWord]))) {
                throw new Error(`Invalid word-picture problem: ${id}`);
            }
            for (const choice of variant.choices) {
                media(choice.image, "image");
                const expected = pictureBank.find(picture => picture.id === choice.id);
                if (!expected || choice.label !== expected.label || choice.image !== expected.image) {
                    throw new Error(`Inconsistent word-picture identity: ${id}/${choice.id}`);
                }
            }
            continue;
        }
        const { board, minimum, maximum, start, change } = variant;
        const endpoint = start + change;
        if (variant.target !== "M2" || !variant.hint.trim() ||
            !["box", "lantern"].includes(variant.supplies.illustration) || !variant.supplies.item.trim() ||
            !["K", "G1", "G2"].includes(band) || !["path", "line"].includes(board) ||
            ![revision, minimum, maximum, start, change].every(Number.isSafeInteger) ||
            revision < 1 || minimum < 0 || maximum > 20 || minimum >= maximum || start < minimum || start > maximum ||
            change === 0 || endpoint < minimum || endpoint > maximum) {
            throw new Error(`Invalid number path: ${id}`);
        }
    }
    const used = new Set();
    for (const encounter of catalog.encounters) {
        if (!assigned.has(encounter.id))
            throw new Error(`Unassigned encounter: ${encounter.id}`);
        if (!encounter.title.trim() || !encounter.request.text.trim() || !encounter.resident.name.trim()) {
            throw new Error(`Incomplete encounter: ${encounter.id}`);
        }
        const allowed = encounter.variants ?? [encounter.variant];
        if (!allowed.includes(encounter.variant) || new Set(allowed).size !== allowed.length ||
            allowed.some((variant) => !variantIds.has(variant)) || !outcomeIds.has(encounter.outcome)) {
            throw new Error(`Invalid encounter reference: ${encounter.id}`);
        }
        const handlers = new Set(allowed.map(id => catalog.variants.find(v => v.id === id).activity));
        if (handlers.size !== 1 || !handlers.has(encounter.activity))
            throw new Error(`Incompatible activity in ${encounter.id}`);
        allowed.forEach(id => used.add(id));
        media(encounter.request.audio, "audio");
        media(encounter.resident.portrait, "image");
    }
    for (const id of variantIds)
        if (!used.has(id))
            throw new Error(`Unassigned variant: ${id}`);
    for (const outcome of catalog.outcomes) {
        if (!catalog.encounters.some(e => e.outcome === outcome.id))
            throw new Error(`Unused outcome: ${outcome.id}`);
        if (!effectIds.has(outcome.effect))
            throw new Error(`Missing effect for outcome ${outcome.id}`);
    }
    for (const effect of catalog.effects) {
        const place = catalog.places.find(({ id }) => id === effect.place);
        if (!place || !Object.hasOwn(place.anchors, effect.anchor))
            throw new Error(`Missing effect anchor: ${effect.id}`);
        if (!catalog.outcomes.some(o => o.effect === effect.id))
            throw new Error(`Unused effect: ${effect.id}`);
        if ((effect.illustration === "letter" && effect.quantity !== 1) || !effect.label.trim() ||
            !["box", "lantern", "letter"].includes(effect.illustration) ||
            !Number.isSafeInteger(effect.quantity) || effect.quantity < 1 || effect.quantity > 20) {
            throw new Error(`Invalid effect illustration or quantity: ${effect.id}`);
        }
    }
}
// Follow only taps the map actually offers. An exit lands directly on a safe stop.
function validateTravel(catalog) {
    const start = catalog.start.place + "/" + catalog.start.landmark;
    const graph = new Map();
    for (const place of catalog.places) {
        for (const here of place.landmarks) {
            if (here.destination)
                continue;
            const options = place.landmarks.filter(pin => (pin.encounter || pin.touchAnchor) &&
                walkRoute(place, here.id, pin.id) !== null);
            graph.set(place.id + "/" + here.id, options.map(pin => {
                const dest = pin.destination;
                return dest ? dest.place + "/" + dest.landmark : place.id + "/" + pin.id;
            }));
        }
    }
    if (!graph.has(start))
        throw new Error("Invalid starting checkpoint");
    const reachable = (origin) => {
        const stops = new Set([origin]);
        for (const stop of stops) {
            for (const next of graph.get(stop))
                stops.add(next);
        }
        return stops;
    };
    const stops = reachable(start);
    for (const place of catalog.places) {
        for (const pin of place.landmarks) {
            const key = place.id + "/" + pin.id;
            if (pin.destination && place.landmarks.some(here => stops.has(place.id + "/" + here.id) && walkRoute(place, here.id, pin.id) !== null))
                continue;
            if (!stops.has(key))
                throw new Error(`Unreachable landmark: ${key}`);
        }
    }
    for (const stop of stops) {
        const onward = reachable(stop);
        // Home is an initial spawn, not necessarily a tappable pin.
        if (![...onward].some(id => id.startsWith(catalog.start.place + "/")) ||
            [...stops].some(id => id !== start && !onward.has(id))) {
            throw new Error(`Broken return route from ${stop}`);
        }
    }
}
