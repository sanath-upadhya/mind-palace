package com.sanathupadhya.mindpalace.data;

import static org.assertj.core.api.Assertions.assertThat;

import com.sanathupadhya.mindpalace.domain.Neuron;
import com.sanathupadhya.mindpalace.domain.RecallPrompt;
import com.sanathupadhya.mindpalace.domain.Synapse;
import java.util.List;
import java.util.Set;
import java.util.stream.Collectors;
import org.junit.jupiter.api.Test;

class SeedBrainDataTest {

    @Test
    void neuronsHaveUniqueIdsAndValidCoordinates() {
        List<Neuron> neurons = SeedBrainData.neurons();
        assertThat(neurons).hasSize(20);

        Set<String> ids = neurons.stream().map(Neuron::id).collect(Collectors.toSet());
        assertThat(ids).hasSize(neurons.size());

        assertThat(neurons).allSatisfy(n -> {
            assertThat(n.label()).isNotBlank();
            assertThat(n.title()).isNotBlank();
            assertThat(n.summary()).isNotBlank();
            assertThat(n.lobe()).isNotNull();
            assertThat(n.x()).isGreaterThan(0);
            assertThat(n.y()).isGreaterThan(0);
        });
    }

    @Test
    void synapsesReferenceExistingNeuronsWithValidWeights() {
        Set<String> ids = SeedBrainData.neurons().stream().map(Neuron::id).collect(Collectors.toSet());
        List<Synapse> synapses = SeedBrainData.synapses();
        assertThat(synapses).hasSize(28);

        assertThat(synapses).allSatisfy(s -> {
            assertThat(ids).contains(s.sourceId(), s.targetId());
            assertThat(s.sourceId()).isNotEqualTo(s.targetId());
            assertThat(s.weight()).isGreaterThan(0.0).isLessThanOrEqualTo(1.0);
            assertThat(s.kind()).isNotBlank();
            assertThat(s.explanation()).isNotBlank();
        });
    }

    @Test
    void recallPromptsReferenceExistingAnswerNeurons() {
        Set<String> ids = SeedBrainData.neurons().stream().map(Neuron::id).collect(Collectors.toSet());
        List<RecallPrompt> prompts = SeedBrainData.recallPrompts();
        assertThat(prompts).isNotEmpty();

        assertThat(prompts).allSatisfy(p -> {
            assertThat(ids).contains(p.answerNeuronId());
            assertThat(p.prompt()).isNotBlank();
            assertThat(p.hint()).isNotBlank();
        });
    }
}
