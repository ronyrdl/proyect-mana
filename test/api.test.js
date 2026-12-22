const assert = require("node:assert/strict");
const { mkdtempSync, rmSync } = require("node:fs");
const { tmpdir } = require("node:os");
const path = require("node:path");
const { createServer } = require("node:http");
const { Duplex } = require("node:stream");
const { test } = require("node:test");
const { openDatabase } = require("../backend/infrastructure/database");
const { createApp } = require("../backend/app");

async function setup(t, bootstrap, behindCaddy = false) {
    const folder = mkdtempSync(path.join(tmpdir(), "mana-api-"));
    const config = {
        bootstrap,
        behindCaddy,
        dbPath: path.join(folder, "manejo.db"),
        seedPath: path.join(__dirname, "..", "mana.db"),
        jwtSecret: "clave-temporal-de-pruebas-express-mana",
    };
    const { db, orm } = await openDatabase(config);
    t.after(async () => {
        await orm.close(true);
        rmSync(folder, { recursive: true, force: true });
    });
    const server = createServer(createApp({ db, orm }, config));
    let token;
    function request(url, { method = "GET", body, key, forwarded } = {}) {
        const payload = body === undefined ? "" : JSON.stringify(body);
        const headers = ["Host: localhost", "Connection: close", `Content-Length: ${Buffer.byteLength(payload)}`];
        if (token) headers.push("Authorization: Bearer " + token);
        if (key) headers.push("Idempotency-Key: " + key);
        if (forwarded) headers.push("X-Forwarded-For: " + forwarded);
        if (body !== undefined) headers.push("Content-Type: application/json");
        return new Promise((resolve, reject) => {
            const chunks = [];
            // Use Node's HTTP parser and Express without binding a TCP port.
            const socket = new Duplex({
                read() {},
                write(chunk, encoding, done) { chunks.push(Buffer.from(chunk)); done(); },
                final(done) {
                    const raw = Buffer.concat(chunks).toString();
                    const separator = raw.indexOf("\r\n\r\n");
                    const head = raw.slice(0, separator);
                    const content = raw.slice(separator + 4);
                    try {
                        resolve({
                            status: Number(head.split(" ")[1]),
                            headers: head,
                            data: head.includes("Content-Type: application/json") ? JSON.parse(content) : content
                        });
                        done();
                    } catch (error) {
                        done(error);
                    }
                }
            });
            socket.on("error", reject);
            socket.remoteAddress = "127.0.0.1";
            server.emit("connection", socket);
            socket.push(Buffer.from(`${method} ${url} HTTP/1.1\r\n${headers.join("\r\n")}\r\n\r\n${payload}`));
        });
    }

    return { config, db, request, setToken: value => { token = value; } };
}

