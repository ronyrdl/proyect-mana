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
                <tr><td colspan="13" class="text-zinc-400 py-8">No hay pedidos registrados</td></tr>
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
                </tr>
            `;
        });

    } catch (error) {
        tabla.innerHTML = `
            <tr><td colspan="13" class="text-red-400 py-8">Error cargando pedidos</td></tr>
        `;
        console.error(error);
    }
}


// -------- FORMATEAR FECHA (Día de Mes de Año) --------
function formatearFecha(fecha) {
    const f = new Date(fecha);
    const meses = [
        "Enero","Febrero","Marzo","Abril","Mayo","Junio",
        "Julio","Agosto","Septiembre","Octubre","Noviembre","Diciembre"
    ];

    return `${f.getDate()} de ${meses[f.getMonth()]} de ${f.getFullYear()}`;
}
// -------------------------------
//   DESCARGAR PDF SEGÚN MÉTODO
// -------------------------------

document.getElementById("btnPDF").addEventListener("click", generarPDFs);
document.getElementById("btnReiniciar").addEventListener("click", eliminarTodosLosPedidos);


function generarPDFs() {
    const { jsPDF } = window.jspdf;

    const filas = document.querySelectorAll("#tablaPedidos tr");

    let efectivo = [];
    let transferencia = [];

    filas.forEach(fila => {
        const columnas = fila.querySelectorAll("td");
        if (columnas.length < 10) return;

        const numero = columnas[0].innerText;
        const torre = columnas[1].innerText;
        const apto  = columnas[2].innerText;
        const productos = columnas[3].innerText.replace(/\n/g, " | ");
        const cantidad = columnas[4].innerText;
        const total = columnas[5].innerText.replace("$", "").replace(/\./g, "");
        const metodo = columnas[6].innerText;
        const cambio = columnas[7].innerText;
        const desc = columnas[8].innerText;
        const fecha = columnas[9].innerText;

        const registro = {
            numero,
            torre,
            apto,
            productos,
            cantidad,
            total: Number(total),
            metodo,
            cambio,
            desc,
            fecha
        };

        if (metodo.includes("Efectivo")) {
            efectivo.push(registro);
        } else if (metodo.includes("Transferencia")) {
            transferencia.push(registro);
        }
    });

    generarPDF("pedidos_efectivo.pdf", "Pedidos en Efectivo", efectivo);
    generarPDF("pedidos_transferencia.pdf", "Pedidos por Transferencia", transferencia);
}


function generarPDF(nombreArchivo, titulo, datos) {
    const { jsPDF } = window.jspdf;

    const pdf = new jsPDF({
        orientation: "landscape", // HORIZONTAL
        unit: "mm",
        format: "letter"
    });

    pdf.setFontSize(16);
    pdf.text(titulo, 10, 15);

    // CABECERA TABLA
    const columnas = [
        "Pedido",
        "Torre",
        "Apto",
        "Productos",
        "Cant",
        "Total",
        "Cambio",
        "Descripción",
        "Fecha"
    ];

    let filas = [];

    let sumaTotal = 0;

    datos.forEach(d => {
        filas.push([
            d.numero,
            d.torre,
            d.apto,
            d.productos,
            d.cantidad,
            "$" + d.total.toLocaleString(),
            d.cambio,
            d.desc,
            d.fecha
        ]);

        sumaTotal += d.total;
    });

    // AutoTable
    pdf.autoTable({
        head: [columnas],
        body: filas,
        startY: 20,
        styles: { fontSize: 9, cellPadding: 2 },
        headStyles: { fillColor: [50, 50, 50] },
        theme: "grid"
    });

    // SUMA FINAL ABAJO
    pdf.setFontSize(14);
    pdf.text(
        "TOTAL GENERAL: $" + sumaTotal.toLocaleString(),
        10,
        pdf.lastAutoTable.finalY + 10
    );

    pdf.save(nombreArchivo);
}

// ------------------ ELIMINAR TODOS LOS PEDIDOS ------------------
async function eliminarTodosLosPedidos() {
    if (!confirm("¿Seguro que deseas eliminar TODOS los pedidos?")) return;

    try {
        const res = await fetch("http://localhost:3000/pedidos/eliminar_todos", {
            method: "DELETE"
        });

        const data = await res.json();
        alert(data.mensaje);

        cargarPedidos(); // refrescar tabla después de borrar

    } catch (error) {
        console.error(error);
        alert("Error eliminando los pedidos");
    }
}
