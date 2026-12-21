import { useState } from "react";
import { motion } from "motion/react";
import { navigate, useApp, useResource } from "./state.jsx";
import { Badge, Brand, destination, Empty, Heading, Icon, Modal, money, normalize, PaymentOptions, Resource, Search, subDestination, timestamp } from "./ui.jsx";

export function OrderAction({ action, order, onClose, onDone }) {
    const { api, notify } = useApp();
    const [method, setMethod] = useState(order?.metodo_pago === "Transferencia" ? "1" : order?.metodo_pago === "Efectivo" ? "0" : "");
    const [pending, setPending] = useState(false);
    const [error, setError] = useState("");
    const paying = action === "pay";
    const title = paying ? (order.tipo === "mesa" ? `Cobrar mesa ${order.mesa}` :
        order.metodo_pago === "Transferencia" ? "Confirmar transferencia" : "Registrar efectivo recibido")
        : order ? `Eliminar pedido #${order.numero_pedido}` : "Eliminar todos los pedidos";
    return <Modal title={title} onClose={() => { if (!pending) onClose(); }}>
        <form className="stack" onSubmit={async event => {
            event.preventDefault();
            if (pending) return;
            const fields = new FormData(event.currentTarget);
            setPending(true);
            setError("");
            const path = paying ? `/pedidos/${order.numero_pedido}/cobrar` : "/pedidos/" + (order ? "eliminar_por_numero" : "eliminar_todos");
            const body = paying ? { metodo_transferencia: Number(method), total_esperado: order.total }
                : { numero_pedido: order?.numero_pedido, pin: fields.get("pin") };
            try {
                const result = await api(path, { method: paying ? "POST" : "DELETE", body });
                notify(result.mensaje);
                onClose();
                onDone();
            } catch (error) {
                setError(error.message);
            } finally {
                setPending(false);
            }
        }}>
            {paying ? <>
                <p>Pedido #{order.numero_pedido} · Total <strong>{money(order.total)}</strong></p>
                {order.tipo === "mesa" ? <PaymentOptions value={method} onChange={event => setMethod(event.target.value)}/> :
                    <p className="muted">Confirma cuando hayas recibido el pago completo por {order.metodo_pago.toLowerCase()}.</p>}
            </> : <>
                <p>{order ? "Se borrarán los datos de este pedido." : "Se borrarán todos los pedidos y el historial de ventas."}</p>
                <label className="field">PIN de eliminación<input name="pin" type="password" inputMode="numeric" maxLength={12} required/></label>
            </>}
            {error && <p className="error" role="alert">{error}</p>}
            <div className="actions"><button className={paying ? "btn primary" : "btn danger"} disabled={pending} type="submit">
                {pending ? "Procesando…" : paying ? "Confirmar pago" : "Confirmar eliminación"}
            </button><button className="btn" type="button" disabled={pending} onClick={onClose}>Cancelar</button></div>
        </form>
    </Modal>;
}

function ProductLines({ items }) {
    return <ul className="receipt-lines">{items.map((item, index) => <li key={index}>
        <span>{item.cantidad} × {item.producto || "Producto archivado"}{item.descripcion && <small>{item.descripcion}</small>}</span>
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
    const resource = useResource("/pedidos/resumen", 5000);
    const [query, setQuery] = useState("");
    const [payment, setPayment] = useState("");
    const [open, setOpen] = useState(Number(selected) || null);
    const [action, setAction] = useState(null);
    const { setDraft } = useApp();
    return <>
        <Heading label="Control operativo" title="Pedidos"><a className="btn primary" href="#nuevo"><Icon name="plus"/> Nuevo pedido</a></Heading>
        <div className="toolbar">
            <Search label="Número, mesa o cliente" value={query} onChange={setQuery}/>
            <select aria-label="Método de pago" value={payment} onChange={event => setPayment(event.target.value)}>
                <option value="">Todos los métodos</option><option>Efectivo</option><option>Transferencia</option>
            </select>
        </div>
        <Resource {...resource}>{orders => {
            const matches = orders.filter(order => (!payment || order.metodo_pago === payment) &&
                normalize(`#${order.numero_pedido} ${destination(order)} ${subDestination(order)}`).includes(normalize(query.trim())));
            return matches.length ? <div className="orders-panel panel">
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
                                <div className="actions">
                                    {order.estado_pago === "abierto" && <button className="btn small" onClick={() => { setDraft({ tipo: "mesa", mesa: String(order.mesa) }); navigate("nuevo"); }}>Agregar ronda</button>}
                                    {order.estado_pago !== "pagado" && <button className="btn primary small" onClick={() => setAction({ action: "pay", order })}>{order.tipo === "mesa" ? "Cobrar mesa" : order.metodo_pago === "Transferencia" ? "Confirmar transferencia" : "Registrar pago"}</button>}
                                    <a className="btn small" href={`#comprobante/${order.numero_pedido}`}><Icon name="print"/> Comprobante</a>
                                    <button className="btn danger small" aria-label={`Eliminar pedido #${order.numero_pedido}`} onClick={() => setAction({ action: "delete", order })}><Icon name="trash"/></button>
                                </div>
                            </div>
                        </motion.div>}
                    </section>;
                })}
            </div> : <Empty>No hay pedidos que coincidan.</Empty>;
        }}</Resource>
        {action && <OrderAction {...action} onClose={() => setAction(null)} onDone={resource.reload}/>}
    </>;
}

