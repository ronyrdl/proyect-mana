import { useCashStatus } from "../cash/hooks/useCash.js";
import { useResource } from "../../shared/hooks/useResource.js";
import { CashDetail, CashTender, changeDue } from "./CashTender.jsx";
import { MoneyInput } from "../../shared/MoneyInput.jsx";
import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { navigate, pendingOrderKey, useApp } from "../../shared/state.jsx";
import { ProductCategory, cartTotal, Heading, Icon, Modal, money, PaymentOptions } from "../../shared/ui.jsx";

const emptyDraft = { tipo: "mesa", mesa: "", cliente: "", telefono: "", direccion: "", referencia: "", costo_domicilio: "", descripcion: "" };

export function Checkout() {
    const { cart, syncCart, changeQuantity, draft, setDraft, submitting, setSubmitting, clearCart, services, notify } = useApp();
    const [step, setStep] = useState("details");
    const [method, setMethod] = useState("0");
    const [confirmed, setConfirmed] = useState(false);
    const [cashTender, setCashTender] = useState("");
    const [error, setError] = useState("");
    const [result, setResult] = useState(null);
    const cash = useCashStatus();
    const closed = cash.data?.actual === null;
    const menu = useResource(services.catalog.available);
    useEffect(() => { if (menu.data) syncCart(menu.data); }, [menu.data, syncCart]);
    const orders = useResource(services.orders.tables);
    const unavailable = menu.data && cart.some(item => !menu.data.some(p => p.id === item.id && p.activa));
    const details = { ...emptyDraft, ...draft };
    const table = details.tipo === "mesa";
    const open = table && orders.data?.find(order => order.tipo === "mesa" && order.mesa === Number(details.mesa) && order.estado_pago === "abierto");
    const subtotal = cartTotal(cart);
    const fee = table ? 0 : Number(details.costo_domicilio) || 0;
    const total = (Math.round(subtotal * 100) + Math.round(fee * 100)) / 100;
    const short = !table && step === "payment" && method === "0" && cashTender !== "" && changeDue(cashTender, total) < 0;
    const update = (name, value) => setDraft(current => ({ ...emptyDraft, ...current, [name]: value }));
    const field = (name, label, props = {}) => <label className="field">{label}<input name={name} value={details[name]} onChange={event => update(name, event.target.value)} {...props}/></label>;

    async function submit(event) {
        event.preventDefault();
        if (short || submitting || closed || unavailable || !cart.length) return;
        setError("");
        if (!table && step === "details") {
            setStep("payment");
            return;
        }
        const body = {
            tipo: details.tipo, descripcion: details.descripcion,
            items: cart.map(item => ({ producto_id: item.id, cantidad: item.cantidad, precio_esperado: item.precio }))
        };
        if (table) body.mesa = Number(details.mesa);
        else Object.assign(body, {
            cliente: details.cliente, telefono: details.telefono, direccion: details.direccion, referencia: details.referencia,
            costo_domicilio: fee, metodo_transferencia: Number(method), cambio: method === "0" ? Number(cashTender || 0) : 0,
            pago_confirmado: method === "1" && confirmed
        });
        setSubmitting(true);
        try {
            const order = await services.orders.create(body, pendingOrderKey(body));
            sessionStorage.removeItem("mana-pending-order");
            clearCart();
            setDraft(emptyDraft);
            setCashTender("");
            setConfirmed(false);
            setMethod("0");
            setStep("details");
            notify(order.mensaje);
            setResult(order);
        } catch (error) {
            setError(error.message);
            if (error.status === 409) {
                await menu.reload();
                setConfirmed(false);
            }
        } finally {
            setSubmitting(false);
        }
    }

    return <>
        <Heading label="Nuevo pedido" title={step === "payment" ? "Define el pago" : "Revisa y completa el pedido"}>
            <a className="btn" href="#menu">Seguir agregando</a>
        </Heading>
        {unavailable && <p className="error" role="alert">Retira del carrito los productos o promociones que ya no están disponibles.</p>}
        {closed && <a className="btn primary" href="#caja">Abrir caja para registrar pedidos →</a>}
        <div className="checkout-grid">
            <section className="panel"><p className="eyebrow">Productos</p><h2>{cart.length} {cart.length === 1 ? "referencia" : "referencias"}</h2>
                {cart.length ? <ul className="cart-items"><AnimatePresence initial={false}>{cart.map(item =>
                    <motion.li layout key={item.id} exit={{ opacity: 0, x: -12 }}>
                        <div><strong>{item.nombre}</strong><ProductCategory category={item.categoria}/>{menu.data && !menu.data.some(p => p.id === item.id && p.activa) && <small className="error">No disponible</small>}{item.combo && <small>{item.combo}</small>}<small>{money(item.precio)} c/u</small></div>
                        <div className="quantity">
                            <button className="icon-btn" type="button" aria-label={`Quitar una unidad de ${item.nombre}, ${item.categoria || "Sin categoría"}`} disabled={submitting} onClick={() => changeQuantity(item, -1)}>−</button>
                            <span>{item.cantidad}</span>
                            <button className="icon-btn" type="button" aria-label={`Agregar una unidad de ${item.nombre}, ${item.categoria || "Sin categoría"}`} disabled={submitting || item.cantidad >= 99} onClick={() => changeQuantity(item, 1)}>+</button>
                        </div><strong className="line-total">{money(item.precio * item.cantidad)}</strong>
                    </motion.li>)}</AnimatePresence></ul> : <p className="muted">Todavía no hay productos en el carrito.</p>}
            </section>
            <form className="panel checkout-form" onSubmit={submit}>
                <AnimatePresence mode="wait" initial={false}>
                    {step === "details" ? <motion.div className="stack" key="details" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
                        <p className="eyebrow">Tipo de servicio</p><h2>¿Es para mesa o domicilio?</h2>
                        <fieldset className="plain-fieldset"><legend className="sr-only">Tipo de servicio</legend><div className="choices">
                            <label><input type="radio" name="tipo" value="mesa" checked={table} onChange={() => update("tipo", "mesa")}/> Mesa</label>
                            <label><input type="radio" name="tipo" value="domicilio" checked={!table} onChange={() => update("tipo", "domicilio")}/> Domicilio</label>
                        </div></fieldset>
                        {table ? <>
                            {field("mesa", "Número de mesa", {type: "number", min: 1, step: 1, required: true})}
                            {open && <p className="callout">Los productos se agregarán a la cuenta abierta de la mesa {open.mesa}.</p>}
                        </> : <>
                            <div className="fields-grid">{field("cliente", "Nombre", {maxLength: 100, required: true})}{field("telefono", "Teléfono", {type: "tel", maxLength: 24, required: true})}</div>
                            {field("direccion", "Dirección", {maxLength: 240, required: true})}
                            {field("referencia", "Referencia opcional", {maxLength: 240})}
                            <label className="field">Costo de envío (COP)<MoneyInput min={0.01} required defaultValue={details.costo_domicilio}
                                onValue={value => update("costo_domicilio", value)}/></label>
                        </>}
                        <label className="field">Notas del pedido<textarea value={details.descripcion} maxLength={500} onChange={event => update("descripcion", event.target.value)}/></label>
                        <button className="btn primary full" type="submit" disabled={submitting || closed || unavailable || !cart.length}>{submitting ? "Registrando…" : table ? (open ? "Agregar a la cuenta" : "Registrar pedido de mesa") : "Continuar al pago"}<Icon name="chevron"/></button>
                    </motion.div> : <motion.div className="stack" key="payment" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
                        <p className="eyebrow">Pago del domicilio</p><h2>¿Cómo va a pagar?</h2>
                        <PaymentOptions value={method} onChange={event => { setMethod(event.target.value); setConfirmed(false); }}/>
                        {method === "1" ? <label className="check"><input type="checkbox" checked={confirmed} onChange={event => setConfirmed(event.target.checked)}/> Transferencia recibida</label> :
                            <CashTender delivery total={total} value={cashTender} onValue={setCashTender}/>}
                        <p className="callout">{method === "0" ? "El comprobante indicará cuánto debe cobrar el domiciliario." :
                            confirmed ? "El comprobante indicará que ya está pagado." : "El pedido quedará pendiente hasta que confirmes la transferencia."}</p>
                        <button className="btn primary full" type="submit" disabled={short || submitting || closed || unavailable || !cart.length}>{submitting ? "Registrando…" : "Confirmar domicilio"}<Icon name="chevron"/></button>
                        <button className="btn full" type="button" disabled={submitting} onClick={() => { setError(""); setStep("details"); }}>Editar entrega</button>
                    </motion.div>}
                </AnimatePresence>
                {error && <p className="error" role="alert">{error}</p>}
                <dl className="totals">
                    <div><dt>Subtotal</dt><dd>{money(subtotal)}</dd></div>
                    {!table && <div><dt>Envío</dt><dd>{money(fee)}</dd></div>}
                    <div className="grand-total"><dt>Total {table ? "de esta ronda" : ""}</dt><dd>{money(total)}</dd></div>
                </dl>
            </form>
        </div>
        {result && <Modal title={`Pedido #${result.numero_pedido} registrado`} onClose={() => setResult(null)}>
            <p>Total {result.tipo === "mesa" ? "de la cuenta" : "del pedido"} · <strong>{money(result.total)}</strong></p>
            <CashDetail order={result}/>
            <div className="actions"><button className="btn primary" onClick={() => navigate("comprobante", result.numero_pedido)}>Ver comprobante</button>
                <button className="btn" onClick={() => navigate("pedidos")}>Ver pedidos</button>
                <button className="btn" onClick={() => setResult(null)}>Listo</button></div>
        </Modal>}
    </>;
}
