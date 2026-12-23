const { createPromotion } = require("./service");
const { HttpError } = require("../../shared/http");

function migratePromotions(db) {
    db.exec(`
        CREATE TABLE IF NOT EXISTS promociones (
            producto_id INTEGER PRIMARY KEY REFERENCES productos(id),
            restaurante_id INTEGER NOT NULL REFERENCES restaurantes(id),
            fecha TEXT, dias TEXT NOT NULL, retirada INTEGER NOT NULL DEFAULT 0
        );
        CREATE INDEX IF NOT EXISTS promociones_local ON promociones(restaurante_id,retirada);
        CREATE TABLE IF NOT EXISTS componentes_promocion (
            promocion_id INTEGER NOT NULL REFERENCES promociones(producto_id),
            producto_id INTEGER NOT NULL REFERENCES productos(id),
            cantidad INTEGER NOT NULL CHECK(cantidad BETWEEN 1 AND 99),
            PRIMARY KEY(promocion_id,producto_id)
        );
        CREATE VIEW IF NOT EXISTS ofertas_menu AS
        SELECT m.producto_id AS id,m.restaurante_id,m.fecha,m.dias,m.retirada,
            p.nombre,p.precio,p.activo,
            COALESCE(m.fecha=date('now','-5 hours'),instr(m.dias,strftime('%w','now','-5 hours'))>0) AS vigente,
            (SELECT MIN(i.activo) FROM componentes_promocion d JOIN productos i ON i.id=d.producto_id
                WHERE d.promocion_id=m.producto_id) AS disponibles,
            (SELECT GROUP_CONCAT(d.cantidad || ' × ' || i.nombre || ' (' || c.etiqueta || ')', ' + ')
                FROM componentes_promocion d JOIN productos i ON i.id=d.producto_id
                JOIN categorias c ON c.id=i.categoria_id WHERE d.promocion_id=m.producto_id) AS contenido
        FROM promociones m JOIN productos p ON p.id=m.producto_id;
    `);
}

function registerPromotions(router, db, transaction) {
    router.get("/promociones", (req,res) => {
        res.json(db.prepare("SELECT * FROM ofertas_menu WHERE restaurante_id=? AND retirada=0 ORDER BY id DESC").all(req.localId));
    });
    router.post("/promociones", (req,res) => {
        const id = createPromotion(db, transaction, req.localId, req.body);
        res.status(201).json({ id, mensaje: "Promoción guardada." });
    });
    router.delete("/promociones/:id", (req,res) => {
        const result = db.prepare("UPDATE promociones SET retirada=1 WHERE producto_id=? AND restaurante_id=? AND retirada=0")
            .run(req.params.id,req.localId);
        if (!result.changes) throw new HttpError(404, "Promoción no encontrada.");
        res.json({ mensaje: "Promoción retirada." });
    });
}

function saleMenu(db, local, products, include) {
    const offers = new Map(db.prepare("SELECT * FROM ofertas_menu WHERE restaurante_id=?").all(local).map(o => [o.id,o]));
    const regular = products.filter(p => !offers.has(p.id));
    if (!include) return regular;
    const active = products.filter(p => {
        const o = offers.get(p.id);
        return o && !o.retirada && o.vigente && o.disponibles && o.activo;
    }).map(p => ({ ...p, categoria: "Promociones", promocion: true, descripcion: offers.get(p.id).contenido }));
    return [...active, ...regular];
}

module.exports = { migratePromotions, registerPromotions, saleMenu };
