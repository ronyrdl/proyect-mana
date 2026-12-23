const { validate } = require("./validation");
const { HttpError } = require("../../shared/http");

function migrateBranding(db) {
    db.exec(`CREATE TABLE IF NOT EXISTS personalizacion (
        restaurante_id INTEGER PRIMARY KEY REFERENCES restaurantes(id),
        ajustes TEXT NOT NULL
    )`);
}

function registerBranding(router, db) {
    router.get("/personalizacion", (req, res) => {
        const row = db.prepare("SELECT ajustes FROM personalizacion WHERE restaurante_id=?").get(req.localId);
        res.json(row ? JSON.parse(row.ajustes) : {
            nombre: req.admin.restaurante, color: "#ff7105", tema: "oscuro", papel: 80, logo: ""
        });
    });
    router.put("/personalizacion", (req, res) => {
        if (req.admin.rol !== "admin") throw new HttpError(403, "Solo el administrador puede personalizar el restaurante.");
        const settings = validate(req.body);
        db.prepare(`INSERT INTO personalizacion(restaurante_id,ajustes) VALUES(?,?)
            ON CONFLICT(restaurante_id) DO UPDATE SET ajustes=excluded.ajustes`).run(req.localId, JSON.stringify(settings));
        res.json(settings);
    });
}

module.exports = { migrateBranding, registerBranding };
