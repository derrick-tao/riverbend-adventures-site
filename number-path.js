export function startNumberPath(variant) {
    if (variant.unknown === "start")
        return { hops: [] };
    const path = { position: variant.start, hops: [] };
    return variant.unknown ? { ...path, start: variant.start } : path;
}
export function stepNumberPath(variant, path, destination) {
    if (!Number.isSafeInteger(destination) || destination < variant.minimum || destination > variant.maximum)
        return null;
    if (path.position === undefined)
        return { start: destination, position: destination, hops: [] };
    const previous = path.hops.length === 1 ? path.start ?? variant.start : path.hops.at(-2);
    if (destination === previous) {
        return { ...path, position: destination, hops: path.hops.slice(0, -1) };
    }
    if (destination - path.position === Math.sign(variant.change)) {
        return { ...path, position: destination, hops: [...path.hops, destination] };
    }
    return null;
}
export function numberPathIsCorrect(variant, path) {
    return (path.start ?? variant.start) === variant.start &&
        path.position === variant.start + variant.change && path.hops.length === Math.abs(variant.change);
}
export function nextGuidedStep(variant, path) {
    if (path.position === undefined)
        return variant.start;
    const distance = path.hops.length - Math.abs(variant.change);
    if (distance < 0)
        return path.position + Math.sign(variant.change);
    if (distance > 0)
        return path.hops.at(-2) ?? path.start ?? variant.start;
    return undefined;
}
