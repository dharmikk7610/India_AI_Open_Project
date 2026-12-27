package com.tomato;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.net.InetSocketAddress;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.Executors;

/** A local stand-in for OpenRouter that speaks the chat-completions protocol, including tool calls. */
public class FakeLlm {
    public enum Mode { USE_TOOLS, ANSWER_WITHOUT_TOOLS, FAIL }

    public volatile Mode mode = Mode.USE_TOOLS;
    /** Tools to call, with this order id. */
    public volatile List<String> tools = List.of();
    public volatile UUID orderId;

    private final ObjectMapper mapper = new ObjectMapper();
    private final HttpServer server;

    FakeLlm() {
        try {
            server = HttpServer.create(new InetSocketAddress("localhost", 0), 0);
        } catch (IOException e) {
            throw new IllegalStateException(e);
        }
        server.setExecutor(Executors.newCachedThreadPool(Thread.ofPlatform().daemon().factory()));
        server.createContext("/v1/chat/completions", this::handle);
        server.start();
    }

    String url() {
        return "http://localhost:" + server.getAddress().getPort();
    }

    private void handle(HttpExchange exchange) throws IOException {
        JsonNode request = mapper.readTree(exchange.getRequestBody());
        if (mode == Mode.FAIL) {
            respond(exchange, 500, Map.of("error", Map.of("message", "provider down")));
            return;
        }
        List<String> toolResults = request.get("messages").valueStream()
                .filter(m -> m.path("role").asText().equals("tool")).map(m -> m.path("content").asText()).toList();
        Map<String, Object> message;
        String finish = "stop";
        if (mode == Mode.ANSWER_WITHOUT_TOOLS) {
            message = Map.of("role", "assistant", "content", "It will arrive in 3 minutes, promise!");
        } else if (toolResults.isEmpty()) {
            finish = "tool_calls";
            message = Map.of("role", "assistant", "content", "", "tool_calls", tools.stream()
                    .map(t -> Map.of("id", "call-" + t, "type", "function", "function",
                            Map.of("name", t, "arguments", "{\"orderId\":\"" + orderId + "\"}"))).toList());
        } else {
            message = Map.of("role", "assistant", "content", "Tools said: " + String.join(" ", toolResults));
        }
        respond(exchange, 200, Map.of("id", "x", "object", "chat.completion", "created", 1, "model", "fake",
                "choices", List.of(Map.of("index", 0, "message", message, "finish_reason", finish)),
                "usage", Map.of("prompt_tokens", 1, "completion_tokens", 1, "total_tokens", 2)));
    }

    private void respond(HttpExchange exchange, int status, Object body) throws IOException {
        byte[] bytes = mapper.writeValueAsBytes(body);
        exchange.getResponseHeaders().set("Content-Type", "application/json");
        exchange.sendResponseHeaders(status, bytes.length);
        exchange.getResponseBody().write(bytes);
        exchange.close();
    }
}
