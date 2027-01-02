package com.email.writer.app;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.netty.channel.ChannelOption;
import io.netty.handler.timeout.ReadTimeoutException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.slf4j.MDC;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.http.MediaType;
import org.springframework.http.client.reactive.ReactorClientHttpConnector;
import org.springframework.http.codec.ServerSentEvent;
import org.springframework.stereotype.Component;
import org.springframework.web.reactive.function.client.WebClient;
import org.springframework.web.reactive.function.client.WebClientRequestException;
import org.springframework.web.reactive.function.client.WebClientResponseException;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;
import reactor.core.Disposable;
import reactor.core.publisher.Mono;
import reactor.netty.http.client.HttpClient;
import reactor.util.retry.Retry;

import java.io.IOException;
import java.time.Duration;
import java.util.Map;
import java.util.concurrent.ThreadLocalRandom;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicReference;
import java.util.function.Function;

@Component
public class GeminiClient {

    private static final Logger log = LoggerFactory.getLogger(GeminiClient.class);
    private static final ParameterizedTypeReference<ServerSentEvent<String>> SSE_TYPE =
            new ParameterizedTypeReference<>() {};
    private static final String BUSY_MESSAGE = "The AI service is busy. Please try again in a moment.";

    private final WebClient webClient;
    private final WebClient streamWebClient;
    private final ObjectMapper objectMapper;
    private final DailyQuotaGuard dailyQuotaGuard;
    private final String geminiApiUrl;
    private final String geminiStreamUrl;
    private final String geminiApiKey;
    private final Duration streamTimeout;

    public GeminiClient(
            WebClient.Builder webClientBuilder,
            ObjectMapper objectMapper,
            GeminiProperties geminiProperties,
            DailyQuotaGuard dailyQuotaGuard) {
        int connectTimeoutMs = Math.toIntExact(geminiProperties.timeout().connect().toMillis());
        HttpClient syncHttpClient = HttpClient.create()
                .option(ChannelOption.CONNECT_TIMEOUT_MILLIS, connectTimeoutMs)
                .responseTimeout(geminiProperties.timeout().response());
        HttpClient streamHttpClient = HttpClient.create()
                .option(ChannelOption.CONNECT_TIMEOUT_MILLIS, connectTimeoutMs)
                .responseTimeout(geminiProperties.timeout().streamRead());
        this.webClient = webClientBuilder
                .clientConnector(new ReactorClientHttpConnector(syncHttpClient))
                .build();
        this.streamWebClient = webClientBuilder
                .clientConnector(new ReactorClientHttpConnector(streamHttpClient))
                .build();
        this.objectMapper = objectMapper;
        this.dailyQuotaGuard = dailyQuotaGuard;
        this.geminiApiUrl = geminiProperties.api().url();
        this.geminiStreamUrl = geminiApiUrl.replace(":generateContent", ":streamGenerateContent") + "?alt=sse";
        this.geminiApiKey = geminiProperties.api().key();
        this.streamTimeout = geminiProperties.timeout().stream();
    }

    public String generate(Map<String, Object> requestBody) {
        String requestId = MDC.get(RequestIdFilter.MDC_KEY);
        try {
            return Mono.defer(() -> {
                        dailyQuotaGuard.checkAndConsume();
                        return webClient.post()
                                .uri(geminiApiUrl)
                                .header("Content-Type", "application/json")
                                .header("x-goog-api-key", geminiApiKey)
                                .bodyValue(requestBody)
                                .retrieve()
                                .bodyToMono(String.class);
                    })
                    .retryWhen(Retry.from(signals -> signals.flatMap(rs -> {
                        if (rs.totalRetries() == 0 && isBusyError(rs.failure())) {
                            long jitterMs = ThreadLocalRandom.current().nextInt(500, 1001);
                            int status = ((WebClientResponseException) rs.failure()).getStatusCode().value();
                            withMdc(requestId, () ->
                                    log.warn("Gemini busy (status={}), retrying once in {}ms", status, jitterMs));
                            return Mono.delay(Duration.ofMillis(jitterMs));
                        }
                        return Mono.error(rs.failure());
                    })))
                    .block();
        } catch (WebClientResponseException ex) {
            if (isBusyError(ex)) {
                throw new GeminiBusyException(parseRetryAfter(ex), ex);
            }
            throw ex;
        }
    }

