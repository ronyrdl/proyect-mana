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
                    <p class="text-center text-zinc-400">
                        No hay productos en esta categoría.
                    </p>`;
                return;
            }

            productos.forEach(prod => {
                const card = document.createElement("div");
                card.className = "col";

                card.innerHTML = `
                    <div class="mana-card">
                        <h5>${prod.nombre}</h5>
                        <p>${prod.descripcion || ''}</p>
                        <p class="precio">$${prod.precio}</p>
                    </div>
                `;

                contenedor.appendChild(card);
            });

        } catch (error) {
            console.error("Error al cargar productos:", error);
            contenedor.innerHTML = `
                <p class="text-center text-red-400">
                    Error al cargar los productos.
                </p>`;
        }
    };

    cargarProductos();
});
