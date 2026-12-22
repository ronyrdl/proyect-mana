const { transaction } = require("../../infrastructure/database");
const { HttpError } = require("../../shared/http");
const { Shift } = require("./schema");
const { current, requireShift, summary } = require("./repository");

function amount(value, min = 0) {
    if (!Number.isSafeInteger(value) || value < min || value > 999999999999)
        throw new HttpError(400, "Revisa el importe.");
    return value;
}

function note(value) {
    if (typeof value !== "string" || value.trim().length > 300)
        throw new HttpError(400, "El texto admite hasta 300 caracteres.");
    return value.trim();
}

function registerCash(router, db, em, protect, secret) {
    const revision = s => require("node:crypto").createHmac("sha256", secret)
        .update(JSON.stringify(["caja", s.id, s.esperado, s.transferencia, s.gastos, s.pedidos, s.eliminados]))
        .digest("hex");
    router.get("/caja", (req, res) => {
        const actual = transaction(db, () => summary(db, current(db, req.localId)), "DEFERRED");
        if (actual && req.admin.rol === "empleado")
            return res.json({ actual: { id: actual.id, apertura: actual.apertura, revision: revision(actual) } });
        res.json({ actual });
    });
    router.get("/caja/historial", async (req, res) => {
        const rows = await em.find(Shift, { restaurante_id: req.localId, cierre: { $ne: null } },
            { orderBy: { id: "desc" } });
        res.json(rows);
    });
    router.get("/caja/historial/:id", (req, res) => {
        const row = db.prepare("SELECT * FROM cajas WHERE restaurante_id=? AND id=? AND cierre IS NOT NULL")
            .get(req.localId, req.params.id);
        if (!row) throw new HttpError(404, "Cierre no encontrado.");
        res.json(summary(db, row));
    });
    router.post("/caja/abrir", (req, res) => {
        const base = amount(req.body?.base);
        const id = transaction(db, () => {
            if (current(db, req.localId)) throw new HttpError(409, "Ya hay una caja abierta.");
            return db.prepare("INSERT INTO cajas(restaurante_id,abre,base) VALUES(?,?,?)")
                .run(req.localId, req.admin.usuario, base).lastInsertRowid;
        });
        res.status(201).json({ id, mensaje: "Caja abierta." });
    });
    router.post("/caja/:id/gastos", (req, res) => {
        const valor = amount(req.body?.valor, 1);
        const concepto = note(req.body?.concepto);
        const key = req.get("Idempotency-Key");
        if (!concepto || !key || !/^[\w.-]{1,100}$/.test(key)) throw new HttpError(400, "Falta el concepto o la clave del gasto.");
        const created = transaction(db, () => {
            const shift = requireShift(db, req.localId, Number(req.params.id));
            const previous = db.prepare("SELECT * FROM gastos_caja WHERE caja_id=? AND clave=?").get(shift.id, key);
            if (previous) {
                if (previous.valor !== valor || previous.concepto !== concepto || previous.usuario !== req.admin.usuario)
                    throw new HttpError(409, "La clave corresponde a otro gasto.");
                return false;
            }
            db.prepare("INSERT INTO gastos_caja(caja_id,valor,concepto,usuario,clave) VALUES(?,?,?,?,?)")
                .run(shift.id, valor, concepto, req.admin.usuario, key);
            return true;
        });
        res.status(created ? 201 : 200).json({ mensaje: "Gasto registrado." });
    });
    router.post("/caja/:id/cerrar", ...protect, (req, res) => {
        const contado = amount(req.body.contado);
        const observacion = note(req.body.observacion ?? "");
        const id = Number(req.params.id);
        transaction(db, () => {
            const shift = summary(db, requireShift(db, req.localId, id));
            const blind = req.admin.rol === "empleado";
            if (blind ? req.body.revision !== revision(shift) : ["esperado","transferencia","pedidos","gastos","eliminados"].some(k => req.body[k] !== shift[k]))
                throw new HttpError(409, "La caja cambió. Revisa el resumen antes de cerrar.");
            if (!blind && contado !== shift.esperado && !observacion)
                throw new HttpError(400, "Explica el faltante o sobrante.");
            db.prepare(`UPDATE cajas SET cierre=CURRENT_TIMESTAMP,cierra=?,contado=?,esperado=?,
                efectivo=?,transferencia=?,gastos=?,pedidos=?,observacion=? WHERE id=? AND restaurante_id=? AND cierre IS NULL`)
                .run(req.admin.usuario, contado, shift.esperado, shift.efectivo, shift.transferencia,
                    shift.gastos, shift.pedidos, observacion, id, req.localId);
        });
        res.json({ id, mensaje: "Caja cerrada." });
    });
}

module.exports = { registerCash };
