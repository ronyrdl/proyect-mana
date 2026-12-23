// Los marcadores anteriores al cambio de portada usaban /#pedidos, /#caja, etc.
if (location.pathname === "/" && /^#(inicio|menu|pedidos|caja|ventas|categorias|personalizar|nuevo|editar-menu|carrito|comprobante|estadisticas|auditoria|promociones)(\/|$)/.test(location.hash)) {
    location.replace("/login" + location.hash);
}
