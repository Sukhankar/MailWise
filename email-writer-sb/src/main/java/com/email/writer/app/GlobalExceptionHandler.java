package com.email.writer.app;

import io.netty.handler.timeout.ReadTimeoutException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.slf4j.MDC;
import org.springframework.http.HttpStatus;
import org.springframework.http.HttpStatusCode;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.web.ErrorResponse;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.context.request.async.AsyncRequestNotUsableException;
import org.springframework.web.context.request.async.AsyncRequestTimeoutException;
import org.springframework.web.reactive.function.client.WebClientRequestException;
import org.springframework.web.reactive.function.client.WebClientResponseException;

import java.time.Duration;
import java.util.Map;

@RestControllerAdvice
public class GlobalExceptionHandler {

    private static final Logger log = LoggerFactory.getLogger(GlobalExceptionHandler.class);
    private final Duration responseTimeout;

    public GlobalExceptionHandler(GeminiProperties geminiProperties) {
        this.responseTimeout = geminiProperties.timeout().response();
    }

    @ExceptionHandler(MethodArgumentNotValidException.class)
    public ResponseEntity<Map<String, String>> handleValidation(MethodArgumentNotValidException ex) {
        String message = ex.getBindingResult().getFieldErrors().stream()
                .map(error -> error.getDefaultMessage())
                .findFirst()
                .orElse("Validation failed");
        log.warn("Validation failed: {}", message);
        return errorResponse(HttpStatus.BAD_REQUEST, message);
    }

    @ExceptionHandler(HttpMessageNotReadableException.class)
    public ResponseEntity<Map<String, String>> handleUnreadableBody(HttpMessageNotReadableException ex) {
        if (hasCause(ex, RequestTooLargeException.class)) {
            log.warn("Request body exceeded size limit");
            return errorResponse(HttpStatus.PAYLOAD_TOO_LARGE, "Request body too large.");
        }
        log.warn("Invalid request body: {}", ex.getMessage());
        return errorResponse(HttpStatus.BAD_REQUEST, "Invalid request body");
    }

    @ExceptionHandler(RequestTooLargeException.class)
    public ResponseEntity<Map<String, String>> handleTooLarge(RequestTooLargeException ex) {
        log.warn("Request body exceeded size limit");
        return errorResponse(HttpStatus.PAYLOAD_TOO_LARGE, "Request body too large.");
    }

    @ExceptionHandler(GeminiBusyException.class)
    public ResponseEntity<Map<String, String>> handleGeminiBusy(GeminiBusyException ex) {
        log.warn("Gemini service busy, returning 503 with Retry-After={}", ex.getRetryAfterSeconds());
        return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE)
                .header("Retry-After", String.valueOf(ex.getRetryAfterSeconds()))
                .body(errorBody("The AI service is busy. Please try again in a moment."));
    }

    @ExceptionHandler(DailyQuotaExceededException.class)
    public ResponseEntity<Map<String, String>> handleQuotaExceeded(DailyQuotaExceededException ex) {
        log.warn("Daily Gemini quota reached");
        return errorResponse(HttpStatus.SERVICE_UNAVAILABLE, "Daily limit reached. Try again tomorrow.");
    }

    @ExceptionHandler(WebClientResponseException.class)
    public ResponseEntity<Map<String, String>> handleUpstreamStatus(WebClientResponseException ex) {
        log.error("Gemini API error: status={} body={}", ex.getStatusCode(), ex.getResponseBodyAsString());
        return errorResponse(HttpStatus.BAD_GATEWAY, "The AI service returned an error. Please try again.");
    }

    @ExceptionHandler(WebClientRequestException.class)
    public ResponseEntity<Map<String, String>> handleUpstreamRequest(WebClientRequestException ex) {
        if (ex.getCause() instanceof ReadTimeoutException) {
            log.error("Gemini request timed out after {}ms", responseTimeout.toMillis());
            return errorResponse(HttpStatus.GATEWAY_TIMEOUT, "The AI took too long to respond. Please try again.");
        }
        log.error("Gemini request failed: {}", ex.getMessage());
        return errorResponse(HttpStatus.BAD_GATEWAY, "Couldn't reach the AI service. Please try again in a moment.");
    }

    @ExceptionHandler(GeminiBlockedException.class)
    public ResponseEntity<Map<String, String>> handleBlockedGeminiResponse(GeminiBlockedException ex) {
        log.warn("Gemini blocked response: {}", ex.getMessage());
        return errorResponse(HttpStatus.BAD_GATEWAY, "The AI declined to write a reply to this email.");
    }

    @ExceptionHandler(GeminiResponseException.class)
    public ResponseEntity<Map<String, String>> handleMalformedGeminiResponse(GeminiResponseException ex) {
        log.error("Gemini response parsing failed: {}", ex.getMessage());
        return errorResponse(HttpStatus.BAD_GATEWAY, "The AI returned an unexpected response. Please try again.");
    }

    @ExceptionHandler(OutOfScopeException.class)
    public ResponseEntity<Map<String, String>> handleOutOfScope(OutOfScopeException ex) {
        log.info("Out-of-scope request declined");
        String requestId = MDC.get(RequestIdFilter.MDC_KEY);
        return ResponseEntity.status(HttpStatus.UNPROCESSABLE_ENTITY).body(Map.of(
                "error", OutOfScopeException.MESSAGE,
                "requestId", requestId != null ? requestId : "",
                "code", "out_of_scope"
        ));
    }

    @ExceptionHandler({AsyncRequestTimeoutException.class, AsyncRequestNotUsableException.class})
    public void handleAsyncDisconnect(Exception ex) {
        log.debug("Async SSE request ended: {}", ex.getMessage());
    }

    @ExceptionHandler(Exception.class)
    public ResponseEntity<Map<String, String>> handleUnexpected(Exception ex) {
        if (ex instanceof ErrorResponse errorResponse) {
            HttpStatusCode status = errorResponse.getStatusCode();
            String detail = errorResponse.getBody().getDetail();
            String message = (detail != null && !detail.isBlank()) ? detail : "Request error";
            log.warn("Request failed with {}: {}", status.value(), ex.getMessage());
            return errorResponse(status, message);
        }
        log.error("Unhandled error", ex);
        return errorResponse(HttpStatus.INTERNAL_SERVER_ERROR, "An unexpected error occurred");
    }

    private ResponseEntity<Map<String, String>> errorResponse(HttpStatusCode status, String message) {
        return ResponseEntity.status(status).body(errorBody(message));
    }

    private Map<String, String> errorBody(String message) {
        String requestId = MDC.get(RequestIdFilter.MDC_KEY);
        return Map.of("error", message, "requestId", requestId != null ? requestId : "");
    }

    private boolean hasCause(Throwable ex, Class<? extends Throwable> target) {
        Throwable current = ex;
        while (current != null) {
            if (target.isInstance(current)) {
                return true;
            }
            current = current.getCause();
        }
        return false;
    }
}
