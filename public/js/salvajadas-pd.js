document.addEventListener('DOMContentLoaded', async () => {
    const contenedor = document.getElementById("menu");
    const API_BASE_URL = "http://localhost:3000";

    const CLAVE_CARRITO = "carrito_actual";

    // ============================================
    // 🔥 REPARADOR DEL CARRITO (si está corrupto lo arregla)
    // ============================================
    let carritoGuardado = JSON.parse(localStorage.getItem(CLAVE_CARRITO));

    if (!carritoGuardado || !Array.isArray(carritoGuardado.productos)) {
        carritoGuardado = { productos: [] };
        localStorage.setItem(CLAVE_CARRITO, JSON.stringify(carritoGuardado));
    }

    const mostrarNotificacion = (mensaje) => {
        const noti = document.createElement("div");
        noti.textContent = mensaje;
        noti.className = "notificacion-flotante";
        document.body.appendChild(noti);
        setTimeout(() => noti.remove(), 2000);
    };

    // ===================================================
    // ❤️ AGREGAR AL CARRITO (usa carrito.productos[])
    // ===================================================
    const agregarAlCarrito = (producto) => {
        let carrito = JSON.parse(localStorage.getItem(CLAVE_CARRITO));

        const existe = carrito.productos.find(p => p.id === producto.id);

        if (existe) {
            existe.cantidad++;
        } else {
            carrito.productos.push(producto);
        }

        localStorage.setItem(CLAVE_CARRITO, JSON.stringify(carrito));
        actualizarContadorCarrito();
        mostrarNotificacion(`✅ ${producto.nombre} agregado al carrito`);
    };

    // ===================================================
    // ❤️ CARGAR PRODUCTOS
    // ===================================================
    const cargarProductos = async () => {
        try {
            const response = await fetch(`${API_BASE_URL}/menu/salvajadas`);
            if (!response.ok) throw new Error(`Error ${response.status}`);

            const productos = await response.json();
            contenedor.innerHTML = "";

            if (!productos.length) {
                contenedor.innerHTML = `<p class="text-center text-muted">No hay productos.</p>`;
                return;
            }

            productos.forEach(prod => {
                const card = document.createElement("div");
                card.className = "col";

                card.innerHTML = `
                    <div class="card h-100 bg-dark text-white border-0 shadow">
                        <div class="card-body text-center">
                            <h5 class="card-title">${prod.nombre}</h5>
                            <p>${prod.descripcion || ""}</p>
                            <p class="fw-bold">$${prod.precio}</p>
                            <button class="btn btn-warning agregar"
                                data-id="${prod.id}"
                                data-nombre="${prod.nombre}"
                                data-precio="${prod.precio}">
                                Agregar
                            </button>
                        </div>
                    </div>
                `;

                contenedor.appendChild(card);
            });

            document.querySelectorAll(".agregar").forEach(btn => {
                btn.addEventListener("click", e => {
                    agregarAlCarrito({
                        id: Number(e.target.dataset.id),
                        nombre: e.target.dataset.nombre,
                        precio: Number(e.target.dataset.precio),
                        cantidad: 1
                    });
                });
            });

        } catch (error) {
            console.error(error);
            contenedor.innerHTML = `<p class="text-danger text-center">Error cargando productos</p>`;
        }
    };

    cargarProductos();
    actualizarContadorCarrito();
});

// ===================================================
// ❤️ CONTADOR CARRITO (total de productos)
// ===================================================
function actualizarContadorCarrito() {
    const carrito = JSON.parse(localStorage.getItem("carrito_actual")) || { productos: [] };
    const contador = document.getElementById("contador-carrito");

    if (!contador) return;

    if (carrito.productos.length > 0) {
        const total = carrito.productos.reduce((s, p) => s + p.cantidad, 0);
        contador.textContent = total;
        contador.style.display = "inline";
    } else {
        contador.style.display = "none";
    }
}
