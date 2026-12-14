// Regras de negócio de eventos e cadastros, usadas pelo admin e pelos scripts de carga.
const { db, ok, slugLivre, localPorNome, salvarArte, buscarCapaNoDrive } = require("./db");
const { limpo, corValida, normalizarTelefone, lerDataHora } = require("./util");
const { tipoLink } = require("./drive");

function erro(status, mensagem) {
  return Object.assign(new Error(mensagem), { status, publico: true });
}

function limparLinks(links) {
  const out = [];
  for (const l of Array.isArray(links) ? links : []) {
    const url = String((l && l.url) || "").trim();
    if (!url) continue;
    if (!/^https:\/\/[^\s]+$/i.test(url) || url.length > 600) throw erro(400, "Link inválido: " + url.slice(0, 60) + ". Cole o link completo, começando com https://");
    out.push({ rotulo: limpo(l.rotulo, 60) || null, url });
  }
  return out;
}

function dataValida(v) {
  const s = String(v || "").trim();
  if (!s) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || isNaN(new Date(s + "T12:00:00Z"))) throw erro(400, "Data inválida.");
  return s;
}

// Cria o evento, guarda os links, sobe logo e flyer e busca a capa no Drive.
// dados: { nome, local, endereco, data, atracoes, cor_destaque, links[], logo: Buffer, flyer: Buffer, publicado }
async function criarEvento(dados) {
  const nome = limpo(dados.nome, 120);
  if (nome.length < 2) throw erro(400, "Dê um nome ao evento.");
  const links = limparLinks(dados.links);
  if (!links.length) throw erro(400, "Cole o link das fotos.");

  const evento = ok(await db().from("graveno_eventos").insert({
    slug: await slugLivre(nome),
    nome,
    local_id: await localPorNome(limpo(dados.local, 120), limpo(dados.endereco, 240)),
    data: dataValida(dados.data),
    atracoes: limpo(dados.atracoes, 300) || null,
    cor_destaque: corValida(dados.cor_destaque),
    publicado: dados.publicado !== false,
  }).select("*").single());

  ok(await db().from("graveno_evento_links").insert(links.map((l, i) => ({ evento_id: evento.id, rotulo: l.rotulo, url: l.url, ordem: i }))));

  const mudancas = {};
  const falhas = [];
  for (const tipo of ["logo", "flyer"]) {
    if (!dados[tipo]) continue;
    try { mudancas[`${tipo}_url`] = await salvarArte(evento.id, tipo, dados[tipo]); }
    catch { falhas.push(tipo); }
  }
  if (Object.keys(mudancas).length) ok(await db().from("graveno_eventos").update(mudancas).eq("id", evento.id));

  const capa = await buscarCapa(evento, links);
  return { ...evento, ...mudancas, ...capa, falhas };
}

// Procura a capa na primeira pasta do Drive entre os links. Sem pasta do Drive, pede upload manual.
async function buscarCapa(evento, links) {
  const drive = links.find((l) => tipoLink(l.url) === "drive");
  if (drive) return buscarCapaNoDrive(evento, drive.url);
  const aviso = links.some((l) => tipoLink(l.url) === "google_fotos")
    ? "Link do Google Fotos: não dá para buscar a capa sozinho. Suba uma foto de capa do computador."
    : "Esse link não é do Google Drive. Suba uma foto de capa do computador.";
  ok(await db().from("graveno_eventos").update({ aviso }).eq("id", evento.id));
  return { aviso };
}

// Grava contatos importados. Não elimina repetidos. Devolve quantos entraram e os rejeitados com motivo.
// linhas: [{ nome, sobrenome, email, telefone, data }]
async function importarCadastros(linhas, { eventoId = null, origem }) {
  const origemLimpa = limpo(origem, 60) || "importado";
  const validos = [], rejeitados = [];
  linhas.forEach((l, i) => {
    const nome = limpo(l.nome, 80), sobrenome = limpo(l.sobrenome, 120);
    const email = limpo(l.email, 160).toLowerCase();
    const bruto = limpo(l.telefone, 40);
    const telefone = normalizarTelefone(bruto) || bruto.replace(/\D/g, "") || null;
    if (!nome && !sobrenome) return rejeitados.push({ linha: l.linha || i + 2, motivo: "sem nome" });
    if (!telefone && !email) return rejeitados.push({ linha: l.linha || i + 2, motivo: "sem telefone e sem e-mail" });
    const registro = {
      nome: nome || sobrenome, sobrenome: nome ? sobrenome || null : null, email: email || null, telefone,
      consentimento: true, evento_id: eventoId, origem: origemLimpa,
    };
    const quando = lerDataHora(l.data);
    if (quando) registro.criado_em = quando;
    validos.push(registro);
  });
  for (let i = 0; i < validos.length; i += 500) {
    const lote = validos.slice(i, i + 500);
    // Linhas com e sem data precisam ir em chamadas separadas (colunas iguais por lote)
    const comData = lote.filter((r) => r.criado_em), semData = lote.filter((r) => !r.criado_em);
    if (comData.length) ok(await db().from("graveno_cadastros").insert(comData));
    if (semData.length) ok(await db().from("graveno_cadastros").insert(semData));
  }
  return { gravados: validos.length, rejeitados };
}

module.exports = { criarEvento, buscarCapa, limparLinks, dataValida, importarCadastros };
