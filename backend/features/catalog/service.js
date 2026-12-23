const repository = require("./repository");
const { encodePin } = require("../../shared/security/passwords");
const { randomUUID } = require("node:crypto");
const { transaction } = require("../../infrastructure/database");
const { HttpError } = require("../../shared/http");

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

function createService(db) {
    const queries = repository.prepareStatements(db);

    function initializePin(context, hash) {
        if (!queries.setPin.run(hash, context.localId, context.admin.id, context.admin.version).changes)
            throw new HttpError(409, "No se pudo crear el PIN. Actualiza la página para comprobar la configuración.");
    }
    async function initialize(context) {
        const groups = context.body?.categorias;
        if (!Array.isArray(groups) || !groups.length) throw new HttpError(400, "Agrega una categoría.");
        if (context.admin.configurado) throw new HttpError(409, "El menú ya está configurado.");
        const hash = await encodePin(context.body.pin);
        transaction(db, () => {
            initializePin(context, hash);
            if (queries.existing.get(context.localId)) throw new HttpError(409, "El menú ya está configurado. Actualiza la página.");
            const names = new Set();
            for (const group of groups) {
                const name = label(group?.nombre);
                if (names.has(name.toLowerCase())) throw new HttpError(400, "Hay categorías repetidas.");
                names.add(name.toLowerCase());
                if (!Array.isArray(group.productos) || !group.productos.length)
                    throw new HttpError(400, "Agrega productos a cada categoría.");
                // La columna heredada nombre tiene una restricción global de unicidad.
                const id = queries.addCategory.run(randomUUID(), name, context.localId).lastInsertRowid;
                const products = new Set();
                for (const product of group.productos) {
                    const fields = productFields(product);
                    const key = fields[0].toLowerCase();
                    if (products.has(key)) throw new HttpError(400, "Producto repetido en " + name);
                    products.add(key);
                    queries.addProduct.run(...fields, id);
                }
            }
        });
    }
    function saveCategory(context) {
        const name = label(context.body?.nombre);
        const id = transaction(db, () => {
            const list = queries.categories.all(context.localId);
            const current = list.find(c => c.id === Number(context.params.id));
            if (context.params.id && !current) throw new HttpError(404, "Categoría no encontrada.");
            if (list.some(c => c.id !== current?.id && c.nombre.toLowerCase() === name.toLowerCase()))
                throw new HttpError(409, "Ya existe esa categoría.");
            if (!current) return queries.addCategory.run(randomUUID(), name, context.localId).lastInsertRowid;
            queries.rename
                .run(name, current.id, context.localId);
            return current.id;
        });
        return { id, mensaje: "Categoría guardada." };
    }
    function saveProduct(context) {
        const fields = productFields(context.body);
        const id = transaction(db, () => {
            const current = context.params.id && queries.findProduct
                .get(context.params.id, context.localId);
            if (context.params.id && !current) throw new HttpError(404, "Producto no encontrado.");
            const category = current?.categoria_id ?? context.body.categoria_id;
            if (!queries.categories.all(context.localId).some(c => c.id === category))
                throw new HttpError(404, "Categoría no encontrada.");
            const others = queries.names.all(category);
            if (others.some(p => p.id !== current?.id && p.nombre.toLowerCase() === fields[0].toLowerCase()))
                throw new HttpError(409, "Ese producto ya existe en la categoría.");
            if (!current) return queries.addProduct.run(...fields, category).lastInsertRowid;
            queries.editProduct
                .run(...fields, current.id, category);
            return current.id;
        });
        return { id, mensaje: "Producto guardado." };
    }
    function setActive(context) {
        const id = Number(context.params.id);
        const active = context.body?.activo;
        if (!Number.isSafeInteger(id) || id < 1 || ![0,1].includes(active)) throw new HttpError(400, "Estado o producto inválido.");
        if (!queries.toggle.run(active, id, context.localId).changes) throw new HttpError(404, "Producto no encontrado.");
        return { mensaje: active ? "Producto habilitado." : "Producto deshabilitado." };
    }
    return { initialize, initializePin, saveCategory, saveProduct, setActive };
}
module.exports = { createService };
