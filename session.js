import { numberPathIsCorrect, startNumberPath, stepNumberPath } from "./number-path.js";
import { letterResponse, selectPicture, startLetterRound } from "./letter-round.js";
export function startSession(catalog) {
    return {
        placeId: catalog.start.place,
        landmarkId: catalog.start.landmark,
        screen: { kind: "map" },
        discoveries: [],
        effects: [],
        attempts: [],
        completions: [],
    };
}
export function requireId(items, id) {
    const match = items.find((item) => item.id === id);
    if (!match)
        throw new Error(`Missing catalog entry ${id}`);
    return match;
}
export function walkRoute(place, from, to) {
    if (from === to)
        return [];
    const direct = place.routes.find((route) => route.from === from && route.to === to);
    const reverse = place.routes.find((route) => route.from === to && route.to === from);
    if (!direct && !reverse)
        return null;
    const points = direct ? [...(direct.via ?? [])] : [...(reverse?.via ?? [])].reverse();
    return [...points, place.anchors[requireId(place.landmarks, to).anchor]];
}
export function encounterFor(catalog, visit) {
    return requireId(catalog.encounters, visit.encounterId);
}
export function variantFor(catalog, visit) {
    return requireId(catalog.variants, visit.variantId);
}
function updateActivity(session, visit) {
    return { ...session, screen: { kind: "activity", visit } };
}
export function attemptContext(variant, response) {
    return {
        label: variant.label ?? variant.prompt.text,
        activity: variant.activity,
        mode: variant.activity === "word-picture" ? variant.mode : variant.board,
        choice: variant.activity === "word-picture" && "choiceId" in response
            ? variant.choices.find(choice => choice.id === response.choiceId)?.label : undefined,
    };
}
function submit(catalog, session, visit, action) {
    const variant = variantFor(catalog, visit);
    let response;
    let correct;
    const access = ["visual"];
    if (visit.directionsHeard)
        access.push("directions-audio");
    if (visit.activity === "word-picture" && variant.activity === "word-picture") {
        if (variant.mode === "rhyme" && !visit.letter.targetHeard) {
            return updateActivity(session, { ...visit, notice: "listen-first" });
        }
        const choice = letterResponse(variant, visit.letter);
        if (!choice)
            return updateActivity(session, { ...visit, notice: "pick" });
        response = choice;
        correct = choice.choiceId === variant.answer;
        if (visit.letter.targetHeard)
            access.push("narrated-target");
        if (variant.mode === "decode" && action.readingAccess)
            access.push(action.readingAccess);
    }
    else if (visit.activity === "number-path" && variant.activity === "number-path") {
        response = visit.numberPath;
        correct = numberPathIsCorrect(variant, visit.numberPath);
    }
    else {
        return session;
    }
    const assistance = visit.support.includes("guided") ? "guided"
        : visit.support.includes("hint") ? "hinted" : visit.misses ? "retried" : "independent";
    const attempt = {
        id: action.id,
        profileId: action.profileId,
        submittedAt: action.submittedAt,
        context: attemptContext(variant, response),
        encounterId: visit.encounterId,
        variantId: variant.id,
        revision: variant.revision,
        target: variant.target,
        band: variant.band,
        response,
        correct,
        assistance,
        support: visit.support,
        access,
    };
    const attempts = [...session.attempts, attempt];
    if (!correct) {
        const retry = { ...visit, misses: visit.misses + 1, notice: "retry" };
        return updateActivity({ ...session, attempts }, retry.activity === "word-picture"
            ? { ...retry, letter: { ...retry.letter, choiceId: undefined } } : retry);
    }
    const outcome = requireId(catalog.outcomes, encounterFor(catalog, visit).outcome);
    const discoveries = session.discoveries.includes(outcome.discovery.id)
        ? session.discoveries : [...session.discoveries, outcome.discovery.id];
    const effects = session.effects.includes(outcome.effect) ? session.effects : [...session.effects, outcome.effect];
    const completion = { id: `completion-${attempt.id}`, attemptId: attempt.id, outcomeId: outcome.id };
    return {
        ...session,
        attempts,
        discoveries,
        effects,
        completions: [...session.completions, completion],
        screen: { kind: "result", outcomeId: outcome.id, attempt },
    };
}
export function reduce(catalog, session, action) {
    const screen = session.screen;
    if (action.type === "map")
        return { ...session, screen: { kind: "map" } };
    if (action.type === "arrive" && screen.kind === "map") {
        const place = requireId(catalog.places, session.placeId);
        if (walkRoute(place, session.landmarkId, action.landmarkId) === null)
            return session;
        const landmark = requireId(place.landmarks, action.landmarkId);
        if (landmark.destination) {
            const { place, landmark: stop } = landmark.destination;
            return { ...session, placeId: place, landmarkId: stop };
        }
        const arrived = { ...session, landmarkId: landmark.id };
        if (!landmark.encounter)
            return arrived;
        const encounter = requireId(catalog.encounters, landmark.encounter);
        const variantId = action.variantId && encounter.variants?.includes(action.variantId)
            ? action.variantId : encounter.variant;
        return { ...arrived, screen: { kind: "request", visit: {
                    encounterId: encounter.id, variantId, directionsHeard: false,
                } } };
    }
    if (action.type === "journal" && (screen.kind === "map" || screen.kind === "result")) {
        return { ...session, screen: { kind: "journal" } };
    }
    if (action.type === "listen" && screen.kind === "request") {
        return { ...session, screen: { kind: "request", visit: { ...screen.visit, directionsHeard: true } } };
    }
    if (action.type === "listen" && screen.kind === "activity") {
        const { visit } = screen;
        const variant = variantFor(catalog, visit);
        if (visit.activity === "word-picture" && variant.activity === "word-picture" && variant.mode === "rhyme") {
            return updateActivity(session, { ...visit, notice: undefined, letter: { ...visit.letter, targetHeard: true } });
        }
        return updateActivity(session, { ...visit, directionsHeard: true });
    }
    if (action.type === "start" && screen.kind === "request") {
        const { visit } = screen;
        const variant = variantFor(catalog, visit);
        const round = { ...visit, hintOpen: false, support: [], misses: 0 };
        if (variant.activity === "number-path") {
            return updateActivity(session, { ...round, activity: variant.activity, numberPath: startNumberPath(variant) });
        }
        const last = [...session.attempts].reverse().find((attempt) => attempt.encounterId === visit.encounterId && "choiceId" in attempt.response)?.response;
        const lastAnswerIndex = last && "choiceId" in last ? last.answerIndex : undefined;
        return updateActivity(session, {
            ...round, activity: variant.activity, letter: startLetterRound(variant, lastAnswerIndex),
        });
    }
    if (screen.kind !== "activity")
        return session;
    const visit = screen.visit;
    switch (action.type) {
        case "move": {
            const variant = variantFor(catalog, visit);
            if (visit.activity !== "number-path" || variant.activity !== "number-path" ||
                visit.numberPath.position === action.destination)
                return session;
            const path = stepNumberPath(variant, visit.numberPath, action.destination);
            return updateActivity(session, path ? { ...visit, numberPath: path, notice: undefined } : { ...visit, notice: "next" });
        }
        case "picture": {
            if (visit.activity !== "word-picture")
                return session;
            const letter = selectPicture(visit.letter, action.choiceId);
            return letter === visit.letter ? session : updateActivity(session, { ...visit, letter, notice: undefined });
        }
        case "hint":
            return updateActivity(session, { ...visit, hintOpen: !visit.hintOpen,
                support: visit.support.includes("hint") ? visit.support : [...visit.support, "hint"], notice: undefined });
        case "guide": {
            if (!visit.hintOpen && visit.misses < 2)
                return session;
            const guided = { ...visit, hintOpen: true,
                support: visit.support.includes("guided") ? visit.support : [...visit.support, "guided"],
                notice: undefined };
            return updateActivity(session, guided.activity === "word-picture"
                ? { ...guided, letter: { ...guided.letter, targetHeard: true } } : guided);
        }
        case "submit":
            return submit(catalog, session, visit, action);
        default:
            return session;
    }
}
