const { registerPromotions, saleMenu } = require("../promotions");
const repository = require("./repository");
const { encodePin } = require("../../shared/security/passwords");
const { transaction } = require("../../infrastructure/database");
const { HttpError } = require("../../shared/http");
const { createService } = require("./service");

function registerCatalog(router, db, em) {
    const service = createService(db);
    router.post("/menu/inicial", async (req, res) => {
        await service.initialize(req);
        res.status(201).json({ mensaje: "Menú guardado." });
    });
    router.use((req,res,next) => {
        if (!req.admin.configurado) throw new HttpError(403, "Configura el menú primero.");
        next();
    });
    router.post("/restaurante/pin", async (req, res) => {
        if (req.admin.pin_configurado) throw new HttpError(409, "El restaurante ya tiene PIN.");
        service.initializePin(req, await encodePin(req.body?.pin));
        res.status(201).json({ mensaje: "PIN del restaurante guardado." });
    });
    registerPromotions(router, db, transaction);
    router.get("/menu", async (req, res) => res.json(saleMenu(db, req.localId, await repository.menu(em, req.localId), req.query.venta === "1")));
    router.get("/menu/:categoria", async (req, res) => res.json(saleMenu(db, req.localId, await repository.menu(em, req.localId, req.params.categoria), true)));
    router.get("/categorias", async (req, res) => res.json(await repository.categories(em, req.localId)));
    const saveCategory = (req, res) => res.status(req.params.id ? 200 : 201).json(service.saveCategory(req));
    const saveProduct = (req, res) => res.status(req.params.id ? 200 : 201).json(service.saveProduct(req));
    router.post("/categorias", saveCategory);
    router.put("/categorias/:id", saveCategory);
    router.post("/productos", saveProduct);
    router.put("/productos/:id", saveProduct);
    router.put("/productos/:id/estado", (req, res) => res.json(service.setActive(req)));
}
module.exports = { registerCatalog };
