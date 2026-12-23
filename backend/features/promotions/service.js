const { randomUUID } = require("node:crypto");
const { HttpError } = require("../../shared/http");

function createPromotion(db, transaction, local, body) {
    const { nombre, precio, fecha = null, dias = [], items } = body || {};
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
    return id;
}
module.exports = { createPromotion };
