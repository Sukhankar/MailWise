package com.email.writer.app;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

import static org.hamcrest.Matchers.matchesPattern;
import static org.hamcrest.Matchers.not;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.options;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(
        controllers = {EmailGeneratorController.class, HealthController.class},
        properties = {
                "gemini.api.url=https://example.com/v1beta/models/gemini:generateContent",
                "gemini.api.key=test-key"
        }
)
@Import({RequestIdFilter.class, CorsConfig.class, RequestSizeFilter.class, RateLimitFilter.class})
class RateLimitFilterTest {

    @Autowired
    private MockMvc mockMvc;

    @MockitoBean
    private EmailGeneratorService emailGeneratorService;

    @Test
    void returns429On21stRequestFromSameIp() throws Exception {
        when(emailGeneratorService.generateEmailReply(any())).thenReturn("ok");

        for (int i = 0; i < 20; i++) {
            mockMvc.perform(post("/api/email/generate")
                            .header("X-Forwarded-For", "198.51.100.1")
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("""
                                    {"emailContent":"Hello"}
                                    """))
                    .andExpect(status().isOk());
        }

        mockMvc.perform(post("/api/email/generate")
                        .header("X-Forwarded-For", "198.51.100.1")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"emailContent":"Hello"}
                                """))
                .andExpect(status().isTooManyRequests())
                .andExpect(jsonPath("$.error").value("Too many requests. Please try again later."));
    }

    @Test
    void spoofedLeftSideXForwardedForDoesNotResetLimit() throws Exception {
        when(emailGeneratorService.generateEmailReply(any())).thenReturn("ok");

        for (int i = 0; i < 20; i++) {
            mockMvc.perform(post("/api/email/generate")
                            .header("X-Forwarded-For", "10.0.0." + i + ", 198.51.100.2")
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("""
                                    {"emailContent":"Hello"}
                                    """))
                    .andExpect(status().isOk());
        }

        mockMvc.perform(post("/api/email/generate")
                        .header("X-Forwarded-For", "10.0.0.99, 198.51.100.2")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"emailContent":"Hello"}
                                """))
                .andExpect(status().isTooManyRequests());
    }

    @Test
    void rateLimitedResponseForAllowedOriginIncludesCorsHeader() throws Exception {
        when(emailGeneratorService.generateEmailReply(any())).thenReturn("ok");

        for (int i = 0; i < 20; i++) {
            mockMvc.perform(post("/api/email/generate")
                            .header("Origin", "http://localhost:5173")
                            .header("X-Forwarded-For", "198.51.100.3")
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("""
                                    {"emailContent":"Hello"}
                                    """))
                    .andExpect(status().isOk());
        }

        mockMvc.perform(post("/api/email/generate")
                        .header("Origin", "http://localhost:5173")
                        .header("X-Forwarded-For", "198.51.100.3")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"emailContent":"Hello"}
                                """))
                .andExpect(status().isTooManyRequests())
                .andExpect(header().string("Access-Control-Allow-Origin", "http://localhost:5173"))
                .andExpect(header().exists("X-Request-Id"))
                .andExpect(header().string("X-Content-Type-Options", "nosniff"))
                .andExpect(header().string("Referrer-Policy", "no-referrer"))
                .andExpect(header().string("Cache-Control", "no-store"))
                .andExpect(jsonPath("$.requestId").isNotEmpty());
    }

    @Test
    void optionsAndNonApiPathsAreNotRateLimited() throws Exception {
        for (int i = 0; i < 25; i++) {
            mockMvc.perform(options("/api/email/generate")
                            .header("Origin", "http://localhost:5173")
                            .header("Access-Control-Request-Method", "POST")
                            .header("X-Forwarded-For", "198.51.100.4"))
                    .andExpect(status().isOk());

            mockMvc.perform(get("/other")
                            .header("X-Forwarded-For", "198.51.100.4"))
                    .andExpect(status().isNotFound());
        }
    }

    @Test
    void healthReturns200AndIsNotRateLimited() throws Exception {
        for (int i = 0; i < 25; i++) {
            mockMvc.perform(get("/health")
                            .header("Origin", "http://localhost:5173")
                            .header("X-Forwarded-For", "198.51.100.5"))
                    .andExpect(status().isOk())
                    .andExpect(header().string("Access-Control-Allow-Origin", "http://localhost:5173"))
                    .andExpect(header().string("X-Content-Type-Options", "nosniff"))
                    .andExpect(header().string("Referrer-Policy", "no-referrer"))
                    .andExpect(header().doesNotExist("Cache-Control"))
                    .andExpect(jsonPath("$.status").value("ok"));
        }
    }

    @Test
    void validatesIncomingRequestIdHeader() throws Exception {
        when(emailGeneratorService.generateEmailReply(any())).thenReturn("ok");

        mockMvc.perform(post("/api/email/generate")
                        .header("X-Forwarded-For", "198.51.100.6")
                        .header("X-Request-Id", "valid-id-123")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"emailContent":"Hello"}
                                """))
                .andExpect(status().isOk())
                .andExpect(header().string("X-Request-Id", "valid-id-123"));

        String uuidPattern = "^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$";
        mockMvc.perform(post("/api/email/generate")
                        .header("X-Forwarded-For", "198.51.100.6")
                        .header("X-Request-Id", "bad\nid")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"emailContent":"Hello"}
                                """))
                .andExpect(status().isOk())
                .andExpect(header().string("X-Request-Id", matchesPattern(uuidPattern)));

        String tooLong = "a".repeat(200);
        mockMvc.perform(post("/api/email/generate")
                        .header("X-Forwarded-For", "198.51.100.6")
                        .header("X-Request-Id", tooLong)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"emailContent":"Hello"}
                                """))
                .andExpect(status().isOk())
                .andExpect(header().string("X-Request-Id", not(tooLong)))
                .andExpect(header().string("X-Request-Id", matchesPattern(uuidPattern)));
    }

    @Test
    void rejectsOversizedContentLengthAndChunkedBodiesWith413() throws Exception {
        String oversizedJson = "{\"emailContent\":\"" + "x".repeat(140_000) + "\"}";
        mockMvc.perform(post("/api/email/generate")
                        .header("X-Forwarded-For", "198.51.100.7")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(oversizedJson))
                .andExpect(status().isPayloadTooLarge())
                .andExpect(jsonPath("$.error").value("Request body too large."))
                .andExpect(jsonPath("$.requestId").isNotEmpty());

        RequestSizeFilter filter = new RequestSizeFilter();
        org.springframework.mock.web.MockHttpServletRequest chunkedReq =
                new org.springframework.mock.web.MockHttpServletRequest("POST", "/api/email/generate") {
                    @Override
                    public long getContentLengthLong() {
                        return -1L;
                    }
                };
        chunkedReq.setContent(oversizedJson.getBytes(java.nio.charset.StandardCharsets.UTF_8));
        org.springframework.mock.web.MockHttpServletResponse res = new org.springframework.mock.web.MockHttpServletResponse();

        org.assertj.core.api.Assertions.assertThatThrownBy(() ->
                filter.doFilter(chunkedReq, res, (req, r) -> req.getInputStream().readAllBytes()))
                .isInstanceOf(RequestTooLargeException.class);
    }

    @Test
    void enforcesPerIpDailyLimitAndResetsAtUtcMidnight() throws Exception {
        java.util.concurrent.atomic.AtomicReference<java.time.Instant> now =
                new java.util.concurrent.atomic.AtomicReference<>(java.time.Instant.parse("2027-01-01T10:00:00Z"));
        java.time.Clock mutableClock = new java.time.Clock() {
            @Override
            public java.time.ZoneId getZone() {
                return java.time.ZoneOffset.UTC;
            }

            @Override
            public java.time.Clock withZone(java.time.ZoneId zone) {
                return this;
            }

            @Override
            public java.time.Instant instant() {
                return now.get();
            }
        };

        RateLimitFilter filter = new RateLimitFilter(20, 100, mutableClock);

        for (int i = 0; i < 100; i++) {
            if (i > 0 && i % 20 == 0) {
                now.set(now.get().plusSeconds(65));
            }
            org.springframework.mock.web.MockHttpServletRequest req =
                    new org.springframework.mock.web.MockHttpServletRequest("POST", "/api/email/generate");
            req.addHeader("X-Forwarded-For", "198.51.100.50");
            org.springframework.mock.web.MockHttpServletResponse res =
                    new org.springframework.mock.web.MockHttpServletResponse();
            filter.doFilter(req, res, (r, s) -> {});
            org.assertj.core.api.Assertions.assertThat(res.getStatus()).isEqualTo(200);
        }

        now.set(now.get().plusSeconds(65));
        org.springframework.mock.web.MockHttpServletRequest req101 =
                new org.springframework.mock.web.MockHttpServletRequest("POST", "/api/email/generate");
        req101.addHeader("X-Forwarded-For", "198.51.100.50");
        org.springframework.mock.web.MockHttpServletResponse res101 =
                new org.springframework.mock.web.MockHttpServletResponse();
        filter.doFilter(req101, res101, (r, s) -> {});
        org.assertj.core.api.Assertions.assertThat(res101.getStatus()).isEqualTo(429);
        org.assertj.core.api.Assertions.assertThat(res101.getContentAsString())
                .contains("You've reached today's limit. Try again tomorrow.");

        org.springframework.mock.web.MockHttpServletRequest otherIpReq =
                new org.springframework.mock.web.MockHttpServletRequest("POST", "/api/email/generate");
        otherIpReq.addHeader("X-Forwarded-For", "198.51.100.51");
        org.springframework.mock.web.MockHttpServletResponse otherIpRes =
                new org.springframework.mock.web.MockHttpServletResponse();
        filter.doFilter(otherIpReq, otherIpRes, (r, s) -> {});
        org.assertj.core.api.Assertions.assertThat(otherIpRes.getStatus()).isEqualTo(200);

        now.set(java.time.Instant.parse("2027-01-02T00:01:00Z"));
        org.springframework.mock.web.MockHttpServletRequest nextDayReq =
                new org.springframework.mock.web.MockHttpServletRequest("POST", "/api/email/generate");
        nextDayReq.addHeader("X-Forwarded-For", "198.51.100.50");
        org.springframework.mock.web.MockHttpServletResponse nextDayRes =
                new org.springframework.mock.web.MockHttpServletResponse();
        filter.doFilter(nextDayReq, nextDayRes, (r, s) -> {});
        org.assertj.core.api.Assertions.assertThat(nextDayRes.getStatus()).isEqualTo(200);
    }
}
