import { useResource } from "../../shared/hooks/useResource.js";
import { useApp } from "../../shared/state.jsx";
import { Brand, destination, Empty, Heading, Icon, money, Resource, timestamp } from "../../shared/ui.jsx";
import { CashDetail } from "./CashTender.jsx";
import { ProductLines } from "./Orders.jsx";

function receiptState(order) {
    if (order.estado_pago === "pagado") return "PAGADO · NO COBRAR";
    if (order.metodo_pago === "Transferencia") return "TRANSFERENCIA PENDIENTE";
    return "COBRAR " + money(order.monto_a_cobrar);
}

export function Receipt({ number }) {
    const { services, notify, brand } = useApp();
    const resource = useResource(services.orders.summary);
    return <>
        <Heading label="Comprobante" title={`Pedido #${number}`}><a className="btn" href={`#pedidos/${number}`}>Volver a pedidos</a></Heading>
        <Resource {...resource}>{records => {
            const order = records.find(item => item.numero_pedido === Number(number));
            if (!order) return <Empty>El pedido ya no está disponible.</Empty>;
            return <div className="receipt-layout">
                <Ticket order={order} brand={brand}/>
                <div className="receipt-tools">
                    <h2>Comprobante {order.tipo === "domicilio" ? "de entrega" : "del pedido"}</h2>
                    <p className="muted">Selecciona papel de {brand.papel} mm en la impresora o guarda el pedido como PDF.</p>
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

export function Ticket({ order, brand }) {
    return (
        <article className={`receipt roll-${brand.papel}`}>
            <header>
                {brand.logo && <img src={brand.logo} alt=""/>}
                {brand.nombre || "Comprobante"}
                {brand.nit && <small>NIT {brand.nit}</small>}
                {brand.direccion && <small>{brand.direccion}</small>}
                {brand.telefono && <small>Tel. {brand.telefono}</small>}
            </header>
            <h2 className="receipt-status">{receiptState(order)}</h2>
            <div className="receipt-body">
                <div className="receipt-heading"><strong>#{order.numero_pedido}</strong><span>{timestamp(order.fecha)}</span></div>
                <section><h3>{order.tipo === "mesa" ? "Mesa" : "Cliente / Destino"}</h3><strong>{destination(order)}</strong>
                    {order.tipo === "domicilio" && <><p>{order.direccion}</p><p>Tel. {order.telefono}</p>{order.referencia && <p>Referencia · {order.referencia}</p>}</>}
                    {order.metodo_pago && <p>{order.metodo_pago}</p>}
                    {order.estado_pago !== "pagado" && order.metodo_pago === "Transferencia" &&
                        <p>Verifica la transferencia de {money(order.monto_a_cobrar)} antes de entregar.</p>}
                </section>
                <section><h3>Productos</h3><ProductLines items={order.items}/></section>
                <dl className="totals"><div><dt>Subtotal</dt><dd>{money(order.subtotal)}</dd></div>
                    {order.tipo === "domicilio" && <div><dt>Envío</dt><dd>{money(order.costo_domicilio)}</dd></div>}
                    <div className="grand-total"><dt>Total</dt><dd>{money(order.total)}</dd></div>
                </dl>
                <CashDetail order={order}/>
            </div>
            {(brand.mensaje || brand.redes) && <div className="ticket-note">
                <p>{brand.mensaje}</p><small>{brand.redes}</small>
            </div>}
            <footer>Generado con <Brand/></footer>
        </article>
    );
}
