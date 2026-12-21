const { encodePin } = require("./passwords");
const { randomUUID } = require("node:crypto");
const { transaction } = require("./database");
const { HttpError } = require("./http");

function label(value, limit = 100) {
    if (typeof value !== "string" || !value.trim() || value.length > limit)
        throw new HttpError(400, "Revisa los nombres y descripciones del menú.");
    return value.trim();
}

function productFields(product) {
    const title = label(product?.nombre);
    const price = product.precio;
    if (!Number.isFinite(price) || price < .01 || price > 1e8 || Math.round(price * 100) / 100 !== price)
        throw new HttpError(400, "Revisa el precio de " + title);
    return [title, price, product.descripcion ? label(product.descripcion, 500) : ""];
}

function registerCatalog(router, db) {
    const menu = `
        SELECT p.id, p.nombre, p.precio, p.descripcion, c.etiqueta AS categoria,
               c.id AS categoria_id, p.activo AS activa
        FROM productos p JOIN categorias c ON c.id = p.categoria_id WHERE c.restaurante_id = ?
    `;
    const all = db.prepare(menu + " ORDER BY c.id,p.id");
    const byCategory = db.prepare(menu + " AND c.etiqueta = ? COLLATE NOCASE AND p.activo = 1 ORDER BY p.id");
    const categories = db.prepare("SELECT id, etiqueta AS nombre FROM categorias WHERE restaurante_id=? ORDER BY id");
    const addCategory = db.prepare("INSERT INTO categorias(nombre,etiqueta,restaurante_id) VALUES(?,?,?)");
    const addProduct = db.prepare("INSERT INTO productos(nombre,precio,descripcion,categoria_id) VALUES(?,?,?,?)");
    const toggle = db.prepare(`UPDATE productos SET activo=? WHERE id=? AND categoria_id IN
        (SELECT id FROM categorias WHERE restaurante_id=?)`);

    const setPin = db.prepare(`UPDATE restaurantes SET pin_hash=? WHERE id=? AND pin_hash IS NULL
        AND activo=1 AND EXISTS(SELECT 1 FROM usuarios WHERE id=? AND restaurante_id=restaurantes.id AND version=?)`);
    function initializePin(req, hash) {
        if (!setPin.run(hash, req.localId, req.admin.id, req.admin.version).changes)
            throw new HttpError(409, "No se pudo crear el PIN. Actualiza la página para comprobar la configuración.");
    }
    router.post("/menu/inicial", async (req, res) => {
        const groups = req.body?.categorias;
        if (!Array.isArray(groups) || !groups.length) throw new HttpError(400, "Agrega una categoría.");
        if (req.admin.configurado) throw new HttpError(409, "El menú ya está configurado.");
        const hash = await encodePin(req.body.pin);
        transaction(db, () => {
            initializePin(req, hash);
            if (all.get(req.localId)) throw new HttpError(409, "El menú ya está configurado. Actualiza la página.");
            const names = new Set();
            for (const group of groups) {
                const name = label(group?.nombre);
                if (names.has(name.toLowerCase())) throw new HttpError(400, "Hay categorías repetidas.");
                names.add(name.toLowerCase());
                if (!Array.isArray(group.productos) || !group.productos.length)
                    throw new HttpError(400, "Agrega productos a cada categoría.");
                // La columna heredada nombre tiene una restricción global de unicidad.
                const id = addCategory.run(randomUUID(), name, req.localId).lastInsertRowid;
                const products = new Set();
                for (const product of group.productos) {
                    const fields = productFields(product);
                    const key = fields[0].toLowerCase();
                    if (products.has(key)) throw new HttpError(400, "Producto repetido en " + name);
                    products.add(key);
                    addProduct.run(...fields, id);
                }
            }
        });
        res.status(201).json({ mensaje: "Menú guardado." });
    });
    router.use((req,res,next) => {
        if (!req.admin.configurado) throw new HttpError(403, "Configura el menú primero.");
        next();
    });
    router.post("/restaurante/pin", async (req, res) => {
        if (req.admin.pin_configurado) throw new HttpError(409, "El restaurante ya tiene PIN.");
        initializePin(req, await encodePin(req.body?.pin));
        res.status(201).json({ mensaje: "PIN del restaurante guardado." });
    });
    router.get("/menu", (req,res) => res.json(all.all(req.localId)));
    router.get("/menu/:categoria", (req,res) => res.json(byCategory.all(req.localId, req.params.categoria)));
    router.get("/categorias", (req,res) => res.json(categories.all(req.localId)));
    function saveCategory(req, res) {
        const name = label(req.body?.nombre);
        const id = transaction(db, () => {
            const list = categories.all(req.localId);
            const current = list.find(c => c.id === Number(req.params.id));
            if (req.params.id && !current) throw new HttpError(404, "Categoría no encontrada.");
            if (list.some(c => c.id !== current?.id && c.nombre.toLowerCase() === name.toLowerCase()))
                throw new HttpError(409, "Ya existe esa categoría.");
            if (!current) return addCategory.run(randomUUID(), name, req.localId).lastInsertRowid;
            db.prepare("UPDATE categorias SET etiqueta=? WHERE id=? AND restaurante_id=?")
                .run(name, current.id, req.localId);
            return current.id;
        });
        res.status(req.params.id ? 200 : 201).json({ id, mensaje: "Categoría guardada." });
    }
    function saveProduct(req, res) {
        const fields = productFields(req.body);
        const id = transaction(db, () => {
            const current = req.params.id && db.prepare(`SELECT p.id,p.categoria_id FROM productos p
                JOIN categorias c ON p.categoria_id=c.id WHERE p.id=? AND c.restaurante_id=?`)
                .get(req.params.id, req.localId);
            if (req.params.id && !current) throw new HttpError(404, "Producto no encontrado.");
            const category = current?.categoria_id ?? req.body.categoria_id;
            if (!categories.all(req.localId).some(c => c.id === category))
                throw new HttpError(404, "Categoría no encontrada.");
            const others = db.prepare("SELECT id,nombre FROM productos WHERE categoria_id=?").all(category);
            if (others.some(p => p.id !== current?.id && p.nombre.toLowerCase() === fields[0].toLowerCase()))
                throw new HttpError(409, "Ese producto ya existe en la categoría.");
            if (!current) return addProduct.run(...fields, category).lastInsertRowid;
            db.prepare("UPDATE productos SET nombre=?,precio=?,descripcion=? WHERE id=? AND categoria_id=?")
                .run(...fields, current.id, category);
            return current.id;
        });
        res.status(req.params.id ? 200 : 201).json({ id, mensaje: "Producto guardado." });
    }
    router.post("/categorias", saveCategory);
    router.put("/categorias/:id", saveCategory);
    router.post("/productos", saveProduct);
    router.put("/productos/:id", saveProduct);
    router.put("/productos/:id/estado", (req,res) => {
        const id = Number(req.params.id);
        const active = req.body?.activo;
        if (!Number.isSafeInteger(id) || id < 1 || ![0,1].includes(active)) throw new HttpError(400, "Estado o producto inválido.");
        if (!toggle.run(active, id, req.localId).changes) throw new HttpError(404, "Producto no encontrado.");
        res.json({ mensaje: active ? "Producto habilitado." : "Producto deshabilitado." });
    });
}
module.exports = { registerCatalog };
