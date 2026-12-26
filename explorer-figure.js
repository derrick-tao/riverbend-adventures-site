export const figureSheet = { width: 128, height: 160, columns: 4, rows: 2, baseline: 156, maxBytes: 200_000 };
const mapWidthsPerSecond = .26;
export function walkTimeline(start, waypoints, map) {
    let distance = 0;
    const stops = [{ ...start, distance }];
    for (const point of waypoints) {
        const previous = stops[stops.length - 1];
        const segment = Math.hypot((point.x - previous.x) * map.width, (point.y - previous.y) * map.height) / 100;
        if (!segment)
            continue;
        distance += segment;
        stops.push({ ...point, distance });
    }
    return {
        duration: map.width ? distance / (map.width * mapWidthsPerSecond) * 1000 : 0,
        route: stops.map(({ x, y, distance: traveled }) => ({ x, y, offset: distance ? traveled / distance : 0 })),
    };
}
export function framePosition(frame) {
    const { columns, rows } = figureSheet;
    return `${frame % columns * 100 / (columns - 1)}% ${Math.floor(frame / columns) * 100 / (rows - 1)}%`;
}
export function facingBetween(from, to, map, previous) {
    const dx = (to.x - from.x) * map.width;
    const dy = (to.y - from.y) * map.height;
    if (Math.abs(dx) <= Math.abs(dy) / 5)
        return previous;
    return dx < 0 ? "left" : "right";
}
export async function playFigureWalk(explorer, animation, route, map, initialFacing, frames) {
    let facing = initialFacing;
    const segments = route.slice(1).map((point, index) => {
        facing = facingBetween(route[index], point, map, facing);
        return { end: point.offset, facing };
    });
    const paint = () => {
        const progress = animation.effect?.getComputedTiming().progress ?? 0;
        explorer.dataset.facing = segments.find(({ end }) => progress < end)?.facing ?? facing;
        const elapsed = typeof animation.currentTime === "number" ? animation.currentTime : 0;
        explorer.style.setProperty("--frame-position", framePosition(1 + Math.floor(elapsed / 90) % frames));
        request = requestAnimationFrame(paint);
    };
    let request = 0;
    paint();
    try {
        await animation.finished;
        return facing;
    }
    catch {
        return explorer.dataset.facing === "left" ? "left" : "right";
    }
    finally {
        cancelAnimationFrame(request);
        explorer.style.removeProperty("--frame-position");
    }
}
export function parkFigure(map, explorer) {
    const stop = explorer.parentElement;
    const label = stop?.querySelector(".pin");
    if (!stop || !label)
        return;
    const bounds = map.getBoundingClientRect();
    const { width, height } = explorer.getBoundingClientRect();
    const own = label.getBoundingClientRect();
    const others = Array.from(map.querySelectorAll(".pin")).filter(pin => pin !== label)
        .map(pin => pin.getBoundingClientRect());
    const preferred = bounds.width < 540 ? "below" : label.dataset.value === "village-path" ? "right" : "left";
    const sides = [preferred, ...["below", "left", "right", "above"].filter(side => side !== preferred)];
    const clearance = 6.25; // Room for CSS subpixel rounding at the minimum gap.
    const clamp = (value, min, max) => Math.min(Math.max(value, min), max);
    for (const side of sides) {
        const sideBySide = side === "left" || side === "right";
        const middleX = (own.left + own.right - width) / 2;
        const middleY = (own.top + own.bottom - height) / 2;
        const target = sideBySide ? middleY : middleX;
        const offsets = (sideBySide ? [
            clamp(middleY, bounds.top, bounds.bottom - height),
            ...others.flatMap(rect => [rect.top - height - clearance, rect.bottom + clearance]),
        ] : [
            clamp(middleX, bounds.left, bounds.right - width),
            ...others.flatMap(rect => [rect.left - width - clearance, rect.right + clearance]),
        ]).sort((a, b) => Math.abs(a - target) - Math.abs(b - target));
        for (const gap of [10, clearance, 15.75]) {
            for (const offset of offsets) {
                const x = sideBySide ? (side === "left" ? own.left - width - gap : own.right + gap) : offset;
                const y = sideBySide ? offset : (side === "above" ? own.top - height - gap : own.bottom + gap);
                // Remain beside this label even when aligning around a neighboring pin.
                if (x > own.right + 15.75 || x + width < own.left - 15.75 ||
                    y > own.bottom + 15.75 || y + height < own.top - 15.75)
                    continue;
                if (x < bounds.left || y < bounds.top || x + width > bounds.right || y + height > bounds.bottom)
                    continue;
                if (others.some(rect => Math.max(x - rect.right, rect.left - x - width, y - rect.bottom, rect.top - y - height) < clearance - .01))
                    continue;
                const origin = stop.getBoundingClientRect();
                explorer.style.setProperty("--park-x", `${x - origin.left}px`);
                explorer.style.setProperty("--park-y", `${y - origin.top}px`);
                return;
            }
        }
    }
    explorer.style.removeProperty("--park-x");
    explorer.style.removeProperty("--park-y");
}
