package dev.fhirproof;

import java.nio.file.*;
import java.util.*;
import java.util.regex.Pattern;
import org.springframework.ai.chat.client.ChatClient;
import org.springframework.ai.chat.messages.UserMessage;
import static dev.fhirproof.Catalog.JSON;

// Only the fixed, fictional notes are ever sent to Spring AI. No web route to inference.
final class Corrections {
    record Example(String note, String expected) {}
    record Suggestion(String reference, String reason) {}
    record Transcript(String model, String system, String input, String output) {}
    static final Pattern PATIENT = Pattern.compile("\\bPatient/[A-Za-z0-9-]+\\b");

    static String prompt(Example[] examples) {
        return """
            Read each independent synthetic chart correction for a MedicationRequest with
            a group subject. Which single individual is the intended subject of the order?
            Copy a complete Patient/... reference verbatim from that note only, or use
            JSON null when the intended subject is not unambiguously confirmed.
            Return a JSON array in input order, one object per note with two keys:
            "reference" and "reason". Explain the evidence in ten words or fewer.
            """ + JSON.writeValueAsString(Arrays.stream(examples).map(Example::note).toList());
    }

    static Set<String> references(String note) {
        var refs = new HashSet<String>();
        PATIENT.matcher(note).results().forEach(m -> refs.add(m.group()));
        return refs;
    }

    static String literal(String note) {
        var refs = references(note);
        return refs.size() == 1 ? refs.iterator().next() : null;
    }

    static Suggestion[] verify(Transcript run, Example[] examples) {
        if (!prompt(examples).equals(run.input()) || !Planner.SYSTEM.equals(run.system()))
            throw new IllegalArgumentException("Transcript does not match the notes or prompt");
        Suggestion[] suggestions = JSON.readerFor(Suggestion[].class)
            .with(tools.jackson.databind.DeserializationFeature.FAIL_ON_MISSING_CREATOR_PROPERTIES)
            .readValue(run.output());
        if (suggestions.length != examples.length) throw new IllegalArgumentException("Incomplete answer");
        for (int i = 0; i < suggestions.length; i++) {
            var s = Objects.requireNonNull(suggestions[i]);
            if (s.reason() == null || s.reason().isBlank() ||
                (s.reference() != null && !references(examples[i].note()).contains(s.reference())))
                throw new IllegalArgumentException("Unsupported correction at note " + i);
        }
        return suggestions;
    }

    static void recordRun(String model) throws Exception {
        var examples = JSON.readValue(Path.of("bench/notes.json").toFile(), Example[].class);
        String input = prompt(examples);
        Path path = Path.of("bench", "transcript-" + java.time.Instant.now().toEpochMilli() + ".json");
        String raw = ChatClient.create(Planner.client("cli", model)).prompt()
            .messages(new UserMessage(input)).call().content();
        var run = new Transcript(model, Planner.SYSTEM, input, raw);
        Files.writeString(path, JSON.writerWithDefaultPrettyPrinter().writeValueAsString(run) + "\n",
            StandardOpenOption.CREATE_NEW);
        System.out.println("Recorded " + path);
        verify(run, examples);
    }
}
