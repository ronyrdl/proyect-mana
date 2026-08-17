document.addEventListener("DOMContentLoaded", () => {
    cargarPedidos();
    setInterval(cargarPedidos, 5000); // refresca cada 5s
});

async function cargarPedidos() {
    const tabla = document.getElementById("tablaPedidos");

    try {
        const res = await fetch("http://localhost:3000/pedidos");
        const data = await res.json();

        if (!Array.isArray(data) || data.length === 0) {
            tabla.innerHTML = `
                <tr><td colspan="14" class="text-zinc-400 py-8">No hay pedidos registrados</td></tr>
            `;
            return;
        }

        // AGRUPAR POR NÚMERO DE PEDIDO
        const pedidosAgrupados = {};

        data.forEach(item => {
            const np = item.numero_pedido;

            if (!pedidosAgrupados[np]) {
                pedidosAgrupados[np] = {
                    numero_pedido: np,
                    torre: item.torre,
                    apartamento: item.apartamento,
                    productos: [],
                    fecha: item.fecha,
                    metodo_transferencia: item.metodo_pago,
                    cambio: item.cambio,
                    descripcion: item.descripcion,
                };
            }

            pedidosAgrupados[np].productos.push({
                nombre: item.producto,
                categoria: item.categoria,
                precio: item.precio,
                cantidad: item.cantidad,
                total: item.cantidad * item.precio
            });
        });

        tabla.innerHTML = "";

        Object.values(pedidosAgrupados).forEach(pedido => {

            const totalPedido = pedido.productos.reduce((acc, p) => acc + p.total, 0);

            const productosHTML = pedido.productos
                .map(p => `${p.nombre} (${p.categoria || 'N/A'}) — ${p.cantidad} und — $${p.total}`)
                .join("<br>");

            const cantidadTotal = pedido.productos.reduce((acc, p) => acc + p.cantidad, 0);

            tabla.innerHTML += `
                <tr>
                    <td>${pedido.numero_pedido}</td>
                    <td>Torre ${pedido.torre}</td>
                    <td>${pedido.apartamento}</td>
                    <td>${productosHTML}</td>
                    <td>${cantidadTotal}</td>
                    <td>$${totalPedido}</td>
                    <td>${pedido.metodo_transferencia == 'Transferencia' ? "Transferencia" : "Efectivo"}</td>
                    <td>${pedido.cambio && pedido.cambio > 0 ? "$" + pedido.cambio : "No"}</td>
                    <td>${pedido.descripcion || "Sin descripción"}</td>
                    <td>${formatearFecha(pedido.fecha)}</td>
                    <td>
                        <button class="mana-btn mana-btn-sm" onclick='imprimirFactura(${JSON.stringify(pedido)})'>
                            Imprimir
                        </button>
                        <button class="mana-btn mana-btn-sm mana-btn-danger" onclick="eliminarPedido(${pedido.numero_pedido})">
                            Eliminar
                        </button>
                    </td>
                </tr>
            `;
        });

    } catch (error) {
        tabla.innerHTML = `
            <tr><td colspan="14" class="text-red-400 py-8">Error cargando pedidos</td></tr>
        `;
        console.error(error);
    }
}


// -------- FORMATEAR FECHA (Día de Mes de Año) --------
function formatearFecha(fecha) {
    const f = new Date(fecha);
    const meses = [
        "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
        "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"
    ];

    return `${f.getDate()} de ${meses[f.getMonth()]} de ${f.getFullYear()}`;
}


// -------- ELIMINAR PEDIDO --------
async function eliminarPedido(numero_pedido) {
    const pin = prompt("Ingresa el PIN para eliminar el pedido:");

    if (!pin) {
        alert("Debes ingresar el PIN");
        return;
    }

    if (!confirm(`¿Seguro que deseas eliminar el pedido #${numero_pedido}?`)) {
        return;
    }

    try {
        const res = await fetch("http://localhost:3000/pedidos/eliminar_por_numero", {
            method: "DELETE",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                numero_pedido,
                pin
            })
        });

        const data = await res.json();
        alert(data.mensaje);

        cargarPedidos();

    } catch (error) {
        console.error(error);
        alert("Error eliminando el pedido");
    }
}


// -------- IMPRIMIR FACTURA --------
function imprimirFactura(datos) {

    const productosHtml = datos.productos
        .map(p => `${p.nombre} (${p.categoria || "Sin categoría"}) x${p.cantidad} - $${Number(p.total).toLocaleString()}`)
        .join("<br>");

    const totalPedido = datos.productos.reduce((a, b) => a + b.total, 0);

    const vent = window.open("", "_blank");
    vent.document.write(`
    <html>
    <head>
        <title>Factura #${datos.numero_pedido}</title>

<style>
    @page {
        size: auto;
        margin: 4mm;
    }

    body {
        font-family: monospace;
        font-size: 15px;
        width: 260px;
        margin: 0 auto;
        text-align: center;
        padding: 2mm 0;
    }

    .logo {
        width: 120px;
        margin: 0 auto 10px;
        display: block;
    }

    .datos {
        text-align: center;
        font-size: 15px;
        margin: 6px 0;
    }

    .descripcion {
        text-align: left;
        word-wrap: break-word;
        font-size: 15px;
        margin: 6px 0;
    }

    .linea {
        border-top: 1px dashed #000;
        margin: 6px 0;
    }

    .total {
        font-weight: bold;
        font-size: 17px;
        margin-top: 8px;
    }

    .gracias {
        margin-top: 12px;
        font-weight: bold;
        font-size: 17px;
    }
</style>

</head>
<body>

    <img src="https://github.com/ronyrdl/mana/blob/main/static/css/img/mana.png?raw=true" class="logo">
    <div><strong>*** MANA ***</strong></div>

    <div class="datos">
        <div><strong>ID Pedido:</strong> ${datos.numero_pedido}</div>
        <div><strong>Torre:</strong> ${datos.torre}</div>
        <div><strong>Apartamento:</strong> ${datos.apartamento}</div>
    </div>

    <div class="linea"></div>

    <div style="text-align:left; font-size:15px;">
        ${productosHtml}
    </div>

    <div class="linea"></div>

    <div class="total"><strong>Total:</strong> $${Number(totalPedido).toLocaleString()}</div>

    <div class="datos">
        <div><strong>Método de pago:</strong> ${datos.metodo_transferencia}</div>
        <div><strong>¿Cambio?:</strong> ${datos.cambio > 0 ? "$" + datos.cambio : "No"}</div>
    </div>

    <div class="linea"></div>

    <div class="datos descripcion">
        <strong>Descripción:</strong><br>
        ${(datos.descripcion || 'Sin descripción')
            .replace(/\n/g, '<br>')
            .replace(/\r/g, '')}
    </div>

    <div class="linea"></div>

    <div><strong>Fecha:</strong> ${formatearFecha(datos.fecha)}</div>

    <div class="gracias">¡Gracias por tu compra!</div>

    <script>
        window.print();
    </script>

</body>
</html>
    `);

    vent.document.close();
}
