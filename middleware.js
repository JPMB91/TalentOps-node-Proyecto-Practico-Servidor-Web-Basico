// middleware.js - Middleware común
const fs = require("fs");
const fsp = fs.promises;
const url = require("url");
const path = require("path");

function logger(context) {
  const t = new Date().toISOString();
  console.log(`[${t}] ${context.request.method} ${context.request.url}`);
  return Promise.resolve();
}

function cors(context) {
  context.response.setHeader("Access-Control-Allow-Origin", "*");
  return Promise.resolve();
}

function urlencodedParser(context) {
  const { request } = context;

  if (
    (request.headers["content-type"] || "").includes(
      "application/x-www-form-urlencoded"
    )
  ) {
    let body = "";
    return new Promise((resolve, reject) => {
      request.on("data", (chunk) => (body += chunk.toString()));
      request.on("end", () => {
        const obj = {};
        body.split("&").forEach((pair) => {
          if (!pair) return;
          const [k, v] = pair.split("=");
          obj[decodeURIComponent(k)] = decodeURIComponent(
            (v || "").replace(/\+/g, " ")
          );
        });
        context.body = obj;
        resolve();
      });
      request.on("error", reject);
    });
  }
  return Promise.resolve();
}

async function jsonParser(context) {
  const { request } = context;

  if ((request.headers["content-type"] || "").includes("application/json")) {
    let body = "";

    return new Promise((resolve, reject) => {
      request.on("data", (chunk) => {
        body += chunk.toString();
      });

      request.on("end", () => {
        try {
          context.body = body.length ? JSON.parse(body) : {};
          resolve();
        } catch (error) {
          reject(new Error("JSON inválido"));
        }
      });

      request.on("error", reject);
    });
  }
}

// Middleware para servir archivos estáticos
async function staticFiles(context) {
  const { request, response } = context;
  const parsedUrl = url.parse(request.url);
  const pathname = parsedUrl.pathname;

  // Solo servir archivos de /public/
  if (pathname.startsWith("/public/")) {
    const filePath = path.join(__dirname, pathname);

    try {
      const stat = await fsp.stat(filePath);

      if (stat.isFile()) {
        const ext = path.extname(filePath);
        const contentType = getContentType(ext);

        response.writeHead(200, { "Content-Type": contentType });

        const stream = fs.createReadStream(filePath);
        stream.pipe(response);
        return "end"; // Terminar procesamiento
      }
    } catch (error) {
      console.error("Error: ", error.message);
    }
  }
}

function getContentType(ext) {
  const types = {
    ".html": "text/html",
    ".css": "text/css",
    ".js": "application/javascript",
    ".json": "application/json",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".gif": "image/gif",
  };
  return types[ext] || "text/plain";
}

module.exports = {
  logger,
  cors,
  jsonParser,
  staticFiles,
  urlencodedParser,
};
