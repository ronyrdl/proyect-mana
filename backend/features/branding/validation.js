const { HttpError } = require("../../shared/http");

function validate(data) {
    const limits = { nombre: 100, nit: 30, direccion: 160, telefono: 40, redes: 120, mensaje: 220 };
    const settings = {};
    for (const [key, max] of Object.entries(limits)) {
        const value = data?.[key] ?? "";
        if (typeof value !== "string" || value.length > max)
            throw new HttpError(400, "Revisa el campo " + key + ".");
        settings[key] = value.trim();
    }
    const { tema, color, papel, logo = "" } = data || {};
    if (!settings.nombre || !["claro", "oscuro"].includes(tema) || ![58, 80].includes(papel)
        || typeof color !== "string" || !/^#[a-f0-9]{6}$/i.test(color))
        throw new HttpError(400, "Revisa el nombre, tema, color y ancho de impresión.");
    if (typeof logo !== "string" || logo.length > 400000)
        throw new HttpError(400, "El logo es demasiado grande.");
    if (logo) {
        const png = Buffer.from(logo.slice(22), "base64");
        if (!/^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(logo) || png.length < 57 ||
            png.subarray(0, 16).toString("hex") !== "89504e470d0a1a0a0000000d49484452" ||
            ![png.readUInt32BE(16), png.readUInt32BE(20)].every(n => n > 0 && n <= 256) ||
            png.subarray(-12).toString("hex") !== "0000000049454e44ae426082")
            throw new HttpError(400, "Logo PNG inválido.");
    }
    return { ...settings, tema, color, papel, logo };
}

module.exports = { validate };
