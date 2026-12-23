const { HttpError } = require("../http");

function limitAttempts(max, interval) {
    const entries = new Map();
    return (req, res, next) => {
        const now = Date.now();
        for (const [key, entry] of entries) {
            if (entry.ends > now) break;
            entries.delete(key);
        }
        const key = req.ip;
        const entry = entries.get(key) || { count: 0, ends: now + interval };
        if (entry.count >= max || (entries.size >= 10_000 && !entries.has(key))) {
            res.set("Retry-After", String(Math.ceil((entry.ends - now) / 1000)));
            return next(new HttpError(429, "Demasiados intentos. Intenta de nuevo en unos minutos."));
        }
        entry.count++;
        entries.set(key, entry);
        next();
    };
}

module.exports = { limitAttempts };
