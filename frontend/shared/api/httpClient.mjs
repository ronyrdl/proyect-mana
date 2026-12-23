const API_BASE = "/api/v1";

async function request(route, token, { method = "GET", body, key, signal, onEvent } = {}) {
    const headers = {};
    if (token) headers.Authorization = "Bearer " + token;
    if (body !== undefined) headers["Content-Type"] = "application/json";
    if (key) headers["Idempotency-Key"] = key;
    let response;
    try {
        response = await fetch(API_BASE + route, { method, headers, signal, body: body === undefined ? undefined : JSON.stringify(body) });
    } catch (error) {
        if (signal?.aborted) throw error;
        throw new Error("No se pudo conectar con el servidor. Intenta de nuevo.");
    }
    if (response.ok && onEvent) {
        const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
        let buffer = "";
        while (true) {
            const { done, value } = await reader.read();
            if (done) return;
            const messages = (buffer + value).split("\n\n");
            buffer = messages.pop();
            for (const message of messages) if (message.startsWith("data: ")) onEvent(message.slice(6));
        }
    }
    const data = await response.json().catch(() => null);
    if (!response.ok || data === null) {
        const error = new Error(data?.mensaje || "No pudimos completar la solicitud.");
        error.status = response.status;
        throw error;
    }
    return data;
}

export function createHttpClient(getToken, onExpired) {
    async function send(route, options, anonymous = false) {
        const token = anonymous ? null : getToken();
        try {
            return await request(route, token, options);
        } catch (error) {
            if (error.status === 401 && token && getToken() === token) onExpired();
            throw error;
        }
    }
    return {
        watch: (route, signal, onEvent) => send(route, { signal, onEvent }),
        get: (route, signal) => send(route, { signal }),
        post: (route, body, key) => send(route, { method: "POST", body, key }),
        postAnonymous: (route, body) => send(route, { method: "POST", body }, true),
        put: (route, body) => send(route, { method: "PUT", body }),
        delete: (route, body) => send(route, { method: "DELETE", body })
    };
}
