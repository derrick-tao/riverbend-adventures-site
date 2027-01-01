import { isSkillTarget, learningPolicy } from "./adaptation.js";
import { validateFerry } from "./ferry-validation.js";
import { pictureBank, rhymeAnswers } from "./letter-content.js";
import { availableAvatars, avatars } from "./profiles.js";
import { validateSign } from "./sign.js";
import { validateTrail } from "./trail.js";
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
        if (!id || !Object.hasOwn(catalog.assets, id) || catalog.assets[id].kind !== kind) {
            throw new Error(`Missing ${kind} asset: ${id}`);
        }
    }
    function audio(id) {
        if (id !== undefined)
            media(id, "audio");
        else if (!catalog.draft)
            throw new Error("Missing audio asset in reviewed catalog");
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
    if (catalog.journalArtwork !== undefined)
        media(catalog.journalArtwork, "image");
    if (catalog.mathPractice) {
        if (!Number.isSafeInteger(catalog.mathPractice.revision) || catalog.mathPractice.revision < 1 ||
            !catalog.encounters.some(encounter => encounter.id === "prepare-ferry") || !catalog.welcome) {
            throw new Error("Invalid math practice catalog.");
        }
        media(catalog.mathPractice.audio, "audio");
    }
    const explorerFiles = new Set([catalog.assets[catalog.explorer].file]);
    for (const key of availableAvatars(catalog.expandedRoster)) {
        const { asset } = avatars[key];
        media(asset, "image");
        explorerFiles.add(catalog.assets[asset].file);
    }
    const figureFiles = new Set();
    for (const [key, figure] of Object.entries(catalog.explorerFigures ?? {})) {
        if (!availableAvatars(catalog.expandedRoster).some(avatar => avatar === key)
            || !figure || !Number.isInteger(figure.walkFrames) || figure.walkFrames < 4 || figure.walkFrames > 6) {
            throw new Error(`Invalid explorer figure: ${key}`);
        }
        media(figure.asset, "image");
        const { file } = catalog.assets[figure.asset];
        if (!file.endsWith(".png") || explorerFiles.has(file) || figureFiles.has(file)) {
            throw new Error(`Explorer figure needs a distinct PNG asset: ${key}`);
        }
        figureFiles.add(file);
    }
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
                (landmark.icon !== undefined && !["boat", "letter", "tree", "back", "cart", "signpost"].includes(landmark.icon)) ||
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
        if (!["number-path", "word-picture", "trail-markers", "story-detail", "market-pack", "sign-shapes"].includes(activity))
            throw new Error(`Unsupported handler: ${activity}`);
        if (!prompt.text.trim())
            throw new Error(`Missing prompt: ${id}`);
        const draft = activity === "trail-markers" || activity === "story-detail" || activity === "market-pack" || activity === "sign-shapes" || variant.draft === true;
        if (draft && !catalog.draft)
            throw new Error(`Draft problem outside facilitator build: ${id}`);
        if (prompt.audio !== undefined || !draft || activity === "word-picture")
            media(prompt.audio, "audio");
        if (guideAudio !== undefined || !draft || (activity === "word-picture" && variant.mode !== "decode")) {
            media(guideAudio, "audio");
        }
        if (!Number.isSafeInteger(revision) || revision < 1)
            throw new Error(`Invalid revision: ${id}`);
        if (activity === "story-detail") {
            const { book } = variant;
            const questions = [variant, ...(book?.followUps ?? [])];
            if (variant.target !== "R2" || !["K", "G1", "G2"].includes(band) ||
                variant.pages.length < 2 || variant.pages.length > (book ? 8 : 5) || variant.pages.some(page => !page.trim()) ||
                (variant.pageAudio && variant.pageAudio.length !== variant.pages.length) ||
                (book && (band === "K" || !book.title.trim() || book.followUps.length !== 2 ||
                    book.chapters.length < 2 || book.chapters[0].page !== 0 ||
                    book.chapters.some(({ page, title }, index) => !Number.isSafeInteger(page) ||
                        page >= variant.pages.length || !title.trim() || (index > 0 && page <= book.chapters[index - 1].page))))) {
                throw new Error(`Invalid story: ${id}`);
            }
            for (const { question, choices, hint, answer } of questions) {
                const choiceIds = ids(choices, "story choice");
                const labels = new Set(choices.map(choice => choice.label.trim().toLowerCase()));
                if (!question.trim() || !hint.trim() || choiceIds.size < 2 || choiceIds.size > 4 ||
                    choiceIds.size !== labels.size || labels.has("") || !choiceIds.has(answer)) {
                    throw new Error(`Invalid story question: ${id}`);
                }
            }
            for (const [index] of variant.pages.entries())
                audio(variant.pageAudio?.[index]);
            continue;
        }
        if (activity === "trail-markers") {
            validateTrail(variant);
            continue;
        }
        if (activity === "market-pack") {
            const { apples, quantity, target, packing, hint } = variant;
            const ranges = { K: [1, 8], G1: [10, 99], G2: [100, 199] };
            const range = Object.hasOwn(ranges, band) ? ranges[band] : undefined;
            const validPacking = band === "K"
                ? packing === "count" && Array.isArray(apples) && apples.length > quantity && apples.length <= 10 &&
                    new Set(apples).size === apples.length && apples.every(id => Number.isSafeInteger(id) && id >= 1 && id <= 10)
                : ["canonical", "equivalent"].includes(packing) && apples === undefined;
            if (target !== "M1" || !Number.isSafeInteger(quantity) || !range || quantity < range[0] || quantity > range[1] ||
                !Number.isSafeInteger(revision) || revision < 1 || !validPacking || !hint.trim() ||
                (variant.crateOnly && (band !== "G2" || quantity % 10 !== 0))) {
                throw new Error(`Invalid Market order: ${id}`);
            }
            continue;
        }
        if (activity === "sign-shapes") {
            validateSign(variant);
            continue;
        }
        if (activity === "word-picture") {
            const choices = ids(variant.choices, "picture choice");
            const labels = new Set(variant.choices.map(({ label }) => label.trim().toLowerCase()));
            const images = new Set(variant.choices.map(({ image }) => image));
            const printedWord = variant.word.trim().toLowerCase();
            if (!Number.isSafeInteger(revision) || revision < 1 || !["K", "G1", "G2"].includes(band) ||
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
        validateFerry(variant, audio => media(audio, "audio"));
    }
    const used = new Set();
    const residentNamesByPortrait = new Map();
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
        audio(encounter.request.audio);
        const { name, portrait } = encounter.resident;
        media(portrait, "image");
        if (figureFiles.has(catalog.assets[portrait].file)) {
            throw new Error(`Resident portrait is an explorer figure: ${encounter.id}`);
        }
        // Older catalogs used explorer and scene art as resident placeholders.
        if (catalog.expandedRoster) {
            const { file } = catalog.assets[portrait];
            if (explorerFiles.has(file))
                throw new Error(`Resident portrait is an explorer image: ${encounter.id}`);
            const resident = name.trim().toLowerCase();
            const previous = residentNamesByPortrait.get(file);
            if (previous !== undefined && previous !== resident)
                throw new Error(`Shared resident portrait: ${encounter.id}`);
            residentNamesByPortrait.set(file, resident);
        }
    }
    if (catalog.welcome)
        validateWelcome(catalog);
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
            !["box", "lantern", "letter", "trail-marker", "story-book", "apple", "signpost"].includes(effect.illustration) ||
            !Number.isSafeInteger(effect.quantity) || effect.quantity < 1 || effect.quantity > 20) {
            throw new Error(`Invalid effect illustration or quantity: ${effect.id}`);
        }
    }
}
function validateWelcome(catalog) {
    const { revision, probes } = catalog.welcome;
    const covered = new Set();
    if (!Number.isSafeInteger(revision) || revision < 1)
        throw new Error("Invalid welcome revision");
    for (const probe of probes) {
        const encounter = catalog.encounters.find(entry => entry.id === probe.encounterId);
        const variant = catalog.variants.find(entry => entry.id === probe.variantId);
        if (!encounter || !variant || variant.revision !== probe.variantRevision || !isSkillTarget(variant.target) ||
            covered.has(variant.target) || !(encounter.variants ?? [encounter.variant]).includes(variant.id) ||
            catalog.variants.find(entry => entry.id === encounter.variant)?.target !== variant.target ||
            (variant.activity === "number-path" && variant.board === "grouped" && variant.stages.length > 1)) {
            throw new Error(`Invalid welcome probe: ${probe.variantId}`);
        }
        const variants = catalog.variants.filter(entry => entry.target === variant.target && (encounter.variants ?? [encounter.variant]).includes(entry.id));
        if (["K", "G1", "G2"].some(band => !variants.some(entry => entry.band === band))) {
            throw new Error(`Missing challenge band for welcome target: ${variant.target}`);
        }
        covered.add(variant.target);
    }
    if (covered.size !== Object.keys(learningPolicy.targets).length)
        throw new Error("Welcome needs all six skill targets");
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
