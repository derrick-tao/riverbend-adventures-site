export const startSign = () => ({ placements: [], turns: {} });
const pieces = { "triangle-1": "Triangle 1", "triangle-2": "Triangle 2", square: "Square" };
const slots = {
    square: ["Sign space"], diamond: ["Sign space"], wide: ["Left space", "Right space"], tall: ["Top space", "Bottom space"],
};
const corners = ["top left", "top right", "bottom right", "bottom left"];
const polygons = {
    triangle: [[52, 5], [95, 82], [9, 93]],
    house: [[51, 3], [96, 42], [86, 95], [14, 95], [7, 43]],
    pennant: [[16, 15], [77, 6], [96, 38], [83, 80], [17, 97]],
    trapezoid: [[27, 8], [76, 13], [99, 91], [4, 91]],
    hexagon: [[19, 22], [56, 6], [91, 28], [95, 68], [64, 96], [9, 83]],
    shortHexagon: [[6, 38], [39, 11], [75, 11], [96, 53], [78, 85], [25, 87]],
    quadrilateral: [[11, 30], [75, 8], [95, 78], [22, 93]],
};
function shape(id) {
    return { id, vertices: polygons[id] };
}
export function signChoiceLabel(variant, choiceId) {
    if (variant.mode !== "sides")
        return undefined;
    const index = variant.options.findIndex(shape => shape.id === choiceId);
    return index < 0 ? undefined : `Shape ${String.fromCharCode(65 + index)}`;
}
export function stepSign(variant, round, action) {
    if (variant.mode === "sides") {
        return action.type === "sign-choice" && signChoiceLabel(variant, action.value) ? { ...round, choiceId: action.value } : round;
    }
    if (action.type === "sign-piece") {
        const piece = variant.pieces.find(id => id === action.value);
        return piece ? { ...round, selected: piece } : round;
    }
    const piece = round.selected;
    if (!piece)
        return round;
    const placed = round.placements.find(entry => entry.piece === piece);
    const remaining = round.placements.filter(entry => entry.piece !== piece);
    const turn = round.turns[piece] ?? 0;
    switch (action.type) {
        case "sign-turn": {
            if (piece === "square")
                return round;
            const next = (turn + 1) % 4;
            return { ...round, turns: { ...round.turns, [piece]: next },
                placements: placed ? [...remaining, { ...placed, turn: next }] : round.placements };
        }
        case "sign-remove":
            return placed ? { ...round, placements: remaining } : round;
        case "sign-place":
            return slots[variant.layout][action.value]
                ? { ...round, placements: [...remaining, { piece, slot: action.value, turn }] } : round;
        default:
            return round;
    }
}
// A square has four quarter regions formed by its diagonals. Each snapped
// triangle occupies the two quarters incident to its right-angle corner.
const quarters = (piece, turn) => piece === "square" ? 0b1111 : (1 << turn) | (1 << ((turn + 3) % 4));
function fillsBoard(variant, placements) {
    if (placements.length !== variant.pieces.length || new Set(placements.map(p => p.piece)).size !== placements.length)
        return false;
    const occupied = slots[variant.layout].map(() => 0);
    for (const { piece, slot, turn } of placements) {
        if (!variant.pieces.includes(piece) || occupied[slot] === undefined || !corners[turn])
            return false;
        const region = quarters(piece, turn);
        if (occupied[slot] & region)
            return false;
        occupied[slot] |= region;
    }
    return occupied.every(region => region === 0b1111);
}
function eligible(variant, choiceId) {
    return variant.options.find(shape => shape.id === choiceId)?.vertices.length === variant.sides;
}
export function signSubmission(variant, round) {
    if (variant.mode === "sides")
        return round.choiceId
            ? { response: { choiceId: round.choiceId }, correct: eligible(variant, round.choiceId) } : undefined;
    if (round.placements.length !== variant.pieces.length)
        return undefined;
    const placements = [...round.placements].sort((a, b) => a.piece.localeCompare(b.piece));
    return { response: { placements }, correct: fillsBoard(variant, placements) };
}
function guidePlacement(variant) {
    const slot = slots[variant.layout].length - 1;
    return [
        ...(variant.pieces.includes("square") ? [{ piece: "square", slot: 0, turn: 0 }] : []),
        { piece: "triangle-1", slot, turn: 0 },
        { piece: "triangle-2", slot, turn: 2 },
    ];
}
const common = { activity: "sign-shapes", target: "L1", revision: 1 };
const triangles = ["triangle-1", "triangle-2"];
const boards = [...triangles, "square"];
const variants = [
    { ...common, id: "sign-k-square", band: "K", label: "K · Two triangles", mode: "compose", layout: "square", pieces: triangles,
        prompt: { text: "Fit both triangles in the square. Leave no gaps or overlaps." }, hint: "Put the long edges of the triangles together." },
    { ...common, id: "sign-k-diamond", band: "K", label: "K · Square on its point", mode: "compose", layout: "diamond", pieces: triangles,
        prompt: { text: "This square stands on a point. Fit both triangles inside." }, hint: "You can turn the triangles. Try putting their long edges together." },
    { ...common, id: "sign-g1-rectangle", band: "G1", label: "Grade 1 · Wide sign", mode: "compose", layout: "wide", pieces: boards,
        prompt: { text: "Fill the wide sign with the square and both triangles." }, hint: "The square can fit at either end. What fits in the space beside it?" },
    { ...common, id: "sign-g1-tall", band: "G1", label: "Grade 1 · Tall sign", mode: "compose", layout: "tall", pieces: boards,
        prompt: { text: "Fill the tall sign with the square and both triangles." }, hint: "Try the square at the top or bottom. Use the triangles for the other space." },
    { ...common, id: "sign-g2-five-sides", band: "G2", label: "Grade 2 · Five straight sides", mode: "sides", sides: 5,
        options: [shape("trapezoid"), shape("house"), shape("pennant"), shape("hexagon")],
        prompt: { text: "Choose a shape with five straight sides." }, hint: "Start at a corner. Count each edge until you get back to that corner." },
    { ...common, id: "sign-g2-six-sides", band: "G2", label: "Grade 2 · Six straight sides", mode: "sides", sides: 6,
        options: [shape("shortHexagon"), shape("pennant"), shape("quadrilateral"), shape("triangle")],
        prompt: { text: "Choose a shape with six straight sides." }, hint: "Start at a corner. Count each edge until you get back to that corner." },
];
function isConvexSignShape({ id, vertices }) {
    if (!/^[a-z][a-zA-Z]*$/.test(id) || vertices.length < 3 || vertices.length > 7 ||
        !vertices.every(vertex => vertex.length === 2 && vertex.every(n => Number.isInteger(n) && n >= 0 && n <= 100)))
        return false;
    // Every other vertex must lie strictly on the same side of each edge.
    return vertices.every(([x, y], i) => {
        const next = (i + 1) % vertices.length;
        const [right, down] = vertices[next];
        return vertices.every(([testX, testY], j) => j === i || j === next ||
            (right - x) * (testY - y) - (down - y) * (testX - x) > 0);
    });
}
export function validateSign(variant) {
    const invalid = () => { throw new Error(`Invalid sign problem: ${variant.id}`); };
    if (variant.target !== "L1" || !variant.hint?.trim())
        invalid();
    if (variant.mode === "sides") {
        if (variant.band !== "G2" || ![5, 6].includes(variant.sides) || variant.options.length < 3 || variant.options.length > 4 ||
            new Set(variant.options.map(shape => shape.id)).size !== variant.options.length ||
            !variant.options.every(isConvexSignShape) ||
            !variant.options.some(shape => eligible(variant, shape.id)) ||
            variant.options.every(shape => eligible(variant, shape.id)))
            invalid();
    }
    else if (variant.mode !== "compose" || !Object.hasOwn(slots, variant.layout) ||
        (variant.band !== "K" && variant.band !== "G1") ||
        slots[variant.layout].length !== (variant.band === "K" ? 1 : 2) ||
        !fillsBoard(variant, guidePlacement(variant)))
        invalid();
}
const encounter = {
    activity: "sign-shapes", id: "repair-village-sign", title: "Repair the Village Sign",
    resident: { name: "Tansy", portrait: "rabbit-explorer" },
    request: { text: "The village sign needs fixing. Can you help me in the workshop?" },
    variant: variants[0].id, variants: variants.map(({ id }) => id), outcome: "sign-repaired",
};
const effect = {
    id: "village-sign-fixed", place: "riverbend-village", anchor: "workshop-sign",
    label: "Village sign repaired", illustration: "signpost", quantity: 1,
};
const outcome = {
    id: "sign-repaired", title: "The sign is ready!", message: "Tansy put the new sign beside the workshop.",
    effect: effect.id, discovery: { id: "workshop-discovery", name: "Village sign repaired" },
};
export function applySignExpansion(catalog) {
    return {
        ...catalog, draft: true,
        places: catalog.places.map(place => place.id !== "riverbend-village" ? place : {
            ...place, anchors: { ...place.anchors, "workshop-door": { x: 72, y: 67 },
                "workshop-touch": { x: 80, y: 70 }, "workshop-sign": { x: 87, y: 58 } },
            landmarks: [...place.landmarks, { id: "workshop", label: "Workshop", anchor: "workshop-door",
                    touchAnchor: "workshop-touch", icon: "signpost", encounter: encounter.id }],
            routes: [...place.routes, ...place.landmarks.filter(pin => !pin.destination).map(({ id, anchor }) => ({
                    from: id, to: "workshop", via: [{ x: place.anchors[anchor].x, y: 66 }, { x: 65, y: 68 }],
                }))],
        }),
        variants: [...catalog.variants, ...variants],
        encounters: [...catalog.encounters, encounter],
        effects: [...catalog.effects, effect],
        outcomes: [...catalog.outcomes, outcome],
    };
}
export function signDescription(variant) {
    const support = { hint: variant.hint, retry: variant.mode === "compose" ? "Look for gaps or overlapping pieces." : "Count the straight sides and try again." };
    if (variant.mode === "compose")
        return {
            ...support, cue: variant.layout + " sign outline", options: variant.pieces.map(piece => pieces[piece]),
            accepted: "Every snapped construction that covers the target with no gaps or overlap, including swaps and mirrored diagonals.",
            guide: "Show a dashed model the child can build or compare with.",
        };
    return {
        ...support, cue: `${variant.sides} straight sides`,
        options: variant.options.map(shape => `${signChoiceLabel(variant, shape.id)} · ${shape.vertices.length} straight sides · vertices ${JSON.stringify(shape.vertices)}`),
        accepted: variant.options.filter(shape => eligible(variant, shape.id)).map(shape => signChoiceLabel(variant, shape.id)).join(" or "),
        guide: "Highlight every shape that has the requested number of sides.",
    };
}
function pieceArt(piece, turn, ghost = false) {
    return `<span aria-hidden="true" class="sign-piece ${piece === "square" ? "sign-square" : "sign-triangle"}${ghost ? " sign-ghost" : ""}" style="--turn:${turn * 90}deg"></span>`;
}
export function signBoard(variant, round, guided) {
    if (variant.mode === "sides")
        return `<div role="group" aria-label="Sign shapes" class="sign-choices">
    ${variant.options.map(shape => {
            const label = signChoiceLabel(variant, shape.id);
            const { id, vertices } = shape;
            const polygon = vertices.map(([x, y]) => `${x}% ${y}%`).join(", ");
            return `<button class="button sign-choice${guided && eligible(variant, shape.id) ? " guided" : ""}"
        data-action="sign-choice" data-value="${id}" aria-pressed="${round.choiceId === id}" aria-describedby="sign-sides-${id}">
        <span aria-hidden="true" class="sign-choice-art" style="--outline:polygon(${polygon})"></span>${label}</button>
        <span class="sr-only" id="sign-sides-${id}">This shape has ${vertices.length} straight sides.</span>`;
        }).join("")}</div>`;
    const model = guided ? guidePlacement(variant) : [];
    const directions = variant.layout === "diamond" ? ["top", "right", "bottom", "left"] : corners;
    const placementLabel = ({ piece, turn }) => piece === "square" ? pieces[piece] : `${pieces[piece]}, right angle at ${directions[turn]}`;
    return `<div class="sign-workbench">
    <div class="sign-layout sign-${variant.layout}-layout" role="group" aria-label="Sign outline">
      ${slots[variant.layout].map((slot, index) => {
        const here = round.placements.filter(item => item.slot === index);
        const guide = model.filter(item => item.slot === index);
        const description = here.map(placementLabel).join("; ") || "empty";
        const example = guide.length ? `. Model: ${guide.map(placementLabel).join("; ")}` : "";
        return `<button class="sign-slot" data-action="sign-place" data-value="${index}"
          aria-label="${slot}, ${description}${example}">
          ${guide.map(p => pieceArt(p.piece, p.turn, true)).join("")}
          ${here.map(p => pieceArt(p.piece, p.turn)).join("")}
        </button>`;
    }).join("")}
    </div>
    <div class="sign-controls">
      <div class="sign-pieces" role="group" aria-label="Wooden pieces">
        ${variant.pieces.map(piece => {
        const current = round.placements.find(p => p.piece === piece);
        const turn = round.turns[piece] ?? 0;
        return `<button class="button sign-tool-piece" data-action="sign-piece" data-value="${piece}"
            aria-label="${placementLabel({ piece, turn })}, ${current ? slots[variant.layout][current.slot] : "in tray"}" aria-pressed="${round.selected === piece}">
            <span class="sign-swatch${variant.layout === "diamond" ? " sign-swatch-diamond" : ""}">${pieceArt(piece, turn)}</span>${pieces[piece]}
          </button>`;
    }).join("")}
      </div>
      <div class="sign-tools">
        <button class="button" data-action="sign-turn" aria-disabled="${!round.selected || round.selected === "square"}">Turn piece</button>
        <button class="button" data-action="sign-remove" aria-disabled="${!round.placements.some(p => p.piece === round.selected)}">Take off</button>
      </div>
    </div>
  </div>`;
}
export function signStatus(variant, round) {
    if (variant.mode === "sides")
        return round.choiceId ? `Selected ${signChoiceLabel(variant, round.choiceId)}.` : "Choose a shape.";
    const piece = round.selected;
    if (!piece)
        return "Choose a wooden piece.";
    const placed = round.placements.find(entry => entry.piece === piece);
    const directions = variant.layout === "diamond" ? ["top", "right", "bottom", "left"] : corners;
    const orientation = piece === "square" ? "" : ` Right angle at ${directions[round.turns[piece] ?? 0]}.`;
    return `${pieces[piece]} selected.${orientation} ${placed ? `${slots[variant.layout][placed.slot]}.` : "Choose where to place it."}`;
}
