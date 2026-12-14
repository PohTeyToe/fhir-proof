# Rx Relay

**Register** Product.

A CTO opens the link and wants to ask how to add a new Canadian constraint to their team's regression tests.

A developer testing an e-prescribing integration can find out why a prescription fails, fix the record and take the JSON back to their test suite. The reader should be able to do that on a phone with no account, setup or patient data.

## What should surprise them

- An order for a group clears the FHIR R4 subject check and stops at the Canadian Baseline check. Watch the prescription travel between the clinic and pharmacy. Pause it, switch the subject to a patient and see the same order clear both checks.
- Remove the subject. Now both object. Follow the finding straight to the cardinality in HL7's definition. Change another field or paste a made-up MedicationRequest and get fresh results on each edit. Keep the draft profile label beside the result.
- Try a sample correction note that names two charts. Which one did the clerk rule out? Compare the recorded Spring AI answer with a reference matcher, inspect the change and apply it. An ambiguous note should leave the order alone. Java checks the record without the model.

## Follow the prescription

1. Start with the visible Patient line on [Venuiti’s sample slip](https://venuitihealth.com/eprescribing/#e-prescribing-canada). In our synthetic record a name alone leaves the reference type unverified.
2. Watch a blue jay carry the order toward a fictional lakeside pharmacy. Compare Patient, Group and Missing against the [R4 subject definition](https://hl7.org/fhir/R4/medicationrequest-definitions.html#MedicationRequest.subject) and the [Canadian draft](https://github.com/HL7-Canada/ca-baseline/blob/c3c630dc1c94e5c0d002cd123d2e4afabb101ae6/input/resources/structuredefinition-profile-medicationrequest.json#L113-L119).
3. Paste a synthetic order. Read the rule beside the broken field. Edit the order and copy the result.
4. Decide whose chart the clerk meant. Compare your reading with the frozen answer, then inspect and try the recorded suggestion.

## Acceptance

- The first screen holds the working order and about sixty words or fewer.
- The order moves on load. Pause stops it. Reduced motion keeps it still.
- The subject buttons recalculate the result on the first click.
- The JSON editor checks a visitor's own synthetic order in the browser.
- The working document is a FHIR MedicationRequest.
- The short finding above has a link to each source beside the result.
- Label the draft, limited coverage and recorded model at the point of use. Anything outside coverage stays unverified.
- At 390 pixels the controls and both results fit without horizontal scrolling.

## What to borrow and avoid

PathoScan makes a failure visible before the instructions. Luca Theory lets a gesture change the answer. Permalution carries a selection into a form. Philantrix puts the actual working document on screen. Here the illustration, rules and editor must follow one record.

Refund Once shows the precise point of failure. Length Drift keeps the evidence beside the control. Autonomy Dial lets the reader try a different policy immediately. PolicyMe ties the choice to a person and gives the scene room to move. ShyftLabs puts a technical diagram first. Start with a person and a delivery here. Keep the editor, scores and source passages below it.

Quminex opens with a timeline of workers. The old FHIR Proof opens with a perfect score on planted errors. Neither tells a developer what to try first. Keep the benchmark in the repository. No run matrix, introductory essay, fake server traffic or claim that a partial check certifies an order.
