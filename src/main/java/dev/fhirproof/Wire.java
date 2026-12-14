package dev.fhirproof;

import java.net.URI;
import java.net.http.*;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.*;
import tools.jackson.databind.JsonNode;

final class Wire {
    static final String PUBLIC = "https://hapi.fhir.org/baseR4";
    static final String ACCEPT = "application/fhir+json";
    private final HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(12))
        .followRedirects(HttpClient.Redirect.NEVER).build();
    final String base;
    final boolean external;

    Wire(boolean external, int port) {
        if (!external && (port <= 0 || port > 65535)) throw new IllegalArgumentException("Missing fixture port");
        this.external = external;
        base = external ? PUBLIC : "http://127.0.0.1:" + port;
    }

    record Response(String request, int status, String contentType, String body, long durationMs) {
        JsonNode json() {
            return Catalog.JSON.readTree(body);
        }

        Set<String> scope(Catalog catalog) {
            var names = new TreeSet<>(Plan.ENVELOPES);
            for (JsonNode rest : json().path("rest")) {
                if (!"server".equals(rest.path("mode").asString(""))) continue;
                for (var resource : rest.path("resource")) {
                    String type = resource.path("type").asString("");
                    if (catalog.resources().containsKey(type) && resource.path("interaction").valueStream()
                        .anyMatch(i -> "search-type".equals(i.path("code").asString("")))) names.add(type);
                }
            }
            return names;
        }
    }

    Response metadata() throws Exception {
        return get("/metadata", "CapabilityStatement");
    }

    Response search(String resource, int size) throws Exception {
        if (!resource.matches("[A-Z][a-zA-Z]+")) throw new IllegalArgumentException("Invalid resource name");
        if (external) Thread.sleep(1500);
        String query = external ? "?_summary=count&_id=fhir-proof-synthetic-83eb11f5" : "?_count=" + size;
        return get("/" + resource + query, "Bundle");
    }

    private Response get(String path, String expected) throws Exception {
        var request = HttpRequest.newBuilder(URI.create(base + path)).timeout(Duration.ofSeconds(30))
            .header("Accept", ACCEPT).header("User-Agent", "FHIR-Proof/1.0 (read-only R4 demo)").GET().build();
        long start = System.nanoTime();
        var reply = http.send(request, HttpResponse.BodyHandlers.ofInputStream());
        byte[] bytes;
        try (var stream = reply.body()) {
            bytes = stream.readNBytes(4_000_001);
        }
        if (reply.statusCode() != 200 || bytes.length > 4_000_000)
            throw new IllegalStateException(path + " stopped at HTTP " + reply.statusCode());
        var response = new Response("GET " + path, reply.statusCode(),
            reply.headers().firstValue("content-type").orElse(""), new String(bytes, StandardCharsets.UTF_8),
            (System.nanoTime() - start) / 1_000_000);
        JsonNode json = response.json();
        if (!expected.equals(json.path("resourceType").asString("")))
            throw new IllegalStateException("Unexpected envelope, recording refused");
        if (external && expected.equals("Bundle") && json.has("entry"))
            throw new IllegalStateException("Server sent entries on a count request. Refusing to save.");
        return response;
    }
}
