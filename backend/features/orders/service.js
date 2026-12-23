const { archive } = require("../audit");
const { requireShift, assignPayment } = require("../cash/repository");
const { prepareOrders } = require("./repository");
const { createHash } = require("node:crypto");
const { transaction } = require("../../infrastructure/database");
const { HttpError } = require("../../shared/http");

const { integer, parseOrder, parsePayment, now, orderResponse } = require("./domain");

function operational(order) {
    return order && order.tipo !== "historico" &&
        (order.estado_pago !== "pagado" || (order.caja_id && !order.caja_cerrada));
}

function createOrderService(db) {
    const {
        product, nextNumber, openTable, insertOrder, insertItem, findRequest,
        saveRequest, findOrder, hasClosed, pay,
        countItems, deleteOrder, deleteAll, countAll
    } = prepareOrders(db);

    function create(context) {
        const order = parseOrder(context.body);
        if (context.admin.rol === "empleado" && !["mesa", "domicilio"].includes(order.tipo))
            throw new HttpError(403, "Selecciona mesa o domicilio.");
        const key = context.key;
        if (key !== undefined && !/^[A-Za-z0-9._-]{1,100}$/.test(key)) {
            throw new HttpError(400, "La clave de idempotencia no es válida.");
        }
        const fingerprint = key && createHash("sha256").update(JSON.stringify(order)).digest("hex");
        const { result, created } = transaction(db, () => {
            const previous = key && findRequest.get(context.admin.id, key);
            if (previous) {
                if (previous.huella !== fingerprint) {
                    throw new HttpError(409, "Esta clave ya se usó para un pedido diferente.");
                }
                const result = JSON.parse(previous.respuesta);
                const existing = findOrder.get(context.localId, result.numero_pedido);
                if (context.admin.rol === "empleado" && !operational(existing))
                    throw new HttpError(409, "El pedido ya no está disponible.");
                if (!existing) throw new HttpError(409, "El pedido fue eliminado.");
                return { result, created: false };
            }
            const shift = requireShift(db, context.localId);
            const pricedItems = order.items.map(([id, quantity]) => {
                const record = product.get(id, context.localId);
                if (!record) throw new HttpError(409, `El producto #${id} ya no está disponible.`);
                if (context.body.items.some(line => line.producto_id === id && line.precio_esperado !== undefined &&
                    line.precio_esperado !== record.precio))
                    throw new HttpError(409, "Cambió el precio de " + record.nombre + ". Revisa el carrito antes de confirmar.");
                return { id, quantity, price: record.precio, name: record.nombre, category: record.contenido ? "Promociones" : record.etiqueta, combo: record.contenido };
            });
            const tipo = order.tipo || "historico";
            const tableAccount = tipo === "mesa" ? openTable.get(context.localId, order.mesa) : null;
            const numero = tableAccount?.numero_pedido ?? nextNumber.get().ultimo;
            const fecha = now();
            if (!tableAccount) {
                const estado = tipo === "mesa" ? "abierto" :
                    tipo === "historico" || order.pago_confirmado ? "pagado" : "pendiente";
                insertOrder.run(context.localId, numero, tipo, estado, order.mesa ?? null, order.cliente ?? null,
                    order.telefono ?? null, order.direccion ?? null, order.referencia ?? null,
                    order.costo_domicilio_centavos ?? 0, order.torre ?? null, order.apartamento ?? null,
                    order.metodo_transferencia ?? null, order.cambio ?? null, fecha, estado === "pagado" ? fecha : null);
            }
            if (tipo !== "mesa") assignPayment(db, context.localId, numero, shift);
            for (const item of pricedItems) {
                insertItem.run(numero, item.id, item.price, item.quantity, fecha, [item.combo, order.descripcion].filter(Boolean).join(" · "), item.name, item.category);
            }
            const { estado_pago, metodo_pago, subtotal, total, costo_domicilio, monto_a_cobrar, cambio, vuelto } =
                orderResponse(findOrder.get(context.localId, numero));
            if (tipo === "domicilio" && cambio > 0 && cambio < total)
                throw new HttpError(400, "El efectivo debe cubrir los productos y el domicilio.");
            const result = {
                mensaje: tableAccount ? "Productos agregados a la cuenta." : "Pedido creado correctamente",
                numero_pedido: numero, tipo, estado_pago, metodo_pago, subtotal, total, costo_domicilio, monto_a_cobrar, cambio, vuelto
            };
            if (key) saveRequest.run(context.admin.id, key, fingerprint, JSON.stringify(result));
            return { result, created: !tableAccount };
        });
        return { created, result };
    }

    function collect(context) {
        const numero = integer(context.params.numero);
        if (!numero) throw new HttpError(400, "Indica un número de pedido válido.");
        const { total_esperado } = context.body || {};
        if (total_esperado !== undefined && (!Number.isFinite(total_esperado) || total_esperado < 0)) {
            throw new HttpError(400, "Indica un total esperado válido.");
        }
        const result = transaction(db, () => {
            const current = findOrder.get(context.localId, numero);
            if (!current || (context.admin.rol === "empleado" && !operational(current))) throw new HttpError(404, "Pedido no encontrado.");
            if (current.tipo === "historico") throw new HttpError(409, "Este pedido ya está en el historial.");
            const { metodo_transferencia, cambio } = parsePayment(context.body || {});
            if (current.metodo_transferencia !== null && current.metodo_transferencia !== metodo_transferencia) {
                throw new HttpError(409, "Usa el método de pago registrado en este pedido.");
            }
            const order = orderResponse(current);
            if (total_esperado !== undefined && Math.round(total_esperado * 100) !== Math.round(order.total * 100)) {
                throw new HttpError(409, "El total de la cuenta cambió. Actualiza el pedido antes de cobrar.");
            }
            if (current.estado_pago === "pagado") return order;
            const shift = requireShift(db, context.localId);
            // Los clientes anteriores omiten el efectivo recibido cuando el pago es exacto.
            const received = context.body.cambio === undefined ? (current.cambio || order.total) : cambio;
            if (metodo_transferencia === 0 && received < order.total)
                throw new HttpError(400, "El efectivo recibido es menor que el total.");
            pay.run(metodo_transferencia, metodo_transferencia === 0 ? received : 0, now(), numero, context.localId);
            assignPayment(db, context.localId, numero, shift);
            return orderResponse(findOrder.get(context.localId, numero));
        });
        return { mensaje: "Pago registrado.", ...result };
    }

    function remove(context) {
        const numero = integer(context.body?.numero_pedido);
        if (!numero) throw new HttpError(400, "Indica un número de pedido válido.");
        const eliminados = transaction(db, () => {
            const current = findOrder.get(context.localId, numero);
            if (context.admin.rol === "empleado" && !operational(current))
                throw new HttpError(404, "Pedido no encontrado.");
            if (current?.caja_cerrada)
                throw new HttpError(409, "El pedido pertenece a una caja cerrada.");
            archive(db, context, numero);
            const { total } = countItems.get(numero);
            if (!deleteOrder.run(numero, context.localId).changes) throw new HttpError(404, "Pedido no encontrado.");
            return total;
        });
        return { mensaje: `Pedido #${numero} eliminado.`, eliminados };
    }
    function removeAll(context) {
        const eliminados = transaction(db, () => {
            if (hasClosed.get(context.localId))
                throw new HttpError(409, "El historial contiene pedidos de cajas cerradas.");
            archive(db, context);
            const { total } = countAll.get(context.localId);
            deleteAll.run(context.localId);
            return total;
        });
        return { mensaje: "Se eliminaron todos los pedidos.", eliminados };
    }
    return { create, collect, remove, removeAll };
}

module.exports = { createOrderService };
