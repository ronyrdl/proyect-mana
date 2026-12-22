const { EntitySchema } = require("@mikro-orm/core");

const Shift = new EntitySchema({
    name: "Shift", tableName: "cajas",
    properties: {
        id: { type: "number", primary: true },
        restaurante_id: { type: "number" },
        apertura: { type: "string" },
        abre: { type: "string" },
        base: { type: "number" },
        cierre: { type: "string", nullable: true },
        cierra: { type: "string", nullable: true },
        contado: { type: "number", nullable: true },
        esperado: { type: "number", nullable: true },
        efectivo: { type: "number", nullable: true },
        transferencia: { type: "number", nullable: true },
        gastos: { type: "number", nullable: true },
        pedidos: { type: "number", nullable: true },
        observacion: { type: "string", nullable: true }
    }
});

function migrateCash(db) {
    db.exec(`
        CREATE TABLE IF NOT EXISTS cajas (
            id INTEGER PRIMARY KEY, restaurante_id INTEGER NOT NULL REFERENCES restaurantes(id),
            apertura TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, abre TEXT NOT NULL,
            base INTEGER NOT NULL CHECK(base>=0), cierre TEXT, cierra TEXT,
            contado INTEGER, esperado INTEGER, efectivo INTEGER, transferencia INTEGER,
            gastos INTEGER, pedidos INTEGER, observacion TEXT
        );
        CREATE UNIQUE INDEX IF NOT EXISTS caja_abierta ON cajas(restaurante_id) WHERE cierre IS NULL;
        CREATE INDEX IF NOT EXISTS historial_caja ON cajas(restaurante_id,id);
        CREATE TABLE IF NOT EXISTS gastos_caja (
            id INTEGER PRIMARY KEY, caja_id INTEGER NOT NULL REFERENCES cajas(id),
            valor INTEGER NOT NULL CHECK(valor>0), concepto TEXT NOT NULL, usuario TEXT NOT NULL,
            fecha TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, clave TEXT NOT NULL, UNIQUE(caja_id,clave)
        );
    `);
    if (!db.prepare("PRAGMA table_info(ordenes)").all().some(c => c.name === "caja_id"))
        db.exec("ALTER TABLE ordenes ADD COLUMN caja_id INTEGER REFERENCES cajas(id)");
    db.exec("CREATE INDEX IF NOT EXISTS cobros_caja ON ordenes(caja_id,metodo_transferencia)");
}

module.exports = { Shift, migrateCash };
