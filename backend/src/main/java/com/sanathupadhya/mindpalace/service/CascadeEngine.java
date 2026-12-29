package com.sanathupadhya.mindpalace.service;

import com.sanathupadhya.mindpalace.domain.FireCascade;
import com.sanathupadhya.mindpalace.domain.FireCascade.TriggeredNeuron;
import com.sanathupadhya.mindpalace.domain.Neuron;
import com.sanathupadhya.mindpalace.domain.ShortestPath;
import com.sanathupadhya.mindpalace.domain.Synapse;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.PriorityQueue;
import java.util.Set;

/**
 * Pure Java engine that resolves topic queries, computes 2-hop neural firing cascades,
 * and finds shortest, strongest bridges between neurons.
 */
public final class CascadeEngine {

    private static final int DEFAULT_MAX_HOP2 = 7;

    private CascadeEngine() {
    }

    public static Optional<Neuron> resolveTopic(String rawQuery, List<Neuron> neurons) {
        if (rawQuery == null || rawQuery.isBlank() || neurons == null || neurons.isEmpty()) {
            return Optional.empty();
        }
        String q = rawQuery.trim().toLowerCase(Locale.ROOT);

        // 1. Exact id match
        for (Neuron n : neurons) {
            if (n.id().equalsIgnoreCase(q)) {
                return Optional.of(n);
            }
        }
        // 2. Label or title substring match
        for (Neuron n : neurons) {
            if (n.label().toLowerCase(Locale.ROOT).contains(q)
                    || n.title().toLowerCase(Locale.ROOT).contains(q)) {
                return Optional.of(n);
            }
        }
        // 3. Tag match
        for (Neuron n : neurons) {
            boolean tagHit = n.tags().stream()
                    .map(t -> t.toLowerCase(Locale.ROOT))
                    .anyMatch(t -> q.contains(t) || t.contains(q));
            if (tagHit) {
                return Optional.of(n);
            }
        }
        return Optional.empty();
    }

    public static FireCascade fire(Neuron origin, List<Neuron> neurons, List<Synapse> synapses) {
        return fire(origin, neurons, synapses, DEFAULT_MAX_HOP2);
    }

    public static FireCascade fire(Neuron origin, List<Neuron> neurons, List<Synapse> synapses, int maxHop2) {
        Map<String, Neuron> byId = new HashMap<>();
        for (Neuron n : neurons) {
            byId.put(n.id(), n);
        }

        Set<String> visited = new HashSet<>();
        visited.add(origin.id());

        // Hop 1: direct neighbors sorted by strongest synapse weight first
        List<Synapse> hop1Edges = synapses.stream()
                .filter(s -> s.connects(origin.id()))
                .filter(s -> byId.containsKey(s.otherEndpoint(origin.id())))
                .sorted(Comparator.comparingDouble(Synapse::weight).reversed())
                .toList();

        List<TriggeredNeuron> hop1 = new ArrayList<>();
        for (int i = 0; i < hop1Edges.size(); i++) {
            Synapse edge = hop1Edges.get(i);
            String nextId = edge.otherEndpoint(origin.id());
            if (visited.add(nextId)) {
                hop1.add(new TriggeredNeuron(
                        byId.get(nextId),
                        1,
                        origin.id(),
                        edge,
                        edge.weight(),
                        380 + i * 90
                ));
            }
        }

        // Hop 2: strongest secondary echoes across the graph
        List<TriggeredNeuron> hop2Candidates = new ArrayList<>();
        for (TriggeredNeuron parent : hop1) {
            String parentId = parent.neuron().id();
            for (Synapse edge : synapses) {
                if (!edge.connects(parentId)) {
                    continue;
                }
                String nextId = edge.otherEndpoint(parentId);
                if (visited.contains(nextId) || !byId.containsKey(nextId)) {
                    continue;
                }
                double effectiveWeight = parent.effectiveWeight() * edge.weight();
                hop2Candidates.add(new TriggeredNeuron(
                        byId.get(nextId),
                        2,
                        parentId,
                        edge,
                        effectiveWeight,
                        parent.arrivalMs() + 520
                ));
            }
        }

        hop2Candidates.sort(Comparator.comparingDouble(TriggeredNeuron::effectiveWeight).reversed());

        List<TriggeredNeuron> hop2 = new ArrayList<>();
        for (TriggeredNeuron candidate : hop2Candidates) {
            if (hop2.size() >= maxHop2) {
                break;
            }
            if (visited.add(candidate.neuron().id())) {
                hop2.add(new TriggeredNeuron(
                        candidate.neuron(),
                        2,
                        candidate.viaNeuronId(),
                        candidate.viaSynapse(),
                        candidate.effectiveWeight(),
                        candidate.arrivalMs() + hop2.size() * 60
                ));
            }
        }

        return new FireCascade(origin, List.copyOf(hop1), List.copyOf(hop2));
    }

