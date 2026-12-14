// Ajudantes de requisição e resposta. Funcionam igual na Vercel e no servidor local (scripts/dev.js).
const { lerToken } = require("./util");

const COOKIE_ADMIN = "graveno_admin";

function consulta(req) {
  const u = new URL(req.url, "http://x");
  return Object.fromEntries(u.searchParams.entries());
}

async function corpo(req, limite = 6 * 1024 * 1024) {
  if (req.body !== undefined && req.body !== null) {
    if (typeof req.body === "string") { try { return JSON.parse(req.body); } catch { return {}; } }
    if (Buffer.isBuffer(req.body)) { try { return JSON.parse(req.body.toString("utf8")); } catch { return {}; } }
    return req.body;
  }
  const partes = [];
  let total = 0;
  for await (const p of req) {
    total += p.length;
    if (total > limite) throw Object.assign(new Error("Arquivo grande demais. Envie uma imagem menor."), { status: 413 });
    partes.push(p);
  }
  if (!partes.length) return {};
  try { return JSON.parse(Buffer.concat(partes).toString("utf8")); } catch { return {}; }
}

function json(res, status, dados) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Robots-Tag", "noindex");
  res.end(JSON.stringify(dados));
}

function erro(status, mensagem) {
  return Object.assign(new Error(mensagem), { status, publico: true });
}

function ip(req) {
  const xf = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim();
  return xf || (req.socket && req.socket.remoteAddress) || "desconhecido";
}

function cookies(req) {
  const out = {};
  for (const par of String(req.headers.cookie || "").split(";")) {
    const i = par.indexOf("=");
    if (i > 0) out[par.slice(0, i).trim()] = decodeURIComponent(par.slice(i + 1).trim());
  }
  return out;
}

function ehLocal(req) {
  return /^(localhost|127\.0\.0\.1|192\.168\.|10\.)/.test(String(req.headers.host || ""));
}

function cookieAdmin(req, valor, segundos) {
  const seguro = ehLocal(req) ? "" : " Secure;";
  return `${COOKIE_ADMIN}=${valor}; Path=/; HttpOnly;${seguro} SameSite=Strict; Max-Age=${segundos}`;
}

function adminLogado(req) {
  return lerToken(cookies(req)[COOKIE_ADMIN], "adm") === "admin";
}

// Bloqueia chamadas de outros sites nas ações que gravam (proteção extra além do SameSite)
function mesmaOrigem(req) {
  const origem = req.headers.origin;
  if (!origem) return true;
  try { return new URL(origem).host === req.headers.host; } catch { return false; }
}

// Embrulha um handler: trata erros e nunca vaza detalhes internos
function rota(fn) {
  return async (req, res) => {
    try {
      await fn(req, res);
    } catch (e) {
      const status = e.status || 500;
      if (status >= 500) console.error("[api]", req.url, e);
      if (!res.headersSent) json(res, status, { erro: e.publico || status < 500 ? e.message : "Algo deu errado do nosso lado. Tente de novo em instantes." });
    }
  };
}

module.exports = { consulta, corpo, json, erro, ip, cookies, cookieAdmin, adminLogado, mesmaOrigem, rota, ehLocal, COOKIE_ADMIN };
