import { useResource } from "../../shared/hooks/useResource.js";
import { useCallback, useEffect, useState } from "react";
import { motion } from "motion/react";
import { OrderAction, RecentOrders } from "../orders/Orders.jsx";
import { useApp } from "../../shared/state.jsx";
import { destination, Heading, Icon, money, Resource, timeZone } from "../../shared/ui.jsx";

const hours = new Intl.DateTimeFormat("es-CO", { timeZone, hour: "2-digit", hourCycle: "h23" });
const dateLabel = new Intl.DateTimeFormat("es-CO", { timeZone, weekday: "long", day: "numeric", month: "long" });
const cash = "Efectivo";
const transfer = "Transferencia";

function Bars({ data, mini = false }) {
    const shown = mini ? data.reduce((groups, item, index) => {
        const group = Math.floor(index / 3);
        groups[group] = (groups[group] || 0) + item.total;
        return groups;
    }, []).map((total, index) => ({ total, label: `${index * 3}:00–${index * 3 + 2}:59` })) : data;
    const maximum = Math.max(1, ...shown.map(item => item.total));
    return <div className={`chart ${mini ? "mini" : ""}`} aria-label="Importes por franja de tiempo">
        {shown.map((item, index) => <div className="bar-column" key={item.label} title={`${item.label} · ${money(item.total / 100)}`}>
            <div className="bar-track"><motion.div className="bar-fill" initial={{ scaleY: 0 }} animate={{ scaleY: 1 }}
                transition={{ duration: .34, delay: index * .014 }} style={{ height: `${Math.max(item.total ? 4 : 1.5, item.total / maximum * 100)}%` }}/></div>
            {!mini && (shown.length <= 8 || index % 3 === 0) && <small>{item.label}</small>}
        </div>)}
    </div>;
}

function Tile({ label, value, detail }) {
    return <div className="panel metric"><p className="eyebrow">{label}</p><strong>{value}</strong>{detail && <p className="muted">{detail}</p>}</div>;
}

export function Home() {
    const { services, admin } = useApp();
    const load = useCallback(async signal => {
        const [summary, recent] = await Promise.all([
            services.reports.summary("today", signal), services.orders.page({ limit: 4 }, signal)
        ]);
        return { summary, orders: recent.data };
    }, [services]);
    const resource = useResource(load);
    const hour = Number(hours.format(new Date()));
    const greeting = hour < 12 ? "Buenos días" : hour < 19 ? "Buenas tardes" : "Buenas noches";
    return <>
        <Heading label={dateLabel.format(new Date())} title={`${greeting}, ${admin.nombre}`}>
            <a className="btn primary" href="#nuevo"><Icon name="plus"/> Nuevo pedido</a>
        </Heading>
        <Resource {...resource}>{({ orders, summary }) => {
            return <>
                <section className="highlight home-highlight"><div><p className="eyebrow">Ventas de hoy</p>
                    <strong>{money(summary.total)}</strong><p className="muted">Total cobrado</p></div><Bars data={summary.chart} mini/></section>
                <div className="metric-grid">
                    <Tile label="Pedidos" value={summary.count} detail="Cobrados hoy"/>
                    <Tile label="Unidades" value={summary.unitCount} detail="Vendidas hoy"/>
                    <Tile label={cash} value={money(summary.cash)}/>
                    <Tile label={transfer} value={money(summary.transfer)}/>
                </div>
                <RecentOrders orders={orders}/>
            </>;
        }}</Resource>
    </>;
}

function Distribution({ summary }) {
    const pct = summary.total ? summary.transfer / summary.total * 100 : 0;
    const format = new Intl.NumberFormat("es-CO", { maximumFractionDigits: 1 });
    const cashPct = summary.total ? 100 - pct : 0;
    return <section className="panel"><p className="eyebrow">Métodos de pago</p><h2>Distribución</h2>
        <div className="distribution">
            <div className="donut" style={{ "--share": pct + "%" }} aria-hidden="true"><strong>{Math.round(pct)}%</strong></div>
            <dl><div><dt>Transferencia</dt><dd>{format.format(pct)}%</dd></div><div><dt>Efectivo</dt><dd>{format.format(cashPct)}%</dd></div></dl>
        </div>
    </section>;
}

function SalesReport({ orders, title }) {
    const { admin } = useApp();
    const total = rows => money(rows.reduce((sum, order) => sum + Math.round(order.total * 100), 0) / 100);
    const groups = [cash, transfer].map(method => ({
        method, rows: orders.filter(order => order.metodo_pago === method)
    })).filter(group => group.rows.length);
    return <section className="sales-print" aria-label="Reporte para imprimir">
        {groups.map(({ method, rows }) => <section className="payment-report" key={method}>
            <table>
                <thead>
                    <tr><th colSpan={3} className="report-title">
                        <p>{admin.restaurante} · {title}</p>
                        <h2>{method === cash ? "Ventas en efectivo" : "Ventas por transferencia"}</h2>
                    </th></tr>
                    <tr><th>Pedido</th><th>Destino</th><th>Total</th></tr>
                </thead>
                <tbody>{rows.map(order => <tr key={order.numero_pedido}>
                    <td>#{order.numero_pedido}</td><td>{destination(order)}</td><td>{money(order.total)}</td>
                </tr>)}
                    <tr className="report-subtotal"><td colSpan={2}>Total {method === cash ? "en efectivo" : "por transferencia"} · {rows.length} {rows.length === 1 ? "pedido" : "pedidos"}</td>
                        <td>{total(rows)}</td></tr>
                </tbody>
            </table>
        </section>)}
        {groups.length > 1 && <p className="report-total">Total general · {total(orders)}</p>}
    </section>;
}

