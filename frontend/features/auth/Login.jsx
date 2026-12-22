import { useState } from "react";
import { motion } from "motion/react";
import { Brand, Icon } from "../../shared/ui.jsx";

export function Login({ onLogin }) {
    const [pending, setPending] = useState(false);
    const [showPassword, setShowPassword] = useState(false);
    const [error, setError] = useState("");
    return <main className="login">
        <aside className="login-art"><Brand/><div className="login-copy"><h1>Pedidos claros,<br/>Servicio rápido</h1>
            <p>Todo lo que tu equipo necesita para vender, cobrar y entregar.</p></div></aside>
        <div className="login-main">
            <motion.form className="login-form stack" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}
                onSubmit={async event => {
                    event.preventDefault();
                    if (pending) return;
                    const data = new FormData(event.currentTarget);
                    setPending(true);
                    setError("");
                    try {
                        await onLogin({ usuario: data.get("usuario"), contraseña: data.get("contraseña") });
                    } catch (error) {
                        setError(error.message);
                    } finally {
                        setPending(false);
                    }
                }}>
                <header><p className="eyebrow">Bienvenido de nuevo</p><h2>Inicia sesión</h2><p className="muted">Ingresa con tu cuenta de Moke.</p></header>
                <label className="field">Usuario<input name="usuario" autoComplete="username" maxLength={100} required/></label>
                <div className="field"><label htmlFor="password">Contraseña</label><div className="password-field">
                    <input id="password" name="contraseña" type={showPassword ? "text" : "password"} autoComplete="current-password" maxLength={256} required/>
                    <button type="button" aria-label={showPassword ? "Ocultar contraseña" : "Mostrar contraseña"}
                        onClick={() => setShowPassword(value => !value)}><Icon name="eye"/></button>
                </div></div>
                {error && <p className="login-error error" role="alert">{error}</p>}
                <motion.button className="btn primary full" type="submit" disabled={pending} whileTap={{ scale: .98 }}>{pending ? "Ingresando…" : "Entrar al sistema"}<Icon name="chevron"/></motion.button>
            </motion.form>
        </div>
    </main>;
}
