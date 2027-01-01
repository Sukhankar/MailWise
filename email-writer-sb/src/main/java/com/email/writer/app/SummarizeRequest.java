package com.email.writer.app;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import lombok.Data;

@Data
public class SummarizeRequest {

    @NotBlank(message = "emailContent must not be blank")
    @Size(max = 10000, message = "emailContent must not exceed 10000 characters")
    private String emailContent;
}
