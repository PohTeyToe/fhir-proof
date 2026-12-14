package dev.fhirproof;

import java.util.*;
import tools.jackson.databind.JsonNode;

class Inspector {
    static final String R4 = "https://hl7.org/fhir/R4/";
    record Finding(String resource, String id, String field, Plan.Rule rule, String expected,
                   String clause, String definition, List<String> properties) {}
    record Evaluation(int checks, List<Finding> findings) {}

    private final Catalog catalog;
    private final Map<String, Plan.Probe> probes;

    Inspector(Catalog catalog, Map<String, Plan.Probe> probes) {
        this.catalog = catalog;
        this.probes = probes;
    }

    Evaluation inspect(JsonNode record) {
        String type = record.path("resourceType").asString("");
        var probe = probes.get(type);
        if (probe == null) throw new IllegalArgumentException("No probe for " + type);
        int checks = 0;
        var findings = new ArrayList<Finding>();
        for (var rule : Plan.Rule.values()) {
            for (String field : probe.fields(rule)) {
                var spec = catalog.resources().get(type).get(field);
                var properties = spec.properties(field);
                var present = properties.keySet().stream().filter(name ->
                    record.has(name) || hasExtension(record, name, properties.get(name))).toList();
                if (present.isEmpty() && rule != Plan.Rule.required) continue;
                checks++;
                String problem = switch (rule) {
                    case required -> present.stream().anyMatch(name -> populated(record, name, properties.get(name)))
                        ? null : "Include " + field + ". Its minimum cardinality is " + spec.min() + ".";
                    case choice -> present.size() <= 1 ? null :
                        "Keep only one of " + String.join(", ", present) + ". The maximum is " + spec.max() + ".";
                    case binding -> invalidCode(record.get(field), spec)
                        ? "Use one of these codes: " + String.join(", ", spec.codes()) + "." : null;
                    case shape -> wrongShape(record, spec, properties, present);
                };
                if (problem != null) {
                    String clause = R4 + type.toLowerCase(Locale.ROOT) + "-definitions.html#" + type + "." + field.replace("[x]", "_x_");
                    findings.add(new Finding(type, record.path("id").asString(""), field, rule,
                        problem, clause, spec.describe(), List.copyOf(properties.keySet())));
                }
            }
        }
        return new Evaluation(checks, List.copyOf(findings));
    }

    private static boolean hasExtension(JsonNode row, String name, String type) {
        if (complex(type)) return false;
        var extra = row.path("_" + name);
        return extra.isObject() && extra.path("extension").isArray() && !extra.path("extension").isEmpty();
    }

    private static boolean populated(JsonNode row, String name, String type) {
        var value = row.get(name);
        return (value != null && !value.isNull() && (!value.isArray() || !value.isEmpty()))
            || hasExtension(row, name, type);
    }

    private static boolean invalidCode(JsonNode node, Catalog.Field spec) {
        if (node == null) return false;
        if (node.isArray()) return node.valueStream().anyMatch(n -> invalidCode(n, spec));
        return node.isString() && !spec.codes().contains(node.asString());
    }

    private static String wrongShape(JsonNode row, Catalog.Field spec, Map<String, String> properties,
                                     List<String> present) {
        boolean many = "*".equals(spec.max());
        for (String property : present) {
            var node = row.get(property);
            String type = properties.get(property);
            if (node == null) continue; // A primitive can be represented by its extension.
            boolean valid = many
                ? node.isArray() && !node.isEmpty() && validItems(node, type, row.path("_" + property))
                : matches(type, node);
            if (!valid) return "Send " + property + " as " + (many ? "an array of " : "a single ")
                + type + " value" + (many ? "s" : "") + ".";
        }
        return null;
    }

    private static boolean validItems(JsonNode values, String type, JsonNode extras) {
        for (int i = 0; i < values.size(); i++) {
            var item = values.get(i);
            if (item.isNull() && !complex(type) && extras.path(i).isObject()) continue;
            if (!matches(type, item)) return false;
        }
        return true;
    }

    private static boolean complex(String type) {
        return Character.isUpperCase(type.charAt(0)) && !type.equals("String");
    }

    private static boolean matches(String type, JsonNode value) {
        return switch (type) {
            case "boolean" -> value.isBoolean();
            case "decimal" -> value.isNumber();
            case "integer", "positiveInt", "unsignedInt" -> value.isIntegralNumber();
            default -> complex(type) ? value.isObject() && !value.isEmpty() : value.isString();
        };
    }
}
