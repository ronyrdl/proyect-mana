import { useCallback, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { AnimatePresence, motion, MotionConfig } from "motion/react";
import { AppContext, navigate, readCart, request } from "./state.jsx";
import { Brand, cartTotal, Icon, money, units } from "./ui.jsx";
import { Catalog, Checkout } from "./storefront.jsx";
import { Orders, Receipt } from "./orders.jsx";
import { Access, Availability, MenuEditor } from "./management.jsx";
import { Home, Sales } from "./reports.jsx";
import "./mana.css";

const links = [
    ["inicio", "Inicio", "home"], ["menu", "Menú", "menu"], ["pedidos", "Pedidos", "bag"],
    ["ventas", "Ventas", "sales"], ["categorias", "Productos", "grid"]
];
const routes = new Set([...links.map(([id]) => id), "nuevo", "editar-menu", "carrito", "comprobante", "estadisticas"]);
const tokenKey = "mana-token";

function useRoute() {
    const [hash, setHash] = useState(location.hash);
    useEffect(() => {
        const changed = () => setHash(location.hash);
        window.addEventListener("hashchange", changed);
        return () => window.removeEventListener("hashchange", changed);
    }, []);
    const [fragment, rawParam = ""] = hash.slice(1).split("/");
    let param = "";
    try { param = decodeURIComponent(rawParam); } catch { /* Invalid old bookmark. */ }
    return [routes.has(fragment) ? fragment : "inicio", param];
}

function Login({ onLogin }) {
    const [pending, setPending] = useState(false);
    const [showPassword, setShowPassword] = useState(false);
    const [error, setError] = useState("");
    return <main className="login">
        <aside className="login-art"><Brand/><div className="login-copy"><h1>Pedidos claros.<br/>Servicio rápido.</h1>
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

function Layout({ admin, route, param, cart, logout }) {
    const active = ["carrito", "nuevo", "editar-menu"].includes(route) ? "menu" : route === "estadisticas" ? "ventas" : route === "comprobante" ? "pedidos" : route;
    const count = units(cart);
    const title = links.find(([view]) => view === active)?.[1] || "Moke";
    useEffect(() => {
        document.title = route === "comprobante" ? `Pedido #${param} · ${admin.restaurante || "Comprobante"}` : title + " · Moke";
        window.scrollTo(0, 0);
    }, [route, param, title, admin.restaurante]);
    const content = {
        inicio: <Home/>, "editar-menu": <MenuEditor/>, menu: <Catalog category={param}/>, nuevo: <Catalog category={param}/>,
        carrito: <Checkout/>, pedidos: <Orders selected={param}/>, ventas: <Sales/>,
        estadisticas: <Sales statistics/>, categorias: <Availability/>, comprobante: <Receipt number={param}/>
    }[route];
    return <div className={`layout page-${route}`}>
        <aside className="sidebar">
            <a className="sidebar-brand" href="#inicio" aria-label="Moke, inicio"><Brand/></a>
            <div className="account"><span>{(admin.nombre || admin.usuario || "M").slice(0, 2).toUpperCase()}</span>
                <div><strong>{admin.nombre || admin.usuario}</strong><small>{admin.restaurante}</small></div>
            </div>
            <nav aria-label="Navegación principal">{links.map(([view, label, icon]) =>
                <a key={view} href={`#${view}`} aria-current={view === active ? "page" : undefined}><Icon name={icon}/>{label}</a>)}</nav>
            <button className="logout" onClick={logout}><Icon name="logout"/> Cerrar sesión</button>
        </aside>
        <div className="workspace">
            <header className="topbar">
                <a className="mobile-brand" href="#inicio" aria-label="Moke, inicio"><Brand/></a>
                <a className="cart-button" href="#carrito" aria-label={`Carrito, ${count} ${count === 1 ? "unidad" : "unidades"}`}>
                    <span className="cart-icon"><Icon name="cart"/><motion.span key={count} initial={{ scale: .7 }} animate={{ scale: 1 }}>{count}</motion.span></span>
                    <span><small>Carrito</small><strong>{money(cartTotal(cart))}</strong></span><Icon name="chevron"/>
                </a>
                <button className="mobile-signout icon-btn" aria-label="Cerrar sesión" onClick={logout}><Icon name="logout"/></button>
            </header>
            <motion.main className="content" key={route + "/" + param} initial={{ opacity: 0, y: 7 }} animate={{ opacity: 1, y: 0 }}
                transition={{ duration: .2, ease: "easeOut" }}>{content}</motion.main>
        </div>
    </div>;
}

function App() {
    const [route, param] = useRoute();
    const [admin, setAdmin] = useState(null);
    const token = useRef(sessionStorage.getItem(tokenKey));
    const [checking, setChecking] = useState(Boolean(token.current));
    const [cart, setCart] = useState([]);
    const [draft, setDraft] = useState(null);
    const [submitting, setSubmitting] = useState(false);
    const [notice, setNotice] = useState("");
    const timer = useRef(null);
    const notify = useCallback(message => {
        clearTimeout(timer.current);
        setNotice(message);
        timer.current = setTimeout(() => setNotice(""), 3500);
    }, []);
    const logout = useCallback(() => {
        token.current = null;
        sessionStorage.removeItem(tokenKey);
        sessionStorage.removeItem("mana-pending-order");
        sessionStorage.removeItem("moke-cart");
        setCart([]);
        setDraft(null);
        setAdmin(null);
        navigate("inicio");
        document.title = "Moke · Sistema de pedidos";
    }, []);
    const api = useCallback(async (route, options) => {
        const currentToken = token.current;
        try {
            return await request(route, currentToken, options);
        } catch (error) {
            if (error.status === 401 && token.current && token.current === currentToken) {
                logout();
                notify("La sesión terminó. Ingresa de nuevo.");
            }
            throw error;
        }
    }, [logout, notify]);

    useEffect(() => {
        if (token.current) api("/verificar").then(result => { setCart(readCart(result.admin.id)); setAdmin(result.admin); }).catch(error => {
            if (error.status !== 401) notify(error.message);
        }).finally(() => setChecking(false));
        return () => clearTimeout(timer.current);
    }, [api, notify]);
    useEffect(() => {
        if (admin) sessionStorage.setItem("moke-cart", JSON.stringify({ id: admin.id, productos: cart }));
    }, [cart, admin]);
    function accept(result) {
        token.current = result.token;
        sessionStorage.setItem(tokenKey, result.token);
        setAdmin(result.admin);
        navigate("inicio");
    }
    const syncCart = useCallback(catalog => {
        const products = new Map(catalog.map(p => [p.id, p]));
        setCart(items => items.map(item => {
            const p = products.get(item.id);
            return p ? { ...item, nombre: p.nombre, precio: p.precio, categoria: p.categoria } : item;
        }));
    }, []);
    function changeQuantity(product, amount) {
        const found = cart.find(item => item.id === product.id);
        if (submitting || (found?.cantidad === 99 && amount > 0)) return false;
        setCart(current => {
            const item = current.find(item => item.id === product.id);
            if (!item) return amount > 0 ? [...current, { id: product.id, nombre: product.nombre, precio: product.precio, categoria: product.categoria, cantidad: amount }] : current;
            const quantity = Math.min(99, item.cantidad + amount);
            return quantity > 0 ? current.map(line => line.id === product.id ? { ...line, cantidad: quantity } : line) :
                current.filter(line => line.id !== product.id);
        });
        return true;
    }

    return <MotionConfig reducedMotion="user" transition={{ duration: .2 }}>
        <AppContext.Provider value={{ admin, setAdmin, api, cart, syncCart, changeQuantity, clearCart: () => setCart([]), draft, setDraft, submitting, setSubmitting, notify }}>
            {checking ? <p className="session-loading" role="status">Verificando sesión…</p> : admin ?
                (admin.temporal || admin.rol === "superadmin" || !admin.configurado || !admin.pin_configurado ?
                    <Access logout={logout} accept={accept}/> : <Layout {...{ admin, route, param, cart, logout }}/>) : <Login onLogin={async credentials => {
                    const result = await request("/login", null, { method: "POST", body: credentials });
                    setCart(readCart(result.admin.id));
                    accept(result);
                }}/>}
            <div className="toast-slot" role="status" aria-live="polite"><AnimatePresence>
                {notice && <motion.div className="toast" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 6 }}>{notice}</motion.div>}
            </AnimatePresence></div>
        </AppContext.Provider>
    </MotionConfig>;
}

createRoot(document.querySelector("#app")).render(<App/>);
