// Serves out/ locally with the generated production CSP header, so the
// static export can be checked under the same policy nginx will apply.
import { createServer } from "node:http";
import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

const out = path.resolve(import.meta.dirname, "..", "out");
const port = Number(process.env.PORT || 4310);
// Re-read per request so a rebuild is picked up without restarting.
// PREVIEW_FRAME=1 relaxes frame-ancestors so the page can load inside an IDE preview pane.
const relaxFrame = (policy) =>
  process.env.PREVIEW_FRAME === "1" ? policy.replace(/frame-ancestors 'none'/, "frame-ancestors *") : policy;
const csp = () => relaxFrame(/Content-Security-Policy "(.*)"/.exec(readFileSync(path.join(out, "_csp.conf"), "utf8"))?.[1] ?? "");
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".woff2": "font/woff2", ".svg": "image/svg+xml", ".txt": "text/plain", ".ico": "image/x-icon", ".json": "application/json" };

createServer((req, res) => {
  const url = new URL(req.url ?? "/", "http://localhost");
  let file = path.join(out, decodeURIComponent(url.pathname));
  if (!file.startsWith(out)) return res.writeHead(403).end();
  if (existsSync(file) && statSync(file).isDirectory()) file = path.join(file, "index.html");
  if (!existsSync(file)) file = path.join(out, "404.html");
  res.writeHead(file.endsWith("404.html") ? 404 : 200, {
    "Content-Type": TYPES[path.extname(file)] ?? "application/octet-stream",
    "Content-Security-Policy": csp(),
  });
  res.end(readFileSync(file));
}).listen(port, () => console.log(`serving out/ with production CSP on http://localhost:${port}`));
