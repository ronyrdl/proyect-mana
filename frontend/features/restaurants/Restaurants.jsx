import { useState } from "react";
import { useApp, useResource } from "../../shared/state.jsx";
import { Heading, Icon, Modal, Resource } from "../../shared/ui.jsx";
import { Form, Password } from "../../shared/Form.jsx";

export function Restaurants() {
    const resource = useResource("/super/restaurantes");
    const { api, notify } = useApp();
    const [dialog, setDialog] = useState(null);
    const { local, user, toggle } = dialog || {};
    return <>
        <Heading label="Superadministración" title="Restaurantes">
            <button className="btn primary" onClick={() => setDialog({})}><Icon name="plus"/> Registrar restaurante</button>
        </Heading>
        <Resource {...resource}>{list => <div className="stack">{list.map(row =>
            <section key={row.id} className="panel stack">
                <div className="manage-row"><div className="actions"><h2>{row.nombre}</h2>
                    <span className={row.activo ? "badge pagado" : "badge inactive"}>{row.activo ? "Habilitado" : "Deshabilitado"}</span></div>
                    <div className="actions"><button className="btn small" onClick={() => setDialog({ local: row })}>Agregar administrador</button>
                        <button className={row.activo ? "btn small danger" : "btn small primary"} onClick={() => setDialog({ local: row, toggle: true })}>
                            {row.activo ? "Deshabilitar" : "Habilitar"}</button></div></div>
                {!row.administradores.length && <p className="muted">Aún no hay administradores.</p>}
                {row.administradores.map(person => <div className="manage-row user-row" key={person.id}>
                    <div><strong>{person.nombre}</strong><p className="muted">@{person.usuario}{person.temporal ? " · Cambio de clave pendiente" : ""}</p></div>
                    <button className="btn small" onClick={() => setDialog({ local: row, user: person })}>Restablecer contraseña</button>
                </div>)}
            </section>)}</div>}</Resource>
        {dialog && <Modal title={toggle ? (local.activo ? "Deshabilitar restaurante" : "Habilitar restaurante") :
            user ? "Restablecer contraseña" : local ? "Agregar administrador" : "Registrar restaurante"} onClose={() => setDialog(null)}>
            <Form label={toggle ? "Confirmar" : user ? "Asignar contraseña temporal" : "Registrar"} submit={async fields => {
                const path = toggle ? `/super/restaurantes/${local.id}/estado` : user ? `/super/administradores/${user.id}/clave` : "/super/administradores";
                const body = toggle ? { activo: local.activo ? 0 : 1 } : { ...fields, restaurante_id: local?.id };
                const result = await api(path, { method: toggle || user ? "PUT" : "POST", body });
                setDialog(null);
                notify(result.mensaje);
                await resource.reload();
            }}>
                {local && <p className="eyebrow">{local.nombre}{user && " · @" + user.usuario}</p>}
                {toggle ? <p>{local.activo ? "Los administradores perderán el acceso y sus sesiones quedarán invalidadas." :
                    "Los administradores podrán iniciar sesión de nuevo."}</p> : <>
                    {!local && <label className="field">Restaurante<input name="restaurante" maxLength={100} required/></label>}
                    {!user && <><label className="field">Nombre del administrador<input name="nombre" maxLength={100} required/></label>
                        <label className="field">Usuario<input name="usuario" autoComplete="off" maxLength={100} required/></label></>}
                    <Password label="Contraseña temporal"/>
                    <small>Comunícala al administrador por un canal privado. Tendrá que cambiarla al ingresar.</small>
                </>}
                <button type="button" className="btn" onClick={() => setDialog(null)}>Cancelar</button>
            </Form>
        </Modal>}
    </>;
}
