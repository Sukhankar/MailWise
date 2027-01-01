package com.email.writer.app;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.web.servlet.FilterRegistrationBean;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.Ordered;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.UrlBasedCorsConfigurationSource;
import org.springframework.web.filter.CorsFilter;

import java.util.Arrays;
import java.util.List;

@Configuration
public class CorsConfig {

    @Bean
    public FilterRegistrationBean<CorsFilter> corsFilter(@Value("${cors.allowed-origins}") String[] allowedOrigins) {
        List<String> origins = Arrays.asList(allowedOrigins);

        CorsConfiguration apiConfig = new CorsConfiguration();
        apiConfig.setAllowedOrigins(origins);
        apiConfig.setAllowedMethods(List.of("POST", "OPTIONS"));
        apiConfig.setAllowedHeaders(List.of("Content-Type", RequestIdFilter.HEADER_NAME));
        apiConfig.setExposedHeaders(List.of(RequestIdFilter.HEADER_NAME, "Retry-After"));

        CorsConfiguration healthConfig = new CorsConfiguration();
        healthConfig.setAllowedOrigins(origins);
        healthConfig.setAllowedMethods(List.of("GET", "OPTIONS"));

        UrlBasedCorsConfigurationSource source = new UrlBasedCorsConfigurationSource();
        source.registerCorsConfiguration("/api/**", apiConfig);
        source.registerCorsConfiguration("/health", healthConfig);

        FilterRegistrationBean<CorsFilter> bean = new FilterRegistrationBean<>(new CorsFilter(source));
        bean.setOrder(Ordered.HIGHEST_PRECEDENCE + 1);
        return bean;
    }
}
