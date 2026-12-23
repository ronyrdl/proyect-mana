# Moke

Moke es un sistema de pedidos para varios restaurantes. Express sirve la API y el panel en React, con animaciones de Motion. El panel permite consultar el menú, abrir y cobrar cuentas por mesa y gestionar domicilios, consultar el historial, imprimir comprobantes, generar reportes de ventas y controlar la disponibilidad por producto.

## Ejecutar

Requiere Node.js 22.17 o posterior. La imagen de producción usa Node.js 24.

```bash
npm ci --ignore-scripts
npm run superadmin
npm start
```

Al iniciar, esbuild compila `frontend/` a `public/build/`. Durante el desarrollo puedes dejar `npm run build:watch` abierto y ejecutar `npm run dev` en otra terminal.

Abre [http://localhost:3000](http://localhost:3000). Para probar la copia local puedes usar el usuario `ronaldo` y la contraseña `mana123`.

En el primer arranque local, Express copia `mana.db` a `.data/mana.db`. Los cambios del panel se guardan en esa copia y las contraseñas heredadas se convierten a hashes scrypt al abrirla. Si ya tienes una base de trabajo en otra ubicación, puedes usarla directamente con `MANA_DB_PATH`. Para abrir una copia de prueba y ejecutar las verificaciones de la API usa `npm test`.

## Organización por funcionalidad

Los directorios `backend/features` y `frontend/features` utilizan los mismos módulos.

| Módulo | Responsabilidad |
| --- | --- |
| `auth` | Inicio de sesión, credenciales y cambio de contraseña |
| `restaurants` | Restaurantes, administradores y estado de las cuentas |
| `catalog` | Alta del menú, categorías, precios y disponibilidad |
| `orders` | Carrito, pedidos, cobros y comprobantes |
| `reports` | Resumen diario, estadísticas y ventas |
| `cash` | Turnos de caja, gastos y arqueo |
| `audit` | Pedidos eliminados y responsables |
| `promotions` | Combos y disponibilidad por fecha |
| `branding` | Personalización del restaurante |

El punto de entrada de React es `frontend/app/main.jsx`. Los estilos se importan en orden desde `frontend/app/styles.css`. Los componentes y utilidades comunes están en `frontend/shared`.

El cliente HTTP de `frontend/shared/api/httpClient.mjs` gestiona el prefijo `/api/v1`, el token de sesión, los errores y las claves de idempotencia. Cada módulo define sus operaciones en `frontend/features/<módulo>/services/`. Registra los servicios nuevos en `frontend/app/services.mjs` para acceder a ellos desde React mediante `useApp().services`.

Para leer datos, pasa una función estable a `useResource`, por ejemplo `useResource(services.orders.tables)`. El segundo argumento indica el intervalo de actualización en milisegundos. Las consultas reciben una señal de cancelación. Para consultas con parámetros utiliza un hook como `useCashDetail`. Al reintentar un pedido o gasto, conserva la clave de la operación original.

Express monta las rutas en `backend/app.js`. Cada petición usa su propio contexto MikroORM. El restaurante se obtiene de la sesión validada. Cada consulta de negocio debe incluir ese ámbito, directamente o por medio de su categoría o pedido. El contexto por sí solo no filtra restaurantes.

`backend/infrastructure/database` inicializa MikroORM y ejecuta las migraciones existentes sobre SQLite. Las entidades de usuarios, restaurantes, productos y categorías cubren las consultas del ORM. Los repositorios de pedidos y reportes usan SQL preparado en la misma conexión. Las transacciones nativas deben ser síncronas. No uses generación automática del esquema con estas entidades parciales.

El despliegue actual usa un proceso con un volumen persistente. Antes de añadir réplicas, evalúa la concurrencia de escritura, migra el SQL específico de SQLite y comparte los límites de intentos entre procesos.

Las rutas traducen las peticiones HTTP a operaciones del servicio. Los repositorios contienen las sentencias preparadas y el acceso a MikroORM. Pedidos separa además las lecturas en `queries.js` y los avisos por restaurante en `events.js`. Los permisos de los empleados se comprueban en `backend/shared/access.js` y en las consultas de pedidos.

### Operación y mediciones

- `npm run test:load` crea una base desechable, levanta Express en localhost y simula cinco restaurantes, diez clientes y 200 peticiones mixtas. Compara el tamaño y el tiempo de una página con la respuesta completa. No es una estimación de capacidad de producción.
- `npm run backup:check -- /ruta/copia.db.gz` descomprime en una carpeta temporal, verifica integridad y relaciones y cuenta los registros. Para una copia de OneDrive, en el equipo con la clave privada usa `gpg --decrypt copia.db.gz.gpg | node scripts/verify-backup.js -`. Elimina la copia temporal al terminar. Esta comprobación requiere Node con el módulo SQLite integrado.
- Antes de actualizar, respalda la base. Al iniciar, el servidor aplica en una transacción las migraciones pendientes de `backend/infrastructure/database/migrations.js`. La primera adopta el esquema anterior y la segunda agrega índices. Añade nuevas versiones al final sin renumerar las publicadas. Si falla la migración se deshacen los cambios de esa transacción.
- En producción, Pino registra métricas de memoria, latencia del bucle de eventos, peticiones lentas y errores. Consulta `docker compose logs --since 10m app`. En desarrollo activa `MOKE_METRICS=1`. El registro HTTP usa plantillas de rutas e identificadores de solicitud y omite los cuerpos, tokens y filtros.
- Pedidos recibe avisos SSE autenticados con el mismo token de la API. El canal se renueva cada dos minutos y admite hasta 64 conexiones por restaurante. Si no conecta, la vista vuelve a consultar cada cinco segundos. Las notificaciones y límites viven en un proceso. Antes de replicarlo hay que compartir ambos y revisar la concurrencia de la base.

## Administrar Moke

Ejecuta `npm run superadmin` una sola vez desde la raíz, con la misma configuración de base de datos del servidor. Escribe un usuario único y una contraseña de 12 a 256 caracteres. El comando pide la clave sin mostrarla y nunca reemplaza una cuenta existente. Para aprovisionamiento automatizado también se admiten `MOKE_SUPER_USER` y `MOKE_SUPER_PASSWORD` durante el primer arranque. Retira esas variables después del alta.

Los tres perfiles entran por el mismo formulario. En **Registrar restaurante**, crea el negocio y su primer administrador. **Agregar usuario** permite compartir la operación del mismo negocio. Entrega el usuario y la clave temporal por un canal privado. Cada persona debe reemplazarla al ingresar. Restablecer una clave y deshabilitar un restaurante invalidan las sesiones afectadas. Al habilitarlo se debe iniciar sesión de nuevo.

Solo el superadministrador asigna perfiles en **Restaurantes → Agregar usuario** o **Cambiar perfil**. Las cuentas existentes mantienen permisos de administrador. Cada restaurante debe conservar un administrador.

- **Empleado** puede registrar pedidos, consultar los pendientes y los pagados del turno abierto, imprimir comprobantes, cobrar, confirmar transferencias, eliminar pedidos individuales con PIN y motivo, registrar gastos y abrir o cerrar caja. En el cierre ingresa el efectivo contado y el PIN del restaurante. La observación es opcional y se envía la revisión recibida al consultar la caja. El servidor calcula la diferencia sin mostrarle los totales.
- **Administrador** también puede administrar el menú, realizar el borrado masivo con PIN cuando corresponda y consultar auditoría, ventas, estadísticas e historial de cierres. El administrador revisa las diferencias de los cierres de empleados.

El primer administrador de cada restaurante sin menú registra categorías y productos, con precio en COP y descripción opcional. El asistente guarda todo junto. En **Menú → Editar menú** puedes crear o renombrar categorías, añadir productos a la categoría seleccionada y modificar su nombre, precio y descripción. Una categoría vacía aparece solo en el editor. Cada consumo conserva su nombre, categoría y precio originales desde la migración. En **Menú → Deshabilitar producto**, selecciona una categoría y cambia la disponibilidad individual. Los pedidos históricos conservan sus líneas. Los restaurantes comparten el archivo SQLite y la secuencia de pedidos, con datos separados por restaurante. Cada restaurante define su PIN de eliminación de 6 a 12 dígitos junto con el menú. Si ya hay menú, el primer administrador que ingrese define el PIN una sola vez. Se guarda como hash scrypt y se comparte entre los administradores del mismo restaurante.

El servidor se inicia en `backend/server.js`. Express atiende HTTP en el hilo principal y delega la derivación de claves de acceso a un máximo de dos hilos de trabajo. La interfaz vive en `frontend/`. Antes de migrar una base existente, haz una copia de seguridad de SQLite. Los usuarios, productos y pedidos previos quedan en Moke. Las categorías inactivas se convierten en productos deshabilitados. Una base vacía comienza sin restaurantes.

## Configuración

| Variable | Uso |
| --- | --- |
| `PORT` | Puerto HTTP. Por defecto, `3000`. |
| `HOST` | Dirección de escucha. Por defecto, `0.0.0.0`. |
| `MANA_DB_PATH` | Ruta de la base operativa SQLite. Con una ruta explícita se abre esa base. |
| `JWT_SECRET` | Clave de firma JWT. En desarrollo, si se omite, se genera una clave nueva en cada arranque. |
| `NODE_ENV` | Con `production` se exige una ruta de base explícita y una clave JWT de 32 caracteres o más. |

Para desplegar, usa una base operativa independiente de la demo, credenciales propias y HTTPS en el proxy de entrada. La base incluida en el repositorio conserva los datos y credenciales de la demo.

## API

El [contrato OpenAPI de consultas](docs/openapi.yaml) describe los filtros y cursores. En las vistas paginadas, envía `next` como `before` con los mismos filtros hasta recibir `null`. Reinicia la paginación al cambiar los filtros.

El prefijo es `/api/v1`. Las rutas operativas heredadas también están disponibles desde la raíz. Excepto el login y el chequeo de salud, todas las rutas requieren `Authorization: Bearer <token>`.

| Método | Ruta | Función |
| --- | --- | --- |
| GET | `/health` | Comprueba la conexión a SQLite |
| POST | `/login` | Recibe `usuario` y `contraseña`, devuelve el administrador y el JWT |
| GET | `/verificar` | Devuelve la sesión autenticada |
| GET | `/usuarios` | Lista usuarios del restaurante sin credenciales |
| GET | `/menu` | Lista productos, precios y categorías |
| GET | `/menu/:nombre_categoria` | Lista productos disponibles de una categoría |
| POST | `/clave` | Sustituye la contraseña temporal y emite una sesión nueva |
| GET | `/super/restaurantes` | Lista restaurantes y administradores |
| POST | `/super/administradores` | Crea el administrador inicial o añade un usuario con `restaurante_id` y `perfil` (admin o empleado) |
| PUT | `/super/administradores/:id/perfil` | Cambia el perfil y revoca las sesiones anteriores |
| PUT | `/super/administradores/:id/clave` | Asigna una contraseña temporal |
| PUT | `/super/restaurantes/:id/estado` | Cambia `activo` entre 0 y 1 |
| POST | `/restaurante/pin` | Registra el primer PIN si ya existe el menú |
| POST | `/menu/inicial` | Guarda el `pin` y categorías con sus productos durante el alta |
| GET | `/categorias` | Lista categorías propias |
| POST | `/categorias` | Crea una categoría con `nombre` |
| PUT | `/categorias/:id` | Renombra la categoría |
| POST | `/productos` | Añade un producto con `categoria_id`, `nombre`, `precio` y `descripcion` opcional |
| PUT | `/productos/:id` | Actualiza nombre, precio y descripción sin cambiar la disponibilidad |
| PUT | `/productos/:id/estado` | Cambia `activo` usando 0 o 1 |
| GET | `/pedidos/lista` | Devuelve 30 pedidos por página con búsqueda, método y filtro de pendientes |
| GET | `/pedidos/detalle/:numero` | Obtiene el comprobante de un pedido autorizado |
| GET | `/pedidos/mesas` | Consulta las mesas abiertas |
| GET | `/pedidos/eventos` | Avisa de cambios en pedidos y caja sin enviar datos del cliente |
| GET | `/ventas` | Resumen, página o impresión de ventas para hoy, semana o historial |
| GET | `/pedidos` | Lista líneas de pedidos |
| GET | `/pedidos/resumen` | Agrupa líneas por pedido y calcula su total |
| POST | `/pedidos` | Crea un domicilio o agrega consumos a la cuenta abierta de una mesa |
| POST | `/pedidos/:numero/cobrar` | Registra el cobro y cierra la cuenta si es una mesa |
| GET | `/caja` | Turno abierto del restaurante o `actual: null` |
| POST | `/caja/abrir` | Abre un turno con `base` |
| POST | `/caja/:id/gastos` | Registra `concepto` y `valor` con cabecera `Idempotency-Key` |
| POST | `/caja/:id/cerrar` | Recibe `pin`, `contado`, `observacion` (opcional incluso con diferencia de caja) y las cifras revisadas (`esperado`, `transferencia`, `gastos`, `pedidos`, `eliminados`) |
| GET | `/caja/historial`, `/caja/historial/:id` | Lista de cierres y detalle de un turno |
| DELETE | `/pedidos/eliminar_por_numero` | Recibe `numero_pedido`, `pin`, `motivo` y `observacion` opcional |
| DELETE | `/pedidos/eliminar_todos` | Borra todos los pedidos del restaurante, incluidas cuentas abiertas, con `pin` y `motivo` si no hay pedidos de cajas cerradas |
| GET | `/estadisticas_dia` | Calcula totales, unidades por categoría y pagos del día en hora colombiana |

## Mesas y domicilios

Cada alta envía `tipo`, una `descripcion` opcional e `items` con `producto_id` y `cantidad`. El servidor toma el precio del catálogo.

- **Mesa**. Envía `tipo: "mesa"` y `mesa` como número positivo. El consumo se agrega a la cuenta abierta de esa mesa. Para cerrar la cuenta envía `metodo_transferencia` al endpoint de cobro (`0` efectivo, `1` transferencia).
- **Domicilio**. Envía `tipo: "domicilio"`, `cliente`, `telefono`, `direccion`, `referencia` opcional, `costo_domicilio` mayor a cero y `metodo_transferencia`. El costo se suma una vez por pedido. Puede incluirse `cambio` en efectivo.
- **Cobro del domicilio**. El efectivo queda pendiente al crear el pedido y se registra cuando se recibe. La transferencia queda pendiente salvo que envíes `pago_confirmado: true` tras recibirla. Una transferencia pendiente puede confirmarse luego desde el endpoint de cobro. El comprobante indica si se debe cobrar, verificar una transferencia pendiente o entregar sin cobrar.

En el endpoint de cobro, `total_esperado` permite comprobar que la cuenta no cambió desde que se mostró en pantalla. Al crear pedidos, el encabezado opcional `Idempotency-Key` permite reintentar la misma solicitud sin volver a agregar productos. Reutilizar la clave con datos diferentes devuelve un conflicto.

Al iniciar con una base anterior, los pedidos por torre y apartamento pasan al historial y conservan sus productos e importes. Las ventas incluyen los pedidos cobrados y los registros históricos, y las estadísticas diarias usan la fecha del cobro en hora colombiana.

El panel imprime los comprobantes y reportes a través del diálogo del navegador, donde también se pueden guardar como PDF. Filtra por método de pago antes de generar el reporte si necesitas un documento para efectivo o transferencia.

## Despliegue con Docker Compose

En un servidor con Docker y Compose, apunta el dominio a la IP del servidor y habilita los puertos TCP 80 y 443. Crea un archivo local `.env` con permisos 600 y define estas variables:

- `MOKE_DOMAIN` contiene el dominio sin protocolo ni rutas.
- `JWT_SECRET` contiene una clave aleatoria privada. Puedes generarla con `openssl rand -hex 32`.

En la primera instalación, ejecuta desde la raíz:

```bash
docker compose config --quiet
docker compose build app
docker compose run --rm --no-deps app npm run superadmin
docker compose up -d
docker compose ps
```

El sitio y la API comparten el dominio mediante Caddy. Comprueba la ruta `/api/v1/health` por HTTPS. La base de producción comienza vacía y se guarda en el volumen `datos` bajo `/data/moke.db`. No se copian las cuentas de demostración. Conserva el volumen y haz copias consistentes de SQLite antes de actualizar. Evita `docker compose down -v` porque borra los volúmenes. Para actualizar, usa `docker compose up -d --build` sin volver a crear el superadministrador.

### Caja por restaurante

Tras actualizar, abre **Caja** antes de registrar pedidos o cobrar. Indica el efectivo inicial para dar cambio, incluso si es cero. Cada restaurante tiene un único turno abierto hasta que lo cierre manualmente, aunque pase la medianoche. Los pedidos pagados antes de la actualización conservan su historial y quedan fuera del primer turno.

La interfaz muestra pesos colombianos. Los importes de la API de caja se expresan en centavos enteros. El efectivo esperado es la base más las ventas cobradas en efectivo menos los gastos. Las transferencias se informan aparte. Los pedidos pendientes pasan al turno en que se cobran.

Para cerrar, cuenta el efectivo, explica cualquier diferencia y confirma con el PIN del restaurante. Si cambiaron las cifras, revisa el resumen e intenta de nuevo. Desde el historial puedes imprimir el cierre o guardarlo como PDF. Los pedidos de turnos cerrados quedan protegidos y bloquean el borrado masivo del historial.

### Auditoría de pedidos eliminados

En **Restaurantes → Agregar usuario**, el superadministrador puede crear varias cuentas para el mismo local. Cada persona debe cambiar su clave temporal y usar su propia sesión. El PIN es compartido por restaurante. El responsable se obtiene de la sesión autenticada.

En **Pedidos → Auditoría** se pueden filtrar por usuario y fecha de eliminación en Colombia e imprimir los registros o guardarlos como PDF. La API `GET /api/v1/auditoria` limita el historial al restaurante de la sesión. Cada eliminación requiere un motivo y guarda el estado, productos, cantidades, importes y responsable dentro de la misma transacción. El borrado masivo registra cada pedido. La aplicación no permite modificar ni eliminar estos registros.

El cierre informa por separado las eliminaciones realizadas durante el turno, incluso las de pedidos sin cobrar. Sin turno abierto, la eliminación queda en el historial sin caja asociada. No se recuperan eliminaciones anteriores a esta actualización.

### Personalización por restaurante

Desde **Personalizar**, el administrador elige el nombre comercial, logo (PNG, JPG o WebP de hasta 5 MB), tema, color, NIT, dirección, teléfono, redes, mensaje y ancho del comprobante. La vista previa usa datos de ejemplo. Guardar actualiza la sesión actual. Las otras sesiones reciben la configuración al recargar. El nombre de registro del panel de superadministración se conserva.

La aplicación ajusta el logo a un PNG de hasta 256 × 256 píxeles y lo guarda en SQLite con los ajustes del restaurante. Los empleados pueden leer la configuración mediante `GET /api/v1/personalizacion`. Solo el administrador del restaurante puede actualizarla mediante `PUT /api/v1/personalizacion`. Los comprobantes reimpresos utilizan la personalización vigente. Selecciona también el rollo de 58 u 80 mm en el controlador de la impresora.

### Promociones por día

En **Menú → Promociones**, el administrador elige productos y cantidades, define el precio de un combo y selecciona una fecha o los días de repetición semanal. La vigencia sigue la hora de Colombia. Los empleados y administradores pueden vender el combo desde el menú. Cada unidad se factura al precio fijo y el comprobante detalla su composición por combo.

El servidor vuelve a comprobar fecha, disponibilidad de los componentes y precio al registrar cada pedido. Retirar una promoción impide nuevas ventas y conserva pedidos anteriores. Al deshabilitar un componente, el combo se oculta hasta que vuelva a estar disponible dentro de su vigencia.

La API de administración utiliza `GET /promociones`, `POST /promociones` y `DELETE /promociones/:id` bajo `/api/v1`. El menú de venta incluye las ofertas activas mediante `GET /api/v1/menu?venta=1`.
