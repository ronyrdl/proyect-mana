const { createAuthRepository } = require("./repository");
const { matches, encode } = require("../../shared/security/passwords");
const { SignJWT, jwtVerify } = require("jose");
const { HttpError } = require("../../shared/http");

const tokenOptions = { issuer: "mana", audience: "mana-admin" };

function createAuthService(db, { jwtSecret }, em) {
    const { credentials, userById, restaurantPin, updatePassword } = createAuthRepository(db, em);
    const signingKey = Buffer.from(jwtSecret, "utf8");
    const expired = () => new HttpError(401, "Sesión inválida o expirada.");

    function lookup(id, version) {
        const admin = userById.get(id);
        if (!admin || admin.version !== version) throw expired();
        if (admin.rol !== "superadmin" && !admin.activo) throw new HttpError(401, "Restaurante deshabilitado.");
        return admin;
    }
    async function session(admin) {
        const token = await new SignJWT({ id: admin.id, version: admin.version })
            .setProtectedHeader({ alg: "HS256" }).setIssuer(tokenOptions.issuer)
            .setAudience(tokenOptions.audience).setIssuedAt().setExpirationTime(admin.temporal ? "15m" : "12h")
            .sign(signingKey);
        return { mensaje: "Inicio de sesión exitoso", admin, token };
    }
    async function login(body) {
        const { usuario, contraseña } = body || {};
        if (typeof usuario !== "string" || !usuario.trim() || usuario.length > 100 ||
            typeof contraseña !== "string" || !contraseña || contraseña.length > 256)
            throw new HttpError(400, "Ingresa un usuario y una contraseña válidos.");
        const record = await credentials(usuario.trim());
        const valid = await matches(contraseña, record?.contraseña || "scrypt$" + "0".repeat(32) + "$" + "0".repeat(128));
        if (!record || !valid) throw new HttpError(401, "Usuario o contraseña incorrectos.");
        return session(lookup(record.id, record.version));
    }
    async function authenticate(token) {
        if (!token) throw expired();
        let payload;
        try {
            ({ payload } = await jwtVerify(token, signingKey, { ...tokenOptions, algorithms: ["HS256"] }));
        } catch { throw expired(); }
        return lookup(payload.id, payload.version);
    }
    async function change(admin, password) {
        if (!admin.temporal) throw new HttpError(403, "No hay una contraseña temporal.");
        const hash = await encode(password);
        if (await matches(password, (await credentials(admin.usuario)).contraseña))
            throw new HttpError(400, "Elige una contraseña diferente de la temporal.");
        const updated = updatePassword
            .run(hash, admin.id, admin.version);
        if (!updated.changes) throw expired();
        return session(lookup(admin.id, admin.version + 1));
    }
    async function verifyPin(admin, pin) {
        const hash = restaurantPin.get(admin.restaurante_id)?.pin_hash;
        if (!hash) throw new HttpError(403, "Configura el PIN del restaurante antes de eliminar pedidos o cerrar caja.");
        if (typeof pin !== "string" || !/^[0-9]{6,12}$/.test(pin) || !await matches(pin, hash))
            throw new HttpError(403, "PIN incorrecto.");
        lookup(admin.id, admin.version);
    }
    return { login, authenticate, verifyPin, change };
}
module.exports = { createAuthService };
