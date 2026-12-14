// Funções puras e pequenas, usadas pelo servidor e pelos testes.
const crypto = require("crypto");

const MESES = ["JAN", "FEV", "MAR", "ABR", "MAI", "JUN", "JUL", "AGO", "SET", "OUT", "NOV", "DEZ"];
const MESES_LONGOS = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

function esc(v) {
  if (v === null || v === undefined) return "";
  return String(v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

function limpo(v, max = 200) {
  if (v === null || v === undefined) return "";
  return String(v).replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
}

function slugify(nome) {
  return String(nome || "")
    .normalize("NFD").replace(/[̀-ͯ]/g, "")
    .replace(/[ºª°]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 70) || "evento";
}

// Devolve 55 + DDD + número (12 ou 13 dígitos) ou null se não for um telefone brasileiro plausível.
function normalizarTelefone(v) {
  let d = String(v || "").replace(/\D/g, "");
  if (d.startsWith("00")) d = d.slice(2);
  if ((d.length === 12 || d.length === 13) && d.startsWith("55")) d = d.slice(2);
  d = d.replace(/^0+/, ""); // 0 + DDD (nenhum DDD começa com zero)
  if (d.length !== 10 && d.length !== 11) return null;
  const ddd = Number(d.slice(0, 2));
  if (ddd < 11) return null;
  if (d.length === 11 && d[2] !== "9") return null;
  if (/^(\d)\1+$/.test(d.slice(2))) return null;
  return "55" + d;
}

function emailValido(v) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(v || "").trim()) && String(v).length <= 160;
}

function partesData(data) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(data || ""));
  if (!m) return null;
  const mes = Number(m[2]), dia = Number(m[3]);
  if (mes < 1 || mes > 12 || dia < 1 || dia > 31) return null;
  return { ano: Number(m[1]), mes, dia };
}
// "2026-11-22" -> "NOV.22"
function seloData(data) {
  const p = partesData(data);
  return p ? `${MESES[p.mes - 1]}.${String(p.dia).padStart(2, "0")}` : "";
}
// "2026-11-22" -> "22 de novembro de 2026"
function dataLonga(data) {
  const p = partesData(data);
  return p ? `${p.dia} de ${MESES_LONGOS[p.mes - 1]} de ${p.ano}` : "";
}
// "2026-11-22" -> "22/11/2026"
function dataCurta(data) {
  const p = partesData(data);
  return p ? `${String(p.dia).padStart(2, "0")}/${String(p.mes).padStart(2, "0")}/${p.ano}` : "";
}

function milhar(n) {
  return String(Math.round(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}

function corValida(v) {
  const s = String(v || "").trim();
  return /^#[0-9a-fA-F]{6}$/.test(s) ? s.toUpperCase() : null;
}
// Texto preto ou branco, o que ler melhor em cima da cor
function corTexto(hex) {
  const c = corValida(hex);
  if (!c) return "#14100B";
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16) / 255).map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return lum > 0.18 ? "#14100B" : "#FFFFFF"; // o que der mais contraste
}

function aparelho(ua) {
  const s = String(ua || "");
  if (/iPad|Tablet|(Android(?!.*Mobile))/i.test(s)) return "tablet";
  if (/Mobi|iPhone|iPod|Android/i.test(s)) return "celular";
  return s ? "computador" : "desconhecido";
}

// ───── Assinaturas (token do visitante e cookie do admin) ─────
function segredo() {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 16) throw new Error("SESSION_SECRET não configurado");
  return s;
}
function assinar(texto) {
  return crypto.createHmac("sha256", segredo()).update(texto).digest("base64url");
}
function criarToken(tipo, id, horas) {
  const exp = Math.floor(Date.now() / 1000) + Math.round(horas * 3600);
  const corpo = `${tipo}.${id}.${exp}`;
  return `${corpo}.${assinar(corpo)}`;
}
function lerToken(token, tipo) {
  const p = String(token || "").split(".");
  if (p.length !== 4 || p[0] !== tipo) return null;
  const corpo = p.slice(0, 3).join(".");
  const a = Buffer.from(assinar(corpo)), b = Buffer.from(p[3]);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  if (Number(p[2]) < Date.now() / 1000) return null;
  return p[1];
}
function senhaConfere(tentativa, correta) {
  const a = crypto.createHash("sha256").update(String(tentativa || "")).digest();
  const b = crypto.createHash("sha256").update(String(correta || "")).digest();
  return crypto.timingSafeEqual(a, b) && String(correta || "").length > 0;
}

// ───── CSV ─────
function csvCampo(v, sep) {
  let s = v === null || v === undefined ? "" : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; // evita fórmula maliciosa no Excel
  return s.includes(sep) || /["\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}
// UTF-8 com BOM e ponto e vírgula: abre direto no Excel em português
function gerarCsv(colunas, linhas, sep = ";") {
  const out = [colunas.map((c) => csvCampo(c.titulo, sep)).join(sep)];
  for (const l of linhas) out.push(colunas.map((c) => csvCampo(typeof c.valor === "function" ? c.valor(l) : l[c.valor], sep)).join(sep));
  return "﻿" + out.join("\r\n") + "\r\n";
}
// Lê CSV com vírgula ou ponto e vírgula, aspas e BOM. Devolve matriz de textos.
function lerCsv(texto, sep) {
  let t = String(texto || "");
  if (t.charCodeAt(0) === 0xfeff) t = t.slice(1);
  if (!sep) {
    const primeira = t.split(/\r?\n/, 1)[0] || "";
    sep = (primeira.match(/;/g) || []).length > (primeira.match(/,/g) || []).length ? ";" : ",";
  }
  const linhas = [];
  let linha = [], campo = "", aspas = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (aspas) {
      if (c === '"') { if (t[i + 1] === '"') { campo += '"'; i++; } else aspas = false; }
      else campo += c;
    } else if (c === '"' && campo === "") aspas = true;
    else if (c === sep) { linha.push(campo); campo = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && t[i + 1] === "\n") i++;
      linha.push(campo); campo = "";
      if (linha.length > 1 || linha[0] !== "") linhas.push(linha);
      linha = [];
    } else campo += c;
  }
  if (campo !== "" || linha.length) { linha.push(campo); if (linha.length > 1 || linha[0] !== "") linhas.push(linha); }
  return linhas;
}

// Data vinda de planilha: ISO, "2026-11-22 21:03:11", "22/11/2026 21:03". Devolve ISO ou null.
function lerDataHora(v) {
  const s = String(v || "").trim();
  if (!s) return null;
  let m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:[ ,T]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/.exec(s);
  if (m) {
    const iso = `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}T${(m[4] || "12").padStart(2, "0")}:${m[5] || "00"}:${m[6] || "00"}-03:00`;
    const d = new Date(iso);
    return isNaN(d) ? null : d.toISOString();
  }
  let txt = s.replace(" ", "T");
  if (/^\d{4}-\d{2}-\d{2}$/.test(txt)) txt += "T12:00:00-03:00";
  else if (/^\d{4}-\d{2}-\d{2}T[\d:.]+$/.test(txt)) txt += "-03:00"; // sem fuso: horário de Brasília
  const d = new Date(txt);
  return isNaN(d) ? null : d.toISOString();
}

module.exports = {
  esc, limpo, slugify, normalizarTelefone, emailValido, seloData, dataLonga, dataCurta, milhar,
  corValida, corTexto, aparelho, criarToken, lerToken, senhaConfere, gerarCsv, lerCsv, lerDataHora,
};
