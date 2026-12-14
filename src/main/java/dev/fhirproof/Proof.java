package dev.fhirproof;

import java.nio.file.*;
import java.util.*;
import org.springframework.boot.*;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.context.annotation.Bean;
import org.springframework.core.env.Environment;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.databind.JsonNode;

@SpringBootApplication
public class Proof {
    static final Path DATA = Path.of("site/data");

    public static void main(String[] args) {
        var app = new SpringApplication(Proof.class);
        app.setDefaultProperties(Map.of("server.address", "127.0.0.1",
            "spring.web.resources.static-locations", "file:./site/"));
        boolean command = Arrays.stream(args).anyMatch(a -> a.startsWith("--mode="));
        if (command) app.setWebApplicationType(WebApplicationType.NONE);
        var context = app.run(args);
        if (command) context.close();
    }

    @Bean
    Catalog catalog() throws Exception {
        return Catalog.read();
    }

    @Bean
    ApplicationRunner run(Catalog catalog, Environment env) {
        return args -> {
            String mode = env.getProperty("mode", "serve");
            if (mode.equals("serve")) return;
            if (mode.equals("lab")) {
                var audit = new Audit(catalog, DATA.resolve("plan.json"));
                new Prescription(audit.inspector).export(
                    Path.of(env.getProperty("transcript", "bench/transcript-1797229688291.json")),
                    Path.of(env.getProperty("heldout", "bench/transcript-1797232972652.json")));
                return;
            }
            if (mode.equals("notes")) {
                Corrections.recordRun(env.getProperty("MODEL", "claude-sonnet-5-5"), env.getProperty("set", "notes"));
                return;
            }
            if (!Set.of("plan", "planted", "clean", "public").contains(mode))
                throw new IllegalArgumentException("Unknown mode");
            var wire = new Wire(mode.equals("public"), env.getProperty("FIXTURE_PORT", Integer.class, 0));
            if (mode.equals("plan")) {
                String provider = env.getProperty("PROVIDER", "cli");
                Planner.generate(catalog, wire.metadata().scope(catalog), DATA, provider,
                    env.getProperty("MODEL", provider.equals("cli") ? "claude-sonnet-5-5" : ""));
                return;
            }
            var audit = new Audit(catalog, DATA.resolve("plan.json"));
            var report = audit.run(wire);
            Files.writeString(DATA.resolve(mode + ".json"), Catalog.JSON.writeValueAsString(report) + "\n");
        };
    }

    @RestController
    @org.springframework.boot.autoconfigure.condition.ConditionalOnWebApplication
    static class LocalApi {
        private final Inspector inspector;
        private final Prescription prescription;

        LocalApi(Catalog catalog) throws Exception {
            inspector = new Audit(catalog, DATA.resolve("plan.json")).inspector;
            prescription = new Prescription(inspector);
        }

        @PostMapping("/api/prescription")
        Prescription.Result prescription(@RequestBody JsonNode resource) {
            try {
                return prescription.check(resource);
            } catch (IllegalArgumentException e) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Expected MedicationRequest");
            }
        }

        @PostMapping("/api/check")
        Inspector.Evaluation inspect(@RequestBody JsonNode resource) {
            try {
                return inspector.inspect(resource);
            } catch (IllegalArgumentException e) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Resource outside this plan");
            }
        }
    }
}
