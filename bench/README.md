# What counts as a hit

The target is 50 of 50 with no extra reports on either server. Each change has one expected resource type, ID, R4 field and rule. An alert on the wrong field or for the wrong reason counts as both an extra and a miss. A duplicate costs an extra. Skipping a response invalidates the run.

The two HTTP servers share the same records and IDs. On one, each row in key.json changes a different record. A null deletes a field. Two additional records per type stay unchanged. Sorting by hashed ID mixes them in. The servers implement a small search fixture, not the whole FHIR API. A clean record means it passes the checks in scope.

Run `python3 bench/score.py --baseline` to check the answer key against an empty detector. Run `python3 bench/score.py` on the finished recordings. Keep the key and all sample records out of the model input.
