# Rx Relay

[Try Rx Relay](https://pohteytoe.github.io/fhir-proof/). The prescriber confirmed “the first one.” A clerk listed two charts. Which one belongs on the prescription? Never enter real patient information.

I built this from the [AI + Java Developer posting](https://devstaff.ca/job-openings/) with AI agents as my dev team. Venuiti and DevStaff weren't involved.

## Two charts. One Rx. Claude chose Creek.

[Held-out note 4](bench/heldout.json#L5) lists Patient/creek first and Patient/frost second. [Claude’s recorded answer](bench/transcript-1797232972652.json) picks Creek. The [context rule](site/context.mjs) leaves the choice open. [Spring AI](src/main/java/dev/fhirproof/Corrections.java) sent the notes without the answer key.

Try **Test Frost**. Java accepts Frost because that exact ID appears in the note. The demo’s answer key catches the wrong chart. **Test Birch** fails the Java check itself. I supplied those two alternatives to [the same Java verifier in a test](src/test/java/dev/fhirproof/PrescriptionTest.java). Neither came from Claude. GitHub Pages repeats that ID check in the browser.

Choose **Back to Creek**, then **Approve Creek**. The jay carries the slip past the barrier. **See the JSON** selects the new `subject.reference`. Undo restores the previous sample. Only a recorded choice that passes the ID check and matches the key can reach approval. A real clerk wouldn’t have an answer key. Checking for an ID alone cannot identify the right person.

To reproduce the three ID decisions, run `mvn -B -ntp -Dtest=PrescriptionTest test` and `node scripts/prescription.mjs`. The second command also compares every saved answer with the raw transcripts. [Run the lab](#run-the-lab) to regenerate the export and compare all 34 prescription cases with Spring Boot.

## Which definition does Patient?identifier use?

[Venuiti’s case study](https://venuitihealth.com/venuiti-cafex-implementation/) prompted the question. I checked only Canada Health Infoway’s public CA:FeX files. I didn’t test Venuiti’s server.

On December 14, 2026, I checked 2.0.0, 2.1.0-DFT-Ballot, 2.2.0-DFT and 2.2.0-DFT-Ballot. In each package, the server CapabilityStatement requires Patient search by identifier. No resource in that package defines the exact URL it cites. HL7’s R4 validator reports this as information. It reports four missing [SearchParameter.status fields](https://hl7.org/fhir/R4/searchparameter-definitions.html#SearchParameter.status) as errors.

Two separate checks found one extra h in the DiagnosticReport category URL per package and five differences between the declared reference search type and the [R4 field types](https://hl7.org/fhir/R4/composition-definitions.html). The checker reads the seven published Bundle paths. It doesn’t run a general FHIRPath engine. The patient filter keeps the subject Reference, and the next step in the patient-identifier path selects [Reference.identifier](https://hl7.org/fhir/R4/references-definitions.html#Reference.identifier). Author and patient both yield References.

Run `node scripts/cafex.mjs` with Node 22+, tar and Java 21+ to download the pinned packages and HL7 validator 7.0.10. It loads each package as an implementation guide with terminology service calls off, checks the 12 files shown and writes [compact reports and browser inputs](site/data/cafex). The validator caches dependencies in your FHIR package cache. Report times vary. Use `node scripts/cafex.mjs --replay` to download the packages and reuse the recorded reports. The browser runs [the same checks](site/cafex.mjs) on the saved fields and URL index. Source locations refer to the original archive, with line and column for single-line ballots.

## Where the prescription came from

[Venuiti’s public ePrescription example](https://venuitihealth.com/eprescribing/#e-prescribing-canada) shows e-Rx #A4-90217 with a name on the Patient line. Venuiti describes [structured delivery to a pharmacy](https://venuitihealth.com/eprescribing/#patient-safety), [Canada Health Infoway standards](https://venuitihealth.com/eprescribing/#canadian-health-standards) and [side-by-side conformance testing](https://venuitihealth.com/conformance-tooling/).

I borrowed the sample number. I made up the callback, pharmacy and order, starting with a Group reference as in the recorded prompt. In the editor, **Name only** represents the visible line as `subject.display` with a fictional name. No reference appears in that input, so the checker reports **Unverified**. The slip is a public illustration. I have no access to Venuiti’s underlying message and did not test its product. No result here implies a defect or a requirement for Venuiti to use the Canadian draft.

## What the structural checks cover

For MedicationRequest.subject, [FHIR R4](https://hl7.org/fhir/R4/medicationrequest-definitions.html#MedicationRequest.subject) requires a single reference and allows Patient or Group. [HL7 Canada's draft](https://github.com/HL7-Canada/ca-baseline/blob/c3c630dc1c94e5c0d002cd123d2e4afabb101ae6/input/resources/structuredefinition-profile-medicationrequest.json#L113-L119) narrows the target to its Patient profile. A group clears the base check and fails that restriction. The draft is a test case. This demo makes no claim about any deployed pharmacy, national mandate or certification.

Passing the structural checks alone never triggers delivery. No prescription travels anywhere. [Spring Boot](src/main/java/dev/fhirproof/Proof.java) runs [the Java checker](src/main/java/dev/fhirproof/Prescription.java) and exports [the examples and their results](site/data/lab.json). The public site is static. It verifies the samples against [the browser checker](site/prescription.mjs) before showing them. Edits stay in the tab. Locally, POST a synthetic order to `/api/prescription` for a fresh Java result.

In an R4 resource, [Reference.type](https://hl7.org/fhir/R4/references.html#type) takes the resource code, such as `Patient`. The absolute StructureDefinition URL fails both checks. The separate `reference` field can still contain an absolute FHIR URL.

A pass means the selected checks succeeded. The checker tests required fields, exclusive choices, top-level JSON shapes, closed status, intent and priority codes, and the subject's literal target type. Only that last target restriction changes for Canada. It does not fetch the Patient or validate its profile. It does not run a full FHIR validator or assess clinical safety.

Green requires a readable Patient or Group reference and a simple order with a text-only medication or a literal Medication reference. Optional id and priority are supported. Unknown fields, additional structures and references we cannot interpret get **Unverified** unless a known failure already applies. A malformed paste clears the prior verdict. The subject buttons replace the whole subject with sample data. Reset replaces the whole record.

## What the model contributes

At the counter, the clerk withdrew the Glade chart. The context rule picks it anyway. Claude abstained. Open any numbered note to compare the rule and the recording. A cross marks a rule miss. I underlined clues in the notes. Gold marks Claude’s choice on the pad. No suggestion can change a pasted record. The model makes no conformance decisions.

**Write a note** runs the [context rule](site/context.mjs) on your own fictional text in the browser. Use IDs like `Patient/fern`. Start with the selected note or a blank page. There's no key or model call for your text, and the rule can't write to the prescription.

In the editor, **Try a bad status** sets the status to `ready`. Follow the finding to the R4 codes and replace it with `active`. Copy either version for a regression test. Reset restores the Group sample.

| Fictional notes | Claude Sonnet 5.5 | Context rule | Always abstain |
| --- | ---: | ---: | ---: |
| [Original](bench/notes.json) · [transcript](bench/transcript-1797229688291.json) | 12/12 | 11/12 | 5/12 |
| [Held out](bench/heldout.json) · [transcript](bench/transcript-1797232972652.json) | 12/12 | 8/12 | 5/12 |

Each exact chart or correct abstention earns one point. The original [key](https://github.com/PohTeyToe/fhir-proof/commit/45bcd67) predates the recording, but I cannot rule out earlier tuning. I used the original notes to design the context rule. It looks for uncertainty, excludes contacts and rejected charts, prefers explicit directions, and requires one remaining choice.

I [froze that rule](https://github.com/PohTeyToe/fhir-proof/commit/ad57c37) before writing the second set. I then [committed the held-out notes and key](https://github.com/PohTeyToe/fhir-proof/commit/0da30ee) and ran Claude **once** on that set with the same prompt. Each transcript contains the system instruction, notes without labels and raw answer. In one new note the prescriber confirmed the first of two charts. Claude chose the first and the rule abstained. The examples are small and hand-written. They cannot establish performance on real notes.

## Run the lab

Use JDK 21 or newer, Maven 3.9, Python 3.10+ and Node 22+. From the repository root, the following commands reproduce the page's data and counts without calling a model.

```sh
python3 scripts/profile.py     # network, verify R4 release, definitions and pinned Canadian target
python3 scripts/report.py --check  # check the field rows, code lists and cardinalities
mvn -B -ntp package
java -jar target/fhir-proof-1.0.0.jar --mode=lab   # replay both recordings and run the context rule
node scripts/parity.mjs        # parse app.js, rescore the notes, check both sets of fixtures
git diff --exit-code -- site/data
java -jar target/fhir-proof-1.0.0.jar
```

Open [localhost](http://127.0.0.1:8080). In another shell run `node scripts/prescription.mjs --api` to compare the browser results with the running Java service. It checks the original 25 cases with the corrected URL expectation, the four displayed samples and five extra reference cases, 34 in all. Set PROOF_PORT if Spring uses a different port. The Canadian data comes from [HL7 Canada](https://github.com/HL7-Canada/ca-baseline/tree/c3c630dc1c94e5c0d002cd123d2e4afabb101ae6), pinned so later edits cannot silently change a verdict.

For a new recording with an existing signed-in Claude CLI subscription, run `java -jar target/fhir-proof-1.0.0.jar --mode=notes --set=notes` or use `--set=heldout`. The program writes a new timestamped transcript before validating the response. Add `--transcript=PATH` for the original or `--heldout=PATH` for the second set to the lab export command. New calls can give different answers.

After changing a browser module or stylesheet, run `node scripts/assets.mjs --write` and commit the updated imports. The parity check verifies these content hashes so returning visitors get the right scripts with a new page.

## Check the page in Chromium

With Spring running, use the commands below in a second shell. If Playwright Core and its Chromium binary are already available, skip the install steps. Pass a preview URL after the script name to run the same checks there.

```sh
npm install --no-save --package-lock=false playwright-core@1.60.0
npx playwright-core install chromium
node scripts/browser.mjs
```

The script saves the scene in `target/` at load and five seconds later for 1440 × 900 and 390 × 844. It compares pixels whose summed absolute RGB difference exceeds 65. The jay has to arrive and settle. The still frames must match at rest and on pause. It also clicks through the samples, the recorded answers, the local note rule, the editable order and the code repair. It checks for unwanted requests, console errors, horizontal scrolling and motion under reduced motion.

## Original search benchmark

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

The public run uses `_summary=count` and a synthetic `_id`. It refuses to save a count response containing entries. Only the CapabilityStatement and Bundle checks apply. The files retain the original HTTP bodies and selected headers. See `durationMs` in the recordings for measured request times.

## Generate another plan

[Spring Boot 4.2.0](https://spring.io/projects/spring-boot) runs [Spring AI 2.1.0](https://docs.spring.io/spring-ai/reference/api/chatclient.html). The recorded run used a Spring AI ChatModel adapter for the signed-in Claude CLI. It disabled tools, MCP and session persistence. The model saw only the prompt and the selected public field definitions. No credentials are needed to replay or score it.

```sh
python3 scripts/catalog.py       # fetch and hash-check the HL7 R4 archive
PROVIDER=cli MODEL=claude-sonnet-5-5 python3 scripts/run.py plan
python3 scripts/run.py benchmark
```

The CLI requires an existing subscription with access to the selected model. For a different provider, set `PROVIDER=anthropic` with `ANTHROPIC_API_KEY` or `PROVIDER=openai` with `OPENAI_API_KEY` in your environment. Set `MODEL` to an available chat model. API calls can incur charges. I tested those two clients against local HTTP doubles only.

A new plan can change the result. Keep its reports together. The summary generator refuses mixed plan hashes. The table above describes the original experiment.

## Where the rules come from

1. [catalog.py](scripts/catalog.py) reads HL7's [definitions archive](https://hl7.org/fhir/R4/definitions.json.zip) and keeps 3,599 top-level fields across 146 resource types. It resolves closed code bindings only for supported complete code systems, including explicit code subsets.
2. [Wire](src/main/java/dev/fhirproof/Wire.java) reads the CapabilityStatement. [Planner](src/main/java/dev/fhirproof/Planner.java) retrieves exact StructureDefinition names for searchable types and the response envelopes. Exact names work here because FHIR gives each resource a stable identifier. No vector search is involved.
3. [Plan](src/main/java/dev/fhirproof/Plan.java) rejects invented fields, unsupported rules and duplicate probes. The model cannot supply URLs, expected codes or executable code.
4. [Inspector](src/main/java/dev/fhirproof/Inspector.java) checks mandatory fields, exclusive choices, closed code lists and JSON shape. [Audit](src/main/java/dev/fhirproof/Audit.java) ties each finding to the exchange and an HL7 clause. The browser runs [a small equivalent checker](site/validate.mjs) for edits. No edit leaves the tab.

The original search benchmark covers first-page searches and top-level JSON only. It does not validate nested constraints, unknown elements, reference target types, FHIRPath invariants, profiles, all terminology, primitive lexical formats, clinical correctness or certification. Never paste real patient data.

The static site lives in `site/`. HL7 publishes [FHIR R4 under CC0](https://hl7.org/fhir/R4/license.html). FHIR is a registered trademark of HL7 International. Local font licenses ship with [Manrope](site/fonts/manrope-LICENSE.txt) and [IBM Plex Mono](site/fonts/ibm-plex-mono-LICENSE.txt).
