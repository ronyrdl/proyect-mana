const { Restaurant } = require("./Restaurant");
const { User } = require("../auth/User");
const { raw } = require("@mikro-orm/core");

async function listRestaurants(em) {
    const restaurants = await em.find(Restaurant, {}, {
        fields: ["id", "nombre", "activo"], orderBy: { id: "desc" }
    });
    const admins = await em.find(User, { rol: "admin" }, {
        fields: ["id", "nombre", "usuario", "temporal", "perfil", "restaurante_id"], orderBy: { id: "asc" }
    });
    const groups = new Map();
    for (const { id, nombre, usuario, temporal, perfil, restaurante_id } of admins) {
        if (!groups.has(restaurante_id)) groups.set(restaurante_id, []);
        groups.get(restaurante_id).push({ id, nombre, usuario, temporal, perfil });
    }
    return restaurants.map(({ id, nombre, activo }) => ({
        id, nombre, activo, administradores: groups.get(id) || []
    }));
}

function listUsers(em, restaurante_id) {
    return em.find(User, { restaurante_id }, {
        fields: ["id", "nombre", "apellido", "usuario"], orderBy: { id: "asc" }
    });
}

function resetPassword(em, id, hash) {
    if (!Number.isSafeInteger(id) || id < 1) return 0;
    return em.nativeUpdate(User, { id, rol: "admin" }, {
        contraseña: hash, temporal: 1, version: raw("version + 1")
    });
}

module.exports = { listRestaurants, listUsers, resetPassword };
