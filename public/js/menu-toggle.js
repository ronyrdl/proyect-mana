// =============================
//  CONFIG
// =============================
const API_URL = "http://localhost:3000/categorias";

const categorias = [
    { id: 1, nombre: "Picadas", switch: "switch1" },
    { id: 2, nombre: "Salchipapas", switch: "switch2" },
    { id: 3, nombre: "Perros", switch: "switch3" },
    { id: 4, nombre: "Patacones", switch: "switch4" },
    { id: 5, nombre: "Hamburguesas", switch: "switch5" },
    { id: 6, nombre: "Adicionales", switch: "switch6" },
    { id: 7, nombre: "Promociones", switch: "switch7" },
    { id: 8, nombre: "Sandwich", switch: "switch8" },
    { id: 9, nombre: "Menu infantil", switch: "switch9" },
    { id: 10, nombre: "Salvajadas", switch: "switch10" },
    { id: 11, nombre: "Bebidas", switch: "switch11" }
];

// =============================
//  CARGAR ESTADOS AL INICIAR
// =============================
async function cargarEstados() {
    try {
        const res = await fetch(API_URL);
        if (!res.ok) throw new Error(`Error ${res.status}`);

        const lista = await res.json();

        lista.forEach(cat => {
            const encontrado = categorias.find(c => c.id === cat.id);
            if (encontrado) {
                const sw = document.getElementById(encontrado.switch);
                if (sw) {
                    sw.checked = Boolean(cat.activa);
                }
            }
        });

    } catch (error) {
        console.error("Error cargando categorías:", error);
        alert("No se pudieron cargar las categorías");
    }
}

// =============================
//  ACTUALIZAR ESTADO
// =============================
async function actualizarEstado(id, activa) {
    try {
        const res = await fetch(`${API_URL}/${id}/estado`, {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ activa: activa ? 1 : 0 })
        });

        const data = await res.json();

        if (!res.ok) {
            alert(data.mensaje || "Error al actualizar");
            return;
        }

        alert(data.mensaje);

    } catch (error) {
        console.error("Error actualizando estado:", error);
        alert("Error al actualizar la categoría");
    }
}

// =============================
//  ACTIVAR SWITCHES
// =============================
function activarSwitches() {
    categorias.forEach(cat => {
        const sw = document.getElementById(cat.switch);
        if (!sw) return;

        sw.addEventListener("change", () => {
            actualizarEstado(cat.id, sw.checked);
        });
    });
}

// =============================
//  INICIAR
// =============================
document.addEventListener("DOMContentLoaded", () => {
    cargarEstados();
    activarSwitches();
});
