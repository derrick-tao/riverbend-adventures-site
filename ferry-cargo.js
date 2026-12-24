export function cargoTotal({ tens, ones }) {
    return tens * 10 + ones;
}
function bundles(total) {
    return { tens: Math.floor(total / 10), ones: total % 10 };
}
export function startGroupedFerry(variant) {
    return { stages: [], cargo: bundles(variant.start) };
}
export function editCargo(round, unit, delta) {
    if (!["tens", "ones"].includes(unit) || ![1, -1].includes(delta))
        return round;
    const cargo = { ...round.cargo, [unit]: round.cargo[unit] + delta };
    return cargo[unit] < 0 || cargoTotal(cargo) > 99 ? round : { ...round, cargo };
}
export function tradeCargo(round, unit) {
    const { tens, ones } = round.cargo;
    if (unit === "tens" && ones >= 10)
        return { ...round, cargo: { tens: tens + 1, ones: ones - 10 } };
    if (unit === "ones" && tens > 0)
        return { ...round, cargo: { tens: tens - 1, ones: ones + 10 } };
    return round;
}
export function groupedStageTarget(variant, index) {
    return variant.stages.slice(0, index + 1).reduce((total, { change }) => total + change, variant.start);
}
export function acceptCargo(round) {
    return { stages: [...round.stages, round.cargo], cargo: bundles(cargoTotal(round.cargo)) };
}
