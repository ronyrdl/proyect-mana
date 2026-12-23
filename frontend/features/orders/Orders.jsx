import { useCashStatus } from "../cash/hooks/useCash.js";
import { useOrderPage } from "./useOrderPage.js";
import { CashDetail, CashTender, changeDue } from "./CashTender.jsx";
import { useState } from "react";
import { motion } from "motion/react";
import { navigate, useApp } from "../../shared/state.jsx";
import { ProductCategory, Badge, destination, Empty, Heading, Icon, Modal, money, PaymentOptions, Resource, Search, subDestination, timestamp } from "../../shared/ui.jsx";

export function OrderAction({ action, order, onClose, onDone }) {
    const { services, notify, admin } = useApp();
    const [method, setMethod] = useState(order?.metodo_pago === "Transferencia" ? "1" : order?.metodo_pago === "Efectivo" ? "0" : "");
    const [pending, setPending] = useState(false);
    const [error, setError] = useState("");
    const paying = action === "pay";
    const [tender, setTender] = useState(order?.cambio ? String(order.cambio) : "");
    const cash = paying && method === "0";
    const short = cash && (tender === "" || changeDue(tender, order.total) < 0);
    const title = paying ? (order.tipo === "mesa" ? `Cobrar mesa ${order.mesa}` :
        order.metodo_pago === "Transferencia" ? "Confirmar transferencia" : "Registrar efectivo recibido")
        : order ? `Eliminar pedido #${order.numero_pedido}` : "Eliminar todos los pedidos";
    return <Modal title={title} onClose={() => { if (!pending) onClose(); }}>
        <form className="stack" onSubmit={async event => {
            event.preventDefault();
            if (pending || short) return;
            const fields = new FormData(event.currentTarget);
            setPending(true);
            setError("");
            const body = paying ? { metodo_transferencia: Number(method), total_esperado: order.total, ...(cash ? { cambio: Number(tender) } : {}) }
                : { numero_pedido: order?.numero_pedido, pin: fields.get("pin"),
                    motivo: fields.get("motivo"), observacion: fields.get("observacion") };
            try {
                const result = await (paying ? services.orders.collect(order.numero_pedido, body)
                    : order ? services.orders.remove(body) : services.orders.removeAll(body));
                notify(result.vuelto != null ? result.mensaje + " Vuelto · " + money(result.vuelto) : result.mensaje);
                onClose();
                onDone();
            } catch (error) {
                setError(error.message);
            } finally {
                setPending(false);
            }
        }}>
            {paying ? <>
                {order.tipo === "domicilio" && <p>Productos {money(order.subtotal)} + domicilio {money(order.costo_domicilio)}</p>}
                <p>Pedido #{order.numero_pedido} · Total <strong>{money(order.total)}</strong></p>
                {order.tipo === "mesa" ? <PaymentOptions value={method} onChange={event => setMethod(event.target.value)}/> :
                    <p className="muted">Confirma cuando hayas recibido el pago completo por {order.metodo_pago.toLowerCase()}.</p>}
                {cash && <CashTender total={order.total} value={tender} onValue={setTender}/>}
            </> : <>
                <p>{order ? "El pedido saldrá de las ventas y quedará en la auditoría." : "Se eliminarán todos los pedidos, incluidas las cuentas abiertas. Cada eliminación quedará en la auditoría."}</p>
                <p className="muted">Responsable · @{admin.usuario}</p>
                <label className="field">Motivo de eliminación<input name="motivo" required maxLength={120}
                    placeholder="Ej. Pedido duplicado"/></label>
                <label className="field">Observación (opcional)<textarea name="observacion" maxLength={500}/></label>
                <label className="field">PIN de eliminación<input name="pin" type="password" inputMode="numeric" maxLength={12} required/></label>
            </>}
            {error && <p className="error" role="alert">{error}</p>}
            <div className="actions"><button className={paying ? "btn primary" : "btn danger"} disabled={pending || short} type="submit">
                {pending ? "Procesando…" : paying ? "Confirmar pago" : "Confirmar eliminación"}
            </button><button className="btn" type="button" disabled={pending} onClick={onClose}>Cancelar</button></div>
        </form>
    </Modal>;
}

export function ProductLines({ items }) {
    return <ul className="receipt-lines">{items.map((item, index) => <li key={index}>
        <span>{item.cantidad} × {item.producto || "Producto archivado"}<ProductCategory category={item.categoria}/>{item.descripcion && <small>{item.descripcion}</small>}</span>
        <strong>{money(item.precio * item.cantidad)}</strong>
    </li>)}</ul>;
}

