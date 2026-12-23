// Una sola instancia de Moke. Nunca se envían pedidos ni credenciales por el canal.
function registerEvents(router) {
    const listeners = new Map();
    router.get("/pedidos/eventos", (req, res) => {
        const local = req.localId;
        const group = listeners.get(local) || new Set();
        if (group.size >= 64) return res.sendStatus(429);
        listeners.set(local, group);
        group.add(res);
        res.set({ "Content-Type": "text/event-stream", "Cache-Control": "no-store, no-transform" });
        res.write("data: ready\n\n");
        const heartbeat = setInterval(() => res.write(": ping\n\n"), 20000);
        const renew = setTimeout(() => res.end(), 120000);
        res.once("close", () => {
            clearInterval(heartbeat);
            clearTimeout(renew);
            group.delete(res);
            if (!group.size) listeners.delete(local);
        });
    });
    router.use((req, res, next) => {
        if (["POST", "DELETE"].includes(req.method) && /^\/(pedidos|caja)(\/|$)/.test(req.path)) {
            res.once("finish", () => {
                if (res.statusCode >= 300) return;
                for (const stream of listeners.get(req.localId) || []) {
                    if (!stream.write("data: refresh\n\n")) stream.end();
                }
            });
        }
        next();
    });
    return () => {
        for (const group of listeners.values()) for (const stream of group) stream.end();
    };
}
module.exports = { registerEvents };
