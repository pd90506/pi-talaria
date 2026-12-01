// Whether an activity group in the conversation shows its timeline, and how much of it. Appearance's Keep activity
// folded keeps every group on its one line until someone opens it; off, every group opens at its newest 3 steps. A jump to one of a group's answers opens it as a click does, and a thought alone in its group keeps
// its own rule (its words follow Show thinking). No DOM here, so `test/activity-fold.test.ts` can check it.

/**
 * Whether a group opens, from what it is and what was chosen for it.
 *
 * `chosen` is a click on its line, or a jump to one of its answers (`pocket:reveal`): true opened it, false closed it,
 * undefined leaves it to the rules below. `lone` is the group's only step when that step is a thought, else null.
 * `fold` is Appearance's Keep activity folded.
 */
export function activityOpen({ chosen, lone, reading, fold }) {
    // A thought whose words have not come yet (a session opening) stays folded until they have.
    if (lone?.partial === true) {
        return false;
    }

    if (chosen !== undefined) {
        return chosen;
    }

    if (lone) {
        return reading === true && lone.streaming !== true && Boolean(lone.text?.trim());
    }

    // Open at its newest 3 steps (`activityRows`), whichever turn it is in, unless Keep activity folded.
    return fold !== true;
}

/** How many of an open group's newest steps show: 3 at first, 12 once its foot's toggle asks for more. */
export const PEEK_STEPS = 3;
export const TALL_STEPS = 12;

/**
 * How many steps an open group shows, as `PEEK_STEPS` or `TALL_STEPS`: a group opens at 3 (its line's click, or by
 * itself) and goes to 12 only from the toggle at its foot (`tall`), or from a jump to one of its answers.
 */
export const activityRows = ({ tall }) => (tall === true ? TALL_STEPS : PEEK_STEPS);
