package com.sanathupadhya.mindpalace.ai;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.sanathupadhya.mindpalace.ai.ThreaderProvider.ProposedSynapse;
import com.sanathupadhya.mindpalace.domain.Neuron;
import java.util.ArrayList;
import java.util.List;

/**
 * Shared prompt construction and structured JSON parsing for cross-domain synapse proposals.
 */
final class ThreaderPromptSupport {

    static final String SYSTEM_PROMPT = """
            You are the associative synapse threader for Mind Palace, a personal knowledge graph modeled as a human brain.
            Neurons live in 5 cognitive lobes:
            - FRONTAL: Strategy, game theory, decision-making under uncertainty
            - PARIETAL: Distributed systems, consensus, time, databases, architecture
            - TEMPORAL: Stories, books, films, history, philosophy
            - OCCIPITAL: Machine learning, probabilistic modeling, AI agents
            - CEREBELLUM: Engineering craft, security, cryptography, infrastructure

            Given a SOURCE neuron and CANDIDATE neurons, propose 1 to 4 genuine, high-signal weighted synapses.
            Prioritize non-obvious CROSS-DOMAIN connections (candidates in a different brain lobe from the source) where a concrete mechanism, mathematical structure, architectural pattern, or theme bridges the two topics.

            Rules:
            1. Only use exact candidate IDs listed in CANDIDATES. Never output the source neuron's own ID or invent IDs.
            2. weight must be a number between 0.55 and 0.98 reflecting connection strength.
            3. kind must be a concise 1-2 word label (e.g., Analogy, Math, Arch, Strategy, Model, Concept, Theme, Infra, Security, Source).
            4. explanation must be a single crisp sentence (max 160 chars) stating HOW the two topics connect.
            5. Respond ONLY with valid JSON matching this schema:
               {"synapses":[{"targetNeuronId":"candidate-id","weight":0.84,"kind":"Analogy","explanation":"One-line explanation."}]}
            If no candidate has a meaningful connection, return {"synapses":[]}.
            """;

    private ThreaderPromptSupport() {
    }

    static String buildUserPrompt(Neuron source, List<Neuron> candidates) {
        StringBuilder sb = new StringBuilder();
        sb.append("SOURCE NEURON:\n");
        appendNeuron(sb, source, null);
        sb.append("\nCANDIDATES:\n");
        for (Neuron candidate : candidates) {
            String domainTag = candidate.lobe() == source.lobe() ? "SAME-LOBE" : "CROSS-LOBE";
            appendNeuron(sb, candidate, domainTag);
        }
        sb.append("\nReturn JSON with {\"synapses\": [...]}:");
        return sb.toString();
    }

    private static void appendNeuron(StringBuilder sb, Neuron n, String domainTag) {
        sb.append("- id=\"").append(n.id()).append("\"");
        if (domainTag != null) {
            sb.append(" [").append(domainTag).append("]");
        }
        sb.append(" | lobe=").append(n.lobe().name());
        sb.append(" | title=\"").append(n.title()).append("\"");
        if (!n.tags().isEmpty()) {
            sb.append(" | tags=[").append(String.join(", ", n.tags())).append("]");
        }
        sb.append(" | summary=\"").append(n.summary()).append("\"\n");
    }

    static List<ProposedSynapse> parseProposals(ObjectMapper objectMapper, String rawContent, String providerLabel) {
        if (rawContent == null || rawContent.isBlank()) {
            throw new AiProviderException(providerLabel + " threader returned empty content");
        }
        String cleaned = stripCodeFences(rawContent.trim());
        JsonNode root;
        try {
            root = objectMapper.readTree(cleaned);
        } catch (JsonProcessingException ex) {
            throw new AiProviderException(
                    providerLabel + " threader returned invalid JSON: " + truncate(cleaned, 180),
                    ex
            );
        }

        JsonNode arrayNode;
        if (root.isArray()) {
            arrayNode = root;
        } else if (root.isObject()) {
            if (root.has("synapses") && root.get("synapses").isArray()) {
                arrayNode = root.get("synapses");
            } else if (root.has("connections") && root.get("connections").isArray()) {
                arrayNode = root.get("connections");
            } else if (root.has("proposals") && root.get("proposals").isArray()) {
                arrayNode = root.get("proposals");
            } else {
                throw new AiProviderException(
                        providerLabel + " threader JSON object must contain a 'synapses' array"
                );
            }
        } else {
            throw new AiProviderException(providerLabel + " threader JSON must be an object or array");
        }

        List<ProposedSynapse> proposals = new ArrayList<>();
        for (JsonNode item : arrayNode) {
            if (!item.isObject()) {
                continue;
            }
            String targetId = textOrNull(item, "targetNeuronId");
            if (targetId == null || targetId.isBlank()) {
                targetId = textOrNull(item, "targetId");
            }
            JsonNode weightNode = item.get("weight");
            double weight = (weightNode != null && weightNode.isNumber())
                    ? weightNode.asDouble()
                    : parseDoubleOrNaN(textOrNull(item, "weight"));
            String kind = textOrNull(item, "kind");
            String explanation = textOrNull(item, "explanation");

            if (targetId == null || targetId.isBlank()) {
                continue;
            }
            if (!Double.isFinite(weight)) {
                continue;
            }
            if (explanation == null || explanation.isBlank()) {
                continue;
            }
            String normalizedKind = (kind == null || kind.isBlank()) ? "Analogy" : kind.trim();
            String singleLineExplanation = explanation.trim().replaceAll("\\s+", " ");
            proposals.add(new ProposedSynapse(
                    targetId.trim(),
                    weight,
                    normalizedKind,
                    singleLineExplanation
            ));
        }
        return List.copyOf(proposals);
    }

    static List<Double> parseVectorNode(JsonNode vectorNode, String providerLabel) {
        if (vectorNode == null || !vectorNode.isArray() || vectorNode.isEmpty()) {
            throw new AiProviderException(providerLabel + " embedding response contained no vector values");
        }
        List<Double> values = new ArrayList<>(vectorNode.size());
        for (JsonNode el : vectorNode) {
            if (!el.isNumber()) {
                throw new AiProviderException(providerLabel + " embedding response contained a non-numeric element");
            }
            double v = el.asDouble();
            if (!Double.isFinite(v)) {
                throw new AiProviderException(providerLabel + " embedding response contained a non-finite number");
            }
            values.add(v);
        }
        return List.copyOf(values);
    }

    private static String stripCodeFences(String text) {
        if (!text.startsWith("```")) {
            return text;
        }
        int firstNewline = text.indexOf('\n');
        String body = firstNewline >= 0 ? text.substring(firstNewline + 1) : text.substring(3);
        int closingFence = body.lastIndexOf("```");
        if (closingFence >= 0) {
            body = body.substring(0, closingFence);
        }
        return body.trim();
    }

    private static String textOrNull(JsonNode node, String field) {
        JsonNode child = node.get(field);
        if (child == null || child.isNull()) {
            return null;
        }
        return child.asText();
    }

    private static double parseDoubleOrNaN(String raw) {
        if (raw == null || raw.isBlank()) {
            return Double.NaN;
        }
        try {
            return Double.parseDouble(raw.trim());
        } catch (NumberFormatException ex) {
            return Double.NaN;
        }
    }

    private static String truncate(String text, int maxLen) {
        return text.length() <= maxLen ? text : text.substring(0, maxLen) + "...";
    }
}
