// Servidor local que imita a Vercel: arquivos estáticos, URLs limpas, /api e /eventos/[slug].
// Uso: npm run dev   (abre em http://localhost:4173)
const { FALTANDO } = require("./env");
const http = require("http"), fs = require("fs"), path = require("path"), zlib = require("zlib");
const RAIZ = path.join(__dirname, "..");
const PORTA = Number(process.env.PORT) || 4173;
const TIPOS = { ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8",
  ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp",
  ".woff2": "font/woff2", ".xml": "application/xml", ".txt": "text/plain; charset=utf-8" };
const BLOQUEADO = /^\/(api|scripts|sql|testes|node_modules)(\/|$)|\/\.|^\/package(-lock)?\.json$|^\/vercel\.json$/;

http.createServer((req, res) => {
  const url = decodeURIComponent(req.url.split("?")[0]);
  const api = /^\/api\/([a-z]+)$/.exec(url);
  const lp = /^\/eventos\/([^/.]+)$/.exec(url);
  if (api || lp) {
    const arq = path.join(RAIZ, "api", (api ? api[1] : "lp") + ".js");
    if (!fs.existsSync(arq)) { res.writeHead(404); return res.end("Não encontrado"); }
    if (lp) req.url = "/api/lp?slug=" + encodeURIComponent(lp[1]);
    return Promise.resolve(require(arq)(req, res)).catch((e) => { console.error(e); if (!res.headersSent) res.writeHead(500); res.end("Erro"); });
  }
  if (BLOQUEADO.test(url)) { res.writeHead(404); return res.end("Não encontrado"); }
  let arq = path.join(RAIZ, path.normalize(url.endsWith("/") ? url + "index.html" : url));
  if (!arq.startsWith(RAIZ)) { res.writeHead(403); return res.end(); }
  if (!path.extname(arq) && fs.existsSync(arq + ".html")) arq += ".html";
  fs.stat(arq, (err, st) => {
    if (err || !st.isFile()) { res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" }); return res.end("Não encontrado"); }
    const ext = path.extname(arq);
    const cab = { "Content-Type": TIPOS[ext] || "application/octet-stream", "Cache-Control": "no-cache" };
    if (/\.(html|css|js|json|svg|xml|txt)$/.test(ext) && /gzip/.test(req.headers["accept-encoding"] || "")) {
      cab["Content-Encoding"] = "gzip"; res.writeHead(200, cab); fs.createReadStream(arq).pipe(zlib.createGzip()).pipe(res);
    } else { cab["Content-Length"] = st.size; res.writeHead(200, cab); fs.createReadStream(arq).pipe(res); }
  });
}).listen(PORTA, "0.0.0.0", () => {
  console.log(`Graveno em http://localhost:${PORTA}`);
  if (FALTANDO.length) console.log("Atenção, faltam variáveis no .env.local: " + FALTANDO.join(", "));
});
