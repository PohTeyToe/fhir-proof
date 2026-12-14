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

    private static final Pattern UNCERTAIN = Pattern.compile(
        "(?i)\\b(wait|waiting|pending|unclear|unsure|unconfirmed|unassigned|possibly|maybe|could be|"
        + "might be|neither|not confirmed|do not assign|on hold|hold off)\\b|\\?");
    private static final Pattern EXCLUDE_BEFORE = Pattern.compile(
        "(?i)\\b(not|never|remove|ignore|exclude|wrong chart|instead of|contact|parent|guardian)[: ,]*$");
    private static final Pattern EXCLUDE_AFTER = Pattern.compile(
        "(?i)^[, :]*(?:(?:is|was|will|as) )?(?:the |a )?(?:wrong|withdrawn|cancelled|contact|"
        + "parent|guardian|caregiver|pick[ -]?up|collect|in error|incorrect)\\b");
    private static final Pattern SELECT_BEFORE = Pattern.compile(
        "(?i)\\b(keep|use|assign|for|to|confirmed|recipient|subject|correct chart|patient)[: ,]*$");
    private static final Pattern SELECT_AFTER = Pattern.compile(
        "(?i)^[, :]*(?:(?:is|was) )?(?:the )?(?:intended |correct )?(recipient|patient|subject|chart|confirmed)\\b");

    // Prefer a clear instruction. Otherwise require a single remaining candidate.
    static String byContext(String note) {
        if (UNCERTAIN.matcher(note).find()) return null;
        var eligible = new HashSet<String>();
        var named = new HashSet<String>();
        var mentions = PATIENT.matcher(note);
        while (mentions.find()) {
            String before = note.substring(0, mentions.start());
            String after = note.substring(mentions.end());
            if (EXCLUDE_BEFORE.matcher(before).find() || EXCLUDE_AFTER.matcher(after).find()) continue;
            eligible.add(mentions.group());
            if (SELECT_BEFORE.matcher(before).find() || SELECT_AFTER.matcher(after).find())
                named.add(mentions.group());
        }
        var choices = named.isEmpty() ? eligible : named;
        return choices.size() == 1 ? choices.iterator().next() : null;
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

    static Example[] examples(String set) {
        if (!Set.of("notes", "heldout").contains(set)) throw new IllegalArgumentException("Unknown note set");
        return JSON.readValue(Path.of("bench", set + ".json").toFile(), Example[].class);
    }

    static void recordRun(String model, String set) throws Exception {
        var examples = examples(set);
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
