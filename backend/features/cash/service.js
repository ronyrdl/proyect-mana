const { transaction } = require("../../infrastructure/database");
const { z, validate } = require("../../shared/validation");
const { HttpError } = require("../../shared/http");
const { Shift } = require("./schema");
const { prepareStatements, current, requireShift, summary } = require("./repository");

const cents = z.int().min(0).max(999999999999);
const comment = z.string().trim().max(300);
const amount = (value, min = 0) => validate(cents.min(min), value, "Revisa el importe.");
const note = value => validate(comment, value, "El texto admite hasta 300 caracteres.");

function createService(db, em, secret) {
    const queries = prepareStatements(db);
    const revision = s => require("node:crypto").createHmac("sha256", secret)
        .update(JSON.stringify(["caja", s.id, s.esperado, s.transferencia, s.gastos, s.pedidos, s.eliminados]))
        .digest("hex");
    function currentShift({ localId, admin, query }) {
        if (query.status === "1") {
            const shift = current(db, localId);
            return { actual: shift ? { id: shift.id } : null };
        }
        const actual = transaction(db, () => summary(db, current(db, localId)), "DEFERRED");
        if (actual && admin.rol === "empleado")
            return { actual: { id: actual.id, apertura: actual.apertura, revision: revision(actual) } };
        return { actual };
    }
    async function history(localId, { before, limit }) {
        const rows = await em.find(Shift, {
            restaurante_id: localId, cierre: { $ne: null }, ...(before && { id: { $lt: before } })
        }, { orderBy: { id: "desc" }, ...(limit && { limit: limit + 1 }) });
        if (!limit) return rows;
        const more = rows.length > limit;
        if (more) rows.pop();
        return { rows, next: more ? rows.at(-1).id : null };
    }
    function detail({ localId, params }) {
        const row = queries.closed
            .get(localId, params.id);
        if (!row) throw new HttpError(404, "Cierre no encontrado.");
        return summary(db, row);
    }
    function open({ localId, admin, body }) {
        const base = amount(body?.base);
        const id = transaction(db, () => {
            if (current(db, localId)) throw new HttpError(409, "Ya hay una caja abierta.");
            return queries.open
                .run(localId, admin.usuario, base).lastInsertRowid;
        });
        return { id, mensaje: "Caja abierta." };
    }
    function expense({ localId, admin, params, body, key }) {
        const valor = amount(body?.valor, 1);
        const concepto = note(body?.concepto);
        if (!concepto || !key || !/^[\w.-]{1,100}$/.test(key)) throw new HttpError(400, "Falta el concepto o la clave del gasto.");
        const created = transaction(db, () => {
            const shift = requireShift(db, localId, Number(params.id));
            const previous = queries.previous.get(shift.id, key);
            if (previous) {
                if (previous.valor !== valor || previous.concepto !== concepto || previous.usuario !== admin.usuario)
                    throw new HttpError(409, "La clave corresponde a otro gasto.");
                return false;
            }
            queries.addExpense
                .run(shift.id, valor, concepto, admin.usuario, key);
            return true;
        });
        return created;
    }
    function close({ localId, admin, params, body }) {
        const contado = amount(body.contado);
        const observacion = note(body.observacion ?? "");
        const id = Number(params.id);
        transaction(db, () => {
            const shift = summary(db, requireShift(db, localId, id));
            const blind = admin.rol === "empleado";
            if (blind ? body.revision !== revision(shift) : ["esperado","transferencia","pedidos","gastos","eliminados"].some(k => body[k] !== shift[k]))
                throw new HttpError(409, "La caja cambió. Revisa el resumen antes de cerrar.");
            queries.close
                .run(admin.usuario, contado, shift.esperado, shift.efectivo, shift.transferencia,
                    shift.gastos, shift.pedidos, observacion, id, localId);
        });
        return { id, mensaje: "Caja cerrada." };
    }
    return { currentShift, history, detail, open, expense, close };
}

module.exports = { createService };
