export function createCashService(http) {
    return {
        current: signal => http.get("/caja", signal),
        history: signal => http.get("/caja/historial", signal),
        detail: (id, signal) => http.get(`/caja/historial/${id}`, signal),
        open: base => http.post("/caja/abrir", { base }),
        close: (id, body) => http.post(`/caja/${id}/cerrar`, body),
        expense: (id, body, key) => http.post(`/caja/${id}/gastos`, body, key)
    };
}
