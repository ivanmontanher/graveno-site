// Acesso ao Supabase (só no servidor, com a chave service_role) e tratamento de imagens.
const crypto = require("crypto");
const { createClient } = require("@supabase/supabase-js");
const { slugify } = require("./util");

const BALDE = "graveno-eventos";
let cliente;

function db() {
  if (!cliente) {
    const url = process.env.SUPABASE_URL, chave = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !chave) throw Object.assign(new Error("Banco não configurado (SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY)."), { status: 503, publico: true });
    cliente = createClient(url, chave, { auth: { persistSession: false, autoRefreshToken: false } });
  }
  return cliente;
}

function ok({ data, error }) {
  if (error) throw Object.assign(new Error(error.message || "Erro no banco"), { status: 500, detalhe: error });
  return data;
}

async function slugLivre(nome, ignorarId) {
  const base = slugify(nome);
  for (let i = 1; i < 60; i++) {
    const tentativa = i === 1 ? base : `${base}-${i}`;
    let q = db().from("graveno_eventos").select("id").eq("slug", tentativa).limit(1);
    if (ignorarId) q = q.neq("id", ignorarId);
    if (!ok(await q).length) return tentativa;
  }
  return `${base}-${crypto.randomBytes(3).toString("hex")}`;
}

async function localPorNome(nome, endereco) {
  const limpo = String(nome || "").trim();
  if (!limpo) return null;
  const achado = ok(await db().from("graveno_locais").select("id,endereco").ilike("nome", limpo.replace(/[%_]/g, "\\$&")).limit(1));
  if (achado.length) {
    if (endereco && !achado[0].endereco) ok(await db().from("graveno_locais").update({ endereco }).eq("id", achado[0].id));
    return achado[0].id;
  }
  return ok(await db().from("graveno_locais").insert({ nome: limpo, endereco: endereco || null }).select("id").single()).id;
}

// ───────────── Imagens ─────────────
async function subir(caminho, buffer, tipo) {
  const { error } = await db().storage.from(BALDE).upload(caminho, buffer, { contentType: tipo, cacheControl: "31536000", upsert: true });
  if (error) throw Object.assign(new Error("Não consegui salvar a imagem: " + error.message), { status: 500 });
  return db().storage.from(BALDE).getPublicUrl(caminho).data.publicUrl;
}

// A partir de uma foto grande, gera as versões da capa: desktop, celular, compartilhamento e miniatura.
// Os quatro arquivos têm o mesmo prefixo; a capa_url guarda a versão desktop (-d.webp).
async function salvarCapa(eventoId, original) {
  const sharp = require("sharp");
  const base = sharp(original, { failOn: "none" }).rotate();
  const chave = `${eventoId}/capa-${crypto.randomBytes(5).toString("hex")}`;
  const [d, m, og, t] = await Promise.all([
    base.clone().resize({ width: 2000, withoutEnlargement: true }).webp({ quality: 78 }).toBuffer(),
    base.clone().resize({ width: 900, height: 1300, fit: "cover", position: "attention", withoutEnlargement: true }).webp({ quality: 74 }).toBuffer(),
    base.clone().resize({ width: 1200, height: 630, fit: "cover", position: "attention" }).jpeg({ quality: 80, mozjpeg: true }).toBuffer(),
    base.clone().resize({ width: 480, height: 300, fit: "cover", position: "attention" }).webp({ quality: 70 }).toBuffer(),
  ]);
  const [url] = await Promise.all([
    subir(`${chave}-d.webp`, d, "image/webp"),
    subir(`${chave}-m.webp`, m, "image/webp"),
    subir(`${chave}-og.jpg`, og, "image/jpeg"),
    subir(`${chave}-t.webp`, t, "image/webp"),
  ]);
  return url;
}

// Deriva as outras versões a partir da capa_url. Sem capa, usa a foto padrão da Graveno.
function versoesCapa(capaUrl) {
  if (!capaUrl || !/-d\.webp$/.test(capaUrl)) {
    return { d: "/ev/capa-padrao-d.webp", m: "/ev/capa-padrao-m.webp", og: "https://graveno.com.br/assets/og/graveno-og.jpg", t: "/ev/capa-padrao-t.webp", padrao: true };
  }
  const p = capaUrl.replace(/-d\.webp$/, "");
  return { d: capaUrl, m: `${p}-m.webp`, og: `${p}-og.jpg`, t: `${p}-t.webp`, padrao: false };
}

// Logo ou flyer: limita o tamanho e converte para webp (mantém transparência).
async function salvarArte(eventoId, tipo, original) {
  const sharp = require("sharp");
  const largura = tipo === "logo" ? 900 : 1400;
  const buf = await sharp(original, { failOn: "none" }).rotate().resize({ width: largura, withoutEnlargement: true }).webp({ quality: 86, alphaQuality: 95 }).toBuffer();
  return subir(`${eventoId}/${tipo}-${crypto.randomBytes(4).toString("hex")}.webp`, buf, "image/webp");
}

function bufferDeDataUrl(dataUrl) {
  const m = /^data:image\/[a-z0-9.+-]+;base64,(.+)$/i.exec(String(dataUrl || ""));
  if (!m) return null;
  const buf = Buffer.from(m[1], "base64");
  return buf.length > 100 ? buf : null;
}

async function baixarUrl(url) {
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(25000), redirect: "follow" });
    if (!r.ok) return null;
    const buf = Buffer.from(await r.arrayBuffer());
    return buf.length > 1000 ? buf : null;
  } catch { return null; }
}

// Busca a capa e as alternativas no Drive e grava no evento. Nunca lança: devolve o aviso para mostrar no admin.
async function buscarCapaNoDrive(evento, urlDrive) {
  const drive = require("./drive");
  const mudancas = {};
  try {
    const analise = await drive.analisarPasta(urlDrive);
    mudancas.qtd_fotos = analise.qtdFotos;
    mudancas.qtd_videos = analise.qtdVideos;
    const prontas = [];
    const fila = [...analise.candidatas];
    // Baixa em paralelo (3 por vez) e para ao chegar em 9 boas
    const trabalhar = async () => {
      while (fila.length && prontas.length < 9) {
        const c = fila.shift();
        const buf = await drive.baixarImagem(c.id);
        if (!buf) continue;
        try { prontas.push({ nota: c.nota, url: await salvarCapa(evento.id, buf) }); } catch (e) { console.error("[capa]", c.nome, e.message); }
      }
    };
    await Promise.all([trabalhar(), trabalhar(), trabalhar()]);
    prontas.sort((a, b) => b.nota - a.nota);
    if (prontas.length) {
      mudancas.capa_url = prontas[0].url;
      mudancas.capas_alternativas = prontas.map((p) => p.url);
      mudancas.aviso = analise.incompleto ? "A pasta é muito grande: a contagem de fotos pode estar incompleta." : null;
    } else {
      mudancas.aviso = analise.qtdFotos
        ? "Achei as fotos, mas não consegui baixar nenhuma horizontal boa para a capa. Suba uma foto do computador."
        : "A pasta só tem vídeos. Suba uma foto de capa do computador.";
    }
  } catch (e) {
    mudancas.aviso = e.publico ? e.message : "Não consegui ler a pasta do Drive agora. Tente \"Buscar capa de novo\".";
    if (!e.publico) console.error("[drive]", e);
  }
  ok(await db().from("graveno_eventos").update(mudancas).eq("id", evento.id));
  return mudancas;
}

module.exports = { db, ok, slugLivre, localPorNome, subir, salvarCapa, versoesCapa, salvarArte, bufferDeDataUrl, baixarUrl, buscarCapaNoDrive, BALDE };
