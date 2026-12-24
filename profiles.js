export const avatars = {
    fox: { name: "Fox", asset: "fox-explorer" },
    rabbit: { name: "Rabbit", asset: "rabbit-explorer" },
    bear: { name: "Bear", asset: "bear-explorer" },
    otter: { name: "Otter", asset: "otter-explorer" },
};
export function availableAvatars(expandedRoster) {
    return expandedRoster ? ["fox", "rabbit", "bear", "otter"] : ["fox", "rabbit"];
}
export function profileLabel(profile, profiles) {
    const same = profiles.filter((item) => item.nickname === profile.nickname && item.avatar === profile.avatar);
    const suffix = same.length > 1 ? ` (${same.findIndex((item) => item.id === profile.id) + 1})` : "";
    return `${profile.nickname} · ${avatars[profile.avatar].name}${suffix}`;
}
export function localId() {
    return Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, "0")).join("");
}
