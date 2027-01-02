package com.email.writer.app;

public class OutOfScopeException extends RuntimeException {

    public static final String MARKER = "MAILWISE_OUT_OF_SCOPE";
    public static final String MESSAGE =
            "I'm MailWise, an AI assistant built by the MailWise team to write email replies. I can't help with that, "
            + "but paste an email you received and I'll draft a reply. Thanks for using MailWise.";

    public OutOfScopeException() {
        super(MESSAGE);
    }

    public static boolean isOutOfScope(String text) {
        if (text == null) {
            return false;
        }
        String trimmed = text.trim();
        return trimmed.equals(MARKER) || trimmed.equals(MARKER + ".");
    }

    public static boolean isPotentialPrefix(String text) {
        if (text == null) {
            return true;
        }
        String stripped = text.stripLeading();
        if (stripped.isEmpty()) {
            return true;
        }
        if (stripped.length() <= MARKER.length()) {
            return MARKER.startsWith(stripped);
        }
        if (!stripped.startsWith(MARKER)) {
            return false;
        }
        String tail = stripped.substring(MARKER.length());
        return tail.isBlank()
                || tail.equals(".")
                || (tail.startsWith(".") && tail.substring(1).isBlank());
    }
}
