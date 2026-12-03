#!/usr/bin/env python3
"""Export one Oracle agent run (a Claude Code subagent .jsonl) as a readable Markdown transcript.
Model thinking is left out; long tool inputs/results are cut; local paths, emails, credentials and
person-name fields are redacted. usage: oracle-run-export.py <run.jsonl> <out.md> "<title>"
"""
import json, os, re, sys

src, out, title = sys.argv[1:4]
HOME = os.path.expanduser("~")
CUT_IN, CUT_OUT = 1500, 2500

SECRET_RX = [
    (re.compile(r"(?i)(x-api-key|x-accela-appsecret|x-accela-appid|authorization|api[_-]?key|secret[_-]?key|access[_-]?key|password|passwd|token|bearer)(\"?\s*[:=]\s*\"?|\s+)([A-Za-z0-9._\-/+=]{8,})"), r"\1\2<redacted>"),
    (re.compile(r"\bgh[pousr]_[A-Za-z0-9]{20,}\b"), "<redacted-token>"),
    (re.compile(r"\bgithub_pat_[A-Za-z0-9_]{20,}\b"), "<redacted-token>"),
    (re.compile(r"\bAKIA[0-9A-Z]{16}\b"), "<redacted-aws-key>"),
    (re.compile(r"\bsk-[A-Za-z0-9_\-]{20,}\b"), "<redacted-key>"),
    (re.compile(r"\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b"), "<email>"),
    (re.compile(r"\b\(?\d{3}\)?[-. ]\d{3}[-. ]\d{4}\b"), "<phone>"),
]
TEAM_NAMES = [n for n in os.environ.get("ORACLE_EXPORT_REDACT_NAMES", "").split(",") if n.strip()]  # comma-separated names to redact
TEAM_RX = re.compile(r"(?i)\b(" + "|".join(re.escape(n.strip()) for n in TEAM_NAMES) + r")\b") if TEAM_NAMES else re.compile(r"(?!x)x")
NAME_KEYS = r"(owner|applicant|contact|first_name|last_name|middle_name|full_name|person_name|name_first|name_last|primary_contact|qualifier|agent_name|requestor|submitted_by)"
NAME_RX = re.compile(r'(?i)("?' + NAME_KEYS + r'[A-Za-z_ ]*"?\s*[:=]\s*)("[^"]{1,120}"|[^,\n}|]{1,80})')

def redact(s):
    s = s.replace(HOME, "<home>")
    s = re.sub(r"/private/tmp/claude-\d+/[^\s\"'`)]*", "<scratchpad>", s)
    s = re.sub(r"/var/folders/[^\s\"'`)]*", "<tmp>", s)
    s = re.sub(r"/Users/[A-Za-z0-9._-]+", "<home>", s)
    for rx, rep in SECRET_RX: s = rx.sub(rep, s)
    s = TEAM_RX.sub("<person>", s)
    s = NAME_RX.sub(lambda m: m.group(1) + '"<name>"', s)
    return s

def cut(s, n):
    return s if len(s) <= n else s[:n] + f"\n… [{len(s) - n:,} more characters cut]"

def text_of(c):
    if isinstance(c, str): return c
    if isinstance(c, list):
        return "\n".join(x.get("text", "") if x.get("type") == "text" else f"[{x.get('type')}]" for x in c if isinstance(x, dict))
    return json.dumps(c)

rows = [json.loads(l) for l in open(src) if l.strip()]
ts = [r.get("timestamp") for r in rows if r.get("timestamp")]
lines = [f"# {title}", "",
         "Oracle agent run (elephant-team-kit:oracle), exported from the Claude Code session log.",
         "Model thinking is left out. Long tool inputs and results are cut. Local paths, emails, credentials and person-name fields are redacted.",
         f"Run: {ts[0] if ts else '?'} to {ts[-1] if ts else '?'}.", ""]
first_user = True
for r in rows:
    t, m, when = r.get("type"), r.get("message") or {}, r.get("timestamp", "")
    c = m.get("content")
    if t == "user":
        if isinstance(c, str) or (isinstance(c, list) and any(x.get("type") == "text" for x in c)):
            body = text_of(c)
            if first_user or not body.lstrip().startswith("<system-reminder>"):
                lines += [f"## {'Prompt' if first_user else 'Message'} · {when}", "", cut(redact(body), 20000 if first_user else CUT_OUT), ""]
                first_user = False
        if isinstance(c, list):
            for x in c:
                if x.get("type") == "tool_result":
                    lines += [f"**Result** ({'error' if x.get('is_error') else 'ok'})", "", "```", cut(redact(text_of(x.get("content"))), CUT_OUT).replace("```", "ˋˋˋ"), "```", ""]
    elif t == "assistant" and isinstance(c, list):
        for x in c:
            if x.get("type") == "text" and x.get("text", "").strip():
                lines += [f"## Oracle · {when}", "", redact(x["text"]), ""]
            elif x.get("type") == "tool_use":
                inp = x.get("input", {})
                desc = inp.get("description") if isinstance(inp, dict) else None
                body = inp.get("command") if isinstance(inp, dict) and "command" in inp else json.dumps(inp, ensure_ascii=False, indent=1)
                lines += [f"**Tool: {x.get('name')}**" + (f" — {redact(desc)}" if desc else ""), "", "```", cut(redact(str(body)), CUT_IN).replace("```", "ˋˋˋ"), "```", ""]
open(out, "w").write("\n".join(lines))
print(out, os.path.getsize(out))
