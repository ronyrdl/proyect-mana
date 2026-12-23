export function createAuditService(http) {
    return {
        list: (params, signal) => http.get("/auditoria?" + new URLSearchParams(params), signal)
    };
}
