const { createHash } = require("node:crypto");
const { transaction } = require("./database");
const { HttpError } = require("./http");

function parseItems({ items, descripcion }) {
    if (!Array.isArray(items) || items.length < 1 || items.length > 100) {
        throw new HttpError(400, "El pedido debe incluir entre 1 y 100 líneas.");
    }
    if (descripcion != null && (typeof descripcion !== "string" || descripcion.trim().length > 500)) {
        throw new HttpError(400, "La nota admite hasta 500 caracteres.");
    }
    const quantities = new Map();
    for (const item of items) {
        const { producto_id, cantidad } = item || {};
        if (!Number.isSafeInteger(producto_id) || producto_id < 1 || !Number.isInteger(cantidad) || cantidad < 1 || cantidad > 99) {
            throw new HttpError(400, "Cada línea debe indicar un producto y una cantidad entre 1 y 99.");
        }
        const total = (quantities.get(producto_id) || 0) + cantidad;
        if (total > 99) throw new HttpError(400, "Cada producto admite hasta 99 unidades por pedido.");
        quantities.set(producto_id, total);
    }
    return [...quantities].sort(([first], [second]) => first - second);
}

function parsePayment({ metodo_transferencia, cambio }) {
    if (![0, 1].includes(metodo_transferencia)) {
        throw new HttpError(400, "Selecciona efectivo o transferencia.");
    }
    const cash = cambio ?? 0;
    if (!Number.isFinite(cash) || cash < 0 || cash > 100_000_000 || (metodo_transferencia === 1 && cash !== 0)) {
        throw new HttpError(400, "El valor para cambio solo se admite en efectivo y debe ser válido.");
    }
    return { metodo_transferencia, cambio: Math.round(cash * 100) / 100 };
}

function text(value, name, limit, required = true) {
    if ((!required && value == null)) return "";
    if (typeof value !== "string" || value.trim().length > limit || (required && !value.trim())) {
        throw new HttpError(400, `Revisa el campo ${name} (máximo ${limit} caracteres).`);
    }
    return value.trim();
}

function integer(value) {
    const number = typeof value === "string" && /^\d+$/.test(value) ? Number(value) : value;
    return Number.isSafeInteger(number) && number > 0 ? number : null;
}

function parseOrder(body = {}) {
    const items = parseItems(body);
    const descripcion = body.descripcion?.trim() || "";
    if (body.tipo === "mesa") {
        const mesa = integer(body.mesa);
        if (!mesa) throw new HttpError(400, "Ingresa un número de mesa válido.");
        return { tipo: "mesa", mesa, descripcion, items };
    }
    if (body.tipo === "domicilio") {
        const cliente = text(body.cliente, "nombre", 100);
        const telefono = text(body.telefono, "teléfono", 24);
        if (!/^\+?[0-9 ()-]+$/.test(telefono) || telefono.replace(/\D/g, "").length < 7) {
            throw new HttpError(400, "Ingresa un teléfono válido.");
        }
        const direccion = text(body.direccion, "dirección", 240);
        const referencia = text(body.referencia, "referencia", 240, false);
        const { costo_domicilio: fee, pago_confirmado = false } = body;
        const cents = Math.round(fee * 100);
        if (!Number.isFinite(fee) || cents < 1 || fee > 100_000_000 || Math.abs(fee * 100 - cents) > 0.00001) {
            throw new HttpError(400, "Ingresa un costo de domicilio mayor que cero con máximo dos decimales.");
        }
        const payment = parsePayment(body);
        if (typeof pago_confirmado !== "boolean" || (pago_confirmado && payment.metodo_transferencia !== 1)) {
            throw new HttpError(400, "Solo la transferencia confirmada puede registrarse pagada al crear el domicilio.");
        }
        return { tipo: "domicilio", cliente, telefono, direccion, referencia, costo_domicilio_centavos: cents,
            ...payment, pago_confirmado, descripcion, items };
    }
    if (body.tipo !== undefined || (body.torre === undefined && body.apartamento === undefined)) {
        throw new HttpError(400, "Selecciona Mesa o Domicilio.");
    }
    const torre = text(body.torre, "torre", 40);
    const apartamento = text(body.apartamento, "apartamento", 40);
    // Keep the same structure for previously saved idempotency keys.
    return { torre, apartamento, ...parsePayment(body), descripcion, items };
}

const methodLabel = method => method === null ? null : method === 1 ? "Transferencia" : "Efectivo";
const now = () => new Date().toISOString().slice(0, 19).replace("T", " ");

function orderResponse(order) {
    const { costo_domicilio_centavos, subtotal_centavos, metodo_transferencia, ...fields } = order;
    const subtotal = subtotal_centavos / 100;
    const total = (subtotal_centavos + costo_domicilio_centavos) / 100;
    return {
        ...fields, metodo_pago: methodLabel(metodo_transferencia), subtotal, total,
        costo_domicilio: costo_domicilio_centavos / 100,
        monto_a_cobrar: order.estado_pago === "pagado" ? 0 : total
    };
}

