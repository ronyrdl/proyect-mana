import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";

export const AppContext = createContext(null);
export const useApp = () => useContext(AppContext);

export function readCart(id) {
    try {
        const saved = JSON.parse(sessionStorage.getItem("moke-cart"));
        if (saved?.id !== id) return [];
        const products = saved.productos;
        return Array.isArray(products) ? products.filter(item => Number.isSafeInteger(item?.id) &&
            Number.isFinite(item.precio) && Number.isInteger(item.cantidad) && item.cantidad > 0)
            .map(item => ({ ...item, nombre: String(item.nombre ?? ""), cantidad: Math.min(item.cantidad, 99) })) : [];
    } catch {
        return [];
    }
}

export async function request(route, token, { method = "GET", body, key, signal } = {}) {
    const headers = {};
    if (token) headers.Authorization = "Bearer " + token;
    if (body !== undefined) headers["Content-Type"] = "application/json";
    if (key) headers["Idempotency-Key"] = key;
    let response;
    try {
        response = await fetch("/api/v1" + route, { method, headers, signal, body: body === undefined ? undefined : JSON.stringify(body) });
    } catch (error) {
        if (signal?.aborted) throw error;
        throw new Error("No se pudo conectar con el servidor. Intenta de nuevo.");
    }
    const data = await response.json().catch(() => null);
    if (!response.ok || data === null) {
        const error = new Error(data?.mensaje || "No pudimos completar la solicitud.");
        error.status = response.status;
        throw error;
    }
    return data;
}

export function useResource(path, poll = 0) {
    const { api } = useApp();
    const [data, setData] = useState(null);
    const [error, setError] = useState("");
    const controller = useRef(null);
    const reload = useCallback(async (quiet = false) => {
        if (!path) return;
        controller.current?.abort();
        const next = new AbortController();
        controller.current = next;
        try {
            const result = await api(path, { signal: next.signal });
            if (!next.signal.aborted) {
                setError("");
                setData(result);
            }
            return result;
        } catch (error) {
            if (!quiet && !next.signal.aborted) setError(error.message);
            return null;
        }
    }, [api, path]);
    useEffect(() => {
        reload();
        const timer = poll ? setInterval(() => { if (!document.hidden) reload(true); }, poll) : null;
        return () => { controller.current?.abort(); clearInterval(timer); };
    }, [reload, poll]);
    return { data, error, reload };
}

export function navigate(view, param = "") {
    location.hash = view + (param ? "/" + encodeURIComponent(param) : "");
}

export function pendingOrderKey(body) {
    const payload = JSON.stringify(body);
    try {
        const previous = JSON.parse(sessionStorage.getItem("mana-pending-order"));
        if (previous?.body === payload) return previous.key;
    } catch {
        sessionStorage.removeItem("mana-pending-order");
    }
    const key = crypto.randomUUID?.() || Array.from(crypto.getRandomValues(new Uint32Array(4)), word => word.toString(16).padStart(8, "0")).join("");
    sessionStorage.setItem("mana-pending-order", JSON.stringify({ body: payload, key }));
    return key;
}
