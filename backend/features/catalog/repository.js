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

function prepareStatements(db) {
    return {
        existing: db.prepare("SELECT 1 FROM productos p JOIN categorias c ON c.id=p.categoria_id WHERE c.restaurante_id=? LIMIT 1"),
        categories: db.prepare("SELECT id, etiqueta AS nombre FROM categorias WHERE restaurante_id=? ORDER BY id"),
        addCategory: db.prepare("INSERT INTO categorias(nombre,etiqueta,restaurante_id) VALUES(?,?,?)"),
        addProduct: db.prepare("INSERT INTO productos(nombre,precio,descripcion,categoria_id) VALUES(?,?,?,?)"),
        toggle: db.prepare(`UPDATE productos SET activo=? WHERE id=? AND id NOT IN (SELECT producto_id FROM promociones) AND categoria_id IN
        (SELECT id FROM categorias WHERE restaurante_id=?)`),
        setPin: db.prepare(`UPDATE restaurantes SET pin_hash=? WHERE id=? AND pin_hash IS NULL
        AND activo=1 AND EXISTS(SELECT 1 FROM usuarios WHERE id=? AND restaurante_id=restaurantes.id AND version=?)`),
        rename: db.prepare("UPDATE categorias SET etiqueta=? WHERE id=? AND restaurante_id=?"),
        findProduct: db.prepare(`SELECT p.id,p.categoria_id FROM productos p
                JOIN categorias c ON p.categoria_id=c.id WHERE p.id=? AND c.restaurante_id=? AND p.id NOT IN (SELECT producto_id FROM promociones)`),
        names: db.prepare("SELECT id,nombre FROM productos WHERE categoria_id=?"),
        editProduct: db.prepare("UPDATE productos SET nombre=?,precio=?,descripcion=? WHERE id=? AND categoria_id=?")
    };
}
module.exports = { menu, categories, prepareStatements };
