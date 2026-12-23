export function createOrdersService(http) {
    return {
        watch: (signal, onEvent) => http.watch("/pedidos/eventos", signal, onEvent),
        page: (filters, signal) => http.get("/pedidos/lista?" + new URLSearchParams(filters), signal),
        detail: (number, signal) => http.get("/pedidos/detalle/" + encodeURIComponent(number), signal),
        tables: signal => http.get("/pedidos/mesas", signal),
        summary: signal => http.get("/pedidos/resumen", signal),
        create: (body, key) => http.post("/pedidos", body, key),
        collect: (number, body) => http.post(`/pedidos/${number}/cobrar`, body),
        remove: body => http.delete("/pedidos/eliminar_por_numero", body),
        removeAll: body => http.delete("/pedidos/eliminar_todos", body)
    };
}
