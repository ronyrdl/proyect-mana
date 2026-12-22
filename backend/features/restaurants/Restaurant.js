const { EntitySchema } = require("@mikro-orm/core");

const Restaurant = new EntitySchema({
    name: "Restaurant", tableName: "restaurantes",
    properties: {
        id: { type: "number", primary: true },
        nombre: { type: "string", unique: true },
        activo: { type: "number" },
        pin_hash: { type: "string", hidden: true, nullable: true }
    }
});
module.exports = { Restaurant };
