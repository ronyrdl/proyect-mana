import { useCallback, useEffect, useEffectEvent, useState } from "react";
import { useApp } from "../../shared/state.jsx";
import { useResource } from "../../shared/hooks/useResource.js";

export function useOrderPage(query, method, refreshCash) {
    const { services } = useApp();
    const [search, setSearch] = useState(query);
    const [pages, setPages] = useState([]);
    const before = pages.at(-1);
    useEffect(() => {
        const timer = setTimeout(() => { setPages([]); setSearch(query); }, 250);
        return () => clearTimeout(timer);
    }, [query]);
    const load = useCallback(signal => services.orders.page({
        ...(before && { before }), ...(method === "pending" ? { pending: 1 } : method && { method }), ...(search && { q: search })
    }, signal), [services, before, method, search]);
    const [connected, setConnected] = useState(false);
    const resource = useResource(load, connected ? 60000 : 5000);
    const refreshVisible = useEffectEvent(() => {
        if (!document.hidden) { resource.reload(true); refreshCash(true); }
    });
    useEffect(() => {
        const controller = new AbortController();
        let retry, debounce;
        function refresh() {
            clearTimeout(debounce);
            debounce = setTimeout(refreshVisible, 150);
        }
        async function connect() {
            try {
                await services.orders.watch(controller.signal, () => {
                    setConnected(true);
                    refresh();
                });
            } catch {
                // Si el proxy interrumpe el canal, sigue disponible la consulta periódica.
            }
            if (!controller.signal.aborted) {
                setConnected(false);
                retry = setTimeout(connect, 5000);
            }
        }
        connect();
        document.addEventListener("visibilitychange", refresh);
        return () => {
            controller.abort();
            clearTimeout(retry);
            clearTimeout(debounce);
            document.removeEventListener("visibilitychange", refresh);
        };
    }, [services]);
    return { resource, pages, setPages };
}
