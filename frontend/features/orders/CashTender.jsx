import { MoneyInput } from "../../shared/MoneyInput.jsx";
import { money } from "../../shared/ui.jsx";

export function changeDue(tender, total) {
    return (Math.round(Number(tender) * 100) - Math.round(total * 100)) / 100;
}

export function CashTender({ total, value, onValue, delivery = false }) {
    const due = changeDue(value, total);
    return <>
        <label className="field">{delivery ? "¿Con cuánto pagará el cliente? (opcional)" : "Efectivo recibido (COP)"}
            <MoneyInput defaultValue={value} onValue={onValue} required={!delivery}/>
        </label>
        <div className="callout" aria-live="polite">
            {value === "" ? (delivery ? "Puedes indicar el billete al registrar el cobro." : "Ingresa el efectivo para calcular el vuelto.") :
                due < 0 ? <strong className="error">Faltan {money(-due)}</strong> :
                <strong>{due ? "Vuelto a entregar" : "Pago exacto · Vuelto"} {money(due)}</strong>}
        </div>
    </>;
}

export function CashDetail({ order }) {
    if (order.metodo_pago !== "Efectivo" || !order.cambio || order.vuelto == null) return null;
    const paid = order.estado_pago === "pagado";
    return <div className="cash-detail">
        <p>{paid ? "Efectivo recibido" : "Paga con"} · {money(order.cambio)}</p>
        <strong>{paid ? "Vuelto" : "Vuelto a entregar"} · {money(order.vuelto)}</strong>
    </div>;
}
