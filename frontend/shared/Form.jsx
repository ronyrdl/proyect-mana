import { useState } from "react";

export function Form({ children, submit, label }) {
    const [error, setError] = useState("");
    const [busy, setBusy] = useState(false);
    return <form className="stack" onSubmit={async event => {
        event.preventDefault();
        if (busy) return;
        setBusy(true);
        setError("");
        try { await submit(Object.fromEntries(new FormData(event.currentTarget))); }
        catch (err) { setError(err.message); }
        finally { setBusy(false); }
    }}>
        <fieldset className="stack" disabled={busy}>{children}</fieldset>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="btn primary" disabled={busy}>{busy ? "Guardando…" : label}</button>
    </form>;
}

export function Password({ label, name = "contraseña" }) {
    return <label className="field">{label}<input type="password" name={name} autoComplete="new-password"
        placeholder="Mínimo 8 caracteres" minLength={8} maxLength={256} required/></label>;
}
