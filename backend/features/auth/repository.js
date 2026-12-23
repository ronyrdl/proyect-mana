const { User } = require("./User");

function createAuthRepository(db, em) {
    const credentials = usuario => em.findOne(User, { usuario }, {
        fields: ["id", "contraseña", "version"]
    });
    const userById = db.prepare(`
        SELECT u.id,u.usuario,u.nombre,u.apellido,CASE WHEN u.rol='superadmin' THEN u.rol ELSE u.perfil END AS rol,u.temporal,u.version,u.restaurante_id,
               r.nombre AS restaurante, r.activo, r.pin_hash IS NOT NULL AS pin_configurado,
               EXISTS(SELECT 1 FROM categorias c JOIN productos p ON p.categoria_id=c.id
                   WHERE c.restaurante_id=u.restaurante_id) AS configurado
        FROM usuarios u LEFT JOIN restaurantes r ON r.id=u.restaurante_id WHERE u.id=?`);
    const restaurantPin = db.prepare("SELECT pin_hash FROM restaurantes WHERE id=?");
    const updatePassword = db.prepare("UPDATE usuarios SET contraseña=?, temporal=0, version=version+1 WHERE id=? AND version=?");
    return { credentials, userById, restaurantPin, updatePassword };
}
module.exports = { createAuthRepository };
