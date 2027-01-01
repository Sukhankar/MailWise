package com.email.writer.app;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import lombok.Data;

import java.util.Map;

@Data
public class EmailRequest {

    public static final String ALLOWED_TONES = "^(|professional|casual|friendly)$";
    public static final String ALLOWED_LENGTHS = "^(|short|medium|detailed)$";
    public static final String ALLOWED_INTENTS = "^(|accept|decline|more_info|follow_up)$";
    public static final String ALLOWED_MODES = "^(|reply|compose)$";
    public static final String ALLOWED_LANGUAGES = "^(|auto|en|hi|mr|es|fr|de|pt|ar|ja|zh)$";

    public static final Map<String, String> LANGUAGE_NAMES = Map.of(
            "en", "English",
            "hi", "Hindi",
            "mr", "Marathi",
            "es", "Spanish",
            "fr", "French",
            "de", "German",
            "pt", "Portuguese",
            "ar", "Arabic",
            "ja", "Japanese",
            "zh", "Chinese"
    );

    @NotBlank(message = "emailContent must not be blank")
    @Size(max = 10000, message = "emailContent must not exceed 10000 characters")
    private String emailContent;

    @Pattern(
            regexp = ALLOWED_TONES,
            message = "tone must be one of: professional, casual, friendly"
    )
    private String tone;

    @Pattern(
            regexp = ALLOWED_LENGTHS,
            message = "length must be one of: short, medium, detailed"
    )
    private String length;

    @Pattern(
            regexp = ALLOWED_INTENTS,
            message = "intent must be one of: accept, decline, more_info, follow_up"
    )
    private String intent;

    @Pattern(
            regexp = ALLOWED_MODES,
            message = "mode must be one of: reply, compose"
    )
    private String mode;

    @Pattern(
            regexp = ALLOWED_LANGUAGES,
            message = "language must be one of: auto, en, hi, mr, es, fr, de, pt, ar, ja, zh"
    )
    private String language;

    @Size(max = 60, message = "senderName must not exceed 60 characters")
    private String senderName;

    @Size(max = 300, message = "styleNotes must not exceed 300 characters")
    private String styleNotes;
}
