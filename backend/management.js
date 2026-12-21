const { HttpError } = require("./http");
const { transaction } = require("./database");
const { encode } = require("./passwords");

function required(value) {
    if (typeof value !== "string" || !value.trim() || value.length > 100)
        throw new HttpError(400, "Completa los campos obligatorios.");
    return value.trim();
}

function registerManagement(router, db) {
    router.use((req, res, next) => {
        if (req.admin.temporal) throw new HttpError(403, "Cambia la contraseña temporal.");
        next();
    });
    router.use("/super", (req, res, next) => {
        if (req.admin.rol !== "superadmin") throw new HttpError(403, "Acceso restringido.");
        next();
    });
    router.get("/super/restaurantes", (req, res) => {
        const list = db.prepare("SELECT id,nombre,activo FROM restaurantes ORDER BY id DESC").all();
        const users = db.prepare("SELECT id,nombre,usuario,temporal FROM usuarios WHERE restaurante_id=? AND rol='admin'");
        res.json(list.map(row => ({ ...row, administradores: users.all(row.id) })));
    });
    router.post("/super/administradores", async (req,res) => {
        const { nombre, usuario, contraseña, restaurante_id, restaurante } = req.body || {};
        const username = required(usuario);
        const name = required(nombre);
        const hash = await encode(contraseña);
        const id = transaction(db, () => {
            if (db.prepare("SELECT 1 FROM usuarios WHERE usuario=?").get(username))
                throw new HttpError(409, "El usuario ya existe.");
            let local = restaurante_id;
            if (local == null) {
                const title = required(restaurante);
                const result = db.prepare("INSERT OR IGNORE INTO restaurantes(nombre) VALUES(?)").run(title);
                if (!result.changes) throw new HttpError(409, "El restaurante ya existe.");
                local = result.lastInsertRowid;
            } else if (!Number.isSafeInteger(local) || !db.prepare("SELECT 1 FROM restaurantes WHERE id=?").get(local))
                throw new HttpError(404, "Restaurante no encontrado.");
            return db.prepare(`INSERT INTO usuarios(nombre,apellido,usuario,contraseña,restaurante_id,temporal)
                VALUES(?,'',?,?,?,1)`).run(name, username, hash, local).lastInsertRowid;
        });
        res.status(201).json({ id, mensaje: "Administrador registrado." });
    });
    router.put("/super/administradores/:id/clave", async (req,res) => {
        const hash = await encode(req.body?.contraseña);
        if (!db.prepare("UPDATE usuarios SET contraseña=?,temporal=1,version=version+1 WHERE id=? AND rol='admin'")
            .run(hash, req.params.id).changes) throw new HttpError(404, "Administrador no encontrado.");
        res.json({ mensaje: "Contraseña temporal asignada." });
    });
    router.put("/super/restaurantes/:id/estado", (req,res) => {
        const active = req.body?.activo;
        if (![0,1].includes(active)) throw new HttpError(400, "Estado inválido.");
        transaction(db, () => {
            if (!db.prepare("UPDATE restaurantes SET activo=? WHERE id=?").run(active, req.params.id).changes)
                throw new HttpError(404, "Restaurante no encontrado.");
            if (!active) db.prepare("UPDATE usuarios SET version=version+1 WHERE restaurante_id=?").run(req.params.id);
        });
        res.json({ mensaje: active ? "Restaurante habilitado." : "Restaurante deshabilitado." });
    });
    router.use((req,res,next) => {
        if (req.admin.rol !== "admin" || !req.localId) throw new HttpError(403, "Se requiere una cuenta de restaurante.");
        next();
    });
}
module.exports = { registerManagement };
