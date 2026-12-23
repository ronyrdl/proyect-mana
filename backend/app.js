const { registerBranding } = require("./features/branding");
const { registerAudit } = require("./features/audit");
const { registerCash } = require("./features/cash/routes");
const { RequestContext } = require("@mikro-orm/core");
const { registerManagement } = require("./features/restaurants/routes");
const path = require("node:path");
const express = require("express");
const { limitAttempts } = require("./shared/security/limits");
const { createAuth } = require("./features/auth/routes");
const { registerCatalog } = require("./features/catalog/routes");
const { registerOrders } = require("./features/orders/routes");
const { registerReports } = require("./features/reports/routes");
const { HttpError, handleError } = require("./shared/http");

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

function createApp({ db, orm }, config) {
    const app = express();
    if (config.monitor) require("./shared/observability").monitor(app);
    // Compose expone solo Caddy y mantiene el puerto de Express en la red interna.
    if (config.behindCaddy) app.set("trust proxy", 1);
    app.disable("x-powered-by");
    app.use((req, res, next) => {
        res.set({
            "X-Content-Type-Options": "nosniff",
            "Referrer-Policy": "same-origin",
            "Content-Security-Policy": "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"
        });
        next();
    });
    app.get(/^\/html\/([\w-]+)\.html?$/, (req, res, next) => {
        const page = req.params[0];
        if (Object.hasOwn(oldPages, page)) return res.redirect("/login#" + oldPages[page]);
        const category = oldCategories[page.replace(/-(pd|cl)$/, "")];
        if (typeof category === "string") {
            const view = page.endsWith("-pd") ? "nuevo" : "menu";
            return res.redirect(`/login#${view}/${encodeURIComponent(category)}`);
        }
        next();
    });
    app.get("/", (req, res) => res.sendFile(path.join(publicDir, "landing", "index.html")));
    app.get("/login", (req, res) => res.sendFile(path.join(publicDir, "index.html")));
    app.use(express.static(publicDir));

    const router = express.Router();
    router.use((req, res, next) => RequestContext.create(orm.em, next));
    const auth = createAuth(db, config, orm.em);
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
    registerManagement(router, db, orm.em);
    app.locals.closeStreams = require("./features/orders/events").registerEvents(router);
    registerCatalog(router, db, orm.em);
    registerBranding(router, db);
    const protect = [limitAttempts(15, tenMinutes), auth.requirePin];
    registerCash(router, db, orm.em, protect, config.jwtSecret);
    registerAudit(router, db);
    registerOrders(router, db, protect);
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
