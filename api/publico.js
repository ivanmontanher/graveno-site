// API pública: cadastro, liberação dos links, lista de eventos e registro de cliques.
// O link das fotos só sai daqui, e só com um token de cadastro válido.
const { consulta, corpo, json, erro, mesmaOrigem, rota } = require("./_lib/http");
const { db, ok, versoesCapa } = require("./_lib/db");
const { limpo, normalizarTelefone, emailValido, aparelho, criarToken, lerToken } = require("./_lib/util");

const HORAS_VISITA = 12; // o token vale por uma visita; o navegador o apaga ao fechar a aba

async function linksDoEvento(eventoId) {
  const links = ok(await db().from("graveno_evento_links").select("id,rotulo,url,ordem").eq("evento_id", eventoId).order("ordem"));
  return links.map((l, i) => ({ id: l.id, rotulo: l.rotulo || (links.length > 1 ? `Álbum ${i + 1}` : ""), url: l.url }));
}

async function eventoPublicado(slug) {
  const lista = ok(await db().from("graveno_eventos").select("id,slug,nome").eq("slug", String(slug || "")).eq("publicado", true).limit(1));
  return lista[0] || null;
}

async function listaDeEventos() {
  const eventos = ok(await db().from("graveno_eventos")
    .select("slug,nome,data,logo_url,capa_url,cor_destaque,qtd_fotos,criado_em,locais:graveno_locais(nome)")
    .eq("publicado", true)
    .order("data", { ascending: false, nullsFirst: false })
    .order("criado_em", { ascending: false }));
  return eventos.map((e) => {
    const capa = versoesCapa(e.capa_url);
    return {
      slug: e.slug, nome: e.nome, data: e.data || null, local: (e.locais && e.locais.nome) || null,
      logo: e.logo_url || null, capa: capa.padrao ? null : capa.t, capaGrande: capa.padrao ? null : capa.m,
      fotos: e.qtd_fotos || null,
    };
  });
}

async function cadastrar(req, res) {
  if (!mesmaOrigem(req)) throw erro(403, "Pedido recusado.");
  const b = await corpo(req, 64 * 1024);
  if (limpo(b.site)) return json(res, 200, { ok: true }); // campo isca: robô preencheu

  const nome = limpo(b.nome, 80), sobrenome = limpo(b.sobrenome, 120), email = limpo(b.email, 160).toLowerCase();
  const telefone = normalizarTelefone(b.telefone);
  if (nome.length < 2) throw erro(400, "Escreva seu nome.");
  if (sobrenome.length < 2) throw erro(400, "Escreva seu sobrenome.");
  if (!emailValido(email)) throw erro(400, "Confira seu e-mail.");
  if (!telefone) throw erro(400, "Confira seu WhatsApp: precisa do DDD e do número completo.");
  if (b.consentimento !== true) throw erro(400, "Marque a caixa de consentimento para continuar.");

  let evento = null;
  if (b.slug) {
    evento = await eventoPublicado(b.slug);
    if (!evento) throw erro(404, "Evento não encontrado.");
  }
  const o = b.origem && typeof b.origem === "object" ? b.origem : {};
  const registro = ok(await db().from("graveno_cadastros").insert({
    nome, sobrenome, email, telefone, consentimento: true,
    evento_id: evento ? evento.id : null,
    origem: evento ? "lp" : "painel_geral",
    utm_source: limpo(o.utm_source, 120) || null,
    utm_medium: limpo(o.utm_medium, 120) || null,
    utm_campaign: limpo(o.utm_campaign, 160) || null,
    utm_content: limpo(o.utm_content, 160) || null,
    referrer: limpo(o.referrer, 400) || null,
    pagina_entrada: limpo(o.pagina_entrada, 400) || null,
    aparelho: aparelho(req.headers["user-agent"]),
  }).select("id").single());

  const resposta = { ok: true, token: criarToken("vis", registro.id, HORAS_VISITA) };
  if (evento) resposta.links = await linksDoEvento(evento.id);
  else resposta.eventos = await listaDeEventos();
  json(res, 200, resposta);
}

function visitante(b) {
  const id = lerToken(b.token, "vis");
  if (!id) throw erro(401, "Seu acesso expirou. Preencha o cadastro de novo.");
  return id;
}

module.exports = rota(async (req, res) => {
  const { acao } = consulta(req);
  if (req.method !== "POST") throw erro(405, "Método não permitido.");
  if (acao === "cadastrar") return cadastrar(req, res);

  const b = await corpo(req, 16 * 1024);
  const cadastroId = visitante(b);

  if (acao === "eventos") return json(res, 200, { eventos: await listaDeEventos() });

  if (acao === "links") {
    const evento = await eventoPublicado(b.slug);
    if (!evento) throw erro(404, "Evento não encontrado.");
    return json(res, 200, { links: await linksDoEvento(evento.id) });
  }

  if (acao === "clique") {
    const link = ok(await db().from("graveno_evento_links").select("id,evento_id").eq("id", String(b.link_id || "")).limit(1))[0];
    if (link) ok(await db().from("graveno_cliques_fotos").insert({ cadastro_id: cadastroId, evento_id: link.evento_id, link_id: link.id }));
    return json(res, 200, { ok: true });
  }

  throw erro(404, "Ação desconhecida.");
});
