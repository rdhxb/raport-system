package rdhxb.summaryservice.client;

import lombok.RequiredArgsConstructor;

import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import tools.jackson.databind.ObjectMapper;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.List;
import java.util.Map;

@RequiredArgsConstructor
@Component
@Slf4j
public class Client {

    private static final Duration CONNECT_TIMEOUT = Duration.ofSeconds(3);
    private static final Duration REQUEST_TIMEOUT = Duration.ofSeconds(180);

    private final HttpClient client = HttpClient.newBuilder().connectTimeout(CONNECT_TIMEOUT).build();
    private final ObjectMapper mapper;

    @Value("${ollama.url}")
    private String baseUrl;

    @Value("${ollama.model}")
    private String model;

    public String sendData(String systemPrompt, String data) throws IOException, InterruptedException {

        // Map instead of a text block - Jackson escapes newlines/quotes in the report text
        Map<String, Object> body = Map.of(
                "model", model,
                "messages", List.of(
                        Map.of("role", "system", "content", systemPrompt),
                        Map.of("role", "user", "content", data)
                ),
                "stream", false,
                "think", false,
                "keep_alive", "30m",
                "options", Map.of(
                        "temperature", 0.2,
                        "num_ctx", 8192,
                        "num_predict", 800
                )
        );

        HttpRequest request = HttpRequest.newBuilder()
                .uri(URI.create(baseUrl + "/api/chat"))
                .header("Content-Type", "application/json")
                // generation on Jetson takes tens of seconds - without this it could hang forever
                .timeout(REQUEST_TIMEOUT)
                .POST(HttpRequest.BodyPublishers.ofString(mapper.writeValueAsString(body)))
                .build();

        try {
            HttpResponse<String> response = client.send(request, HttpResponse.BodyHandlers.ofString());

            log.info("Ollama status: {}", response.statusCode());

            if (response.statusCode() != 200) {
                log.warn("Ollama returned {}: {}", response.statusCode(), response.body());
                return null;
            }

            return mapper.readTree(response.body()).path("message").path("content").asString();

        } catch (IOException e) {
            // connect timeout, connection refused, request timeout - caller replies FAILED/UNAVAILABLE
            log.warn("Ollama unreachable at {}", baseUrl, e);
            return null;
        }
    }
}
