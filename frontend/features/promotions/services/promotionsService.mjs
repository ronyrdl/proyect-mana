export function createPromotionsService(http) {
    return {
        list: signal => http.get("/promociones", signal),
        create: body => http.post("/promociones", body),
        remove: id => http.delete(`/promociones/${id}`)
    };
}
