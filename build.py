#!/usr/bin/env python3
"""Validate content/dN/* and compile it to public/data.js.

Usage: python3 build.py [--only N]   (--only validates a single domain, no output written)
"""
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
CONTENT = ROOT / "content"
OUT = ROOT / "public" / "data.js"

BLUEPRINT = {
    1: ("Advanced Agent Architecture and Orchestration", 17, ["1.1", "1.2", "1.3", "1.4"]),
    2: ("Production Integration, Reliability, and Knowledge Grounding", 20, ["2.1", "2.2", "2.3", "2.4"]),
    3: ("Observability and Production Monitoring", 12, ["3.1", "3.2", "3.3"]),
    4: ("Advanced Debugging and Incident Response", 10, ["4.1", "4.2"]),
    5: ("Evaluation Engineering and Quality Assurance", 12, ["5.1", "5.2", "5.3"]),
    6: ("Cost and Latency Optimization at Scale", 8, ["6.1", "6.2"]),
    7: ("Runtime Guardrails and Production Security", 11, ["7.1", "7.2", "7.3"]),
    8: ("Agent Fleet Operations for Software Delivery", 10, ["8.1", "8.2", "8.3", "8.4"]),
}
FIXED = ["What You Need to Know", "In the Exam", "Exam Traps", "Quick Reference", "Sources"]


def split_h2(body):
    """Split markdown on '## ' headings, ignoring fenced code blocks."""
    sections, title, buf, fenced = [], None, [], False
    for line in body.split("\n"):
        if line.lstrip().startswith("```"):
            fenced = not fenced
        if not fenced and line.startswith("## "):
            if title is not None:
                sections.append((title, "\n".join(buf).strip()))
            title, buf = line[3:].strip(), []
        else:
            buf.append(line)
    if title is not None:
        sections.append((title, "\n".join(buf).strip()))
    return sections


def parse_lesson(path, errs):
    raw = path.read_text(encoding="utf-8")
    m = re.match(r"^---\n(.*?)\n---\n(.*)$", raw, re.S)
    if not m:
        errs.append(f"{path.name}: missing front matter")
        return None
    meta = {}
    for line in m.group(1).split("\n"):
        if ":" in line:
            k, v = line.split(":", 1)
            meta[k.strip()] = v.strip()
    for k in ("id", "title", "skill"):
        if not meta.get(k):
            errs.append(f"{path.name}: front matter lacks '{k}'")
    sections = split_h2(m.group(2))
    names = [t for t, _ in sections]
    for f in FIXED:
        if names.count(f) != 1:
            errs.append(f"{path.name}: needs exactly one '## {f}' section")
    if errs:
        return None
    by = dict(sections)
    topics = [{"title": t, "body": b} for t, b in sections if t not in FIXED]
    if not 3 <= len(topics) <= 9:
        errs.append(f"{path.name}: {len(topics)} topic sections (want 4-7)")
    traps = []
    for chunk in re.split(r"^### ", by["Exam Traps"], flags=re.M)[1:]:
        head, _, rest = chunk.partition("\n")
        traps.append({"title": head.strip(), "body": rest.strip()})
    if not 3 <= len(traps) <= 8:
        errs.append(f"{path.name}: {len(traps)} exam traps (want 4-6)")
    quick = [re.sub(r"^[-*]\s+", "", l).strip() for l in by["Quick Reference"].split("\n") if re.match(r"^[-*]\s+", l)]
    if len(quick) < 6:
        errs.append(f"{path.name}: {len(quick)} quick-reference bullets (want 8-14)")
    sources = [{"title": t, "url": u} for t, u in re.findall(r"\[([^\]]+)\]\((https?://[^)\s]+)\)", by["Sources"])]
    if len(sources) < 2:
        errs.append(f"{path.name}: {len(sources)} sources (want 3-8)")
    words = len(re.findall(r"\w+", m.group(2)))
    if words < 900:
        errs.append(f"{path.name}: only {words} words (want 1,200-2,000)")
    return {
        "id": meta["id"], "title": meta["title"], "skill": meta["skill"],
        "overview": by["What You Need to Know"], "sections": topics,
        "inTheExam": by["In the Exam"], "traps": traps, "quickRef": quick,
        "sources": sources, "words": words,
    }


