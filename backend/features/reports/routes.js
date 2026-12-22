const { createDailyReport } = require("./repository");

function registerReports(router, db) {
    const dailyReport = createDailyReport(db);
    router.get("/estadisticas_dia", (req, res) => res.json(dailyReport(req.localId)));
}

module.exports = { registerReports };
