const { EntitySchema } = require("@mikro-orm/core");

const User = new EntitySchema({
    name: "User", tableName: "usuarios",
    properties: {
        id: { type: "number", primary: true },
        nombre: { type: "string" },
        apellido: { type: "string" },
        usuario: { type: "string", unique: true },
        contraseña: { type: "string", fieldName: "contraseña", hidden: true },
        perfil: { type: "string" },
        rol: { type: "string" },
        restaurante_id: { type: "number", nullable: true },
        temporal: { type: "number" },
        version: { type: "number" }
    }
});
module.exports = { User };