function registerOrders(router, db, protectDeletion) {
    const product = db.prepare(`
        SELECT p.precio,p.nombre,c.etiqueta FROM productos p JOIN categorias c ON c.id = p.categoria_id
        WHERE p.id = ? AND p.activo = 1 AND c.restaurante_id = ?
    `);
    const nextNumber = db.prepare("UPDATE secuencia_pedidos SET ultimo = ultimo + 1 WHERE id = 1 RETURNING ultimo");
    const openTable = db.prepare("SELECT numero_pedido FROM ordenes WHERE restaurante_id = ? AND tipo = 'mesa' AND mesa = ? AND estado_pago = 'abierto'");
    const insertOrder = db.prepare(`
        INSERT INTO ordenes (restaurante_id, numero_pedido, tipo, estado_pago, mesa, cliente, telefono, direccion, referencia,
                             costo_domicilio_centavos, torre, apartamento, metodo_transferencia, cambio, fecha, fecha_pago)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const insertItem = db.prepare(`
        INSERT INTO orden_items (numero_pedido, producto_id, precio, cantidad, fecha, descripcion, producto_nombre, categoria_nombre)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const findRequest = db.prepare("SELECT huella, respuesta FROM solicitudes_pedido WHERE usuario_id = ? AND clave = ?");
    const saveRequest = db.prepare("INSERT INTO solicitudes_pedido VALUES (?, ?, ?, ?)");
    const orderSelect = `
        SELECT o.*, COALESCE((SELECT SUM(CAST(ROUND(i.precio * 100) AS INTEGER) * i.cantidad)
                               FROM orden_items i WHERE i.numero_pedido = o.numero_pedido), 0) AS subtotal_centavos
        FROM ordenes o WHERE o.restaurante_id = ?
    `;
    const findOrder = db.prepare(orderSelect + " AND o.numero_pedido = ?");
    const allOrders = db.prepare(orderSelect + " ORDER BY o.numero_pedido DESC");
    const allItems = db.prepare(`
        SELECT i.numero_pedido, i.producto_id, i.producto_nombre AS producto, i.categoria_nombre AS categoria,
               i.precio, i.cantidad, i.fecha, i.descripcion
        FROM orden_items i
        WHERE i.numero_pedido IN (SELECT numero_pedido FROM ordenes WHERE restaurante_id = ?)
        ORDER BY i.numero_pedido DESC, i.id
    `);
    const pay = db.prepare(`
        UPDATE ordenes SET estado_pago = 'pagado', metodo_transferencia = ?, cambio = ?, fecha_pago = ?
        WHERE numero_pedido = ? AND restaurante_id = ?
    `);
    const countItems = db.prepare("SELECT COUNT(*) AS total FROM orden_items WHERE numero_pedido = ?");
    const deleteOrder = db.prepare("DELETE FROM ordenes WHERE numero_pedido = ? AND restaurante_id = ?");
    const deleteAll = db.prepare("DELETE FROM ordenes WHERE restaurante_id = ?");

    router.post("/pedidos", (req, res) => {
        const order = parseOrder(req.body);
        const key = req.get("Idempotency-Key");
        if (key !== undefined && !/^[A-Za-z0-9._-]{1,100}$/.test(key)) {
            throw new HttpError(400, "La clave de idempotencia no es válida.");
        }
        const fingerprint = key && createHash("sha256").update(JSON.stringify(order)).digest("hex");
        const { result, created } = transaction(db, () => {
            const previous = key && findRequest.get(req.admin.id, key);
            if (previous) {
                if (previous.huella !== fingerprint) {
                    throw new HttpError(409, "Esta clave ya se usó para un pedido diferente.");
                }
                const result = JSON.parse(previous.respuesta);
                if (!findOrder.get(req.localId, result.numero_pedido)) throw new HttpError(409, "El pedido fue eliminado.");
                return { result, created: false };
            }
            const pricedItems = order.items.map(([id, quantity]) => {
                const record = product.get(id, req.localId);
                if (!record) throw new HttpError(409, `El producto #${id} ya no está disponible.`);
                if (req.body.items.some(line => line.producto_id === id && line.precio_esperado !== undefined &&
                    line.precio_esperado !== record.precio))
                    throw new HttpError(409, "Cambió el precio de " + record.nombre + ". Revisa el carrito antes de confirmar.");
                return { id, quantity, price: record.precio, name: record.nombre, category: record.etiqueta };
            });
            const tipo = order.tipo || "historico";
            const tableAccount = tipo === "mesa" ? openTable.get(req.localId, order.mesa) : null;
            const numero = tableAccount?.numero_pedido ?? nextNumber.get().ultimo;
            const fecha = now();
            if (!tableAccount) {
                const estado = tipo === "mesa" ? "abierto" :
                    tipo === "historico" || order.pago_confirmado ? "pagado" : "pendiente";
                insertOrder.run(req.localId, numero, tipo, estado, order.mesa ?? null, order.cliente ?? null,
                    order.telefono ?? null, order.direccion ?? null, order.referencia ?? null,
                    order.costo_domicilio_centavos ?? 0, order.torre ?? null, order.apartamento ?? null,
                    order.metodo_transferencia ?? null, order.cambio ?? null, fecha, estado === "pagado" ? fecha : null);
            }
            for (const item of pricedItems) {
                insertItem.run(numero, item.id, item.price, item.quantity, fecha, order.descripcion, item.name, item.category);
            }
            const { estado_pago, metodo_pago, subtotal, total, costo_domicilio, monto_a_cobrar } =
                orderResponse(findOrder.get(req.localId, numero));
            const result = {
                mensaje: tableAccount ? "Productos agregados a la cuenta." : "Pedido creado correctamente",
                numero_pedido: numero, tipo, estado_pago, metodo_pago, subtotal, total, costo_domicilio, monto_a_cobrar
            };
            if (key) saveRequest.run(req.admin.id, key, fingerprint, JSON.stringify(result));
            return { result, created: !tableAccount };
        });
        res.status(created ? 201 : 200).json(result);
    });

    router.get(["/pedidos", "/pedidos/resumen"], (req, res) => {
        const result = transaction(db, () => {
            const orders = new Map(allOrders.all(req.localId).map(record => [record.numero_pedido, {
                ...orderResponse(record), descripcion: "", items: []
            }]));
            const rows = allItems.all(req.localId);
            if (req.path === "/pedidos") {
                return rows.map(item => {
                    const { torre, apartamento, tipo, mesa, metodo_pago, cambio, estado_pago } = orders.get(item.numero_pedido);
                    return { ...item, torre, apartamento, tipo, mesa, metodo_pago, cambio, estado_pago };
                });
            }
            for (const { numero_pedido, ...item } of rows) {
                const order = orders.get(numero_pedido);
                if (!order.items.length) order.descripcion = item.descripcion;
                order.items.push(item);
            }
            return [...orders.values()];
        }, "DEFERRED");
        res.json(result);
    });

    router.post("/pedidos/:numero/cobrar", (req, res) => {
        const numero = integer(req.params.numero);
        if (!numero) throw new HttpError(400, "Indica un número de pedido válido.");
        const { total_esperado } = req.body || {};
        if (total_esperado !== undefined && (!Number.isFinite(total_esperado) || total_esperado < 0)) {
            throw new HttpError(400, "Indica un total esperado válido.");
        }
        const result = transaction(db, () => {
            const current = findOrder.get(req.localId, numero);
            if (!current) throw new HttpError(404, "Pedido no encontrado.");
            if (current.tipo === "historico") throw new HttpError(409, "Este pedido ya está en el historial.");
            const { metodo_transferencia, cambio } = parsePayment(req.body || {});
            if (current.metodo_transferencia !== null && current.metodo_transferencia !== metodo_transferencia) {
                throw new HttpError(409, "Usa el método de pago registrado en este pedido.");
            }
            const order = orderResponse(current);
            if (total_esperado !== undefined && Math.round(total_esperado * 100) !== Math.round(order.total * 100)) {
                throw new HttpError(409, "El total de la cuenta cambió. Actualiza el pedido antes de cobrar.");
            }
            if (current.estado_pago === "pagado") return order;
            pay.run(metodo_transferencia, req.body.cambio === undefined ? current.cambio : cambio, now(), numero, req.localId);
            return orderResponse(findOrder.get(req.localId, numero));
        });
        res.json({ mensaje: "Pago registrado.", ...result });
    });

    router.delete("/pedidos/eliminar_por_numero", ...protectDeletion, (req, res) => {
        const numero = integer(req.body?.numero_pedido);
        if (!numero) throw new HttpError(400, "Indica un número de pedido válido.");
        const eliminados = transaction(db, () => {
            const { total } = countItems.get(numero);
            if (!deleteOrder.run(numero, req.localId).changes) throw new HttpError(404, "Pedido no encontrado.");
            return total;
        });
        res.json({ mensaje: `Pedido #${numero} eliminado.`, eliminados });
    });
    const countAll = db.prepare("SELECT COUNT(*) AS total FROM orden_items JOIN ordenes USING(numero_pedido) WHERE restaurante_id = ?");
    router.delete("/pedidos/eliminar_todos", ...protectDeletion, (req, res) => {
        const eliminados = transaction(db, () => {
            const { total } = countAll.get(req.localId);
            deleteAll.run(req.localId);
            return total;
        });
        res.json({ mensaje: "Se eliminaron todos los pedidos.", eliminados });
    });
}

module.exports = { registerOrders };
