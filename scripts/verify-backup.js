// Verifica una copia gzip de SQLite en un directorio temporal sin abrir la base activa.
const { createReadStream, createWriteStream } = require("node:fs");
const { mkdtemp, rm } = require("node:fs/promises");
const { join } = require("node:path");
const { tmpdir } = require("node:os");
const { pipeline } = require("node:stream/promises");
const { createGunzip } = require("node:zlib");
const { DatabaseSync } = require("node:sqlite");

async function verifyBackup(path) {
    if (!path) throw new Error("Indica el archivo .db.gz o usa - para leer de la entrada estándar.");
    const directory = await mkdtemp(join(tmpdir(), "moke-check-"));
    let db;
    try {
        const copy = join(directory, "backup.db");
        await pipeline(path === "-" ? process.stdin : createReadStream(path),
            createGunzip(), createWriteStream(copy, { mode: 0o600, flags: "wx" }));
        db = new DatabaseSync(copy, { readOnly: true });
        db.exec("PRAGMA trusted_schema=OFF");
        if (db.prepare("PRAGMA integrity_check").get().integrity_check !== "ok" ||
            db.prepare("PRAGMA foreign_key_check").get()) throw new Error("La copia no superó la revisión de integridad.");
        return db.prepare(`SELECT (SELECT count(*) FROM restaurantes) AS restaurantes,
            (SELECT count(*) FROM ordenes) AS pedidos, (SELECT count(*) FROM cajas) AS turnos`).get();
    } finally {
        db?.close();
        await rm(directory, { recursive: true, force: true });
    }
}
if (require.main === module) verifyBackup(process.argv[2]).then(console.log).catch(error => {
    console.error(error.message);
    process.exitCode = 1;
});
module.exports = { verifyBackup };
