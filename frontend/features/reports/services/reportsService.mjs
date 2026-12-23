export function createReportsService(http) {
    const sales = (params, signal) => http.get("/ventas?" + new URLSearchParams(params), signal);
    return {
        summary: (period, signal) => sales({ period }, signal),
        page: (period, method, before, signal) => sales({
            period, view: "page", ...(method && { method }), ...(before && { before })
        }, signal),
        print: (period, method) => sales({ period, view: "print", ...(method && { method }) })
    };
}
