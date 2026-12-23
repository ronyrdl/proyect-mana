import { useResource } from "../../shared/hooks/useResource.js";
import { useState } from "react";
import { useApp } from "../../shared/state.jsx";
import { ProductCategory, Heading, money, Resource } from "../../shared/ui.jsx";

export function Availability() {
    const { services, notify } = useApp();
    const resource = useResource(services.catalog.menu);
    const [selected, select] = useState("");
    const [busy, setBusy] = useState(false);
    return <><Heading label="Disponibilidad del menú" title="Deshabilitar producto"/>
        <Resource {...resource}>{items => <section className="panel stack">
            <label className="field">Categoría<select value={selected} onChange={e => select(e.target.value)}>
                <option value="">Selecciona una categoría</option>
                {[...new Set(items.map(p => p.categoria))].map(name => <option key={name}>{name}</option>)}
            </select></label>
            {!selected && <p className="muted">Elige una categoría para habilitar o deshabilitar sus productos.</p>}
            {items.filter(p => p.categoria === selected).map(p => <div key={p.id} className="manage-row user-row">
                <div><strong>{p.nombre}</strong><ProductCategory category={p.categoria}/><p className="muted">{money(p.precio)} · {p.activa ? "Disponible" : "Deshabilitado"}</p></div>
                <button className={p.activa ? "btn small danger" : "btn small primary"} disabled={busy} onClick={async () => {
                    setBusy(true);
                    try {
                        const result = await services.catalog.setActive(p.id, p.activa ? 0 : 1);
                        await resource.reload();
                        notify(result.mensaje);
                    } catch (err) { notify(err.message); }
                    finally { setBusy(false); }
                }}>{p.activa ? "Deshabilitar" : "Habilitar"}</button>
            </div>)}
        </section>}</Resource>
    </>;
}
