export function createCatalogService(http) {
    return {
        menu: signal => http.get("/menu", signal),
        available: signal => http.get("/menu?venta=1", signal),
        categories: signal => http.get("/categorias", signal),
        saveCategory: (id, body) => id == null ? http.post("/categorias", body) : http.put(`/categorias/${id}`, body),
        saveProduct: (id, body) => id == null ? http.post("/productos", body) : http.put(`/productos/${id}`, body),
        setActive: (id, activo) => http.put(`/productos/${id}/estado`, { activo }),
        setup: (categorias, pin) => http.post(categorias ? "/menu/inicial" : "/restaurante/pin", { categorias, pin })
    };
}
