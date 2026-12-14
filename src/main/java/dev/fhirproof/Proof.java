package dev.fhirproof;

import java.nio.file.*;
import org.springframework.boot.*;
import org.springframework.boot.autoconfigure.SpringBootApplication;

@SpringBootApplication
public class Proof {
    static final Path DATA = Path.of("site/data");

    public static void main(String[] args) {
        var app = new SpringApplication(Proof.class);
        app.setWebApplicationType(WebApplicationType.NONE);
        app.run(args).close();
    }

    @org.springframework.context.annotation.Bean
    ApplicationRunner run() {
        return args -> {
            var catalog = Catalog.read();
            int port = Integer.parseInt(System.getenv().getOrDefault("FIXTURE_PORT", "0"));
            var wire = new Wire(false, port);
            var scope = wire.metadata().scope(catalog);
            Planner.generate(catalog, scope, DATA, System.getenv().getOrDefault("PROVIDER", "cli"),
                             System.getenv().getOrDefault("MODEL", "claude-sonnet-5-5"));
        };
    }
}
