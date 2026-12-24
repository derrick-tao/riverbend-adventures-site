export function startLetterRound(variant, lastAnswerIndex) {
    const order = variant.choices.map(({ id }) => id);
    // Keep retry order in the visit. On replay, move the answer to the explorer's next position.
    if (lastAnswerIndex === undefined)
        return { order, targetHeard: false };
    const nextIndex = (lastAnswerIndex + 1) % order.length;
    const offset = (order.indexOf(variant.answer) - nextIndex + order.length) % order.length;
    return { order: [...order.slice(offset), ...order.slice(0, offset)], targetHeard: false };
}
export function selectPicture(round, choiceId) {
    if (!round.order.includes(choiceId))
        return round;
    return { ...round, choiceId: round.choiceId === choiceId ? undefined : choiceId };
}
export function letterResponse(variant, round) {
    if (!round.choiceId)
        return undefined;
    return { choiceId: round.choiceId, order: round.order, answerIndex: round.order.indexOf(variant.answer) };
}
