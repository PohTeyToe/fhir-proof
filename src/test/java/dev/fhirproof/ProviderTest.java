package dev.fhirproof;

import com.sun.net.httpserver.HttpServer;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.ai.chat.client.ChatClient;
import static org.junit.jupiter.api.Assertions.*;

class ProviderTest {
    private static final String ANTHROPIC = """
        {"id":"msg_local","type":"message","role":"assistant","model":"test-model",
         "content":[{"type":"text","text":"received"}],"stop_reason":"end_turn","stop_sequence":null,
         "usage":{"input_tokens":1,"output_tokens":1}}
        """;
    private static final String OPENAI = """
        {"id":"chatcmpl-local","object":"chat.completion","created":1,"model":"test-model",
         "choices":[{"index":0,"message":{"role":"assistant","content":"received"},"finish_reason":"stop"}],
         "usage":{"prompt_tokens":1,"completion_tokens":1,"total_tokens":2}}
        """;

    @ParameterizedTest
    @ValueSource(strings = {"openai", "anthropic"})
    void springClientsSendAndReadTheExpectedWireFormats(String provider) throws Exception {
        boolean anthropic = provider.equals("anthropic");
        var body = new AtomicReference<String>();
        var auth = new AtomicReference<String>();
        var server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext(anthropic ? "/v1/messages" : "/v1/chat/completions", exchange -> {
            var headers = exchange.getRequestHeaders();
            auth.set(headers.getFirst("x-api-key") != null ? headers.getFirst("x-api-key") :
                headers.getFirst("Authorization").replaceFirst("^Bearer ", ""));
            body.set(new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8));
            byte[] response = (anthropic ? ANTHROPIC : OPENAI).getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().add("Content-Type", "application/json");
            exchange.sendResponseHeaders(200, response.length);
            try (var out = exchange.getResponseBody()) {
                out.write(response);
            }
        });
        server.start();
        try {
            var client = Planner.apiClient(provider, "test-model", "local-placeholder",
                "http://127.0.0.1:" + server.getAddress().getPort() + (anthropic ? "" : "/v1"));
            var reply = ChatClient.create(client).prompt().user("build the plan").call().content();
            assertEquals("received", reply);
            assertEquals("local-placeholder", auth.get());
            assertTrue(body.get().contains("build the plan"));
            assertEquals("test-model", Catalog.JSON.readTree(body.get()).get("model").asString());
        } finally {
            server.stop(0);
        }
    }
}
