// Whether an activity group opens, and how much of it (web/activity-fold.js): Appearance's Keep activity folded keeps
// groups on their one line until someone opens one; off, every group opens at its newest 3 steps.
import assert from "node:assert/strict";
import { test } from "node:test";

type Lone = { partial?: boolean; streaming?: boolean; text?: string };
type Options = {
    chosen?: boolean;
    lone?: Lone | null;
    live?: boolean;
    newest?: boolean;
    reading?: boolean;
    fold?: boolean;
};

const { activityOpen } = (await import(
    new URL("../web/activity-fold.js", import.meta.url).href
)) as { activityOpen: (options: Options) => boolean };

test("with folding on, a live group in the newest turn stays folded until opened", () => {
    const live = { live: true, newest: true, fold: true };

    assert.equal(activityOpen(live), false);
    // A click, or a jump to one of its answers, opens it.
    assert.equal(activityOpen({ ...live, chosen: true }), true);
    // A click that closed it keeps it closed, even with folding off.
    assert.equal(activityOpen({ ...live, fold: false, chosen: false }), false);
});

test("with folding off, every group opens, in the newest turn or earlier", () => {
    assert.equal(activityOpen({ live: true, newest: false, fold: false }), true);
    assert.equal(activityOpen({ live: false, newest: true, fold: false }), true);
    assert.equal(activityOpen({ live: false, newest: false, fold: false }), true);
});

test("a lone thought keeps its Show thinking rule, with folding on or off", () => {
    const thought = { streaming: false, text: "hmm" };

    for (const fold of [true, false]) {
        assert.equal(activityOpen({ lone: thought, reading: true, fold }), true);
        assert.equal(activityOpen({ lone: thought, reading: false, fold }), false);
        assert.equal(
            activityOpen({ lone: { ...thought, partial: true }, reading: true, fold }),
            false,
        );
    }
});

test("an open group shows 3 steps, and 12 only from its foot's toggle", async () => {
    const { activityRows, PEEK_STEPS, TALL_STEPS } = (await import(
        new URL("../web/activity-fold.js", import.meta.url).href
    )) as {
        activityRows: (options: { tall?: boolean }) => number;
        PEEK_STEPS: number;
        TALL_STEPS: number;
    };

    assert.equal(PEEK_STEPS, 3);
    assert.equal(TALL_STEPS, 12);
    assert.equal(activityRows({}), 3);
    assert.equal(activityRows({ tall: false }), 3);
    assert.equal(activityRows({ tall: true }), 12);
});
