package com.email.writer.app;

import org.junit.jupiter.api.Test;
import org.springframework.boot.autoconfigure.AutoConfigurations;
import org.springframework.boot.autoconfigure.context.ConfigurationPropertiesAutoConfiguration;
import org.springframework.boot.autoconfigure.validation.ValidationAutoConfiguration;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import org.springframework.context.annotation.Configuration;

import static org.assertj.core.api.Assertions.assertThat;

class GeminiPropertiesTest {

    private final ApplicationContextRunner contextRunner = new ApplicationContextRunner()
            .withConfiguration(AutoConfigurations.of(
                    ConfigurationPropertiesAutoConfiguration.class,
                    ValidationAutoConfiguration.class
            ))
            .withUserConfiguration(TestConfig.class);

    @Configuration
    @EnableConfigurationProperties(GeminiProperties.class)
    static class TestConfig {}

    @Test
    void bindsValidProperties() {
        contextRunner
                .withPropertyValues(
                        "gemini.api.url=https://example.com/v1beta/models/gemini:generateContent",
                        "gemini.api.key=test-key",
                        "gemini.timeout.connect=5s",
                        "gemini.timeout.response=30s",
                        "gemini.timeout.stream=60s",
                        "gemini.timeout.stream-read=60s",
                        "gemini.daily-limit=500"
                )
                .run(context -> {
                    assertThat(context).hasNotFailed();
                    GeminiProperties props = context.getBean(GeminiProperties.class);
                    assertThat(props.dailyLimit()).isEqualTo(500);
                });
    }

    @Test
    void failsWhenUrlLacksGenerateContent() {
        contextRunner
                .withPropertyValues(
                        "gemini.api.url=https://example.com/v1beta/models/gemini",
                        "gemini.api.key=test-key",
                        "gemini.timeout.connect=5s",
                        "gemini.timeout.response=30s",
                        "gemini.timeout.stream=60s",
                        "gemini.timeout.stream-read=60s",
                        "gemini.daily-limit=1000"
                )
                .run(context -> assertThat(context).hasFailed());
    }

    @Test
    void failsWhenUrlContainsQueryString() {
        contextRunner
                .withPropertyValues(
                        "gemini.api.url=https://example.com/v1beta/models/gemini:generateContent?key=",
                        "gemini.api.key=test-key",
                        "gemini.timeout.connect=5s",
                        "gemini.timeout.response=30s",
                        "gemini.timeout.stream=60s",
                        "gemini.timeout.stream-read=60s",
                        "gemini.daily-limit=1000"
                )
                .run(context -> assertThat(context).hasFailed());
    }

    @Test
    void failsWhenKeyIsBlank() {
        contextRunner
                .withPropertyValues(
                        "gemini.api.url=https://example.com/v1beta/models/gemini:generateContent",
                        "gemini.api.key=   ",
                        "gemini.timeout.connect=5s",
                        "gemini.timeout.response=30s",
                        "gemini.timeout.stream=60s",
                        "gemini.timeout.stream-read=60s",
                        "gemini.daily-limit=1000"
                )
                .run(context -> assertThat(context).hasFailed());
    }
}
