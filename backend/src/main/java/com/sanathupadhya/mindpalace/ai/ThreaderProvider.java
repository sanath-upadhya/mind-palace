package com.sanathupadhya.mindpalace.ai;

import com.sanathupadhya.mindpalace.domain.Neuron;
import java.util.List;

/**
 * Proposes weighted cross-domain synapses explaining how a new neuron connects to existing ones.
 */
public interface ThreaderProvider {

    AiMode mode();

    List<ProposedSynapse> suggestSynapses(Neuron source, List<Neuron> candidates);

    record ProposedSynapse(
            String targetNeuronId,
            double weight,
            String kind,
            String explanation
    ) {
    }
}
