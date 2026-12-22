const { Category, Product } = require("./entities");

async function menu(em, restaurante_id, category) {
    const query = em.createQueryBuilder(Product, "p")
        .joinAndSelect("p.categoria", "c")
        .where({ "c.restaurante_id": restaurante_id })
        .orderBy({ "c.id": "asc", "p.id": "asc" });
    if (category !== undefined) {
        query.andWhere("c.etiqueta = ? COLLATE NOCASE", [category]).andWhere({ activo: 1 });
    }
    const products = await query.getResultList();
    return products.map(({ id, nombre, precio, descripcion, categoria, activo }) => ({
        id, nombre, precio, descripcion, categoria: categoria.etiqueta,
        categoria_id: categoria.id, activa: activo
    }));
}

async function categories(em, restaurante_id) {
    const rows = await em.find(Category, { restaurante_id }, {
        fields: ["id", "etiqueta"], orderBy: { id: "asc" }
    });
    return rows.map(({ id, etiqueta }) => ({ id, nombre: etiqueta }));
}

module.exports = { menu, categories };
