package dev.fhirproof;

import java.util.*;

record Plan(int pageSize, List<Probe> probes) {
    static final Set<String> ENVELOPES = Set.of("CapabilityStatement", "Bundle");

    enum Rule { required, choice, binding, shape }
    record Probe(String resource, String reason, List<String> required, List<String> choice,
                 List<String> binding, List<String> shape) {
        List<String> fields(Rule rule) {
            return switch (rule) {
                case required -> required;
                case choice -> choice;
                case binding -> binding;
                case shape -> shape;
            };
        }
    }

    // No executable text, arbitrary URLs or model-provided expected values.
    Map<String, Probe> compile(Catalog catalog, Set<String> scope) {
        if (pageSize < 10 || pageSize > 25) throw new IllegalArgumentException("Page size outside budget");
        var byType = new LinkedHashMap<String, Probe>();
        for (Probe p : probes) {
            String type = p.resource;
            if (!scope.contains(type) || byType.put(type, p) != null || p.reason.isBlank() || p.reason.length() > 280)
                throw new IllegalArgumentException("Unknown, repeated or unexplained probe " + type);
            for (var rule : Rule.values()) {
                var names = new HashSet<String>();
                for (String field : p.fields(rule)) {
                    Catalog.Field spec = catalog.resources().get(type).get(field);
                    if (!names.add(field) || spec == null || !supports(rule, field, spec))
                        throw new IllegalArgumentException("Unsupported check " + type + "." + field + " " + rule);
                }
            }
        }
        if (!byType.keySet().equals(scope)) throw new IllegalArgumentException("Plan omits part of scope");
        return byType;
    }

    private static boolean supports(Rule rule, String field, Catalog.Field spec) {
        return switch (rule) {
            case required -> spec.min() == 1;
            case choice -> field.endsWith("[x]") && spec.max().equals("1");
            case binding -> spec.codes() != null && !spec.codes().isEmpty();
            case shape -> true;
        };
    }
}