test("mantiene el catálogo, registra pedidos completos y protege el historial", async t => {
    const { config, db, request, setToken } = await setup(t);
    assert.equal((await request("/api/v1/health")).status, 200);
    assert.equal((await request("/api/v1/pedidos")).status, 401);
    assert.equal((await request("/api/v1/login", { method: "POST", body: { usuario: "ronaldo", contraseña: "incorrecta" } })).status, 401);
    const login = await request("/api/v1/login", { method: "POST", body: { usuario: "ronaldo", contraseña: "mana123" } });
    assert.equal(login.status, 200);
    assert.equal(Object.hasOwn(login.data.admin, "contraseña"), false);
    assert.match(db.prepare("SELECT contraseña FROM usuarios WHERE usuario = 'ronaldo'").get().contraseña, /^scrypt\$/);
    setToken(login.data.token);

    const setupPin = pin => request("/api/v1/restaurante/pin", { method: "POST", body: { pin } });
    assert.equal(login.data.admin.pin_configurado, 0);
    assert.equal((await request("/pedidos/eliminar_todos", { method: "DELETE", body: { pin: "1234" } })).status, 403);
    assert.equal((await setupPin("1234")).status, 400);
    const results = await Promise.all([setupPin("048239"), setupPin("048239")]);
    assert.deepEqual(results.map(r => r.status).sort(), [201, 409]);
    assert.equal((await setupPin("123456")).status, 409);
    assert.equal((await request("/verificar")).data.admin.pin_configurado, 1);
    assert.match(db.prepare("SELECT pin_hash FROM restaurantes WHERE id=1").get().pin_hash, /^scrypt\$/);
    const initial = await request("/api/v1/pedidos/resumen");
    const todayBefore = (await request("/api/v1/estadisticas_dia")).data;
    assert.ok(initial.data.length > 0);
    const { data: products } = await request("/menu");
    assert.equal(products.length, 65);
    const first = products[0];
    const second = products[1];
    const body = {
        torre: "A", apartamento: "102", metodo_transferencia: 0, cambio: 50_000,
        descripcion: "Sin salsa",
        items: [{ producto_id: first.id, cantidad: 2, precio: 1 }, { producto_id: second.id, cantidad: 1, precio: 1 }]
    };

    const bad = await request("/api/v1/pedidos", { method: "POST", body: {
        ...body, items: [body.items[0], { producto_id: 999999, cantidad: 1 }]
    } });
    assert.equal(bad.status, 409);
    assert.deepEqual((await request("/api/v1/pedidos/resumen")).data, initial.data);

    const concurrent = await Promise.all(["test-order", "test-order", "distinct-order"].map(key =>
        request("/api/v1/pedidos", { method: "POST", body, key })));
    assert.deepEqual(concurrent.slice(0, 2).map(result => result.status).sort(), [200, 201]);
    assert.deepEqual(concurrent[0].data, concurrent[1].data);
    assert.notEqual(concurrent[0].data.numero_pedido, concurrent[2].data.numero_pedido);
    assert.equal(concurrent[0].data.total, first.precio * 2 + second.precio);
    const conflict = await request("/api/v1/pedidos", { method: "POST", body: { ...body, apartamento: "103" }, key: "test-order" });
    assert.equal(conflict.status, 409);

    const stats = (await request("/api/v1/estadisticas_dia")).data;
    assert.equal(stats.total_pedidos, todayBefore.total_pedidos + 2);
    assert.equal(stats.unidades, todayBefore.unidades + 6);
    assert.equal(stats.metodos_pago.efectivo, todayBefore.metodos_pago.efectivo + 2);
    assert.equal((await request("/api/v1/productos/" + first.id + "/estado", {
        method: "PUT", body: { activo: 0 }
    })).status, 200);
    assert.equal((await request("/api/v1/pedidos", { method: "POST", body })).status, 409);
    assert.ok((await request("/menu/" + encodeURIComponent(first.categoria))).data.every(item => item.id !== first.id));
    assert.equal((await request("/api/v1/pedidos/eliminar_todos", { method: "DELETE" })).status, 403);

    const deleted = await request("/api/v1/pedidos/eliminar_por_numero", {
        method: "DELETE", body: { numero_pedido: concurrent[0].data.numero_pedido, pin: "048239" }
    });
    assert.equal(deleted.data.eliminados, 2);
    assert.equal((await request("/api/v1/pedidos/resumen")).data.length, initial.data.length + 1);
    assert.equal((await request("/api/v1/pedidos/eliminar_todos", {
        method: "DELETE", body: { pin: "048239" }
    })).status, 200);
    assert.deepEqual((await request("/api/v1/pedidos/resumen")).data, []);
    await request("/api/v1/productos/" + first.id + "/estado", { method: "PUT", body: { activo: 1 } });
    const next = await request("/api/v1/pedidos", { method: "POST", body });
    assert.ok(next.data.numero_pedido > Math.max(...concurrent.map(result => result.data.numero_pedido)));

    const oldPage = await request("/html/bebidas-pd.htm");
    assert.equal(oldPage.status, 302);
    assert.match(oldPage.headers, /location: \/#nuevo\/Bebidas/i);
    const frontend = await request("/");
    assert.equal(frontend.status, 200);
    assert.match(frontend.data, /src="\/build\/mana\.js"/);
    const script = await request("/build/mana.js");
    assert.equal(script.status, 200);
    assert.match(script.headers, /content-type: (text|application)\/javascript/i);
    assert.equal((await request("/build/mana.css")).status, 200);
    assert.equal((await request("/img/foto-prototipo.png", { method: "HEAD" })).status, 200);
});

test("acumula consumos por mesa y cobra domicilios según el método confirmado", async t => {
    const { db, request, setToken } = await setup(t);
    const login = await request("/api/v1/login", { method: "POST", body: { usuario: "ronaldo", contraseña: "mana123" } });
    setToken(login.data.token);
    const { data: [product] } = await request("/api/v1/menu");
    const body = { items: [{ producto_id: product.id, cantidad: 1, precio: 1 }] };
    const table = { ...body, tipo: "mesa", mesa: 12 };
    const delivery = {
        ...body, tipo: "domicilio", cliente: "Cliente de prueba", telefono: "3001234567",
        direccion: "Calle 10 #12-34", referencia: "Puerta grande", costo_domicilio: 4000
    };
    const create = (payload, key) => request("/api/v1/pedidos", { method: "POST", body: payload, key });
    const pay = (number, method, total) => request(`/api/v1/pedidos/${number}/cobrar`, {
        method: "POST", body: { metodo_transferencia: method, total_esperado: total }
    });
    const stats = async () => (await request("/api/v1/estadisticas_dia")).data;
    const before = await stats();

    assert.equal((await create({ ...table, mesa: 0 })).status, 400);
    const rounds = await Promise.all([
        create(table, "mesa-primero"), create(table, "mesa-primero"),
        create({ ...table, descripcion: "Sin salsa" }, "mesa-segundo")
    ]);
    assert.deepEqual(rounds.slice(0, 2).map(result => result.data), [rounds[0].data, rounds[0].data]);
    assert.equal(new Set(rounds.map(result => result.data.numero_pedido)).size, 1);
    const number = rounds[0].data.numero_pedido;
    const open = (await request("/api/v1/pedidos/resumen")).data.find(order => order.numero_pedido === number);
    assert.equal(open.estado_pago, "abierto");
    assert.equal(open.metodo_pago, null);
    assert.equal(open.total, product.precio * 2);
    assert.equal(open.items.length, 2);
    assert.ok(open.items.some(item => item.descripcion === "Sin salsa"));
    assert.deepEqual(await stats(), before);
    assert.equal((await pay(number, 0, product.precio)).status, 409);
    assert.equal((await pay(number, 0, open.total)).data.estado_pago, "pagado");
    const paidAgain = await pay(number, 0, open.total);
    assert.equal(paidAgain.data.monto_a_cobrar, 0);
    assert.equal((await pay(number, 1, open.total)).status, 409);
    assert.equal((await create(table, "mesa-nueva")).status, 201);
    assert.equal(db.prepare("SELECT COUNT(*) AS total FROM ordenes WHERE mesa = ? AND estado_pago = 'abierto'").get(table.mesa).total, 1);

    const cash = { ...delivery, metodo_transferencia: 0 };
    assert.equal((await create({ ...cash, costo_domicilio: 0 })).status, 400);
    assert.equal((await create({ ...cash, costo_domicilio: -1 })).status, 400);
    assert.equal((await create({ ...cash, costo_domicilio: 0.001 })).status, 400);
    assert.equal((await create({ ...cash, telefono: "" })).status, 400);
    assert.equal((await create({ ...cash, pago_confirmado: true })).status, 400);
    const payAtDoor = (await create(cash)).data;
    assert.equal(payAtDoor.estado_pago, "pendiente");
    assert.equal(payAtDoor.monto_a_cobrar, product.precio + delivery.costo_domicilio);

    const transfer = { ...delivery, metodo_transferencia: 1 };
    const waiting = (await create(transfer)).data;
    assert.equal(waiting.estado_pago, "pendiente");
    const paidDelivery = (await create({ ...transfer, pago_confirmado: true })).data;
    assert.equal(paidDelivery.estado_pago, "pagado");
    assert.equal(paidDelivery.subtotal, product.precio);
    assert.equal(paidDelivery.total, payAtDoor.total);
    assert.equal(paidDelivery.monto_a_cobrar, 0);

    const during = await stats();
    assert.equal(during.total_pedidos, before.total_pedidos + 2);
    assert.equal(during.total_ventas, before.total_ventas + open.total + paidDelivery.total);
    assert.equal(during.unidades, before.unidades + 3);
    assert.equal(during.metodos_pago.transferencia, before.metodos_pago.transferencia + 1);

    assert.equal((await pay(payAtDoor.numero_pedido, 1, payAtDoor.total)).status, 409);
    assert.equal((await pay(payAtDoor.numero_pedido, 0, payAtDoor.total)).data.monto_a_cobrar, 0);
    assert.equal((await pay(waiting.numero_pedido, 1, waiting.total)).data.estado_pago, "pagado");
    const history = (await request("/api/v1/pedidos/resumen")).data;
    const completed = history.find(order => order.numero_pedido === payAtDoor.numero_pedido);
    assert.equal(completed.estado_pago, "pagado");
    assert.equal(completed.direccion, cash.direccion);
    assert.equal(completed.telefono, cash.telefono);
    assert.equal((await stats()).total_ventas, during.total_ventas + payAtDoor.total + waiting.total);
});

test("alta, menú propio, aislamiento, disponibilidad y revocación de sesiones", async t => {
    const { request, setToken, config } = await setup(t, { user: "root", password: "propietario-demo" });
    const post = (url, body) => request("/api/v1" + url, { method: "POST", body });
    const put = (url, body) => request("/api/v1" + url, { method: "PUT", body });
    const login = async (usuario, contraseña) => {
        const result = await post("/login", { usuario, contraseña });
        assert.equal(result.status, 200);
        setToken(result.data.token);
        return result.data.token;
    };
    const owner = await login("root", "propietario-demo");
    assert.equal((await request("/menu")).status, 403);
    const create = await post("/super/administradores", {
        nombre: "Ana", usuario: "ana", contraseña: "temporal123", restaurante: "Otro"
    });
    assert.equal(create.status, 201);
    const local = (await request("/api/v1/super/restaurantes")).data.find(row => row.nombre === "Otro");
    const initial = await login("ana", "temporal123");
    assert.equal((await request("/menu")).status, 403);
    assert.equal((await post("/clave", { contraseña: "temporal123" })).status, 400);
    const change = await post("/clave", { contraseña: "personal123" });
    assert.equal(change.status, 200);
    setToken(initial);
    assert.equal((await request("/verificar")).status, 401);
    const ana = change.data.token;
    setToken(ana);
    assert.equal((await request("/api/v1/super/restaurantes")).status, 403);
    assert.equal((await request("/pedidos")).status, 403);
    const group = { nombre: "Bebidas", productos: [{ nombre: "Agua", precio: 1500 }, { nombre: "Té", precio: 2000 }] };
    assert.equal((await post("/menu/inicial", { categorias: [group] })).status, 400);
    assert.equal((await post("/menu/inicial", { pin: "582096", categorias: [group, group] })).status, 400);
    assert.equal((await post("/menu/inicial", { pin: "582096", categorias: [group] })).status, 201);
    assert.equal((await post("/menu/inicial", { categorias: [group] })).status, 409);
    const menu = (await request("/menu")).data;
    assert.equal(menu.length, 2);
    const order = id => post("/pedidos", { tipo: "mesa", mesa: 3, items: [{ producto_id: id, cantidad: 1 }] });
    const number = (await order(menu[0].id)).data.numero_pedido;
    const toggle = "/productos/" + menu[0].id + "/estado";
    assert.equal((await put(toggle, { activo: 0 })).status, 200);
    assert.equal((await order(menu[0].id)).status, 409);
    assert.equal((await order(menu[1].id)).data.total, 3500);
    assert.equal((await request("/menu/Bebidas")).data.length, 1);
    assert.deepEqual((await request("/menu/bEbIdAs")).data, [menu[1]]);
    const users = (await request("/usuarios")).data;
    assert.deepEqual(users.map(user => user.usuario), ["ana"]);
    assert.deepEqual(Object.keys(users[0]).sort(), ["apellido", "id", "nombre", "usuario"]);
    const original = await login("ronaldo", "mana123");
    // El ayudante captura el token al construir cada petición.
    const concurrent = await Promise.all(Array.from({ length: 12 }, (_, index) => {
        setToken(index % 2 ? ana : original);
        return request("/api/v1/menu");
    }));
    for (const [index, result] of concurrent.entries()) {
        assert.equal(result.status, 200);
        assert.equal(result.data.some(row => row.id === menu[1].id), Boolean(index % 2));
    }
    setToken(original);
    assert.equal((await post("/restaurante/pin", { pin: "048239" })).status, 201);
    assert.equal((await put(toggle, { activo: 1 })).status, 404);
    assert.equal((await put("/categorias/" + menu[0].categoria_id, { nombre: "Ajena" })).status, 404);
    assert.equal((await put("/productos/" + menu[0].id, { nombre: "Ajeno", precio: 1 })).status, 404);
    assert.equal((await post("/productos", { categoria_id: menu[0].categoria_id, nombre: "Ajeno", precio: 1 })).status, 404);
    assert.equal((await order(menu[0].id)).status, 409);
    assert.equal((await post("/pedidos/" + number + "/cobrar", { metodo_transferencia: 0 })).status, 404);
    assert.notEqual((await order((await request("/menu")).data[0].id)).data.numero_pedido, number);
    setToken(ana);
    assert.equal((await put(toggle, { activo: 1 })).status, 200);
    assert.equal((await request("/pedidos/resumen")).data.length, 1);
    assert.equal((await post("/pedidos/" + number + "/cobrar", { metodo_transferencia: 0 })).status, 200);
    assert.equal((await request("/estadisticas_dia")).data.total_ventas, 3500);
    const remove = pin => request("/pedidos/eliminar_todos", { method: "DELETE", body: { pin } });
    assert.equal((await remove("048239")).status, 403);
    assert.equal((await request("/pedidos/resumen")).data.length, 1);
    assert.equal((await remove("582096")).status, 200);
    setToken(original);
    assert.ok((await request("/pedidos/resumen")).data.length > 0);
    setToken(owner);
    assert.equal((await put("/super/administradores/" + create.data.id + "/clave", { contraseña: "nueva-temporal" })).status, 200);
    setToken(ana);
    assert.equal((await request("/verificar")).status, 401);
    const reset = await login("ana", "nueva-temporal");
    assert.equal((await request("/menu")).status, 403);
    setToken(owner);
    const list = await request("/api/v1/super/restaurantes");
    assert.ok(list.data.every(row => !Object.hasOwn(row, "pin_hash")));
    const status = "/super/restaurantes/" + local.id + "/estado";
    assert.equal((await put(status, { activo: 0 })).status, 200);
    assert.equal((await post("/login", { usuario: "ana", contraseña: "nueva-temporal" })).status, 401);
    assert.equal((await put(status, { activo: 1 })).status, 200);
    setToken(reset);
    assert.equal((await request("/verificar")).status, 401);
    await login("ana", "nueva-temporal");
    assert.equal((await request("/verificar")).data.admin.configurado, 1);
});

test("la migración conserva el catálogo y los pedidos al reiniciar", async t => {
    const { db, config } = await setup(t, { user: "owner", password: "prueba-inicial" });
    const snapshot = connection => ["usuarios", "categorias", "productos", "ordenes", "orden_items"].map(table =>
        connection.prepare("SELECT * FROM " + table + " ORDER BY rowid").all());
    const saved = snapshot(db);
    const reopened = await openDatabase(config);
    try {
        assert.deepEqual(snapshot(reopened.db), saved);
        assert.deepEqual(reopened.db.prepare("PRAGMA foreign_key_check").all(), []);
        await assert.rejects(() => openDatabase({ ...config, requireNewOwner: true }), /Ya existe/);
    } finally { await reopened.orm.close(true); }
});

test("editar el menú conserva los consumos anteriores y exige revisar precios desactualizados", async t => {
    const { request, setToken } = await setup(t);
    const post = (path, body) => request("/api/v1" + path, { method: "POST", body });
    const put = (path, body) => request("/api/v1" + path, { method: "PUT", body });
    setToken((await post("/login", { usuario: "ronaldo", contraseña: "mana123" })).data.token);
    const category = await post("/categorias", { nombre: "Especiales de temporada" });
    assert.equal(category.status, 201);
    const categoria_id = category.data.id;
    const fields = { categoria_id, nombre: "Flan", precio: 6000, descripcion: "Casero" };
    const created = await post("/productos", fields);
    assert.equal(created.status, 201);
    const id = created.data.id;
    assert.equal((await post("/productos", fields)).status, 409);
    const add = price => post("/pedidos", { tipo: "mesa", mesa: 743,
        items: [{ producto_id: id, cantidad: 1, precio_esperado: price }] });
    const first = await add(6000);
    assert.equal(first.status, 201);
    assert.equal((await put("/categorias/" + categoria_id, { nombre: "Dulces del día" })).status, 200);
    const path = "/productos/" + id;
    assert.equal((await put(path, { ...fields, precio: -1 })).status, 400);
    assert.equal((await put(path, { ...fields, precio: 7500 })).status, 200);
    assert.equal((await add(6000)).status, 409);
    const updated = { nombre: "Flan de coco", precio: 5500, descripcion: "Con caramelo" };
    assert.equal((await put(path, updated)).status, 200);
    assert.equal((await add(5500)).data.total, 11500);
    const rows = (await request("/pedidos/resumen")).data.find(o => o.numero_pedido === first.data.numero_pedido).items;
    assert.deepEqual(rows.map(i => [i.producto, i.categoria, i.precio]), [
        ["Flan", "Especiales de temporada", 6000], ["Flan de coco", "Dulces del día", 5500]
    ]);
    assert.equal((await request("/menu")).data.find(p => p.id === id).descripcion, updated.descripcion);
});

test("los límites de acceso separan clientes solo detrás de Caddy", async t => {
    for (const proxy of [true, false]) {
        const { request } = await setup(t, null, proxy);
        const login = forwarded => request("/api/v1/login", { method: "POST", forwarded, body: {} });
        for (let i = 0; i < 20; i++) assert.equal((await login("192.0.2.1")).status, 400);
        const limited = await login("192.0.2.1");
        assert.equal(limited.status, 429);
        assert.match(limited.headers, /Retry-After: \d+/i);
        assert.equal((await login("192.0.2.2")).status, proxy ? 400 : 429);
    }
});

test("el límite del PIN se comparte entre las dos rutas de eliminación", async t => {
    const { request, setToken } = await setup(t);
    const login = await request("/login", { method: "POST", body: { usuario: "ronaldo", contraseña: "mana123" } });
    setToken(login.data.token);
    for (let i = 0; i < 15; i++)
        assert.equal((await request("/pedidos/eliminar_por_numero", { method: "DELETE" })).status, 403);
    assert.equal((await request("/api/v1/pedidos/eliminar_todos", { method: "DELETE" })).status, 429);
});
