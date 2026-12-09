package com.momentsync.web;

import java.io.IOException;

import com.fasterxml.jackson.core.JsonParser;
import com.fasterxml.jackson.databind.DeserializationContext;
import com.fasterxml.jackson.databind.DeserializationFeature;
import com.fasterxml.jackson.databind.JsonDeserializer;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.ObjectReader;
import com.fasterxml.jackson.databind.annotation.JsonDeserialize;

/** Opt in at the request boundary, before duplicate keys or decimal precision are lost. */
@JsonDeserialize(using = StrictJsonBody.Deserializer.class)
public record StrictJsonBody(JsonNode value) {
    public static ObjectReader reader(ObjectMapper mapper) {
        return mapper.reader().with(DeserializationFeature.FAIL_ON_READING_DUP_TREE_KEY,
                DeserializationFeature.FAIL_ON_TRAILING_TOKENS, DeserializationFeature.USE_BIG_DECIMAL_FOR_FLOATS);
    }

    static final class Deserializer extends JsonDeserializer<StrictJsonBody> {
        private final ObjectReader reader;

        Deserializer(ObjectMapper mapper) {
            this.reader = StrictJsonBody.reader(mapper);
        }

        @Override
        public StrictJsonBody deserialize(JsonParser parser, DeserializationContext context) throws IOException {
            return new StrictJsonBody(reader.readTree(parser));
        }
    }
}
