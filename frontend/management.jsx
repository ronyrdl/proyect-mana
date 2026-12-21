import { useState } from "react";
import { useApp, useResource } from "./state.jsx";
import { Brand, Heading, Icon, Modal, money, Resource } from "./ui.jsx";

function Form({ children, submit, label }) {
    const [error, setError] = useState("");
    const [busy, setBusy] = useState(false);
    return <form className="stack" onSubmit={async event => {
        event.preventDefault();
        if (busy) return;
        setBusy(true);
        setError("");
        try { await submit(Object.fromEntries(new FormData(event.currentTarget))); }
        catch (err) { setError(err.message); }
        finally { setBusy(false); }
    }}>
        <fieldset className="stack" disabled={busy}>{children}</fieldset>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="btn primary" disabled={busy}>{busy ? "Guardando…" : label}</button>
    </form>;
}

function Password({ label, name = "contraseña" }) {
    return <label className="field">{label}<input type="password" name={name} autoComplete="new-password"
        placeholder="Mínimo 8 caracteres" minLength={8} maxLength={256} required/></label>;
}

export function Access({ logout, accept }) {
    const { admin, api } = useApp();
    return <main className="management">
        <header className="manage-row"><Brand/><button className="btn small" onClick={logout}>Cerrar sesión</button></header>
        {admin.temporal ? <section className="panel stack change-key">
            <p className="eyebrow">{admin.restaurante} · {admin.usuario}</p><h1>Crea tu contraseña</h1>
            <p className="muted">Reemplaza la contraseña temporal para continuar.</p>
            <Form label="Guardar y continuar" submit={async ({ contraseña, confirmar }) => {
                if (contraseña !== confirmar) throw new Error("Las contraseñas no coinciden.");
                accept(await api("/clave", { method: "POST", body: { contraseña } }));
            }}><Password label="Nueva contraseña"/><Password label="Repetir contraseña" name="confirmar"/></Form>
        </section> : admin.rol === "superadmin" ? <Restaurants/> : <Setup/>}
    </main>;
}

function Restaurants() {
    const resource = useResource("/super/restaurantes");
    const { api, notify } = useApp();
    const [dialog, setDialog] = useState(null);
    const { local, user, toggle } = dialog || {};
    return <>
        <Heading label="Superadministración" title="Restaurantes">
            <button className="btn primary" onClick={() => setDialog({})}><Icon name="plus"/> Registrar restaurante</button>
        </Heading>
        <Resource {...resource}>{list => <div className="stack">{list.map(row =>
            <section key={row.id} className="panel stack">
                <div className="manage-row"><div className="actions"><h2>{row.nombre}</h2>
                    <span className={row.activo ? "badge pagado" : "badge inactive"}>{row.activo ? "Habilitado" : "Deshabilitado"}</span></div>
                    <div className="actions"><button className="btn small" onClick={() => setDialog({ local: row })}>Agregar administrador</button>
                        <button className={row.activo ? "btn small danger" : "btn small primary"} onClick={() => setDialog({ local: row, toggle: true })}>
                            {row.activo ? "Deshabilitar" : "Habilitar"}</button></div></div>
                {!row.administradores.length && <p className="muted">Aún no hay administradores.</p>}
                {row.administradores.map(person => <div className="manage-row user-row" key={person.id}>
                    <div><strong>{person.nombre}</strong><p className="muted">@{person.usuario}{person.temporal ? " · Cambio de clave pendiente" : ""}</p></div>
                    <button className="btn small" onClick={() => setDialog({ local: row, user: person })}>Restablecer contraseña</button>
                </div>)}
            </section>)}</div>}</Resource>
        {dialog && <Modal title={toggle ? (local.activo ? "Deshabilitar restaurante" : "Habilitar restaurante") :
            user ? "Restablecer contraseña" : local ? "Agregar administrador" : "Registrar restaurante"} onClose={() => setDialog(null)}>
            <Form label={toggle ? "Confirmar" : user ? "Asignar contraseña temporal" : "Registrar"} submit={async fields => {
                const path = toggle ? `/super/restaurantes/${local.id}/estado` : user ? `/super/administradores/${user.id}/clave` : "/super/administradores";
                const body = toggle ? { activo: local.activo ? 0 : 1 } : { ...fields, restaurante_id: local?.id };
                const result = await api(path, { method: toggle || user ? "PUT" : "POST", body });
                setDialog(null);
                notify(result.mensaje);
                await resource.reload();
            }}>
                {local && <p className="eyebrow">{local.nombre}{user && " · @" + user.usuario}</p>}
                {toggle ? <p>{local.activo ? "Los administradores perderán el acceso y sus sesiones quedarán invalidadas." :
                    "Los administradores podrán iniciar sesión de nuevo."}</p> : <>
                    {!local && <label className="field">Restaurante<input name="restaurante" maxLength={100} required/></label>}
                    {!user && <><label className="field">Nombre del administrador<input name="nombre" maxLength={100} required/></label>
                        <label className="field">Usuario<input name="usuario" autoComplete="off" maxLength={100} required/></label></>}
                    <Password label="Contraseña temporal"/>
                    <small>Comunícala al administrador por un canal privado. Tendrá que cambiarla al ingresar.</small>
                </>}
                <button type="button" className="btn" onClick={() => setDialog(null)}>Cancelar</button>
            </Form>
        </Modal>}
    </>;
}

