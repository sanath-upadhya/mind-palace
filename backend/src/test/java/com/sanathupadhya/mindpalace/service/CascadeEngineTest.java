package com.sanathupadhya.mindpalace.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.within;

import com.sanathupadhya.mindpalace.data.SeedBrainData;
import com.sanathupadhya.mindpalace.domain.BrainLobe;
import com.sanathupadhya.mindpalace.domain.EnrichmentStatus;
import com.sanathupadhya.mindpalace.domain.FireCascade;
import com.sanathupadhya.mindpalace.domain.Neuron;
import com.sanathupadhya.mindpalace.domain.ShortestPath;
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

    @Test
    void shortestPathFindsDirectUndirectedLink() {
        Neuron poker = CascadeEngine.resolveTopic("poker", neurons).orElseThrow();
        Neuron ev = CascadeEngine.resolveTopic("ev", neurons).orElseThrow();

        ShortestPath forward = CascadeEngine.shortestPath(poker, ev, neurons, synapses);
        assertThat(forward.connected()).isTrue();
        assertThat(forward.totalHops()).isEqualTo(1);
        assertThat(forward.neurons()).extracting(Neuron::id).containsExactly("poker", "ev");
        assertThat(forward.edges()).hasSize(1);
        assertThat(forward.cumulativeStrength()).isCloseTo(0.96, within(1e-6));

        // Undirected traversal works in reverse direction too
        ShortestPath reverse = CascadeEngine.shortestPath(ev, poker, neurons, synapses);
        assertThat(reverse.connected()).isTrue();
        assertThat(reverse.totalHops()).isEqualTo(1);
        assertThat(reverse.neurons()).extracting(Neuron::id).containsExactly("ev", "poker");
        assertThat(reverse.cumulativeStrength()).isCloseTo(0.96, within(1e-6));
    }

    @Test
    void shortestPathFindsMultiHopBridgePokerToMemento() {
        Neuron poker = CascadeEngine.resolveTopic("poker", neurons).orElseThrow();
        Neuron memento = CascadeEngine.resolveTopic("memento", neurons).orElseThrow();

        ShortestPath path = CascadeEngine.shortestPath(poker, memento, neurons, synapses);
        assertThat(path.connected()).isTrue();
        assertThat(path.totalHops()).isGreaterThanOrEqualTo(2);
        assertThat(path.neurons().getFirst().id()).isEqualTo("poker");
        assertThat(path.neurons().getLast().id()).isEqualTo("memento");
        assertThat(path.edges()).hasSize(path.totalHops());
        assertThat(path.neurons()).hasSize(path.totalHops() + 1);
        double expectedProduct = path.edges().stream()
                .mapToDouble(Synapse::weight)
                .reduce(1.0, (a, b) -> a * b);
        assertThat(path.cumulativeStrength()).isCloseTo(expectedProduct, within(1e-9));
    }

    @Test
    void shortestPathReturnsTrivialPathForSameNode() {
        Neuron poker = CascadeEngine.resolveTopic("poker", neurons).orElseThrow();

        ShortestPath path = CascadeEngine.shortestPath(poker, poker, neurons, synapses);
        assertThat(path.connected()).isTrue();
        assertThat(path.totalHops()).isZero();
        assertThat(path.cumulativeStrength()).isEqualTo(1.0);
        assertThat(path.neurons()).extracting(Neuron::id).containsExactly("poker");
        assertThat(path.edges()).isEmpty();
    }

    @Test
    void shortestPathHandlesDisconnectedGraph() {
        Neuron a = new Neuron("a", "A", "Node A", "First node", BrainLobe.FRONTAL, 10, 10, List.of(), "concept", null, true, EnrichmentStatus.READY);
        Neuron b = new Neuron("b", "B", "Node B", "Isolated node", BrainLobe.TEMPORAL, 90, 90, List.of(), "concept", null, true, EnrichmentStatus.READY);

        ShortestPath path = CascadeEngine.shortestPath(a, b, List.of(a, b), List.of());
        assertThat(path.connected()).isFalse();
        assertThat(path.totalHops()).isZero();
        assertThat(path.cumulativeStrength()).isEqualTo(0.0);
        assertThat(path.neurons()).isEmpty();
        assertThat(path.edges()).isEmpty();
    }

    @Test
    void shortestPathBreaksEqualHopTiesByHighestCumulativeStrength() {
        Neuron start = new Neuron("s", "S", "Start", "Start", BrainLobe.FRONTAL, 0, 0, List.of(), "concept", null, true, EnrichmentStatus.READY);
        Neuron weakMid = new Neuron("w", "W", "Weak", "Weak bridge", BrainLobe.PARIETAL, 10, 0, List.of(), "concept", null, true, EnrichmentStatus.READY);
        Neuron strongMid = new Neuron("m", "M", "Strong", "Strong bridge", BrainLobe.PARIETAL, 10, 10, List.of(), "concept", null, true, EnrichmentStatus.READY);
        Neuron end = new Neuron("e", "E", "End", "End", BrainLobe.TEMPORAL, 20, 0, List.of(), "concept", null, true, EnrichmentStatus.READY);

        List<Synapse> edges = List.of(
                new Synapse("s", "w", 0.5, "Weak", "Weak leg 1"),
                new Synapse("w", "e", 0.5, "Weak", "Weak leg 2"),
                new Synapse("s", "m", 0.9, "Strong", "Strong leg 1"),
                new Synapse("m", "e", 0.8, "Strong", "Strong leg 2")
        );

        ShortestPath path = CascadeEngine.shortestPath(start, end, List.of(start, weakMid, strongMid, end), edges);
        assertThat(path.connected()).isTrue();
        assertThat(path.totalHops()).isEqualTo(2);
        assertThat(path.neurons()).extracting(Neuron::id).containsExactly("s", "m", "e");
        assertThat(path.cumulativeStrength()).isCloseTo(0.72, within(1e-9));
    }

    @Test
    void shortestPathPrefersFewerHopsOverStrongerLongerPath() {
        Neuron start = new Neuron("s", "S", "Start", "Start", BrainLobe.FRONTAL, 0, 0, List.of(), "concept", null, true, EnrichmentStatus.READY);
        Neuron mid = new Neuron("m", "M", "Mid", "Mid", BrainLobe.PARIETAL, 10, 0, List.of(), "concept", null, true, EnrichmentStatus.READY);
        Neuron end = new Neuron("e", "E", "End", "End", BrainLobe.TEMPORAL, 20, 0, List.of(), "concept", null, true, EnrichmentStatus.READY);

        List<Synapse> edges = List.of(
                new Synapse("s", "e", 0.4, "Direct", "Direct 1-hop link"),
                new Synapse("s", "m", 0.95, "Indirect", "Indirect leg 1"),
                new Synapse("m", "e", 0.95, "Indirect", "Indirect leg 2")
        );

        ShortestPath path = CascadeEngine.shortestPath(start, end, List.of(start, mid, end), edges);
        assertThat(path.connected()).isTrue();
        assertThat(path.totalHops()).isEqualTo(1);
        assertThat(path.neurons()).extracting(Neuron::id).containsExactly("s", "e");
        assertThat(path.cumulativeStrength()).isCloseTo(0.4, within(1e-9));
    }
}
