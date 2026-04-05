import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

const srcDir = path.dirname(fileURLToPath(import.meta.url));
const uiDir = path.join(srcDir, "..", "ui");

function sendJson(response, statusCode, payload) {
  response.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store, no-cache, must-revalidate"
  });
  response.end(JSON.stringify(payload, null, 2));
}

function sendFile(response, filePath, contentType) {
  response.writeHead(200, {
    "Content-Type": `${contentType}; charset=utf-8`,
    "Cache-Control": "no-store, no-cache, must-revalidate"
  });
  response.end(fs.readFileSync(filePath, "utf8"));
}

function readBody(request) {
  return new Promise((resolve, reject) => {
    let body = "";
    request.on("data", (chunk) => {
      body += chunk.toString();
    });
    request.on("end", () => {
      resolve(body);
    });
    request.on("error", reject);
  });
}

export function startStatusServer({ port, getSnapshot, getConfig, onAction, onConfigSave }) {
  const server = http.createServer(async (request, response) => {
    const url = new URL(request.url || "/", `http://${request.headers.host}`);

    if (request.method === "GET" && url.pathname === "/api/status") {
      sendJson(response, 200, getSnapshot());
      return;
    }

    if (request.method === "GET" && url.pathname === "/api/config") {
      sendJson(response, 200, { ok: true, config: getConfig() });
      return;
    }

    if (request.method === "POST" && url.pathname === "/api/action") {
      try {
        const rawBody = await readBody(request);
        const body = rawBody ? JSON.parse(rawBody) : {};
        const result = await onAction(body.action, body.payload || {});
        sendJson(response, result.ok ? 200 : 400, result);
      } catch (error) {
        sendJson(response, 500, { ok: false, error: error.message });
      }
      return;
    }

    if (request.method === "POST" && url.pathname === "/api/config") {
      try {
        const rawBody = await readBody(request);
        const body = rawBody ? JSON.parse(rawBody) : {};
        const result = await onConfigSave(body.config || {});
        sendJson(response, result.ok ? 200 : 400, result);
      } catch (error) {
        sendJson(response, 500, { ok: false, error: error.message });
      }
      return;
    }

    if (request.method === "GET" && url.pathname === "/app.css") {
      sendFile(response, path.join(uiDir, "app.css"), "text/css");
      return;
    }

    if (request.method === "GET" && url.pathname === "/app.js") {
      sendFile(response, path.join(uiDir, "app.js"), "application/javascript");
      return;
    }

    if (request.method === "GET" && (url.pathname === "/" || url.pathname === "/index.html")) {
      sendFile(response, path.join(uiDir, "index.html"), "text/html");
      return;
    }

    sendJson(response, 404, { ok: false, error: "Not found" });
  });

  return new Promise((resolve, reject) => {
    server.once("error", (error) => {
      if (error?.code === "EADDRINUSE") {
        reject(
          new Error(
            `Port ${port} is already in use. Close the existing dashboard first, or change STATUS_PORT.`
          )
        );
        return;
      }

      reject(error);
    });

    server.listen(port, "127.0.0.1", () => {
      resolve(server);
    });
  });
}
