# A prescription that passes one check and fails another

A developer testing an e-prescribing integration can find out why a prescription fails, fix the record and take the JSON back to their test suite. The reader should be able to do that on a phone with no account, setup or patient data.

## What should surprise them

- An order for a group clears the FHIR R4 subject check and stops at the Canadian Baseline check. Watch the prescription travel between the clinic and pharmacy. Pause it, switch the subject to a patient and see the same order clear both checks.
- Remove the subject. Now both object. Follow the finding straight to the cardinality in HL7's definition. Change another field or paste a made-up MedicationRequest and get fresh results on each edit. Keep the draft profile label beside the result.
- Try a sample correction note that names two charts. Which one did the clerk rule out? Compare the recorded Spring AI answer with a reference matcher, inspect the change and apply it. An ambiguous note should leave the order alone. Java checks the record without the model.

## What to borrow and avoid

PathoScan makes a failure visible before the instructions. Luca Theory lets a gesture change the answer. Permalution carries a selection into a form. Philantrix puts the actual working document on screen. Here the illustration, rules and editor must follow one record.

Quminex opens with a timeline of workers. The old FHIR Proof opens with a perfect score on planted errors. Neither tells a developer what to try first. Keep the benchmark in the repository. No run matrix, introductory essay, fake server traffic or claim that a partial check certifies an order.
