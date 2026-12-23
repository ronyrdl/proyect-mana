import { useResource } from "../../shared/hooks/useResource.js";
import { useState } from "react";
import { useApp } from "../../shared/state.jsx";
import { Heading, Icon, Modal, Resource } from "../../shared/ui.jsx";
import { Form, Password } from "../../shared/Form.jsx";

export function Restaurants() {
    const { services, notify } = useApp();
    const resource = useResource(services.restaurants.list);
    const [dialog, setDialog] = useState(null);
    const { local, user, toggle, changeRole } = dialog || {};
    return <>
        <Heading label="Superadministración" title="Restaurantes">
            <button className="btn primary" onClick={() => setDialog({})}><Icon name="plus"/> Registrar restaurante</button>
        </Heading>
        <Resource {...resource}>{list => <div className="stack">{list.map(row =>
            <section key={row.id} className="panel stack">
                <div className="manage-row"><div className="actions"><h2>{row.nombre}</h2>
                    <span className={row.activo ? "badge pagado" : "badge inactive"}>{row.activo ? "Habilitado" : "Deshabilitado"}</span></div>
                    <div className="actions"><button className="btn small" onClick={() => setDialog({ local: row })}>Agregar usuario</button>
                        <button className={row.activo ? "btn small danger" : "btn small primary"} onClick={() => setDialog({ local: row, toggle: true })}>
                            {row.activo ? "Deshabilitar" : "Habilitar"}</button></div></div>
                {!row.administradores.length && <p className="muted">Aún no hay administradores.</p>}
                {row.administradores.map(person => <div className="manage-row user-row" key={person.id}>
                    <div><strong>{person.nombre}</strong><p className="muted">@{person.usuario} · {person.perfil === "empleado" ? "Empleado" : "Administrador"}{person.temporal ? " · Cambio de clave pendiente" : ""}</p></div>
                    <div className="actions">
                        <button className="btn small" onClick={() => setDialog({ local: row, user: person, changeRole: true })}>Cambiar perfil</button>
                        <button className="btn small" onClick={() => setDialog({ local: row, user: person })}>Restablecer contraseña</button>
                    </div>
                </div>)}
            </section>)}</div>}</Resource>
        {dialog && <Modal title={toggle ? (local.activo ? "Deshabilitar restaurante" : "Habilitar restaurante") :
            changeRole ? "Cambiar perfil" : user ? "Restablecer contraseña" : local ? "Agregar usuario" : "Registrar restaurante"} onClose={() => setDialog(null)}>
            <Form label={toggle || changeRole ? "Confirmar" : user ? "Asignar contraseña temporal" : "Registrar"} submit={async fields => {
                const body = toggle ? { activo: local.activo ? 0 : 1 } : { ...fields, restaurante_id: local?.id };
                const restaurants = services.restaurants;
                const result = await (toggle ? restaurants.setActive(local.id, body)
                    : changeRole ? restaurants.changeRole(user.id, body)
                    : user ? restaurants.resetPassword(user.id, body)
                    : restaurants.register(body));
                setDialog(null);
                notify(result.mensaje);
                await resource.reload();
            }}>
                {local && <p className="eyebrow">{local.nombre}{user && " · @" + user.usuario}</p>}
                {local && !toggle && (!user || changeRole) && <>
                    <label className="field">Perfil<select name="perfil" defaultValue={user?.perfil || "empleado"}>
                        <option value="empleado">Empleado</option><option value="admin">Administrador</option>
                    </select></label>
                    <p className="muted">El empleado registra, cobra, imprime y elimina pedidos con PIN, registra gastos y abre o cierra caja. El administrador también edita el menú y consulta ventas, estadísticas, historial y auditoría.</p>
                </>}
                {changeRole ? <p>Si cambias el perfil, la persona deberá iniciar sesión de nuevo.</p> : toggle ? <p>{local.activo ? "Los administradores perderán el acceso y sus sesiones quedarán invalidadas." :
                    "Los administradores podrán iniciar sesión de nuevo."}</p> : <>
                    {!local && <label className="field">Restaurante<input name="restaurante" maxLength={100} required/></label>}
                    {!user && <><label className="field">Nombre completo<input name="nombre" maxLength={100} required/></label>
                        <label className="field">Usuario<input name="usuario" autoComplete="off" maxLength={100} required/></label></>}
                    <Password label="Contraseña temporal"/>
                    <small>Entrega la contraseña por un canal privado. Tendrá que cambiarla al ingresar.</small>
                </>}
                <button type="button" className="btn" onClick={() => setDialog(null)}>Cancelar</button>
            </Form>
        </Modal>}
    </>;
}
