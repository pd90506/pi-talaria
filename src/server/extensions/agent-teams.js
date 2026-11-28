// Agent Teams' browser module: how calls of its team tool show, in a line in transcripts, and in
// the summary of a group of calls. It only describes; it adds no routes.
export const pocketApi = 1;

const LABELS = {
    start: "start session",
    send: "message session",
    list: "list sessions",
};

const text = (value) => (typeof value === "string" ? value : "");

export default function setup(pocket) {
    pocket.toolCall({
        tool: "team",
        icon: "fork",
        label: (args) => LABELS[args.action] ?? "linked sessions",
        subject: (args) =>
            [args.action === "start" ? text(args.title) : "", text(args.message)]
                .filter((part) => part !== "")
                .join(" · "),
        summary: (args) =>
            args.action === "start"
                ? { verb: "started", noun: "session" }
                : args.action === "send"
                  ? { verb: "messaged", noun: "session", by: "to" }
                  : { verb: "checked linked sessions" },
        // A call that starts or messages a session is a card of that session, where Pi made it. A start's result names
        // the address: "Started linked session session-… and sent …".
        session: (args, result) => {
            if (args.action === "start") {
                if (result?.isError) {
                    return null;
                }

                const address = /^Started linked session (\S+) /.exec(result?.text ?? "")?.[1];

                return { kicker: "Started session", ...(address ? { address } : {}) };
            }

            return args.action === "send" && typeof args.to === "string"
                ? { kicker: "Messaged session", address: args.to }
                : null;
        },
    });
}
