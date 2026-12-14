"""Build the plan with no model by applying the prompt's selection rules to the HL7 rows.

The prompt tells the model to pick every mandatory field, every single-value [x] field,
every field with a closed code list, and every resource-specific field for shape. This
script does that mechanically and compares the result with the recorded model plan.
"""
import json
from pathlib import Path

INHERITED = {"id", "meta", "implicitRules", "language", "text", "contained", "extension", "modifierExtension"}
RULES = {
    "required": lambda name, f: f["min"] == 1,
    "choice": lambda name, f: name.endswith("[x]") and f["max"] == "1",
    "binding": lambda name, f: bool(f.get("codes")),
    "shape": lambda name, f: name not in INHERITED,
}

catalog = json.loads(Path("spec/catalog.json").read_text())
plan = json.loads(Path("site/data/plan.json").read_text())
differences = 0
for probe in plan["probes"]:
    fields = catalog[probe["resource"]]
    for rule, keep in RULES.items():
        derived = {name for name, spec in fields.items() if keep(name, spec)}
        if derived != set(probe[rule]):
            differences += 1
            print(probe["resource"], rule, "model only:", sorted(set(probe[rule]) - derived),
                  "rules only:", sorted(derived - set(probe[rule])))
total = sum(len(p[r]) for p in plan["probes"] for r in RULES)
print(f"Model plan: {total} checks. Field lists that differ from the rules-only plan: {differences}.")
