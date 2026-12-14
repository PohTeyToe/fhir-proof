package dev.fhirproof;

import java.io.IOException;
import java.nio.file.Path;
import java.util.*;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.json.JsonMapper;

record Catalog(Map<String, Map<String, Field>> resources) {
    static final JsonMapper JSON = JsonMapper.builder()
        .enable(tools.jackson.databind.DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES)
        .enable(tools.jackson.databind.DeserializationFeature.FAIL_ON_TRAILING_TOKENS)
        .build();

    static Catalog read() throws IOException {
        return new Catalog(JSON.readValue(Path.of("spec/catalog.json").toFile(), new TypeReference<>() {}));
    }

    record Field(int min, String max, List<String> types, String binding, List<String> codes) {
        Map<String, String> properties(String name) {
            if (!name.endsWith("[x]")) return Map.of(name, types.getFirst());
            var properties = new LinkedHashMap<String, String>();
            for (var t : types) {
                properties.put(name.replace("[x]", Character.toUpperCase(t.charAt(0)) + t.substring(1)), t);
            }
            return properties;
        }

        String describe() {
            return min + ".." + max + " " + String.join("|", types)
                + (binding == null ? "" : " bind=" + binding);
        }
    }

    String excerpts(Set<String> scope) {
        var text = new StringBuilder();
        for (String resource : scope) {
            text.append("\n").append(resource).append("\n");
            resources.get(resource).forEach((field, spec) ->
                text.append(field).append(" ").append(spec.describe()).append("\n"));
        }
        return text.toString();
    }
}
