import { Promotions } from "../features/promotions/Promotions.jsx";
import { BrandedApp, Branding, palette } from "../features/branding/Branding.jsx";
import { Audit } from "../features/audit/Audit.jsx";
import { Cash } from "../features/cash/Cash.jsx";
import { useCallback, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { AnimatePresence, motion, MotionConfig } from "motion/react";
import { AppContext, navigate, readCart, request } from "../shared/state.jsx";
import { Brand, cartTotal, Icon, money, units } from "../shared/ui.jsx";
import { Login } from "../features/auth/Login.jsx";
import { Access } from "../features/auth/Access.jsx";
import { Catalog } from "../features/catalog/Catalog.jsx";
import { Availability } from "../features/catalog/Availability.jsx";
import { MenuEditor } from "../features/catalog/MenuEditor.jsx";
import { Checkout } from "../features/orders/Checkout.jsx";
import { Orders } from "../features/orders/Orders.jsx";
import { Receipt } from "../features/orders/Receipt.jsx";
import { Home, Sales } from "../features/reports/Reports.jsx";
import "./styles.css";

const links = [
    ["inicio", "Inicio", "home"], ["menu", "Menú", "menu"], ["pedidos", "Pedidos", "bag"],
    ["caja", "Caja", "cash"], ["ventas", "Ventas", "sales"], ["categorias", "Productos", "grid"]
];
const routes = new Set([...links.map(([id]) => id), "nuevo", "editar-menu", "carrito", "comprobante", "estadisticas", "auditoria", "personalizar", "promociones"]);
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

function Layout({ admin, brand, route, param, cart, logout }) {
    const employee = admin.rol === "empleado";
    const navigation = employee ? links.filter(([id]) => ["menu", "pedidos", "caja"].includes(id)) : links;
    if (employee && !["menu", "nuevo", "pedidos", "carrito", "comprobante", "caja"].includes(route)) route = "menu";
    const active = ["carrito", "nuevo", "editar-menu", "promociones"].includes(route) ? "menu" : route === "estadisticas" ? "ventas" : ["comprobante", "auditoria"].includes(route) ? "pedidos" : route;
    const count = units(cart);
    const title = route === "personalizar" ? "Personalizar restaurante" : links.find(([view]) => view === active)?.[1] || "Moke";
    useEffect(() => {
        document.title = route === "comprobante" ? `Pedido #${param} · ${admin.restaurante || "Comprobante"}` : title + " · Moke";
        window.scrollTo(0, 0);
    }, [route, param, title, admin.restaurante]);
    const content = {
        promociones: <Promotions/>, personalizar: <Branding/>, inicio: <Home/>, "editar-menu": <MenuEditor/>, menu: <Catalog category={param}/>, nuevo: <Catalog category={param}/>,
        carrito: <Checkout/>, pedidos: <Orders selected={param}/>, auditoria: <Audit/>, caja: <Cash/>, ventas: <Sales/>,
        estadisticas: <Sales statistics/>, categorias: <Availability/>, comprobante: <Receipt number={param}/>
    }[route];
    const identity = <span className="restaurant-brand">{brand.logo && <img alt="" src={brand.logo}/>}<strong>{brand.nombre}</strong></span>;
    return <div className={`layout page-${route}`} data-theme={brand.tema} style={palette(brand)}>
        <aside className="sidebar">
            <a className="sidebar-brand" href={employee ? "#menu" : "#inicio"} aria-label={brand.nombre + ", inicio"}>{identity}</a>
            <div className="account"><span>{(admin.nombre || admin.usuario || "M").slice(0, 2).toUpperCase()}</span>
                <div><strong>{admin.nombre || admin.usuario}</strong><small>{employee ? "Empleado" : "Administrador"}</small></div>
            </div>
            <nav className={employee ? "employee-nav" : undefined} aria-label="Navegación principal">{navigation.map(([view, label, icon]) =>
                <a key={view} href={`#${view}`} aria-current={view === active ? "page" : undefined}><Icon name={icon}/>{label}</a>)}</nav>
            <div className="powered"><Brand/></div>
            <button className="logout" onClick={logout}><Icon name="logout"/> Cerrar sesión</button>
        </aside>
        <div className="workspace">
            <header className="topbar">
                <a className="mobile-brand" href={employee ? "#menu" : "#inicio"} aria-label={brand.nombre + ", inicio"}>{identity}</a>
                {!employee && <a className="btn small personalize-link" href="#personalizar" aria-label="Personalizar restaurante">
                    <Icon name="palette"/><span>Personalizar</span></a>}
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
            return p ? { ...item, nombre: p.nombre, precio: p.precio, categoria: p.categoria, combo: p.promocion ? p.descripcion : undefined } : item;
        }));
    }, []);
    function changeQuantity(product, amount) {
        const found = cart.find(item => item.id === product.id);
        if (submitting || (found?.cantidad === 99 && amount > 0)) return false;
        setCart(current => {
            const item = current.find(item => item.id === product.id);
            if (!item) return amount > 0 ? [...current, { id: product.id, nombre: product.nombre, precio: product.precio, categoria: product.categoria, combo: product.promocion ? product.descripcion : undefined, cantidad: amount }] : current;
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
                    <Access logout={logout} accept={accept}/> : <BrandedApp key={admin.id}>{(account, brand) =>
                        <Layout admin={account} {...{ brand, route, param, cart, logout }}/>}</BrandedApp>) : <Login onLogin={async credentials => {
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
