package com.sanathupadhya.mindpalace.repository;

import com.sanathupadhya.mindpalace.domain.BrainLobe;
import com.sanathupadhya.mindpalace.domain.EnrichmentStatus;
import com.sanathupadhya.mindpalace.domain.Neuron;
import java.sql.Array;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.stream.Collectors;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/**
 * PostgreSQL + pgvector repository for {@link Neuron} records.
 */
@Repository
public class NeuronRepository {

    public static final int EMBEDDING_DIMENSIONS = 768;

    private static final String BASE_SELECT = """
            SELECT id, label, title, summary, lobe, x, y, tags,
                   source_type, source_url, published, enrichment_status
            FROM neurons
            """;

    private final JdbcClient jdbcClient;

    public NeuronRepository(JdbcClient jdbcClient) {
        this.jdbcClient = jdbcClient;
    }

    public List<Neuron> findAll(boolean publishedOnly) {
        return findAll(publishedOnly, null);
    }

    public List<Neuron> findAll(boolean publishedOnly, BrainLobe lobe) {
        StringBuilder sql = new StringBuilder(BASE_SELECT);
        List<String> clauses = new ArrayList<>();
        if (publishedOnly) {
            clauses.add("published = TRUE");
        }
        if (lobe != null) {
            clauses.add("lobe = :lobe");
        }
        if (!clauses.isEmpty()) {
            sql.append(" WHERE ").append(String.join(" AND ", clauses));
        }
        sql.append(" ORDER BY created_at ASC, id ASC");

        JdbcClient.StatementSpec spec = jdbcClient.sql(sql.toString());
        if (lobe != null) {
            spec = spec.param("lobe", lobe.name());
        }
        return spec.query(NeuronRepository::mapRow).list();
    }

    public Optional<Neuron> findById(String id) {
        return jdbcClient.sql(BASE_SELECT + " WHERE id = :id")
                .param("id", id)
                .query(NeuronRepository::mapRow)
                .optional();
    }

    public List<Neuron> findByEnrichmentStatus(EnrichmentStatus status) {
        return jdbcClient.sql(BASE_SELECT + " WHERE enrichment_status = :status ORDER BY created_at ASC, id ASC")
                .param("status", status.name())
                .query(NeuronRepository::mapRow)
                .list();
    }

    public boolean existsById(String id) {
        Boolean exists = jdbcClient.sql("SELECT EXISTS(SELECT 1 FROM neurons WHERE id = :id)")
                .param("id", id)
                .query(Boolean.class)
                .single();
        return Boolean.TRUE.equals(exists);
    }

    public long count() {
        Long total = jdbcClient.sql("SELECT COUNT(*) FROM neurons")
                .query(Long.class)
                .single();
        return total == null ? 0L : total;
    }

    public long countByLobe(BrainLobe lobe) {
        Long total = jdbcClient.sql("SELECT COUNT(*) FROM neurons WHERE lobe = :lobe")
                .param("lobe", lobe.name())
                .query(Long.class)
                .single();
        return total == null ? 0L : total;
    }

    public Neuron insert(Neuron neuron) {
        jdbcClient.sql("""
                INSERT INTO neurons (
                    id, label, title, summary, lobe, x, y, tags,
                    source_type, source_url, published, enrichment_status
                ) VALUES (
                    :id, :label, :title, :summary, :lobe, :x, :y, :tags,
                    :sourceType, :sourceUrl, :published, :enrichmentStatus
                )
                """)
                .param("id", neuron.id())
                .param("label", neuron.label())
                .param("title", neuron.title())
                .param("summary", neuron.summary())
                .param("lobe", neuron.lobe().name())
                .param("x", neuron.x())
                .param("y", neuron.y())
                .param("tags", neuron.tags().toArray(String[]::new))
                .param("sourceType", neuron.sourceType())
                .param("sourceUrl", neuron.sourceUrl())
                .param("published", neuron.published())
                .param("enrichmentStatus", neuron.enrichmentStatus().name())
                .update();
        return neuron;
    }

    public Neuron update(Neuron neuron) {
        int updated = jdbcClient.sql("""
                UPDATE neurons
                SET label = :label,
                    title = :title,
                    summary = :summary,
                    lobe = :lobe,
                    x = :x,
                    y = :y,
                    tags = :tags,
                    source_type = :sourceType,
                    source_url = :sourceUrl,
                    published = :published,
                    enrichment_status = :enrichmentStatus,
                    updated_at = NOW()
                WHERE id = :id
                """)
                .param("id", neuron.id())
                .param("label", neuron.label())
                .param("title", neuron.title())
                .param("summary", neuron.summary())
                .param("lobe", neuron.lobe().name())
                .param("x", neuron.x())
                .param("y", neuron.y())
                .param("tags", neuron.tags().toArray(String[]::new))
                .param("sourceType", neuron.sourceType())
                .param("sourceUrl", neuron.sourceUrl())
                .param("published", neuron.published())
                .param("enrichmentStatus", neuron.enrichmentStatus().name())
                .update();
        if (updated == 0) {
            throw new IllegalStateException("Neuron not found for update: " + neuron.id());
        }
        return neuron;
    }

    public boolean deleteById(String id) {
        int deleted = jdbcClient.sql("DELETE FROM neurons WHERE id = :id")
                .param("id", id)
                .update();
        return deleted > 0;
    }

    public void updateEmbedding(String neuronId, List<Double> embedding) {
        validateEmbedding(embedding);
        int updated = jdbcClient.sql("""
                UPDATE neurons
                SET embedding = CAST(:embedding AS vector),
                    updated_at = NOW()
                WHERE id = :id
                """)
                .param("id", neuronId)
                .param("embedding", toPgVectorLiteral(embedding))
                .update();
        if (updated == 0) {
            throw new IllegalStateException("Neuron not found for embedding update: " + neuronId);
        }
    }

