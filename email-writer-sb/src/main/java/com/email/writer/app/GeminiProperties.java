package com.email.writer.app;

import jakarta.validation.Valid;
import jakarta.validation.constraints.AssertTrue;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Positive;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.validation.annotation.Validated;

import java.time.Duration;

@ConfigurationProperties("gemini")
@Validated
public record GeminiProperties(
        @NotNull @Valid Api api,
        @Pattern(
                regexp = "^(?i)(|minimal|low|medium|high)$",
                message = "gemini.thinking-level must be one of: minimal, low, medium, high"
        ) String thinkingLevel,
        @NotNull @Valid Timeout timeout,
        @Positive int dailyLimit
) {
    public record Api(
            @NotBlank(message = "gemini.api.url must not be blank") String url,
            @NotBlank(message = "gemini.api.key must not be blank") String key
    ) {
        @AssertTrue(message = "gemini.api.url must contain ':generateContent'")
        public boolean isGenerateContentUrl() {
            return url == null || url.contains(":generateContent");
        }

        @AssertTrue(message = "gemini.api.url must not contain '?'")
        public boolean hasNoQueryString() {
            return url == null || !url.contains("?");
        }
    }

    public record Timeout(
            @NotNull Duration connect,
            @NotNull Duration response,
            @NotNull Duration stream,
            @NotNull Duration streamRead
    ) {}
}
