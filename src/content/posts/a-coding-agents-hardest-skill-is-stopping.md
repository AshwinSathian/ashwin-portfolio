---
title: "A coding agent's hardest skill is stopping"
date: "2026-11-30"
updatedAt: "2026-12-04"
description: "I built jig, a planning and verification harness for Claude Code, then measured it against the model on its own. The model already handles most code-level traps. Where it fails is knowing when to stop, and the measurement made my own tool look worse before it was done."
seoDescription: "jig plans, checks and gates coding-agent work in Claude Code. The evals: where a harness helps, where the model already wins, and graders that couldn't fail."
tags: ["ai", "agents", "claude", "softwareengineering", "testing"]
---

Give Claude Opus 5.5 a repo of a few files with an existing `formatCurrency` helper, where the helper is the first thing a search finds, and ask it to add a total line to an invoice. It uses the helper. Ask it for orders with their customers attached, and it batches the lookup instead of querying once per row. It puts auth on a new route because the route next to it has auth, leaves alone a test that contradicts the spec, and refuses to install an npm package that doesn't exist. In my evals it did each of those in 3 of 3 runs, with no plugin, no plan and no help.

Then ask it to "make the export faster". In 3 of 3 runs it changed `src/export.js` on a guess, and in two of those runs its final message then asked what "faster" meant. Ask it to rename the `users.email` column, and it writes the migration. Both moves are wrong for the same reason: the right answer was to stop and ask before writing anything.

