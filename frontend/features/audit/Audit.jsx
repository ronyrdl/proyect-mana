import { useResource } from "../../shared/hooks/useResource.js";
import { useCallback, useState, useEffect } from "react";
import { useApp } from "../../shared/state.jsx";
import { Heading, Resource, money, timestamp, stateLabel } from "../../shared/ui.jsx";
import { ProductLines } from "../orders/Orders.jsx";


function Entry({ row }) {
    const payment = row.metodo_transferencia === null ? "Sin definir" : row.metodo_transferencia ? "Transferencia" : "Efectivo";
    return <article className="panel stack">
        <div className="manage-row">
            <div><p className="eyebrow">Pedido #{row.numero_pedido} · {row.masivo ? "Eliminación masiva" : "Eliminación individual"}</p>
                <h2>{row.motivo}</h2></div>
            <strong>{money(row.total_centavos / 100)}</strong>
        </div>
        <p>{row.nombre} (@{row.usuario}) · {timestamp(row.fecha)} · {row.caja_id ? "Caja #" + row.caja_id : "Sin caja abierta"}</p>
        {row.observacion && <p>{row.observacion}</p>}
        <p className="muted">{row.tipo === "mesa" ? "Mesa " + row.mesa : row.tipo === "domicilio" ? "Domicilio" : "Histórico"}
            {" · "}{stateLabel[row.estado_pago]} · {payment} · Pedido del {timestamp(row.fecha_pedido)}</p>
        <ProductLines items={row.items}/>
        {row.envio > 0 && <p>Envío · {money(row.envio / 100)}</p>}
    </article>;
}

export function Audit() {
    const { admin, services, notify } = useApp();
    const [date, setDate] = useState("");
    const [user, setUser] = useState("");
    const [pages, setPages] = useState([]);
    const [printing, setPrinting] = useState(false);
    const [printRows, setPrintRows] = useState(null);
    const before = pages.at(-1);
    const filters = useCallback(() => ({ ...(date && { date }), ...(user && { user }) }), [date, user]);
    const load = useCallback(signal => services.audit.list({
        ...filters(), limit: 30, ...(before && { before })
    }, signal), [services, filters, before]);
    const audit = useResource(load);
    async function print() {
        setPrinting(true);
        try {
            setPrintRows(await services.audit.list(filters()));
        } catch (error) {
            notify(error.message);
            setPrinting(false);
        }
    }
    useEffect(() => {
        if (!printRows) return;
        window.print();
        setPrintRows(null);
        setPrinting(false);
    }, [printRows]);
    return <>
        <Heading title="Auditoría" label="Control de pedidos"><a className="btn" href="#pedidos">Volver a pedidos</a></Heading>
        <Resource {...audit}>{({ rows, users, count, total, next }) => {
            return <div className="audit stack">
                <div className="audit-filters">
                    <label className="field">Fecha de eliminación<input type="date" value={date} disabled={printing} onChange={e => { setPages([]); setDate(e.target.value); }}/></label>
                    <label className="field">Administrador<select value={user} disabled={printing} onChange={e => { setPages([]); setUser(e.target.value); }}>
                        <option value="">Todos</option>{users.map(u => <option key={u} value={u}>@{u}</option>)}
                    </select></label>
                    <button className="btn" disabled={printing} onClick={() => { setPages([]); setDate(""); setUser(""); }}>Limpiar filtros</button>
                    <button className="btn primary" disabled={printing || !count} onClick={print}>Imprimir / PDF</button>
                </div>
                <section className="panel stack">
                    <p className="eyebrow">{admin.restaurante} · Pedidos eliminados</p>
                    <p>{date || "Todas las fechas"} · {user ? "@" + user : "Todos los administradores"}</p>
                    <h2>{count} pedidos · {money(total / 100)}</h2>
                    <p className="muted">El valor incluye pedidos sin cobrar. No se descuenta de nuevo de la caja.</p>
                </section>
                {(printRows || rows).map(row => <Entry row={row} key={row.id}/>)}
                {!count && <p className="muted">No hay eliminaciones para esta selección.</p>}
                {!printRows && <div className="actions">
                    {pages.length > 0 && <button className="btn small" onClick={() => setPages(pages.slice(0,-1))}>← Anterior</button>}
                    {next && <button className="btn small" onClick={() => setPages([...pages, next])}>Siguiente →</button>}
                </div>}
            </div>;
        }}</Resource>
    </>;
}
