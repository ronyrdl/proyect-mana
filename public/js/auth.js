// =============================
//  GUARDA DE AUTENTICACIÓN (JWT)
//  Protege las páginas: sin token → login
// =============================

// 1️⃣ Añade el token a todas las peticiones fetch automáticamente
(function envolverFetch() {
    const original = window.fetch;
    window.fetch = function (url, options) {
        options = options || {};
        options.headers = options.headers || {};
        const token = localStorage.getItem("token");
        if (token && !options.headers.Authorization) {
            options.headers.Authorization = "Bearer " + token;
        }
        return original.call(this, url, options).then((res) => {
            // Si el servidor dice "no autorizado" → cerrar sesión y volver al login
            if (res.status === 401 && localStorage.getItem("token")) {
                localStorage.removeItem("token");
                localStorage.removeItem("admin");
                window.location.replace("/index.html");
            }
            return res;
        });
    };
})();

// 3️⃣ Cerrar sesión: borra el token y vuelve al login
function cerrarSesion() {
    localStorage.removeItem("token");
    localStorage.removeItem("admin");
    window.location.href = "/index.html";
}

// 4️⃣ Verifica la sesión al cargar la página
(async function verificarSesion() {
    const token = localStorage.getItem("token");

    if (!token) {
        window.location.replace("/index.html");
        return;
    }

    try {
        const res = await fetch("/verificar", { headers: { Authorization: "Bearer " + token } });
        if (res.status === 401) {
            localStorage.removeItem("token");
            localStorage.removeItem("admin");
            window.location.replace("/index.html");
        }
    } catch (err) {
        // Sin conexión: dejamos pasar para que la página intente cargar
    }
})();