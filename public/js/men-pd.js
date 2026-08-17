document.addEventListener('DOMContentLoaded', async () => {
    const contenedor = document.getElementById("menu");
    const API_BASE_URL = 'https://mana-api-czlu.onrender.com';
    const ENDPOINT_CLIENTES_ME = `${API_BASE_URL}/clientes/me`; 

    const token = localStorage.getItem('authToken');
    let cliente = null;

    if (!token) {
        alert("Por favor inicia sesión o regístrate antes de hacer un pedido.");
        window.location.href = "../html/pedidos-cl.html";
        return;
    }

    try {
        const response = await fetch(ENDPOINT_CLIENTES_ME, {
            method: 'GET',
            headers: { 
                'Authorization': `Bearer ${token}`,
                'Content-Type': 'application/json' 
            }
        });

        if (!response.ok) throw new Error('Sesión inválida o expirada.');
        cliente = await response.json();

        if (!cliente || !cliente.id) throw new Error('ID de cliente no disponible en la respuesta del servidor.');

        // 🔹 Manejo del carrito
        const agregarAlCarrito = (producto) => {
            const claveCarrito = `carrito_${cliente.id}`;
            let carrito = JSON.parse(localStorage.getItem(claveCarrito));

            // Si no existe carrito o es de otro cliente → se reinicia
            if (!carrito || carrito.clienteId !== cliente.id) { 
                carrito = { clienteId: cliente.id, productos: [] };
            }

            // Convertimos el ID a string para una comparación segura
            const existe = carrito.productos.find(item => String(item.id) === String(producto.id));

            if (existe) {
                existe.cantidad++;
            } else {
                carrito.productos.push(producto);
            }

            localStorage.setItem(claveCarrito, JSON.stringify(carrito));
            actualizarContadorCarrito(cliente.id);
            alert(`✅ ${producto.nombre} agregado al carrito`);
        };

        // 🔹 Cargar productos
        const cargarproductos = async () => {
            try {
                const response = await fetch("https://mana-api-czlu.onrender.com/menu/menu%20infantil");
                if (!response.ok) throw new Error(`Error ${response.status}`);

                const productos = await response.json();
                contenedor.innerHTML = "";

                if (productos.length === 0) {
                    contenedor.innerHTML = `<p class="text-center text-muted">No hay productos en esta categoría.</p>`;
                    return;
                }

                productos.forEach(prod => {
                    const card = document.createElement("div");
                    card.className = "col";

                    card.innerHTML = `
                        <div class="card h-100 bg-dark text-white border-0 shadow">
                            <img src="${prod.imagen || 'https://via.placeholder.com/300x180'}" 
                                 class="card-img-top" 
                                 alt="${prod.nombre}">
                            <div class="card-body text-center">
                                <h5 class="card-title text-carts">${prod.nombre}</h5>
                                <p class="card-text">${prod.descripcion || ''}</p>
                                <p class="fw-bold text-white">$${prod.precio}</p>
                                <button class="btn btn-warning agregar-carrito" 
                                    data-id="${prod.id}" 
                                    data-nombre="${prod.nombre}" 
                                    data-precio="${prod.precio}">
                                    Agregar al carrito
                                </button>
                            </div>
                        </div>
                    `;
                    contenedor.appendChild(card);
                });

                document.querySelectorAll('.agregar-carrito').forEach(boton => {
                    boton.addEventListener('click', e => {
                        const producto = {
                            id: String(e.target.dataset.id),
                            nombre: e.target.dataset.nombre,
                            precio: parseFloat(e.target.dataset.precio),
                            cantidad: 1
                        };
                        agregarAlCarrito(producto);
                    });
                });

            } catch (error) {
                console.error("Error al cargar los productos de adicionales:", error);
                contenedor.innerHTML = `<p class="text-center text-danger">Error al cargar los productos.</p>`;
            }
        };

        cargarproductos(); 
        actualizarContadorCarrito(cliente.id);

    } catch (error) {
        console.error("Error de autenticación:", error);
        alert("Tu sesión ha expirado o es inválida. Por favor inicia sesión nuevamente.");
        localStorage.removeItem('authToken');
        localStorage.removeItem('cliente');
        window.location.href = "../html/pedidos-cl.html";
        return;
    }
});

// 🔹 Función global para actualizar el contador del carrito
function actualizarContadorCarrito(clienteId) {
    const claveCarrito = `carrito_${clienteId}`;
    const carrito = JSON.parse(localStorage.getItem(claveCarrito));
    const contador = document.getElementById("contador-carrito");

    if (contador) {
        if (carrito && carrito.productos && carrito.productos.length > 0) {
            const total = carrito.productos.reduce((sum, item) => sum + item.cantidad, 0);
            contador.textContent = total;
            contador.style.display = "inline"; // 🔹 se muestra solo si hay productos
        } else {
            contador.style.display = "none"; // 🔹 se oculta si no hay productos
        }
    }

}