export function Sales({ statistics = false }) {
    const { services, notify } = useApp();
    const [period, setPeriod] = useState("today");
    const [method, setMethod] = useState("");
    const [action, setAction] = useState(false);
    const [pages, setPages] = useState([]);
    const [printing, setPrinting] = useState(false);
    const [printRows, setPrintRows] = useState(null);
    const before = pages.at(-1);
    const totals = useCallback(signal => services.reports.summary(period, signal), [services, period]);
    const page = useCallback(signal => services.reports.page(period, method, before, signal),
        [services, period, method, before]);
    const resource = useResource(totals);
    const sales = useResource(statistics ? null : page);
    async function print() {
        setPrinting(true);
        try {
            const { rows } = await services.reports.print(period, method);
            if (!rows.length) throw new Error("No hay ventas para imprimir.");
            setPrintRows(rows);
        } catch (error) {
            setPrinting(false);
            notify(error.message);
        }
    }
    useEffect(() => {
        if (!printRows) return;
        window.print();
        setPrintRows(null);
        setPrinting(false);
    }, [printRows]);
    const periodLabel = { today: "Ventas de hoy", week: "Ventas de esta semana", all: "Historial de ventas" }[period];
    return <>
        <Resource {...resource}>{summary => {
            const [topProduct, topProductUnits] = summary.products[0] || ["Sin ventas", 0];
            const [topCategory, topCategoryUnits] = summary.categories[0] || ["Sin ventas", 0];
            return <>
                <Heading label="Cierre y análisis" title={statistics ? "Estadísticas" : periodLabel}>
                    <div className="actions">{statistics ? <a className="btn" href="#ventas">Volver a ventas</a> :
                        <><a className="btn" href="#estadisticas">Estadísticas</a><button className="btn primary" disabled={printing || !sales.data?.rows.length} onClick={print}><Icon name="print"/> Imprimir / Guardar PDF</button></>}</div>
                </Heading>
                <section className="highlight sales-highlight">
                    <p className="eyebrow">Total cobrado</p><strong>{money(summary.total)}</strong>
                    <div className="sales-summary">
                        <div><b>{money(summary.cash)}</b><small>Efectivo</small></div><div><b>{money(summary.transfer)}</b><small>Transferencia</small></div>
                        <select value={period} aria-label="Periodo de ventas" disabled={printing} onChange={event => { setPeriod(event.target.value); setPages([]); }}>
                            <option value="today">Hoy</option><option value="week">Esta semana</option><option value="all">Historial</option>
                        </select>
                    </div>
                </section>
                <div className="analytics-grid">
                    {period !== "all" && <section className="panel"><p className="eyebrow">Ritmo de ventas</p><h2>{period === "week" ? "Ventas por día" : "Ventas por hora"}</h2><Bars data={summary.chart}/></section>}
                    <Distribution summary={summary}/>
                </div>
                <div className="metric-grid">
                    <Tile label="Pedidos" value={summary.count} detail={summary.count ? "Ticket promedio · " + money(summary.total / summary.count) : "Sin pedidos cobrados"}/>
                    <Tile label="Unidades" value={summary.unitCount}/>
                    <Tile label="Más vendido" value={topProduct} detail={topProductUnits ? `${topProductUnits} unidades` : ""}/>
                    <Tile label="Categoría líder" value={topCategory} detail={topCategoryUnits ? `${topCategoryUnits} unidades` : ""}/>
                </div>
                {statistics && <section className="panel category-sales"><h2>Unidades por categoría</h2>
                    {summary.categories.length ? <ul>{summary.categories.map(([name, count]) => <li key={name}><span>{name}</span><strong>{count}</strong>
                        <meter min={0} max={topCategoryUnits} value={count} aria-label={name}/></li>)}</ul> : <p className="muted">Aún no hay ventas cobradas en este periodo.</p>}
                </section>}
                {!statistics && <section className="panel recent">
                    <div className="heading compact"><h2>Pedidos cobrados</h2><select value={method} aria-label="Método de pago" disabled={printing} onChange={event => { setMethod(event.target.value); setPages([]); }}>
                        <option value="">Todos los métodos</option><option>Efectivo</option><option>Transferencia</option>
                    </select></div>
                    <Resource {...sales}>{({ rows, next }) => <>
                    {rows.length ? rows.map(order => <a className="sales-row" key={order.numero_pedido} href={`#comprobante/${order.numero_pedido}`}>
                        <span>#{order.numero_pedido}</span><span>{destination(order)}</span><span>{order.metodo_pago}</span><strong>{money(order.total)}</strong></a>) : <p className="muted">No hay ventas para este filtro.</p>}
                    <div className="actions">
                        {pages.length > 0 && <button className="btn small" onClick={() => setPages(pages.slice(0,-1))}>← Anterior</button>}
                        {next && <button className="btn small" onClick={() => setPages([...pages, next])}>Siguiente →</button>}
                    </div>
                    </>}</Resource>
                    <button className="btn danger small" disabled={printing || !summary.count} onClick={() => setAction(true)}>Eliminar historial</button>
                </section>}
                {printRows && <SalesReport orders={printRows} title={periodLabel}/>}
            </>;
        }}</Resource>
        {action && <OrderAction action="delete" onClose={() => setAction(false)} onDone={() => { setPages([]); resource.reload(); sales.reload(); }}/>}
    </>;
}
