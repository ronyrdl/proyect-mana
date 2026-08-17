document.addEventListener('DOMContentLoaded', () => {
    const contenedor = document.getElementById("menu");

    const cargarProductos = async () => {
        try {
            const response = await fetch("http://localhost:3000/menu/salvajadas");

            if (!response.ok) {
                throw new Error(`Error ${response.status}`);
            }

            const productos = await response.json();
            contenedor.innerHTML = "";

            if (!Array.isArray(productos) || productos.length === 0) {
                contenedor.innerHTML = `
                    <p class="text-center text-muted">
                        No hay productos en esta categoría.
                    </p>`;
                return;
            }

            productos.forEach(prod => {
                const card = document.createElement("div");
                card.className = "col";

                card.innerHTML = `
                    <div class="card h-100 bg-dark text-white border-0 shadow">
                        <div class="card-body text-center">
                            <h5 class="card-title text-carts">${prod.nombre}</h5>
                            <p class="card-text">${prod.descripcion || ''}</p>
                            <p class="fw-bold text-white">$${prod.precio}</p>
                        </div>
                    </div>
                `;

                contenedor.appendChild(card);
            });

        } catch (error) {
            console.error("Error al cargar productos:", error);
            contenedor.innerHTML = `
                <p class="text-center text-danger">
                    Error al cargar los productos.
                </p>`;
        }
    };

    cargarProductos();
});
