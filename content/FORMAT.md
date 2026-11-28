# CCDV-P study site: content contract

Each domain lives in `content/dN/` (N = 1..8) and contains exactly:

- `domain.json`
- one `X.Y.md` file per lesson (one lesson per official blueprint skill)
- `questions.json`

`python3 build.py` (project root) validates everything and compiles it to `public/data.js`.
Run it after writing; fix every error it reports for your domain.

All content is written in English (the exam language). Write original prose: do not copy
sentences from any third-party prep site.

## domain.json

```json
{
  "id": 2,
  "title": "Production Integration, Reliability, and Knowledge Grounding",
  "weight": 20,
  "summary": "Two or three sentences on what the domain tests and how it differs from CCDV-F.",
  "glossary": [
    { "term": "Circuit breaker", "def": "One or two sentences." }
  ]
}
```

12 to 20 glossary terms per domain.

## Lesson file `X.Y.md`

```markdown
---
id: 2.1
title: Reliability Engineering for Claude Services
skill: <the official skill description from the exam guide, verbatim>
---

## What You Need to Know

Two or three short paragraphs: the core mental model.

## <Topic section title>

Free markdown. 4 to 7 topic sections per lesson, 1,200 to 2,000 words per lesson in total.

## In the Exam

How items on this skill are framed, what the distractors look like, where the boundary
with neighbouring skills/domains lies.

## Exam Traps

### <The mistake, phrased as the wrong belief or action>

Two or three sentences: why it is wrong and what the right reading is.

### <next trap>

...

## Quick Reference

- One fact, rule, threshold or decision rule per bullet. 8 to 14 bullets.

## Sources

- [Page title](https://...)
```

Rules:

- Section order is fixed: `What You Need to Know`, topic sections, `In the Exam`,
  `Exam Traps`, `Quick Reference`, `Sources`. These five named headings are mandatory.
- 4 to 6 traps per lesson, each a `###` heading under `## Exam Traps`.
- Supported markdown: paragraphs, `###` sub-headings inside topic sections, `-` bullet
  lists, `1.` numbered lists, fenced code blocks with a language tag, pipe tables,
  `**bold**`, `*italic*`, `` `code` ``, `[text](url)`, and `> ` blockquotes. No HTML, no images.
- Use one running example system per lesson where it helps (a concrete production system).
- Decision tables ("symptom -> cause -> fix", "signal -> action") are valuable: this exam is
  about operating judgement, not parameter recall.
- Where a fact is version-sensitive (model names, limits, beta headers, prices), state it
  with an "as of <month year>" qualifier and only if you verified it in official docs.
  Never invent parameter names, header names, limits or product features. If you cannot
  verify something, describe the principle without the specific value.
- `Sources` lists only pages you actually opened: official Anthropic docs
  (platform.claude.com/docs, code.claude.com/docs, anthropic.com/engineering, claude.com/blog),
  modelcontextprotocol.io, OWASP, NIST, OpenTelemetry. 3 to 8 links.

## questions.json

A JSON array:

```json
[
  {
    "id": "d2-q01",
    "lesson": "2.1",
    "difficulty": 2,
    "stem": "Scenario text ending in a question.",
    "select": 1,
    "options": [
      { "text": "Option text.", "correct": false, "why": "Why it is wrong." },
      { "text": "Option text.", "correct": true,  "why": "Why it is right." },
      { "text": "Option text.", "correct": false, "why": "Why it is wrong." },
      { "text": "Option text.", "correct": false, "why": "Why it is wrong." }
    ]
  }
]
```

Rules:

- Style matches the three official sample questions in section 7 of the exam guide:
  a production scenario (system already live, evidence from traces/metrics/incidents),
  then "Which change best...", "Which action should the team take first?",
  "What is the most likely cause?". Stems are 50 to 110 words.
- `select` is the number of correct options. About 80% of items have `select: 1` with
  4 options. About 20% have `select: 2` with 5 options; their stem ends with
  "(Select TWO.)". The number of `correct: true` options must equal `select`.
- Every distractor is plausible: a real technique misapplied, a fix for a different
  failure, a detect-only control where prevention is asked, a prompt-only fix where a
  deterministic control is needed, or a blunt action (more retries, bigger model,
  disable the feature). No joke options, no "all of the above".
- Options are of similar length; the correct one must not be systematically the longest.
- `why` is one or two sentences per option and explains that specific option.
- `difficulty`: 1 (direct), 2 (standard), 3 (hard, two-step reasoning). Aim for roughly
  20% / 55% / 25%.
- `lesson` must be a lesson id of the domain. Spread items across the lessons.
- Ids are `dN-qNN`, sequential, unique.
- Do not reuse the three official sample questions.
