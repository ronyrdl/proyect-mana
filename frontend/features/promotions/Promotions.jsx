import { useResource } from "../../shared/hooks/useResource.js";
import { MoneyInput } from "../../shared/MoneyInput.jsx";
import { useState } from "react";
import { useApp } from "../../shared/state.jsx";
import { Form } from "../../shared/Form.jsx";
import { ProductCategory, Heading, Modal, Resource, money, timeZone } from "../../shared/ui.jsx";

const week = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];
const today = () => new Intl.DateTimeFormat("sv-SE", { timeZone }).format(new Date());

function Builder({ products, saved }) {
    const { services } = useApp();
    const [weekly, setWeekly] = useState(false);
    const [items, setItems] = useState([]);
    const [price, setPrice] = useState("");
    const available = products.filter(p => p.activa && !items.some(i => i.id === p.id));
    const total = items.reduce((sum, item) => sum + item.precio * Number(item.cantidad), 0);
    const [days, setDays] = useState([]);
    return <Form label="Guardar promoción" submit={async f => {
        if (!items.length) throw new Error("Agrega al menos un producto.");
        if (weekly && !days.length) throw new Error("Marca los días de la promoción.");
        const result = await services.promotions.create({
            nombre: f.nombre, precio: Number(price), ...(weekly ? { dias: days } : { fecha: f.fecha }),
            items: items.map(i => ({ producto_id: i.id, cantidad: Number(i.cantidad) }))
        });
        await saved(result.mensaje);
    }}>
        <label className="field">Nombre de la promoción<input name="nombre" required maxLength={100} placeholder="Combo de perros rancheros"/></label>
        <label className="field">Agregar producto<select value="" onChange={e => {
            const product = available.find(p => p.id === Number(e.target.value));
            if (product) setItems([...items, { ...product, cantidad: 1 }]);
        }}>
            <option value="">Selecciona un producto…</option>
            {[...new Set(available.map(p => p.categoria))].map(c =>
                <optgroup key={c} label={c}>{available.filter(p => p.categoria === c).map(p =>
                    <option key={p.id} value={p.id}>{p.nombre} · {p.categoria} · {money(p.precio)}</option>)}</optgroup>)}
        </select></label>
        {items.map(i => <div className="promo-item" key={i.id}>
            <span>{i.nombre}<ProductCategory category={i.categoria}/><small>{money(i.precio)} c/u</small></span>
            <input type="number" aria-label={"Cantidad de " + i.nombre} min="1" max="99" required value={i.cantidad}
                onChange={e => setItems(items.map(p => p.id === i.id ? { ...p, cantidad: e.target.value } : p))}/>
            <button type="button" className="btn small" aria-label={"Quitar " + i.nombre} onClick={() => setItems(items.filter(p => p.id !== i.id))}>Quitar</button>
        </div>)}
        <label className="field">Precio por combo (COP)<MoneyInput required min={0.01} onValue={setPrice} placeholder="30.000"/></label>
        <p className="muted">Por separado · {money(total)} {Number(price) > 0 && total > price && " · Ahorro " + money(total - price)}</p>
        <label className="field">Vigencia<select value={weekly ? "semana" : "fecha"} onChange={e => setWeekly(e.target.value === "semana")}>
            <option value="fecha">Una fecha</option><option value="semana">Repetir cada semana</option>
        </select></label>
        {weekly ? <div className="actions">{[1,2,3,4,5,6,0].map(d =>
            <button key={d} type="button" aria-pressed={days.includes(d)} className={days.includes(d) ? "btn primary small" : "btn small"}
                onClick={() => setDays(days.includes(d) ? days.filter(n => n !== d) : [...days,d])}>{week[d]}</button>)}</div> :
            <label className="field">Fecha de venta<input type="date" name="fecha" required defaultValue={today()} min={today()}/></label>}
        <small>Hora de Colombia. El combo se oculta si alguno de sus productos está deshabilitado.</small>
    </Form>;
}

export function Promotions() {
    const { services, notify } = useApp();
    const menu = useResource(services.catalog.menu);
    const deals = useResource(services.promotions.list, 30000);
    const [version, reset] = useState(0);
    const [remove, setRemove] = useState(null);
    async function saved(message) {
        reset(v => v + 1);
        notify(message);
        await deals.reload();
    }
    return <>
        <Heading title="Promociones" label="Menú"><a className="btn" href="#menu">Volver al menú</a></Heading>
        <div className="promo-grid">
            <section className="panel stack"><h2>Crear promoción</h2>
                <Resource {...menu}>{products => <Builder key={version} products={products} saved={saved}/>}</Resource>
            </section>
            <section className="stack"><h2>Promociones guardadas</h2>
                <Resource {...deals}>{rows => rows.length ? rows.map(o =>
                    <article key={o.id} className="panel stack">
                        <p className="eyebrow">{o.fecha && o.fecha < today() ? "Finalizada" : !o.disponibles ? "Producto no disponible" : o.vigente ? "Disponible hoy" : "Programada"}</p>
                        <div className="manage-row"><h2>{o.nombre}</h2><strong>{money(o.precio)}</strong></div>
                        <p>{o.contenido}</p>
                        <div className="manage-row"><small>{o.fecha || "Cada semana · " + [...o.dias].map(d => week[d]).join(", ")}</small>
                            <button className="btn small danger" onClick={() => setRemove(o)}>Retirar</button></div>
                    </article>) : <p className="panel muted">Todavía no hay promociones.</p>}</Resource>
            </section>
        </div>
        {remove && <Modal title="Retirar promoción" onClose={() => setRemove(null)}>
            <Form label="Retirar del menú" submit={async () => {
                const result = await services.promotions.remove(remove.id);
                setRemove(null);
                notify(result.mensaje);
                await deals.reload();
            }}>
                <p>«{remove.nombre}» dejará de venderse. Los pedidos ya registrados conservarán su precio.</p>
                <button className="btn" type="button" onClick={() => setRemove(null)}>Cancelar</button>
            </Form>
        </Modal>}
    </>;
}
