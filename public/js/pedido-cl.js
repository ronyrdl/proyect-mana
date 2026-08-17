document.addEventListener('DOMContentLoaded', () => {
    const form = document.getElementById('clienteForm');

    form.addEventListener('submit', (e) => {
        e.preventDefault();

        const torre = document.getElementById('torre').value.trim();
        const apartamento = document.getElementById('apartamento').value.trim();

        if (!torre || !apartamento) {
            alert('Por favor completa todos los campos');
            return;
        }

        // ✅ Guardar datos del cliente (simple)
        const cliente = {
            torre,
            apartamento
        };

        localStorage.setItem('cliente', JSON.stringify(cliente));

        alert('Datos guardados correctamente');
        window.location.href = './menu-pd.html';
    });
});
