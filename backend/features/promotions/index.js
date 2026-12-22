const { randomUUID } = require("node:crypto");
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
        const { nombre, precio, fecha = null, dias = [], items } = req.body || {};
        if (typeof nombre !== "string" || !nombre.trim() || nombre.length > 100 ||
            !Number.isFinite(precio) || precio < .01 || precio > 1e8 || Math.round(precio*100)/100 !== precio)
            throw new HttpError(400, "Revisa el nombre y el precio total de la promoción.");
        if (!Array.isArray(dias) || dias.length > 7 || dias.some(d => !Number.isInteger(d) || d < 0 || d > 6) ||
            (fecha === null ? !dias.length : dias.length || typeof fecha !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(fecha) ||
                !db.prepare("SELECT 1 WHERE date(?, '+0 days')=? AND ?>=date('now','-5 hours')").get(fecha,fecha,fecha)))
            throw new HttpError(400, "Elige una fecha desde hoy o días de la semana.");
        if (!Array.isArray(items) || !items.length || items.length > 50 ||
            items.some(i => !Number.isSafeInteger(i?.producto_id) || !Number.isInteger(i.cantidad) || i.cantidad < 1 || i.cantidad > 99) ||
            new Set(items.map(i => i.producto_id)).size !== items.length)
            throw new HttpError(400, "Elige hasta 50 productos diferentes y de 1 a 99 unidades por producto.");
        const local = req.localId;
        const id = transaction(db, () => {
            const valid = db.prepare(`SELECT 1 FROM productos p JOIN categorias c ON c.id=p.categoria_id
                WHERE p.id=? AND c.restaurante_id=? AND p.activo=1 AND NOT EXISTS
                (SELECT 1 FROM promociones WHERE producto_id=p.id)`);
            if (items.some(i => !valid.get(i.producto_id,local)))
                throw new HttpError(409, "Uno de los productos ya no está disponible.");
            const category = db.prepare("SELECT id FROM categorias WHERE restaurante_id=? AND etiqueta='Promociones' COLLATE NOCASE").get(local)?.id
                ?? db.prepare("INSERT INTO categorias(nombre,etiqueta,restaurante_id) VALUES(?,'Promociones',?)").run(randomUUID(),local).lastInsertRowid;
            const product = db.prepare("INSERT INTO productos(nombre,precio,descripcion,categoria_id) VALUES(?,?,'',?)")
                .run(nombre.trim(),precio,category).lastInsertRowid;
            db.prepare("INSERT INTO promociones(producto_id,restaurante_id,fecha,dias) VALUES(?,?,?,?)")
                .run(product,local,fecha,[...new Set(dias)].join(""));
            const add = db.prepare("INSERT INTO componentes_promocion VALUES(?,?,?)");
            for (const item of items) add.run(product,item.producto_id,item.cantidad);
            return product;
        });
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
