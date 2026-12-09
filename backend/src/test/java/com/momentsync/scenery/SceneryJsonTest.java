package com.momentsync.scenery;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import org.junit.jupiter.api.Test;

class SceneryJsonTest {
    @Test
    void parsesPlainAndH2QuotedJson() {
        assertThat(SceneryJson.months("[6,7,8]")).containsExactly(6, 7, 8);
        assertThat(SceneryJson.months("\"[6,7,8]\"")).containsExactly(6, 7, 8);
        assertThat(SceneryJson.quotes("[\"清晨\",\"晚风\"]")).containsExactly("清晨", "晚风");
        assertThat(SceneryJson.quotes("\"[\\\"清晨\\\",\\\"晚风\\\"]\"")).containsExactly("清晨", "晚风");
    }

    @Test
    void treatsBlankJsonAsEmptyData() {
        assertThat(SceneryJson.months(null)).isEmpty();
        assertThat(SceneryJson.months("  ")).isEmpty();
        assertThat(SceneryJson.quotes(null)).isEmpty();
    }

    @Test
    void rejectsMalformedOrWrongShapes() {
        assertThatThrownBy(() -> SceneryJson.months("[6,\"x\"]")).isInstanceOf(IllegalStateException.class);
        assertThatThrownBy(() -> SceneryJson.quotes("{\"quote\":\"x\"}")).isInstanceOf(IllegalStateException.class);
        assertThatThrownBy(() -> SceneryJson.months("not json")).isInstanceOf(IllegalStateException.class);
    }
}
