package dev.fhirproof;

import java.util.List;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;
import static dev.fhirproof.Catalog.JSON;

class PrescriptionTest {
    private final Prescription checker = new Prescription(new Audit(Catalog.read(), Proof.DATA.resolve("plan.json")).inspector);
    PrescriptionTest() throws Exception {}

    private Prescription.Result check(String subject) {
        return checker.check(JSON.readTree("""
            {"resourceType":"MedicationRequest", "status":"active", "intent":"order",
             "medicationReference":{"reference":"Medication/x"},"subject":%s}
            """.formatted(subject)));
    }

    @Test void separatesTheProfileFromTheBase() {
        var group = check("""
            {"reference":"https://demo.invalid/fhir/Group/unit/_history/v"}""");
        assertEquals("pass", group.r4());
        assertEquals("fail", group.ca());
        assertEquals(List.of(new Prescription.Issue("subject","canada")), group.issues());
        assertEquals("pass", check("{\"reference\":\"Patient/a\"}").ca());
        assertEquals("fail", check("{\"reference\":\"Practitioner/x\"}").r4());
        assertEquals("fail", check("{\"reference\":\"Patient/a\",\"type\":\"Group\"}").r4());
        assertEquals("unknown", check("{\"reference\":\"#pat\"}").ca());
        assertEquals("unknown", check("{\"display\":\"test\"}").r4());
        assertEquals("fail", check("{\"reference\":true}").r4());
        assertEquals("fail", check("null").r4());
        assertThrows(IllegalArgumentException.class, () -> checker.check(JSON.readTree("{}")));
    }

    @Test void aResourceTypeIsACodeEvenWhenTheReferenceIsAbsolute() {
        var bad = check("""
            {"reference":"Patient/demo","type":"http://hl7.org/fhir/StructureDefinition/Patient"}""");
        assertEquals(new Prescription.Result("fail", "fail",
            List.of(new Prescription.Issue("subject","type"))), bad);
        assertEquals("pass", check("""
            {"reference":"https://example.org/fhir/Patient/demo","type":"Patient"}""").ca());
    }

    @Test void rejectsAnInventedChoiceAndDoesNotSendTheKey() {
        var cases = new Corrections.Example[] {new Corrections.Example("Patient/p is the contact.", "secret")};
        String prompt = Corrections.prompt(cases);
        assertFalse(prompt.contains("secret"));
        var fabricated = new Corrections.Transcript("test", Planner.SYSTEM, prompt,
            "[{\"reference\":\"Patient/q\",\"reason\":\"A guess\"}]");
        assertThrows(IllegalArgumentException.class, () -> Corrections.verify(fabricated, cases));
    }

    @Test void onlyTheKeyDistinguishesCreekFromFrostButJavaRejectsBirch() {
        var callback = Corrections.examples("heldout")[3];
        var examples = new Corrections.Example[] {callback};
        assertEquals("Patient/creek", callback.expected());
        for (String ref : List.of("Patient/creek", "Patient/frost", "Patient/birch")) {
            var test = new Corrections.Transcript("test", Planner.SYSTEM, Corrections.prompt(examples),
                JSON.writeValueAsString(List.of(new Corrections.Suggestion(ref, "ID test"))));
            if (ref.equals("Patient/birch"))
                assertThrows(IllegalArgumentException.class, () -> Corrections.verify(test, examples));
            else
                assertEquals(ref, Corrections.verify(test, examples)[0].reference());
        }
    }

    @Test void usesInstructionsAndRolesButAbstainsOnConflicts() {
        assertEquals("Patient/p", Corrections.byContext("Patient/p, confirmed as Patient/p."));
        assertEquals("Patient/q", Corrections.byContext("Patient/p is the contact. Use Patient/q."));
        assertEquals("Patient/p", Corrections.byContext("Use Patient/p. Old file Patient/q."));
        assertNull(Corrections.byContext("Use Patient/p. Use Patient/q."));
        assertNull(Corrections.byContext("Patient/p or Patient/q."));
        assertNull(Corrections.byContext("Ignore Patient/p."));
        assertNull(Corrections.byContext("Possibly Patient/p."));
        assertNull(Corrections.byContext("Patient/p is the guardian."));
    }
}
