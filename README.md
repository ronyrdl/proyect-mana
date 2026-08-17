# Maná - Sistema de Pedidos

Sistema web de pedidos para el negocio **Maná**, orientado a la gestión de menú, pedidos, ventas y estadísticas. Incluye autenticación de administradores con JWT, carrito de compras y una base de datos SQLite integrada. Frontend con tema **blanco y amarillo** construido con Tailwind CSS.

## Características

- **Login de administradores** con usuarios y contraseñas almacenados en la base de datos y sesión protegida por **JSON Web Token (JWT)**.
- **Verificación de sesión**: todas las rutas de la API requieren el token `Bearer`; el frontend redirige automáticamente al login si no hay sesión válida.
- **Menú por categorías**: visualización de productos con su categoría, precio y descripción.
- **Carrito de compras** persistente en `localStorage` con contador en vivo y notificaciones.
- **Gestión de categorías**: activar o desactivar categorías desde el panel.
- **Creación de pedidos**: pedidos dirigidos a torres y apartamentos, con varios ítems por pedido, método de pago (efectivo/transferencia) y opción de cambio.
- **Listado de pedidos** con detalle completo (producto, cantidad, total, método de pago, fecha).
- **Eliminación de pedidos**: por número de pedido (protegido con PIN) o eliminación total.
- **Estadísticas del día**: total de pedidos, productos vendidos por categoría, producto más vendido y métodos de pago.
- **Total de ventas**: seguimiento de las ventas realizadas.

## Tecnologías

- **Backend**: Node.js + Express
- **Base de datos**: SQLite3
- **Autenticación**: JSON Web Token (JWT)
- **Frontend**: HTML, Tailwind CSS v4 (tema blanco y amarillo), JavaScript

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

### Reconstruir estilos (Tailwind)

Si modificas el tema en `src/input.css`, reconstruye el CSS:

```bash
npx @tailwindcss/cli -i ./src/input.css -o ./public/css/tailwind.css --minify
```

## Usuarios de prueba

| Usuario  | Contraseña |
| -------- | ---------- |
| `ronaldo`| `mana123`  |
| `contra` | `mana123`  |

## Estructura del proyecto

```
mana-node/
├── server.js          # Servidor Express + API REST + autenticación JWT
├── mana.db            # Base de datos SQLite
├── package.json       # Dependencias y scripts
├── src/
│   └── input.css      # Tema Tailwind (blanco y amarillo) — editar y reconstruir
└── public/            # Frontend (HTML, CSS, JS, imágenes)
    ├── index.html     # Pantalla de login
    ├── html/          # Vistas del sistema (menú, pedidos, ventas, estadísticas...)
    ├── js/            # Lógica del frontend (incluye auth.js para JWT)
    ├── css/
    │   └── tailwind.css  # CSS generado por Tailwind (no editar a mano)
    └── img/           # Imágenes y logo (logo-mana.png)
```

## API

Todas las rutas excepto `/login` requieren el encabezado `Authorization: Bearer <token>` obtenido al iniciar sesión.

| Método | Ruta                          | Descripción                                    |
| ------ | ----------------------------- | ---------------------------------------------- |
| POST   | `/login`                      | Iniciar sesión y obtener el token JWT          |
| GET    | `/verificar`                  | Validar la sesión actual (requiere token)      |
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
- La **clave secreta JWT** por defecto es `mana_secreto_cambiar`. Cámbiala en la constante `JWT_SECRET` en `server.js` antes de usar el sistema en producción.
- Las contraseñas se almacenan en texto plano (adecuado solo para entornos locales).
- Usuarios de prueba incluidos en `mana.db`: `ronaldo` y `contra` (contraseña `mana123`). Puedes crear más administradores en la tabla `usuarios`.
