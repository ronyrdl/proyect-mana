const { transaction } = require("./database");

function registerReports(router, db) {
    const paid = "o.restaurante_id = ? AND o.estado_pago = 'pagado' AND o.fecha_pago >= ? AND o.fecha_pago < ?";
    const catalog = `FROM orden_items i JOIN ordenes o ON o.numero_pedido = i.numero_pedido
        WHERE ${paid}`;
    const bounds = db.prepare(`
        SELECT date('now', '-5 hours') AS fecha,
               datetime('now', '-5 hours', 'start of day', '+5 hours') AS desde,
               datetime('now', '-5 hours', 'start of day', '+29 hours') AS hasta
    `);
    const summary = db.prepare(`
        WITH cobrados AS (
            SELECT o.numero_pedido, o.costo_domicilio_centavos FROM ordenes o WHERE ${paid}
        ), consumo AS (
            SELECT COALESCE(SUM(i.cantidad), 0) AS unidades,
                   COALESCE(SUM(ROUND(i.precio * 100) * i.cantidad), 0) AS subtotal
            FROM orden_items i JOIN cobrados c ON c.numero_pedido = i.numero_pedido
        )
        SELECT (SELECT COUNT(*) FROM cobrados) AS total_pedidos, unidades,
               (subtotal + (SELECT COALESCE(SUM(costo_domicilio_centavos), 0) FROM cobrados)) / 100.0 AS total_ventas
        FROM consumo
    `);
    const category = db.prepare(`
        SELECT i.categoria_nombre AS categoria, SUM(i.cantidad) AS total
        ${catalog} GROUP BY i.categoria_nombre ORDER BY total DESC, i.categoria_nombre
    `);
    const topProduct = db.prepare(`
        SELECT i.producto_nombre AS nombre, i.categoria_nombre AS categoria, SUM(i.cantidad) AS cantidad
        ${catalog} GROUP BY i.producto_id,i.producto_nombre,i.categoria_nombre ORDER BY cantidad DESC, i.producto_id LIMIT 1
    `);
    const payments = db.prepare(`
        SELECT CASE WHEN o.metodo_transferencia = 1 THEN 'transferencia' ELSE 'efectivo' END AS metodo,
               COUNT(*) AS total
        FROM ordenes o WHERE ${paid} GROUP BY metodo
    `);
    router.get("/estadisticas_dia", (req, res) => {
        const result = transaction(db, () => {
            const { fecha, desde, hasta } = bounds.get();
            const metodos_pago = { efectivo: 0, transferencia: 0 };
            for (const { metodo, total } of payments.all(req.localId, desde, hasta)) metodos_pago[metodo] = total;
            return {
                fecha, ...summary.get(req.localId, desde, hasta),
                productos_por_categoria: category.all(req.localId, desde, hasta),
                producto_mas_vendido: topProduct.get(req.localId, desde, hasta) || { nombre: "N/A", categoria: "N/A", cantidad: 0 },
                metodos_pago
            };
        }, "DEFERRED");
        res.json(result);
    });
}

module.exports = { registerReports };
