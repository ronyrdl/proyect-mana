export function createCashService(http) {
    return {
        status: signal => http.get("/caja?status=1", signal),
        current: signal => http.get("/caja", signal),
        history: (before, signal) => http.get("/caja/historial?limit=30" + (before ? "&before=" + before : ""), signal),
        detail: (id, signal) => http.get(`/caja/historial/${id}`, signal),
        open: base => http.post("/caja/abrir", { base }),
        close: (id, body) => http.post(`/caja/${id}/cerrar`, body),
        expense: (id, body, key) => http.post(`/caja/${id}/gastos`, body, key)
    };
}
