const { HttpError } = require("../../shared/http");

function migrateAudit(db) {
    db.exec(`
        CREATE TABLE IF NOT EXISTS pedidos_eliminados (
            id INTEGER PRIMARY KEY, restaurante_id INTEGER NOT NULL REFERENCES restaurantes(id),
            caja_id INTEGER REFERENCES cajas(id), numero_pedido INTEGER NOT NULL,
            administrador_id INTEGER NOT NULL, usuario TEXT NOT NULL, nombre TEXT NOT NULL,
            fecha TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, motivo TEXT NOT NULL, observacion TEXT NOT NULL,
            masivo INTEGER NOT NULL, total_centavos INTEGER NOT NULL, detalle TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS auditoria_local ON pedidos_eliminados(restaurante_id,fecha,id);
        CREATE INDEX IF NOT EXISTS auditoria_caja ON pedidos_eliminados(caja_id);
        CREATE TRIGGER IF NOT EXISTS auditoria_inmutable BEFORE UPDATE ON pedidos_eliminados
            BEGIN SELECT RAISE(ABORT,'Registro de auditoría protegido'); END;
        CREATE TRIGGER IF NOT EXISTS auditoria_permanente BEFORE DELETE ON pedidos_eliminados
            BEGIN SELECT RAISE(ABORT,'Registro de auditoría protegido'); END;
    `);
}

// Se ejecuta dentro de la misma transacción que borra los pedidos.
function archive(db, req, number = null) {
    const { motivo, observacion = "" } = req.body;
    if (typeof motivo !== "string" || !motivo.trim() || motivo.trim().length > 120 ||
        typeof observacion !== "string" || observacion.trim().length > 500)
        throw new HttpError(400, "Indica un motivo de hasta 120 caracteres y una observación de hasta 500.");
    const { id, usuario, nombre } = req.admin;
    db.prepare(`
        INSERT INTO pedidos_eliminados(restaurante_id,caja_id,numero_pedido,administrador_id,usuario,nombre,
            motivo,observacion,masivo,total_centavos,detalle)
        SELECT o.restaurante_id,c.id,o.numero_pedido,?,?,?,?,?,?,
            o.costo_domicilio_centavos + COALESCE((SELECT SUM(CAST(ROUND(i.precio*100) AS INTEGER)*i.cantidad)
                FROM orden_items i WHERE i.numero_pedido=o.numero_pedido),0),
            json_object('tipo',o.tipo,'mesa',o.mesa,'estado_pago',o.estado_pago,'fecha_pedido',o.fecha,
                'fecha_pago',o.fecha_pago,'metodo_transferencia',o.metodo_transferencia,
                'envio',o.costo_domicilio_centavos,'items',json((SELECT json_group_array(json_object(
                    'producto',i.producto_nombre,'categoria',i.categoria_nombre,'cantidad',i.cantidad,
                    'precio',i.precio,'descripcion',i.descripcion))
                    FROM orden_items i WHERE i.numero_pedido=o.numero_pedido)))
        FROM ordenes o LEFT JOIN cajas c ON c.restaurante_id=o.restaurante_id AND c.cierre IS NULL
        WHERE o.restaurante_id=? AND (? IS NULL OR o.numero_pedido=?)
    `).run(id, usuario, nombre || usuario, motivo.trim(), observacion.trim(), Number(number === null),
        req.localId, number, number);
}

function registerAudit(router, db) {
    router.get("/auditoria", (req, res) => {
        const rows = db.prepare(`SELECT * FROM pedidos_eliminados WHERE restaurante_id=?
            ORDER BY fecha DESC,id DESC`).all(req.localId);
        res.json(rows.map(({ detalle, ...row }) => ({ ...row, ...JSON.parse(detalle) })));
    });
}

module.exports = { migrateAudit, archive, registerAudit };
