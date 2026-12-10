package com.email.writer.app;

import io.netty.handler.timeout.ReadTimeoutException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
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

    public GlobalExceptionHandler(@Value("${gemini.timeout.response}") Duration responseTimeout) {
        this.responseTimeout = responseTimeout;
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
        log.warn("Invalid request body: {}", ex.getMessage());
        return errorResponse(HttpStatus.BAD_REQUEST, "Invalid request body");
    }

    @ExceptionHandler(WebClientResponseException.class)
    public ResponseEntity<Map<String, String>> handleUpstreamStatus(WebClientResponseException ex) {
        log.error("Gemini API error: status={} body={}", ex.getStatusCode(), ex.getResponseBodyAsString());
        return errorResponse(HttpStatus.BAD_GATEWAY, "Upstream AI service error");
    }

    @ExceptionHandler(WebClientRequestException.class)
    public ResponseEntity<Map<String, String>> handleUpstreamRequest(WebClientRequestException ex) {
        if (ex.getCause() instanceof ReadTimeoutException) {
            log.error("Gemini request timed out after {}ms", responseTimeout.toMillis());
            return errorResponse(HttpStatus.GATEWAY_TIMEOUT, "Upstream AI service timed out");
        }
        log.error("Gemini request failed: {}", ex.getMessage());
        return errorResponse(HttpStatus.BAD_GATEWAY, "Unable to reach upstream AI service");
    }

    @ExceptionHandler(GeminiBlockedException.class)
    public ResponseEntity<Map<String, String>> handleBlockedGeminiResponse(GeminiBlockedException ex) {
        log.warn("Gemini blocked response: {}", ex.getMessage());
        return errorResponse(HttpStatus.BAD_GATEWAY, "The AI declined to write a reply to this email.");
    }

    @ExceptionHandler(GeminiResponseException.class)
    public ResponseEntity<Map<String, String>> handleMalformedGeminiResponse(GeminiResponseException ex) {
        log.error("Gemini response parsing failed: {}", ex.getMessage());
        return errorResponse(HttpStatus.BAD_GATEWAY, "Invalid response from upstream AI service");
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
            return ResponseEntity.status(status).body(Map.of("error", message));
        }
        log.error("Unhandled error", ex);
        return errorResponse(HttpStatus.INTERNAL_SERVER_ERROR, "An unexpected error occurred");
    }

    private ResponseEntity<Map<String, String>> errorResponse(HttpStatus status, String message) {
        return ResponseEntity.status(status).body(Map.of("error", message));
    }
}
