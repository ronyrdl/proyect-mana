const { prepareStatements, listRestaurants, resetPassword } = require("./repository");
const { HttpError } = require("../../shared/http");
const { transaction } = require("../../infrastructure/database");
const { encode } = require("../../shared/security/passwords");

function required(value) {
    if (typeof value !== "string" || !value.trim() || value.length > 100)
        throw new HttpError(400, "Completa los campos obligatorios.");
    return value.trim();
}

function createService(db, em) {
    const queries = prepareStatements(db);
    function list() {
        return listRestaurants(em);
    }
    async function register({ body }) {
        const { nombre, usuario, contraseña, restaurante_id, restaurante } = body || {};
        const perfil = body?.perfil ?? "admin";
        if (!["admin", "empleado"].includes(perfil) || (perfil === "empleado" && !restaurante_id))
            throw new HttpError(400, "Perfil inválido para este restaurante.");
        const username = required(usuario);
        const name = required(nombre);
        const hash = await encode(contraseña);
        const id = transaction(db, () => {
            if (queries.userExists.get(username))
                throw new HttpError(409, "El usuario ya existe.");
            let local = restaurante_id;
            if (local == null) {
                const title = required(restaurante);
                const result = queries.addRestaurant.run(title);
                if (!result.changes) throw new HttpError(409, "El restaurante ya existe.");
                local = result.lastInsertRowid;
            } else if (!Number.isSafeInteger(local) || !queries.findRestaurant.get(local))
                throw new HttpError(404, "Restaurante no encontrado.");
            return queries.addUser.run(name, username, hash, local, perfil).lastInsertRowid;
        });
        return { id, mensaje: perfil === "empleado" ? "Empleado registrado." : "Administrador registrado." };
    }
    function updateRole({ params, body }) {
        const perfil = body?.perfil;
        if (!["admin", "empleado"].includes(perfil)) throw new HttpError(400, "Perfil inválido.");
        transaction(db, () => {
            const user = queries.user.get(params.id);
            if (!user) throw new HttpError(404, "Cuenta no encontrada.");
            if (user.perfil === perfil) return;
            if (perfil === "empleado" && !queries.otherManager
                .get(user.restaurante_id, user.id))
                throw new HttpError(409, "El restaurante debe conservar al menos un administrador.");
            queries.role.run(perfil, user.id);
        });
        return { mensaje: "Perfil actualizado." };
    }
    async function changePassword({ params, body }) {
        const hash = await encode(body?.contraseña);
        if (!await resetPassword(em, Number(params.id), hash))
            throw new HttpError(404, "Administrador no encontrado.");
        return { mensaje: "Contraseña temporal asignada." };
    }
    function setActive({ params, body }) {
        const active = body?.activo;
        if (![0,1].includes(active)) throw new HttpError(400, "Estado inválido.");
        transaction(db, () => {
            if (!queries.status.run(active, params.id).changes)
                throw new HttpError(404, "Restaurante no encontrado.");
            if (!active) queries.revoke.run(params.id);
        });
        return { mensaje: active ? "Restaurante habilitado." : "Restaurante deshabilitado." };
    }
    return { list, register, updateRole, changePassword, setActive };
}

module.exports = { createService };
