package com.sanathupadhya.mindpalace.domain;

import java.util.List;

/**
 * Result of firing a topic inside the brain: origin (hop 0), direct triggers (hop 1),
 * and secondary echoes (hop 2).
 */
public record FireCascade(
        Neuron origin,
        List<TriggeredNeuron> hop1,
        List<TriggeredNeuron> hop2
) {
    public record TriggeredNeuron(
            Neuron neuron,
            int hop,
            String viaNeuronId,
            Synapse viaSynapse,
            double effectiveWeight,
            int arrivalMs
    ) {
    }
}
