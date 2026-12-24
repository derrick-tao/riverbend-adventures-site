import { ferryAssets, ferryVariants } from "./ferry-data.js";
import { letterAssets, letterEffect, letterEncounter, letterOutcome, letterVariants } from "./letter-content.js";
export const catalog = {
    schemaVersion: 1,
    revision: 4,
    start: { place: "riverbend-village", landmark: "home" },
    explorer: "fox-explorer",
    assets: {
        ...letterAssets,
        "village-painting": { kind: "image", file: "village.jpg", revision: 1 },
        "fox-explorer": { kind: "image", file: "fox.jpg", revision: 1 },
        "rabbit-explorer": { kind: "image", file: "messenger.jpg", revision: 1 },
        ...ferryAssets,
    },
    places: [{
            id: "riverbend-village",
            artwork: "village-painting",
            anchors: {
                "home-path": { x: 44, y: 82 },
                "dock-path": { x: 74, y: 41 },
                "dock-touch": { x: 82, y: 36 },
                "boat-cargo": { x: 91, y: 32 },
                "letter-path": { x: 48, y: 49 },
                "letter-touch": { x: 40, y: 47 },
                "letter-door": { x: 45.7, y: 45 },
            },
            landmarks: [
                { id: "home", label: "Home", anchor: "home-path" },
                { id: "ferry-dock", label: "Ferry Dock", anchor: "dock-path", touchAnchor: "dock-touch", encounter: "prepare-ferry" },
                { id: "village-path", label: "Village Path", anchor: "letter-path", touchAnchor: "letter-touch", icon: "letter", encounter: letterEncounter.id },
            ],
            routes: [{
                    from: "home",
                    to: "ferry-dock",
                    via: [{ x: 52, y: 66 }, { x: 64, y: 50 }],
                }, {
                    from: "home", to: "village-path", via: [{ x: 48, y: 68 }],
                }, {
                    from: "ferry-dock", to: "village-path", via: [{ x: 64, y: 50 }, { x: 56, y: 54 }],
                }],
        }],
    variants: [...ferryVariants, ...letterVariants],
    encounters: [letterEncounter, {
            id: "prepare-ferry",
            title: "Prepare the Ferry",
            resident: { name: "Moss", portrait: "moss-portrait" },
            request: { text: "Can you help get the boat ready?", audio: "moss-ferry-request" },
            variant: "ferry-k-add",
            variants: ferryVariants.map(({ id }) => id),
            outcome: "boat-prepared",
        }],
    effects: [letterEffect, {
            id: "boat-loaded",
            place: "riverbend-village",
            anchor: "boat-cargo",
            label: "Boxes loaded at Ferry Dock",
            illustration: "box",
            quantity: 3,
        }],
    outcomes: [letterOutcome, {
            id: "boat-prepared",
            title: "The boat is ready!",
            message: "Moss has what he needs.",
            effect: "boat-loaded",
            discovery: { id: "boat-ready", name: "Boat ready" },
        }],
};
