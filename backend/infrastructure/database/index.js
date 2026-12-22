const { migratePromotions } = require("../../features/promotions");
const { migrateBranding } = require("../../features/branding");
const { migrateAudit } = require("../../features/audit");
const { Shift, migrateCash } = require("../../features/cash/schema");
const { migrateTenancy } = require("./tenancy");
const { MikroORM } = require("@mikro-orm/sqlite");
const { User } = require("../../features/auth/User");
const { Restaurant } = require("../../features/restaurants/Restaurant");
const { Category, Product } = require("../../features/catalog/entities");
const { constants, copyFileSync, mkdirSync } = require("node:fs");
const { dirname } = require("node:path");
const { randomBytes, scryptSync } = require("node:crypto");

function transaction(db, work, mode = "IMMEDIATE") {
    db.exec(`BEGIN ${mode}`);
    try {
        const result = work();
        db.exec("COMMIT");
        return result;
    } catch (error) {
        db.exec("ROLLBACK");
        throw error;
    }
}

function migrateOrders(db) {
    if (db.prepare("SELECT 1 FROM sqlite_schema WHERE type = 'table' AND name = 'ordenes'").get()) return;
    db.exec(`
        CREATE TABLE IF NOT EXISTS pedidos (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            numero_pedido INTEGER NOT NULL,
            torre TEXT NOT NULL,
            apartamento TEXT NOT NULL,
            producto_id INTEGER NOT NULL REFERENCES productos(id) ON UPDATE CASCADE,
            precio REAL NOT NULL,
            cantidad INTEGER NOT NULL,
            fecha TEXT DEFAULT CURRENT_TIMESTAMP,
            metodo_transferencia INTEGER NOT NULL,
            cambio REAL,
            descripcion TEXT
        );
        CREATE TABLE ordenes (
            numero_pedido INTEGER PRIMARY KEY,
            tipo TEXT NOT NULL CHECK (tipo IN ('mesa', 'domicilio', 'historico')),
            estado_pago TEXT NOT NULL CHECK (estado_pago IN ('abierto', 'pendiente', 'pagado')),
            mesa INTEGER,
            cliente TEXT,
            telefono TEXT,
            direccion TEXT,
            referencia TEXT,
            costo_domicilio_centavos INTEGER NOT NULL DEFAULT 0,
            torre TEXT,
            apartamento TEXT,
            metodo_transferencia INTEGER CHECK (metodo_transferencia IN (0, 1)),
            cambio REAL,
            fecha TEXT,
            fecha_pago TEXT,
            CHECK (tipo <> 'mesa' OR (mesa IS NOT NULL AND mesa > 0)),
            CHECK (tipo <> 'domicilio' OR costo_domicilio_centavos > 0)
        );
        CREATE UNIQUE INDEX mesa_con_cuenta_abierta ON ordenes(mesa)
            WHERE tipo = 'mesa' AND estado_pago = 'abierto';
        CREATE INDEX ordenes_fecha_pago ON ordenes(fecha_pago);
        CREATE TABLE orden_items (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            numero_pedido INTEGER NOT NULL REFERENCES ordenes(numero_pedido) ON DELETE CASCADE,
            producto_id INTEGER NOT NULL REFERENCES productos(id) ON UPDATE CASCADE,
            precio REAL NOT NULL,
            cantidad INTEGER NOT NULL,
            fecha TEXT,
            descripcion TEXT
        );
        CREATE INDEX orden_items_numero ON orden_items(numero_pedido);

        INSERT INTO ordenes (numero_pedido, tipo, estado_pago, torre, apartamento,
                               metodo_transferencia, cambio, fecha, fecha_pago)
        SELECT p.numero_pedido, 'historico', 'pagado', p.torre, p.apartamento,
               CASE WHEN p.metodo_transferencia = 1 THEN 1 ELSE 0 END, p.cambio, p.fecha, p.fecha
        FROM pedidos p
        JOIN (SELECT MIN(id) AS id FROM pedidos GROUP BY numero_pedido) primero ON primero.id = p.id;
        INSERT INTO orden_items (id, numero_pedido, producto_id, precio, cantidad, fecha, descripcion)
        SELECT id, numero_pedido, producto_id, precio, cantidad, fecha, descripcion FROM pedidos;
        DROP TABLE pedidos;
    `);
}