    /**
     * Finds the shortest path between {@code from} and {@code to} over undirected synapses
     * using Dijkstra ordered by fewest hops first, tie-broken by highest cumulative strength
     * (product of edge weights along the path).
     */
    public static ShortestPath shortestPath(
            Neuron from,
            Neuron to,
            List<Neuron> neurons,
            List<Synapse> synapses
    ) {
        Objects.requireNonNull(from, "from neuron must not be null");
        Objects.requireNonNull(to, "to neuron must not be null");

        if (from.id().equals(to.id())) {
            return ShortestPath.trivial(from);
        }

        Map<String, Neuron> byId = new HashMap<>();
        if (neurons != null) {
            for (Neuron n : neurons) {
                byId.put(n.id(), n);
            }
        }
        if (!byId.containsKey(from.id()) || !byId.containsKey(to.id())) {
            return ShortestPath.disconnected(from, to);
        }

        Map<String, List<Synapse>> adjacency = new HashMap<>();
        if (synapses != null) {
            for (Synapse edge : synapses) {
                if (byId.containsKey(edge.sourceId()) && byId.containsKey(edge.targetId())) {
                    adjacency.computeIfAbsent(edge.sourceId(), ignored -> new ArrayList<>()).add(edge);
                    adjacency.computeIfAbsent(edge.targetId(), ignored -> new ArrayList<>()).add(edge);
                }
            }
        }

        record PathState(String neuronId, int hops, double strength) {
        }

        Comparator<PathState> stateComparator = Comparator
                .comparingInt(PathState::hops)
                .thenComparing((PathState a, PathState b) -> Double.compare(b.strength(), a.strength()))
                .thenComparing(PathState::neuronId);

        PriorityQueue<PathState> queue = new PriorityQueue<>(stateComparator);
        Map<String, PathState> best = new HashMap<>();
        Map<String, String> prevNeuron = new HashMap<>();
        Map<String, Synapse> prevEdge = new HashMap<>();
        Set<String> settled = new HashSet<>();

        PathState start = new PathState(from.id(), 0, 1.0);
        queue.add(start);
        best.put(from.id(), start);

        while (!queue.isEmpty()) {
            PathState current = queue.poll();
            if (!settled.add(current.neuronId())) {
                continue;
            }
            if (current.neuronId().equals(to.id())) {
                List<Neuron> pathNeurons = new ArrayList<>();
                List<Synapse> pathEdges = new ArrayList<>();
                String cursor = to.id();
                while (cursor != null) {
                    pathNeurons.add(byId.get(cursor));
                    Synapse edge = prevEdge.get(cursor);
                    if (edge != null) {
                        pathEdges.add(edge);
                    }
                    cursor = prevNeuron.get(cursor);
                }
                Collections.reverse(pathNeurons);
                Collections.reverse(pathEdges);
                return new ShortestPath(
                        from,
                        to,
                        true,
                        List.copyOf(pathNeurons),
                        List.copyOf(pathEdges),
                        pathEdges.size(),
                        current.strength()
                );
            }

            List<Synapse> incident = adjacency.getOrDefault(current.neuronId(), List.of());
            for (Synapse edge : incident) {
                String nextId = edge.otherEndpoint(current.neuronId());
                if (settled.contains(nextId)) {
                    continue;
                }
                int nextHops = current.hops() + 1;
                double nextStrength = current.strength() * edge.weight();
                PathState existing = best.get(nextId);
                boolean isBetter = existing == null
                        || nextHops < existing.hops()
                        || (nextHops == existing.hops() && nextStrength > existing.strength());
                if (isBetter) {
                    PathState nextState = new PathState(nextId, nextHops, nextStrength);
                    best.put(nextId, nextState);
                    prevNeuron.put(nextId, current.neuronId());
                    prevEdge.put(nextId, edge);
                    queue.add(nextState);
                }
            }
        }

        return ShortestPath.disconnected(from, to);
    }
}
