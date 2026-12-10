package com.email.writer.app;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.options;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest({EmailGeneratorController.class, HealthController.class})
@Import({CorsConfig.class, RateLimitFilter.class})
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
                .andExpect(header().string("Access-Control-Allow-Origin", "http://localhost:5173"));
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
                            .header("X-Forwarded-For", "198.51.100.5"))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.status").value("ok"));
        }
    }
}
