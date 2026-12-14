// Carga inicial dos contatos antigos (planilha exportada do Lovable).
// O arquivo é lido direto da Mesa. Ele não é copiado para o repositório nem enviado ao GitHub.
// Uso: npm run carga:contatos            (confere e grava)
//      npm run carga:contatos -- --teste (só confere, não grava nada)
const { FALTANDO } = require("./env");
const fs = require("fs");
const { db, ok } = require("../api/_lib/db");
const { importarCadastros } = require("../api/_lib/eventos");
const { lerCsv } = require("../api/_lib/util");
const { EVENTOS } = require("./dados-carga.local.js");

const ARQUIVO = process.argv.find((a) => a.endsWith(".csv")) || "/Users/usuario/Desktop/contatos_antigos/contatos_antigos.csv";
const ORIGEM = "importado_lovable";
const TESTE = process.argv.includes("--teste"), FORCAR = process.argv.includes("--forcar");
const ESPERADO = { "Baguncinha 22/11": 433, "Baguncinha com Gaab": 284, "Areia Delas 1ª edição": 234, "Baguncinha 01/11": 223, "2º Cordeiro no Rolete": 88, "Quarteka 04/11": 24, "Quarteka 02/12": 23, "2º Festival de Fatias": 18 };

async function principal() {
  if (FALTANDO.length) { console.error("Faltam variáveis no .env.local: " + FALTANDO.join(", ")); process.exit(1); }
  const matriz = lerCsv(fs.readFileSync(ARQUIVO, "utf8"), ",");
  const cab = matriz[0].map((c) => c.trim().toLowerCase());
  const col = (nome) => { const i = cab.indexOf(nome); if (i < 0) throw new Error("Coluna ausente no CSV: " + nome); return i; };
  const C = { nome: col("nome"), sobrenome: col("sobrenome"), email: col("email"), telefone: col("telefone"), evento: col("evento"), data: col("data_cadastro") };
  console.log(`Arquivo com ${matriz.length - 1} linhas.`);

  const ja = await db().from("graveno_cadastros").select("id", { count: "exact", head: true }).eq("origem", ORIGEM);
  if ((ja.count || 0) > 0 && !FORCAR && !TESTE) {
    console.error(`Já existem ${ja.count} cadastros com a origem "${ORIGEM}". Parei para não duplicar. (Use --forcar se for de propósito.)`);
    process.exit(1);
  }

  // Nome do evento na planilha -> evento no banco
  const noBanco = ok(await db().from("graveno_eventos").select("id,nome"));
  const mapa = new Map();
  for (const e of EVENTOS.filter((x) => x.csv)) {
    const achado = noBanco.find((b) => b.nome === e.nome);
    if (achado) mapa.set(e.csv, achado);
  }

  const porEvento = new Map(), rejeitados = [];
  matriz.slice(1).forEach((l, i) => {
    const linha = i + 2, nomeEvento = (l[C.evento] || "").trim();
    const evento = mapa.get(nomeEvento);
    if (!evento) return rejeitados.push({ linha, motivo: nomeEvento ? `evento "${nomeEvento}" não está cadastrado` : "sem evento" });
    if (!porEvento.has(evento.id)) porEvento.set(evento.id, { evento, linhas: [] });
    porEvento.get(evento.id).linhas.push({ linha, nome: l[C.nome], sobrenome: l[C.sobrenome], email: l[C.email], telefone: l[C.telefone], data: l[C.data] });
  });

  let total = 0;
  console.log(TESTE ? "\nModo teste: nada será gravado.\n" : "");
  for (const { evento, linhas } of porEvento.values()) {
    let gravados = linhas.length;
    if (!TESTE) {
      const r = await importarCadastros(linhas, { eventoId: evento.id, origem: ORIGEM });
      gravados = r.gravados; rejeitados.push(...r.rejeitados);
    }
    total += gravados;
    const esp = ESPERADO[evento.nome];
    console.log(`${String(gravados).padStart(5)}  ${evento.nome}${esp === undefined ? "" : gravados === esp ? "  (confere)" : `  (ESPERADO ${esp})`}`);
  }
  console.log(`${String(total).padStart(5)}  TOTAL ${TESTE ? "que entraria" : "gravado"}`);
  console.log(`\nRejeitadas: ${rejeitados.length}`);
  const motivos = {};
  for (const r of rejeitados) (motivos[r.motivo] = motivos[r.motivo] || []).push(r.linha);
  for (const [m, ls] of Object.entries(motivos)) console.log(`- ${ls.length} por "${m}" (linhas ${ls.slice(0, 15).join(", ")}${ls.length > 15 ? "..." : ""})`);
}

principal().catch((e) => { console.error(e.message || e); process.exit(1); });
