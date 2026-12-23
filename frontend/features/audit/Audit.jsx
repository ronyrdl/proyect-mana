import { useResource } from "../../shared/hooks/useResource.js";
import { useState } from "react";
import { useApp } from "../../shared/state.jsx";
import { Heading, Resource, money, timestamp, timeZone, sqlDate, stateLabel } from "../../shared/ui.jsx";
import { ProductLines } from "../orders/Orders.jsx";

const calendar = new Intl.DateTimeFormat("sv-SE", { timeZone });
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

function Report({ rows }) {
    const { admin } = useApp();
    const [date, setDate] = useState("");
    const [user, setUser] = useState("");
    const users = [...new Set(rows.map(r => r.usuario))].sort();
    const filtered = rows.filter(r => (!user || r.usuario === user) && (!date || calendar.format(sqlDate(r.fecha)) === date));
    const total = filtered.reduce((sum, r) => sum + r.total_centavos, 0);
    return <div className="audit stack">
        <div className="audit-filters">
            <label className="field">Fecha de eliminación<input type="date" value={date} onChange={e => setDate(e.target.value)}/></label>
            <label className="field">Administrador<select value={user} onChange={e => setUser(e.target.value)}>
                <option value="">Todos</option>{users.map(u => <option key={u} value={u}>@{u}</option>)}
            </select></label>
            <button className="btn" onClick={() => { setDate(""); setUser(""); }}>Limpiar filtros</button>
            <button className="btn primary" disabled={!filtered.length} onClick={() => window.print()}>Imprimir / PDF</button>
        </div>
        <section className="panel stack">
            <p className="eyebrow">{admin.restaurante} · Pedidos eliminados</p>
            <p>{date || "Todas las fechas"} · {user ? "@" + user : "Todos los administradores"}</p>
            <h2>{filtered.length} pedidos · {money(total / 100)}</h2>
            <p className="muted">El valor incluye pedidos sin cobrar. No se descuenta de nuevo de la caja.</p>
        </section>
        {filtered.map(row => <Entry row={row} key={row.id}/>)}
        {!filtered.length && <p className="muted">No hay eliminaciones para esta selección.</p>}
    </div>;
}

export function Audit() {
    const { services } = useApp();
    const audit = useResource(services.audit.list);
    return <>
        <Heading title="Auditoría" label="Control de pedidos"><a className="btn" href="#pedidos">Volver a pedidos</a></Heading>
        <Resource {...audit}>{rows => <Report rows={rows}/>}</Resource>
    </>;
}
