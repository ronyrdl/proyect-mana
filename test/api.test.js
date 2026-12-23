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
    assert.equal((await request("/api/v1/caja/abrir", { method: "POST", body: { base: 0 } })).status, 201);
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

    assert.equal((await request("/api/v1/pedidos/eliminar_por_numero", {
        method: "DELETE", body: { numero_pedido: concurrent[0].data.numero_pedido, pin: "048239" }
    })).status, 400);
    assert.deepEqual((await request("/api/v1/auditoria")).data, []);
    const deleted = await request("/api/v1/pedidos/eliminar_por_numero", {
        method: "DELETE", body: { motivo: "Prueba", numero_pedido: concurrent[0].data.numero_pedido, pin: "048239" }
    });
    assert.equal(deleted.data.eliminados, 2);
    const [audit] = (await request("/api/v1/auditoria")).data;
    assert.equal(audit.numero_pedido, concurrent[0].data.numero_pedido);
    assert.equal(audit.items.length, 2);
    assert.equal(audit.masivo, 0);
    assert.equal(audit.usuario, "ronaldo");
    assert.equal((await request("/api/v1/pedidos/resumen")).data.length, initial.data.length + 1);
    assert.equal((await request("/api/v1/pedidos/eliminar_todos", {
        method: "DELETE", body: { motivo: "Prueba", pin: "048239" }
    })).status, 200);
    assert.deepEqual((await request("/api/v1/pedidos/resumen")).data, []);
    await request("/api/v1/productos/" + first.id + "/estado", { method: "PUT", body: { activo: 1 } });
    const next = await request("/api/v1/pedidos", { method: "POST", body });
    assert.ok(next.data.numero_pedido > Math.max(...concurrent.map(result => result.data.numero_pedido)));

    const oldPage = await request("/html/bebidas-pd.htm");
    assert.equal(oldPage.status, 302);
    assert.match(oldPage.headers, /location: \/login#nuevo\/Bebidas/i);
    const landing = await request("/");
    assert.equal(landing.status, 200);
    assert.ok(landing.data.includes('href="/login">Iniciar sesión'));
    assert.ok(!landing.data.includes("/build/mana.js"));
    assert.equal((await request("/landing/")).status, 200);
    assert.equal((await request("/landing/bookmarks.js")).status, 200);
    const frontend = await request("/login");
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
    assert.equal((await request("/api/v1/caja/abrir", { method: "POST", body: { base: 0 } })).status, 201);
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
    assert.equal((await request("/api/v1/caja/abrir", { method: "POST", body: { base: 50000 } })).status, 201);
    assert.equal((await put("/personalizacion", { nombre: "Nuevo nombre", papel: 58, color: "#4070ab", tema: "claro" })).status, 200);
    assert.equal((await request("/api/v1/personalizacion")).data.nombre, "Nuevo nombre");
    const oferta = { nombre: "Dúo", precio: 3000, dias: [0,1,2,3,4,5,6],
        items: [{ producto_id: menu[0].id, cantidad: 2 }] };
    const ofertaLocal = (await post("/promociones", oferta)).data.id;
    const anaShift = (await request("/api/v1/caja")).data.actual;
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
    assert.equal((await request("/api/v1/caja/abrir", { method: "POST", body: { base: 0 } })).status, 201);
    assert.notEqual((await request("/api/v1/personalizacion")).data.nombre, "Nuevo nombre");
    assert.equal((await post("/promociones", oferta)).status, 409);
    assert.equal((await request("/api/v1/promociones/" + ofertaLocal, { method: "DELETE" })).status, 404);
    assert.equal((await request("/api/v1/caja")).data.actual.base, 0);
    assert.equal((await request("/api/v1/caja/" + anaShift.id + "/gastos", {
        method: "POST", body: { concepto: "Ajeno", valor: 100 }, key: "otro-local"
    })).status, 409);
    assert.equal((await put(toggle, { activo: 1 })).status, 404);
    assert.equal((await put("/categorias/" + menu[0].categoria_id, { nombre: "Ajena" })).status, 404);
    assert.equal((await put("/productos/" + menu[0].id, { nombre: "Ajeno", precio: 1 })).status, 404);
    assert.equal((await post("/productos", { categoria_id: menu[0].categoria_id, nombre: "Ajeno", precio: 1 })).status, 404);
    assert.equal((await order(menu[0].id)).status, 409);
    assert.equal((await post("/pedidos/" + number + "/cobrar", { metodo_transferencia: 0 })).status, 404);
    assert.equal((await request("/api/v1/pedidos/detalle/" + number)).status, 404);
    assert.ok(!(await request("/api/v1/pedidos/lista")).data.data.some(row => row.numero_pedido === number));
    assert.notEqual((await order((await request("/menu")).data[0].id)).data.numero_pedido, number);
    setToken(ana);
    assert.equal((await put(toggle, { activo: 1 })).status, 200);
    assert.equal((await request("/pedidos/resumen")).data.length, 1);
    assert.equal((await post("/pedidos/" + number + "/cobrar", { metodo_transferencia: 0 })).status, 200);
    assert.equal((await request("/api/v1/caja")).data.actual.esperado, 400000);
    assert.equal((await request("/estadisticas_dia")).data.total_ventas, 3500);
    assert.equal((await request("/api/v1/ventas?period=all")).data.total, 3500);
    const remove = pin => request("/pedidos/eliminar_todos", { method: "DELETE", body: { pin, motivo: "Duplicado" } });
    assert.equal((await remove("048239")).status, 403);
    assert.equal((await request("/pedidos/resumen")).data.length, 1);
    const extra = { restaurante_id: local.id, usuario: "luis", nombre: "Luis", contraseña: "temporal456" };
    assert.equal((await post("/super/administradores", extra)).status, 403);
    setToken(owner);
    const second = await post("/super/administradores", extra);
    assert.equal(second.status, 201);
    await login("luis", "temporal456");
    assert.equal((await request("/api/v1/auditoria")).status, 403);
    assert.equal((await remove("582096")).status, 403);
    const changed = await post("/clave", { contraseña: "personal456" });
    setToken(changed.data.token);
    assert.equal((await remove("582096")).status, 200);
    setToken(ana);
    const [entry] = (await request("/api/v1/auditoria")).data;
    const auditPage = await request("/api/v1/auditoria?limit=1&user=luis");
    assert.equal(auditPage.data.count, 1);
    assert.deepEqual(auditPage.data.rows, [entry]);
    assert.equal((await request("/api/v1/auditoria?date=invalida")).status, 400);
    assert.equal(entry.usuario, "luis");
    assert.equal(entry.administrador_id, second.data.id);
    assert.equal(entry.masivo, 1);
    assert.equal(entry.motivo, "Duplicado");
    assert.equal(entry.total_centavos, 350000);
    assert.equal(entry.items.length, 2);
    const after = (await request("/api/v1/caja")).data.actual;
    assert.equal(after.eliminados, 1);
    assert.equal(after.valor_eliminado, 350000);
    assert.equal(after.esperado, 50000);
    assert.equal((await post("/caja/" + after.id + "/cerrar", { ...after, contado: 50000, pin: "582096" })).status, 200);
    assert.equal((await request("/api/v1/caja/historial/" + after.id)).data.valor_eliminado, 350000);
    setToken(original);
    assert.deepEqual((await request("/api/v1/auditoria")).data, []);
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
    assert.deepEqual(db.prepare("SELECT version FROM moke_migrations ORDER BY version").all().map(r => r.version), [1, 2]);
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
    assert.equal((await request("/api/v1/caja/abrir", { method: "POST", body: { base: 0 } })).status, 201);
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

test("caja por turno, gastos, arqueo y cobros posteriores al cierre", async t => {
    const { request, db, setToken } = await setup(t);
    const post = (path, body, key) => request("/api/v1" + path, { method: "POST", body, key });
    const current = async () => (await request("/api/v1/caja")).data.actual;
    setToken((await post("/login", { usuario: "ronaldo", contraseña: "mana123" })).data.token);
    const pin = "048239";
    await post("/restaurante/pin", { pin });
    const [product] = (await request("/api/v1/menu")).data;
    const items = [{ producto_id: product.id, cantidad: 1 }];
    const mesa = { tipo: "mesa", mesa: 99, items };
    assert.equal((await post("/pedidos", mesa)).status, 409);
    const open = base => post("/caja/abrir", { base });
    assert.equal((await open(-1)).status, 400);
    assert.deepEqual((await Promise.all([open(500000), open(500000)])).map(r => r.status).sort(), [201,409]);
    const { id } = await current();
    db.prepare("UPDATE cajas SET apertura=datetime('now','-1 day') WHERE id=?").run(id);
    const paid = (await post("/pedidos", mesa)).data.numero_pedido;
    const collect = n => post("/pedidos/" + n + "/cobrar", { metodo_transferencia: 0 });
    assert.equal((await collect(paid)).status, 200);
    const pending = (await post("/pedidos", mesa)).data.numero_pedido;
    assert.equal((await post("/pedidos", { tipo: "domicilio", cliente: "Cliente de prueba", telefono: "3001234567",
        direccion: "Calle 10 #12-34", referencia: "Puerta grande", costo_domicilio: 4000,
        metodo_transferencia: 1, pago_confirmado: true, items })).status, 201);
    const stale = await current();
    const spend = valor => post("/caja/" + id + "/gastos", { concepto: "Hielo", valor }, "gasto-prueba");
    assert.equal((await spend(100000)).status, 201);
    assert.equal((await spend(100000)).status, 200);
    assert.equal((await spend(200000)).status, 409);
    const shift = await current();
    assert.equal(shift.esperado, 400000 + product.precio * 100);
    assert.equal(shift.transferencia, (product.precio + 4000) * 100);
    assert.equal(shift.pedidos, 2);
    assert.ok(shift.pendientes >= 1);
    const close = fields => post("/caja/" + id + "/cerrar", { ...shift, contado: shift.esperado - 100, pin, ...fields });
    assert.equal((await close({ pin: "123456" })).status, 403);
    assert.equal((await close({ esperado: stale.esperado })).status, 409);
    assert.equal((await close({ observacion: undefined })).status, 200);
    assert.equal(await current(), null);
    assert.equal((await request("/api/v1/pedidos/eliminar_todos", { method: "DELETE", body: { pin } })).status, 409);
    assert.equal((await collect(pending)).status, 409);
    assert.equal((await request("/api/v1/pedidos/eliminar_por_numero", {
        method: "DELETE", body: { numero_pedido: paid, pin }
    })).status, 409);
    await open(0);
    assert.equal((await current()).esperado, 0);
    assert.equal((await collect(pending)).status, 200);
    assert.equal((await current()).efectivo, product.precio * 100);
    const history = (await request("/api/v1/caja/historial")).data;
    assert.equal(history[0].esperado, shift.esperado);
    const page = (await request("/api/v1/caja/historial?limit=1")).data;
    assert.equal(page.rows[0].id, id);
    assert.equal(page.next, null);
    assert.equal((await request("/api/v1/caja/historial/" + id)).data.movimientos.length, 1);
    const next = await current();
    const note = "Sobra un peso";
    assert.equal((await post("/caja/" + next.id + "/cerrar", {
        ...next, contado: next.esperado + 100, pin, observacion: note
    })).status, 200);
    assert.equal((await request("/api/v1/caja/historial/" + next.id)).data.observacion, note);
});

test("empleado cobra, elimina con PIN, registra gastos y cierra sin acceder al historial", async t => {
    const { request, setToken } = await setup(t, { user: "root", password: "propietario-demo" });
    const post = (path, body) => request("/api/v1" + path, { method: "POST", body });
    const login = async (usuario, contraseña) => {
        const result = await post("/login", { usuario, contraseña });
        assert.equal(result.status, 200);
        setToken(result.data.token);
        return result.data.token;
    };
    const pin = "048239";
    const manager = await login("ronaldo", "mana123");
    await post("/restaurante/pin", { pin });
    const baseProduct = (await request("/menu")).data[0];
    const combo = await post("/promociones", { nombre: "Combo del turno", precio: 30000,
        dias: [0,1,2,3,4,5,6], items: [{ producto_id: baseProduct.id, cantidad: 3 }] });
    const owner = await login("root", "propietario-demo");
    const local = (await request("/api/v1/super/restaurantes")).data.find(r => r.administradores.some(a => a.usuario === "ronaldo"));
    const account = { restaurante_id: local.id, perfil: "empleado", nombre: "Luz", usuario: "luz", contraseña: "temporal123" };
    const result = await post("/super/administradores", account);
    assert.equal(result.status, 201);
    const profile = perfil => request("/api/v1/super/administradores/" + result.data.id + "/perfil", {
        method: "PUT", body: { perfil }
    });
    await login("luz", account.contraseña);
    assert.equal((await request("/menu")).status, 403);
    const changed = await post("/clave", { contraseña: "personal123" });
    assert.equal(changed.data.admin.rol, "empleado");
    const employee = changed.data.token;
    setToken(employee);
    assert.equal((await profile("admin")).status, 403);
    assert.equal((await post("/promociones", {})).status, 403);
    assert.equal((await request("/api/v1/promociones/1", { method: "DELETE" })).status, 403);
    assert.equal((await request("/api/v1/personalizacion")).status, 200);
    assert.equal((await request("/api/v1/personalizacion", { method: "PUT", body: {} })).status, 403);
    for (const path of ["/auditoria", "/ventas", "/ventas?view=print", "/estadisticas_dia", "/caja/historial", "/caja/historial/1",
        "/pedidos", "/usuarios", "/super/restaurantes", "/categorias"]) {
        assert.equal((await request("/api/v1" + path)).status, 403, path);
    }
    assert.equal((await request("/estadisticas_dia")).status, 403);
    assert.equal((await post("/caja/abrir", { base: 50000 })).status, 201);
    const shift = (await request("/api/v1/caja")).data.actual;
    assert.deepEqual(Object.keys(shift).sort(), ["apertura", "id", "revision"]);
    assert.deepEqual((await request("/api/v1/caja?status=1")).data, { actual: { id: shift.id } });
    const expense = () => request("/api/v1/caja/" + shift.id + "/gastos", {
        method: "POST", body: { concepto: "Hielo", valor: 20000 }, key: "hielo-luz"
    });
    assert.equal((await expense()).status, 201);
    assert.equal((await expense()).status, 200);
    assert.equal((await request("/pedidos/eliminar_todos", { method: "DELETE", body: { pin, motivo: "Prueba" } })).status, 403);
    assert.equal((await post("/productos", {})).status, 403);
    const [product] = (await request("/api/v1/menu")).data;
    const items = [{ producto_id: product.id, cantidad: 1 }];
    assert.equal((await post("/pedidos", { items, torre: "A", apartamento: "1", metodo_transferencia: 0 })).status, 403);
    const offer = (await request("/api/v1/menu?venta=1")).data.find(p => p.id === combo.data.id);
    assert.equal(offer.precio, 30000);
    const staffSale = await post("/pedidos", { tipo: "mesa", mesa: 87, items: [{ producto_id: offer.id, cantidad: 1 }] });
    assert.equal(staffSale.data.total, 30000);
    const order = await post("/pedidos", { tipo: "mesa", mesa: 89, items });
    assert.equal(order.status, 201);
    const number = order.data.numero_pedido;
    const receipt = (await request("/pedidos/resumen")).data.find(o => o.numero_pedido === number);
    assert.equal(receipt.items[0].producto, product.nombre);
    const pay = () => post("/pedidos/" + number + "/cobrar", { metodo_transferencia: 0 });
    assert.equal((await pay()).status, 200);
    const delivery = await post("/pedidos", { tipo: "domicilio", cliente: "Cliente de prueba",
        telefono: "3001234567", direccion: "Calle 10 #12-34", costo_domicilio: 4000,
        metodo_transferencia: 1, pago_confirmado: true, items });
    assert.equal(delivery.data.estado_pago, "pagado");
    const remove = (numero_pedido, pin, motivo) => request("/api/v1/pedidos/eliminar_por_numero", {
        method: "DELETE", body: { numero_pedido, motivo, pin }
    });
    const n = delivery.data.numero_pedido;
    assert.equal((await remove(n, "123456", "Duplicado")).status, 403);
    assert.equal((await remove(n, pin, "")).status, 400);
    assert.equal((await remove(n, pin, "Duplicado")).status, 200);
    assert.equal((await request("/api/v1/auditoria")).status, 403);
    setToken(manager);
    assert.equal((await request("/api/v1/auditoria")).data[0].usuario, "luz");
    const live = (await request("/api/v1/caja")).data.actual;
    assert.equal(live.movimientos[0].usuario, "luz");
    assert.equal(live.esperado, 30000 + product.precio * 100);
    assert.equal(live.transferencia, 0);
    setToken(employee);
    const close = revision => post("/caja/" + shift.id + "/cerrar", { revision, contado: 50000, pin });
    assert.equal((await close(shift.revision)).status, 409);
    assert.equal((await close((await request("/api/v1/caja")).data.actual.revision)).status, 200);
    assert.equal((await request("/api/v1/pedidos/detalle/" + number)).status, 404);
    assert.ok(!(await request("/api/v1/pedidos/lista")).data.data.some(o => o.numero_pedido === number));
    assert.ok(!(await request("/pedidos/resumen")).data.some(o => o.numero_pedido === number));
    assert.equal((await pay()).status, 404);
    assert.equal((await remove(number, pin, "Prueba")).status, 404);
    setToken(manager);
    assert.equal((await request("/api/v1/caja/historial")).data[0].cierra, "luz");
    setToken(owner);
    assert.equal((await profile("admin")).status, 200);
    setToken(employee);
    assert.equal((await request("/menu")).status, 401);
    const elevated = await login("luz", "personal123");
    assert.equal((await request("/api/v1/auditoria")).status, 200);
    setToken(owner);
    assert.equal((await profile("empleado")).status, 200);
    setToken(elevated);
    assert.equal((await request("/api/v1/auditoria")).status, 401);
});

test("personalización del restaurante valida la imagen y conserva los ajustes del comprobante", async t => {
    const { request, setToken } = await setup(t);
    const login = await request("/api/v1/login", { method: "POST", body: { usuario: "ronaldo", contraseña: "mana123" } });
    setToken(login.data.token);
    const url = "/api/v1/personalizacion";
    const original = (await request(url)).data;
    assert.equal(original.nombre, login.data.admin.restaurante);
    assert.equal(original.papel, 80);
    const settings = { nombre: "Maná", nit: "12345-6", direccion: "Calle 10", telefono: "3001234567",
        redes: "@mana", mensaje: "Gracias por tu visita", color: "#eecc00", papel: 58, tema: "claro",
        logo: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=" };
    const save = changes => request(url, { method: "PUT", body: { ...settings, ...changes } });
    assert.equal((await save({ restaurante_id: 999 })).status, 200);
    for (const changes of [{ color: "red" }, { nombre: " " }, { tema: "rojo" }, { papel: 75 },
        { logo: "data:image/svg+xml;base64,AAAA" }, { logo: "data:image/png;base64,AAAA" }, { mensaje: "a".repeat(221) }])
        assert.equal((await save(changes)).status, 400);
    assert.deepEqual((await request(url)).data, settings);
    assert.equal((await save({ logo: "" })).data.logo, "");
});

test("combos por día: precio fijo, disponibilidad, retiro y conservación del pedido", async t => {
    const { request, setToken, db } = await setup(t);
    const send = (url, body, method = "POST") => request("/api/v1" + url, { method, body });
    setToken((await send("/login", { usuario: "ronaldo", contraseña: "mana123" })).data.token);
    await send("/caja/abrir", { base: 0 });
    const [a,b] = (await request("/menu")).data;
    const dates = db.prepare("SELECT date('now','-5 hours') hoy, date('now','-5 hours','+1 day') manana, strftime('%w','now','-5 hours') dia").get();
    const deal = { nombre: "Combo ranchero", precio: 30000, fecha: dates.hoy,
        items: [{ producto_id: a.id, cantidad: 3 }, { producto_id: b.id, cantidad: 1 }] };
    const add = changes => send("/promociones", { ...deal, ...changes });
    const sale = async () => (await request("/api/v1/menu?venta=1")).data.filter(p => p.promocion);
    const order = (id, price = 30000) => send("/pedidos", { tipo: "mesa", mesa: 98,
        items: [{ producto_id: id, cantidad: 2, precio_esperado: price }] });
    assert.equal((await add({ fecha: "2026-02-30" })).status, 400);
    assert.equal((await add({ precio: -1 })).status, 400);
    assert.equal((await add({ items: [{ producto_id: a.id, cantidad: 0 }] })).status, 400);
    const future = await add({ fecha: dates.manana });
    assert.equal(future.status, 201);
    assert.equal((await order(future.data.id)).status, 409);
    assert.deepEqual(await sale(), []);
    const { id } = (await add({})).data;
    assert.equal((await sale())[0].id, id);
    assert.ok((await sale())[0].descripcion.includes("3 × " + a.nombre));
    assert.equal((await add({ items: [{ producto_id: id, cantidad: 1 }] })).status, 409);
    assert.equal((await order(id, 1)).status, 409);
    const toggle = activo => send("/productos/" + a.id + "/estado", { activo }, "PUT");
    await toggle(0);
    assert.deepEqual(await sale(), []);
    assert.equal((await order(id)).status, 409);
    await toggle(1);
    const placed = await order(id);
    assert.equal(placed.data.total, 60000);
    assert.equal((await send("/promociones/" + id, undefined, "DELETE")).status, 200);
    assert.equal((await order(id)).status, 409);
    const ticket = (await request("/pedidos/resumen")).data.find(o => o.numero_pedido === placed.data.numero_pedido);
    assert.equal(ticket.total, 60000);
    assert.equal(ticket.items[0].cantidad, 2);
    assert.ok(ticket.items[0].descripcion.includes("1 × " + b.nombre));
    const weekly = await add({ fecha: null, dias: [Number(dates.dia)] });
    assert.equal((await sale())[0].id, weekly.data.id);
    assert.equal((await send("/productos/" + weekly.data.id + "/estado", { activo: 0 }, "PUT")).status, 404);
});

test("los puntos de miles en COP se conservan en caja y en los pedidos", async t => {
    const { readCOP, formatCOP } = await import("../frontend/shared/cop.mjs");
    for (const [typed, display, value] of [
        ["1000", "1.000", 1000], ["20000", "20.000", 20000], ["100000", "100.000", 100000],
        ["100.000", "100.000", 100000], ["1.234.567,50", "1.234.567,50", 1234567.5]
    ]) {
        let field = "";
        for (const key of typed) field = readCOP(field + key).display;
        assert.equal(field, display);
        assert.equal(Number(readCOP(typed, true).value), value);
        assert.equal(formatCOP(value), "$\u00a0" + display);
    }
    for (const invalid of ["10.50", "10,000", "1e3", "-200", "1.000,999"])
        assert.equal(readCOP(invalid, true), null);

    const { request, setToken, db } = await setup(t);
    const post = (path, body) => request("/api/v1" + path, { method: "POST", body });
    setToken((await post("/login", { usuario: "ronaldo", contraseña: "mana123" })).data.token);
    const base = Math.round(Number(readCOP("100.000", true).value) * 100);
    assert.equal((await post("/caja/abrir", { base })).status, 201);
    assert.equal(db.prepare("SELECT base FROM cajas WHERE cierre IS NULL").get().base, 10000000);
    assert.equal((await request("/api/v1/caja")).data.actual.esperado, 10000000);
    const [category] = (await request("/api/v1/categorias")).data;
    const product = await post("/productos", { nombre: "Prueba de miles", categoria_id: category.id,
        precio: Number(readCOP("20.000", true).value) });
    const order = await post("/pedidos", { tipo: "mesa", mesa: 75, items: [{ producto_id: product.data.id, cantidad: 5 }] });
    assert.equal(formatCOP(order.data.total), "$\u00a0100.000");
});

test("efectivo y vuelto de mesa y domicilio se calculan sobre la venta con envío", async t => {
    const { request, setToken } = await setup(t);
    const post = (path, body) => request("/api/v1" + path, { method: "POST", body });
    setToken((await post("/login", { usuario: "ronaldo", contraseña: "mana123" })).data.token);
    await post("/caja/abrir", { base: 0 });
    const [category] = (await request("/api/v1/categorias")).data;
    const product = await post("/productos", { categoria_id: category.id, nombre: "Prueba de vuelto", precio: 50000 });
    const items = cantidad => [{ producto_id: product.data.id, cantidad }];
    const mesa = (await post("/pedidos", { tipo: "mesa", mesa: 91, items: items(1) })).data;
    const pay = (o, cambio) => post("/pedidos/" + o.numero_pedido + "/cobrar", { metodo_transferencia: 0, cambio });
    assert.equal((await pay(mesa, 49000)).status, 400);
    assert.equal((await pay(mesa, 0)).status, 400);
    assert.equal((await pay(mesa, 100000)).data.vuelto, 50000);
    const delivery = { tipo: "domicilio", cliente: "Prueba", telefono: "3001234567", direccion: "Calle 20",
        costo_domicilio: 10000, items: items(2), metodo_transferencia: 0 };
    assert.equal((await post("/pedidos", { ...delivery, cambio: 100000 })).status, 400);
    const order = (await post("/pedidos", { ...delivery, cambio: 150000 })).data;
    assert.equal(order.total, 110000);
    assert.equal(order.vuelto, 40000);
    assert.equal((await pay(order, 100000)).status, 400);
    assert.equal((await pay(order, 120000)).data.vuelto, 10000);
    const saved = (await request("/pedidos/resumen")).data.find(o => o.numero_pedido === order.numero_pedido);
    assert.equal(saved.cambio, 120000);
    assert.equal(saved.vuelto, 10000);
    assert.equal((await request("/api/v1/caja")).data.actual.efectivo, 16000000);
    const exact = (await post("/pedidos", delivery)).data;
    assert.equal(exact.vuelto, null);
    assert.equal((await pay(exact, 110000)).data.vuelto, 0);
    assert.equal((await post("/pedidos", { ...delivery, metodo_transferencia: 1, pago_confirmado: true })).data.vuelto, null);
});

test("los servicios del frontend conservan la sesión y las claves de reintento con Express", async t => {
    const { request, setToken } = await setup(t);
    const { createHttpClient } = await import("../frontend/shared/api/httpClient.mjs");
    const { createServices } = await import("../frontend/app/services.mjs");
    let token;
    let expired = 0;
    const services = createServices(createHttpClient(() => token, () => expired++));
    t.mock.method(globalThis, "fetch", async (url, { method, headers, body }) => {
        setToken(headers.Authorization?.slice(7));
        const result = await request(url, { method, body: body && JSON.parse(body), key: headers["Idempotency-Key"] });
        return Response.json(result.data, { status: result.status });
    });
    const login = await services.auth.login({ usuario: "ronaldo", contraseña: "mana123" });
    token = login.token;
    await services.catalog.setup(undefined, "048239");
    assert.equal((await services.auth.verify()).admin.id, login.admin.id);
    await services.cash.open(100000);
    const { actual } = await services.cash.current();
    const expense = { concepto: "Transporte", valor: 10000 };
    await services.cash.expense(actual.id, expense, "gasto-integracion");
    await services.cash.expense(actual.id, expense, "gasto-integracion");
    assert.equal((await services.cash.current()).actual.gastos, expense.valor);
    const [product] = await services.catalog.available();
    const order = { tipo: "mesa", mesa: 12, items: [{ producto_id: product.id, cantidad: 1 }] };
    const first = await services.orders.create(order, "pedido-integracion");
    const retry = await services.orders.create(order, "pedido-integracion");
    assert.ok(first.numero_pedido);
    assert.equal(first.numero_pedido, retry.numero_pedido);
    token = "expired";
    await assert.rejects(services.orders.summary(), { status: 401 });
    assert.equal(expired, 1);
});

test("las páginas, los cobros y el informe impreso conservan totales y separan métodos", async t => {
    const { request, setToken } = await setup(t);
    const post = (path, body) => request("/api/v1" + path, { method: "POST", body });
    const get = async path => {
        const response = await request("/api/v1" + path);
        assert.equal(response.status, 200, path);
        return response.data;
    };
    setToken((await post("/login", { usuario: "ronaldo", contraseña: "mana123" })).data.token);
    await post("/restaurante/pin", { pin: "048239" });
    await post("/caja/abrir", { base: 0 });
    const [product] = await get("/menu");
    const items = [{ producto_id: product.id, cantidad: 1 }];
    const previous = await get("/ventas?period=all");
    const orders = await Promise.all(Array.from({ length: 32 }, (_, i) => post("/pedidos", {
        tipo: "domicilio", cliente: "Ángela " + i, telefono: "3001234567", direccion: "Calle 3",
        costo_domicilio: 3000, metodo_transferencia: 1, pago_confirmado: true, items
    })));
    assert.ok(orders.every(o => o.status === 201));
    const { data: table } = await post("/pedidos", { tipo: "mesa", mesa: 443, items });
    assert.ok((await get("/pedidos/mesas")).some(row => row.mesa === 443));
    assert.ok((await get("/pedidos/lista?pending=1")).data.every(o => o.estado_pago !== "pagado"));
    const collect = () => post("/pedidos/" + table.numero_pedido + "/cobrar", { metodo_transferencia: 0 });
    assert.ok((await Promise.all([collect(), collect()])).every(r => r.status === 200));
    const page = await get("/pedidos/lista?q=angela&method=Transferencia");
    const next = await get("/pedidos/lista?q=angela&before=" + page.next);
    assert.equal(page.data.length, 30);
    assert.equal(next.data.length, 2);
    assert.equal(new Set([...page.data, ...next.data].map(o => o.numero_pedido)).size, 32);
    assert.deepEqual(await get("/pedidos/detalle/" + page.next), page.data.at(-1));
    for (const path of ["/pedidos/lista?limit=101", "/pedidos/lista?before=-5", "/ventas?period=other"])
        assert.equal((await request("/api/v1" + path)).status, 400);
    const current = await get("/ventas?period=all");
    assert.equal(current.count - previous.count, 33);
    assert.equal(current.cash - previous.cash, product.precio);
    assert.equal(current.transfer - previous.transfer, 32 * (product.precio + 3000));
    assert.equal(current.unitCount - previous.unitCount, 33);
    const print = await get("/ventas?period=all&view=print");
    const first = await get("/ventas?period=all&view=page");
    const second = await get("/ventas?period=all&view=page&before=" + first.next);
    assert.deepEqual([...first.rows, ...second.rows], print.rows);
    assert.equal(print.rows.reduce((sum, row) => sum + row.total, 0), current.total);
    for (const period of ["today", "week"]) {
        const report = await get("/ventas?period=" + period);
        assert.equal(report.chart.reduce((sum, point) => sum + point.total, 0), report.total * 100);
    }
});

test("los límites de día y semana corresponden a Colombia", () => {
    const { range } = require("../backend/features/reports/sales");
    const monday = Date.parse("2026-12-21T05:00:00Z");
    assert.deepEqual(range("week", monday), ["2026-12-21 05:00:00", "2026-12-28 05:00:00"]);
    assert.deepEqual(range("today", monday - 1), ["2026-12-20 05:00:00", "2026-12-21 05:00:00"]);
});

test("verifica una copia comprimida sin modificar la base y rechaza copias dañadas", async t => {
    const { db, config } = await setup(t);
    const { verifyBackup } = require("../scripts/verify-backup");
    const { gzipSync } = require("node:zlib");
    const { readFileSync, writeFileSync } = require("node:fs");
    const copy = config.dbPath + ".backup";
    db.prepare("VACUUM INTO ?").run(copy);
    const data = gzipSync(readFileSync(copy));
    writeFileSync(copy + ".gz", data);
    assert.equal((await verifyBackup(copy + ".gz")).pedidos, db.prepare("SELECT count(*) n FROM ordenes").get().n);
    writeFileSync(copy + ".gz", data.subarray(0, data.length - 10));
    await assert.rejects(verifyBackup(copy + ".gz"));
});
