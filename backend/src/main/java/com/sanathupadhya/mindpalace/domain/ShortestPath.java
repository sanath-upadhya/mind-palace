package com.sanathupadhya.mindpalace.domain;

import java.util.List;

/**
 * Result of finding the shortest, strongest bridge between two neurons
 * over undirected weighted synapses.
 */
public record ShortestPath(
        Neuron from,
        Neuron to,
        boolean connected,
        List<Neuron> neurons,
        List<Synapse> edges,
        int totalHops,
        double cumulativeStrength
) {
    public static ShortestPath disconnected(Neuron from, Neuron to) {
        return new ShortestPath(from, to, false, List.of(), List.of(), 0, 0.0);
    }

    public static ShortestPath trivial(Neuron node) {
        return new ShortestPath(node, node, true, List.of(node), List.of(), 0, 1.0);
    }
}
