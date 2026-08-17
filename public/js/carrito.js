document.addEventListener('DOMContentLoaded', () => {

    function notificacion(msg) {
        const div = document.createElement("div");
        div.className = "noti-flotante";
        div.textContent = msg;
        document.body.appendChild(div);

        setTimeout(() => div.classList.add("mostrar"), 50);
        setTimeout(() => {
            div.classList.remove("mostrar");
            setTimeout(() => div.remove(), 300);
        }, 2500);
    }

    const style = document.createElement("style");
    style.textContent = `
        .noti-flotante {
            position: fixed;
            top: 20px;
            right: -300px;
            background: linear-gradient(135deg, #fde047, #eab308);
            color: #1c1917;
            padding: 12px 18px;
            border-radius: 12px;
            font-size: 16px;
            font-weight: bold;
            z-index: 9999;
            box-shadow: 0 8px 24px rgba(0, 0, 0, 0.35);
            transition: all .3s ease;
        }
        .noti-flotante.mostrar {
            right: 20px;
        }
    `;
    document.head.appendChild(style);

    const carritoKey = "carrito_actual";
    let carrito = JSON.parse(localStorage.getItem(carritoKey)) || { productos: [] };

    const carritoContainer = document.getElementById('carrito');
    const totalTexto = document.getElementById('total');
    const metodoPago = document.getElementById('metodoPago');
    const campoCambio = document.getElementById('campoCambio');
    const necesitaCambio = document.getElementById('necesitaCambio');
    const descripcion = document.getElementById('descripcion');
    const btnEnviar = document.getElementById('btnEnviar');

    metodoPago.addEventListener('change', () => {
        campoCambio.style.display = metodoPago.value === '0' ? 'block' : 'none';
    });

    document.querySelectorAll('#opcionesDescripción button').forEach(btn => {
        btn.addEventListener('click', () => {
            const texto = btn.textContent.trim();
            if (!descripcion.value.includes(texto)) {
                descripcion.value += descripcion.value ? `, ${texto}` : texto;
            }
        });
    });

    function renderCarrito() {
        carritoContainer.innerHTML = '';

        if (carrito.productos.length === 0) {
            carritoContainer.innerHTML = '<p class="text-center text-zinc-400">Carrito vacío</p>';
            totalTexto.textContent = '';
            return;
        }

        carrito.productos.forEach((p, i) => {
            const div = document.createElement('div');
            div.className = 'flex justify-between items-center border-b border-zinc-800 py-3';

            div.innerHTML = `
                <span>${p.nombre} - $${p.precio}</span>
                <div>
                    <button class="mana-btn mana-btn-sm" onclick="cambiarCantidad(${i}, -1)">-</button>
                    <span class="mx-2">${p.cantidad}</span>
                    <button class="mana-btn mana-btn-sm" onclick="cambiarCantidad(${i}, 1)">+</button>
                    <button class="mana-btn mana-btn-sm mana-btn-danger" onclick="eliminarProducto(${i})">X</button>
                </div>
            `;

            carritoContainer.appendChild(div);
        });

        const total = carrito.productos.reduce((acc, p) => acc + p.precio * p.cantidad, 0);
        totalTexto.textContent = `Total: $${total}`;
    }

    window.cambiarCantidad = (i, cambio) => {
        carrito.productos[i].cantidad += cambio;
        if (carrito.productos[i].cantidad <= 0) carrito.productos.splice(i, 1);
        guardar();
        renderCarrito();
    };

    window.eliminarProducto = (i) => {
        carrito.productos.splice(i, 1);
        guardar();
        renderCarrito();
    };

    function guardar() {
        localStorage.setItem(carritoKey, JSON.stringify(carrito));
    }

    btnEnviar.addEventListener('click', async () => {

        if (carrito.productos.length === 0) {
            alert('Carrito vacío');
            return;
        }

        if (!metodoPago.value) {
            alert('Selecciona método de pago');
            return;
        }

        const torre = prompt("Ingresa la torre:");
        const apartamento = prompt("Ingresa el apartamento:");

        if (!torre || !apartamento) {
            alert("Debes ingresar torre y apartamento");
            return;
        }

        const pedido = {
            torre,
            apartamento,
            metodo_transferencia: Number(metodoPago.value),  // <---- ✔️ YA ENVÍA 0 o 1
            cambio: metodoPago.value === "0" ? Number(necesitaCambio.value || 0) : 0,
            descripcion: descripcion.value.trim(),
            items: carrito.productos.map(p => ({
                producto_id: p.id,
                precio: p.precio,
                cantidad: p.cantidad
            }))
        };

        try {
            const res = await fetch("http://localhost:3000/pedidos", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(pedido)
            });

            const data = await res.json();

            if (!res.ok) {
                alert(data.mensaje || "Error al enviar el pedido");
                return;
            }

            notificacion(`Pedido enviado (#${data.numero_pedido})`);

            carrito = { productos: [] };
            guardar();
            renderCarrito();

        } catch (err) {
            console.error(err);
            alert("❌ Error conectando con el servidor");
        }
    });

    renderCarrito();
});
