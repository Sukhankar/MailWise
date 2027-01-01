package com.email.writer.app;

public class DailyQuotaExceededException extends RuntimeException {

    public DailyQuotaExceededException() {
        super("Daily Gemini quota reached");
    }
}
