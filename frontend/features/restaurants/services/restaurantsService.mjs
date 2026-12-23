export function createRestaurantsService(http) {
    return {
        list: signal => http.get("/super/restaurantes", signal),
        setActive: (id, body) => http.put(`/super/restaurantes/${id}/estado`, body),
        changeRole: (id, body) => http.put(`/super/administradores/${id}/perfil`, body),
        resetPassword: (id, body) => http.put(`/super/administradores/${id}/clave`, body),
        register: body => http.post("/super/administradores", body)
    };
}
