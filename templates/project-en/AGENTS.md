# Guide for AI agents

{{project}}: <one sentence: what this project is, who it is for>. Read [{{docsVision}}]({{docsVision}}) before you start. The owner may not be technical: explain plainly.

## First thing in a session

- For coding tasks, use the references from `cv kip` or `cv intent`. If none were requested for this task, run `cv select "<request>"`. Apply the relevant skill and research. Briefly report the change and evidence or the reason for discarding a suggestion.
- For a saved selection, record the consequential decision before committing with `cv select "<request>" --used <ref> --file <path> --evidence "<observation>"` or `--reject <ref> --reason "<reason>"`. Run the main flow first. Time is open by default. Treat “an hour would be great” as a flexible target and continue if it passes. Only stop at an explicit hard limit, counted from the first request.
- For a saved task use `cv check --task "<request>"`. For UI work compare wide and narrow screenshots to the reference, try the primary interaction and give the path of the runnable file at delivery.

- If `.evrim/config.json` > `kurulum` is `"bekliyor"`, apply the `cv-init` skill; read the request first (§0b): **a concrete job is done at once** (a working first slice, no mock-up); for a vague idea or a greeting: quiet scan, lead-architect conversation, the `finalForm` contract, and at the end the real way to start on your own platform (**Antigravity**: `"başla"`, `/goal` or `/schedule` — there is no `/loop`; **Claude Code**: `/loop başla`; **Codex**: `"başla"`).
- Once set up: answer a greeting with the `durum` skill (short status and the right way to start unattended work on this platform). `"başla"`, `"otonom başla"`, `/goal` / `/schedule` / `.agent/workflows/loop.md` in Antigravity, or `/loop başla` in Claude Code = one cycle of the `otonom` skill; when `finalForm` is complete, `KARAR: BITTI` stops the loop.

## claudevolution

This project runs on **claudevolution** (works with `Claude`, `Codex`, `Antigravity`). The whole system is in the package README: the package location is `.evrim/local.json` > `packageHome` (`<packageHome>/README.md`). In short:

- `cv` = `.evrim\cv.cmd` (Windows) or `.evrim/cv`. Settings: `.evrim/config.json` (`licensePolicy`, `finalForm`, `delegate`, `autonomy`); unattended memory: `.evrim/otonom/` (including `KARARNAMELER.md`).
- Skills (`.claude/skills/`, `.codex/skills/`, `.agent/skills/`): `durum` ("where are we"), `calis` ("work": one round), `otonom` (one unattended cycle; `TEMPO`, `OFIS_MUHAKEMESI`, `KARAR: BITTI`), `damit` ("distill"), `cv-init` (setup, VISION). For hard decisions and cost trade-offs, `cv council` can be used.
- **Quota guard (always on):** in Claude Code the `cv guard` hook checks the quota around every work tool. Obey `KOTA_TEMPO` / `KOTA_FRENI` notes; when it blocks new work, commit and sleep.
- **Lesson rule, in every session (outside the loop too):** the moment you learn something that repeats or proved expensive, write one line. Only true for this project: `cv lesson "<lesson>"` (`.evrim/otonom/DERSLER.md`); a lasting method/architecture rule of this project: `.evrim/otonom/KARARNAMELER.md`. Still true without the project name: `cv lesson "<generalised lesson>" --evrensel` — it reaches every project at once (on a developer machine into the package: measured, pushed to GitHub; on other machines into this machine's universal layer, `~/.claudevrim/evrensel/`); do not wait for distillation. Universal lessons this project sees (package + this machine, merged): `.evrim/evrensel.md`. A serious error pattern: `--hata`. If it is a lasting statement of the owner's, also write it the same turn with `cv statement add "<statement>"`; the ledger summary arrives at opening as KARARLAR.
- **Push:** none in this project's repository (unless the owner asks). Only `cv lesson --evrensel` and `cv evolve` push the package. If the package has a new version: `claudevrim guncelle` (or `cv update --apply`).

## Where to look

| Question | Document |
|---|---|
| What is wanted, which decisions were made? | `{{docsVision}}` |
| How does the system work? | `{{docsArchitecture}}` |
| Build, test, adding a feature? | `{{docsDevelopment}}` |
| Knowledge learned by trying, pitfalls? | `{{docsKnowledge}}` |
| What was done last? | `{{docsProgress}}` (top entry only) |
| What is next? | `{{docsRoadmap}}` (open items only) |
| Known bugs, things to try by hand? | `{{docsCheckup}}` |
| Working on your own continuously? | `{{docsWorker}}`; unattended loop: the `otonom` skill |
| How do I hand code work to the cheap model? | the `calis` skill; agent rules and specs in `{{tasksDir}}/` |
| The unattended loop's memory, decrees, the owner's notes? | `.evrim/otonom/` (DERSLER, GUNLUK, HATALAR, KARARNAMELER, OZET, SORULAR, NOTLAR) |

Do not read documents end to end: follow the "only" notes in the table, `grep` for the rest.

## Hard rules

1. Data loss is the worst kind of bug: save, delete and move flows are not changed without tests.
2. The cheap model cannot write the paths in `.evrim/config.json` > `forbiddenWrite`; only the owner narrows this list.
3. Keys, passwords and personal details never go into a file, a log or a commit; keys are read from environment variables only.
4. <project rule>
5. <project rule>

## After every change

```
{{build}}
```

```
{{test}}
```

- Add a test for new behaviour; a check that is always true is not a test.
- A passing test does not prove real use: try the flow the owner will see once, for real.
- Take every number you report (test count, lines, cost) from a command's output; never from memory.

## Division of labour

Claude thinks, plans, reviews and documents; the coding labour goes to the cheap model (`calis` skill: 8-30 short specs per round, parallel lanes, review, merge). **Stays with Claude:** flows with data-loss risk, work whose shape is not yet clear, small fixes whose spec would be longer than the code, <project-specific critical areas>. If you are the cheap model, your rules are `{{tasksRules}}`.

## Moving the project forward

The owner does not want to describe every step; the goal is in `{{docsVision}}`, you decide.

- If you were given a specific task, do that first. On a general word ("work", "continue") follow `{{docsWorker}}`.
- Work is committed to the `{{baseBranch}}` branch. No remote is added, nothing is pushed (unless the owner asks).
- Fix small bugs you pass by; if big, write it in `{{docsCheckup}}` and continue your task.
- The roadmap order may change on evidence; write why.

## Project memory

Goal: every agent continues where the previous one stopped. Not every change goes into every document.

| Event | Where to write |
|---|---|
| Small fix (typo, colour, one line) | Commit message only |
| A feature or bug fix the user will notice | `{{docsChangelog}}`; tick the roadmap item if done |
| Meaningful work finished in a session | One entry at the top of `{{docsProgress}}` (≤5 lines) |
| A pitfall the code does not show, a path tried and dropped | `{{docsKnowledge}}` |
| A bug reported but not fixed, or something to try by hand | `{{docsCheckup}}` |
| Architecture, folders or flow changed | `{{docsArchitecture}}` or `{{docsDevelopment}}` |
| The goal or an owner decision changed | `{{docsVision}}` (only on the owner's word) |
| Something that repeats or proved expensive | `cv lesson "<lesson>"` (local) or `cv lesson "<generalised lesson>" --evrensel` (package); see § claudevolution |

**Document diet:** in a round only CHANGELOG lines, ROADMAP ticks and one short PROGRESS entry are written. KNOWLEDGE and CHECKUP only for really new findings, a few lines. No new plan or report document is opened. Fix old or wrong information the moment you see it; never write the unverified as verified.
