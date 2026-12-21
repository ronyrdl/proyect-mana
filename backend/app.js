const { registerManagement } = require("./management");
const path = require("node:path");
const express = require("express");
const { createAuth, limitAttempts } = require("./auth");
const { registerCatalog } = require("./catalog");
const { registerOrders } = require("./orders");
const { registerReports } = require("./reports");
const { HttpError, handleError } = require("./http");

const publicDir = path.join(__dirname, "..", "public");
const oldPages = {
    bienvenido: "inicio", menu: "menu", "menu-pd": "nuevo", carrito: "carrito",
    pedidos: "pedidos", "pedidos-cl": "carrito", ventas: "ventas",
    estadisticas: "estadisticas", activa: "categorias"
};
const oldCategories = {
    salchipapas: "Salchipapas", perros: "Perros", hamburguesas: "Hamburguesas",
    patacones: "Patacones", picada: "Picadas", salvajadas: "Salvajadas", sandwichs: "Sandwich",
    men: "Menu infantil", adicionales: "Adicionales", bebidas: "Bebidas", promosiones: "Promociones"
};

function createApp(db, config) {
    const app = express();
    // Compose expone solo Caddy y mantiene el puerto de Express en la red interna.
    if (config.behindCaddy) app.set("trust proxy", 1);
    app.disable("x-powered-by");
    app.use((req, res, next) => {
        res.set({
            "X-Content-Type-Options": "nosniff",
            "Referrer-Policy": "same-origin",
            "Content-Security-Policy": "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"
        });
        next();
    });
    app.get(/^\/html\/([\w-]+)\.html?$/, (req, res, next) => {
        const page = req.params[0];
        if (Object.hasOwn(oldPages, page)) return res.redirect("/#" + oldPages[page]);
        const category = oldCategories[page.replace(/-(pd|cl)$/, "")];
        if (typeof category === "string") {
            const view = page.endsWith("-pd") ? "nuevo" : "menu";
            return res.redirect(`/#${view}/${encodeURIComponent(category)}`);
        }
        next();
    });
    app.use(express.static(publicDir));

    const router = express.Router();
    const auth = createAuth(db, config);
    const tenMinutes = 10 * 60 * 1000;
    router.use(express.json({ limit: "512kb" }), (req, res, next) => {
        res.set("Cache-Control", "no-store");
        next();
    });
    router.get("/health", (req, res) => {
        db.prepare("SELECT 1").get();
        res.json({ estado: "ok", base_de_datos: "ok" });
    });
    router.post("/login", limitAttempts(20, tenMinutes), auth.login);
    router.use(auth.requireAdmin);
    router.get("/verificar", (req, res) => res.json({ mensaje: "Sesión válida", admin: req.admin }));
    router.post("/clave", auth.change);
    registerManagement(router, db);
    const users = db.prepare("SELECT id, nombre, apellido, usuario FROM usuarios WHERE restaurante_id=? ORDER BY id");
    router.get("/usuarios", (req, res) => res.json(users.all(req.localId)));
    registerCatalog(router, db);
    registerOrders(router, db, [limitAttempts(15, tenMinutes), auth.requirePin]);
    registerReports(router, db);
    app.use("/api/v1", router, (req, res, next) => next(new HttpError(404, "Ruta no encontrada.")));
    // Los clientes previos siguen usando las rutas en la raíz.
    app.use((req, res, next) => {
        if (/^\/(login|productos|health|verificar|usuarios|menu|categorias|pedidos|estadisticas_dia)(\/|$)/.test(req.path)) {
            return router(req, res, next);
        }
        next();
    });
    app.use((req, res, next) => next(new HttpError(404, "Ruta no encontrada.")));
    app.use(handleError);
    return app;
}

module.exports = { createApp };
