import { useCash, useCashDetail } from "./hooks/useCash.js";
import { useResource } from "../../shared/hooks/useResource.js";
import { formatCOP } from "../../shared/cop.mjs";
import { MoneyInput } from "../../shared/MoneyInput.jsx";
import { useCallback, useState } from "react";
import { useApp } from "../../shared/state.jsx";
import { Heading, Modal, Resource, timestamp } from "../../shared/ui.jsx";
import { Form } from "../../shared/Form.jsx";

const money = cents => formatCOP(cents / 100);
const cents = value => Math.round(Number(value) * 100);
const difference = n => n === 0 ? "Caja cuadrada" : (n < 0 ? "Faltante " : "Sobrante ") + money(Math.abs(n));

function Amount({ label, name, min = 0, onChange }) {
    return <label className="field">{label} (COP)
        <MoneyInput name={name} min={min} max={9999999999.99} required onValue={onChange}/>
    </label>;
}

function Summary({ shift: s }) {
    const { admin } = useApp();
    return <div className="stack cash">
        <section className="panel stack">
            <p className="eyebrow">{admin.restaurante} · {s.cierre ? "Cierre" : "Turno abierto"} #{s.id}</p>
            <div className="muted">Apertura · {timestamp(s.apertura)} · {s.abre}
                {s.cierre && <div>Cierre · {timestamp(s.cierre)} · {s.cierra}</div>}</div>
            <div className="cash-expected">Efectivo esperado<strong className="cash-total">{money(s.esperado)}</strong></div>
            <div className="cash-cols">
                <div>
                    <div>Base inicial <b>{money(s.base)}</b></div>
                    <div>Ventas en efectivo <b>{money(s.efectivo)}</b></div>
                    <div>Gastos en efectivo <b>− {money(s.gastos)}</b></div>
                </div>
                <div>
                    <div>Transferencias <b>{money(s.transferencia)}</b></div>
                    <div>Pedidos cobrados <b>{s.pedidos}</b></div>
                    <div className="cash-sales">Total vendido <b>{money(s.efectivo + s.transferencia)}</b></div>
                </div>
            </div>
            <p className="muted">Pedidos eliminados · {s.eliminados} · {money(s.valor_eliminado)} (informativo, fuera de ventas)</p>
            {s.cierre && <><h2>Conteo final · {money(s.contado)}</h2>
                <strong className={s.contado < s.esperado ? "cash-short" : s.contado > s.esperado ? "cash-over" : "cash-balanced"}>
                    {difference(s.contado - s.esperado)}
                </strong>
                {s.observacion && <p><b>Observación:</b> {s.observacion}</p>}</>}
            {s.pendientes > 0 && <a href="#pedidos" className="muted">Pendientes de cobro · {s.pendientes} →</a>}
        </section>
        {s.movimientos.length > 0 && <section className="panel stack"><h2>Gastos del turno</h2>
            {s.movimientos.map(m => <div key={m.id} className="cash-row">
                <span>{m.concepto}<small>{timestamp(m.fecha)} · {m.usuario}</small></span><b>{money(m.valor)}</b>
            </div>)}
        </section>}
    </div>;
}

function Movement({ shift, closing, cancel, save }) {
    const { services } = useApp();
    const blind = Boolean(shift.revision);
    const [count, setCount] = useState("");
    const [key] = useState(() => crypto.getRandomValues(new Uint32Array(4)).join("-"));
    const delta = cents(count) - shift.esperado;
    const title = closing ? "Cerrar caja" : "Registrar gasto";
    const { esperado, transferencia, gastos, pedidos, eliminados } = shift;
    return <Modal title={title} onClose={cancel}>
        <Form label={title} submit={f => closing
            ? save(services.cash.close, shift.id, { esperado, transferencia, gastos, pedidos, eliminados, revision: shift.revision,
                contado: cents(f.contado), pin: f.pin, observacion: f.observacion })
            : save(services.cash.expense, shift.id, { concepto: f.concepto, valor: cents(f.valor) }, key)}>
            {closing ? <>
                {!blind && <><p>Pedidos eliminados · {eliminados} · {money(shift.valor_eliminado)}</p>
                <p>Efectivo esperado · <b>{money(esperado)}</b></p></>}
                {shift.pendientes > 0 && <p className="muted">Quedan {shift.pendientes} pedidos sin cobrar. Se sumarán al turno en que se paguen.</p>}
                <Amount name="contado" label="Efectivo contado" onChange={setCount}/>
                {!blind && count !== "" && <strong aria-live="polite">{difference(delta)}</strong>}
                <label className="field">Observación (opcional)
                    <textarea name="observacion" maxLength={300}/></label>
                <label className="field">PIN del restaurante<input type="password" name="pin" inputMode="numeric"
                    pattern="[0-9]{6,12}" autoComplete="off" required/></label>
                <p className="muted">Al cerrar, los pedidos cobrados quedarán protegidos contra eliminación.</p>
            </> : <>
                <Amount name="valor" label="Salida de efectivo" min={0.01}/>
                <label className="field">Concepto<input name="concepto" placeholder="Ej. Compra de hielo" maxLength={300} required/></label>
            </>}
            <button type="button" className="btn" onClick={cancel}>Cancelar</button>
        </Form>
    </Modal>;
}

