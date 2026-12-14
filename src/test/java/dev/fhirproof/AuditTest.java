package dev.fhirproof;

import java.util.*;
import org.junit.jupiter.api.Test;
import static dev.fhirproof.Catalog.JSON;
import static dev.fhirproof.Proof.DATA;
import static org.junit.jupiter.api.Assertions.*;

class AuditTest {
    private final Catalog catalog = Catalog.read();
    private final Audit audit = new Audit(catalog, DATA.resolve("plan.json"));

    AuditTest() throws Exception {}

    @Test
    void repeatEveryCheckOnTheRecordedResponseBodies() {
        for (String target : List.of("clean", "planted", "public")) {
            var report = JSON.readValue(DATA.resolve(target + ".json").toFile(), Audit.Report.class);
            for (var exchange : report.exchanges()) {
                var wire = new Wire.Response(exchange.request(), exchange.status(), exchange.contentType(),
                    exchange.body(), exchange.durationMs());
                String type = exchange.request().substring(5).split("\\?")[0];
                assertEquals(exchange, audit.evaluate(wire, type, target.equals("public") || type.equals("metadata")));
            }
        }
    }

    @Test
    void retrievesOnlyAdvertisedTypesAndNeverSendsTheFixture() throws Exception {
        var meta = JSON.readValue(DATA.resolve("clean.json").toFile(), Audit.Report.class).exchanges().getFirst();
        var scope = new Wire.Response(meta.request(), 200, meta.contentType(), meta.body(), 0).scope(catalog);
        String prompt = Planner.prompt(catalog, scope);
        assertTrue(prompt.contains("MedicationRequest\n"));
        assertFalse(prompt.contains("\nPatient\n"));
        assertFalse(prompt.contains("Example tablet"));
        assertFalse(prompt.contains("127.0.0.1"));
        assertEquals(prompt, java.nio.file.Files.readString(DATA.resolve("prompt.txt")));
    }

    @Test
    void rejectsInventedConstraintsAndDuplicateProbes() {
        Set<String> scope = Set.of("MedicationRequest");
        for (String invalid : List.of("priority", "imaginary", "subject/../../Patient")) {
            var probe = new Plan.Probe("MedicationRequest", "check", List.of(invalid),
                List.of(), List.of(), List.of());
            assertThrows(IllegalArgumentException.class, () -> new Plan(12, List.of(probe)).compile(catalog, scope));
        }
        var valid = new Plan.Probe("MedicationRequest", "check", List.of("subject"),
            List.of(), List.of(), List.of());
        assertThrows(IllegalArgumentException.class,
            () -> new Plan(12, List.of(valid, valid)).compile(catalog, scope));
        assertThrows(IllegalArgumentException.class,
            () -> new Plan(500, List.of(valid)).compile(catalog, scope));
    }

    @Test
    void alternativeChoiceAndExtensionOnlyPrimitiveAreValid() {
        var resource = JSON.readTree("""
            {"resourceType":"MedicationRequest","medicationReference":{"reference":"Medication/example"},
             "subject":{"reference":"Patient/example"},"intent":"order",
             "_status":{"extension":[{"url":"http://hl7.org/fhir/StructureDefinition/data-absent-reason",
                                     "valueCode":"unknown"}]}}
            """);
        assertTrue(audit.inspector.inspect(resource).findings().isEmpty());
    }

    // Errors added after the recorded run, none of them in bench/key.json.
    @Test
    void catchesUnseenErrorsOfTheFourKindsAndMissesOthers() {
        var caught = Map.of(
            """
            {"resourceType":"Observation","status":"done","code":{"text":"x"}}""", "status binding",
            """
            {"resourceType":"Immunization","status":"completed","vaccineCode":{"text":"x"},
             "patient":{"reference":"Patient/a"},"occurrenceDateTime":"2025-03-01",
             "occurrenceString":"last week","primarySource":"true"}""", "occurrence[x] choice,primarySource shape",
            """
            {"resourceType":"AllergyIntolerance","patient":{"reference":"Patient/a"},"category":"food"}""",
            "category shape",
            """
            {"resourceType":"ServiceRequest","status":"active","intent":"order"}""", "subject required");
        caught.forEach((json, expected) -> assertEquals(expected, String.join(",",
            audit.inspector.inspect(JSON.readTree(json)).findings().stream()
                .map(f -> f.field() + " " + f.rule()).sorted().toList())));
        // Outside the four kinds: date format, reference target, nested values and unknown fields.
        var missed = JSON.readTree("""
            {"resourceType":"MedicationRequest","status":"active","intent":"order",
             "medicationCodeableConcept":{"text":"x"},"subject":{"reference":"Practitioner/x"},
             "authoredOn":"yesterday","dosageInstruction":[{"timing":"daily"}],"colour":"blue"}
            """);
        assertTrue(audit.inspector.inspect(missed).findings().isEmpty());
    }

    @Test
    void acceptsNestedCodesAndReportsAllIndependentProblems() {
        var result = audit.inspector.inspect(JSON.readTree("""
            {"resourceType":"Observation","status":"corrected","valueString":"synthetic",
             "valueBoolean":false,"category":{}}
            """));
        assertEquals(Set.of(Plan.Rule.required, Plan.Rule.choice, Plan.Rule.shape),
            result.findings().stream().map(Inspector.Finding::rule).collect(java.util.stream.Collectors.toSet()));
        assertEquals(3, result.findings().size());
    }
}
