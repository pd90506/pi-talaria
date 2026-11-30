// Commands that browser modules hide in some sessions (`pocket.hideCommands`): `extension-ui.js` sets the rule, and
// `commands.js` asks it which names to leave out of the message box's commands, so they neither show nor run there.

/** Gives the hidden names for a conversation id: the app's commands by name, and `skill:*` for every skill. */
let hidden = () => [];

export function setCommandHider(hide) {
    hidden = hide;
}

/** The names hidden in `conversationId`, as a set; a rule that throws hides nothing. */
export function hiddenCommands(conversationId) {
    try {
        return new Set(hidden(conversationId));
    } catch {
        return new Set();
    }
}

/** Whether `name` is hidden by `names`: by itself, or as a skill (`skill:…`) when `skill:*` is in it. */
export const isHidden = (names, name) =>
    names.has(name) || (name.startsWith("skill:") && names.has("skill:*"));
