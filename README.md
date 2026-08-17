# Maná - Sistema de Pedidos

Sistema web de pedidos para el negocio **Maná**, orientado a la gestión de menú, pedidos, ventas y estadísticas. Incluye autenticación de administradores y una base de datos SQLite integrada.

## Características

- **Login de administradores** con usuarios y contraseñas almacenados en la base de datos.
- **Menú por categorías**: visualización de productos con su categoría, precio y descripción.
- **Gestión de categorías**: activar o desactivar categorías desde el panel.
- **Creación de pedidos**: pedidos dirigidos a torres y apartamentos, con varios ítems por pedido, método de pago (efectivo/transferencia) y opción de cambio.
- **Listado de pedidos** con detalle completo (producto, cantidad, total, método de pago, fecha).
- **Eliminación de pedidos**: por número de pedido (protegido con PIN) o eliminación total.
- **Estadísticas del día**: total de pedidos, productos vendidos por categoría, producto más vendido y métodos de pago.
- **Total de ventas**: seguimiento de las ventas realizadas.

## Tecnologías

- **Backend**: Node.js + Express
- **Base de datos**: SQLite3
- **Frontend**: HTML, CSS (Bootstrap), JavaScript

## Instalación

Requisitos: Node.js y npm instalados.

```bash
# 1. Clonar o copiar el proyecto
cd mana-node

# 2. Instalar dependencias
npm install
```

## Uso

```bash
node server.js
```

El servidor se inicia en el puerto `3000` y sirve la aplicación en `0.0.0.0`:

```
http://localhost:3000
```

Al abrir el navegador se mostrará la pantalla de inicio de sesión.

## Estructura del proyecto

```
mana-node/
├── server.js          # Servidor Express + API REST + base de datos
├── mana.db            # Base de datos SQLite
├── package.json       # Dependencias y scripts
└── public/            # Frontend (HTML, CSS, JS, imágenes)
    ├── index.html     # Pantalla de login
    ├── html/          # Vistas del sistema (menú, pedidos, ventas, estadísticas...)
    ├── js/            # Lógica del frontend
    ├── css/           # Estilos (Bootstrap)
    └── img/           # Imágenes y logo
```

## API

| Método | Ruta                          | Descripción                                    |
| ------ | ----------------------------- | ---------------------------------------------- |
| POST   | `/login`                      | Iniciar sesión como administrador              |
| GET    | `/usuarios`                   | Obtener lista de usuarios                      |
| GET    | `/menu`                       | Obtener el menú completo                       |
| GET    | `/menu/:nombre_categoria`     | Obtener productos de una categoría             |
| GET    | `/categorias`                 | Obtener todas las categorías                   |
| POST   | `/pedidos`                    | Crear un pedido                                |
| GET    | `/pedidos`                    | Obtener todos los pedidos                      |
| DELETE | `/pedidos/eliminar_por_numero`| Eliminar pedido por número (requiere PIN)      |
| DELETE | `/pedidos/eliminar_todos`     | Eliminar todos los pedidos                     |
| GET    | `/estadisticas_dia`           | Estadísticas del día                           |
| PUT    | `/categorias/:id/estado`      | Activar/desactivar una categoría               |

## Base de datos

El archivo `mana.db` se crea automáticamente al iniciar el servidor con las siguientes tablas:

- **categorias**: `id`, `nombre`, `activa`
- **productos**: `id`, `nombre`, `precio`, `descripcion`, `categoria_id`
- **pedidos**: `id`, `numero_pedido`, `torre`, `apartamento`, `producto_id`, `precio`, `cantidad`, `fecha`, `metodo_transferencia`, `cambio`, `descripcion`
- **usuarios**: `id`, `nombre`, `apellido`, `usuario`, `contraseña`

## Notas

- El **PIN de eliminación** por defecto es `1234`. Puedes cambiarlo en la constante `DELETE_PIN` en `server.js`.
- Las contraseñas se almacenan en texto plano (adecuado solo para entornos locales).
- Asegúrate de crear usuarios administradores en la tabla `usuarios` para poder iniciar sesión.
