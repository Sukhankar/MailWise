package com.email.writer.app;

public class GeminiResponseException extends RuntimeException {

    public GeminiResponseException(String message) {
        super(message);
    }

    public GeminiResponseException(String message, Throwable cause) {
        super(message, cause);
    }
}
