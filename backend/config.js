const path = require("node:path");
const { randomBytes } = require("node:crypto");

const root = path.join(__dirname, "..");

function readConfig(env = process.env) {
    const production = env.NODE_ENV === "production";
    if (production && (!env.MANA_DB_PATH || !env.JWT_SECRET || env.JWT_SECRET.length < 32 ||
        !/^\d{4,12}$/.test(env.DELETE_PIN || "") || env.DELETE_PIN === "1234")) {
        throw new Error("Configura MANA_DB_PATH, JWT_SECRET (mínimo 32 caracteres) y DELETE_PIN (4 a 12 dígitos, distinto de 1234).");
    }
    const port = Number(env.PORT ?? 3000);
    if (!Number.isInteger(port) || port < 0 || port > 65535) {
        throw new Error("PORT debe ser un puerto válido.");
    }

    return {
        port,
        bootstrap: env.MOKE_SUPER_USER || env.MOKE_SUPER_PASSWORD ? { user: env.MOKE_SUPER_USER, password: env.MOKE_SUPER_PASSWORD } : null,
        host: env.HOST || "0.0.0.0",
        dbPath: path.resolve(env.MANA_DB_PATH || path.join(root, ".data", "mana.db")),
        seedPath: !production && !env.MANA_DB_PATH ? path.join(root, "mana.db") : null,
        jwtSecret: env.JWT_SECRET || randomBytes(32).toString("hex"),
        deletePin: env.DELETE_PIN || "1234"
    };
}

module.exports = { readConfig };