function receiptState(order) {
    if (order.estado_pago === "pagado") return "PAGADO · NO COBRAR";
    if (order.metodo_pago === "Transferencia") return "TRANSFERENCIA PENDIENTE";
    return "COBRAR " + money(order.monto_a_cobrar);
}

export function Receipt({ number }) {
    const resource = useResource("/pedidos/resumen");
    const { notify, admin } = useApp();
    return <>
        <Heading label="Comprobante" title={`Pedido #${number}`}><a className="btn" href={`#pedidos/${number}`}>Volver a pedidos</a></Heading>
        <Resource {...resource}>{records => {
            const order = records.find(item => item.numero_pedido === Number(number));
            if (!order) return <Empty>El pedido ya no está disponible.</Empty>;
            return <div className="receipt-layout">
                <article className="receipt">
                    <header>{admin.restaurante || "Comprobante"}</header>
                    <h2 className="receipt-status">{receiptState(order)}</h2>
                    <div className="receipt-body">
                        <div className="receipt-heading"><strong>#{order.numero_pedido}</strong><span>{timestamp(order.fecha)}</span></div>
                        <section><h3>{order.tipo === "mesa" ? "Mesa" : "Cliente / Destino"}</h3><strong>{destination(order)}</strong>
                            {order.tipo === "domicilio" && <><p>{order.direccion}</p><p>Tel. {order.telefono}</p>{order.referencia && <p>Referencia · {order.referencia}</p>}</>}
                            {order.metodo_pago && <p>{order.metodo_pago}{order.cambio ? " · Paga con " + money(order.cambio) : ""}</p>}
                            {order.estado_pago !== "pagado" && order.metodo_pago === "Transferencia" &&
                                <p>Verifica la transferencia de {money(order.monto_a_cobrar)} antes de entregar.</p>}
                        </section>
                        <section><h3>Productos</h3><ProductLines items={order.items}/></section>
                        <dl className="totals"><div><dt>Subtotal</dt><dd>{money(order.subtotal)}</dd></div>
                            {order.tipo === "domicilio" && <div><dt>Envío</dt><dd>{money(order.costo_domicilio)}</dd></div>}
                            <div className="grand-total"><dt>Total</dt><dd>{money(order.total)}</dd></div>
                        </dl>
                    </div>
                    <footer>Generado con <Brand/></footer>
                </article>
                <div className="receipt-tools">
                    <h2>Comprobante {order.tipo === "domicilio" ? "de entrega" : "del pedido"}</h2>
                    <p className="muted">Imprime el pedido o guárdalo como PDF.</p>
                    <button className="btn primary full" onClick={async () => {
                        const records = await resource.reload(true);
                        if (!records?.some(item => item.numero_pedido === order.numero_pedido)) return notify("No se pudo verificar el estado del pedido.");
                        requestAnimationFrame(() => window.print());
                    }}><Icon name="print"/> Imprimir comprobante</button>
                </div>
            </div>;
        }}</Resource>
    </>;
}
