package com.email.writer.app;

public class RequestTooLargeException extends RuntimeException {

    public RequestTooLargeException() {
        super("Request body exceeds maximum allowed size");
    }
}
