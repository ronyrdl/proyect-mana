const { orderSelect } = require("./repository");
const { orderResponse } = require("./domain");
const { transaction } = require("../../infrastructure/database");

// Limita ambas ramas al restaurante antes de leer los productos o calcular totales.
const operational = ` AND o.tipo != 'historico' AND o.numero_pedido IN (
    SELECT numero_pedido FROM ordenes WHERE restaurante_id=? AND estado_pago!='pagado'
    UNION ALL
    SELECT numero_pedido FROM ordenes WHERE restaurante_id=? AND estado_pago='pagado'
        AND caja_id=(SELECT id FROM cajas WHERE restaurante_id=? AND cierre IS NULL)
)`;
const destination = `CASE o.tipo WHEN 'mesa' THEN 'Mesa ' || o.mesa
    WHEN 'domicilio' THEN o.cliente || ' ' || o.direccion
    ELSE 'Torre ' || o.torre || ' · Apto. ' || o.apartamento || ' Histórico' END`;
const normalize = value => value.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
function createOrderQueries(db) {
    const items = db.prepare(`
        SELECT i.numero_pedido, i.producto_id, i.producto_nombre AS producto, i.categoria_nombre AS categoria,
               i.precio, i.cantidad, i.fecha, i.descripcion
        FROM orden_items i JOIN ordenes o ON i.numero_pedido=o.numero_pedido
        WHERE o.restaurante_id=? AND o.numero_pedido IN (SELECT value FROM json_each(?))
        ORDER BY i.numero_pedido DESC, i.id`);
    const tables = db.prepare("SELECT tipo,mesa,estado_pago FROM ordenes WHERE restaurante_id=? AND tipo='mesa' AND estado_pago='abierto'");
    function list({ localId, admin }, { before, limit, number, method, q, flat, pending } = {}) {
        return transaction(db, () => {
            let sql = orderSelect;
            const args = [localId];
            if (admin.rol === "empleado") {
                sql += operational;
                args.push(localId, localId, localId);
            }
            if (number) { sql += " AND o.numero_pedido=?"; args.push(number); }
            if (before) { sql += " AND o.numero_pedido<?"; args.push(before); }
            if (pending) sql += " AND o.estado_pago!='pagado'";
            if (method) { sql += " AND o.metodo_transferencia=?"; args.push(method === "Efectivo" ? 0 : 1); }
            if (q && /^#[1-9]\d{0,15}$/.test(q)) {
                sql += " AND o.numero_pedido=?";
                args.push(q.slice(1));
            } else if (q) {
                let text = `lower('#' || o.numero_pedido || ' ' || (${destination}))`;
                for (const letter of "áéíóúüñÁÉÍÓÚÜÑ") text = `replace(${text},'${letter}','${normalize(letter)}')`;
                sql += ` AND instr(${text}, ?) > 0`;
                args.push(normalize(q));
            }
            sql += " ORDER BY o.numero_pedido DESC";
            if (limit) { sql += " LIMIT ?"; args.push(limit + 1); }
            const rows = db.prepare(sql).all(...args);
            const more = limit && rows.length > limit;
            if (more) rows.pop();
            const orders = new Map(rows.map(row => [row.numero_pedido, { ...orderResponse(row), descripcion: "", items: [] }]));
            const lines = orders.size ? items.all(localId, JSON.stringify([...orders.keys()])) : [];
            if (flat) return lines.map(item => {
                const { torre, apartamento, tipo, mesa, metodo_pago, cambio, estado_pago } = orders.get(item.numero_pedido);
                return { ...item, torre, apartamento, tipo, mesa, metodo_pago, cambio, estado_pago };
            });
            for (const { numero_pedido, ...item } of lines) {
                const order = orders.get(numero_pedido);
                if (!order.items.length) order.descripcion = item.descripcion;
                order.items.push(item);
            }
            const data = [...orders.values()];
            return limit ? { data, next: more ? data.at(-1).numero_pedido : null } : data;
        }, "DEFERRED");
    }
    return { list, openTables: localId => tables.all(localId) };
}

module.exports = { createOrderQueries };
