const { createOrderService } = require("./service");
const { createOrderQueries } = require("./queries");
const { HttpError } = require("../../shared/http");
const { z, positiveId, validate } = require("../../shared/validation");

const filters = z.object({
    pending: z.literal("1").optional(),
    before: positiveId.optional(),
    limit: positiveId.pipe(z.number().max(100)).default(30),
    q: z.string().trim().max(150).optional(),
    method: z.enum(["Efectivo", "Transferencia"]).optional()
});

function registerOrders(router, db, protectDeletion) {
    const service = createOrderService(db);
    const queries = createOrderQueries(db);
    const context = req => ({
        admin: req.admin, localId: req.localId, body: req.body,
        params: req.params, key: req.get("Idempotency-Key")
    });
    router.get("/pedidos/lista", (req, res) => res.json(queries.list(context(req), validate(filters, req.query))));
    router.get("/pedidos/mesas", (req, res) => res.json(queries.openTables(req.localId)));
    router.get("/pedidos/detalle/:numero", (req, res) => {
        const number = validate(positiveId, req.params.numero);
        const [order] = queries.list(context(req), { number });
        if (!order) throw new HttpError(404, "Pedido no encontrado.");
        res.json(order);
    });
    router.get(["/pedidos", "/pedidos/resumen"], (req, res) => {
        res.json(queries.list(context(req), { flat: req.path === "/pedidos" }));
    });
    router.post("/pedidos", (req, res) => {
        const { created, result } = service.create(context(req));
        res.status(created ? 201 : 200).json(result);
    });
    router.post("/pedidos/:numero/cobrar", (req, res) => res.json(service.collect(context(req))));
    router.delete("/pedidos/eliminar_por_numero", ...protectDeletion, (req, res) => res.json(service.remove(context(req))));
    router.delete("/pedidos/eliminar_todos", ...protectDeletion, (req, res) => res.json(service.removeAll(context(req))));
}

module.exports = { registerOrders };
