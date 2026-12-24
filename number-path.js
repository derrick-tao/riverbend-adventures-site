export function startNumberPath(variant) {
    return { position: variant.start, hops: [] };
}
export function stepNumberPath(variant, path, destination) {
    const previous = path.hops.length === 1 ? variant.start : path.hops.at(-2);
    if (destination === previous) {
        return { position: destination, hops: path.hops.slice(0, -1) };
    }
    if (destination >= variant.minimum && destination <= variant.maximum &&
        destination - path.position === Math.sign(variant.change)) {
        return { position: destination, hops: [...path.hops, destination] };
    }
    return null;
}
export function numberPathIsCorrect(variant, path) {
    return path.position === variant.start + variant.change && path.hops.length === Math.abs(variant.change);
}
export function nextGuidedStep(variant, path) {
    const distance = path.hops.length - Math.abs(variant.change);
    if (distance < 0)
        return path.position + Math.sign(variant.change);
    if (distance > 0)
        return path.hops.at(-2) ?? variant.start;
    return undefined;
}
