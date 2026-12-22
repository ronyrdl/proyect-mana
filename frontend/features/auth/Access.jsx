import { useApp } from "../../shared/state.jsx";
import { Brand } from "../../shared/ui.jsx";
import { Form, Password } from "../../shared/Form.jsx";
import { Restaurants } from "../restaurants/Restaurants.jsx";
import { Setup } from "../catalog/Setup.jsx";

export function Access({ logout, accept }) {
    const { admin, api } = useApp();
    return <main className="management">
        <header className="manage-row"><Brand/><button className="btn small" onClick={logout}>Cerrar sesión</button></header>
        {admin.temporal ? <section className="panel stack change-key">
            <p className="eyebrow">{admin.restaurante} · {admin.usuario}</p><h1>Crea tu contraseña</h1>
            <p className="muted">Reemplaza la contraseña temporal para continuar.</p>
            <Form label="Guardar y continuar" submit={async ({ contraseña, confirmar }) => {
                if (contraseña !== confirmar) throw new Error("Las contraseñas no coinciden.");
                accept(await api("/clave", { method: "POST", body: { contraseña } }));
            }}><Password label="Nueva contraseña"/><Password label="Repetir contraseña" name="confirmar"/></Form>
        </section> : admin.rol === "superadmin" ? <Restaurants/> : admin.rol === "empleado" ?
            <p className="panel">El administrador debe configurar el menú y el PIN antes de iniciar el turno.</p> : <Setup/>}
    </main>;
}
