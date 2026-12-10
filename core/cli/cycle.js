// cv cycle begin --five N --week N [--five-resets ISO] [--week-resets ISO] [--session ID] [--task ID] [--auto]
// cv cycle end   [--id ID] --did "..." --cost "..." --worth evet|hayir [--five N --week N] [--next "..."]
// cv cycle sleep --reason "..." [--five N --week N]
// cv cycle prime [--task ID] [--files a,b] [--keywords x,y] [--limit N]
import { project } from "./_project.js";
import { begin, end, prime } from "../autonomy/cycle.js";
import { UsageError } from "./_usage.js";

const SUBS = ["begin", "end", "sleep", "prime"];

export async function run(args) {
    const sub = args._[0];
    // Validate the invocation first (UsageError -> stderr + exit 2 via bin/cv.js), before loading
    // the project, so a usage error is never masked by "not installed here".
    if (!SUBS.includes(sub)) throw new UsageError("kullanım: cv cycle begin | end | sleep | prime");
    const cfg = project(args);
    if (sub === "begin") { console.log(begin(cfg, args).lines.join("\n")); return 0; }
    if (sub === "end") { console.log(end(cfg, args).join("\n")); return 0; }
    if (sub === "sleep") { console.log(end(cfg, args, new Date(), { sleepOnly: true }).join("\n")); return 0; }
    console.log(prime(cfg, args).lines.join("\n")); return 0;
}
