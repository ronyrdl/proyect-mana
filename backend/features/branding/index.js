const { HttpError } = require("../../shared/http");

function migrateBranding(db) {
    db.exec(`CREATE TABLE IF NOT EXISTS personalizacion (
        restaurante_id INTEGER PRIMARY KEY REFERENCES restaurantes(id),
        ajustes TEXT NOT NULL
    )`);
}

function validate(data) {
    const limits = { nombre: 100, nit: 30, direccion: 160, telefono: 40, redes: 120, mensaje: 220 };
    const settings = {};
    for (const [key, max] of Object.entries(limits)) {
        const value = data?.[key] ?? "";
        if (typeof value !== "string" || value.length > max)
            throw new HttpError(400, "Revisa el campo " + key + ".");
        settings[key] = value.trim();
    }
    const { tema, color, papel, logo = "" } = data || {};
    if (!settings.nombre || !["claro", "oscuro"].includes(tema) || ![58, 80].includes(papel)
        || typeof color !== "string" || !/^#[a-f0-9]{6}$/i.test(color))
        throw new HttpError(400, "Revisa el nombre, tema, color y ancho de impresión.");
    if (typeof logo !== "string" || logo.length > 400000)
        throw new HttpError(400, "El logo es demasiado grande.");
    if (logo) {
        const png = Buffer.from(logo.slice(22), "base64");
        if (!/^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(logo) || png.length < 57 ||
            png.subarray(0, 16).toString("hex") !== "89504e470d0a1a0a0000000d49484452" ||
            ![png.readUInt32BE(16), png.readUInt32BE(20)].every(n => n > 0 && n <= 256) ||
            png.subarray(-12).toString("hex") !== "0000000049454e44ae426082")
            throw new HttpError(400, "Logo PNG inválido.");
    }
    return { ...settings, tema, color, papel, logo };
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
