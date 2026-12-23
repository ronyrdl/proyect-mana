const { restaurantAccess } = require("../../shared/access");
const { listUsers } = require("./repository");
const { HttpError } = require("../../shared/http");
const { createService } = require("./service");

function registerManagement(router, db, em) {
    const service = createService(db, em);
    router.use((req, res, next) => {
        if (req.admin.temporal) throw new HttpError(403, "Cambia la contraseña temporal.");
        next();
    });
    router.use("/super", (req, res, next) => {
        if (req.admin.rol !== "superadmin") throw new HttpError(403, "Acceso restringido.");
        next();
    });
    router.get("/super/restaurantes", async (req, res) => {
        res.json(await service.list());
    });
    router.post("/super/administradores", async (req, res) => {
        res.status(201).json(await service.register(req));
    });
    router.put("/super/administradores/:id/perfil", (req, res) => {
        res.json(service.updateRole(req));
    });
    router.put("/super/administradores/:id/clave", async (req, res) => {
        res.json(await service.changePassword(req));
    });
    router.put("/super/restaurantes/:id/estado", (req, res) => {
        res.json(service.setActive(req));
    });
    restaurantAccess(router);
    router.get("/usuarios", async (req, res) => res.json(await listUsers(em, req.localId)));
}

module.exports = { registerManagement };
