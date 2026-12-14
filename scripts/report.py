"""Verify the evidence and generate the site summary and browser rule subset."""
import hashlib
import json
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "bench"))
from score import grade

DATA = Path("site/data")


def read(name):
    return json.loads((DATA / (name + ".json")).read_text())


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def summarize():
    plan = read("plan")
    catalog = json.loads(Path("spec/catalog.json").read_text())
    rules = ("required", "choice", "binding", "shape")
    sha = digest(DATA / "plan.json")
    summary = {"planSha256": sha, "fixtureSha256": digest(Path("bench/key.json")),
               "source": read("source"), "profiles": len(catalog),
               "fields": sum(map(len, catalog.values())),
               "assertions": sum(len(p[r]) for p in plan["probes"] for r in rules)}
    for name in ("planted", "clean", "public"):
        report = read(name)
        assert report["planSha256"] == sha, "Plan changed. Keep recordings from the same plan together."
        exchanges = report["exchanges"]
        searches = [p["resource"] for p in plan["probes"]
                    if p["resource"] not in ("Bundle", "CapabilityStatement")]
        assert [x["request"][5:].split("?")[0] for x in exchanges] == ["metadata", *searches]
        if name == "public":
            assert report["base"] == "https://hapi.fhir.org/baseR4"
            assert all("?_summary=count&_id=fhir-proof-synthetic-" in x["request"]
                       and "entry" not in json.loads(x["body"]) for x in exchanges[1:])
            score = {}
        else:
            score = grade(report, name == "planted")
            assert not score["missed"] and not score["extra"]
        summary[name] = dict(score, recorded=report["recorded"], requests=len(exchanges),
                             findings=sum(len(x["findings"]) for x in exchanges),
                             checks=sum(x["checks"] for x in exchanges),
                             records=sum(len(json.loads(x["body"]).get("entry", [])) for x in exchanges))
    return summary, {p["resource"]: catalog[p["resource"]] for p in plan["probes"]}


if __name__ == "__main__":
    summary, fields = summarize()
    print(json.dumps(summary, indent=2))
    for name, data in (("summary", summary), ("fields", fields)):
        contents = json.dumps(data, separators=(",", ":")) + "\n"
        file = DATA / (name + ".json")
        if "--check" in sys.argv:
            assert file.read_text() == contents, f"Stale {name}"
        else:
            file.write_text(contents)
