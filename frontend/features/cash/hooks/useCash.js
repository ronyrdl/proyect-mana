import { useCallback } from "react";
import { useApp } from "../../../shared/state.jsx";
import { useResource } from "../../../shared/hooks/useResource.js";

export function useCash() {
    const { services } = useApp();
    return useResource(services.cash.current, 10000);
}

export function useCashStatus() {
    const { services } = useApp();
    return useResource(services.cash.status, 10000);
}

export function useCashDetail(id) {
    const { services } = useApp();
    const load = useCallback(signal => services.cash.detail(id, signal), [services, id]);
    return useResource(load);
}
