export function createAuditService(http) {
    return {
        list: signal => http.get("/auditoria", signal)
    };
}
