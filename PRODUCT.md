# Rx Relay

**Register** Product.

A CTO opens the link and wants to ask how to add a new Canadian constraint to their team's regression tests.

A developer testing an e-prescribing integration can find out why a prescription fails, fix the record and take the JSON back to their test suite. The reader should be able to do that on a phone with no account, setup or patient data.

## Four moments worth a conversation

- **The crossing.** A Group clears the R4 subject check and stops at the Canadian draft. An e-prescribing CTO can point to the exact profile change that would break an integration.
- **The callback.** Two charts are on the transfer sheet. The prescriber confirmed “the first one.” Pick a chart, replay Claude's recorded choice in the original words and approve the change. A CTO can see where language matters and where to put a human decision before a write.
- **The wrong chart.** Open the very next held-out note. The context rule picks the one chart the clerk withdrew. Claude leaves it alone. A CTO can inspect the cost of a false match, then try to fool the frozen rule with a made-up note.
- **The tear-off test case.** Break a field, jump from the finding to its value, repair it with a code from the spec and copy the order. A CTO can take the failing and passing versions back to a regression suite.

## Follow the prescription

1. Start with the visible Patient line on [Venuiti’s sample slip](https://venuitihealth.com/eprescribing/#e-prescribing-canada). In our synthetic record a name alone leaves the reference type unverified.
2. Watch a blue jay carry the order toward a fictional lakeside pharmacy. Compare Patient, Group and Missing against the [R4 subject definition](https://hl7.org/fhir/R4/medicationrequest-definitions.html#MedicationRequest.subject) and the [Canadian draft](https://github.com/HL7-Canada/ca-baseline/blob/c3c630dc1c94e5c0d002cd123d2e4afabb101ae6/input/resources/structuredefinition-profile-medicationrequest.json#L113-L119).
3. At the counter, decide whose chart the clerk meant. Review the recorded answer and the key. Apply it to the sample or leave it alone. Try another case in the file or write a note for the local rule.
4. Inspect the same order. Paste a synthetic order, follow the rule beside the broken field and copy the result.
5. Follow the order back to the Java service, the Spring AI recording and the tests. Make it clear who built this and who didn't.

## Acceptance

- The first screen holds the working order and about sixty words or fewer.
- The jay arrives once and rests. The barrier changes with the result. Pause stops the flight. Reduced motion shows final states immediately. Nothing loops at rest.
- The subject buttons recalculate the result on the first click.
- The JSON editor checks a visitor's own synthetic order in the browser.
- The working document is a FHIR MedicationRequest.
- The short finding above has a link to each source beside the result.
- Label the draft, limited coverage and recorded model at the point of use. Anything outside coverage stays unverified. A visitor's own note stays local, has no key and cannot rewrite an order.
- At 390 pixels the controls and both results fit without horizontal scrolling.

## What to borrow and avoid

PathoScan makes a failure visible before the instructions. Luca Theory lets a gesture change the answer. Permalution carries a selection into a form. Philantrix puts the actual working document on screen. Here the illustration, rules and editor must follow one record.

Refund Once shows the precise point of failure. Length Drift keeps the evidence beside the control. Autonomy Dial lets the reader try a different policy immediately. PolicyMe ties the choice to a person and gives the scene room to move. ShyftLabs puts a technical diagram first. Start with a person and a delivery here. Keep the editor, scores and source passages below it.

Quminex opens with a timeline of workers. The old FHIR Proof opens with a perfect score on planted errors. Neither tells a developer what to try first. Keep the benchmark in the repository. No run matrix, introductory essay, fake server traffic or claim that a partial check certifies an order.
