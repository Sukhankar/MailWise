package com.email.writer.app;

public class GeminiBusyException extends RuntimeException {

    private final int retryAfterSeconds;

    public GeminiBusyException(int retryAfterSeconds, Throwable cause) {
        super("Gemini service busy", cause);
        this.retryAfterSeconds = retryAfterSeconds;
    }

    public int getRetryAfterSeconds() {
        return retryAfterSeconds;
    }
}
