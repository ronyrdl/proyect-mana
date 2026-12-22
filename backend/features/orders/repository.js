function prepareOrders(db) {
    const product = db.prepare(`
        SELECT p.precio,p.nombre,c.etiqueta,m.contenido FROM productos p JOIN categorias c ON c.id = p.categoria_id
        LEFT JOIN ofertas_menu m ON m.id=p.id
        WHERE p.id = ? AND p.activo = 1 AND c.restaurante_id = ?
          AND (m.id IS NULL OR (m.vigente=1 AND m.disponibles=1 AND m.retirada=0))
    `);
    const nextNumber = db.prepare("UPDATE secuencia_pedidos SET ultimo = ultimo + 1 WHERE id = 1 RETURNING ultimo");
    const openTable = db.prepare("SELECT numero_pedido FROM ordenes WHERE restaurante_id = ? AND tipo = 'mesa' AND mesa = ? AND estado_pago = 'abierto'");
    const insertOrder = db.prepare(`
        INSERT INTO ordenes (restaurante_id, numero_pedido, tipo, estado_pago, mesa, cliente, telefono, direccion, referencia,
                             costo_domicilio_centavos, torre, apartamento, metodo_transferencia, cambio, fecha, fecha_pago)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const insertItem = db.prepare(`
        INSERT INTO orden_items (numero_pedido, producto_id, precio, cantidad, fecha, descripcion, producto_nombre, categoria_nombre)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const findRequest = db.prepare("SELECT huella, respuesta FROM solicitudes_pedido WHERE usuario_id = ? AND clave = ?");
    const saveRequest = db.prepare("INSERT INTO solicitudes_pedido VALUES (?, ?, ?, ?)");
    const orderSelect = `
        SELECT o.*, EXISTS(SELECT 1 FROM cajas WHERE id=o.caja_id AND cierre IS NOT NULL) AS caja_cerrada, COALESCE((SELECT SUM(CAST(ROUND(i.precio * 100) AS INTEGER) * i.cantidad)
                               FROM orden_items i WHERE i.numero_pedido = o.numero_pedido), 0) AS subtotal_centavos
        FROM ordenes o WHERE o.restaurante_id = ?
    `;
    const findOrder = db.prepare(orderSelect + " AND o.numero_pedido = ?");
    const allOrders = db.prepare(orderSelect + " ORDER BY o.numero_pedido DESC");
    const allItems = db.prepare(`
        SELECT i.numero_pedido, i.producto_id, i.producto_nombre AS producto, i.categoria_nombre AS categoria,
               i.precio, i.cantidad, i.fecha, i.descripcion
        FROM orden_items i
        WHERE i.numero_pedido IN (SELECT numero_pedido FROM ordenes WHERE restaurante_id = ?)
        ORDER BY i.numero_pedido DESC, i.id
    `);
    const pay = db.prepare(`
        UPDATE ordenes SET estado_pago = 'pagado', metodo_transferencia = ?, cambio = ?, fecha_pago = ?
        WHERE numero_pedido = ? AND restaurante_id = ?
    `);
    const countItems = db.prepare("SELECT COUNT(*) AS total FROM orden_items WHERE numero_pedido = ?");
    const deleteOrder = db.prepare("DELETE FROM ordenes WHERE numero_pedido = ? AND restaurante_id = ?");
    const deleteAll = db.prepare("DELETE FROM ordenes WHERE restaurante_id = ?");
    const countAll = db.prepare("SELECT COUNT(*) AS total FROM orden_items JOIN ordenes USING(numero_pedido) WHERE restaurante_id = ?");
    return {
        product, nextNumber, openTable, insertOrder, insertItem, findRequest,
        saveRequest, findOrder, allOrders, allItems, pay,
        countItems, deleteOrder, deleteAll, countAll
    };
}

module.exports = { prepareOrders };
