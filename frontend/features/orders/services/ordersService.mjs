export function createOrdersService(http) {
    return {
        summary: signal => http.get("/pedidos/resumen", signal),
        create: (body, key) => http.post("/pedidos", body, key),
        collect: (number, body) => http.post(`/pedidos/${number}/cobrar`, body),
        remove: body => http.delete("/pedidos/eliminar_por_numero", body),
        removeAll: body => http.delete("/pedidos/eliminar_todos", body)
    };
}