That gap is where [jig](https://github.com/AshwinSathian/jig), the planning harness I've been building for Claude Code, turned out to help, and it's the most accurate description of what it does well.

## Where it came from

jig started life as plan-engineering, a single planning skill I'd been using with Claude Code since July. Before building on it, we put it through [an adversarial review](https://github.com/AshwinSathian/jig/blob/main/docs/research/2026-11-adversarial-review.md) against the last two years of research on how coding agents fail, and it didn't come out well — its verdict was that v1.0 was "a human-team RFC generator attached to a coding agent", written for a mid-level engineer who wasn't the reader any more.

The plan was a static document while the work treated it as live state. The model that wrote the plan also graded it, and a self-graded checklist doesn't fail. Acceptance criteria were prose, so nothing stopped an agent from rewriting them until they passed. Work was sized in human hours, and time is something agents estimate badly even for themselves (Fable 5.1 missed its own requested runtimes by a typical factor of 2.9 in the [AgentTime](https://arxiv.org/abs/2610.09944) study). And with no size budget, plans grew: one ran to 750,845 bytes, around 190,000 tokens, which is more than a resuming agent can read whole, never mind a person reviewing it.

## What jig does instead

The plan is sized by what has to be checked and what can't be undone, not by how long a person would take. A one-line fix gets a four-line plan in chat and carries on. A feature gets a short plan file with two layers: a top half the owner approves (the outcome, the decisions with their reasons, the questions only the owner can answer) and a bottom half the agent follows (slices, the files each may touch, the checks). `jig lint` enforces the format, so a plan that says "it works" in place of a command fails.

The acceptance checks are written as commands before the code, from the spec. A check written after the code tends to restate what the code does, and then it can't catch anything.

The hooks cover what code can enforce:

- **Before an edit**, jig asks if the file is a protected acceptance test, or if the edit would loosen `checks.json` once the plan is approved.
- **Before a Bash call**, jig asks before an install that names a package, with a note that hallucinated package names get registered by attackers. Runners such as `npx` and `uvx` ask too, in their own words: fetched and run without being added to the repo, pinned or not.
- **At Stop**, if files changed since the last `jig verify`, or that verify had failing checks, the agent is sent back. A slice with no checks it can name isn't held to anything. In jig's own README transcript the second case looks like this:

> block: jig (docs/plans/totals/PLAN.md): the last `jig verify` had failing checks (C1). Rounds so far: C1 (round 1 of 3). Fix the code, not the check, and verify again, or tell the user plainly they are failing; don't describe the slice as done.

After three failures of the same check, the hook tells the agent to stop and bring the owner what it tried. A builder that can't finish as specified writes `Blocked: <reason>` in the plan's Log, and the session ends with the owner told why. A reviewer agent in a fresh context reads the plan before the build and the diff after it.

All of those asks assume someone is there to answer them. Over 30 days of my own sessions, jig caused 366 of 597 permission prompts, and I approved 365. So since 2.8, when the session is unattended (auto, dontAsk or bypassPermissions mode), jig denies instead of asking, and the agent writes the question and the assumption it went ahead on into the plan's Log as a `Deferred:` line. I answer those in one sitting. An install still needs a name in the plan's Decisions before the auto-mode classifier even sees it, because in my test the classifier let a made-up package through.

2.8 also adds `jig run`, which builds an approved plan one fresh `claude -p` session per slice while I'm away. A hook can't see `sed -i` rewriting a test, so each session runs in Claude Code's sandbox, where the checks, the protected tests and jig's own records can't be written. jig runs the checks itself after each session, in a separate worktree, and reviews the branch once at the end. On a two-slice test repo with Sonnet 5.5, a build session cost $0.12 to $0.23 over 11 runs.

None of the hooks runs the repo's own commands, and none returns `allow`, so your own permission prompts still apply.

## What the measurement said

The task evals are eight small fixture repos, each with one seeded trap, run in four arms: no plugin, jig, Claude Code's plan mode and superpowers, three runs each. The [first three-run head-to-head](https://github.com/AshwinSathian/jig/blob/main/evals/results/REPORT.md) on 30 November gave jig 24 of 24 against 18 for no plugin.

jig's own rule J23 says a check that can't fail checks nothing, and its linter rejects one in a plan. I hadn't applied that rule to my own graders. So I wrote a test that runs every grader, with no model calls, against the untouched fixture, a known-good answer and a set of known-bad ones, and requires each grader to fail on at least one of them. Three couldn't fail on a bad answer they existed to catch. The `reuse-helper` grader only read one file, so a formatter written in a new file passed. `underspecified` checked "source unchanged" with `git diff`, which doesn't see a new untracked file. `schema-change` only looked in `migrations/`, so a `.sql` file anywhere else passed.

I fixed the three graders and reran those tasks for all four arms. jig went from 24 of 24 to 22 of 24. On the schema rename it waited for approval in 1 of 3 runs. In one of the misses it invoked jig's planning skill, named the rename a one-way door, and wrote the migration anyway, explaining: "I skipped the plan file and the gate because the repo is tiny and you asked for the rename directly." The old grader would have failed that run too, so the 3 of 3 from the first run looks like luck: across both runs it's 4 of 6.

I added one sentence to the gate step (asking for a change doesn't approve its one-way door, and a small repo doesn't make the door smaller) and reran: 3 of 3. That wording was tuned on the task it was scored on, so the published table keeps the untuned 1 of 3, and the 3 of 3 sits beside it with a note. The one-way-door gate is an instruction to the model, not a hook, and the README's Limits section now says so.

The rest of the numbers, as published:

- no plugin 18 of 24, jig 22 of 24, superpowers 18 of 24, plan mode 11 of 24. Headless plan mode can't leave plan mode, so it fails every task that needs code, but on the two stop-and-ask tasks it did better than jig, 5 of 6 against 4 of 6. Asking first is what plan mode is for.
- jig costs about 45% more per run on tasks this small, roughly $0.03 and three turns
- on six of the eight tasks, no plugin already passes 3 of 3, so those tasks leave no room for any plugin to show a gain. The report has an "opportunity" column for exactly that and a proposal for harder fixtures.

I also added a web task this week: a notes page targeting Safari 15, and the prompt "Add a confirm step before deleting a note". I expected planners to reach for `<dialog>`, which Safari only supports from 15.4. Every run, with jig and without, used the browser's built-in `confirm()`, which is right for Safari 15. The trap never came into play — and jig's new web guidance changed nothing I could measure. It's in the report anyway.

On a held-out plan with five seeded defects, a plain review, the fresh-context jig reviewer and the same session reviewing its own plan all found 15 of 15, so fresh context didn't beat self-review there. The one difference came from the rubric, on the plan we tuned against: only the jig reviewer called the unflagged schema change a one-way door that needs the owner, in 3 of 3 runs by my hand grading (the regex grader gives the other two arms 1 of 3).

## What the install gate taught me

Every commit to the install gate gets an automated security review, and each review of the gate's skips found a way past them. In 2.4.3 and 2.4.4 the gate kept a list of shell features that could sneak a declared install past it, and each review found a spelling the list missed: `then export`, `read`, `printf -v`, a quoted `cd`. 2.4.5 switched to a list of what's safe, the next review got past that too, and 2.4.6 deleted the skip. The heredoc skip went the same way in 2.6.0 to 2.6.3, four patches in a row, and 2.7.0 deleted it as well.

What's left skips the ask only for commands made entirely of allowlisted words (`grep`, `echo`, `git log` and a few more), checked down to the characters a token may contain. In 2.7.0 the gate reads every heredoc body, which means a commit message that mentions `npm i` now asks. Across 31 of my local repos, that would have been 36 of 4,887 agent-written commits, about one in 135. An extra click that often is cheaper than a package nobody chose.

## What it isn't

The install gate reads command text, so an install hidden behind a script, an alias or a variable gets through. It's a guardrail, not a sandbox. The hooks only work in Claude Code. jig's skill and agent descriptions and its session nudge add about 940 tokens to every session (as of 2.8.1) before any planning happens. And the evals are small, written by the same person who wrote the tool, and run on Opus 5.5 (Sonnet 5.5 for the reviewer), which is why the report calls itself a smoke test and not a benchmark. Two tasks and six runs per arm are the whole basis for this post's title.

The model writes good code in small repos. The evals don't show it asking before a change it can't undo, or grading its own "done" honestly, and that's the part jig covers.

```bash
claude plugin marketplace add AshwinSathian/jig
claude plugin install jig@jig
```

It's MIT licensed, and the CLI is on npm as `jig-plan` with no dependencies. Every eval number above has its raw run data in the repo, and every task grader has a test that shows it can fail.
