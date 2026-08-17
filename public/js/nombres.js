document.addEventListener("DOMContentLoaded", () => {
    const datosUsuario = JSON.parse(localStorage.getItem("admin"));

    if (datosUsuario && datosUsuario.usuario) {
        document.getElementById("resultado").innerHTML =
            "Bienvenida " + datosUsuario.usuario;
    } else {
        document.getElementById("resultado").innerHTML =
            "Bienvenida";
    }
});
