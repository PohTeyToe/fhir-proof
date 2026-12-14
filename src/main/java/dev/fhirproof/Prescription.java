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
    record Note(String note, String expected, String literal, Corrections.Suggestion suggestion) {}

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
            if (type != null && !allows(profile.path("fields").path("subject"), type))
                issues.add(new Issue("subject", "target"));
            else if (type != null && !agrees(subject, type))
                issues.add(new Issue("subject", "type"));
        }
        String r4 = !issues.isEmpty() ? "fail" : type == null || !covered(record) ? "unknown" : "pass";
        if (type != null && !allows(profile.path("canada"), type) &&
                issues.stream().noneMatch(i -> i.field.equals("subject")))
            issues.add(new Issue("subject", "canada"));
        return new Result(r4, issues.isEmpty() ? r4 : "fail", issues);
    }

    private static boolean agrees(JsonNode ref, String type) {
        String declared = ref.path("type").asString("");
        return !ref.has("type") || type.equals(declared) ||
            declared.equals("http://hl7.org/fhir/StructureDefinition/" + type);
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
            return match.matches() && match.group(1).equals("Medication") && agrees(med, "Medication") &&
                refKeys.containsAll(med.propertyNames());
        }
        var concept = r.path("medicationCodeableConcept");
        return concept.size() == 1 && concept.path("text").isString() && !concept.path("text").asString().isBlank();
    }

    private static boolean allows(JsonNode source, String type) {
        return source.path("targets").valueStream().anyMatch(n -> type.equals(n.asString()));
    }

    void export(Path transcript) throws Exception {
        var examples = JSON.readValue(Path.of("bench/notes.json").toFile(), Corrections.Example[].class);
        var run = JSON.readValue(transcript.toFile(), Corrections.Transcript.class);
        var answers = Corrections.verify(run, examples);
        var notes = new ArrayList<Note>();
        int model = 0, literal = 0;
        for (int i = 0; i < examples.length; i++) {
            var e = examples[i];
            String match = Corrections.literal(e.note());
            if (Objects.equals(match, e.expected())) literal++;
            if (Objects.equals(answers[i].reference(), e.expected())) model++;
            notes.add(new Note(e.note(), e.expected(), match, answers[i]));
        }
        var samples = new TreeMap<String, Sample>();
        var group = JSON.readTree("""
            {"resourceType":"MedicationRequest","status":"active","intent":"order",
             "medicationCodeableConcept":{"text":"Example tablet"},
             "subject":{"reference":"Group/demo"}}""");
        for (String key : List.of("Group", "Patient", "Missing")) {
            var order = (tools.jackson.databind.node.ObjectNode) group.deepCopy();
            if (key.equals("Missing")) order.remove("subject");
            else order.putObject("subject").put("reference", key + "/demo");
            samples.put(key, new Sample(order, check(order)));
        }
        var lab = new TreeMap<String,Object>();
        lab.put("samples", samples);
        lab.put("transcript", transcript.getFileName().toString());
        lab.put("model", run.model());
        lab.put("notes", notes);
        lab.put("matched", new TreeMap<>(Map.of("model", model, "literal", literal)));
        Files.writeString(DATA.resolve("lab.json"), JSON.writerWithDefaultPrettyPrinter().writeValueAsString(lab) + "\n");
        System.out.printf("Exact decisions on %d notes: model %d, unique reference %d%n", notes.size(), model, literal);
    }
}