    public SseEmitter stream(Map<String, Object> requestBody, Function<String, String> chunkExtractor) {
        return stream(requestBody, chunkExtractor, new SseEmitter(streamTimeout.toMillis()));
    }

    SseEmitter stream(
            Map<String, Object> requestBody,
            Function<String, String> chunkExtractor,
            SseEmitter emitter) {
        dailyQuotaGuard.checkAndConsume();
        String requestId = MDC.get(RequestIdFilter.MDC_KEY);

        AtomicReference<Disposable> subscriptionRef = new AtomicReference<>();
        AtomicBoolean finished = new AtomicBoolean(false);
        AtomicBoolean cancelled = new AtomicBoolean(false);
        AtomicBoolean emittedAny = new AtomicBoolean(false);
        AtomicBoolean prefixResolved = new AtomicBoolean(false);
        StringBuilder pending = new StringBuilder();

        Runnable disposeUpstream = () -> {
            cancelled.set(true);
            Disposable sub = subscriptionRef.getAndSet(null);
            if (sub != null && !sub.isDisposed()) {
                sub.dispose();
            }
        };

        emitter.onCompletion(disposeUpstream);
        emitter.onError(ex -> disposeUpstream.run());
        emitter.onTimeout(() -> withMdc(requestId, () -> {
            disposeUpstream.run();
            if (finished.compareAndSet(false, true)) {
                sendEvent(emitter, "error", Map.of("error", "The AI took too long to respond. Please try again."));
                emitter.complete();
            }
        }));

        Disposable subscription = streamWebClient.post()
                .uri(geminiStreamUrl)
                .contentType(MediaType.APPLICATION_JSON)
                .accept(MediaType.TEXT_EVENT_STREAM)
                .header("x-goog-api-key", geminiApiKey)
                .bodyValue(requestBody)
                .retrieve()
                .bodyToFlux(SSE_TYPE)
                .subscribe(
                        sse -> withMdc(requestId, () -> {
                            if (finished.get() || cancelled.get()) return;
                            String payload = sse.data();
                            if (payload == null || payload.isBlank() || "[DONE]".equals(payload.trim())) {
                                return;
                            }
                            try {
                                String chunk = chunkExtractor.apply(payload);
                                if (chunk == null || chunk.isEmpty()) {
                                    return;
                                }
                                String toSend = chunk;
                                if (!prefixResolved.get()) {
                                    pending.append(chunk);
                                    if (OutOfScopeException.isPotentialPrefix(pending.toString())) {
                                        return;
                                    }
                                    prefixResolved.set(true);
                                    toSend = pending.toString();
                                    pending.setLength(0);
                                }
                                emittedAny.set(true);
                                if (!sendEvent(emitter, null, Map.of("text", toSend))) {
                                    finished.set(true);
                                    disposeUpstream.run();
                                }
                            } catch (RuntimeException ex) {
                                if (finished.compareAndSet(false, true)) {
                                    disposeUpstream.run();
                                    sendEvent(emitter, "error", Map.of("error", mapStreamError(ex)));
                                    emitter.complete();
                                }
                            }
                        }),
                        err -> withMdc(requestId, () -> {
                            if (finished.compareAndSet(false, true)) {
                                sendEvent(emitter, "error", Map.of("error", mapStreamError(err)));
                                emitter.complete();
                            }
                        }),
                        () -> withMdc(requestId, () -> {
                            if (finished.compareAndSet(false, true)) {
                                if (!prefixResolved.get() && pending.length() > 0) {
                                    String buffered = pending.toString();
                                    if (OutOfScopeException.isOutOfScope(buffered)) {
                                        sendEvent(emitter, "out_of_scope", Map.of("message", OutOfScopeException.MESSAGE));
                                        emitter.complete();
                                        return;
                                    }
                                    emittedAny.set(true);
                                    if (!sendEvent(emitter, null, Map.of("text", buffered))) {
                                        emitter.complete();
                                        return;
                                    }
                                }
                                if (!emittedAny.get()) {
                                    sendEvent(emitter, "error", Map.of("error", "The AI returned an unexpected response. Please try again."));
                                } else {
                                    sendEvent(emitter, "done", Map.of());
                                }
                                emitter.complete();
                            }
                        })
                );

        subscriptionRef.set(subscription);
        if (cancelled.get() || finished.get()) {
            disposeUpstream.run();
        }
        return emitter;
    }

