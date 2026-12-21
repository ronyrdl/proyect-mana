import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { navigate, pendingOrderKey, useApp, useResource } from "./state.jsx";
import { cartTotal, Empty, Heading, Icon, Modal, money, normalize, PaymentOptions, Resource, Search } from "./ui.jsx";

export function Catalog({ category }) {
    const products = useResource("/menu");
    const [query, setQuery] = useState("");
    const { changeQuantity, notify, submitting } = useApp();
    return <>
        <Heading label="Toma de pedidos" title="¿Qué van a pedir?"><div className="actions">
            <a className="btn" href="#editar-menu">Editar menú</a>
            <a className="btn" href="#categorias">Deshabilitar producto</a></div></Heading>
        <Resource {...products}>{catalog => {
            const available = catalog.filter(product => product.activa);
            const categories = [...new Set(available.map(product => product.categoria))];
            const selected = categories.find(name => normalize(name) === normalize(category));
            const matches = available.filter(product => (!selected || selected === product.categoria) &&
                normalize(`${product.nombre} ${product.descripcion || ""}`).includes(normalize(query.trim())));
            return <>
                <div className="catalog-controls">
                    <Search label="Buscar productos" value={query} onChange={setQuery}/>
                    <nav className="filters" aria-label="Categorías del menú">
                        {["", ...categories].map(name => <a key={name} href={name ? "#menu/" + encodeURIComponent(name) : "#menu"} className={(name || undefined) === selected ? "active" : ""} aria-current={(name || undefined) === selected ? "true" : undefined}>{name || "Todos"}</a>)}
                    </nav>
                </div>
                {matches.length ? <div className="product-grid">{matches.map(product =>
                    <motion.button className="product-button" key={product.id} type="button" disabled={submitting}
                        whileTap={{ scale: .97 }} aria-label={`Agregar ${product.nombre}, ${product.categoria}, ${money(product.precio)}`}
                        onClick={() => { if (changeQuantity(product, 1)) notify(`${product.nombre} agregado al carrito.`); }}>
                        <span><strong>{product.nombre}</strong>
                            {!selected && <small className="product-category">{product.categoria}</small>}
                            <small>{money(product.precio)}</small></span>
                        <Icon name="plus"/>
                    </motion.button>)}</div> : <Empty>No se encontraron productos disponibles.</Empty>}
            </>;
        }}</Resource>
    </>;
}

const emptyDraft = { tipo: "mesa", mesa: "", cliente: "", telefono: "", direccion: "", referencia: "", costo_domicilio: "", descripcion: "" };

export function Checkout() {
    const { cart, syncCart, changeQuantity, draft, setDraft, submitting, setSubmitting, clearCart, api, notify } = useApp();
    const [step, setStep] = useState("details");
    const [method, setMethod] = useState("0");
    const [confirmed, setConfirmed] = useState(false);
    const [cashTender, setCashTender] = useState("");
    const [error, setError] = useState("");
    const [result, setResult] = useState(null);
    const menu = useResource("/menu");
    useEffect(() => { if (menu.data) syncCart(menu.data); }, [menu.data, syncCart]);
    const orders = useResource("/pedidos/resumen");
    const details = { ...emptyDraft, ...draft };
    const table = details.tipo === "mesa";
    const open = table && orders.data?.find(order => order.tipo === "mesa" && order.mesa === Number(details.mesa) && order.estado_pago === "abierto");
    const subtotal = cartTotal(cart);
    const fee = table ? 0 : Number(details.costo_domicilio) || 0;
    const total = (Math.round(subtotal * 100) + Math.round(fee * 100)) / 100;
    const update = (name, value) => setDraft(current => ({ ...emptyDraft, ...current, [name]: value }));
    const field = (name, label, props = {}) => <label className="field">{label}<input name={name} value={details[name]} onChange={event => update(name, event.target.value)} {...props}/></label>;

    async function submit(event) {
        event.preventDefault();
        if (submitting || !cart.length) return;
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
            const order = await api("/pedidos", { method: "POST", body, key: pendingOrderKey(body) });
            sessionStorage.removeItem("mana-pending-order");
            clearCart();
            setDraft(emptyDraft);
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
        <div className="checkout-grid">
            <section className="panel"><p className="eyebrow">Productos</p><h2>{cart.length} {cart.length === 1 ? "referencia" : "referencias"}</h2>
                {cart.length ? <ul className="cart-items"><AnimatePresence initial={false}>{cart.map(item =>
                    <motion.li layout key={item.id} exit={{ opacity: 0, x: -12 }}>
                        <div><strong>{item.nombre}</strong><small>{money(item.precio)} c/u</small></div>
                        <div className="quantity">
                            <button className="icon-btn" type="button" aria-label={`Quitar una unidad de ${item.nombre}`} disabled={submitting} onClick={() => changeQuantity(item, -1)}>−</button>
                            <span>{item.cantidad}</span>
                            <button className="icon-btn" type="button" aria-label={`Agregar una unidad de ${item.nombre}`} disabled={submitting || item.cantidad >= 99} onClick={() => changeQuantity(item, 1)}>+</button>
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
                            {field("costo_domicilio", "Costo de envío (COP)", {type: "number", min: ".01", max: "100000000", step: ".01", required: true})}
                        </>}
                        <label className="field">Notas del pedido<textarea value={details.descripcion} maxLength={500} onChange={event => update("descripcion", event.target.value)}/></label>
                        <button className="btn primary full" type="submit" disabled={submitting || !cart.length}>{submitting ? "Registrando…" : table ? (open ? "Agregar a la cuenta" : "Registrar pedido de mesa") : "Continuar al pago"}<Icon name="chevron"/></button>
                    </motion.div> : <motion.div className="stack" key="payment" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
                        <p className="eyebrow">Pago del domicilio</p><h2>¿Cómo va a pagar?</h2>
                        <PaymentOptions value={method} onChange={event => { setMethod(event.target.value); setConfirmed(false); }}/>
                        {method === "1" ? <label className="check"><input type="checkbox" checked={confirmed} onChange={event => setConfirmed(event.target.checked)}/> Transferencia recibida</label> :
                            <label className="field">¿Con cuánto paga? (opcional)<input type="number" value={cashTender} min="0" max="100000000" step=".01" onChange={event => setCashTender(event.target.value)}/></label>}
                        <p className="callout">{method === "0" ? "El comprobante indicará cuánto debe cobrar el domiciliario." :
                            confirmed ? "El comprobante indicará que ya está pagado." : "El pedido quedará pendiente hasta que confirmes la transferencia."}</p>
                        <button className="btn primary full" type="submit" disabled={submitting || !cart.length}>{submitting ? "Registrando…" : "Confirmar domicilio"}<Icon name="chevron"/></button>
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
            <div className="actions"><button className="btn primary" onClick={() => navigate("comprobante", result.numero_pedido)}>Ver comprobante</button>
                <button className="btn" onClick={() => navigate("pedidos")}>Ver pedidos</button>
                <button className="btn" onClick={() => setResult(null)}>Listo</button></div>
        </Modal>}
    </>;
}
