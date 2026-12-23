import { useResource } from "../../shared/hooks/useResource.js";
import { MoneyInput } from "../../shared/MoneyInput.jsx";
import { useState } from "react";
import { useApp } from "../../shared/state.jsx";
import { ProductCategory, Heading, Icon, Modal, money, Resource } from "../../shared/ui.jsx";
import { Form } from "../../shared/Form.jsx";

export function MenuEditor() {
    const { services, notify, syncCart } = useApp();
    const categories = useResource(services.catalog.categories);
    const products = useResource(services.catalog.menu);
    const [selected, select] = useState(null);
    const [dialog, setDialog] = useState(null);
    const category = categories.data?.find(c => c.id === selected) || categories.data?.[0];
    const categoryForm = dialog?.type === "category";
    const current = dialog?.item;
    const title = categoryForm ? (current ? "Renombrar categoría" : "Nueva categoría") :
        (current ? "Editar producto" : "Nuevo producto");

    async function save(fields) {
        const body = categoryForm ? fields : { ...fields, descripcion: fields.descripcion.trim(),
            precio: Number(fields.precio), categoria_id: category.id };
        const saveItem = categoryForm ? services.catalog.saveCategory : services.catalog.saveProduct;
        const result = await saveItem(current?.id, body);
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
                    <div className="editor-info"><strong>{p.nombre}</strong><ProductCategory category={p.categoria}/>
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
                    <label className="field">Precio (COP)<MoneyInput name="precio" min={0.01} required defaultValue={current?.precio}/></label>
                    <label className="field">Descripción opcional<textarea name="descripcion" rows={3} maxLength={500}
                        defaultValue={current?.descripcion || ""}/></label>
                </>}
                <button type="button" className="btn" onClick={() => setDialog(null)}>Cancelar</button>
            </Form>
        </Modal>}
    </>;
}
