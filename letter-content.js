const pictureFiles = ["mop", "lamp", "map", "frog", "flag", "ship", "shell", "fish", "duck", "truck", "drum"];
const draftPictureFiles = ["mat", "kite", "train", "raincoat", "lunchbox"];
const pictureAssets = (files) => Object.fromEntries(files.map((picture) => [
    `letter-picture-${picture}`, { kind: "image", file: `${picture}.jpg`, revision: 1 },
]));
export const letterAssets = {
    ...pictureAssets(pictureFiles),
    "messenger-request": { kind: "audio", file: "noteRequest.m4a", revision: 1 },
    "messenger-directions": { kind: "audio", file: "noteDirections.m4a", revision: 1 },
    "messenger-rhyme-log": { kind: "audio", file: "rhymeLog.m4a", revision: 1 },
    "messenger-guide-map": { kind: "audio", file: "guideMap.m4a", revision: 1 },
    "messenger-guide-flag": { kind: "audio", file: "guideFlag.m4a", revision: 1 },
    "messenger-guide-rhyme": { kind: "audio", file: "guideRhyme.m4a", revision: 1 },
    "messenger-guide-ship": { kind: "audio", file: "guideShip.m4a", revision: 1 },
    "messenger-guide-truck": { kind: "audio", file: "guideTruck.m4a", revision: 1 },
};
// Authored relationships for the recorded listening prompts.
export const rhymeAnswers = { log: "frog" };
const decodingPrompt = { text: "Read the word. Pick the picture that matches.", audio: "messenger-directions" };
export const pictureBank = [...pictureFiles, ...draftPictureFiles].map(id => ({
    id, label: id, image: `letter-picture-${id}`,
}));
function pictures(...items) {
    return items.map(id => ({ ...pictureBank.find(choice => choice.id === id) }));
}
export const letterVariants = [
    {
        id: "note-k-map", revision: 1, label: "Three sounds · map", band: "K", target: "R1",
        activity: "word-picture", mode: "decode", word: "map", parts: ["m", "a", "p"],
        choices: pictures("mop", "lamp", "map"), answer: "map",
        prompt: decodingPrompt, guideAudio: "messenger-guide-map",
    },
    {
        id: "note-k-flag", revision: 1, label: "Blend challenge · flag", band: "K", target: "R1",
        activity: "word-picture", mode: "decode", word: "flag", parts: ["f", "l", "a", "g"],
        choices: pictures("frog", "flag", "lamp"), answer: "flag",
        prompt: decodingPrompt, guideAudio: "messenger-guide-flag",
    },
    {
        id: "note-k-rhyme", revision: 1, label: "Spoken rhyme warm-up", band: "K", target: "spoken-rhyme",
        activity: "word-picture", mode: "rhyme", word: "log",
        choices: pictures("frog", "lamp", "map"), answer: "frog",
        prompt: { text: "Which picture rhymes with the word you hear?", audio: "messenger-rhyme-log" },
        guideAudio: "messenger-guide-rhyme",
    },
    {
        id: "note-g-ship", revision: 1, label: "Digraph · ship", band: "G1", target: "R1",
        activity: "word-picture", mode: "decode", word: "ship", parts: ["sh", "i", "p"],
        choices: pictures("ship", "shell", "fish"), answer: "ship",
        prompt: decodingPrompt, guideAudio: "messenger-guide-ship",
    },
    {
        id: "note-g-truck", revision: 1, label: "Blend + digraph · truck", band: "G1", target: "R1",
        activity: "word-picture", mode: "decode", word: "truck", parts: ["t", "r", "u", "ck"],
        choices: pictures("duck", "truck", "drum"), answer: "truck",
        prompt: decodingPrompt, guideAudio: "messenger-guide-truck",
    },
];
export const letterEncounter = {
    id: "deliver-letter",
    activity: "word-picture",
    title: "Deliver the Letter",
    resident: { name: "The messenger", portrait: "rabbit-explorer" },
    request: {
        text: "This letter has a word on it. Can you find the picture that matches?",
        audio: "messenger-request",
    },
    variant: "note-k-map",
    variants: letterVariants.map(({ id }) => id),
    outcome: "letter-delivered",
};
export const letterOutcome = {
    id: "letter-delivered",
    title: "Letter delivered!",
    message: "The letter is by the door.",
    effect: "letter-at-door",
    discovery: { id: "letter-delivered", name: "Letter delivered" },
};
export const letterEffect = {
    id: "letter-at-door",
    place: "riverbend-village",
    anchor: "letter-door",
    label: "Letter by the door",
    illustration: "letter",
    quantity: 1,
};
function draftWord(id, band, label, word, parts, options) {
    return {
        id, revision: 1, label, band, target: "R1",
        activity: "word-picture", mode: "decode", draft: true,
        word, parts, choices: pictures(...options), answer: word,
        prompt: decodingPrompt,
    };
}
const letterDrafts = [
    draftWord("note-k-mop", "K", "Three sounds · mop", "mop", ["m", "o", "p"], ["map", "mop", "mat"]),
    draftWord("note-k-mat", "K", "Three sounds · mat", "mat", ["m", "a", "t"], ["mat", "mop", "map"]),
    draftWord("note-g-fish", "G1", "Ending digraph · fish", "fish", ["f", "i", "sh"], ["fish", "ship", "shell"]),
    draftWord("note-g-shell", "G1", "Starting digraph · shell", "shell", ["sh", "e", "ll"], ["ship", "shell", "fish"]),
    draftWord("note-g-drum", "G1", "Starting blend · drum", "drum", ["d", "r", "u", "m"], ["truck", "duck", "drum"]),
    draftWord("note-g2-kite", "G2", "Silent e · kite", "kite", ["k", "ite"], ["lunchbox", "kite", "train"]),
    draftWord("note-g2-train", "G2", "Vowel team · train", "train", ["tr", "ai", "n"], ["kite", "truck", "train"]),
    draftWord("note-g2-raincoat", "G2", "Two syllables with vowel teams · raincoat", "raincoat", ["rain", "coat"], ["raincoat", "train", "lunchbox"]),
    draftWord("note-g2-lunchbox", "G2", "Two syllables · lunchbox", "lunchbox", ["lunch", "box"], ["raincoat", "lunchbox", "kite"]),
];
export function expandLetter(catalog) {
    return {
        ...catalog,
        draft: true,
        assets: { ...catalog.assets, ...pictureAssets(draftPictureFiles) },
        variants: [...catalog.variants, ...letterDrafts],
        encounters: catalog.encounters.map((encounter) => encounter.id === letterEncounter.id
            ? { ...encounter, variants: [...(encounter.variants ?? [encounter.variant]), ...letterDrafts.map(({ id }) => id)] }
            : encounter),
    };
}
