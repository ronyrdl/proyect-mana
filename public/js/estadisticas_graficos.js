async function cargarEstadisticasGraficos() {
    try {
        const response = await fetch("http://localhost:3000/estadisticas_dia");
        if (!response.ok) throw new Error("Error al obtener estadísticas");

        const stats = await response.json();
        

        // ------------------------------
        // 1️⃣ PRODUCTOS POR CATEGORÍA
        // ------------------------------
        const categorias = stats.productos_por_categoria.map(c => c.categoria);
        const cantidades = stats.productos_por_categoria.map(c => c.total);

        new Chart(document.getElementById('productosCategoriaChart'), {
            type: 'bar',
            data: {
                labels: categorias,
                datasets: [{
                    label: 'Cantidad vendida',
                    data: cantidades,
                    backgroundColor: '#facc15',
                    borderRadius: 6
                }]
            },
            options: {
                responsive: true,
                plugins: { legend: { display: false } },
                scales: { y: { beginAtZero: true, ticks: { color: '#a16207' } } }
            }
        });

        // ------------------------------
        // 2️⃣ PRODUCTO MÁS VENDIDO
        // ------------------------------
        const prod = stats.producto_mas_vendido;

        new Chart(document.getElementById('productoMasVendidoChart'), {
            type: 'doughnut',
            data: {
                labels: [
                    `${prod.nombre} (${prod.categoria})`,
                    "Otros productos"
                ],
                datasets: [{
                    data: [
                        prod.cantidad,
                        stats.total_pedidos - prod.cantidad
                    ],
                    backgroundColor: ['#fef9c3', '#eab308']
                }]
            },
            options: { responsive: true }
        });

        new Chart(document.getElementById('metodoPagoChart'), {
            type: 'doughnut',
            data: {
                labels: ["Efectivo", "Transferencia"],
                datasets: [{
                    data: [
                        stats.metodos_pago.efectivo,
                        stats.metodos_pago.transferencia
                    ],
                    backgroundColor: ['#fef9c3', '#fde047']
                }]
            },
            options: { responsive: true }
        });


    } catch (error) {
        console.error("Error al cargar estadísticas:", error);
        
    }
}

window.onload = cargarEstadisticasGraficos;
