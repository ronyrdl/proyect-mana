const { EntitySchema } = require("@mikro-orm/core");

const Category = new EntitySchema({
    name: "Category", tableName: "categorias",
    properties: {
        id: { type: "number", primary: true },
        nombre: { type: "string", unique: true },
        etiqueta: { type: "string" },
        activa: { type: "number" },
        restaurante_id: { type: "number" }
    }
});

const Product = new EntitySchema({
    name: "Product", tableName: "productos",
    properties: {
        id: { type: "number", primary: true },
        nombre: { type: "string" },
        precio: { type: "number", columnType: "real" },
        descripcion: { type: "string", nullable: true },
        activo: { type: "number" },
        categoria: { kind: "m:1", entity: () => Category, fieldName: "categoria_id" }
    }
});
module.exports = { Category, Product };
