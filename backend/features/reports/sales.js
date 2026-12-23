const { transaction } = require("../../infrastructure/database");

// Las fechas se almacenan en UTC. El día comercial de los restaurantes empieza a las 05:00 UTC.
function range(period, now = Date.now()) {
    if (period === "all") return [];
    const day = new Date(now - 5 * 3600000);
    day.setUTCHours(5, 0, 0, 0);
    if (period === "week") day.setUTCDate(day.getUTCDate() - (day.getUTCDay() + 6) % 7);
    return [day, new Date(day.getTime() + 86400000 * (period === "week" ? 7 : 1))]
        .map(value => value.toISOString().slice(0, 19).replace("T", " "));
}

function createSales(db) {
    return (local, { period, before, method, view }) => transaction(db, () => {
        const dates = range(period);
        const args = [local, ...dates];
        const where = "o.restaurante_id=? AND o.estado_pago='pagado'" +
            (dates.length ? " AND o.fecha_pago>=? AND o.fecha_pago<?" : "");
        const total = `o.costo_domicilio_centavos + COALESCE((SELECT SUM(ROUND(i.precio*100)*i.cantidad)
            FROM orden_items i WHERE i.numero_pedido=o.numero_pedido),0)`;
        if (view === "page" || view === "print") {
            let clause = where;
            if (method) {
                clause += " AND o.metodo_transferencia=?";
                args.push(method === "Transferencia" ? 1 : 0);
            }
            if (before && view === "page") {
                clause += " AND o.numero_pedido<?";
                args.push(before);
            }
            const rows = db.prepare(`SELECT o.numero_pedido,o.tipo,o.mesa,o.cliente,o.torre,o.apartamento,
                CASE o.metodo_transferencia WHEN 1 THEN 'Transferencia' ELSE 'Efectivo' END AS metodo_pago,
                (${total})/100.0 AS total FROM ordenes o WHERE ${clause}
                ORDER BY o.numero_pedido DESC ${view === "page" ? "LIMIT 31" : ""}`).all(...args);
            const more = view === "page" && rows.length > 30;
            if (more) rows.pop();
            return { rows, next: more ? rows.at(-1).numero_pedido : null };
        }
        const bucket = period === "week" ? "(CAST(strftime('%w',o.fecha_pago,'-5 hours') AS INTEGER)+6)%7"
            : period === "today" ? "CAST(strftime('%H',o.fecha_pago,'-5 hours') AS INTEGER)" : "NULL";
        const sums = db.prepare(`SELECT o.metodo_transferencia AS method, ${bucket} AS slot,
            COUNT(*) AS count, SUM(${total}) AS cents FROM ordenes o WHERE ${where} GROUP BY method,slot`).all(...args);
        const labels = ["lun", "mar", "mié", "jue", "vie", "sáb", "dom"];
        const chart = Array.from({ length: period === "week" ? 7 : period === "today" ? 24 : 0 },
            (_, i) => ({ label: period === "week" ? labels[i] : i, total: 0 }));
        let cash = 0, transfer = 0, count = 0;
        for (const sale of sums) {
            if (sale.method) transfer += sale.cents;
            else cash += sale.cents;
            count += sale.count;
            if (chart[sale.slot]) chart[sale.slot].total += sale.cents;
        }
        const products = db.prepare(`SELECT COALESCE(i.producto_nombre,'Producto archivado') AS product,
            COALESCE(i.categoria_nombre,'Sin categoría') AS category, SUM(i.cantidad) AS units
            FROM ordenes o JOIN orden_items i ON i.numero_pedido=o.numero_pedido
            WHERE ${where} GROUP BY product, category ORDER BY units DESC, product, category`).all(...args);
        const categories = new Map();
        let unitCount = 0;
        for (const { category, units } of products) {
            categories.set(category, (categories.get(category) || 0) + units);
            unitCount += units;
        }
        const top = products[0];
        return { count, chart, unitCount, total: (cash + transfer) / 100, cash: cash / 100, transfer: transfer / 100,
            products: top ? [[top.product + " · " + top.category, top.units]] : [],
            categories: [...categories].sort((a, b) => b[1] - a[1]) };
    }, "DEFERRED");
}
module.exports = { createSales, range };