async function openDatabase({ dbPath, seedPath, bootstrap, requireNewOwner }) {
    mkdirSync(dirname(dbPath), { recursive: true });
    if (seedPath) {
        try {
            copyFileSync(seedPath, dbPath, constants.COPYFILE_EXCL);
        } catch (error) {
            if (error.code !== "EEXIST") throw error;
        }
    }
    const orm = await MikroORM.init({
        dbName: dbPath,
        entities: [User, Restaurant, Category, Product, Shift],
        allowGlobalContext: false
    });
    try {
        // El SQL transaccional y el ORM comparten la misma conexión y el mismo WAL.
        const db = await orm.em.getConnection().getNativeClient();
        db.exec("PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000; PRAGMA journal_mode = WAL;");
        transaction(db, () => {
            db.exec(`
                CREATE TABLE IF NOT EXISTS categorias (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    nombre TEXT NOT NULL UNIQUE,
                    activa INTEGER NOT NULL DEFAULT 1
                );
                CREATE TABLE IF NOT EXISTS productos (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    nombre TEXT NOT NULL,
                    precio REAL NOT NULL,
                    descripcion TEXT,
                    categoria_id INTEGER NOT NULL REFERENCES categorias(id)
                        ON DELETE CASCADE ON UPDATE CASCADE
                );
                CREATE TABLE IF NOT EXISTS usuarios (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    nombre TEXT NOT NULL,
                    apellido TEXT NOT NULL,
                    usuario TEXT NOT NULL UNIQUE,
                    contraseña TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS secuencia_pedidos (
                    id INTEGER PRIMARY KEY CHECK (id = 1),
                    ultimo INTEGER NOT NULL
                );
                CREATE TABLE IF NOT EXISTS solicitudes_pedido (
                    usuario_id INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
                    clave TEXT NOT NULL,
                    huella TEXT NOT NULL,
                    respuesta TEXT NOT NULL,
                    PRIMARY KEY (usuario_id, clave)
                );
            `);
            migrateOrders(db);
            migrateTenancy(db, bootstrap, requireNewOwner);
            migrateCash(db);
            migrateAudit(db);
            migrateBranding(db);
            migratePromotions(db);
            if (!db.prepare("PRAGMA table_info(orden_items)").all().some(c => c.name === "producto_nombre")) {
                db.exec(`
                    ALTER TABLE orden_items ADD COLUMN producto_nombre TEXT;
                    ALTER TABLE orden_items ADD COLUMN categoria_nombre TEXT;
                    UPDATE orden_items AS i SET (producto_nombre, categoria_nombre) = (
                        SELECT p.nombre, c.etiqueta FROM productos p JOIN categorias c ON c.id=p.categoria_id
                        WHERE p.id=i.producto_id
                    );
                `);
            }
            db.exec(`
                INSERT OR IGNORE INTO secuencia_pedidos
                    SELECT 1, COALESCE(MAX(numero_pedido), 0) FROM ordenes;
            `);
            db.exec(`
                CREATE INDEX IF NOT EXISTS ordenes_restaurante_numero ON ordenes(restaurante_id, numero_pedido);
                CREATE INDEX IF NOT EXISTS usuarios_restaurante ON usuarios(restaurante_id, id);
            `);
            const passwords = db.prepare("SELECT id, contraseña FROM usuarios").all();
            const update = db.prepare("UPDATE usuarios SET contraseña = ? WHERE id = ?");
            for (const user of passwords) {
                if (/^scrypt\$[a-f0-9]{32}\$[a-f0-9]{128}$/.test(user.contraseña)) continue;
                const salt = randomBytes(16).toString("hex");
                const hash = scryptSync(user.contraseña, salt, 64).toString("hex");
                update.run(`scrypt$${salt}$${hash}`, user.id);
            }
        });
        return { db, orm };
    } catch (error) {
        await orm.close(true);
        throw error;
    }
}

module.exports = { openDatabase, transaction };
