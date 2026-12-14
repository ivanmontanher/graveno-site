// Carrega as variáveis do arquivo .env.local (que nunca vai para o Git).
const fs = require("fs"), path = require("path");
const arq = path.join(__dirname, "..", ".env.local");
if (fs.existsSync(arq)) {
  for (const linha of fs.readFileSync(arq, "utf8").split(/\r?\n/)) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(linha);
    if (!m || linha.trim().startsWith("#")) continue;
    const valor = m[2].replace(/^(['"])(.*)\1$/, "$2").trim();
    if (valor && !process.env[m[1]]) process.env[m[1]] = valor;
  }
}
const FALTANDO = ["SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "ADMIN_PASSWORD", "SESSION_SECRET"].filter((k) => !process.env[k]);
module.exports = { FALTANDO };