let sequence = 0;
const product = () => ({ key: ++sequence });
const category = () => ({ key: ++sequence, products: [product()] });
function PinFields() {
    return <section className="panel stack">
        <h2>PIN de eliminación</h2>
        <p className="muted">Elige de 6 a 12 dígitos. Los administradores de este restaurante necesitarán el mismo PIN para eliminar pedidos o borrar el historial.</p>
        {["pin", "confirmarPin"].map(name => <label className="field" key={name}>
            {name === "pin" ? "Crear PIN" : "Confirmar PIN"}
            <input name={name} type="password" inputMode="numeric" pattern="[0-9]{6,12}" minLength={6}
                maxLength={12} autoComplete="new-password" required/>
        </label>)}
    </section>;
}

function Setup() {
    const { api, admin, setAdmin } = useApp();
    const [groups, setGroups] = useState(() => [category()]);
    async function finish(fields, categorias) {
        if (fields.pin !== fields.confirmarPin) throw new Error("Los PIN no coinciden.");
        await api(categorias ? "/menu/inicial" : "/restaurante/pin", {
            method: "POST", body: { categorias, pin: fields.pin }
        });
        setAdmin({ ...admin, configurado: 1, pin_configurado: 1 });
    }
    if (admin.configurado) return <section className="change-key">
        <Heading label={admin.restaurante} title="Protege tus pedidos"/>
        <Form label="Guardar PIN y continuar" submit={fields => finish(fields)}><PinFields/></Form>
    </section>;
    const update = (group, products) => setGroups(groups.map(g => g === group ? { ...g, products } : g));
    return <>
        <Heading label={admin.restaurante} title="Crea tu menú"/>
        <p className="muted setup-intro">Agrega las categorías y los productos que vendes. Puedes pausar cada producto después.</p>
        <Form label="Guardar menú y empezar" submit={async fields => {
            const categorias = groups.map(g => ({
                nombre: fields["group" + g.key],
                productos: g.products.map(p => ({ nombre: fields["name" + p.key], precio: Number(fields["price" + p.key]),
                    descripcion: fields["note" + p.key].trim() }))
            }));
            await finish(fields, categorias);
        }}>
            {groups.map((g,index) => <section className="panel stack" key={g.key}>
                <div className="manage-row"><p className="eyebrow">Categoría {index + 1}</p>
                    {groups.length > 1 && <button className="btn small" type="button" onClick={() => setGroups(groups.filter(x => x !== g))}>Quitar categoría</button>}</div>
                <label className="field">Nombre de la categoría<input name={"group" + g.key} placeholder="Ej. Bebidas" maxLength={100} required/></label>
                {g.products.map(p => <div className="product-fields" key={p.key}>
                    <label className="field">Producto<input name={"name" + p.key} placeholder="Ej. Limonada" maxLength={100} required/></label>
                    <label className="field">Precio (COP)<input name={"price" + p.key} type="number" min=".01" max="100000000" step=".01" required/></label>
                    <label className="field">Descripción opcional<input name={"note" + p.key} maxLength={500}/></label>
                    {g.products.length > 1 && <button type="button" className="btn small" onClick={() => update(g,g.products.filter(x => x !== p))}>Quitar</button>}
                </div>)}
                <div><button type="button" className="btn small" onClick={() => update(g,[...g.products,product()])}><Icon name="plus"/> Agregar producto</button></div>
            </section>)}
            <button type="button" className="btn" onClick={() => setGroups([...groups,category()])}><Icon name="plus"/> Agregar categoría</button>
            <PinFields/>
        </Form>
    </>;
}

