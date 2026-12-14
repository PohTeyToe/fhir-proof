package dev.fhirproof;

import java.nio.file.*;
import java.security.MessageDigest;
import java.time.Instant;
import java.util.*;
import tools.jackson.databind.JsonNode;
import static dev.fhirproof.Catalog.JSON;

class Audit {
    record Exchange(String request, int status, String contentType, String body, long durationMs,
                    int checks, List<Inspector.Finding> findings) {}
    record Report(String recorded, String base, String accept, String planSha256, List<Exchange> exchanges) {}

    private final Catalog catalog;
    private final Plan plan;
    private final String planSha;
    private final Set<String> scope = new TreeSet<>();
    final Inspector inspector;

    Audit(Catalog catalog, Path planFile) throws Exception {
        this.catalog = catalog;
        byte[] bytes = Files.readAllBytes(planFile);
        this.planSha = HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes));
        this.plan = JSON.readValue(bytes, Plan.class);
        scope.addAll(Plan.ENVELOPES);
        plan.probes().forEach(p -> scope.add(p.resource()));
        this.inspector = new Inspector(catalog, plan.compile(catalog, scope));
    }

    Report run(Wire wire) throws Exception {
        String timestamp = Instant.now().toString();
        var exchanges = new ArrayList<Exchange>();
        var metadata = wire.metadata();
        Set<String> available = metadata.scope(catalog);
        if (!available.containsAll(scope) || (!wire.external && !available.equals(scope)))
            throw new IllegalStateException("Search capabilities changed. Revisit the plan.");
        exchanges.add(evaluate(metadata, "CapabilityStatement", true));
        for (var probe : plan.probes()) {
            String type = probe.resource();
            if (Plan.ENVELOPES.contains(type)) continue;
            var response = wire.search(type, plan.pageSize());
            exchanges.add(evaluate(response, type, wire.external));
        }
        return new Report(timestamp, wire.base, Wire.ACCEPT, planSha, exchanges);
    }

    Exchange evaluate(Wire.Response response, String resource, boolean envelopeOnly) {
        JsonNode json = response.json();
        var root = inspector.inspect(json);
        var findings = new ArrayList<>(root.findings());
        int checks = root.checks();
        if (!envelopeOnly) {
            for (var entry : json.path("entry")) {
                var row = entry.path("resource");
                if (!resource.equals(row.path("resourceType").asString("")))
                    throw new IllegalStateException("Unexpected search result type");
                var evaluation = inspector.inspect(row);
                checks += evaluation.checks();
                findings.addAll(evaluation.findings());
            }
        }
        System.out.printf("%s   %d checks, %d findings%n", response.request(), checks, findings.size());
        return new Exchange(response.request(), response.status(), response.contentType(), response.body(),
                            response.durationMs(), checks, findings);
    }
}
