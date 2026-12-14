// Carga inicial: cadastra os locais e os 14 eventos, cada um já com LP e foto emblemática do Drive.
// Uso: npm run carga:eventos     (pode rodar de novo: evento que já existe é pulado)
const { FALTANDO } = require("./env");
const { db, ok, baixarUrl } = require("../api/_lib/db");
const { criarEvento } = require("../api/_lib/eventos");
const drive = require("../api/_lib/drive");
const { idDaPasta } = drive;
const listarPasta = (id) => (process.env.GOOGLE_DRIVE_API_KEY ? drive.listarPasta(id) : drive.listarPastaPublica(id));

// Os dados (com os links das fotos) ficam em dados-carga.local.js, fora do Git.
const { EVENTOS, LOCAIS } = require("./dados-carga.local.js");

async function principal() {
  if (FALTANDO.length) { console.error("Faltam variáveis no .env.local: " + FALTANDO.join(", ")); process.exit(1); }
  for (const l of LOCAIS) {
    const existe = ok(await db().from("graveno_locais").select("id").eq("nome", l.nome).limit(1));
    if (existe.length) ok(await db().from("graveno_locais").update({ endereco: l.endereco }).eq("id", existe[0].id));
    else ok(await db().from("graveno_locais").insert(l));
  }
  const relatorio = [], pendencias = [];
  for (const [i, e] of EVENTOS.entries()) {
    const n = `${String(i + 1).padStart(2, " ")}. ${e.nome}`;
    const ja = ok(await db().from("graveno_eventos").select("slug").eq("nome", e.nome).limit(1));
    if (ja.length) { console.log(`${n}: já existe, pulei`); relatorio.push({ nome: e.nome, slug: ja[0].slug }); continue; }

    let links = e.links;
    if (e.escolherMaior) {
      const contagens = [];
      for (const url of e.escolherMaior) {
        try { const p = await listarPasta(idDaPasta(url)); contagens.push({ url, fotos: p.imagens.length, videos: p.videos.length }); }
        catch (x) { contagens.push({ url, fotos: -1, videos: 0, erro: x.message }); }
      }
      contagens.sort((a, b) => b.fotos - a.fotos);
      links = [{ url: contagens[0].url }];
      const txt = `${e.nome}: usei ${contagens[0].url} (${contagens[0].fotos} fotos). Ficou de fora ${contagens[1].url} (${contagens[1].fotos < 0 ? "não abriu: " + contagens[1].erro : contagens[1].fotos + " fotos"}).`;
      console.log("    " + txt); pendencias.push(txt);
    }
    const artes = {};
    for (const tipo of ["logo", "flyer"]) {
      if (!e[tipo]) continue;
      artes[tipo] = await baixarUrl(e[tipo]);
      if (!artes[tipo]) pendencias.push(`${e.nome}: o ${tipo} não baixou, segui sem ele.`);
    }
    try {
      const novo = await criarEvento({ ...e, links, logo: artes.logo, flyer: artes.flyer });
      for (const f of novo.falhas || []) pendencias.push(`${e.nome}: o ${f} não pôde ser convertido, segui sem ele.`);
      if (novo.aviso) pendencias.push(`${e.nome}: ${novo.aviso}`);
      console.log(`${n}: /eventos/${novo.slug}  fotos=${novo.qtd_fotos ?? "?"} vídeos=${novo.qtd_videos ?? "?"} capa=${novo.capa_url ? "ok" : "padrão"}`);
      relatorio.push({ nome: e.nome, slug: novo.slug });
    } catch (x) {
      console.log(`${n}: FALHOU (${x.message})`); pendencias.push(`${e.nome}: não foi criado (${x.message}).`);
    }
  }
  console.log("\nLinks das LPs:");
  for (const r of relatorio) console.log(`- ${r.nome}: https://graveno.com.br/eventos/${r.slug}`);
  console.log("\nPendências:" + (pendencias.length ? "" : " nenhuma"));
  for (const p of pendencias) console.log("- " + p);
}

if (require.main === module) principal().catch((e) => { console.error(e); process.exit(1); });
module.exports = { EVENTOS, LOCAIS };
