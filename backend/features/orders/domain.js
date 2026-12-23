const { HttpError } = require("../../shared/http");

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
    if (!Number.isFinite(cash) || cash < 0 || cash > 100_000_000 || Math.round(cash * 100) / 100 !== cash || (metodo_transferencia === 1 && cash !== 0)) {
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
        vuelto: metodo_transferencia === 0 && order.cambio > 0 && order.cambio >= total
            ? (Math.round(order.cambio * 100) - subtotal_centavos - costo_domicilio_centavos) / 100 : null,
        ...fields, metodo_pago: methodLabel(metodo_transferencia), subtotal, total,
        costo_domicilio: costo_domicilio_centavos / 100,
        monto_a_cobrar: order.estado_pago === "pagado" ? 0 : total
    };
}

module.exports = { integer, parseOrder, parsePayment, now, orderResponse };
