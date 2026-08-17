const express = require("express");
const cors = require("cors");
const sqlite3 = require("sqlite3").verbose();
const jwt = require("jsonwebtoken");
const DELETE_PIN = "1234"; // cámbialo a tu gusto
const JWT_SECRET = "mana_secreto_cambiar"; // cámbialo a tu gusto
const path = require("path");



const app = express();
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));


// --------------------------------
// MIDDLEWARE JWT (protege las rutas)
// --------------------------------
function autenticar(req, res, next) {
    const header = req.headers.authorization || "";
    const token = header.startsWith("Bearer ") ? header.slice(7) : null;

    if (!token) {
        return res.status(401).json({
            mensaje: "No autorizado: inicie sesión primero"
        });
    }

    try {
        const payload = jwt.verify(token, JWT_SECRET);
        req.admin = payload;
        next();
    } catch (err) {
        return res.status(401).json({
            mensaje: "Sesión inválida o expirada"
        });
    }
}


// --------------------------------
// BASE DE DATOS
// --------------------------------
const db = new sqlite3.Database("./mana.db", (err) => {
    if (err) console.error("Error abriendo DB:", err);
    else console.log("Base de datos SQLite conectada");
});

// --------------------------------
// CREAR TABLAS SEGÚN TU SQL REAL
// --------------------------------
db.serialize(() => {

    // -------------------------------
    // TABLA CATEGORIAS
    // -------------------------------
    db.run(`
        CREATE TABLE IF NOT EXISTS categorias (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            nombre TEXT NOT NULL UNIQUE,
            activa INTEGER NOT NULL DEFAULT 1
        )
    `);

    // -------------------------------
    // TABLA PRODUCTOS
    // -------------------------------
    db.run(`
        CREATE TABLE IF NOT EXISTS productos (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            nombre TEXT NOT NULL,
            precio REAL NOT NULL,
            descripcion TEXT,
            categoria_id INTEGER NOT NULL,
            FOREIGN KEY (categoria_id) REFERENCES categorias(id) ON DELETE CASCADE ON UPDATE CASCADE
        )
    `);

    // -------------------------------
    // TABLA PEDIDOS
    // -------------------------------
    db.run(`
        CREATE TABLE IF NOT EXISTS pedidos (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            numero_pedido INTEGER NOT NULL,
            torre TEXT NOT NULL,
            apartamento TEXT NOT NULL,
            producto_id INTEGER NOT NULL,
            precio REAL NOT NULL,
            cantidad INTEGER NOT NULL,
            fecha TEXT DEFAULT CURRENT_TIMESTAMP,
            metodo_transferencia INTEGER NOT NULL,
            cambio REAL,
            descripcion TEXT,
            FOREIGN KEY (producto_id) REFERENCES productos(id)
                ON UPDATE CASCADE
        )
    `);


    // -------------------------------
    // TABLA USUARIOS (administradores)
    // -------------------------------
    db.run(`
        CREATE TABLE IF NOT EXISTS usuarios (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            nombre TEXT NOT NULL,
            apellido TEXT NOT NULL,
            usuario TEXT NOT NULL UNIQUE,
            contraseña TEXT NOT NULL
        )
    `);
});
// --------------------------------
// LOGIN ADMIN
// --------------------------------
app.post("/login", (req, res) => {
    const { usuario, contraseña } = req.body;

    if (!usuario || !contraseña) {
        return res.status(400).json({
            mensaje: "Usuario y contraseña son obligatorios"
        });
    }

    const sql = `
        SELECT id, usuario, nombre, apellido
        FROM usuarios
        WHERE usuario = ? AND contraseña = ?
    `;

    db.get(sql, [usuario, contraseña], (err, admin) => {
        if (err) {
            return res.status(500).json({
                mensaje: "Error en el servidor",
                error: err.message
            });
        }

        if (!admin) {
            return res.status(401).json({
                mensaje: "Usuario o contraseña incorrectos"
            });
        }

        // ✅ Login exitoso (local)
        const token = jwt.sign(
            { id: admin.id, usuario: admin.usuario, nombre: admin.nombre },
            JWT_SECRET,
            { expiresIn: "12h" }
        );

        res.json({
            mensaje: "Inicio de sesión exitoso",
            admin,
            token
        });
    });
});
// --------------------------------
// VERIFICAR SESIÓN (JWT)
// --------------------------------
app.get("/verificar", autenticar, (req, res) => {
    res.json({
        mensaje: "Sesión válida",
        admin: req.admin
    });
});
// --------------------------------
// OBTENER USUARIOS (ADMIN)
/// --------------------------------
app.get("/usuarios", autenticar, (req, res) => {

    const sql = "SELECT id, nombre, apellido, usuario FROM usuarios";

    db.all(sql, [], (err, usuarios) => {
        if (err) {
            return res.status(500).json({
                mensaje: "Error obteniendo usuarios",
                error: err.message
            });
        }

        res.json(usuarios);
    });
});
// --------------------------------
// OBTENER MENU
// --------------------------------
app.get("/menu", autenticar, (req, res) => {

    const sql = `
        SELECT 
            p.id,
            p.nombre,
            p.precio,
            p.descripcion,
            c.nombre AS categoria
        FROM productos p
        JOIN categorias c ON p.categoria_id = c.id
        ORDER BY c.id, p.id
    `;

    db.all(sql, [], (err, productos) => {
        if (err) {
            return res.status(500).json({
                mensaje: "Error obteniendo el menú",
                error: err.message
            });
        }

        if (productos.length === 0) {
            return res.json({
                mensaje: "No hay productos disponibles"
            });
        }

        res.json(productos);
    });
});
// --------------------------------
// OBTENER MENU POR CATEGORIA
// --------------------------------
app.get("/menu/:nombre_categoria", autenticar, (req, res) => {
    const { nombre_categoria } = req.params;

    const sql = `
        SELECT 
            p.id,
            p.nombre,
            p.precio,
            p.descripcion,
            c.nombre AS categoria
        FROM productos p
        JOIN categorias c ON p.categoria_id = c.id
        WHERE LOWER(c.nombre) = LOWER(?)
          AND c.activa = 1
        ORDER BY p.id
    `;

    db.all(sql, [nombre_categoria], (err, productos) => {
        if (err) {
            return res.status(500).json({
                mensaje: "Error obteniendo productos por categoría",
                error: err.message
            });
        }

        if (productos.length === 0) {
            return res.json({
                mensaje: `No hay productos en la categoría '${nombre_categoria}'`
            });
        }

        res.json(productos);
    });
});
// --------------------------------
// OBTENER CATEGORIAS
// --------------------------------
app.get("/categorias", autenticar, (req, res) => {

    const sql = "SELECT id, nombre, activa FROM categorias ORDER BY id";

    db.all(sql, [], (err, categorias) => {
        if (err) {
            return res.status(500).json({
                mensaje: "Error obteniendo categorías",
                error: err.message
            });
        }

        res.json(categorias);
    });
});
// --------------------------------
// CREAR PEDIDO
// --------------------------------
app.post("/pedidos", autenticar, (req, res) => {
    const {
        torre,
        apartamento,
        items,
        metodo_transferencia,
        cambio,
        descripcion
    } = req.body;
    console.log("Método recibido:", metodo_transferencia);


    if (!torre || !apartamento || !items || items.length === 0) {
        return res.status(400).json({
            mensaje: "Datos incompletos para crear el pedido"
        });
    }

    // 1️⃣ Obtener último número de pedido
    db.get(
        "SELECT numero_pedido FROM pedidos ORDER BY id DESC LIMIT 1",
        [],
        (err, ultimo) => {
            if (err) {
                return res.status(500).json({
                    mensaje: "Error obteniendo último pedido",
                    error: err.message
                });
            }

            const numero_pedido = ultimo ? ultimo.numero_pedido + 1 : 1;

            // 2️⃣ Insertar cada item
            const sql = `
                INSERT INTO pedidos
                (numero_pedido, torre, apartamento, producto_id, precio, cantidad, metodo_transferencia, cambio, descripcion)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            `;

            const stmt = db.prepare(sql);

            items.forEach(item => {
                stmt.run([
                    numero_pedido,
                    torre,
                    apartamento,
                    item.producto_id,
                    item.precio,
                    item.cantidad,
                    metodo_transferencia,
                    cambio,
                    descripcion
                ]);
            });

            stmt.finalize(err => {
                if (err) {
                    return res.status(500).json({
                        mensaje: "Error creando pedido",
                        error: err.message
                    });
                }

                res.json({
                    mensaje: "Pedido creado correctamente",
                    numero_pedido
                });
            });
        }
    );
});
// --------------------------------
// OBTENER PEDIDOS
// --------------------------------
app.get("/pedidos", autenticar, (req, res) => {

    const sql = `
       SELECT 
    p.numero_pedido,
    p.torre,
    p.apartamento,
    pr.nombre AS producto,
    c.nombre AS categoria,
    p.precio,
    p.cantidad,
    CASE 
        WHEN p.metodo_transferencia = 1 THEN 'Transferencia'
        ELSE 'Efectivo'
    END AS metodo_pago,
    p.cambio,
    p.descripcion,
    p.fecha
FROM pedidos p
JOIN productos pr ON p.producto_id = pr.id
JOIN categorias c ON pr.categoria_id = c.id
ORDER BY p.fecha DESC

    `;

    db.all(sql, [], (err, pedidos) => {
        if (err) {
            return res.status(500).json({
                mensaje: "Error obteniendo pedidos",
                error: err.message
            });
        }

        res.json(pedidos);
    });
});
// --------------------------------
// ESTADISTICAS DEL DIA
// --------------------------------
app.get("/estadisticas_dia", autenticar, (req, res) => {

    // 1️⃣ TOTAL DE PEDIDOS (REGISTROS)
    const totalPedidosSql = `
        SELECT COUNT(*) AS total_pedidos
        FROM pedidos
    `;

    // 2️⃣ PRODUCTOS POR CATEGORIA
    const productosPorCategoriaSql = `
        SELECT 
            c.nombre AS categoria,
            SUM(p.cantidad) AS total
        FROM pedidos p
        JOIN productos pr ON p.producto_id = pr.id
        JOIN categorias c ON pr.categoria_id = c.id
        GROUP BY c.nombre
    `;

    // 3️⃣ PRODUCTO MAS VENDIDO
    const productoMasVendidoSql = `
        SELECT 
            pr.nombre,
            c.nombre AS categoria,
            SUM(p.cantidad) AS cantidad
        FROM pedidos p
        JOIN productos pr ON p.producto_id = pr.id
        JOIN categorias c ON pr.categoria_id = c.id
        GROUP BY pr.id, pr.nombre, c.nombre
        ORDER BY cantidad DESC
        LIMIT 1
    `;

    // 4️⃣ METODO DE PAGO MAS USADO
   // 🔹 MÉTODOS DE PAGO (EFECTIVO VS TRANSFERENCIA)
const metodosPagoSql = `
    SELECT metodo_transferencia, COUNT(*) AS total
    FROM pedidos
    GROUP BY metodo_transferencia
`;

db.get(totalPedidosSql, [], (err, totalResult) => {
    if (err) return res.status(500).json(err);

    db.all(productosPorCategoriaSql, [], (err, categoriasResult) => {
        if (err) return res.status(500).json(err);

        db.get(productoMasVendidoSql, [], (err, productoResult) => {
            if (err) return res.status(500).json(err);

            db.all(metodosPagoSql, [], (err, metodosResult) => {
                if (err) return res.status(500).json(err);

                let efectivo = 0;
                let transferencia = 0;

                metodosResult.forEach(m => {
                    if (Number(m.metodo_transferencia) === 1) {
                        transferencia = m.total;
                    } else {
                        efectivo = m.total;
                    }
                });

                res.json({
                    total_pedidos: totalResult.total_pedidos,
                    productos_por_categoria: categoriasResult,
                    producto_mas_vendido: productoResult || {
                        nombre: "N/A",
                        categoria: "N/A",
                        cantidad: 0
                    },
                    metodos_pago: {
                        efectivo,
                        transferencia
                    }
                });
            });
        });
    });
});
}); 


