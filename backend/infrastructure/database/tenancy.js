const { randomBytes, scryptSync } = require("node:crypto");

function migrateTenancy(db) {
    db.exec(`
        CREATE TABLE IF NOT EXISTS restaurantes (
            id INTEGER PRIMARY KEY, nombre TEXT NOT NULL UNIQUE COLLATE NOCASE,
            activo INTEGER NOT NULL DEFAULT 1 CHECK(activo IN (0,1))
        );

    `);
    if (!db.prepare("PRAGMA table_info(usuarios)").all().some(c => c.name === "rol")) {
        db.exec(`
            INSERT INTO restaurantes(id,nombre) SELECT 1,'Moke'
                WHERE EXISTS(SELECT 1 FROM usuarios) OR EXISTS(SELECT 1 FROM categorias) OR EXISTS(SELECT 1 FROM ordenes);
            ALTER TABLE categorias ADD COLUMN restaurante_id INTEGER NOT NULL DEFAULT 1;
            ALTER TABLE categorias ADD COLUMN etiqueta TEXT;
            UPDATE categorias SET etiqueta=nombre;
            CREATE UNIQUE INDEX categoria_local ON categorias(restaurante_id,etiqueta COLLATE NOCASE);
            ALTER TABLE productos ADD COLUMN activo INTEGER NOT NULL DEFAULT 1;
            UPDATE productos SET activo=0 WHERE categoria_id IN (SELECT id FROM categorias WHERE activa=0);
            CREATE INDEX productos_categoria ON productos(categoria_id);
            ALTER TABLE usuarios ADD COLUMN rol TEXT NOT NULL DEFAULT 'admin' CHECK(rol IN ('admin','superadmin'));
            ALTER TABLE usuarios ADD COLUMN restaurante_id INTEGER REFERENCES restaurantes(id);
            UPDATE usuarios SET restaurante_id = 1;
            ALTER TABLE usuarios ADD COLUMN temporal INTEGER NOT NULL DEFAULT 0;
            ALTER TABLE usuarios ADD COLUMN version INTEGER NOT NULL DEFAULT 1;
            ALTER TABLE ordenes ADD COLUMN restaurante_id INTEGER NOT NULL DEFAULT 1;
            DROP INDEX IF EXISTS mesa_con_cuenta_abierta;
            CREATE UNIQUE INDEX mesa_con_cuenta_abierta ON ordenes(restaurante_id,mesa)
                WHERE tipo='mesa' AND estado_pago='abierto';
            CREATE INDEX ventas_restaurante ON ordenes(restaurante_id,fecha_pago);
            CREATE UNIQUE INDEX superadmin_unico ON usuarios(rol) WHERE rol='superadmin';
        `);
    }
    if (!db.prepare("PRAGMA table_info(restaurantes)").all().some(c => c.name === "pin_hash"))
        db.exec("ALTER TABLE restaurantes ADD COLUMN pin_hash TEXT");
    if (!db.prepare("PRAGMA table_info(usuarios)").all().some(c => c.name === "perfil"))
        db.exec("ALTER TABLE usuarios ADD COLUMN perfil TEXT NOT NULL DEFAULT 'admin' CHECK(perfil IN ('admin','empleado'))");
}

function ensureOwner(db, bootstrap, requireNewOwner) {
    const owner = db.prepare("SELECT 1 FROM usuarios WHERE rol='superadmin'").get();
    if (requireNewOwner && owner) throw new Error("Ya existe un superadministrador. Se conserva su contraseña.");
    if (bootstrap && !owner) {
        const { user, password } = bootstrap;
        if (!user?.trim() || user.length > 100 || !password || password.trim().length < 12 || password.length > 256)
            throw new Error("Configura MOKE_SUPER_USER y MOKE_SUPER_PASSWORD (12 a 256 caracteres).");
        if (db.prepare("SELECT 1 FROM usuarios WHERE usuario=?").get(user.trim()))
            throw new Error("El usuario ya existe. Elige otro nombre.");
        const salt = randomBytes(16).toString("hex");
        const hash = scryptSync(password, salt, 64).toString("hex");
        db.prepare("INSERT INTO usuarios(nombre,apellido,usuario,contraseña,rol) VALUES('Superadmin','',?,?,'superadmin')")
            .run(user.trim(), 'scrypt$' + salt + '$' + hash);
    }
}

module.exports = { migrateTenancy, ensureOwner };
