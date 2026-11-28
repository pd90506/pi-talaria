// A session in a frame of the app (a project's thread in the Threads panel) must write no history: its entries would
// join the page's, and the browser's back (Safari's edge swipe) would move the frame instead of the page. Back in the
// frame closes the frame's own layers, then goes back in the page around it.
import assert from "node:assert/strict";
import { test } from "node:test";

const globals = globalThis as unknown as Record<string, unknown>;

test("a framed session leaves history to the page around it", async (t) => {
    const written: string[] = [];
    let parentBacks = 0;

    const history = {
        state: null,
        length: 1,
        pushState() {
            written.push("push");
        },
        replaceState() {
            written.push("replace");
        },
        go() {
            written.push("go");
        },
        back() {
            written.push("back");
        },
    };
    const where = {
        origin: "http://pocket.test",
        pathname: "/s/7",
        search: "?frame=thread",
        hash: "",
        href: "http://pocket.test/s/7?frame=thread",
    };
    const parent = {
        location: { origin: "http://pocket.test" },
        history: {
            back() {
                parentBacks++;
            },
        },
    };
    const names = ["history", "location", "navigator", "document", "window"] as const;
    const saved = Object.fromEntries(
        names.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]),
    );
    const savedListeners = [globals.addEventListener, globals.removeEventListener];

    t.after(() => {
        for (const name of names) {
            const descriptor = saved[name];

            if (descriptor) {
                Object.defineProperty(globalThis, name, descriptor);
            } else {
                Reflect.deleteProperty(globalThis, name);
            }
        }

        [globals.addEventListener, globals.removeEventListener] = savedListeners;
    });

    Object.defineProperty(globalThis, "history", { configurable: true, value: history });
    Object.defineProperty(globalThis, "location", { configurable: true, value: where });
    Object.defineProperty(globalThis, "navigator", {
        configurable: true,
        value: { standalone: false, userActivation: { hasBeenActive: true } },
    });
    Object.defineProperty(globalThis, "document", {
        configurable: true,
        value: { documentElement: { dataset: {} }, querySelector: () => null },
    });
    Object.defineProperty(globalThis, "window", {
        configurable: true,
        value: { parent, location: where },
    });

    globals.addEventListener = () => {};

    globals.removeEventListener = () => {};

    const frame = (await import(new URL("../web/frame.js", import.meta.url).href)) as {
        framed: boolean;
    };
    const back = (await import(new URL("../web/back.js", import.meta.url).href)) as {
        startHistory(options: { home: boolean }): void;
        addLayer(close: () => void): unknown;
        pushRoute(path: string): void;
        popRoute(path: string): void;
        goHome(fallback: () => void): Promise<void>;
        canGoBack(): boolean;
        goBack(): void;
    };
    const settle = () => new Promise((resolve) => setTimeout(resolve, 30));

    assert.equal(frame.framed, true);

    back.startHistory({ home: true });
    back.pushRoute("/s/8");
    back.popRoute("/s/7");

    let closed = 0;

    back.addLayer(() => closed++);
    await settle();
    assert.deepEqual(written, [], "a frame writes no history");

    let fellBack = false;

    await back.goHome(() => {
        fellBack = true;
    });
    assert.equal(fellBack, true);

    // Back in the frame (its own swipe): the frame's layer first, then the page around it.
    assert.equal(back.canGoBack(), true);
    back.goBack();
    assert.equal(closed, 1);
    assert.equal(parentBacks, 0);
    back.goBack();
    assert.equal(closed, 1);
    assert.equal(parentBacks, 1);
    await settle();
    assert.deepEqual(written, []);
});
