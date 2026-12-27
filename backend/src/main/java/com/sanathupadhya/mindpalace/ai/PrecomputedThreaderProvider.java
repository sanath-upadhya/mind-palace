package com.sanathupadhya.mindpalace.ai;

import com.sanathupadhya.mindpalace.domain.Neuron;
import java.util.List;

/**
 * Zero-cost provider used when running in {@link AiMode#PRECOMPUTED} mode.
 */
public class PrecomputedThreaderProvider implements ThreaderProvider {

    @Override
    public AiMode mode() {
        return AiMode.PRECOMPUTED;
    }

    @Override
    public List<ProposedSynapse> suggestSynapses(Neuron source, List<Neuron> candidates) {
        return List.of();
    }
}
