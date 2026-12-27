package com.tomato.infrastructure;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.swagger.v3.core.jackson.ModelResolver;
import io.swagger.v3.oas.models.Components;
import io.swagger.v3.oas.models.OpenAPI;
import io.swagger.v3.oas.models.info.Info;
import io.swagger.v3.oas.models.media.Content;
import io.swagger.v3.oas.models.media.MediaType;
import io.swagger.v3.oas.models.media.Schema;
import io.swagger.v3.oas.models.responses.ApiResponse;
import io.swagger.v3.oas.models.security.SecurityRequirement;
import io.swagger.v3.oas.models.security.SecurityScheme;
import java.util.Map;
import org.springdoc.core.customizers.OpenApiCustomizer;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

@Configuration
class OpenApiConfig {
    private static final Map<String, String> ERRORS = Map.of(
            "400", "Invalid request", "401", "Missing or invalid credentials",
            "403", "Not allowed for this caller", "404", "Not found", "409", "Conflicts with current state");

    @Bean
    OpenAPI tomatoApi() {
        return new OpenAPI()
                .info(new Info().title("Tomato API").version("1.0")
                        .description("Food delivery and rider dispatch. Log in at /api/auth/login, then Authorize."))
                .components(new Components().addSecuritySchemes("bearer", new SecurityScheme()
                        .type(SecurityScheme.Type.HTTP).scheme("bearer").bearerFormat("JWT")))
                .addSecurityItem(new SecurityRequirement().addList("bearer"));
    }

    /** Makes documented field names follow the application's snake_case mapper. */
    @Bean
    ModelResolver modelResolver(ObjectMapper mapper) {
        return new ModelResolver(mapper);
    }

    @Bean
    OpenApiCustomizer sharedErrors() {
        return api -> {
            Schema<?> error = new Schema<>().type("object")
                    .addProperty("timestamp", new Schema<>().type("string").format("date-time"))
                    .addProperty("status", new Schema<>().type("integer"))
                    .addProperty("error", new Schema<>().type("string").example("VALIDATION_ERROR"))
                    .addProperty("message", new Schema<>().type("string"))
                    .addProperty("path", new Schema<>().type("string"))
                    .addProperty("details", new Schema<>().type("array").items(new Schema<>().type("string")));
            api.getComponents().addSchemas("ApiError", error);
            Content content = new Content().addMediaType("application/json",
                    new MediaType().schema(new Schema<>().$ref("#/components/schemas/ApiError")));
            api.getPaths().values().forEach(path -> path.readOperations().forEach(op -> ERRORS.forEach((code, text) ->
                    op.getResponses().put(code, new ApiResponse().description(text).content(content)))));
        };
    }
}
