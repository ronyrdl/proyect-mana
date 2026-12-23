const { z, positiveId, validate } = require("../../shared/validation");
const historyQuery = z.object({ before: positiveId.optional(), limit: positiveId.pipe(z.number().max(100)).optional() });
const { createService } = require("./service");

function registerCash(router, db, em, protect, secret) {
    const service = createService(db, em, secret);
    router.get("/caja", (req, res) => {
        res.json(service.currentShift(req));
    });
    router.get("/caja/historial", async (req, res) => {
        res.json(await service.history(req.localId, validate(historyQuery, req.query)));
    });
    router.get("/caja/historial/:id", (req, res) => {
        res.json(service.detail(req));
    });
    router.post("/caja/abrir", (req, res) => {
        res.status(201).json(service.open(req));
    });
    router.post("/caja/:id/gastos", (req, res) => {
        const created = service.expense({ localId: req.localId, admin: req.admin, params: req.params, body: req.body, key: req.get("Idempotency-Key") });
        res.status(created ? 201 : 200).json({ mensaje: "Gasto registrado." });
    });
    router.post("/caja/:id/cerrar", ...protect, (req, res) => {
        res.json(service.close(req));
    });
}

module.exports = { registerCash };