// --------------------------------
// ELIMINAR PEDIDO POR NUMERO
// --------------------------------
app.delete("/pedidos/eliminar_por_numero", autenticar, (req, res) => {
    const { numero_pedido, pin } = req.body;

    // 1️⃣ Validar PIN
    if (pin !== DELETE_PIN) {
        return res.status(401).json({
            mensaje: "PIN incorrecto"
        });
    }

    const sql = `
        DELETE FROM pedidos
        WHERE numero_pedido = ?
    `;

    db.run(sql, [numero_pedido], function (err) {
        if (err) {
            return res.status(500).json({
                mensaje: "Error eliminando pedido",
                error: err.message
            });
        }

        // this.changes = filas eliminadas
        if (this.changes === 0) {
            return res.json({
                mensaje: "No se encontró ningún pedido con ese numero_pedido",
                eliminados: 0
            });
        }

        res.json({
            mensaje: `Pedido ${numero_pedido} eliminado correctamente`,
            eliminados: this.changes
        });
    });
});
// --------------------------------
// ACTIVAR / DESACTIVAR CATEGORIA
// --------------------------------
app.put("/categorias/:id/estado", autenticar, (req, res) => {
    const { id } = req.params;
    const { activa } = req.body;

    if (activa !== 0 && activa !== 1) {
        return res.status(400).json({
            mensaje: "El campo 'activa' debe ser 0 o 1"
        });
    }

    const sql = `
        UPDATE categorias
        SET activa = ?
        WHERE id = ?
    `;

    db.run(sql, [activa, id], function (err) {
        if (err) {
            return res.status(500).json({
                mensaje: "Error actualizando categoría",
                error: err.message
            });
        }

        if (this.changes === 0) {
            return res.status(404).json({
                mensaje: "Categoría no encontrada"
            });
        }

        res.json({
            mensaje: activa === 1
                ? "Categoría activada"
                : "Categoría desactivada"
        });
    });
});
app.delete("/pedidos/eliminar_todos", autenticar, (req, res) => {
    const sql = `DELETE FROM pedidos`;

    db.run(sql, function (err) {
        if (err) {
            return res.status(500).json({
                mensaje: "Error eliminando todos los pedidos",
                error: err.message
            });
        }

        res.json({
            mensaje: `Todos los pedidos fueron eliminados correctamente`,
            eliminados: this.changes
        });
    });
});

// --------------------------------
// SERVIDOR
// --------------------------------
const PORT = 3000;
app.listen(PORT, "0.0.0.0", () => {
    console.log("Servidor funcionando en puerto " + PORT);
});
