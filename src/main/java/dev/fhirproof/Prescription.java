package dev.fhirproof;

import java.nio.file.*;
import java.util.*;
import java.util.regex.Pattern;
import tools.jackson.databind.JsonNode;
import static dev.fhirproof.Catalog.JSON;
import static dev.fhirproof.Proof.DATA;

final class Prescription {
    record Issue(String field, String rule) {}
    record Result(String r4, String ca, List<Issue> issues) {}
    record Sample(JsonNode record, Result result) {}
    record Note(String note, String expected, String rule, Corrections.Suggestion suggestion) {}
    record Scores(int model, int rule) {}
    record NoteSet(String transcript, String model, List<Note> notes, Scores matched) {}

    private static final Pattern LITERAL = Pattern.compile(
        "^(?:https?://[^/\\s?#]+/(?:[^/\\s?#]+/)*)?([A-Z][A-Za-z0-9]*)/[A-Za-z0-9.-]{1,64}(?:/_history/[A-Za-z0-9.-]{1,64})?$");
    private final Inspector inspector;
    private final JsonNode profile;

    Prescription(Inspector inspector) {
        this.inspector = inspector;
        profile = JSON.readTree(DATA.resolve("profile.json").toFile());
    }

    Result check(JsonNode record) {
        if (!"MedicationRequest".equals(record.path("resourceType").asString("")))
            throw new IllegalArgumentException("Expected MedicationRequest");
        var issues = new ArrayList<Issue>();
        for (var f : inspector.inspect(record).findings())
            issues.add(new Issue(f.field(), f.rule().name()));
        String type = null;
        if (issues.stream().noneMatch(i -> i.field.equals("subject"))) {
            var subject = record.path("subject");
            var ref = subject.path("reference");
            var match = LITERAL.matcher(ref.asString(""));
            if (ref.isString() && match.matches()) type = match.group(1);
            else if (subject.has("reference") && (!ref.isString() || ref.asString().isBlank()))
                issues.add(new Issue("subject", "reference"));
            var allowed = profile.path("fields").path("subject");
            String declared = subject.path("type").asString("");
            if (type != null && !allows(allowed, type))
                issues.add(new Issue("subject", "target"));
            else if (subject.has("type") && (!allows(allowed, declared) || type != null && !type.equals(declared)))
                issues.add(new Issue("subject", "type"));
        }
        var med = record.path("medicationReference");
        if (med.has("type") && !"Medication".equals(med.path("type").asString("")))
            issues.add(new Issue("medication[x]", "type"));
        String r4 = !issues.isEmpty() ? "fail" : type == null || !covered(record) ? "unknown" : "pass";
        if (type != null && !allows(profile.path("canada"), type) &&
                issues.stream().noneMatch(i -> i.field.equals("subject")))
            issues.add(new Issue("subject", "canada"));
        return new Result(r4, issues.isEmpty() ? r4 : "fail", issues);
    }

    private static boolean covered(JsonNode r) {
        var keys = Set.of("resourceType", "id", "status", "intent", "priority", "subject",
            "medicationReference", "medicationCodeableConcept");
        var refKeys = Set.of("reference", "type");
        if (!keys.containsAll(r.propertyNames()) || !refKeys.containsAll(r.path("subject").propertyNames()) ||
            !r.path("status").isString() || !r.path("intent").isString() ||
            (r.has("id") && (!r.path("id").isString() || !r.path("id").asString().matches("[A-Za-z0-9.-]{1,64}"))))
            return false;
        if (r.has("medicationReference")) {
            var med = r.path("medicationReference");
            var match = LITERAL.matcher(med.path("reference").asString(""));
            return match.matches() && match.group(1).equals("Medication") &&
                refKeys.containsAll(med.propertyNames());
        }
        var concept = r.path("medicationCodeableConcept");
        return concept.size() == 1 && concept.path("text").isString() && !concept.path("text").asString().isBlank();
    }

    private static boolean allows(JsonNode source, String type) {
        return source.path("targets").valueStream().anyMatch(n -> type.equals(n.asString()));
    }

    private NoteSet score(String set, Path transcript) {
        var examples = Corrections.examples(set);
        var run = JSON.readValue(transcript.toFile(), Corrections.Transcript.class);
        var answers = Corrections.verify(run, examples);
        var notes = new ArrayList<Note>();
        int model = 0, rule = 0;
        for (int i = 0; i < examples.length; i++) {
            var e = examples[i];
            String match = Corrections.byContext(e.note());
            if (Objects.equals(match, e.expected())) rule++;
            if (Objects.equals(answers[i].reference(), e.expected())) model++;
            notes.add(new Note(e.note(), e.expected(), match, answers[i]));
        }
        System.out.printf("%s: %d notes, model %d, context rule %d%n", set, notes.size(), model, rule);
        return new NoteSet(transcript.getFileName().toString(), run.model(), notes, new Scores(model, rule));
    }

    void export(Path transcript, Path heldout) throws Exception {
        var samples = new TreeMap<String, Sample>();
        var group = JSON.readTree("""
            {"resourceType":"MedicationRequest","id":"A4-90217","status":"active","intent":"order",
             "medicationCodeableConcept":{"text":"Example tablet"},
             "subject":{"reference":"Group/demo"}}""");
        for (String key : List.of("Name", "Group", "Patient", "Missing")) {
            var order = (tools.jackson.databind.node.ObjectNode) group.deepCopy();
            if (key.equals("Missing")) order.remove("subject");
            else if (key.equals("Name")) order.putObject("subject").put("display", "Example Patient");
            else order.putObject("subject").put("reference", key + "/demo");
            samples.put(key, new Sample(order, check(order)));
        }
        var lab = new TreeMap<String,Object>();
        lab.put("samples", samples);
        lab.put("original", score("notes", transcript));
        lab.put("heldout", score("heldout", heldout));
        Files.writeString(DATA.resolve("lab.json"), JSON.writerWithDefaultPrettyPrinter().writeValueAsString(lab) + "\n");
    }
}
