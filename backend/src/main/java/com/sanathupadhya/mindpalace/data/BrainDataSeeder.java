package com.sanathupadhya.mindpalace.data;

import com.sanathupadhya.mindpalace.domain.Neuron;
import com.sanathupadhya.mindpalace.domain.RecallPrompt;
import com.sanathupadhya.mindpalace.domain.Synapse;
import com.sanathupadhya.mindpalace.observability.LogEvents;
import com.sanathupadhya.mindpalace.repository.NeuronRepository;
import com.sanathupadhya.mindpalace.repository.RecallRepository;
import com.sanathupadhya.mindpalace.repository.SynapseRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * Populates an empty PostgreSQL database with the initial Mind Palace graph from {@link SeedBrainData}.
 */
@Component
public class BrainDataSeeder implements ApplicationRunner {

    private static final Logger log = LoggerFactory.getLogger(BrainDataSeeder.class);

    private final NeuronRepository neuronRepository;
    private final SynapseRepository synapseRepository;
    private final RecallRepository recallRepository;
    private final boolean seedEnabled;

    public BrainDataSeeder(
            NeuronRepository neuronRepository,
            SynapseRepository synapseRepository,
            RecallRepository recallRepository,
            @Value("${mindpalace.seed.enabled:true}") boolean seedEnabled
    ) {
        this.neuronRepository = neuronRepository;
        this.synapseRepository = synapseRepository;
        this.recallRepository = recallRepository;
        this.seedEnabled = seedEnabled;
    }

    @Override
    @Transactional
    public void run(ApplicationArguments args) {
        if (!seedEnabled) {
            return;
        }
        seedIfEmpty();
    }

    @Transactional
    public void seedIfEmpty() {
        if (neuronRepository.count() > 0) {
            return;
        }
        int neuronCount = 0;
        for (Neuron neuron : SeedBrainData.neurons()) {
            neuronRepository.insert(neuron);
            neuronCount++;
        }
        int synapseCount = 0;
        for (Synapse synapse : SeedBrainData.synapses()) {
            synapseRepository.insert(synapse);
            synapseCount++;
        }
        int promptCount = 0;
        for (RecallPrompt prompt : SeedBrainData.recallPrompts()) {
            recallRepository.insert(prompt);
            promptCount++;
        }
        log.atInfo()
                .addKeyValue(LogEvents.EVENT, LogEvents.SEED_COMPLETED)
                .addKeyValue("neurons", neuronCount)
                .addKeyValue("synapses", synapseCount)
                .addKeyValue("recallPrompts", promptCount)
                .log("Seeded the empty Mind Palace database");
    }
}
