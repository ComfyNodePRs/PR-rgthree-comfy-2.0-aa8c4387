const graphChangeEntries = new Map();
export function watchGraphChanges(graph, listener) {
    if (!graph || typeof graph.change !== "function") {
        return () => { };
    }
    let entry = graphChangeEntries.get(graph);
    if (!entry) {
        const original = graph.change;
        const listeners = new Set();
        const wrapped = function (...args) {
            const result = original.apply(this, args);
            listeners.forEach((cb) => {
                try {
                    cb();
                }
                catch (e) {
                    console.error(e);
                }
            });
            return result;
        };
        entry = { original, wrapped, listeners };
        graphChangeEntries.set(graph, entry);
        graph.change = wrapped;
    }
    entry.listeners.add(listener);
    return () => {
        const current = graphChangeEntries.get(graph);
        if (!current)
            return;
        current.listeners.delete(listener);
        if (!current.listeners.size && graph.change === current.wrapped) {
            graph.change = current.original;
            graphChangeEntries.delete(graph);
        }
    };
}
