// Se ejecutan bajo la transacción de arranque, también en bases ya pobladas.
function migrate(db, baseline) {
    const migrations = [
        baseline,
        db => db.exec(`
            CREATE INDEX pedidos_pendientes ON ordenes(restaurante_id, numero_pedido DESC)
                WHERE estado_pago != 'pagado';
            CREATE INDEX auditoria_pagina ON pedidos_eliminados(restaurante_id, id DESC);
            CREATE INDEX auditoria_usuario ON pedidos_eliminados(restaurante_id, usuario, id DESC);
            CREATE INDEX pedidos_turno ON ordenes(restaurante_id, caja_id, numero_pedido DESC);
            CREATE INDEX ventas_periodo ON ordenes(restaurante_id, fecha_pago, numero_pedido)
                WHERE estado_pago = 'pagado';
        `)
    ];
    db.exec("CREATE TABLE IF NOT EXISTS moke_migrations (version INTEGER PRIMARY KEY, aplicada TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)");
    const applied = db.prepare("SELECT version FROM moke_migrations ORDER BY version").all();
    if (applied.some(({ version }, i) => version !== i + 1 || version > migrations.length))
        throw new Error("Versión de base de datos incompatible. Revisa las migraciones.");
    for (let i = applied.length; i < migrations.length; i++) {
        migrations[i](db);
        db.prepare("INSERT INTO moke_migrations(version) VALUES (?)").run(i + 1);
    }
}
module.exports = { migrate };
