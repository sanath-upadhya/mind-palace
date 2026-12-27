package com.sanathupadhya.mindpalace.repository;

import com.sanathupadhya.mindpalace.domain.Synapse;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.List;
import java.util.Optional;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/**
 * PostgreSQL repository for weighted undirected {@link Synapse} connections.
 */
@Repository
public class SynapseRepository {

    private final JdbcClient jdbcClient;

    public SynapseRepository(JdbcClient jdbcClient) {
        this.jdbcClient = jdbcClient;
    }

    public List<Synapse> findAll(boolean publishedOnly) {
        if (!publishedOnly) {
            return jdbcClient.sql("""
                    SELECT source_id, target_id, weight, kind, explanation
                    FROM synapses
                    ORDER BY id ASC
                    """)
                    .query(SynapseRepository::mapRow)
                    .list();
        }
        return jdbcClient.sql("""
                SELECT s.source_id, s.target_id, s.weight, s.kind, s.explanation
                FROM synapses s
                JOIN neurons src ON src.id = s.source_id
                JOIN neurons tgt ON tgt.id = s.target_id
                WHERE src.published = TRUE AND tgt.published = TRUE
                ORDER BY s.id ASC
                """)
                .query(SynapseRepository::mapRow)
                .list();
    }

    public List<Synapse> findByNeuronId(String neuronId, boolean publishedOnly) {
        if (!publishedOnly) {
            return jdbcClient.sql("""
                    SELECT source_id, target_id, weight, kind, explanation
                    FROM synapses
                    WHERE source_id = :neuronId OR target_id = :neuronId
                    ORDER BY weight DESC, id ASC
                    """)
                    .param("neuronId", neuronId)
                    .query(SynapseRepository::mapRow)
                    .list();
        }
        return jdbcClient.sql("""
                SELECT s.source_id, s.target_id, s.weight, s.kind, s.explanation
                FROM synapses s
                JOIN neurons src ON src.id = s.source_id
                JOIN neurons tgt ON tgt.id = s.target_id
                WHERE (s.source_id = :neuronId OR s.target_id = :neuronId)
                  AND src.published = TRUE
                  AND tgt.published = TRUE
                ORDER BY s.weight DESC, s.id ASC
                """)
                .param("neuronId", neuronId)
                .query(SynapseRepository::mapRow)
                .list();
    }

    public Optional<Synapse> findBetween(String neuronA, String neuronB) {
        return jdbcClient.sql("""
                SELECT source_id, target_id, weight, kind, explanation
                FROM synapses
                WHERE LEAST(source_id, target_id) = LEAST(:a, :b)
                  AND GREATEST(source_id, target_id) = GREATEST(:a, :b)
                """)
                .param("a", neuronA)
                .param("b", neuronB)
                .query(SynapseRepository::mapRow)
                .optional();
    }

    public boolean existsBetween(String neuronA, String neuronB) {
        Boolean exists = jdbcClient.sql("""
                SELECT EXISTS(
                    SELECT 1 FROM synapses
                    WHERE LEAST(source_id, target_id) = LEAST(:a, :b)
                      AND GREATEST(source_id, target_id) = GREATEST(:a, :b)
                )
                """)
                .param("a", neuronA)
                .param("b", neuronB)
                .query(Boolean.class)
                .single();
        return Boolean.TRUE.equals(exists);
    }

    public Synapse insert(Synapse synapse) {
        jdbcClient.sql("""
                INSERT INTO synapses (source_id, target_id, weight, kind, explanation)
                VALUES (:sourceId, :targetId, :weight, :kind, :explanation)
                """)
                .param("sourceId", synapse.sourceId())
                .param("targetId", synapse.targetId())
                .param("weight", synapse.weight())
                .param("kind", synapse.kind())
                .param("explanation", synapse.explanation())
                .update();
        return synapse;
    }

    public boolean deleteBetween(String neuronA, String neuronB) {
        int deleted = jdbcClient.sql("""
                DELETE FROM synapses
                WHERE LEAST(source_id, target_id) = LEAST(:a, :b)
                  AND GREATEST(source_id, target_id) = GREATEST(:a, :b)
                """)
                .param("a", neuronA)
                .param("b", neuronB)
                .update();
        return deleted > 0;
    }

    public long count() {
        Long total = jdbcClient.sql("SELECT COUNT(*) FROM synapses")
                .query(Long.class)
                .single();
        return total == null ? 0L : total;
    }

    private static Synapse mapRow(ResultSet rs, int rowNum) throws SQLException {
        return new Synapse(
                rs.getString("source_id"),
                rs.getString("target_id"),
                rs.getDouble("weight"),
                rs.getString("kind"),
                rs.getString("explanation")
        );
    }
}
