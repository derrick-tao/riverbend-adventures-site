export function storyView(variant, round, guided, escape) {
    const options = variant.choices.map(choice => `<button type="button" class="button${guided && choice.id === variant.answer ? " guided" : ""}"
    data-action="story-choice" data-value="${escape(choice.id)}" aria-pressed="${round.choiceId === choice.id}">${escape(choice.label)}</button>`).join("");
    const clip = variant.pageAudio?.[round.page];
    return `<section class="story-page" aria-label="Story"><p>Page ${round.page + 1} of ${variant.pages.length}</p>
    <p tabindex="-1" id="story-page-text">${escape(variant.pages[round.page])}</p><div class="actions">
    <button class="button" type="button" data-action="story-prev" ${round.page === 0 ? "disabled" : ""}>Previous page</button>
    ${clip ? `<button class="button" type="button" data-action="story-narration" data-value="${escape(clip)}">Listen to this page</button>` : ""}
    <button class="button" type="button" data-action="story-next" ${round.page === variant.pages.length - 1 ? "disabled" : ""}>Next page</button>
    </div></section><fieldset class="story-answers"><legend>${escape(variant.question)}</legend>${options}</fieldset>`;
}
