import { useResource } from "../../shared/hooks/useResource.js";
import { useState } from "react";
import { motion } from "motion/react";
import { useApp } from "../../shared/state.jsx";
import { ProductCategory, Empty, Heading, Icon, money, normalize, Resource, Search } from "../../shared/ui.jsx";

export function Catalog({ category }) {
    const { services, admin, changeQuantity, notify, submitting } = useApp();
    const products = useResource(services.catalog.available, 30000);
    const [query, setQuery] = useState("");
    return <>
        <Heading label="Toma de pedidos" title="¿Qué van a pedir?">{admin.rol === "admin" && <div className="actions">
            <a className="btn" href="#promociones">Promociones</a>
            <a className="btn" href="#editar-menu">Editar menú</a>
            <a className="btn" href="#categorias">Deshabilitar producto</a></div>}</Heading>
        <Resource {...products}>{catalog => {
            const available = catalog.filter(product => product.activa);
            const categories = [...new Set(available.map(product => product.categoria))];
            const selected = categories.find(name => normalize(name) === normalize(category));
            const matches = available.filter(product => (!selected || selected === product.categoria) &&
                normalize(`${product.nombre} ${product.descripcion || ""}`).includes(normalize(query.trim())));
            return <>
                <div className="catalog-controls">
                    <Search label="Buscar productos" value={query} onChange={setQuery}/>
                    <nav className="filters" aria-label="Categorías del menú">
                        {["", ...categories].map(name => <a key={name} href={name ? "#menu/" + encodeURIComponent(name) : "#menu"} className={(name || undefined) === selected ? "active" : ""} aria-current={(name || undefined) === selected ? "true" : undefined}>{name || "Todos"}</a>)}
                    </nav>
                </div>
                {matches.length ? <div className="product-grid">{matches.map(product =>
                    <motion.button className={product.promocion ? "product-button promo-card" : "product-button"} key={product.id} type="button" disabled={submitting}
                        whileTap={{ scale: .97 }} aria-label={`Agregar ${product.nombre}, ${product.categoria}, ${money(product.precio)}`}
                        onClick={() => { if (changeQuantity(product, 1)) notify(`${product.nombre} · ${product.categoria} agregado al carrito.`); }}>
                        <span><strong>{product.nombre}</strong>
                            <ProductCategory category={product.categoria}/>
                            {product.promocion && <small>{product.descripcion}</small>}
                            <small>{money(product.precio)}</small></span>
                        <Icon name="plus"/>
                    </motion.button>)}</div> : <Empty>No se encontraron productos disponibles.</Empty>}
            </>;
        }}</Resource>
    </>;
}
