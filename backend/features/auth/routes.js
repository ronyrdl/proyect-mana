const { User } = require("./User");
const { matches, encode } = require("../../shared/security/passwords");
const { SignJWT, jwtVerify } = require("jose");
const { HttpError } = require("../../shared/http");

const tokenOptions = { issuer: "mana", audience: "mana-admin" };

function limitAttempts(max, interval) {
    const entries = new Map();
    return (req, res, next) => {
        const now = Date.now();
        for (const [key, entry] of entries) {
            if (entry.ends <= now) entries.delete(key);
        }
        const key = req.ip;
        const entry = entries.get(key) || { count: 0, ends: now + interval };
        if (entry.count >= max || (entries.size >= 10_000 && !entries.has(key))) {
            res.set("Retry-After", String(Math.ceil((entry.ends - now) / 1000)));
            return next(new HttpError(429, "Demasiados intentos. Intenta de nuevo en unos minutos."));
        }
        entry.count++;
        entries.set(key, entry);
        next();
    };
}

function createAuth(db, { jwtSecret }, em) {
    const credentials = usuario => em.findOne(User, { usuario }, {
        fields: ["id", "contraseña", "version"]
    });
    const userById = db.prepare(`
        SELECT u.id,u.usuario,u.nombre,u.apellido,CASE WHEN u.rol='superadmin' THEN u.rol ELSE u.perfil END AS rol,u.temporal,u.version,u.restaurante_id,
               r.nombre AS restaurante, r.activo, r.pin_hash IS NOT NULL AS pin_configurado,
               EXISTS(SELECT 1 FROM categorias c JOIN productos p ON p.categoria_id=c.id
                   WHERE c.restaurante_id=u.restaurante_id) AS configurado
        FROM usuarios u LEFT JOIN restaurantes r ON r.id=u.restaurante_id WHERE u.id=?`);
    const signingKey = Buffer.from(jwtSecret, "utf8");
    const restaurantPin = db.prepare("SELECT pin_hash FROM restaurantes WHERE id=?");
    const expired = () => new HttpError(401, "Sesión inválida o expirada.");

    function lookup(id, version) {
        const admin = userById.get(id);
        if (!admin || admin.version !== version) throw expired();
        if (admin.rol !== "superadmin" && !admin.activo) throw new HttpError(401, "Restaurante deshabilitado.");
        return admin;
    }
    async function session(res, admin) {
        const token = await new SignJWT({ id: admin.id, version: admin.version })
            .setProtectedHeader({ alg: "HS256" }).setIssuer(tokenOptions.issuer)
            .setAudience(tokenOptions.audience).setIssuedAt().setExpirationTime(admin.temporal ? "15m" : "12h")
            .sign(signingKey);
        res.json({ mensaje: "Inicio de sesión exitoso", admin, token });
    }
    async function login(req, res) {
        const { usuario, contraseña } = req.body || {};
        if (typeof usuario !== "string" || !usuario.trim() || usuario.length > 100 ||
            typeof contraseña !== "string" || !contraseña || contraseña.length > 256)
            throw new HttpError(400, "Ingresa un usuario y una contraseña válidos.");
        const record = await credentials(usuario.trim());
        const valid = await matches(contraseña, record?.contraseña || "scrypt$" + "0".repeat(32) + "$" + "0".repeat(128));
        if (!record || !valid) throw new HttpError(401, "Usuario o contraseña incorrectos.");
        await session(res, lookup(record.id, record.version));
    }
    async function requireAdmin(req, res, next) {
        const token = req.get("Authorization")?.match(/^Bearer (\S+)$/i)?.[1];
        if (!token) throw expired();
        let payload;
        try {
            ({ payload } = await jwtVerify(token, signingKey, { ...tokenOptions, algorithms: ["HS256"] }));
        } catch { throw expired(); }
        req.admin = lookup(payload.id, payload.version);
        req.localId = req.admin.restaurante_id;
        next();
    }
    async function change(req, res) {
        const admin = req.admin;
        if (!admin.temporal) throw new HttpError(403, "No hay una contraseña temporal.");
        const password = req.body?.contraseña;
        const hash = await encode(password);
        if (await matches(password, (await credentials(admin.usuario)).contraseña))
            throw new HttpError(400, "Elige una contraseña diferente de la temporal.");
        const updated = db.prepare("UPDATE usuarios SET contraseña=?, temporal=0, version=version+1 WHERE id=? AND version=?")
            .run(hash, admin.id, admin.version);
        if (!updated.changes) throw expired();
        await session(res, lookup(admin.id, admin.version + 1));
    }
    async function requirePin(req, res, next) {
        const pin = req.body?.pin;
        const hash = restaurantPin.get(req.localId)?.pin_hash;
        if (!hash) throw new HttpError(403, "Configura el PIN del restaurante antes de eliminar pedidos o cerrar caja.");
        if (typeof pin !== "string" || !/^[0-9]{6,12}$/.test(pin) || !await matches(pin, hash))
            throw new HttpError(403, "PIN incorrecto.");
        lookup(req.admin.id, req.admin.version);
        next();
    }
    return { login, requireAdmin, requirePin, change };
}
module.exports = { createAuth, limitAttempts };