def check_questions(n, qs, lesson_ids, errs):
    seen = set()
    for i, q in enumerate(qs):
        tag = f"questions.json[{i}] {q.get('id', '?')}"
        for k in ("id", "lesson", "stem", "select", "options"):
            if k not in q:
                errs.append(f"{tag}: missing '{k}'")
        if errs and any(e.startswith(tag) for e in errs):
            continue
        if not re.fullmatch(rf"d{n}-q\d\d", q["id"]) or q["id"] in seen:
            errs.append(f"{tag}: bad or duplicate id")
        seen.add(q["id"])
        if q["lesson"] not in lesson_ids:
            errs.append(f"{tag}: unknown lesson {q['lesson']}")
        opts = q["options"]
        correct = sum(1 for o in opts if o.get("correct") is True)
        if q["select"] not in (1, 2) or correct != q["select"]:
            errs.append(f"{tag}: select={q['select']} but {correct} correct options")
        want = 4 if q["select"] == 1 else 5
        if len(opts) != want:
            errs.append(f"{tag}: {len(opts)} options (want {want})")
        for o in opts:
            if not o.get("text") or not o.get("why") or not isinstance(o.get("correct"), bool):
                errs.append(f"{tag}: option lacks text/why/correct")
                break
        if q["select"] == 2 and "select two" not in q["stem"].lower():
            errs.append(f"{tag}: multi-response stem must end with '(Select TWO.)'")
        q.setdefault("difficulty", 2)


def build_domain(n):
    errs = []
    d = CONTENT / f"d{n}"
    title, weight, lesson_ids = BLUEPRINT[n]
    if not d.is_dir():
        return None, [f"content/d{n}/ is missing"]
    try:
        dom = json.loads((d / "domain.json").read_text(encoding="utf-8"))
    except Exception as e:  # noqa: BLE001
        return None, [f"domain.json: {e}"]
    if dom.get("id") != n or dom.get("weight") != weight or dom.get("title") != title:
        errs.append(f"domain.json: id/title/weight must be {n} / {title!r} / {weight}")
    if len(dom.get("glossary", [])) < 8:
        errs.append("domain.json: fewer than 8 glossary terms (want 12-20)")
    lessons = []
    for lid in lesson_ids:
        p = d / f"{lid}.md"
        if not p.exists():
            errs.append(f"{lid}.md is missing")
            continue
        le = []
        lesson = parse_lesson(p, le)
        errs += le
        if lesson:
            if lesson["id"] != lid:
                errs.append(f"{lid}.md: front matter id is {lesson['id']}")
            lessons.append(lesson)
    try:
        qs = json.loads((d / "questions.json").read_text(encoding="utf-8"))
        check_questions(n, qs, lesson_ids, errs)
    except Exception as e:  # noqa: BLE001
        qs = []
        errs.append(f"questions.json: {e}")
    return {
        "id": n, "title": title, "weight": weight, "summary": dom.get("summary", ""),
        "glossary": dom.get("glossary", []), "lessons": lessons, "questions": qs,
    }, errs


def main():
    only = int(sys.argv[2]) if len(sys.argv) > 2 and sys.argv[1] == "--only" else None
    domains, failed = [], False
    for n in ([only] if only else sorted(BLUEPRINT)):
        dom, errs = build_domain(n)
        if errs:
            failed = True
            print(f"[d{n}] {len(errs)} problem(s):")
            for e in errs:
                print(f"   - {e}")
        if dom:
            multi = sum(1 for q in dom["questions"] if q.get("select") == 2)
            print(f"[d{n}] {len(dom['lessons'])} lessons, {len(dom['questions'])} questions "
                  f"({multi} multi), {len(dom['glossary'])} terms, "
                  f"{sum(l['words'] for l in dom['lessons'])} words")
            domains.append(dom)
    if only:
        sys.exit(1 if failed else 0)
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text("window.CCDVP_DATA = " + json.dumps({"domains": domains}, ensure_ascii=False) + ";\n",
                   encoding="utf-8")
    print(f"wrote {OUT} ({OUT.stat().st_size // 1024} KB)" + (" WITH PROBLEMS ABOVE" if failed else ""))


if __name__ == "__main__":
    main()
