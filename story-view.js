import { storyQuestionAt } from "./story-round.js";
export function storyView(variant, round, guided, escape) {
    const question = storyQuestionAt(variant, round.question);
    const options = question.choices.map(choice => `<button type="button" class="button${guided && choice.id === question.answer ? " guided" : ""}"
    data-action="story-choice" data-value="${escape(choice.id)}" aria-pressed="${round.choiceId === choice.id}">${escape(choice.label)}</button>`).join("");
    const answers = `<fieldset class="story-answers"><legend id="story-question" tabindex="-1">${escape(question.question)}</legend>${options}</fieldset>`;
    const book = variant.book;
    if (book && round.answering) {
        return `<div class="story-question-nav"><p>Question ${(round.question ?? 0) + 1} of ${1 + book.followUps.length}</p>
      <button class="button" type="button" data-action="story-read">Look back at the story</button></div>${answers}`;
    }
    const clip = variant.pageAudio?.[round.page];
    const chapter = book?.chapters.filter(({ page }) => page <= round.page).at(-1);
    const lastPage = round.page === variant.pages.length - 1;
    const openQuestions = book && (lastPage || round.question !== undefined);
    return `<section class="story-page" aria-label="Story">
    ${book ? `<h3>${escape(book.title)}</h3>` : ""}
    <p>${book && chapter ? `Chapter ${book.chapters.indexOf(chapter) + 1} · ${escape(chapter.title)} · ` : ""}Page ${round.page + 1} of ${variant.pages.length}</p>
    <p tabindex="-1" id="story-page-text">${escape(variant.pages[round.page])}</p><div class="actions">
    <button class="button" type="button" data-action="story-prev" ${round.page === 0 ? "disabled" : ""}>Previous page</button>
    ${clip ? `<button class="button" type="button" data-action="story-narration" data-value="${escape(clip)}">Listen to this page</button>` : ""}
    ${lastPage && openQuestions && round.question === undefined ? "" : `<button class="button" type="button" data-action="story-next" ${lastPage ? "disabled" : ""}>Next page</button>`}
    ${openQuestions ? `<button class="button primary" type="button" data-action="story-questions">${round.question === undefined ? "Answer questions" : "Back to questions"}</button>` : ""}
    </div></section>${book ? "" : answers}`;
}
