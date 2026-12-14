// "Build" do projeto: o site não tem etapa de compilação, então aqui conferimos que tudo carrega e está coerente.
const fs = require("fs"), path = require("path"), { execFileSync } = require("child_process");
const RAIZ = path.join(__dirname, "..");
let erros = 0;
const falha = (m) => { erros++; console.error("ERRO  " + m); };
const js = ["api/admin.js", "api/publico.js", "api/lp.js", "ev/eventos.js", "ev/admin.js", ...fs.readdirSync(path.join(RAIZ, "api/_lib")).map((f) => "api/_lib/" + f), ...fs.readdirSync(path.join(RAIZ, "scripts")).map((f) => "scripts/" + f)];
for (const f of js) { try { execFileSync(process.execPath, ["--check", path.join(RAIZ, f)], { stdio: "pipe" }); } catch (e) { falha(`${f}: ${String(e.stderr).split("\n").slice(0, 4).join(" ")}`); } }
try { JSON.parse(fs.readFileSync(path.join(RAIZ, "vercel.json"), "utf8")); } catch { falha("vercel.json inválido"); }
for (const f of ["eventos.html", "admin/eventos.html", "ev/eventos.css", "ev/admin.css", "ev/capa-padrao-d.webp", "ev/capa-padrao-m.webp", "ev/capa-padrao-t.webp", "sql/schema.sql"]) if (!fs.existsSync(path.join(RAIZ, f))) falha("faltando " + f);
// Ids usados pelo JavaScript precisam existir no HTML
for (const [html, script, extra] of [["admin/eventos.html", "ev/admin.js", ""], ["eventos.html", "ev/eventos.js", fs.readFileSync(path.join(RAIZ, "api/_lib/lp-html.js"), "utf8")]]) {
  const h = fs.readFileSync(path.join(RAIZ, html), "utf8") + extra, s = fs.readFileSync(path.join(RAIZ, script), "utf8");
  for (const m of s.matchAll(/\$\("([a-z0-9-]+)"\)/g)) if (!h.includes(`id="${m[1]}"`)) falha(`${script} usa #${m[1]}, que não existe em ${html}`);
}
// Nenhum segredo no front
for (const f of ["ev/eventos.js", "ev/admin.js", "eventos.html", "admin/eventos.html"]) if (/service_role|SUPABASE_|ADMIN_PASSWORD|AIza[0-9A-Za-z_-]{20}/.test(fs.readFileSync(path.join(RAIZ, f), "utf8"))) falha("possível segredo em " + f);
// Vercel (plano gratuito) aceita até 12 funções
const funcoes = fs.readdirSync(path.join(RAIZ, "api")).filter((f) => f.endsWith(".js")).length;
if (funcoes > 12) falha("funções demais em /api: " + funcoes);
console.log(erros ? `\n${erros} problema(s).` : `Tudo certo: ${js.length} arquivos de código conferidos, ${funcoes} funções de servidor.`);
process.exit(erros ? 1 : 0);
