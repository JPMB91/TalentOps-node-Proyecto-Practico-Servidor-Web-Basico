// server.js - Servidor web completo
const http = require("http");
const Router = require("./router");
const url = require("url");
const path = require("path");
const TemplateEngine = require("./templates");
const StaticServer = require("./static-server");
const Busboy = require("busboy");
const fs = require("fs");              // <= aquí fs.readFileSync SÍ existe
const fsp = fs.promises;
const {
  logger,
  cors,
  jsonParser,
  staticFiles,
  urlencodedParser,
} = require("./middleware");

const productosPath = path.join(__dirname, "./data/productos.json");
let productos = JSON.parse(fs.readFileSync(productosPath, "utf8"));

// Inicializar componentes
const router = new Router();
const templates = new TemplateEngine();
const staticServer = new StaticServer();

// Configurar middleware
router.use(logger);
router.use(cors);
router.use(urlencodedParser);

function guardarProductos() {
  fs.writeFileSync(productosPath, JSON.stringify(productos, null, 2));
}

async function leerProductos() {
  const data = await fsp.readFile(productosPath, "utf8");
  return JSON.parse(data);
}

// Rutas principales
router.get("/", async (context) => {
  const { response } = context;

  const html = await templates.render("home", {
    titulo: "Bienvenido a Mi Tienda",
    productos: await leerProductos(), // Mostrar 3 productos destacados
    fecha: new Date().toLocaleDateString("es-ES"),
  });

  response.writeHead(200, { "Content-Type": "text/html" });
  response.end(html);
});

router.get("/productos", async (context) => {
  const { response, query } = context;

  let productosFiltrados = productos;

  // Filtros por query
  if (query.categoria) {
    productosFiltrados = productosFiltrados.filter(
      (p) => p.categoria === query.categoria
    );
  }

  if (query.maxPrecio) {
    const maxPrecio = parseFloat(query.maxPrecio);
    productosFiltrados = productosFiltrados.filter(
      (p) => p.precio <= maxPrecio
    );
  }

  const html = await templates.render("productos", {
    titulo: "Nuestros Productos",
    productos: productosFiltrados,
    filtros: query,
  });

  response.writeHead(200, { "Content-Type": "text/html" });
  response.end(html);
});

router.get("/productos/:id", async (context) => {
  const { response, params } = context;
  const id = parseInt(params.id);
  const producto = productos.find((p) => p.id === id);

  if (!producto) {
    const html = await templates.render("404", {
      titulo: "Producto no encontrado",
      mensaje: `El producto con ID ${id} no existe.`,
    });
    response.writeHead(404, { "Content-Type": "text/html" });
    response.end(html);
    return;
  }

  const html = await templates.render("producto-detalle", {
    titulo: producto.nombre,
    producto,
  });

  response.writeHead(200, { "Content-Type": "text/html" });
  response.end(html);
});

router.get("/acerca", async (context) => {
  const { response } = context;

  const html = await templates.render("about", {
    titulo: "Acerca de Nosotros",
    empresa: "Mi Tienda Online",
    descripcion: "Somos una tienda especializada en productos tecnológicos.",
    fundacion: 2020,
  });

  response.writeHead(200, { "Content-Type": "text/html" });
  response.end(html);
});

// API REST
router.get("/api/productos", (context) => {
  const { response, query } = context;

  let resultados = productos;

  // Aplicar filtros
  if (query.categoria) {
    resultados = resultados.filter((p) => p.categoria === query.categoria);
  }

  if (query.minPrecio) {
    const minPrecio = parseFloat(query.minPrecio);
    resultados = resultados.filter((p) => p.precio >= minPrecio);
  }

  if (query.maxPrecio) {
    const maxPrecio = parseFloat(query.maxPrecio);
    resultados = resultados.filter((p) => p.precio <= maxPrecio);
  }

  // Ordenamiento
  if (query.ordenar === "precio_asc") {
    resultados.sort((a, b) => a.precio - b.precio);
  } else if (query.ordenar === "precio_desc") {
    resultados.sort((a, b) => b.precio - a.precio);
  }

  // Paginación
  const pagina = parseInt(query.pagina) || 1;
  const limite = parseInt(query.limite) || 10;
  const inicio = (pagina - 1) * limite;
  const paginados = resultados.slice(inicio, inicio + limite);

  response.writeHead(200, { "Content-Type": "application/json" });
  response.end(
    JSON.stringify({
      total: resultados.length,
      pagina,
      limite,
      productos: paginados,
    })
  );
});

