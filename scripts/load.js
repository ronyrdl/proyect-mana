// Solo sirve una aplicación efímera local. No acepta URL, tokens ni bases externas.
const { mkdtempSync, rmSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const { randomBytes, scryptSync } = require("node:crypto");
const { createServer } = require("node:http");
const { once } = require("node:events");
const assert = require("node:assert/strict");
const { openDatabase, transaction } = require("../backend/infrastructure/database");
const { createApp } = require("../backend/app");

async function main() {
    const dir = mkdtempSync(join(tmpdir(), "moke-benchmark-"));
    const config = { dbPath: join(dir, "test.db"), jwtSecret: randomBytes(32).toString("hex") };
    let storage, server;
    try {
        storage = await openDatabase(config);
        const { db } = storage;
        const password = randomBytes(16).toString("hex");
        const salt = randomBytes(16).toString("hex");
        const hash = "scrypt$" + salt + "$" + scryptSync(password, salt, 64).toString("hex");
        const locals = 5, history = 2000, concurrency = 10;
        const order = db.prepare(`INSERT INTO ordenes(numero_pedido,restaurante_id,tipo,mesa,estado_pago,
            metodo_transferencia,fecha,fecha_pago) VALUES (?,?,'mesa',1,'pagado',0,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)`);
        const line = db.prepare("INSERT INTO orden_items(numero_pedido,producto_id,precio,cantidad,producto_nombre,categoria_nombre) VALUES(?,?,10000,1,?,'Comida')");
        transaction(db, () => {
            for (let id = 1; id <= locals; id++) {
                const name = "demo" + id;
                db.prepare("INSERT INTO restaurantes(id,nombre) VALUES(?,?)").run(id, name);
                db.prepare("INSERT INTO usuarios(nombre,apellido,usuario,contraseña,restaurante_id) VALUES(?,'',?,?,?)").run(name, name, hash, id);
                db.prepare("INSERT INTO categorias(id,nombre,etiqueta,restaurante_id) VALUES(?,?,?,?)").run(id,name,name,id);
                db.prepare("INSERT INTO productos(id,nombre,precio,categoria_id) VALUES(?,?,10000,?)").run(id,name,id);
                db.prepare("INSERT INTO cajas(restaurante_id,abre,base) VALUES(?,?,0)").run(id, name);
                for (let n = 1; n <= history; n++) {
                    const number = (id - 1) * history + n;
                    order.run(number,id);
                    line.run(number,id,name);
                }
            }
            db.prepare("UPDATE secuencia_pedidos SET ultimo=?").run(locals * history);
        });
        server = createServer(createApp(storage, config));
        server.listen(0, "127.0.0.1");
        await once(server, "listening");
        const url = "http://127.0.0.1:" + server.address().port + "/api/v1";
        const tokens = [];
        async function call(id, path, body, key) {
            const headers = { "Content-Type": "application/json" };
            if (tokens[id]) headers.Authorization = "Bearer " + tokens[id];
            if (key) headers["Idempotency-Key"] = key;
            const response = await fetch(url + path, { method: body ? "POST" : "GET", headers, body: JSON.stringify(body) });
            const text = await response.text();
            assert.ok(response.ok, path + " " + response.status + " " + text.slice(0, 100));
            return { data: JSON.parse(text), bytes: Buffer.byteLength(text) };
        }
        for (let id = 1; id <= locals; id++)
            tokens[id] = (await call(id, "/login", { usuario: "demo" + id, contraseña: password })).data.token;
        for (const path of ["/pedidos/resumen", "/pedidos/lista"]) {
            const times = [];
            let bytes;
            for (let i = 0; i < 8; i++) {
                const start = performance.now();
                const result = await call(1,path);
                times.push(performance.now() - start);
                bytes = result.bytes;
                assert.equal((result.data.data || result.data).length, path.endsWith("lista") ? 30 : history);
            }
            console.log({ path, bytes, medianMs: times.sort((a,b) => a-b)[4].toFixed(1) });
        }
        const times = [];
        await Promise.all(Array.from({ length: concurrency }, async (_, worker) => {
            const id = worker % locals + 1;
            for (let n = 0; n < 20; n++) {
                const start = performance.now();
                if (n % 5 === 0) {
                    const key = "test-" + n;
                    const result = await call(id, "/pedidos", { tipo:"mesa", mesa: n+1, items:[{ producto_id:id, cantidad:1 }] }, key);
                    assert.equal(result.data.total, 10000);
                } else {
                    const result = await call(id, "/pedidos/lista");
                    assert.ok(result.data.data.every(o => o.items[0].producto === "demo"+id));
                }
                times.push(performance.now() - start);
            }
        }));
        assert.equal(db.prepare("SELECT count(*) n FROM ordenes WHERE estado_pago='abierto'").get().n, locals * 4);
        console.log({ locals, history, concurrency, requests: times.length, p95ms: times.sort((a,b)=>a-b)[Math.ceil(times.length*.95)-1].toFixed(1) });
    } finally {
        server?.close();
        server?.closeAllConnections();
        await storage?.orm.close(true);
        rmSync(dir, { recursive:true, force:true });
    }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
