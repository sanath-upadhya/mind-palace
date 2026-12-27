package com.sanathupadhya.mindpalace.domain;

/**
 * Weighted undirected connection between two neurons explaining how they relate.
 */
public record Synapse(
        String sourceId,
        String targetId,
        double weight,
        String kind,
        String explanation
) {
    public Synapse {
        if (sourceId == null || sourceId.isBlank() || targetId == null || targetId.isBlank()) {
            throw new IllegalArgumentException("Synapse endpoints must be non-blank");
        }
        if (sourceId.equals(targetId)) {
            throw new IllegalArgumentException("Synapse cannot connect a neuron to itself: " + sourceId);
        }
        if (weight <= 0.0 || weight > 1.0) {
            throw new IllegalArgumentException("Synapse weight must be in (0, 1], got: " + weight);
        }
    }

    public boolean connects(String neuronId) {
        return sourceId.equals(neuronId) || targetId.equals(neuronId);
    }

    public String otherEndpoint(String neuronId) {
        if (sourceId.equals(neuronId)) {
            return targetId;
        }
        if (targetId.equals(neuronId)) {
            return sourceId;
        }
        throw new IllegalArgumentException("Neuron " + neuronId + " is not part of synapse " + sourceId + "<->" + targetId);
    }
}
