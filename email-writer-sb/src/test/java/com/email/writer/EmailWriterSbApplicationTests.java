package com.email.writer;

import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;

@SpringBootTest(properties = {
		"gemini.api.url=https://example.com/v1beta/models/gemini-2.0-flash:generateContent",
		"gemini.api.key=test-key"
})
class EmailWriterSbApplicationTests {

	@Test
	void contextLoads() {
	}

}
