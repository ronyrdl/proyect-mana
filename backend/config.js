const path = require("node:path");
const { randomBytes } = require("node:crypto");

const root = path.join(__dirname, "..");

function readConfig(env = process.env) {
    const production = env.NODE_ENV === "production";
    if (production && (!env.MANA_DB_PATH || !env.JWT_SECRET || env.JWT_SECRET.length < 32)) {
        throw new Error("Configura MANA_DB_PATH y JWT_SECRET (mínimo 32 caracteres).");
    }
    const port = Number(env.PORT ?? 3000);
    if (!Number.isInteger(port) || port < 0 || port > 65535) {
        throw new Error("PORT debe ser un puerto válido.");
    }

    return {
        port,
        monitor: production || env.MOKE_METRICS === "1",
        behindCaddy: env.MOKE_BEHIND_CADDY === "1",
        bootstrap: env.MOKE_SUPER_USER || env.MOKE_SUPER_PASSWORD ? { user: env.MOKE_SUPER_USER, password: env.MOKE_SUPER_PASSWORD } : null,
        host: env.HOST || "0.0.0.0",
        dbPath: path.resolve(env.MANA_DB_PATH || path.join(root, ".data", "mana.db")),
        seedPath: !production && !env.MANA_DB_PATH ? path.join(root, "mana.db") : null,
        jwtSecret: env.JWT_SECRET || randomBytes(32).toString("hex")
    };
}

module.exports = { readConfig };
