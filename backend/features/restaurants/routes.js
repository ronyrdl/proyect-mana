const { listRestaurants, listUsers, resetPassword } = require("./repository");
const { HttpError } = require("../../shared/http");
const { transaction } = require("../../infrastructure/database");
const { encode } = require("../../shared/security/passwords");

function required(value) {
    if (typeof value !== "string" || !value.trim() || value.length > 100)
        throw new HttpError(400, "Completa los campos obligatorios.");
    return value.trim();
}

function registerManagement(router, db, em) {
    router.use((req, res, next) => {
        if (req.admin.temporal) throw new HttpError(403, "Cambia la contraseña temporal.");
        next();
    });
    router.use("/super", (req, res, next) => {
        if (req.admin.rol !== "superadmin") throw new HttpError(403, "Acceso restringido.");
        next();
    });
    router.get("/super/restaurantes", async (req, res) => {
        res.json(await listRestaurants(em));
    });
    router.post("/super/administradores", async (req,res) => {
        const { nombre, usuario, contraseña, restaurante_id, restaurante } = req.body || {};
        const perfil = req.body?.perfil ?? "admin";
        if (!["admin", "empleado"].includes(perfil) || (perfil === "empleado" && !restaurante_id))
            throw new HttpError(400, "Perfil inválido para este restaurante.");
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
            return db.prepare(`INSERT INTO usuarios(nombre,apellido,usuario,contraseña,restaurante_id,temporal,perfil)
                VALUES(?,'',?,?,?,1,?)`).run(name, username, hash, local, perfil).lastInsertRowid;
        });
        res.status(201).json({ id, mensaje: perfil === "empleado" ? "Empleado registrado." : "Administrador registrado." });
    });
    router.put("/super/administradores/:id/perfil", (req, res) => {
        const perfil = req.body?.perfil;
        if (!["admin", "empleado"].includes(perfil)) throw new HttpError(400, "Perfil inválido.");
        transaction(db, () => {
            const user = db.prepare("SELECT * FROM usuarios WHERE id=? AND rol='admin'").get(req.params.id);
            if (!user) throw new HttpError(404, "Cuenta no encontrada.");
            if (user.perfil === perfil) return;
            if (perfil === "empleado" && !db.prepare("SELECT 1 FROM usuarios WHERE restaurante_id=? AND perfil='admin' AND id<>?")
                .get(user.restaurante_id, user.id))
                throw new HttpError(409, "El restaurante debe conservar al menos un administrador.");
            db.prepare("UPDATE usuarios SET perfil=?, version=version+1 WHERE id=?").run(perfil, user.id);
        });
        res.json({ mensaje: "Perfil actualizado." });
    });
    router.put("/super/administradores/:id/clave", async (req,res) => {
        const hash = await encode(req.body?.contraseña);
        if (!await resetPassword(em, Number(req.params.id), hash))
            throw new HttpError(404, "Administrador no encontrado.");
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
        if (!["admin", "empleado"].includes(req.admin.rol) || !req.localId) throw new HttpError(403, "Se requiere una cuenta de restaurante.");
        next();
    });
    // Lista cerrada de operaciones, también para las rutas antiguas sin /api/v1.
    router.use((req, res, next) => {
        if (req.admin.rol !== "empleado") return next();
        if (!req.admin.configurado || !req.admin.pin_configurado)
            throw new HttpError(403, "El administrador debe configurar el menú y el PIN.");
        const allowed = req.method === "GET"
            ? ["/menu", "/pedidos/resumen", "/caja", "/personalizacion"].includes(req.path)
            : (req.method === "DELETE" && req.path === "/pedidos/eliminar_por_numero") ||
              (req.method === "POST" && (["/pedidos", "/caja/abrir"].includes(req.path) ||
                /^\/caja\/\d+\/(cerrar|gastos)$/.test(req.path) || /^\/pedidos\/\d+\/cobrar$/.test(req.path)));
        if (!allowed) throw new HttpError(403, "Esta operación requiere un administrador.");
        next();
    });
    router.get("/usuarios", async (req, res) => res.json(await listUsers(em, req.localId)));
}
module.exports = { registerManagement };
