const { HttpError } = require("../../shared/http");

function current(db, local) {
    return db.prepare("SELECT * FROM cajas WHERE restaurante_id=? AND cierre IS NULL").get(local);
}

function requireShift(db, local, id) {
    const shift = current(db, local);
    if (!shift) throw new HttpError(409, "Abre la caja antes de registrar pedidos o cobros.");
    if (id !== undefined && shift.id !== id) throw new HttpError(409, "El turno cambió. Actualiza la caja.");
    return shift;
}

function assignPayment(db, local, number, shift) {
    db.prepare("UPDATE ordenes SET caja_id=? WHERE restaurante_id=? AND numero_pedido=? AND estado_pago='pagado'")
        .run(shift.id, local, number);
}

// Los valores de caja se guardan y se envían en centavos.
function summary(db, shift) {
    if (!shift) return null;
    const movimientos = db.prepare("SELECT id,concepto,valor,usuario,fecha FROM gastos_caja WHERE caja_id=? ORDER BY id DESC")
        .all(shift.id);
    const audit = db.prepare("SELECT COUNT(*) AS eliminados, COALESCE(SUM(total_centavos),0) AS valor_eliminado FROM pedidos_eliminados WHERE caja_id=? AND restaurante_id=?")
        .get(shift.id, shift.restaurante_id);
    if (shift.cierre) return { ...shift, ...audit, movimientos };
    const sales = db.prepare(`
        SELECT o.metodo_transferencia AS metodo, COUNT(*) AS cantidad,
            SUM(o.costo_domicilio_centavos + (SELECT SUM(CAST(ROUND(i.precio*100) AS INTEGER)*i.cantidad)
                FROM orden_items i WHERE i.numero_pedido=o.numero_pedido)) AS total
        FROM ordenes o WHERE o.caja_id=? AND o.restaurante_id=? AND o.estado_pago='pagado'
        GROUP BY o.metodo_transferencia
    `).all(shift.id, shift.restaurante_id);
    const efectivo = sales.find(row => row.metodo === 0)?.total ?? 0;
    const transferencia = sales.find(row => row.metodo === 1)?.total ?? 0;
    const pedidos = sales.reduce((sum, row) => sum + row.cantidad, 0);
    const gastos = movimientos.reduce((sum, row) => sum + row.valor, 0);
    const esperado = shift.base + efectivo - gastos;
    const pendientes = db.prepare("SELECT COUNT(*) AS n FROM ordenes WHERE restaurante_id=? AND estado_pago!='pagado'")
        .get(shift.restaurante_id).n;
    return { ...shift, ...audit, efectivo, transferencia, pedidos, gastos, esperado, movimientos, pendientes };
}

function prepareStatements(db) {
    return {
        closed: db.prepare("SELECT * FROM cajas WHERE restaurante_id=? AND id=? AND cierre IS NOT NULL"),
        open: db.prepare("INSERT INTO cajas(restaurante_id,abre,base) VALUES(?,?,?)"),
        previous: db.prepare("SELECT * FROM gastos_caja WHERE caja_id=? AND clave=?"),
        addExpense: db.prepare("INSERT INTO gastos_caja(caja_id,valor,concepto,usuario,clave) VALUES(?,?,?,?,?)"),
        close: db.prepare(`UPDATE cajas SET cierre=CURRENT_TIMESTAMP,cierra=?,contado=?,esperado=?,
                efectivo=?,transferencia=?,gastos=?,pedidos=?,observacion=? WHERE id=? AND restaurante_id=? AND cierre IS NULL`)
    };
}

module.exports = { prepareStatements, current, requireShift, assignPayment, summary };
