#!/bin/bash
# Status of a full-history Duval mortgage run (run-mortgage-full.sh). Read-only.
# Usage: status-mortgage-full.sh <job dir>
JOB=${1:?job dir}
NODE=${NODE:-node}
alive() { pgrep -f "$1" >/dev/null && echo running || echo STOPPED; }
echo "Driver:  $(alive run-mortgage-full.sh)   Harvest: $(alive harvest-closings.mjs)   Enrich: $(alive enrich-index.mjs)"
echo "Last driver lines:"; tail -3 "$JOB/run-full.log" 2>/dev/null | sed 's/^/  /'
"$NODE" - "$JOB" <<'EOF'
const fs = require("fs"), path = require("path");
const job = process.argv[2];
const read = (f) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return null; } };
const years = fs.existsSync(path.join(job, "years")) ? fs.readdirSync(path.join(job, "years")).filter((f) => f.endsWith(".ready.json")).map((f) => read(path.join(job, "years", f))).filter(Boolean) : [];
const last = (f) => { try { const l = fs.readFileSync(f, "utf8").trimEnd().split("\n"); return JSON.parse(l.at(-1)); } catch { return null; } };
const h = last(path.join(job, "harvest.log.jsonl"));
const indexed = years.reduce((n, y) => n + y.mortgages, 0);
const gaps = years.flatMap((y) => (y.gaps ?? []).map((g) => `${g.kind} ${g.from}`));
console.log(`Index:   ${years.length} years ready (${years.map((y) => y.year).sort().reverse().join(" ")}), ${indexed.toLocaleString()} mortgages; now at ${h?.from ?? h?.day ?? "?"} (${h?.event ?? "?"}, ${h?.t ?? ""})`);
if (gaps.length) console.log(`Gaps:    ${gaps.join(", ")}`);
const stage = path.join(job, "stage", "documents", "FL", "duval");
let staged = 0, todo = 0; const rows = [];
for (const y of years.sort((a, b) => b.year - a.year)) {
  const dir = path.join(stage, y.year);
  const n = fs.existsSync(dir) ? fs.readdirSync(dir).length : 0;
  staged += n; todo += Math.max(0, y.mortgages - n);
  if (n) rows.push(`${y.year} ${n.toLocaleString()}/${y.mortgages.toLocaleString()}`);
}
console.log(`Enrich:  ${staged.toLocaleString()} mortgages staged${rows.length ? " (" + rows.join(", ") + ")" : ""}`);
const e = (() => { try { return fs.readFileSync(path.join(job, "enrich.out"), "utf8").trimEnd().split("\n").reverse().map((l) => { try { return JSON.parse(l); } catch { return null; } }).find((x) => x?.event === "progress"); } catch { return null; } })();
if (e) {
  const perHour = 3600 / e.secondsPerMortgage;
  console.log(`Rate:    ${e.secondsPerMortgage} s per mortgage (${Math.round(perHour).toLocaleString()}/h), last progress ${e.t}`);
  console.log(`Left:    ${todo.toLocaleString()} mortgages in indexed years, about ${(todo / perHour / 24).toFixed(1)} days at this rate (more as older years are indexed)`);
}
let failures = 0; try { failures = fs.readFileSync(path.join(job, "enrich-failures.jsonl"), "utf8").split("\n").filter(Boolean).length; } catch {}
console.log(`Failures: ${failures} (enrich-failures.jsonl)`);
EOF