router.get("/api/productos/:id", (context) => {
  const { response, params } = context;
  const id = parseInt(params.id);
  const producto = productos.find((p) => p.id === id);

  if (!producto) {
    response.writeHead(404, { "Content-Type": "application/json" });
    response.end(JSON.stringify({ error: "Producto no encontrado" }));
    return;
  }

  response.writeHead(200, { "Content-Type": "application/json" });
  response.end(JSON.stringify(producto));
});

router.get("/login", async (context) => {
  const { response } = context;

  const html = await templates.render("login", {
    titulo: "Iniciar sesión",
    error: "",
  });

  response.writeHead(200, { "Content-Type": "text/html" });
  response.end(html);
});

router.post("/login", async (context) => {
  const { response, body } = context;

  const email = body && body.email ? String(body.email) : "";
  const password = body && body.password ? String(body.password) : "";

  const adminEmail = "admin@admin.com";
  const adminPassword = "admin";

  if (email === adminEmail && password === adminPassword) {
    response.writeHead(302, { Location: "/" });
    response.end();
    return;
  }

  // error
  const html = await templates.render("login", {
    titulo: "Iniciar sesión",
    error: "Usuario o contraseña inválidos",
  });

  response.writeHead(401, { "Content-Type": "text/html" });
  response.end(html);
});

router.post("/productos/:id/imagen", async (ctx) => {
  return new Promise((resolve, reject) => {
    const busboy = Busboy({ headers: ctx.request.headers });

    const id = parseInt(ctx.params.id);
    const producto = productos.find((p) => p.id === id);

    if (!producto) {
      ctx.response.writeHead(404, { "Content-Type": "text/plain" });
      ctx.response.end("Producto no encontrado");
      return resolve();
    }

    busboy.on("file", (fieldname, file, info) => {
      const { filename } = info;

      const savePath = path.join(__dirname, "public", "uploads", filename);

      const writeStream = fs.createWriteStream(savePath);
      file.pipe(writeStream);

      writeStream.on("close", () => {
        producto.imagen = `/uploads/${filename}`;
        guardarProductos();
      });
    });

    busboy.on("finish", () => {
      const id = ctx.params.id;
      ctx.response.writeHead(302, {
        Location: `/productos/${id}`,
      });
      ctx.response.end();
      resolve();
    });

    busboy.on("error", reject);

    ctx.request.pipe(busboy);
  });
});

// Crear servidor
const servidor = http.createServer(async (request, response) => {
  const { method } = request;
  const parsedUrl = url.parse(request.url, true);
  const { pathname } = parsedUrl;

  try {
    // Intentar servir archivo estático primero
    const archivoServido = await staticServer.serve(request, response);
    if (archivoServido) return;

    // Buscar ruta en el router
    const routeInfo = router.findRoute(method, pathname);

    if (routeInfo) {
      await router.execute(request, response, routeInfo);
    } else {
      // Página 404
      const html = await templates.render("404", {
        titulo: "Página no encontrada",
        mensaje: `La ruta ${pathname} no existe en este servidor.`,
      });
      response.writeHead(404, { "Content-Type": "text/html" });
      response.end(html);
    }
  } catch (error) {
    console.error("Error en el servidor:", error);

    // Página de error
    const html = await templates.render("error", {
      titulo: "Error del servidor",
      mensaje:
        "Ha ocurrido un error interno. Por favor, inténtalo de nuevo más tarde.",
      error: process.env.NODE_ENV === "development" ? error.message : "",
    });

    response.writeHead(500, { "Content-Type": "text/html" });
    response.end(html);
  }
});

// Inicialización
async function iniciarServidor() {
  try {
    // Precargar archivos críticos
    await staticServer.preload(["css/styles.css", "js/app.js"]);

    // Iniciar servidor
    const PUERTO = process.env.PORT || 3000;
    servidor.listen(PUERTO, () => {
      console.log(
        `🚀 Servidor web completo ejecutándose en http://localhost:${PUERTO}`
      );
      console.log(`📄 Página principal: http://localhost:${PUERTO}`);
      console.log(`🛍️  Productos: http://localhost:${PUERTO}/productos`);
      console.log(`📡 API: http://localhost:${PUERTO}/api/productos`);
    });
  } catch (error) {
    console.error("Error al iniciar el servidor:", error);
    process.exit(1);
  }
}

// Graceful shutdown
process.on("SIGINT", () => {
  console.log("\n👋 Cerrando servidor...");
  servidor.close(() => {
    console.log("✅ Servidor cerrado correctamente");
    process.exit(0);
  });
});

// Iniciar servidor
iniciarServidor();
