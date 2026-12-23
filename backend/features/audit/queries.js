const { positiveId, validate, z } = require("../../shared/validation");
const filters = z.object({
    user: z.string().max(100).optional(),
    date: z.iso.date().optional(),
    before: positiveId.optional(),
    limit: positiveId.pipe(z.number().max(100)).optional()
});

function auditReport(db, local, query) {
    const { user, date, before, limit } = validate(filters, query);
    const args = [local];
    let where = "restaurante_id=?";
    if (user) { where += " AND usuario=?"; args.push(user); }
    if (date) {
        where += " AND fecha>=datetime(?, '+5 hours') AND fecha<datetime(?, '+29 hours')";
        args.push(date, date);
    }
    const summary = limit && db.prepare(`SELECT count(*) AS count, COALESCE(sum(total_centavos),0) AS total
        FROM pedidos_eliminados WHERE ${where}`).get(...args);
    if (before) { where += " AND id<?"; args.push(before); }
    const sql = `SELECT * FROM pedidos_eliminados WHERE ${where} ORDER BY ${limit ? "id DESC LIMIT ?" : "fecha DESC,id DESC"}`;
    if (limit) args.push(limit + 1);
    const raw = db.prepare(sql).all(...args);
    const more = limit && raw.length > limit;
    if (more) raw.pop();
    const rows = raw.map(({ detalle, ...row }) => ({ ...row, ...JSON.parse(detalle) }));
    if (!limit) return rows;
    const users = db.prepare("SELECT DISTINCT usuario FROM pedidos_eliminados WHERE restaurante_id=? ORDER BY usuario")
        .all(local).map(row => row.usuario);
    return { rows, ...summary, users, next: more ? rows.at(-1).id : null };
}
module.exports = { auditReport };
