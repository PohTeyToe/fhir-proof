"""Grade exact tuples independently of the agent. A second hit is an extra."""
import collections
import json
import sys
from pathlib import Path
from fixture import BLUEPRINTS, KEY, records


def canonical(value):
    # Python equates False with 0. FHIR JSON distinguishes them.
    return json.dumps(value, sort_keys=True)


def expected():
    assert set(KEY) == set(BLUEPRINTS)
    answers = []
    for kind in KEY:
        clean = records(kind, False)
        planted = records(kind, True)
        for (good, _), (bad, case) in zip(clean, planted, strict=True):
            assert good["id"] == bad["id"]
            assert (canonical(good) != canonical(bad)) == bool(case)
            if case:
                answers.append((kind, bad["id"], case[0], case[1]))
    assert len(set(answers)) == len(answers) == 50
    return collections.Counter(answers)


def grade(report, planted):
    wanted = expected() if planted else collections.Counter()
    hits = collections.Counter()
    seen = []
    for exchange in report["exchanges"]:
        assert exchange["status"] == 200 and exchange["request"].startswith("GET /")
        payload = json.loads(exchange["body"])
        if payload["resourceType"] == "Bundle":
            kind = exchange["request"].split("/")[1].split("?")[0]
            actual = [e["resource"] for e in payload["entry"]]
            assert canonical(actual) == canonical([r for r, _ in records(kind, planted)])
            seen.append(kind)
        for f in exchange["findings"]:
            lower = f["resource"].lower()
            fragment = f["resource"] + "." + f["field"].replace("[x]", "_x_")
            assert f["clause"] == f"https://hl7.org/fhir/R4/{lower}-definitions.html#{fragment}"
            assert f["expected"]
            hits[(f["resource"], f["id"], f["field"], f["rule"])] += 1
    assert sorted(seen) == sorted(KEY), "Skipped or duplicated a search"
    assert len(report["exchanges"]) == len(KEY) + 1
    assert report["exchanges"][0]["request"] == "GET /metadata"
    return {"caught": (hits & wanted).total(), "planted": wanted.total(),
            "missed": list((wanted - hits).elements()), "extra": list((hits - wanted).elements())}


if __name__ == "__main__":
    if "--baseline" in sys.argv:
        print(f"Empty detector: 0/{expected().total()} caught. No server claims.")
    else:
        folder = Path(sys.argv[1] if len(sys.argv) > 1 else "site/data")
        scores = {name: grade(json.loads((folder / f"{name}.json").read_text()), name == "planted")
                  for name in ("planted", "clean")}
        print(json.dumps(scores, indent=2))
        sys.exit(any(s["missed"] or s["extra"] for s in scores.values()))
