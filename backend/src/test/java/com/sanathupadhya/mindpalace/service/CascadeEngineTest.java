package com.sanathupadhya.mindpalace.service;

import static org.assertj.core.api.Assertions.assertThat;

import com.sanathupadhya.mindpalace.data.SeedBrainData;
import com.sanathupadhya.mindpalace.domain.FireCascade;
import com.sanathupadhya.mindpalace.domain.Neuron;
import com.sanathupadhya.mindpalace.domain.Synapse;
import java.util.List;
import java.util.Optional;
import org.junit.jupiter.api.Test;

class CascadeEngineTest {

    private final List<Neuron> neurons = SeedBrainData.neurons();
    private final List<Synapse> synapses = SeedBrainData.synapses();

    @Test
    void resolvesTopicByIdTitleOrTag() {
        assertThat(CascadeEngine.resolveTopic("poker", neurons))
                .map(Neuron::id).contains("poker");
        assertThat(CascadeEngine.resolveTopic("Hold'em", neurons))
                .map(Neuron::id).contains("poker");
        assertThat(CascadeEngine.resolveTopic("clock sync", neurons))
                .map(Neuron::id).contains("ptp");
        assertThat(CascadeEngine.resolveTopic("unknown-xyz-topic", neurons))
                .isEmpty();
    }

    @Test
    void firesTwoHopCascadeFromPokerOrderedByStrength() {
        Neuron poker = CascadeEngine.resolveTopic("poker", neurons).orElseThrow();
        FireCascade cascade = CascadeEngine.fire(poker, neurons, synapses);

        assertThat(cascade.origin().id()).isEqualTo("poker");
        assertThat(cascade.hop1()).isNotEmpty();
        assertThat(cascade.hop1().getFirst().neuron().id()).isEqualTo("ev");
        assertThat(cascade.hop1().getFirst().effectiveWeight()).isEqualTo(0.96);
        assertThat(cascade.hop1())
                .extracting(t -> t.neuron().id())
                .contains("imperfect", "gametheory", "churn", "lightgbm", "websockets", "raft")
                .doesNotContain("poker");

        // Ensure hop 1 weights are descending
        List<Double> hop1Weights = cascade.hop1().stream().map(FireCascade.TriggeredNeuron::effectiveWeight).toList();
        assertThat(hop1Weights).isSortedAccordingTo((a, b) -> Double.compare(b, a));

        // Hop 2 contains secondary echoes without duplicating origin or hop 1
        assertThat(cascade.hop2()).isNotEmpty().hasSizeLessThanOrEqualTo(7);
        assertThat(cascade.hop2())
                .extracting(t -> t.neuron().id())
                .doesNotContain("poker")
                .doesNotContainAnyElementsOf(cascade.hop1().stream().map(t -> t.neuron().id()).toList());
        assertThat(cascade.hop2()).allSatisfy(t -> assertThat(t.hop()).isEqualTo(2));
    }

    @Test
    void blankQueryReturnsEmpty() {
        Optional<Neuron> result = CascadeEngine.resolveTopic("   ", neurons);
        assertThat(result).isEmpty();
    }
}
