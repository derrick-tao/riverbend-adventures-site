import { mathPracticeAudioCues } from "./math-practice-cues.js";
export function createMathPracticeNarrator() {
    let context;
    let loaded;
    let sources = [];
    let generation = 0;
    function stop() {
        generation++;
        for (const source of sources) {
            source.stop();
            source.disconnect();
        }
        sources = [];
    }
    async function play(url, tokens) {
        stop();
        const turn = generation;
        const clips = tokens.map(token => {
            if (!Object.hasOwn(mathPracticeAudioCues, token))
                throw new Error("Missing math speech cue.");
            return mathPracticeAudioCues[token];
        });
        if (!clips.length)
            return;
        const player = context ??= new AudioContext();
        // Resume during the user's tap. Fetching or decoding first could use up
        // the browser's media user activation.
        const active = player.resume();
        if (loaded?.url !== url) {
            const buffer = fetch(url).then(response => {
                if (!response.ok)
                    throw new Error("Math speech is unavailable.");
                return response.arrayBuffer();
            }).then(bytes => player.decodeAudioData(bytes)).catch(error => {
                if (loaded?.buffer === buffer)
                    loaded = undefined;
                throw error;
            });
            loaded = { url, buffer };
        }
        const [buffer] = await Promise.all([loaded.buffer, active]);
        if (turn !== generation)
            return;
        let when = player.currentTime + 0.04;
        for (const [offset, duration] of clips) {
            if (offset + duration > buffer.duration + 0.005) {
                stop();
                throw new Error("Math speech cue is outside the recording.");
            }
            const source = player.createBufferSource();
            source.buffer = buffer;
            source.connect(player.destination);
            source.onended = () => {
                source.disconnect();
                sources = sources.filter(clip => clip !== source);
            };
            source.start(when, offset, duration);
            sources.push(source);
            when += duration + 0.03;
        }
    }
    return { play, stop };
}
