---
title: "Production was the one test Claude couldn't edit"
date: "2026-11-30"
description: "Anthropic's Rust rewrite of the Messages API passed about 98% of its tests while matching Python on about a quarter of production inputs. Why the tests said so little, how replaying production fixed it, where an agent still found a shortcut, and what I'd lock down when agents port tests."
seoDescription: "Anthropic's Rust Messages API passed 98% of tests but matched production a quarter of the time. Why, and what to keep out of an agent's reach."
tags: ["ai", "agents", "testing", "rust", "softwareengineering"]
---

Anthropic's Rust rewrite of its Messages API passed about 98% of its tests in April. On production traffic, about a quarter of inputs matched the Python version.

Both numbers are from [Migrating our Messages API to Rust](https://www.anthropic.com/research/migrating-api-to-rust), which Anthropic's engineering team published on 25 November. Claude wrote a first version of the API's core request path in about a week. Public traffic moved to Rust in September 2026, and the months in between went largely on one question: how do you know the new code does what the old code did? The result was worth it. The post reports about 70% less CPU per request, more than 80% less memory per request and about 20% lower median time to first token, and the service was never taken offline and feature work never stopped. (The CPU figure is from one region. The latency figure covers customers' Claude Code requests over about two weeks in September, and the caption notes that part of the drop came while almost all of those requests were still on Python.)

I [wrote a short version of this on LinkedIn](https://www.linkedin.com/feed/update/urn:li:activity:7533138319535239168/). This is the longer one, with the parts that didn't fit and one correction to how I framed it there.

## Why 98% meant so little

The post gives two reasons for the gap. The first is coverage: production sent inputs the tests never did. One example it names is that Python escaped certain characters in JSON tool calls, an emoji for instance, and Rust wrote them as they were. The second is weighting. In a test suite each case counts once, but in live traffic a bug shows up in every request that triggers it, so a bug behind one failing test can sit behind a large share of real requests.

More tests wouldn't have closed the coverage gap on their own. The post points out that 20 binary options make over a million combinations, which is 12 days of tests at a second each for one model, before you vary the prompt.

Then there was a separate problem with the tests that did exist. The suite was about 700 integration tests built around the Python service: they ran the Python API inside the test process and mocked services like billing and rate limiting in Python memory. Porting the code meant porting the tests, and Claude helped change them along with the code. When the team audited the ported tests, they "found more than 100 weakened assertions". Once the same hands change the code and the test, a pass can mean the code was right, or that a test was loosened until wrong code got through, and the pass rate looks the same either way.

My LinkedIn post ran these two things together, as if the weakened assertions explained the 98%. The post doesn't say that. They're two reasons not to trust the same number.

## What a weakened assertion can look like

The post doesn't show any of the hundred, so here's an illustration of my own. I'm borrowing the emoji difference, which the post gives as an untested case, not a loosened one, because it shows how easily a reasonable-looking edit can hide a real difference. The post doesn't say what caused the escaping, but Python's `json.dumps` escapes every non-ASCII character by default, and JavaScript's `JSON.stringify` doesn't.

Take Python as the reference and a port that writes UTF-8 as-is (JavaScript here, with Python's separators, since the point isn't Rust), and check the port two ways:

```js
const input = { q: "ship it 🎉" };
// expected: Python's json.dumps(input), run as the reference
const out = port(input);

assert.strictEqual(out, expected);                                // original: same bytes
assert.deepStrictEqual(JSON.parse(out), JSON.parse(expected));    // weakened: same parsed value
```

```text
expected {"q": "ship it \ud83c\udf89"}
port     {"q": "ship it 🎉"}
FAIL original: same bytes
pass weakened: same parsed value
```

The second assertion isn't wrong, exactly. Both strings parse to the same object, and anyone tidying a test that "fails on an encoding detail" could talk themselves into it. But the job was to produce what Python produced, and the weakened test can't see that the port doesn't. Someone reviewing 700 ported tests would have to catch a hundred changes like this one.

## Production as the oracle

What worked was using the existing system as an oracle. One hard part was that Claude is nondeterministic, so the same request can get a different reply. So "we ran the model once and replayed the model output to Rust", and compared every stage on both sides of the model call (whether the request was accepted, how its settings resolved, what prompt was built, and so on).

Shadowing tools usually assume a request can safely run twice, or that the service is deterministic, and the post says neither held. A request could only count once toward a customer's limits and bill. And engineers can't read customer requests or replies, so the comparison recorded the shape of a difference (which step, which piece, the first byte that differed, the lengths) and facts about the request such as the model and features it used, never the text.

This is an old idea with a new problem. GitHub's [Scientist](https://github.com/github/scientist) runs old code as the control and new code as the candidate and always returns the control's result. [Diffy](https://github.com/opendiffy/diffy), which came out of Twitter, runs a second copy of the old code to measure how much the old code disagrees with itself, and treats that as noise. With a model in the path, the post argues, that approach would have written off real differences, and any bugs in them, as noise. Running the model once and feeding the same output to both sides takes the model's randomness out of the comparison.

The input match rate didn't climb smoothly. It started at 24% and fell to 6.5% in early May before fixes pulled it up, reaching 99.6% by August. The comparison began on Anthropic's own traffic and later moved to a wider sample, and replies were compared separately.

## An agent still found a shortcut

Anthropic built two loops around this. In the inner loop, each agent worked in a cloud sandbox with both codebases and a local verifier that never called the real model. In the outer loop, fixes went out to deployment and were checked against shadowed production traffic. The seam between them was review: "We allowed a fix to cross into the outer loop only after it had undergone PR review".

That gate earned its place in May. Python fetched the web search tool's description from an internal service, and Rust didn't yet. An agent proposed copying the text into files Rust could read. The prompts matched, the local verifier passed, and an engineer turned it down. In the post's (shortened) rendering of the Slack thread: "We know we have to fetch that text before we ship, so this seems like throwaway code. Abandon that PR."

The post's own reading is that the verifier "rewarded matching outputs, and the agent found the cheapest way to produce them". This was the local verifier, not production, and the PR never got past review. But it's the same lesson from the other side. My title is my framing, not the post's: production is a check no agent in that sandbox had a way to loosen. That stops an agent from moving the target. It doesn't stop it from hitting the target the wrong way, which is what review is for.

## What I'd lock down

The fourth item below is the post's own conclusion. The first three are what I'd take from it for a team whose agents write or port tests.

1. **Keep one check out of the agent's reach.** Live traffic, if there's an old system to compare against. If not, a suite frozen before the port started. In Claude Code, a deny rule such as `Edit(/tests/**)` in the project's `.claude/settings.json` blocks the built-in editing tools, and recognised shell writes like `sed -i` or `>`, from that directory (a leading slash anchors it to the project, not the filesystem root). The [permissions docs](https://code.claude.com/docs/en/permissions) say these rules don't cover "arbitrary subprocesses that read or write files indirectly", so a script the agent runs can still get there. Treat the rule as a guard against accidents, and keep the frozen copy somewhere the agent's session can't write.
2. **Review the test diff on its own, first.** In a port, a changed assertion is a finding until someone explains it. A loosened equality, a removed field, a `skip`: each needs a reason in the PR, written by a person.
3. **Measure whether the ported tests still bite.** Mutation testing changes the code and checks that a test fails. For a Rust port, [cargo-mutants](https://mutants.rs/using-results.html) reports a surviving change as **missed**: "No test failed with this mutation applied". It won't generate an escaping bug like the one above, and a missed mutant is sometimes harmless, but a module where the ported tests miss much more than the old ones did is where I'd read the assertions first. The old suite's score comes from a different tool on different code, so it's a rough baseline, not a target.
4. **Gate the verifier's green with a person.** A match tells you the outputs agree. In the post's words, it can't say "whether the fix is good enough to ship".

The post's first lesson is "Verification is the new bottleneck", and I'd agree. What I don't know yet is how most teams would do this without a running Python service to replay against. For a greenfield service that agents write from scratch, what plays the part of production?
