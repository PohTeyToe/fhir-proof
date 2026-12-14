# FHIR Proof

[Replay the run](https://fhir-proof.vercel.app/) · [Model input](site/data/prompt.txt) · [Generated plan](site/data/plan.json) · [Answer key](bench/key.json)

A prescription came back with HTTP 200 and no subject. Which check should catch it? Open the highlighted record and compare it with the clean copy. Then edit the JSON and run the checks yourself.

I built this from the [AI + Java Developer posting](https://devstaff.ca/job-openings/) with AI agents as my dev team. Venuiti and DevStaff weren't involved. All fixture records are synthetic.

## What I measured

| Target | GETs | Records | Checks run | Result |
| --- | ---: | ---: | ---: | --- |
| [Planted](site/data/planted.json) | 11 | 70 | 813 | 50/50 caught, no extra reports |
| [Clean copy](site/data/clean.json) | 11 | 70 | 831 | 0 false alarms |
| [HAPI R4](site/data/public.json) | 11 | 0 | 61 | 0 findings in the capability list and ten zero-count envelopes |

**Zero tuning rounds.** The first plan that reached the benchmark produced these scores. The [initial commit](https://github.com/PohTeyToe/fhir-proof/commit/48a9cc9) fixes the planted changes. The empty detector scored 0/50. Before running the model, I fixed the scorer because Python considers `0 == False`. I [saved the plan](https://github.com/PohTeyToe/fhir-proof/commit/6daf652) before the [first scored run](https://github.com/PohTeyToe/fhir-proof/commit/59da444). After scoring I corrected HL7 link fragments for choice fields and made the saved findings round-trip as ordered lists. The requests, response bodies, plan and verdicts stayed the same.

The agent gets no example test cases. I wrote the fixtures, the answer key, the prompt and four generic rule interpreters. The prompt also states which fields to pick for each rule, so the model's **342 field checks** match the plan `bench/rules_plan.py` derives with no model, list for list. A fresh Sonnet 5.5 run on 2026-12-14 returned the same lists in a different order. The model's own choices are the search order, the page size and the one-line reasons. The score measures the Java checker and the spec gate in front of it more than model judgment. A check runs once per applicable record or envelope. A missing optional field skips its shape check. A hit needs the correct resource type, ID, field and rule. The scorer counts duplicates as extras and fails if a search or record was skipped.

This is a constructed benchmark. The synthetic servers use ten resource templates. Each has five changed records and two unchanged controls, plus a second server with all seven originals. Every planted change is one of the four kinds the checker handles. `catchesUnseenErrorsOfTheFourKindsAndMissesOthers` in [AuditTest](src/test/java/dev/fhirproof/AuditTest.java) adds errors outside the key. New errors of the four kinds are caught. A bad date, a reference to the wrong resource type, nested errors and unknown fields pass unnoticed. The score measures this scope, not performance on arbitrary servers.

## Reproduce the score

Use JDK 21, Maven 3.9, Python 3.10+ and Node 22+. Run from the repository root. The Python scripts use only the standard library.

```sh
python3 bench/score.py --baseline    # check the frozen mutations
python3 bench/score.py               # grade both recordings
python3 bench/rules_plan.py          # compare the model plan with a rules-only plan
python3 scripts/report.py --check    # every table count, plan length, dates and digests
node scripts/parity.mjs              # browser vs Java on 173 records and envelopes
mvn -B -ntp package                  # tests, provider doubles and executable jar
java -jar target/fhir-proof-1.0.0.jar
```

The last command starts Spring Boot at [localhost:8080](http://127.0.0.1:8080). It also exposes a local endpoint for one synthetic resource. It does not call a model or follow references.

```sh
curl -s http://127.0.0.1:8080/api/check -H 'Content-Type: application/json' \
  -d '{"resourceType":"MedicationRequest","status":"active","intent":"order","medicationReference":{"reference":"Medication/example"}}'
```

To reproduce the HTTP run, use the commands below after packaging. They overwrite the corresponding recordings. Use a fresh checkout to keep the published ones. The first command launches two short-lived loopback servers and grades the original plan. The second contacts the [HAPI public test server](https://hapi.fhir.org/) once for metadata and once per type, waiting 1.5 seconds before each search. Skip it for offline work.

```sh
python3 scripts/run.py benchmark
python3 scripts/run.py public
python3 scripts/report.py
```

The public run uses `_summary=count` and a synthetic `_id`. It refuses to save a count response containing entries. Only the CapabilityStatement and Bundle checks apply. The replay uses the original HTTP bodies and selected headers. Its animation uses illustrative timing. See `durationMs` in the recordings for measured request times.

## Generate another plan

[Spring Boot 4.2.0](https://spring.io/projects/spring-boot) runs [Spring AI 2.1.0](https://docs.spring.io/spring-ai/reference/api/chatclient.html). The recorded run used a Spring AI ChatModel adapter for the signed-in Claude CLI. It disabled tools, MCP and session persistence. The model saw only the prompt and the selected public field definitions. No credentials are needed to replay or score it.

```sh
python3 scripts/catalog.py       # fetch and hash-check the HL7 R4 archive
PROVIDER=cli MODEL=claude-sonnet-5-5 python3 scripts/run.py plan
python3 scripts/run.py benchmark
```

The CLI requires an existing subscription with access to the selected model. For a different provider, set `PROVIDER=anthropic` with `ANTHROPIC_API_KEY` or `PROVIDER=openai` with `OPENAI_API_KEY` in your environment. Set `MODEL` to an available chat model. API calls can incur charges. I tested those two clients against local HTTP doubles only.

A new plan can change the result. Keep its reports together. The summary generator refuses mixed plan hashes. The published headline and method describe the original experiment.

## Where the rules come from

1. [catalog.py](scripts/catalog.py) reads HL7's [definitions archive](https://hl7.org/fhir/R4/definitions.json.zip) and keeps 3,599 top-level fields across 146 resource types. It resolves closed code bindings only for supported complete code systems, including explicit code subsets.
2. [Wire](src/main/java/dev/fhirproof/Wire.java) reads the CapabilityStatement. [Planner](src/main/java/dev/fhirproof/Planner.java) retrieves exact StructureDefinition names for searchable types and the response envelopes. Exact names work here because FHIR gives each resource a stable identifier. No vector search is involved.
3. [Plan](src/main/java/dev/fhirproof/Plan.java) rejects invented fields, unsupported rules and duplicate probes. The model cannot supply URLs, expected codes or executable code.
4. [Inspector](src/main/java/dev/fhirproof/Inspector.java) checks mandatory fields, exclusive choices, closed code lists and JSON shape. [Audit](src/main/java/dev/fhirproof/Audit.java) ties each finding to the exchange and an HL7 clause. The browser runs [a small equivalent checker](site/validate.mjs) for edits. No edit leaves the tab.

The demo covers first-page searches and top-level JSON only. It does not validate nested constraints, unknown elements, reference target types, FHIRPath invariants, profiles, all terminology, primitive lexical formats, clinical correctness or certification. Never paste real patient data.

The static site lives in `site/`. HL7 publishes [FHIR R4 under CC0](https://hl7.org/fhir/R4/license.html). FHIR is a registered trademark of HL7 International. Local font licenses ship with [Manrope](site/fonts/manrope-LICENSE.txt) and [IBM Plex Mono](site/fonts/ibm-plex-mono-LICENSE.txt).
