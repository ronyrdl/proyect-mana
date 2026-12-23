export function createAuthService(http) {
    return {
        login: credentials => http.postAnonymous("/login", credentials),
        verify: () => http.get("/verificar"),
        changePassword: contraseña => http.post("/clave", { contraseña })
    };
}
