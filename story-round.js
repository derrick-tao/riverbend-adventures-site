export function startStory() { return { page: 0, narrated: false }; }
export function storyQuestionAt(variant, index = 0) {
    return variant.book?.followUps[index - 1] ?? variant;
}
export function turnPage(variant, round, offset) {
    return { ...round, page: Math.max(0, Math.min(variant.pages.length - 1, round.page + offset)) };
}
export function showStoryQuestions(variant, round) {
    if (!variant.book || (round.question === undefined && round.page !== variant.pages.length - 1))
        return round;
    return { ...round, answering: true, question: round.question ?? 0 };
}
export function chooseStory(variant, round, choiceId) {
    if (variant.book && !round.answering)
        return round;
    return storyQuestionAt(variant, round.question).choices.some(choice => choice.id === choiceId)
        ? { ...round, choiceId: round.choiceId === choiceId ? undefined : choiceId } : round;
}
export function submitStory(variant, round) {
    if (!round.choiceId || (variant.book && !round.answering))
        return null;
    const correct = round.choiceId === storyQuestionAt(variant, round.question).answer;
    const question = round.question;
    if (correct && variant.book && question !== undefined && question < variant.book.followUps.length) {
        return { correct, round: { ...round, question: question + 1, choiceId: undefined } };
    }
    return { correct, round: correct ? round : { ...round, choiceId: undefined } };
}
