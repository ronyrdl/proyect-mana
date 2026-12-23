export function createBrandingService(http) {
    return {
        get: signal => http.get("/personalizacion", signal),
        save: draft => http.put("/personalizacion", draft)
    };
}
