import { useResource } from "../../shared/hooks/useResource.js";
import { useState } from "react";
import { AppContext, useApp } from "../../shared/state.jsx";
import { Heading, Resource } from "../../shared/ui.jsx";
import { Ticket } from "../orders/Receipt.jsx";

const sample = {
    numero_pedido: 154, tipo: "mesa", mesa: 4, estado_pago: "pagado", metodo_pago: "Efectivo",
    fecha: new Date().toISOString().slice(0, 19), subtotal: 37000, total: 37000,
    items: [{ producto: "Hamburguesa", categoria: "Hamburguesas", cantidad: 2, precio: 16000 }, { producto: "Gaseosa", categoria: "Bebidas", cantidad: 1, precio: 5000 }]
};

export function BrandedApp({ children }) {
    const app = useApp();
    const resource = useResource(app.services.branding.get);
    const [saved, setSaved] = useState(null);
    return <Resource {...resource}>{initial => {
        const brand = saved || initial;
        const admin = { ...app.admin, restaurante: brand.nombre };
        return <AppContext.Provider value={{ ...app, admin, brand, setBrand: setSaved }}>
            {children(admin, brand)}
        </AppContext.Provider>;
    }}</Resource>;
}

export function palette({ color }) {
    const [r,g,b] = color.slice(1).match(/../g).map(c => parseInt(c, 16) / 255)
        .map(v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
    const light = r * .2126 + g * .7152 + b * .0722 > .179;
    return { "--orange": color, "--on-brand": light ? "#000" : "#fff" };
}

async function resizeLogo(file) {
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type) || file.size > 5 * 1024 * 1024)
        throw new Error("Selecciona un PNG, JPG o WebP de hasta 5 MB.");
    const image = await createImageBitmap(file);
    try {
        const canvas = document.createElement("canvas");
        const scale = Math.min(1, 256 / Math.max(image.width, image.height));
        canvas.width = Math.max(1, Math.round(image.width * scale));
        canvas.height = Math.max(1, Math.round(image.height * scale));
        canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);
        return canvas.toDataURL("image/png");
    } finally { image.close(); }
}

export function Branding() {
    const { services, brand, setBrand, notify } = useApp();
    const [draft, setDraft] = useState(brand);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const update = (key, value) => setDraft(prev => ({ ...prev, [key]: value }));
    const field = (key, label, maxLength) => <label className="field">{label}
        <input value={draft[key] || ""} required={key === "nombre"} maxLength={maxLength}
            onChange={e => update(key, e.target.value)}/></label>;
    async function run(task) {
        setError("");
        setBusy(true);
        try { await task(); }
        catch (e) { setError(e.name === "InvalidStateError" ? "No se pudo leer la imagen." : e.message); }
        finally { setBusy(false); }
    }
    return <>
        <Heading title="Personalizar restaurante" label="Identidad y comprobantes"/>
        <div className="branding-grid">
            <form className="stack" onSubmit={e => {
                e.preventDefault();
                if (!busy) run(async () => {
                    const saved = await services.branding.save(draft);
                    setBrand(saved);
                    setDraft(saved);
                    notify("Personalización guardada.");
                });
            }}>
                <fieldset className="panel stack" disabled={busy}>
                    <h2>Identidad visual</h2>
                    {field("nombre", "Nombre comercial", 100)}
                    <label className="field">Logo del restaurante
                        <input type="file" accept="image/png,image/jpeg,image/webp" onChange={e => {
                            const file = e.target.files[0];
                            e.target.value = "";
                            if (file) run(async () => update("logo", await resizeLogo(file)));
                        }}/>
                        <small>PNG, JPG o WebP · Máximo 5 MB</small>
                    </label>
                    {draft.logo && <button type="button" className="btn small" onClick={() => update("logo", "")}>Quitar logo</button>}
                    <div className="branding-pair">
                        <label className="field">Color principal<input type="color" value={draft.color} onChange={e => update("color", e.target.value)}/></label>
                        <label className="field">Tema<select value={draft.tema} onChange={e => update("tema", e.target.value)}>
                            <option value="oscuro">Oscuro</option><option value="claro">Claro</option></select></label>
                    </div>
                    <h2>Comprobante</h2>
                    <div className="branding-pair">{field("nit", "NIT", 30)}{field("telefono", "Teléfono", 40)}</div>
                    {field("direccion", "Dirección", 160)}
                    {field("redes", "Redes sociales", 120)}
                    {field("mensaje", "Mensaje de agradecimiento", 220)}
                    <label className="field">Ancho del papel<select value={draft.papel} onChange={e => update("papel", Number(e.target.value))}>
                        <option value="58">58 mm</option><option value="80">80 mm</option></select></label>
                    <div className="actions">
                        <button className="btn primary">Guardar cambios</button>
                        <button type="button" className="btn" onClick={() => { setDraft(brand); setError(""); }}>Deshacer cambios</button>
                    </div>
                </fieldset>
                {error && <p className="error" role="alert">{error}</p>}
            </form>
            <aside className="brand-preview stack">
                <p className="eyebrow">Vista previa · Datos de ejemplo</p>
                <div className="mini-brand" data-theme={draft.tema} style={palette(draft)}>
                    {draft.logo && <img src={draft.logo} alt="Logo"/>}<strong>{draft.nombre}</strong>
                    <span className="btn primary">Nuevo pedido</span>
                </div>
                <Ticket order={sample} brand={draft}/>
            </aside>
        </div>
    </>;
}