    public Optional<List<Double>> findEmbedding(String neuronId) {
        return jdbcClient.sql("SELECT embedding::text FROM neurons WHERE id = :id AND embedding IS NOT NULL")
                .param("id", neuronId)
                .query(String.class)
                .optional()
                .map(NeuronRepository::parsePgVectorLiteral);
    }

    public void updateEnrichmentStatus(String neuronId, EnrichmentStatus status) {
        int updated = jdbcClient.sql("""
                UPDATE neurons
                SET enrichment_status = :status,
                    updated_at = NOW()
                WHERE id = :id
                """)
                .param("id", neuronId)
                .param("status", status.name())
                .update();
        if (updated == 0) {
            throw new IllegalStateException("Neuron not found for status update: " + neuronId);
        }
    }

    public List<NeighborMatch> findNearestByEmbedding(List<Double> queryEmbedding, int limit, Set<String> excludeIds) {
        validateEmbedding(queryEmbedding);
        if (limit <= 0) {
            return List.of();
        }
        String[] excluded = excludeIds == null ? new String[0] : excludeIds.toArray(String[]::new);
        return jdbcClient.sql("""
                SELECT id, label, title, summary, lobe, x, y, tags,
                       source_type, source_url, published, enrichment_status,
                       1.0 - (embedding <=> CAST(:embedding AS vector)) AS similarity
                FROM neurons
                WHERE embedding IS NOT NULL
                  AND NOT (id = ANY(:excludeIds))
                ORDER BY embedding <=> CAST(:embedding AS vector) ASC, id ASC
                LIMIT :limit
                """)
                .param("embedding", toPgVectorLiteral(queryEmbedding))
                .param("excludeIds", excluded)
                .param("limit", limit)
                .query((rs, rowNum) -> new NeighborMatch(mapRow(rs, rowNum), rs.getDouble("similarity")))
                .list();
    }

    /**
     * Finds nearest neighbors by cosine similarity while prioritizing neurons from other cognitive lobes.
     */
    public List<NeighborMatch> findCrossDomainNearestByEmbedding(
            List<Double> queryEmbedding,
            BrainLobe sourceLobe,
            int limit,
            Set<String> excludeIds
    ) {
        validateEmbedding(queryEmbedding);
        if (limit <= 0) {
            return List.of();
        }
        String[] excluded = excludeIds == null ? new String[0] : excludeIds.toArray(String[]::new);
        return jdbcClient.sql("""
                SELECT id, label, title, summary, lobe, x, y, tags,
                       source_type, source_url, published, enrichment_status,
                       1.0 - (embedding <=> CAST(:embedding AS vector)) AS similarity
                FROM neurons
                WHERE embedding IS NOT NULL
                  AND NOT (id = ANY(:excludeIds))
                ORDER BY CASE WHEN lobe <> :sourceLobe THEN 0 ELSE 1 END ASC,
                         embedding <=> CAST(:embedding AS vector) ASC,
                         id ASC
                LIMIT :limit
                """)
                .param("embedding", toPgVectorLiteral(queryEmbedding))
                .param("sourceLobe", sourceLobe.name())
                .param("excludeIds", excluded)
                .param("limit", limit)
                .query((rs, rowNum) -> new NeighborMatch(mapRow(rs, rowNum), rs.getDouble("similarity")))
                .list();
    }

    public record NeighborMatch(Neuron neuron, double similarity) {
    }

    private static Neuron mapRow(ResultSet rs, int rowNum) throws SQLException {
        Array tagsArray = rs.getArray("tags");
        List<String> tags = List.of();
        if (tagsArray != null) {
            String[] raw = (String[]) tagsArray.getArray();
            tags = raw == null ? List.of() : List.of(raw);
        }
        return new Neuron(
                rs.getString("id"),
                rs.getString("label"),
                rs.getString("title"),
                rs.getString("summary"),
                BrainLobe.valueOf(rs.getString("lobe")),
                rs.getDouble("x"),
                rs.getDouble("y"),
                tags,
                rs.getString("source_type"),
                rs.getString("source_url"),
                rs.getBoolean("published"),
                EnrichmentStatus.valueOf(rs.getString("enrichment_status"))
        );
    }

    private static void validateEmbedding(List<Double> embedding) {
        if (embedding == null || embedding.size() != EMBEDDING_DIMENSIONS) {
            int actual = embedding == null ? 0 : embedding.size();
            throw new IllegalArgumentException(
                    "Embedding must have exactly " + EMBEDDING_DIMENSIONS + " dimensions, got " + actual
            );
        }
        for (Double v : embedding) {
            if (v == null || !Double.isFinite(v)) {
                throw new IllegalArgumentException("Embedding contains non-finite value");
            }
        }
    }

    static String toPgVectorLiteral(List<Double> embedding) {
        return embedding.stream()
                .map(d -> Double.toString(d))
                .collect(Collectors.joining(",", "[", "]"));
    }

    static List<Double> parsePgVectorLiteral(String raw) {
        String trimmed = raw.trim();
        if (trimmed.startsWith("[") && trimmed.endsWith("]")) {
            trimmed = trimmed.substring(1, trimmed.length() - 1);
        }
        if (trimmed.isBlank()) {
            return List.of();
        }
        String[] parts = trimmed.split(",");
        List<Double> values = new ArrayList<>(parts.length);
        for (String part : parts) {
            values.add(Double.parseDouble(part.trim()));
        }
        return List.copyOf(values);
    }
}