export function RecentOrders({ orders }) {
    return <section className="panel recent">
        <div className="heading compact"><div><h2>Últimos pedidos</h2></div><a className="btn small" href="#pedidos">Ver todos</a></div>
        {orders.length ? orders.slice(0, 4).map(order =>
            <a className="recent-row" href={`#pedidos/${order.numero_pedido}`} key={order.numero_pedido}>
                <span className="order-number">#{order.numero_pedido}</span>
                <span><strong>{destination(order)}</strong><small>{subDestination(order)}</small></span>
                <Badge order={order}/><strong>{money(order.total)}</strong>
            </a>) : <p className="muted">Todavía no hay pedidos.</p>}
    </section>;
}

export function Orders({ selected }) {
    const { setDraft, admin } = useApp();
    const cash = useCashStatus();
    const closed = cash.data?.actual === null;
    const [query, setQuery] = useState(selected ? "#" + selected : "");
    const [payment, setPayment] = useState("");
    const { resource, pages, setPages } = useOrderPage(query, payment, cash.reload);
    const [open, setOpen] = useState(Number(selected) || null);
    const [action, setAction] = useState(null);
    const manager = admin.rol === "admin";
    return <>
        <Heading label="Control operativo" title="Pedidos"><div className="actions">{manager && <a className="btn" href="#auditoria">Auditoría</a>}<a className="btn primary" href="#nuevo"><Icon name="plus"/> Nuevo pedido</a></div></Heading>
        {closed && <a className="btn" href="#caja">Abrir caja para cobrar o registrar pedidos →</a>}
        <div className="toolbar">
            <Search label="Número, mesa o cliente" value={query} onChange={setQuery}/>
            <select aria-label="Estado o método de pago" value={payment} onChange={event => { setPages([]); setPayment(event.target.value); }}>
                <option value="">Todos los pedidos</option><option value="pending">Por cobrar</option><option>Efectivo</option><option>Transferencia</option>
            </select>
        </div>
        <Resource {...resource}>{({ data: matches, next }) => {
            return <>
                {pages.length > 0 && <button className="btn small" onClick={() => setPages(pages.slice(0, -1))}>← Anterior</button>}
                {matches.length ? <div className="orders-panel panel">
                <div className="order-grid order-labels" aria-hidden="true"><span>Pedido</span><span>Cliente / Destino</span><span>Estado</span><span>Pago</span><span>Total</span></div>
                {matches.map(order => {
                    const expanded = open === order.numero_pedido;
                    return <section className="order-row" key={order.numero_pedido}>
                        <button className="order-grid order-toggle" type="button" aria-expanded={expanded} aria-controls={`pedido-${order.numero_pedido}`}
                            onClick={() => setOpen(expanded ? null : order.numero_pedido)}>
                            <span className="order-number">#{order.numero_pedido}</span>
                            <span><strong>{destination(order)}</strong><small>{subDestination(order)}</small></span>
                            <Badge order={order}/><span className="order-method">{order.metodo_pago || "Por definir"}</span><strong>{money(order.total)}</strong>
                        </button>
                        {expanded && <motion.div className="order-detail" id={`pedido-${order.numero_pedido}`} initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }}>
                            <div><p className="eyebrow">Productos</p><ProductLines items={order.items}/></div>
                            <div className="order-meta"><p className="eyebrow">Datos del pedido</p><p>{timestamp(order.fecha)}</p>
                                {order.tipo === "domicilio" && <><p>{order.direccion} · {order.telefono}</p>{order.referencia && <p>{order.referencia}</p>}<p>Envío · {money(order.costo_domicilio)}</p></>}
                                <CashDetail order={order}/>
                                <div className="actions">
                                    {order.estado_pago === "abierto" && <button className="btn small" onClick={() => { setDraft({ tipo: "mesa", mesa: String(order.mesa) }); navigate("nuevo"); }}>Agregar ronda</button>}
                                    {order.estado_pago !== "pagado" && !closed && <button className="btn primary small" onClick={() => setAction({ action: "pay", order })}>{order.tipo === "mesa" ? "Cobrar mesa" : order.metodo_pago === "Transferencia" ? "Confirmar transferencia" : "Registrar pago"}</button>}
                                    <a className="btn small" href={`#comprobante/${order.numero_pedido}`}><Icon name="print"/> Comprobante</a>
                                    {order.caja_cerrada ? <small className="muted">Caja cerrada</small> : <button className="btn danger small" aria-label={`Eliminar pedido #${order.numero_pedido}`} onClick={() => setAction({ action: "delete", order })}><Icon name="trash"/></button>}
                                </div>
                            </div>
                        </motion.div>}
                    </section>;
                })}
            </div> : <Empty>No hay pedidos que coincidan.</Empty>}
                {next && <button className="btn small" onClick={() => setPages([...pages, next])}>Siguiente →</button>}
            </>;
        }}</Resource>
        {action && <OrderAction {...action} onClose={() => setAction(null)} onDone={resource.reload}/>}
    </>;
}
