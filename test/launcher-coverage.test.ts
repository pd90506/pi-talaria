// The launcher (Mod+K) finds what the session menu and Settings have: each sheet they open, and each of their rows by
// name. The lists are written apart, and the launcher fell behind (Webhooks and watches, Memory, Notifications, and
// others).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const read = (path: string) => readFileSync(new URL(`../web/${path}`, import.meta.url), "utf8");
const menu = read("sheets/menu.js");
const settings = read("sheets/settings.js");
const launcher = read("launcher.js");
const sheets = (source: string) =>
    new Set([...source.matchAll(/openSheet\(\{ type: "([a-z-]+)"/g)].map((match) => match[1]));

test("the launcher opens every sheet the menu opens", () => {
    const missing = [...sheets(menu), ...sheets(settings)].filter(
        (type) => !sheets(launcher).has(type),
    );

    assert.deepEqual(missing, [], `the launcher has no action for: ${missing.join(", ")}`);
});

test("the launcher has every row of the menu, by name", () => {
    // `item("Name"`, and `item(cond ? "One" : "Other"` on the lines after it.
    const names = [
        ...[...menu.matchAll(/item\(\s*"([^"]+)"/g)].map((match) => match[1]),
        ...[...menu.matchAll(/item\(\s*\n\s*[^"\n]*\?\s*"([^"]+)"\s*:\s*"([^"]+)"/g)].flatMap(
            (match) => [match[1], match[2]],
        ),
        // Settings' rows: `<${SettingsRow} title="Name"`.
        ...[...settings.matchAll(/title="([^"]+)"/g)].map((match) => match[1]),
    ];
    // Rows that only say how this device is recognized: nothing to do there, and "Name and sign-in" opens them.
    const shown = new Set<string | undefined>([
        "Recognized by Tailscale",
        "Recognized by a sign-in key",
    ]);
    const missing = names.filter((name) => !shown.has(name) && !launcher.includes(`"${name}`));

    assert.ok(names.includes("Running now") && names.includes("Restart server"));
    assert.deepEqual(missing, [], `the launcher has no action named: ${missing.join(", ")}`);
});
