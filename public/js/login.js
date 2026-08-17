document.addEventListener('DOMContentLoaded', () => {

    const loginForm = document.getElementById('loginForm');
    const passwordField = document.getElementById('password');
    const showPasswordCheckbox = document.getElementById('showPassword');

    showPasswordCheckbox.addEventListener('change', () => {
        passwordField.type = showPasswordCheckbox.checked ? 'text' : 'password';
    });

    loginForm.addEventListener('submit', (e) => {
        e.preventDefault(); 

        const usuario = document.getElementById('username').value;
        const contraseña = document.getElementById('password').value;

        fetch("/login", {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({ usuario, contraseña })
        })
        .then(res => res.json())
        .then(data => {
            if (data.mensaje !== "Inicio de sesión exitoso") {
                alert("Usuario o contraseña incorrectos");
                return;
            }

            // ✅ Login OK
            localStorage.setItem("admin", JSON.stringify(data.admin));
            localStorage.setItem("token", data.token);
            window.location.href = "/html/bienvenido.html";
        })
        .catch(() => {
            alert("Error conectando con el servidor");
        });
    });

});
