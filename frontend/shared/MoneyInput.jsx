import { useState } from "react";
import { formatCOP, readCOP } from "./cop.mjs";

export function MoneyInput({ name, defaultValue, onValue, required, min = 0, max = 100000000, placeholder = "0" }) {
    const [amount, setAmount] = useState(defaultValue ?? "");
    const [error, setError] = useState("");
    const initial = defaultValue === undefined || defaultValue === "" ? "" : formatCOP(Number(defaultValue)).slice(2);
    function change(event) {
        const input = event.currentTarget;
        const raw = input.value;
        const before = raw.slice(0, input.selectionStart);
        const parsed = readCOP(raw, event.nativeEvent.inputType === "insertFromPaste");
        const value = parsed?.value ?? "";
        const message = !parsed ? "Usa puntos para miles y coma para centavos. Ejemplo: 100.000,50." :
            value && (Number(value) < min || Number(value) > max) ?
                `Ingresa un valor entre ${formatCOP(min)} y ${formatCOP(max)}.` : "";
        input.setCustomValidity(message);
        setError(message);
        setAmount(value);
        onValue?.(value);
        if (!parsed || parsed.display === raw) return;
        const remaining = raw.slice(before.length).replaceAll(".", "").length;
        input.value = parsed.display;
        let cursor = input.value.length;
        for (let n = remaining; n && cursor > 0;) {
            if (input.value[--cursor] !== ".") n--;
        }
        if (event.nativeEvent.inputType === "deleteContentBackward" && input.value[cursor - 1] === ".") cursor--;
        input.setSelectionRange(cursor, cursor);
    }
    return <>
        <input type="text" inputMode="decimal" autoComplete="off" defaultValue={initial} required={required}
            placeholder={placeholder} onChange={change} aria-invalid={Boolean(error)}/>
        {name && <input type="hidden" name={name} value={amount}/>}
        {error && <small className="error" role="alert">{error}</small>}
    </>;
}
