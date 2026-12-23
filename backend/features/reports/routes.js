const { createSales } = require("./sales");
const { z, positiveId, validate } = require("../../shared/validation");
const { createDailyReport } = require("./repository");

function registerReports(router, db) {
    const dailyReport = createDailyReport(db);
    const sales = createSales(db);
    const filters = z.object({
        period: z.enum(["today", "week", "all"]).default("today"),
        view: z.enum(["summary", "page", "print"]).default("summary"),
        method: z.enum(["Efectivo", "Transferencia"]).optional(),
        before: positiveId.optional()
    });
    router.get("/ventas", (req, res) => res.json(sales(req.localId, validate(filters, req.query))));
    router.get("/estadisticas_dia", (req, res) => res.json(dailyReport(req.localId)));
}

module.exports = { registerReports };
