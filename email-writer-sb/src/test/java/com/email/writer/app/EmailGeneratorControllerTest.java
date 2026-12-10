package com.email.writer.app;

import io.netty.handler.timeout.ReadTimeoutException;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.web.reactive.function.client.WebClientRequestException;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.net.URI;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.asyncDispatch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.request;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(EmailGeneratorController.class)
class EmailGeneratorControllerTest {

    @Autowired
    private MockMvc mockMvc;

    @MockitoBean
    private EmailGeneratorService emailGeneratorService;

    @Test
    void returns200WithGeneratedReply() throws Exception {
        when(emailGeneratorService.generateEmailReply(any()))
                .thenReturn("Sounds good, see you at 3pm.");

        mockMvc.perform(post("/api/email/generate")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"emailContent":"Meet at 3pm?","tone":"professional"}
                                """))
                .andExpect(status().isOk())
                .andExpect(content().string("Sounds good, see you at 3pm."));
    }

    @Test
    void returns400WhenEmailContentIsBlank() throws Exception {
        mockMvc.perform(post("/api/email/generate")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"emailContent":"   ","tone":"professional"}
                                """))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("emailContent must not be blank"));
    }

    @Test
    void returns400WhenToneIsInvalid() throws Exception {
        mockMvc.perform(post("/api/email/generate")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"emailContent":"Hello","tone":"angry"}
                                """))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("tone must be one of: professional, casual, friendly"));
    }

    @Test
    void returns400WhenLengthOrIntentIsInvalid() throws Exception {
        mockMvc.perform(post("/api/email/generate")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"emailContent":"Hello","length":"huge"}
                                """))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("length must be one of: short, medium, detailed"));

        mockMvc.perform(post("/api/email/generate")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"emailContent":"Hello","intent":"unknown"}
                                """))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("intent must be one of: accept, decline, more_info, follow_up"));

        mockMvc.perform(post("/api/email/generate")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"emailContent":"Hello","mode":"forward"}
                                """))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("mode must be one of: reply, compose"));
    }

    @Test
    void returns400OnMalformedJson() throws Exception {
        mockMvc.perform(post("/api/email/generate")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"emailContent\":"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("Invalid request body"));
    }

    @Test
    void returns502WhenGeminiResponseIsMalformed() throws Exception {
        when(emailGeneratorService.generateEmailReply(any()))
                .thenThrow(new GeminiResponseException("Missing reply text"));

        mockMvc.perform(post("/api/email/generate")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"emailContent":"Hello","tone":"friendly"}
                                """))
                .andExpect(status().isBadGateway())
                .andExpect(jsonPath("$.error").value("Invalid response from upstream AI service"));
    }

    @Test
    void returns502WithDeclinedMessageWhenGeminiBlocksResponse() throws Exception {
        when(emailGeneratorService.generateEmailReply(any()))
                .thenThrow(new GeminiBlockedException("SAFETY"));

        mockMvc.perform(post("/api/email/generate")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"emailContent":"Hello"}
                                """))
                .andExpect(status().isBadGateway())
                .andExpect(jsonPath("$.error").value("The AI declined to write a reply to this email."));
    }

    @Test
    void returns504WhenUpstreamTimesOut() throws Exception {
        WebClientRequestException timeout = new WebClientRequestException(
                ReadTimeoutException.INSTANCE,
                HttpMethod.POST,
                URI.create("https://example.com"),
                HttpHeaders.EMPTY
        );
        when(emailGeneratorService.generateEmailReply(any())).thenThrow(timeout);

        mockMvc.perform(post("/api/email/generate")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"emailContent":"Hello"}
                                """))
                .andExpect(status().isGatewayTimeout())
                .andExpect(jsonPath("$.error").value("Upstream AI service timed out"));
    }

    @Test
    void returns405OnGetRequest() throws Exception {
        mockMvc.perform(get("/api/email/generate"))
                .andExpect(status().isMethodNotAllowed())
                .andExpect(jsonPath("$.error").isNotEmpty());
    }

    @Test
    void returns415WhenContentTypeIsMissing() throws Exception {
        mockMvc.perform(post("/api/email/generate")
                        .content("""
                                {"emailContent":"Hello"}
                                """))
                .andExpect(status().isUnsupportedMediaType())
                .andExpect(jsonPath("$.error").isNotEmpty());
    }

    @Test
    void streamsJsonChunksIncludingNewlinesAndDoneEvent() throws Exception {
        SseEmitter emitter = new SseEmitter(5_000L);
        emitter.send(SseEmitter.event().data("{\"text\":\"Hello,\"}", MediaType.APPLICATION_JSON));
        emitter.send(SseEmitter.event().data("{\"text\":\"line1\\nline2\"}", MediaType.APPLICATION_JSON));
        emitter.send(SseEmitter.event().name("done").data("{}", MediaType.APPLICATION_JSON));
        emitter.complete();

        when(emailGeneratorService.streamEmailReply(any())).thenReturn(emitter);

        MvcResult mvcResult = mockMvc.perform(post("/api/email/generate/stream")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"emailContent":"Hello"}
                                """))
                .andExpect(request().asyncStarted())
                .andReturn();

        String body = mockMvc.perform(asyncDispatch(mvcResult))
                .andExpect(status().isOk())
                .andReturn()
                .getResponse()
                .getContentAsString();

        assertThat(body).contains("data:{\"text\":\"Hello,\"}\n\n");
        assertThat(body).contains("data:{\"text\":\"line1\\nline2\"}\n\n");
        assertThat(body).contains("event:done\ndata:{}\n\n");
    }

    @Test
    void streamsErrorEventOnUpstreamFailure() throws Exception {
        SseEmitter emitter = new SseEmitter(5_000L);
        emitter.send(SseEmitter.event().name("error").data("{\"error\":\"Upstream AI service error\"}", MediaType.APPLICATION_JSON));
        emitter.complete();

        when(emailGeneratorService.streamEmailReply(any())).thenReturn(emitter);

        MvcResult mvcResult = mockMvc.perform(post("/api/email/generate/stream")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"emailContent":"Hello"}
                                """))
                .andExpect(request().asyncStarted())
                .andReturn();

        String body = mockMvc.perform(asyncDispatch(mvcResult))
                .andExpect(status().isOk())
                .andReturn()
                .getResponse()
                .getContentAsString();

        assertThat(body).contains("event:error\ndata:{\"error\":\"Upstream AI service error\"}\n\n");
    }

    @Test
    void returns400JsonBeforeStreamWhenInputIsInvalid() throws Exception {
        mockMvc.perform(post("/api/email/generate/stream")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"emailContent":"   "}
                                """))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("emailContent must not be blank"));
    }
}
