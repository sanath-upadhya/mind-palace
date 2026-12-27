package com.sanathupadhya.mindpalace.repository;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.sanathupadhya.mindpalace.AbstractPostgresIntegrationTest;
import com.sanathupadhya.mindpalace.data.BrainDataSeeder;
import com.sanathupadhya.mindpalace.repository.NeuronRepository.NeighborMatch;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.transaction.annotation.Transactional;

@SpringBootTest
@Transactional
class NeuronRepositoryPgVectorTest extends AbstractPostgresIntegrationTest {

    @Autowired
    private NeuronRepository neuronRepository;

    @Autowired
    private SynapseRepository synapseRepository;

    @Autowired
    private RecallRepository recallRepository;

    @Autowired
    private BrainDataSeeder brainDataSeeder;

    @Test
    void flywayAndSeederPopulateGraphIdempotently() {
        assertThat(neuronRepository.count()).isEqualTo(20);
        assertThat(synapseRepository.count()).isEqualTo(28);
        assertThat(recallRepository.count()).isEqualTo(4);

        // Calling seeder again should be a no-op
        brainDataSeeder.seedIfEmpty();
        assertThat(neuronRepository.count()).isEqualTo(20);
        assertThat(synapseRepository.count()).isEqualTo(28);
        assertThat(recallRepository.count()).isEqualTo(4);
    }

    @Test
    void storesPgVectorEmbeddingsAndRanksNearestNeighborsByCosineSimilarity() {
        List<Double> pokerVec = basisVector(0, 1.0, 1, 0.0);
        List<Double> evVec = basisVector(0, 0.95, 1, 0.31);
        List<Double> raftVec = basisVector(0, 0.1, 1, 0.99);

        neuronRepository.updateEmbedding("poker", pokerVec);
        neuronRepository.updateEmbedding("ev", evVec);
        neuronRepository.updateEmbedding("raft", raftVec);

        assertThat(neuronRepository.findEmbedding("poker"))
                .isPresent()
                .get()
                .satisfies(vec -> {
                    assertThat(vec).hasSize(NeuronRepository.EMBEDDING_DIMENSIONS);
                    assertThat(vec.get(0)).isEqualTo(1.0);
                });

        List<NeighborMatch> matches = neuronRepository.findNearestByEmbedding(pokerVec, 5, Set.of("poker"));
        assertThat(matches).hasSize(2);
        assertThat(matches.get(0).neuron().id()).isEqualTo("ev");
        assertThat(matches.get(1).neuron().id()).isEqualTo("raft");
        assertThat(matches.get(0).similarity()).isGreaterThan(matches.get(1).similarity());
    }

    @Test
    void rejectsWrongEmbeddingDimension() {
        assertThatThrownBy(() -> neuronRepository.updateEmbedding("poker", List.of(0.1, 0.2, 0.3)))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("768");
    }

    private static List<Double> basisVector(int idxA, double valA, int idxB, double valB) {
        List<Double> vec = new ArrayList<>(NeuronRepository.EMBEDDING_DIMENSIONS);
        for (int i = 0; i < NeuronRepository.EMBEDDING_DIMENSIONS; i++) {
            vec.add(0.0);
        }
        vec.set(idxA, valA);
        vec.set(idxB, valB);
        return vec;
    }
}
