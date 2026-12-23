// Los puntos agrupan miles en pantalla. Solo la coma introduce centavos.
const group = digits => digits.replace(/\B(?=(\d{3})+(?!\d))/g, ".");

export function formatCOP(pesos) {
    const cents = Math.round(Math.abs(pesos) * 100);
    const fraction = cents % 100;
    return (pesos < 0 ? "-$\u00a0" : "$\u00a0") + group(String(Math.floor(cents / 100))) +
        (fraction ? "," + String(fraction).padStart(2, "0") : "");
}

export function readCOP(text, pasted = false) {
    if (text === "") return { display: "", value: "" };
    const clean = text.trim().replace(/^\$\s*/, "");
    if (pasted && !/^(?:\d+|\d{1,3}(?:\.\d{3})+)(?:,\d{1,2})?$/.test(clean)) return null;
    const digits = clean.replaceAll(".", "");
    if (!/^\d+(,\d{0,2})?$/.test(digits)) return null;
    const [whole, fraction] = digits.split(",");
    const pesos = whole.replace(/^0+(?=\d)/, "");
    return {
        display: group(pesos) + (fraction === undefined ? "" : "," + fraction),
        value: pesos + (fraction ? "." + fraction : "")
    };
}
