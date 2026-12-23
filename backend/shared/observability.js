const { randomUUID } = require("node:crypto");
const { monitorEventLoopDelay } = require("node:perf_hooks");
const pino = require("pino");

function monitor(app) {
    const log = pino({ base: { service: "moke" } });
    const lag = monitorEventLoopDelay({ resolution: 50 });
    lag.enable();
    let requests = 0, failed = 0, slow = 0;
    app.use((req, res, next) => {
        const start = performance.now();
        const id = randomUUID();
        res.set("X-Request-Id", id);
        req.log = log.child({ requestId: id });
        res.once("finish", () => {
            const ms = Math.round(performance.now() - start);
            if (req.route?.path === "/pedidos/eventos") return;
            requests++;
            if (res.statusCode >= 500) failed++;
            if (ms >= 500) slow++;
            if (ms >= 500 || res.statusCode >= 500 || res.statusCode === 429) {
                // Registra la plantilla de ruta, nunca el cuerpo, credenciales ni URL completa.
                req.log.warn({ route: req.route?.path, method: req.method, status: res.statusCode, ms }, "http");
            }
        });
        next();
    });
    const interval = setInterval(() => {
        log.info({ requests, failed, slow, rssMB: Math.round(process.memoryUsage().rss / 1048576),
            eventLoopP95ms: Math.round(lag.percentile(95) / 1e6) }, "minute");
        requests = failed = slow = 0;
        lag.reset();
    }, 60000);
    interval.unref();
    app.locals.stopMonitoring = () => { clearInterval(interval); lag.disable(); };
}
module.exports = { monitor };