function Detail({ id, back }) {
    const detail = useCashDetail(id);
    return <><Heading title="Detalle del cierre"><div className="actions">
        <button className="btn" onClick={back}>Volver a caja</button>
        <button className="btn primary" disabled={!detail.data} onClick={() => window.print()}>Imprimir / PDF</button>
    </div></Heading><Resource {...detail}>{s => <Summary shift={s}/>}</Resource></>;
}

export function Cash() {
    const { services, notify } = useApp();
    const manager = useApp().admin.rol === "admin";
    const live = useCash();
    const [pages, setPages] = useState([]);
    const before = pages.at(-1);
    const load = useCallback(signal => services.cash.history(before, signal), [services, before]);
    const history = useResource(manager ? load : null);
    const [detail, setDetail] = useState(null);
    const [modal, setModal] = useState(null);
    const cancel = () => setModal(null);
    async function save(operation, ...args) {
        const result = await operation(...args).catch(error => {
            if (error.status === 409) {
                cancel();
                notify(error.message);
                live.reload();
                history.reload();
                return null;
            }
            throw error;
        });
        if (!result) return;
        cancel();
        notify(result.mensaje);
        await Promise.all([live.reload(), history.reload()]);
        if (manager && operation === services.cash.close) { setPages([]); setDetail(result.id); }
    }
    if (detail) return <Detail id={detail} back={() => setDetail(null)}/>;
    const shift = live.data?.actual;
    return <>
        <Heading title="Caja" label="Control de turno">
            {shift && <div className="actions">
                <button className="btn" onClick={() => setModal({ shift })}>Registrar gasto</button>
                <button className="btn primary" onClick={() => setModal({ shift, closing: true })}>Cerrar caja</button>
            </div>}
        </Heading>
        <div className="stack">
            <Resource {...live}>{({ actual }) => actual ? (manager ? <Summary shift={actual}/> :
                <section className="panel stack"><h2>Caja abierta</h2><p>Inicio del turno · {timestamp(actual.apertura)}</p>
                    <a className="btn primary" href="#menu">Registrar pedido</a></section>) :
                <section className="panel stack">
                    <h2>Abrir caja</h2><p className="muted">Cuenta el efectivo disponible para dar cambio. Esta base se excluye de las ventas.</p>
                    <Form label="Abrir caja" submit={f => save(services.cash.open, cents(f.base))}>
                        <Amount name="base" label="Base inicial"/>
                    </Form>
                </section>}
            </Resource>
            {manager && <section className="panel stack cash"><h2>Historial de cierres</h2>
                <Resource {...history}>{({rows, next}) => <>
                    {rows.length ? rows.map(s =>
                    <button key={s.id} className="cash-row" onClick={() => setDetail(s.id)}>
                        <span>#{s.id} · {timestamp(s.cierre)}<small>{s.cierra} · {difference(s.contado - s.esperado)}</small></span>
                        <b>{money(s.contado)} →</b>
                    </button>) : <p className="muted">Todavía no hay cierres.</p>}
                    <div className="actions">
                        {pages.length > 0 && <button className="btn small" onClick={() => setPages(pages.slice(0,-1))}>← Anterior</button>}
                        {next && <button className="btn small" onClick={() => setPages([...pages, next])}>Siguiente →</button>}
                    </div>
                </>}</Resource>
            </section>}
        </div>
        {modal && <Movement {...modal} save={save} cancel={cancel}/>}
    </>;
}
