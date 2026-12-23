const { HttpError } = require("./http");

function restaurantAccess(router) {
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
            ? ["/menu", "/pedidos/resumen", "/caja", "/personalizacion", "/pedidos/lista", "/pedidos/mesas", "/pedidos/eventos"].includes(req.path) || /^\/pedidos\/detalle\/\d+$/.test(req.path)
            : (req.method === "DELETE" && req.path === "/pedidos/eliminar_por_numero") ||
              (req.method === "POST" && (["/pedidos", "/caja/abrir"].includes(req.path) ||
                /^\/caja\/\d+\/(cerrar|gastos)$/.test(req.path) || /^\/pedidos\/\d+\/cobrar$/.test(req.path)));
        if (!allowed) throw new HttpError(403, "Esta operación requiere un administrador.");
        next();
    });
}

module.exports = { restaurantAccess };
