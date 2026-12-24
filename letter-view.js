export function letterPictures(variant, round, hintOpen, guided, asset, escape) {
    const cue = variant.mode === "rhyme" ? "" : `<div class="word-cue" role="img"
    aria-label="Letters: ${escape([...variant.word].join(", "))}">
      <span aria-hidden="true">${hintOpen && variant.parts
        ? variant.parts.map((part) => `<span class="sound-box">${escape(part)}</span>`).join("")
        : escape(variant.word)}</span>
    </div>`;
    const choices = round.order.map((id) => {
        const choice = variant.choices.find((item) => item.id === id);
        return `<button type="button" class="button picture-choice${guided && id === variant.answer ? " guided-choice" : ""}"
      data-action="picture" data-value="${escape(id)}" aria-label="${escape(choice.label)}"
      aria-pressed="${round.choiceId === id}"><img src="${asset(choice.image)}" alt="" draggable="false"></button>`;
    }).join("");
    return `${cue}<div class="picture-choices" role="group" aria-label="Pictures">${choices}</div>`;
}
export function letterFeedback(variant, notice, hintOpen, guided) {
    if (notice === "pick")
        return "Pick a picture first.";
    if (notice === "listen-first")
        return "Listen to the word first.";
    if (notice === "retry")
        return variant.mode === "rhyme" ? "Listen for the sound at the end." : "Let’s look at the letters again.";
    if (guided && !variant.guideAudio)
        return "Look at the marked picture. Tap it to finish the letter.";
    if (guided)
        return variant.mode === "rhyme" ? "Listen for the two words that rhyme." : "Let’s sound it out together.";
    if (hintOpen && variant.draft && variant.band === "G2")
        return "Read each part, then put the parts together.";
    if (hintOpen)
        return variant.mode === "rhyme" ? "Say the word and listen to how it ends." : "Say each sound in its box. Then blend the sounds.";
    return "";
}
