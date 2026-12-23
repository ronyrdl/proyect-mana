class HttpError extends Error {
    constructor(status, message) {
        super(message);
        this.status = status;
    }
}

function handleError(error, req, res, next) {
    if (res.headersSent) return next(error);
    if (error instanceof HttpError) {
        return res.status(error.status).json({ mensaje: error.message });
    }
    if (error.type === "entity.parse.failed") {
        return res.status(400).json({ mensaje: "El cuerpo de la solicitud debe ser JSON válido." });
    }
    if (error.type === "entity.too.large") {
        return res.status(413).json({ mensaje: "La solicitud supera el tamaño permitido." });
    }
    if (/^SQLITE_(BUSY|LOCKED)/.test(error.code || "")) {
        res.set("Retry-After", "1");
        return res.status(503).json({ mensaje: "La base de datos está ocupada. Intenta de nuevo." });
    }
    if (error.status >= 400 && error.status < 500) {
        return res.status(error.status).json({ mensaje: "La solicitud no se pudo procesar." });
    }
    if (req.log) req.log.error({ type: error.name, code: error.code }, "Unhandled error");
    else console.error(error);
    res.status(500).json({ mensaje: "Ocurrió un error en el servidor." });
}

module.exports = { HttpError, handleError };
