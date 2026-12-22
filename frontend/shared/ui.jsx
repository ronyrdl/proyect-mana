import { useEffect, useRef } from "react";
import { motion } from "motion/react";

export const timeZone = "America/Bogota";
const currency = new Intl.NumberFormat("es-CO", { style: "currency", currency: "COP", minimumFractionDigits: 0, maximumFractionDigits: 2 });
const dateTime = new Intl.DateTimeFormat("es-CO", { dateStyle: "medium", timeStyle: "short", timeZone });
export const money = value => currency.format(value);
export const sqlDate = value => new Date(value ? value.replace(" ", "T") + "Z" : NaN);
export const timestamp = value => value ? dateTime.format(sqlDate(value)) : "Fecha sin registrar";
export const units = items => items.reduce((sum, item) => sum + item.cantidad, 0);
export const cartTotal = items => items.reduce((sum, item) => sum + Math.round(item.precio * 100) * item.cantidad, 0) / 100;
export const normalize = text => text.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
export const destination = order => order.tipo === "mesa" ? `Mesa ${order.mesa}` :
    order.tipo === "domicilio" ? order.cliente : `Torre ${order.torre} · Apto. ${order.apartamento}`;
export const subDestination = order => order.tipo === "mesa" ? `${units(order.items)} unidades · Consumo en local` :
    order.tipo === "domicilio" ? order.direccion : "Histórico";
export const stateLabel = { abierto: "Cuenta abierta", pendiente: "Pago pendiente", pagado: "Pagado" };

const icons = {
    palette: "M12 3a9 9 0 1 0 0 18c4 0-2-6 3-6h3c5 0 4-12-6-12ZM7 11h.5M10 7h.5M15 8h.5M17 11h.5",
    cash: "M2 5h20v14H2zM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0M5 12h1m12 0h1",
    home: "M3 10l9-7 9 7v10h-6v-6H9v6H3z", menu: "M4 6h16M4 12h12M4 18h8",
    bag: "M5 8h14l1 13H4zM9 9V6a3 3 0 0 1 6 0v3", sales: "M4 4v16h17M8 15v-4m5 4V7m5 8V5",
    grid: "M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z",
    logout: "M11 4H5v16h6m-1-8h10m-4-4 4 4-4 4",
    cart: "M2 4h3l3 12h11l2-8H6m3 12h.01m8 0h.01",
    plus: "M12 5v14M5 12h14", search: "M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14Zm5-2 4 4",
    chevron: "m9 5 7 7-7 7", eye: "M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12Zm10 3a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z",
    print: "M6 9V3h12v6M6 17H3V9h18v8h-3M6 14h12v7H6zM17 12h1",
    trash: "M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 10v7m4-7v7"
};

export function Icon({ name }) {
    return <svg className="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={icons[name]}/></svg>;
}

export function Brand() {
    return <span className="brand"><span className="brand-mark"><img src="/img/mana-marca.png" alt=""/></span>
        <span className="brand-word">MOKE<small>PEDIDOS</small></span></span>;
}

export function Heading({ title, label, children }) {
    return <header className="heading"><div>{label && <p className="eyebrow">{label}</p>}<h1>{title}</h1></div>{children}</header>;
}

export function Empty({ children }) {
    return <div className="panel empty">{children}</div>;
}

export function Resource({ data, error, reload, children }) {
    if (error) return <Empty><p role="alert">{error}</p><button className="btn small" onClick={() => reload()}>Reintentar</button></Empty>;
    if (data === null) return <Empty><p role="status">Cargando…</p></Empty>;
    return children(data);
}

export function Search({ label, value, onChange }) {
    return <label className="search"><Icon name="search"/><input type="search" aria-label={label} placeholder={label} value={value} onChange={event => onChange(event.target.value)}/></label>;
}

export function Modal({ title, onClose, children }) {
    const ref = useRef(null);
    useEffect(() => {
        const modal = ref.current;
        if (typeof modal.showModal === "function") modal.showModal();
        else modal.open = true;
        return () => { if (typeof modal.close === "function") modal.close(); };
    }, []);
    return <dialog ref={ref} className="dialog" aria-label={title} onCancel={event => { event.preventDefault(); onClose(); }}>
        <motion.div initial={{ opacity: 0, scale: .97 }} animate={{ opacity: 1, scale: 1 }} className="dialog-content">
            <h2>{title}</h2>{children}
        </motion.div>
    </dialog>;
}

export function Badge({ order }) {
    return <span className={`badge ${order.estado_pago}`}>{stateLabel[order.estado_pago]}</span>;
}

export function PaymentOptions({ value, onChange }) {
    return <fieldset className="plain-fieldset"><legend className="sr-only">Método de pago</legend><div className="choices">
        <label><input required type="radio" name="metodo" value="0" checked={value === "0"} onChange={onChange}/><strong>Efectivo</strong></label>
        <label><input required type="radio" name="metodo" value="1" checked={value === "1"} onChange={onChange}/><strong>Transferencia</strong></label>
    </div></fieldset>;
}