export function Availability() {
    const resource = useResource("/menu");
    const { api, notify } = useApp();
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
                <div><strong>{p.nombre}</strong><p className="muted">{money(p.precio)} · {p.activa ? "Disponible" : "Deshabilitado"}</p></div>
                <button className={p.activa ? "btn small danger" : "btn small primary"} disabled={busy} onClick={async () => {
                    setBusy(true);
                    try {
                        const result = await api("/productos/" + p.id + "/estado", { method: "PUT", body: { activo: p.activa ? 0 : 1 } });
                        await resource.reload();
                        notify(result.mensaje);
                    } catch (err) { notify(err.message); }
                    finally { setBusy(false); }
                }}>{p.activa ? "Deshabilitar" : "Habilitar"}</button>
            </div>)}
        </section>}</Resource>
    </>;
}

export function MenuEditor() {
    const { api, notify, syncCart } = useApp();
    const categories = useResource("/categorias");
    const products = useResource("/menu");
    const [selected, select] = useState(null);
    const [dialog, setDialog] = useState(null);
    const category = categories.data?.find(c => c.id === selected) || categories.data?.[0];
    const categoryForm = dialog?.type === "category";
    const current = dialog?.item;
    const title = categoryForm ? (current ? "Renombrar categoría" : "Nueva categoría") :
        (current ? "Editar producto" : "Nuevo producto");

    async function save(fields) {
        const path = (categoryForm ? "/categorias" : "/productos") + (current ? "/" + current.id : "");
        const body = categoryForm ? fields : { ...fields, descripcion: fields.descripcion.trim(),
            precio: Number(fields.precio), categoria_id: category.id };
        const result = await api(path, { method: current ? "PUT" : "POST", body });
        setDialog(null);
        if (categoryForm) {
            select(result.id);
            await categories.reload();
        }
        const catalog = await products.reload();
        if (catalog) syncCart(catalog);
        notify(result.mensaje);
    }
    return <>
        <Heading label="Administración de productos" title="Editar menú">
            <div className="actions"><a className="btn" href="#menu">Ver menú</a>
                <button className="btn primary" onClick={() => setDialog({ type: "category" })}><Icon name="plus"/> Añadir categoría</button>
            </div>
        </Heading>
        <Resource {...categories}>{list => category && <section className="panel stack">
            <div className="editor-controls">
                <label className="field">Categoría<select value={category.id} onChange={e => select(Number(e.target.value))}>
                    {list.map(c => <option key={c.id} value={c.id}>{c.nombre}</option>)}
                </select></label>
                <button className="btn" onClick={() => setDialog({ type: "category", item: category })}>Renombrar categoría</button>
                <button className="btn primary" onClick={() => setDialog({ type: "product" })}><Icon name="plus"/> Añadir producto</button>
            </div>
            <Resource {...products}>{items => {
                const rows = items.filter(p => p.categoria_id === category.id);
                return rows.length ? rows.map(p => <div className="manage-row user-row" key={p.id}>
                    <div className="editor-info"><strong>{p.nombre}</strong>
                        {!p.activa && <small> · Deshabilitado</small>}
                        {p.descripcion && <p className="muted">{p.descripcion}</p>}
                    </div>
                    <div className="actions"><strong>{money(p.precio)}</strong>
                        <button className="btn small" aria-label={"Editar " + p.nombre}
                            onClick={() => setDialog({ type: "product", item: p })}>Editar</button>
                    </div>
                </div>) : <p className="muted">Esta categoría está vacía. Añade el primer producto para que aparezca en el menú.</p>;
            }}</Resource>
        </section>}</Resource>
        {dialog && <Modal title={title} onClose={() => setDialog(null)}>
            <Form submit={save} label={current ? "Guardar cambios" : categoryForm ? "Crear categoría" : "Guardar producto"}>
                {!categoryForm && <p className="eyebrow">{category.nombre}</p>}
                <label className="field">{categoryForm ? "Nombre de la categoría" : "Nombre del producto"}
                    <input name="nombre" required maxLength={100} defaultValue={current?.nombre}/></label>
                {!categoryForm && <>
                    <label className="field">Precio (COP)<input name="precio" type="number" min=".01" max="100000000"
                        step=".01" required defaultValue={current?.precio}/></label>
                    <label className="field">Descripción opcional<textarea name="descripcion" rows={3} maxLength={500}
                        defaultValue={current?.descripcion || ""}/></label>
                </>}
                <button type="button" className="btn" onClick={() => setDialog(null)}>Cancelar</button>
            </Form>
        </Modal>}
    </>;
}
