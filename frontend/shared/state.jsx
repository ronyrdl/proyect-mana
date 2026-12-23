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
