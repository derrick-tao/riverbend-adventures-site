import { acceptCargo, cargoTotal, editCargo, groupedStageTarget, startGroupedFerry, tradeCargo } from "./ferry-cargo.js";
import { numberPathIsCorrect, startNumberPath, stepNumberPath } from "./number-path.js";
import { letterResponse, selectPicture, startLetterRound } from "./letter-round.js";
import { marketCorrect, moveMarket, startMarket } from "./market-round.js";
import { chooseStory, showStoryQuestions, startStory, storyQuestionAt, submitStory, turnPage } from "./story-round.js";
import { signChoiceLabel, signSubmission, startSign, stepSign } from "./sign.js";
import { markerLabel } from "./trail.js";
import { exampleKey, selectChallenge } from "./adaptation.js";
import { clubChallenge, clubEncounters } from "./explorer-club.js";
import { awardVillageCelebration, villageReadinessPolicy } from "./readiness.js";
import { dockBoxes, picnicAvailable, picnicContributionReady, picnicMemoryReady, picnicSurprise, picnicEncounter, picnicDeliveries } from "./lantern-picnic.js";
import { reduceMathPractice } from "./math-practice-session.js";
export function startSession(catalog, startingBand) {
    return {
        ...(startingBand && { startingBand }),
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
    const queue = [{ stop: from, points: [] }];
    const visited = new Set([from]);
    for (const { stop, points } of queue) {
        for (const route of place.routes) {
            const forward = route.from === stop;
            if (!forward && route.to !== stop)
                continue;
            const next = forward ? route.to : route.from;
            if (visited.has(next))
                continue;
            const landmark = requireId(place.landmarks, next);
            const via = [...(route.via ?? [])];
            if (!forward)
                via.reverse();
            const path = [...points, ...via, place.anchors[landmark.anchor]];
            if (next === to)
                return path;
            if (landmark.destination)
                continue;
            visited.add(next);
            queue.push({ stop: next, points: path });
        }
    }
    return null;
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
export function attemptContext(variant, response, question) {
    const choices = variant.activity === "story-detail" ? storyQuestionAt(variant, (question?.number ?? 1) - 1).choices
        : variant.activity === "word-picture" ? variant.choices : undefined;
    return {
        label: variant.label ?? variant.prompt.text,
        activity: variant.activity,
        mode: variant.activity === "market-pack" ? variant.packing
            : variant.activity !== "number-path" ? variant.mode
                : variant.board !== "grouped" && variant.unknown ? variant.unknown + "-unknown" : variant.board,
        choice: choices && "choiceId" in response
            ? choices.find(choice => choice.id === response.choiceId)?.label : variant.activity === "trail-markers" && "choiceId" in response
            ? markerLabel(response.choiceId) : variant.activity === "sign-shapes" && "choiceId" in response
            ? signChoiceLabel(variant, response.choiceId) : undefined,
    };
}
function submit(catalog, session, visit, action) {
    const variant = variantFor(catalog, visit);
    let response;
    let correct;
    let intermediateStop;
    let storyQuestion;
    let nextCargo;
    let nextStory;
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
        const round = visit.numberPath;
        if (variant.board === "grouped" && "stages" in round) {
            correct = cargoTotal(round.cargo) === groupedStageTarget(variant, round.stages.length);
            const recorded = { cargo: round.cargo, stages: [...round.stages, round.cargo] };
            if (recorded.stages.length < variant.stages.length) {
                intermediateStop = { number: recorded.stages.length, total: variant.stages.length };
                if (correct)
                    nextCargo = acceptCargo(round);
            }
            response = recorded;
        }
        else if (variant.board !== "grouped" && !("stages" in round)) {
            if (round.position === undefined)
                return updateActivity(session, { ...visit, notice: "pick" });
            response = round;
            correct = numberPathIsCorrect(variant, round);
        }
        else {
            return session;
        }
    }
    else if (visit.activity === "story-detail" && variant.activity === "story-detail") {
        const result = submitStory(variant, visit.story);
        if (!result || !visit.story.choiceId)
            return updateActivity(session, { ...visit, notice: "pick" });
        response = { choiceId: visit.story.choiceId };
        correct = result.correct;
        nextStory = result.round;
        if (variant.book) {
            storyQuestion = { number: (visit.story.question ?? 0) + 1, total: variant.book.followUps.length + 1 };
        }
        if (visit.story.narrated)
            access.push("narrated-story");
        if (action.readingAccess)
            access.push(action.readingAccess);
    }
    else if (visit.activity === "trail-markers" && variant.activity === "trail-markers") {
        if (!visit.choiceId)
            return updateActivity(session, { ...visit, notice: "pick" });
        response = { choiceId: visit.choiceId };
        correct = visit.choiceId === variant.answer;
    }
    else if (visit.activity === "market-pack" && variant.activity === "market-pack") {
        response = visit.market;
        correct = marketCorrect(variant, visit.market);
    }
    else if (visit.activity === "sign-shapes" && variant.activity === "sign-shapes") {
        const submission = signSubmission(variant, visit.sign);
        if (!submission)
            return updateActivity(session, { ...visit, notice: "pick" });
        ({ response, correct } = submission);
        if (action.readingAccess)
            access.push(action.readingAccess);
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
        ...(visit.source && { source: visit.source }),
        ...(visit.practice && { practice: visit.practice }),
        context: attemptContext(variant, response, storyQuestion),
        encounterId: visit.encounterId,
        variantId: variant.id,
        revision: variant.revision,
        target: variant.target,
        band: variant.band,
        response,
        correct,
        ...(intermediateStop && { intermediateStop }),
        ...(storyQuestion && { storyQuestion }),
        assistance,
        support: visit.support,
        access,
    };
    const attempts = [...session.attempts, attempt];
    if (picnicAvailable(catalog, session.placeId) && picnicEncounter(visit.encounterId) && visit.source !== "welcome") {
        session = { ...session, lastPicnicPractice: { encounterId: visit.encounterId, source: visit.source } };
    }
    if (nextCargo && visit.activity === "number-path") {
        return updateActivity({ ...session, attempts }, { ...visit, numberPath: nextCargo, notice: undefined });
    }
    if (correct && storyQuestion && storyQuestion.number < storyQuestion.total && visit.activity === "story-detail" && nextStory) {
        return updateActivity({ ...session, attempts }, { ...visit, story: nextStory, hintOpen: false, notice: undefined });
    }
    if (visit.source === "welcome" && session.welcome && catalog.welcome) {
        const step = session.welcome.step + 1;
        return {
            ...session, attempts,
            welcome: { revision: catalog.welcome.revision, step,
                status: step === catalog.welcome.probes.length ? "complete" : "in-progress" },
            screen: { kind: "welcome" },
        };
    }
    if (!correct) {
        const retry = { ...visit, misses: visit.misses + 1, notice: "retry" };
        return updateActivity({ ...session, attempts }, retry.activity === "word-picture"
            ? { ...retry, letter: { ...retry.letter, choiceId: undefined } } :
            retry.activity === "trail-markers" ? { ...retry, choiceId: undefined } :
                retry.activity === "story-detail" && nextStory ? { ...retry, story: nextStory } : retry);
    }
    const celebration = awardVillageCelebration(catalog, attempts, session.celebration, villageReadinessPolicy, session.startingBand);
    if (visit.source === "club") {
        return { ...session, attempts, celebration, screen: { kind: "club-result", attempt } };
    }
    const outcome = requireId(catalog.outcomes, encounterFor(catalog, visit).outcome);
    const discoveries = session.discoveries.includes(outcome.discovery.id)
        ? session.discoveries : [...session.discoveries, outcome.discovery.id];
    const effects = session.effects.includes(outcome.effect) ? session.effects : [...session.effects, outcome.effect];
    const completion = { id: `completion-${attempt.id}`, attemptId: attempt.id, outcomeId: outcome.id };
    const progress = { ...session, discoveries, completions: [...session.completions, completion] };
    return {
        ...progress,
        attempts,
        effects,
        ...(picnicAvailable(catalog, session.placeId) && picnicMemoryReady(progress) && !session.picnic?.memory
            ? { picnic: { ...session.picnic, memory: true } } : {}),
        celebration,
        screen: { kind: "result", outcomeId: outcome.id, attempt, followUp: visit.followUp },
    };
}
export function currentWelcome(catalog, progress) {
    return progress.welcome?.revision === catalog.welcome?.revision ? progress.welcome : undefined;
}
function nextWelcomeProbe(catalog, session) {
    const plan = catalog.welcome;
    const current = currentWelcome(catalog, session);
    if (!plan || (current && current.status !== "in-progress"))
        return session;
    const step = current?.step ?? 0;
    const probe = plan.probes[step];
    if (!probe)
        return session;
    const { paused } = current ?? {};
    const started = { ...session, welcome: { revision: plan.revision, status: "in-progress", step } };
    if (paused?.variantRevision === probe.variantRevision && paused.visit.variantId === probe.variantId &&
        paused.visit.encounterId === probe.encounterId) {
        return updateActivity({ ...started, welcome: current }, paused.visit);
    }
    return reduce(catalog, {
        ...started, screen: { kind: "request", visit: {
                encounterId: probe.encounterId, variantId: probe.variantId, directionsHeard: false, source: "welcome",
            } },
    }, { type: "start" });
}
function welcomeAction(catalog, session, action) {
    if (session.startingBand)
        return session;
    const plan = catalog.welcome;
    const current = currentWelcome(catalog, session);
    if (!plan || (current && current.status !== "in-progress"))
        return session;
    const { screen } = session;
    const inProbe = screen.kind === "activity" && screen.visit.source === "welcome";
    const step = current?.step ?? 0;
    if (action.type === "welcome-open" && screen.kind === "map") {
        return current ? nextWelcomeProbe(catalog, session) : { ...session, screen: { kind: "welcome" } };
    }
    if (action.type === "welcome-next" && screen.kind === "welcome")
        return nextWelcomeProbe(catalog, session);
    if (!inProbe && screen.kind !== "welcome")
        return session;
    if (action.type === "welcome-pause") {
        if (!current)
            return { ...session, screen: { kind: "map" } };
        const paused = inProbe ? { visit: screen.visit, variantRevision: variantFor(catalog, screen.visit).revision } : undefined;
        return { ...session, welcome: { revision: plan.revision, status: "in-progress", step, paused },
            screen: { kind: "map" } };
    }
    if (action.type === "welcome-skip") {
        return { ...session, welcome: { revision: plan.revision, status: "skipped", step }, screen: { kind: "map" } };
    }
    return session;
}
export function picnicFollowUp(catalog, session, encounterId, seed) {
    const options = { exposed: session.picnic?.exposed, previousVariantId: session.lastPlayed?.[encounterId] };
    return selectChallenge(catalog, encounterId, session.attempts, seed, session.startingBand, { ...options, fresh: true }) ??
        selectChallenge(catalog, encounterId, session.attempts, seed, session.startingBand, options);
}
function challengeVisit(session, encounterId, variantId, choice, source, followUp) {
    const last = session.lastPicnicPractice;
    const practice = choice && picnicEncounter(encounterId)
        ? !choice.fresh ? "replay"
            : followUp || (last?.encounterId === encounterId && last.source === source) ? "continuation" : undefined
        : undefined;
    return { encounterId, variantId, directionsHeard: false, source, practice, followUp };
}
function picnicRequest(catalog, session, encounterId, seed, options = {}) {
    const choice = options.fresh ? picnicFollowUp(catalog, session, encounterId, seed)
        : selectChallenge(catalog, encounterId, session.attempts, seed, session.startingBand, { variantId: options.variantId, exposed: session.picnic?.exposed, previousVariantId: session.lastPlayed?.[encounterId] });
    const variantId = options.variantId ?? choice?.variant.id;
    if (!variantId)
        return session;
    // The facilitator may explicitly open the spoken-rhyme case, which the R1 selector excludes.
    return { ...session, screen: { kind: "request", visit: challengeVisit(session, encounterId, variantId, choice, undefined, options.followUp) } };
}
export function availablePicnicDelivery(session) {
    const { screen } = session;
    const encounterId = screen.kind === "request" ? screen.visit.encounterId
        : screen.kind === "result" ? screen.attempt.encounterId : undefined;
    return Object.keys(picnicDeliveries).find(delivery => {
        const { from } = picnicDeliveries[delivery];
        return encounterId === from && !session.picnic?.[delivery] && picnicContributionReady(session, from);
    });
}
function exposePicnicCase(session, variant) {
    const key = exampleKey(variant);
    const exposed = session.picnic?.exposed ?? [];
    return exposed.includes(key) ? session : { ...session, picnic: { ...session.picnic, exposed: [...exposed, key] } };
}
function picnicAction(catalog, session, action) {
    const { screen } = session;
    switch (action.type) {
        case "picnic-open":
            if (screen.kind !== "map" && screen.kind !== "journal")
                return session;
            return { ...session, screen: { kind: "picnic", from: screen.kind } };
        case "picnic-memory":
            if ((screen.kind !== "picnic" && screen.kind !== "journal" && screen.kind !== "result" &&
                screen.kind !== "map") || !picnicMemoryReady(session))
                return session;
            return { ...session, picnic: session.picnic?.memory ? session.picnic : { ...session.picnic, memory: true },
                screen: { kind: "picnic-memory", from: screen, page: 0 } };
        case "picnic-next":
            return screen.kind === "picnic-memory" && screen.page === 0
                ? { ...session, screen: { ...screen, page: 1 } } : session;
        case "picnic-skip":
        case "picnic-finish":
            if (screen.kind !== "picnic-memory" || (action.type === "picnic-finish" && screen.page !== 1))
                return session;
            return { ...session, picnic: session.picnic?.sceneSeen ? session.picnic : { ...session.picnic, sceneSeen: true },
                screen: screen.from };
        case "picnic-close":
            return screen.kind === "picnic" ? { ...session, screen: { kind: screen.from } } : session;
        case "delivery-pickup":
            return action.delivery === availablePicnicDelivery(session)
                ? { ...session, picnic: { ...session.picnic, [action.delivery]: "carrying" }, screen: { kind: "map" } } : session;
        case "delivery-accept":
            return screen.kind === "picnic-handoff" && !screen.accepted && session.picnic?.[screen.delivery] === "carrying"
                ? { ...session, picnic: { ...session.picnic, [screen.delivery]: "delivered" }, screen: { ...screen, accepted: true } } : session;
        case "delivery-challenge": {
            if (screen.kind !== "picnic-handoff")
                return session;
            const { to } = picnicDeliveries[screen.delivery];
            return picnicRequest(catalog, session, to, action.seed, {
                variantId: screen.variantId, fresh: !screen.variantId && picnicContributionReady(session, to),
            });
        }
        case "picnic-follow-up":
            if (screen.kind !== "result" || screen.followUp || !picnicEncounter(screen.attempt.encounterId))
                return session;
            return picnicRequest(catalog, session, screen.attempt.encounterId, action.seed, { followUp: true, fresh: true });
        case "surprise-open": {
            if (screen.kind !== "map" && screen.kind !== "result")
                return session;
            const village = requireId(catalog.places, session.placeId);
            const stop = requireId(village.landmarks, session.landmarkId);
            const surprise = picnicSurprise(session, stop.encounter);
            return surprise ? { ...session, screen: { kind: "picnic-surprise", surprise, from: screen, boxes: [], waved: false } } : session;
        }
        case "surprise-box":
            if (screen.kind !== "picnic-surprise" || screen.surprise !== "dock" ||
                !Number.isInteger(action.box) || action.box < 1 || action.box > dockBoxes)
                return session;
            return { ...session, screen: { ...screen, boxes: screen.boxes.includes(action.box)
                        ? screen.boxes.filter(box => box !== action.box) : [...screen.boxes, action.box] } };
        case "surprise-wave":
            return screen.kind === "picnic-surprise" && screen.surprise === "market" && !screen.waved
                ? { ...session, screen: { ...screen, waved: true } } : session;
        case "surprise-close":
            return screen.kind === "picnic-surprise" ? { ...session, screen: screen.from } : session;
    }
}
export function reduce(catalog, session, action) {
    switch (action.type) {
        case "math-open":
        case "math-start":
        case "math-answer":
        case "math-resume":
        case "math-hint":
        case "math-listen":
        case "math-tool":
        case "math-next":
        case "math-leave":
        case "math-choose":
            return reduceMathPractice(catalog, session, action);
    }
    if (action.type === "welcome-open" || action.type === "welcome-next" ||
        action.type === "welcome-pause" || action.type === "welcome-skip") {
        return welcomeAction(catalog, session, action);
    }
    const screen = session.screen;
    const hasPicnic = picnicAvailable(catalog, session.placeId);
    if (hasPicnic) {
        const next = picnicAction(catalog, session, action);
        if (next)
            return next;
    }
    if (action.type === "map")
        return { ...session, screen: { kind: "map" } };
    if (action.type === "club-open" && screen.kind === "map" && clubEncounters(catalog).length) {
        return { ...session, screen: { kind: "club" } };
    }
    if (action.type === "club-back" && (screen.kind === "club-result" ||
        (screen.kind === "activity" && screen.visit.source === "club"))) {
        return { ...session, screen: { kind: "club" } };
    }
    if (action.type === "club-start" && screen.kind === "club") {
        const { encounterId, seed } = action;
        const choice = clubChallenge(catalog, encounterId, session.attempts, seed, session.startingBand, session.picnic?.exposed, session.lastPlayed?.[encounterId]);
        if (!choice)
            return session;
        const visit = challengeVisit(session, encounterId, choice.variant.id, hasPicnic ? choice : undefined, "club");
        return reduce(catalog, { ...session, screen: { kind: "request", visit } }, { type: "start" });
    }
    if (action.type === "arrive" && screen.kind === "map") {
        const place = requireId(catalog.places, session.placeId);
        if (walkRoute(place, session.landmarkId, action.landmarkId) === null)
            return session;
        const landmark = requireId(place.landmarks, action.landmarkId);
        if (landmark.destination) {
            const { place, landmark: stop } = landmark.destination;
            return { ...session, placeId: place, landmarkId: stop, lastPicnicPractice: undefined };
        }
        const arrived = { ...session, landmarkId: landmark.id,
            lastPicnicPractice: session.landmarkId === landmark.id ? session.lastPicnicPractice : undefined };
        if (!landmark.encounter)
            return arrived;
        const encounter = requireId(catalog.encounters, landmark.encounter);
        if (hasPicnic && picnicEncounter(encounter.id)) {
            const variantId = encounter.variants?.includes(action.variantId ?? "") ? action.variantId : undefined;
            const delivery = Object.keys(picnicDeliveries).find(item => picnicDeliveries[item].to === encounter.id && session.picnic?.[item] === "carrying");
            if (delivery)
                return { ...arrived, screen: { kind: "picnic-handoff", delivery, accepted: false, variantId } };
            return picnicRequest(catalog, arrived, encounter.id, action.seed ?? "", { variantId });
        }
        const adapted = catalog.welcome
            ? selectChallenge(catalog, encounter.id, session.attempts, action.seed ?? "", session.startingBand, { previousVariantId: session.lastPlayed?.[encounter.id] }) : undefined;
        const variantId = action.variantId && encounter.variants?.includes(action.variantId)
            ? action.variantId : adapted?.variant.id ?? encounter.variant;
        return { ...arrived, screen: { kind: "request", visit: {
                    encounterId: encounter.id, variantId, directionsHeard: false,
                } } };
    }
    if (action.type === "journal" && (screen.kind === "map" || screen.kind === "result" ||
        screen.kind === "club-result")) {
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
    if (action.type === "ferry-operation" && screen.kind === "request" && screen.visit.encounterId === "prepare-ferry") {
        const { encounterId } = screen.visit;
        const choice = selectChallenge(catalog, encounterId, session.attempts, action.seed, session.startingBand, { operation: action.operation, previousVariantId: session.lastPlayed?.[encounterId], exposed: session.picnic?.exposed });
        if (!choice)
            return session;
        const visit = challengeVisit(session, encounterId, choice.variant.id, hasPicnic ? choice : undefined);
        return reduce(catalog, { ...session, screen: { kind: "request", visit } }, { type: "start" });
    }
    if (action.type === "start" && screen.kind === "request") {
        const { visit } = screen;
        const variant = variantFor(catalog, visit);
        const round = { ...visit, hintOpen: false, support: [], misses: 0 };
        const started = catalog.welcome && visit.source !== "welcome" && session.lastPlayed?.[visit.encounterId] !== variant.id
            ? { ...session, lastPlayed: { ...session.lastPlayed, [visit.encounterId]: variant.id } } : session;
        if (variant.activity === "number-path") {
            return updateActivity(started, { ...round, activity: variant.activity, numberPath: variant.board === "grouped" ? startGroupedFerry(variant) : startNumberPath(variant) });
        }
        if (variant.activity === "story-detail") {
            return updateActivity(started, { ...round, activity: variant.activity, story: startStory() });
        }
        if (variant.activity === "trail-markers") {
            return updateActivity(started, { ...round, activity: variant.activity });
        }
        if (variant.activity === "market-pack") {
            return updateActivity(started, { ...round, activity: variant.activity, market: startMarket(variant) });
        }
        if (variant.activity === "sign-shapes") {
            return updateActivity(started, { ...round, activity: variant.activity, sign: startSign() });
        }
        const last = [...session.attempts].reverse().find((attempt) => attempt.encounterId === visit.encounterId && "choiceId" in attempt.response)?.response;
        const lastAnswerIndex = last && "answerIndex" in last ? last.answerIndex : undefined;
        return updateActivity(started, {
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
                variant.board === "grouped" || "stages" in visit.numberPath ||
                visit.numberPath.position === action.destination)
                return session;
            const path = stepNumberPath(variant, visit.numberPath, action.destination);
            return updateActivity(session, path ? { ...visit, numberPath: path, notice: undefined } : { ...visit, notice: "next" });
        }
        case "ferry-reset-start": {
            const variant = variantFor(catalog, visit);
            if (visit.activity !== "number-path" || variant.activity !== "number-path" ||
                variant.board === "grouped" || variant.unknown !== "start")
                return session;
            return updateActivity(session, { ...visit, numberPath: startNumberPath(variant), notice: undefined });
        }
        case "ferry-cargo":
        case "ferry-trade": {
            if (visit.activity !== "number-path" || !("stages" in visit.numberPath))
                return session;
            const round = action.type === "ferry-cargo" ? editCargo(visit.numberPath, action.unit, action.delta)
                : tradeCargo(visit.numberPath, action.unit);
            return round === visit.numberPath ? session : updateActivity(session, { ...visit, numberPath: round, notice: undefined });
        }
        case "picture": {
            if (visit.activity !== "word-picture")
                return session;
            const letter = selectPicture(visit.letter, action.choiceId);
            return letter === visit.letter ? session : updateActivity(session, { ...visit, letter, notice: undefined });
        }
        case "story-page":
        case "story-read":
        case "story-questions":
        case "story-choice":
        case "story-narration": {
            const variant = variantFor(catalog, visit);
            if (visit.activity !== "story-detail" || variant.activity !== "story-detail")
                return session;
            const story = action.type === "story-page" ? turnPage(variant, visit.story, action.offset) :
                action.type === "story-choice" ? chooseStory(variant, visit.story, action.choiceId) :
                    action.type === "story-questions" ? showStoryQuestions(variant, visit.story) :
                        action.type === "story-read" ? { ...visit.story, answering: false } :
                            variant.pageAudio?.[visit.story.page] ? { ...visit.story, narrated: true } : visit.story;
            if (hasPicnic && action.type === "story-narration" && variant.band !== "K" && story.narrated) {
                session = exposePicnicCase(session, variant);
            }
            return updateActivity(session, { ...visit, story, notice: action.type === "story-choice" ? undefined : visit.notice });
        }
        case "trail-choice": {
            const variant = variantFor(catalog, visit);
            if (visit.activity !== "trail-markers" || variant.activity !== "trail-markers" ||
                !variant.options.some(marker => marker === action.choiceId))
                return session;
            return updateActivity(session, { ...visit, choiceId: action.choiceId, notice: undefined });
        }
        case "market-apple":
        case "market-column": {
            const variant = variantFor(catalog, visit);
            if (visit.activity !== "market-pack" || variant.activity !== "market-pack")
                return session;
            const market = moveMarket(variant, visit.market, action);
            return market === visit.market ? session : updateActivity(session, { ...visit, market, notice: undefined });
        }
        case "sign-piece":
        case "sign-place":
        case "sign-turn":
        case "sign-remove":
        case "sign-choice": {
            const variant = variantFor(catalog, visit);
            if (visit.activity !== "sign-shapes" || variant.activity !== "sign-shapes")
                return session;
            const sign = stepSign(variant, visit.sign, action);
            return sign === visit.sign ? session : updateActivity(session, { ...visit, sign, notice: undefined });
        }
        case "hint":
            return updateActivity(session, { ...visit, hintOpen: !visit.hintOpen,
                support: visit.support.includes("hint") ? visit.support : [...visit.support, "hint"], notice: undefined });
        case "guide": {
            if (!visit.hintOpen && visit.misses < 2)
                return session;
            if (hasPicnic && picnicEncounter(visit.encounterId))
                session = exposePicnicCase(session, variantFor(catalog, visit));
            const guided = { ...visit, hintOpen: true,
                support: visit.support.includes("guided") ? visit.support : [...visit.support, "guided"],
                notice: undefined };
            if (guided.activity === "story-detail" && guided.story.question !== undefined) {
                return updateActivity(session, { ...guided, story: { ...guided.story, guidedQuestion: guided.story.question } });
            }
            return updateActivity(session, guided.activity === "word-picture" && variantFor(catalog, visit).guideAudio
                ? { ...guided, letter: { ...guided.letter, targetHeard: true } } : guided);
        }
        case "submit":
            return submit(catalog, session, visit, action);
        default:
            return session;
    }
}
