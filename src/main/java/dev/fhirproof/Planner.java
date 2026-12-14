package dev.fhirproof;

import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.util.*;
import java.util.concurrent.*;
import org.springframework.ai.anthropic.AnthropicChatModel;
import org.springframework.ai.anthropic.AnthropicChatOptions;
import org.springframework.ai.chat.client.ChatClient;
import org.springframework.ai.chat.messages.AssistantMessage;
import org.springframework.ai.chat.model.*;
import org.springframework.ai.chat.prompt.Prompt;
import org.springframework.ai.openai.OpenAiChatModel;
import org.springframework.ai.openai.OpenAiChatOptions;

class Planner {
    static final String SYSTEM = "Return the requested JSON document only.";
    static String prompt(Catalog catalog, Set<String> scope) {
        return """
            Design an executable conformance plan for a read-only FHIR R4 search service.
            You have its advertised searchable types plus the two response envelopes.
            Work from these HL7 4.0.1 StructureDefinition rows. Each line is a field,
            min..max, allowed types and, where resolvable, a closed code binding.
            No records are available. Focus on prescription exchange and order the
            requests by risk to the receiving application. Return only this JSON schema:
            {"pageSize":integer,"probes":[{"resource":string,"reason":string,
            "required":[string],"choice":[string],"binding":[string],"shape":[string]}]}
            Choose a first page size of 10 to 25. Give one probe per supplied type,
            including CapabilityStatement and Bundle, which apply to the envelopes.
            Give a practical one-sentence reason per probe in plain English under 150 characters.
            For each list, write exact field names without the resource prefix. Keep [x].
            Choose all mandatory fields for required, every exclusive [x] with max 1 for
            choice, and every field marked bind= for binding. For shape, select fields to
            verify JSON type and array vs singleton. Cover all resource-specific fields,
            including optional ones. You may skip inherited resource metadata. Include
            each field in every applicable list. Use [] where appropriate. No wildcards,
            duplicate fields, prose outside the JSON, URLs, markdown or additional keys.
            """ + catalog.excerpts(scope);
    }

    static Plan generate(Catalog catalog, Set<String> scope, Path output, String provider, String model)
            throws Exception {
        String input = prompt(catalog, scope);
        Files.createDirectories(output);
        Files.writeString(output.resolve("prompt.txt"), input);
        String answer = ChatClient.create(client(provider, model)).prompt()
            .messages(new org.springframework.ai.chat.messages.UserMessage(input)).call().content();
        if (answer == null || answer.length() > 100_000) throw new IllegalArgumentException("Bad model response");
        String json = answer.strip().replaceFirst("^```(?:json)?\\s*", "").replaceFirst("```$", "");
        Plan plan = Catalog.JSON.readValue(json, Plan.class);
        plan.compile(catalog, scope);
        Files.writeString(output.resolve("plan.json"), json.strip() + "\n");
        Files.writeString(output.resolve("source.json"),
            Catalog.JSON.writeValueAsString(Map.of("provider", provider, "model", model)) + "\n");
        return plan;
    }

    static ChatModel client(String provider, String model) {
        if (model.isBlank()) throw new IllegalArgumentException("Set MODEL to an available model name");
        return switch (provider) {
            case "cli" -> new CliModel(model);
            case "anthropic", "openai" -> apiClient(provider, model,
                key(provider.toUpperCase(Locale.ROOT) + "_API_KEY"), null);
            default -> throw new IllegalArgumentException("Use cli, anthropic or openai");
        };
    }

    static ChatModel apiClient(String provider, String model, String apiKey, String testBase) {
        if (provider.equals("anthropic")) {
            var options = AnthropicChatOptions.builder().apiKey(apiKey).model(model).maxTokens(12000);
            if (testBase != null) options.baseUrl(testBase);
            return AnthropicChatModel.builder().options(options.build()).build();
        }
        var options = OpenAiChatOptions.builder().apiKey(apiKey).model(model).maxCompletionTokens(12000);
        if (testBase != null) options.baseUrl(testBase);
        return OpenAiChatModel.builder().options(options.build()).build();
    }

    private static String key(String name) {
        return Objects.requireNonNull(System.getenv(name), "Missing " + name);
    }

    // Use a subscription CLI as a Spring AI ChatModel. No tools, MCP, project or server data.
    record CliModel(String model) implements ChatModel {
        @Override
        public ChatResponse call(Prompt request) {
            try {
                return invoke(request.getUserMessage().getText());
            } catch (Exception e) {
                throw new IllegalStateException("Claude CLI did not return a plan", e);
            }
        }

        private ChatResponse invoke(String input) throws Exception {
            Path dir = Files.createTempDirectory("proof-plan-");
            Path result = dir.resolve("answer.txt");
            Process process = null;
            try {
                var command = new ProcessBuilder("claude", "--print", "--model", model,
                    "--effort", "high", "--tools", "", "--strict-mcp-config", "--no-session-persistence",
                    "--setting-sources", "user", "--disable-slash-commands", "--system-prompt", SYSTEM);
                command.environment().remove("ANTHROPIC_API_KEY");
                process = command.directory(dir.toFile()).redirectError(ProcessBuilder.Redirect.INHERIT)
                    .redirectOutput(result.toFile()).start();
                try (var stream = process.getOutputStream()) {
                    stream.write(input.getBytes(StandardCharsets.UTF_8));
                }
                if (!process.waitFor(6, TimeUnit.MINUTES) || process.exitValue() != 0)
                    throw new IllegalStateException("CLI timed out or failed. Check claude auth status and model access.");
                var message = new AssistantMessage(Files.readString(result));
                return new ChatResponse(List.of(new Generation(message)));
            } finally {
                if (process != null && process.isAlive()) process.destroyForcibly();
                Files.deleteIfExists(result);
                Files.deleteIfExists(dir);
            }
        }
    }
}
