import { MoneyInput } from "../../shared/MoneyInput.jsx";
import { useState } from "react";
import { useApp } from "../../shared/state.jsx";
import { Heading, Icon } from "../../shared/ui.jsx";
import { Form } from "../../shared/Form.jsx";

let sequence = 0;
const product = () => ({ key: ++sequence });
const category = () => ({ key: ++sequence, products: [product()] });
function PinFields() {
    return <section className="panel stack">
        <h2>PIN del restaurante</h2>
        <p className="muted">Elige de 6 a 12 dígitos. Los administradores de este restaurante necesitarán el mismo PIN para cerrar caja, eliminar pedidos o borrar el historial.</p>
        {["pin", "confirmarPin"].map(name => <label className="field" key={name}>
            {name === "pin" ? "Crear PIN" : "Confirmar PIN"}
            <input name={name} type="password" inputMode="numeric" pattern="[0-9]{6,12}" minLength={6}
                maxLength={12} autoComplete="new-password" required/>
        </label>)}
    </section>;
}

export function Setup() {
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
                    <label className="field">Precio (COP)<MoneyInput name={"price" + p.key} min={0.01} required/></label>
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