    private void withMdc(String requestId, Runnable action) {
        String previous = MDC.get(RequestIdFilter.MDC_KEY);
        if (requestId != null) {
            MDC.put(RequestIdFilter.MDC_KEY, requestId);
        } else {
            MDC.remove(RequestIdFilter.MDC_KEY);
        }
        try {
            action.run();
        } finally {
            if (previous != null) {
                MDC.put(RequestIdFilter.MDC_KEY, previous);
            } else {
                MDC.remove(RequestIdFilter.MDC_KEY);
            }
        }
    }

    private boolean isBusyError(Throwable err) {
        if (err instanceof WebClientResponseException ex) {
            int code = ex.getStatusCode().value();
            return code == 429 || code == 503;
        }
        return false;
    }

    private int parseRetryAfter(WebClientResponseException ex) {
        String raw = ex.getHeaders().getFirst("Retry-After");
        if (raw != null) {
            try {
                int seconds = Integer.parseInt(raw.trim());
                return Math.max(1, Math.min(60, seconds));
            } catch (NumberFormatException ignored) {
                // Non-numeric Retry-After (e.g. HTTP-date); fall back to default
            }
        }
        return 10;
    }

    private boolean sendEvent(SseEmitter emitter, String eventName, Map<String, String> payload) {
        try {
            SseEmitter.SseEventBuilder builder = SseEmitter.event()
                    .data(objectMapper.writeValueAsString(payload), MediaType.APPLICATION_JSON);
            if (eventName != null) {
                builder.name(eventName);
            }
            emitter.send(builder);
            return true;
        } catch (IOException | IllegalStateException ex) {
            log.debug("Client disconnected during SSE send: {}", ex.getMessage());
            return false;
        }
    }

    private String mapStreamError(Throwable err) {
        if (err instanceof WebClientResponseException ex) {
            if (isBusyError(ex)) {
                log.warn("Gemini stream busy: status={}", ex.getStatusCode());
                return BUSY_MESSAGE;
            }
            log.error("Gemini stream error: status={} body={}", ex.getStatusCode(), ex.getResponseBodyAsString());
            return "The AI service returned an error. Please try again.";
        }
        if (err instanceof WebClientRequestException ex) {
            if (ex.getCause() instanceof ReadTimeoutException) {
                log.error("Gemini stream request timed out");
                return "The AI took too long to respond. Please try again.";
            }
            log.error("Gemini stream request failed: {}", ex.getMessage());
            return "Couldn't reach the AI service. Please try again in a moment.";
        }
        if (err instanceof GeminiBlockedException ex) {
            log.warn("Gemini stream blocked: {}", ex.getMessage());
            return "The AI declined to write a reply to this email.";
        }
        if (err instanceof GeminiResponseException ex) {
            log.error("Gemini stream parsing failed: {}", ex.getMessage());
            return "The AI returned an unexpected response. Please try again.";
        }
        log.error("Unexpected streaming error", err);
        return "An unexpected error occurred";
    }
}
