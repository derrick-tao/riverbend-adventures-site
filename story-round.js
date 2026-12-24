export function startStory() { return { page: 0, narrated: false }; }
export function turnPage(variant, round, offset) {
    return { ...round, page: Math.max(0, Math.min(variant.pages.length - 1, round.page + offset)) };
}
export function chooseStory(variant, round, choiceId) {
    return variant.choices.some(choice => choice.id === choiceId) ? { ...round, choiceId: round.choiceId === choiceId ? undefined : choiceId } : round;
}
export function submitStory(variant, round) {
    if (!round.choiceId)
        return null;
    const correct = round.choiceId === variant.answer;
    return { correct, round: correct ? round : { ...round, choiceId: undefined } };
}
