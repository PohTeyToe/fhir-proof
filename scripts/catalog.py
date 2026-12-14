"""Pin HL7's published R4 definitions and project their top-level field rules."""
import hashlib
import io
import json
from pathlib import Path
from urllib.request import urlopen
from zipfile import ZipFile

ARCHIVE = "https://hl7.org/fhir/R4/definitions.json.zip"
SHA = "ecd74b1d57d86869992b4171e490d1a3fcebb8877110756b73f7be0f7159f534"


def concepts(nodes):
    for node in nodes:
        yield node["code"]
        yield from concepts(node.get("concept", []))


def closed_binding(element, db):
    binding = element.get("binding", {})
    if binding.get("strength") != "required" or element["type"][0]["code"] != "code":
        return {}
    uri = binding["valueSet"].split("|")[0]
    compose = db.get(uri, {}).get("compose", {})
    included = compose.get("include", [])
    if len(included) != 1 or compose.get("exclude") or compose.get("inactive"):
        return {}
    part = included[0]
    if "system" not in part or set(part) - {"system", "concept"}:
        return {}
    system = db.get(part["system"], {})
    if system.get("content") != "complete" or not system.get("caseSensitive"):
        return {}
    codes = list(concepts(part.get("concept", system["concept"])))
    return {"binding": uri.rsplit("/", 1)[1], "codes": codes} if codes else {}


def extract(archive):
    def resources(file):
        return (entry["resource"] for entry in json.loads(archive.read(file))["entry"])

    db = {r["url"]: r for r in resources("valuesets.json") if "url" in r}
    result = {}
    for r in resources("profiles-resources.json"):
        if r.get("kind") != "resource" or r["abstract"] or r["type"] != r["id"]:
            continue
        fields = {}
        for e in r["snapshot"]["element"]:
            if e["path"].count(".") != 1 or not e.get("type"):
                continue
            types = [t["code"].rsplit(".", 1)[-1] if t["code"].startswith("http") else t["code"]
                     for t in e["type"]]
            fields[e["path"].split(".")[1]] = {
                "min": e["min"], "max": e["max"], "types": types,
                **closed_binding(e, db)
            }
        result[r["type"]] = fields
    return result


if __name__ == "__main__":
    with urlopen(ARCHIVE, timeout=90) as response:
        raw = response.read()
    if hashlib.sha256(raw).hexdigest() != SHA:
        raise ValueError("HL7 archive changed. Review before updating the pin.")
    catalog = extract(ZipFile(io.BytesIO(raw)))
    Path("spec").mkdir(exist_ok=True)
    Path("spec/catalog.json").write_text(json.dumps(catalog, separators=(",", ":")) + "\n")
    print(len(catalog), "resource definitions,", sum(map(len, catalog.values())), "fields")
