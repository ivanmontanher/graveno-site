// API do painel admin. Tudo aqui exige o cookie de sessão, menos o login.
const { consulta, corpo, json, erro, ip, cookieAdmin, adminLogado, mesmaOrigem, rota } = require("./_lib/http");
const { db, ok, slugLivre, localPorNome, salvarCapa, salvarArte, versoesCapa, bufferDeDataUrl } = require("./_lib/db");
const { criarEvento, buscarCapa, limparLinks, dataValida, importarCadastros } = require("./_lib/eventos");
const { limpo, corValida, criarToken, senhaConfere, gerarCsv } = require("./_lib/util");

const DIAS_SESSAO = 7;
const MAX_ERROS = 5, JANELA_MIN = 15;

// ───────────── Sessão ─────────────
async function login(req, res) {
  const correta = process.env.ADMIN_PASSWORD;
  if (!correta) throw erro(503, "A senha do admin (ADMIN_PASSWORD) ainda não foi configurada.");
  const quem = ip(req);
  const desde = new Date(Date.now() - JANELA_MIN * 60000).toISOString();
  const [doIp, geral] = await Promise.all([
    db().from("graveno_admin_tentativas").select("id", { count: "exact", head: true }).eq("ip", quem).gte("criado_em", desde),
    db().from("graveno_admin_tentativas").select("id", { count: "exact", head: true }).gte("criado_em", desde),
  ]);
  if ((doIp.count || 0) >= MAX_ERROS || (geral.count || 0) >= MAX_ERROS * 6) {
    throw erro(429, `Muitas tentativas erradas. Espere ${JANELA_MIN} minutos e tente de novo.`);
  }
  const b = await corpo(req, 4096);
  if (!senhaConfere(b.senha, correta)) {
    ok(await db().from("graveno_admin_tentativas").insert({ ip: quem }));
    await new Promise((r) => setTimeout(r, 700));
    throw erro(401, "Senha incorreta.");
  }
  db().from("graveno_admin_tentativas").delete().lt("criado_em", new Date(Date.now() - 86400000).toISOString()).then(() => {}, () => {});
  res.setHeader("Set-Cookie", cookieAdmin(req, criarToken("adm", "admin", DIAS_SESSAO * 24), DIAS_SESSAO * 86400));
  json(res, 200, { ok: true });
}

// ───────────── Eventos ─────────────
function eventoParaTela(e, links) {
  const capa = versoesCapa(e.capa_url);
  return {
    id: e.id, slug: e.slug, nome: e.nome, data: e.data, local: e.local_nome || "", local_id: e.local_id,
    atracoes: e.atracoes || "", cor_destaque: e.cor_destaque || "", logo: e.logo_url || "", flyer: e.flyer_url || "",
    capa: capa.t, capa_padrao: capa.padrao, capa_url: e.capa_url || "",
    alternativas: (e.capas_alternativas || []).map((u) => ({ url: u, mini: versoesCapa(u).t })),
    qtd_fotos: e.qtd_fotos, qtd_videos: e.qtd_videos, publicado: e.publicado, aviso: e.aviso || "",
    cadastros: Number(e.total_cadastros) || 0, cliques: Number(e.total_cliques) || 0,
    links: links.filter((l) => l.evento_id === e.id).map((l) => ({ rotulo: l.rotulo || "", url: l.url })),
  };
}

async function carregarEvento(id) {
  const e = ok(await db().from("graveno_v_eventos_admin").select("*").eq("id", String(id || "")).limit(1))[0];
  if (!e) throw erro(404, "Evento não encontrado.");
  const links = ok(await db().from("graveno_evento_links").select("evento_id,rotulo,url,ordem").eq("evento_id", e.id).order("ordem"));
  return eventoParaTela(e, links);
}

async function listarEventos(res) {
  const [eventos, links, locais, totais] = await Promise.all([
    db().from("graveno_v_eventos_admin").select("*").order("data", { ascending: false, nullsFirst: false }).order("criado_em", { ascending: false }),
    db().from("graveno_evento_links").select("evento_id,rotulo,url,ordem").order("ordem"),
    db().from("graveno_locais").select("id,nome,endereco").order("nome"),
    db().rpc("graveno_cadastros_totais", {}),
  ]);
  const ls = ok(links);
  json(res, 200, {
    eventos: ok(eventos).map((e) => eventoParaTela(e, ls)),
    locais: ok(locais),
    origens: (ok(totais).por_origem || []).map((o) => o.nome),
  });
}

function arte(b, tipo) {
  if (!b[tipo]) return null;
  const buf = bufferDeDataUrl(b[tipo]);
  if (!buf) throw erro(400, `Não consegui ler a imagem de ${tipo}. Tente outro arquivo.`);
  return buf;
}

async function salvarEvento(req, res) {
  const b = await corpo(req);
  if (!b.id) {
    const novo = await criarEvento({
      nome: b.nome, local: b.local, data: b.data, atracoes: b.atracoes, cor_destaque: b.cor_destaque,
      links: b.links, logo: arte(b, "logo"), flyer: arte(b, "flyer"),
    });
    return json(res, 200, { evento: await carregarEvento(novo.id), novo: true });
  }
  const atual = ok(await db().from("graveno_eventos").select("*").eq("id", String(b.id)).limit(1))[0];
  if (!atual) throw erro(404, "Evento não encontrado.");
  const nome = limpo(b.nome, 120);
  if (nome.length < 2) throw erro(400, "Dê um nome ao evento.");
  const links = limparLinks(b.links);
  if (!links.length) throw erro(400, "Cole o link das fotos.");

  const mudancas = {
    nome, data: dataValida(b.data), atracoes: limpo(b.atracoes, 300) || null, cor_destaque: corValida(b.cor_destaque),
    local_id: await localPorNome(limpo(b.local, 120)),
  };
  if (b.remover_logo) mudancas.logo_url = null;
  if (b.remover_flyer) mudancas.flyer_url = null;
  const logo = arte(b, "logo"), flyer = arte(b, "flyer");
  if (logo) mudancas.logo_url = await salvarArte(atual.id, "logo", logo);
  if (flyer) mudancas.flyer_url = await salvarArte(atual.id, "flyer", flyer);
  ok(await db().from("graveno_eventos").update(mudancas).eq("id", atual.id));

  // Links: mantém o id dos que não mudaram, para não perder o histórico de cliques
  const antigos = ok(await db().from("graveno_evento_links").select("id,url").eq("evento_id", atual.id).order("ordem"));
  const usados = new Set();
  for (let i = 0; i < links.length; i++) {
    const igual = antigos.find((a) => a.url === links[i].url && !usados.has(a.id));
    if (igual) { usados.add(igual.id); ok(await db().from("graveno_evento_links").update({ rotulo: links[i].rotulo, ordem: i }).eq("id", igual.id)); }
    else ok(await db().from("graveno_evento_links").insert({ evento_id: atual.id, rotulo: links[i].rotulo, url: links[i].url, ordem: i }));
  }
  const sobras = antigos.filter((a) => !usados.has(a.id)).map((a) => a.id);
  if (sobras.length) ok(await db().from("graveno_evento_links").delete().in("id", sobras));

  // Link principal mudou e o evento ainda não tem capa própria: busca de novo
  const mudouPrincipal = !antigos.length || antigos[0].url !== links[0].url;
  if (mudouPrincipal && !atual.capa_url) await buscarCapa(atual, links);
  json(res, 200, { evento: await carregarEvento(atual.id) });
}

async function trocarCapa(req, res) {
  const b = await corpo(req);
  const e = ok(await db().from("graveno_eventos").select("id,capas_alternativas").eq("id", String(b.id || "")).limit(1))[0];
  if (!e) throw erro(404, "Evento não encontrado.");
  if (b.imagem) {
    const buf = bufferDeDataUrl(b.imagem);
    if (!buf) throw erro(400, "Não consegui ler essa imagem. Tente outra.");
    const url = await salvarCapa(e.id, buf);
    ok(await db().from("graveno_eventos").update({ capa_url: url, capas_alternativas: [url, ...(e.capas_alternativas || [])].slice(0, 12), aviso: null }).eq("id", e.id));
  } else {
    if (!(e.capas_alternativas || []).includes(b.url)) throw erro(400, "Essa foto não está entre as alternativas.");
    ok(await db().from("graveno_eventos").update({ capa_url: b.url }).eq("id", e.id));
  }
  json(res, 200, { evento: await carregarEvento(e.id) });
}

async function rebuscarCapa(req, res) {
  const b = await corpo(req);
  const e = ok(await db().from("graveno_eventos").select("*").eq("id", String(b.id || "")).limit(1))[0];
  if (!e) throw erro(404, "Evento não encontrado.");
  const links = ok(await db().from("graveno_evento_links").select("url").eq("evento_id", e.id).order("ordem"));
  await buscarCapa(e, links);
  json(res, 200, { evento: await carregarEvento(e.id) });
}

async function duplicar(req, res) {
  const b = await corpo(req);
  const e = ok(await db().from("graveno_eventos").select("*").eq("id", String(b.id || "")).limit(1))[0];
  if (!e) throw erro(404, "Evento não encontrado.");
  const nome = `${e.nome} (cópia)`;
  // A cópia nasce oculta e sem link de fotos, pronta para virar a próxima edição
  const novo = ok(await db().from("graveno_eventos").insert({
    slug: await slugLivre(nome), nome, local_id: e.local_id, data: null, atracoes: e.atracoes, logo_url: e.logo_url,
    flyer_url: null, capa_url: null, cor_destaque: e.cor_destaque, publicado: false,
    aviso: "Cópia: troque o nome, a data e cole o link das fotos. Depois clique em Mostrar.",
  }).select("id").single());
  json(res, 200, { evento: await carregarEvento(novo.id), novo: true });
}

// ───────────── Cadastros ─────────────
function filtros(q) {
  const f = {
    evento: limpo(q.evento, 40) || null, local: limpo(q.local, 40) || null, origem: limpo(q.origem, 60) || null,
    de: /^\d{4}-\d{2}-\d{2}$/.test(q.de || "") ? `${q.de}T00:00:00-03:00` : null, ate: null,
    busca: limpo(q.busca, 60).replace(/[,()%*\\]/g, " ").trim() || null,
  };
  if (/^\d{4}-\d{2}-\d{2}$/.test(q.ate || "")) {
    const d = new Date(`${q.ate}T00:00:00-03:00`);
    d.setDate(d.getDate() + 1);
    f.ate = d.toISOString();
  }
  // Busca só com números: procura no telefone sem máscara
  if (f.busca && /^[\d\s.+-]+$/.test(f.busca)) f.busca = f.busca.replace(/\D/g, "");
  return f;
}

function aplicar(consultaDb, f) {
  let q = consultaDb;
  if (f.evento === "painel") q = q.is("evento_id", null);
  else if (f.evento) q = q.eq("evento_id", f.evento);
  if (f.local) q = q.eq("local_id", f.local);
  if (f.origem) q = q.eq("origem", f.origem);
  if (f.de) q = q.gte("criado_em", f.de);
  if (f.ate) q = q.lt("criado_em", f.ate);
  if (f.busca) q = q.or(`nome_completo.ilike.%${f.busca}%,telefone.ilike.%${f.busca}%`);
  return q;
}

const CAMPOS = "id,nome,sobrenome,telefone,email,evento_nome,local_nome,origem,utm_source,utm_medium,utm_campaign,utm_content,referrer,pagina_entrada,aparelho,criado_em";

async function listarCadastros(req, res) {
  const q = consulta(req), f = filtros(q);
  const pagina = Math.max(0, parseInt(q.pagina, 10) || 0), POR = 100;
  const [linhas, totais] = await Promise.all([
    aplicar(db().from("graveno_v_cadastros").select(CAMPOS), f).order("criado_em", { ascending: false }).range(pagina * POR, pagina * POR + POR - 1),
    db().rpc("graveno_cadastros_totais", { p_evento: f.evento, p_local: f.local, p_origem: f.origem, p_de: f.de, p_ate: f.ate, p_busca: f.busca }),
  ]);
  json(res, 200, { cadastros: ok(linhas), totais: ok(totais), pagina, por_pagina: POR });
}

async function todosCadastros(f) {
  const tudo = [];
  for (let i = 0; i < 200; i++) {
    const lote = ok(await aplicar(db().from("graveno_v_cadastros").select(CAMPOS), f).order("criado_em", { ascending: false }).order("id").range(i * 1000, i * 1000 + 999));
    tudo.push(...lote);
    if (lote.length < 1000) break;
  }
  return tudo;
}

function dataHoraBr(iso) {
  if (!iso) return "";
  return new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }).replace(",", "");
}

async function baixarCsv(req, res) {
  const q = consulta(req), linhas = await todosCadastros(filtros(q));
  let csv, nome;
  if (q.tipo === "telefones") {
    const unicos = [...new Set(linhas.map((l) => String(l.telefone || "").replace(/\D/g, "")).filter((t) => /^55\d{10,11}$/.test(t)))];
    csv = gerarCsv([{ titulo: "telefone", valor: (t) => t }], unicos);
    nome = "graveno-telefones";
  } else {
    csv = gerarCsv([
      { titulo: "Nome", valor: "nome" }, { titulo: "Sobrenome", valor: "sobrenome" }, { titulo: "WhatsApp", valor: "telefone" },
      { titulo: "E-mail", valor: "email" }, { titulo: "Evento", valor: (l) => l.evento_nome || "Painel geral" }, { titulo: "Local", valor: "local_nome" },
      { titulo: "Origem", valor: "origem" }, { titulo: "Data", valor: (l) => dataHoraBr(l.criado_em) },
      { titulo: "utm_source", valor: "utm_source" }, { titulo: "utm_medium", valor: "utm_medium" }, { titulo: "utm_campaign", valor: "utm_campaign" },
      { titulo: "utm_content", valor: "utm_content" }, { titulo: "Veio de", valor: "referrer" }, { titulo: "Página de entrada", valor: "pagina_entrada" },
      { titulo: "Aparelho", valor: "aparelho" },
    ], linhas);
    nome = "graveno-cadastros";
  }
  const hoje = new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
  res.statusCode = 200;
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="${nome}-${hoje}.csv"`);
  res.setHeader("Cache-Control", "no-store");
  res.end(csv);
}

async function importar(req, res) {
  const b = await corpo(req);
  if (!Array.isArray(b.linhas) || !b.linhas.length) throw erro(400, "Nenhuma linha para importar.");
  if (b.linhas.length > 2000) throw erro(400, "Envie no máximo 2.000 linhas por vez.");
  let eventoId = null;
  if (b.evento_id) {
    const e = ok(await db().from("graveno_eventos").select("id").eq("id", String(b.evento_id)).limit(1))[0];
    if (!e) throw erro(404, "Evento não encontrado.");
    eventoId = e.id;
  }
  json(res, 200, await importarCadastros(b.linhas, { eventoId, origem: b.origem || "importado" }));
}

async function qr(req, res) {
  const slug = String(consulta(req).slug || "");
  if (!/^[a-z0-9-]{1,90}$/.test(slug)) throw erro(400, "Evento inválido.");
  const png = await require("qrcode").toBuffer(`https://graveno.com.br/eventos/${slug}?utm_source=qrcode&utm_medium=impresso`, { width: 1200, margin: 2, errorCorrectionLevel: "M" });
  res.statusCode = 200;
  res.setHeader("Content-Type", "image/png");
  res.setHeader("Content-Disposition", `attachment; filename="qrcode-${slug}.png"`);
  res.setHeader("Cache-Control", "no-store");
  res.end(png);
}

// ───────────── Roteador ─────────────
module.exports = rota(async (req, res) => {
  const { acao } = consulta(req);
  const grava = req.method === "POST";
  if (grava && !mesmaOrigem(req)) throw erro(403, "Pedido recusado.");

  if (acao === "login" && grava) return login(req, res);
  if (acao === "sessao") return json(res, 200, { logado: adminLogado(req) });
  if (acao === "sair" && grava) { res.setHeader("Set-Cookie", cookieAdmin(req, "", 0)); return json(res, 200, { ok: true }); }

  if (!adminLogado(req)) throw erro(401, "Entre com a senha do admin.");

  if (!grava) {
    if (acao === "eventos") return listarEventos(res);
    if (acao === "cadastros") return listarCadastros(req, res);
    if (acao === "csv") return baixarCsv(req, res);
    if (acao === "qr") return qr(req, res);
  } else {
    if (acao === "salvar") return salvarEvento(req, res);
    if (acao === "capa") return trocarCapa(req, res);
    if (acao === "rebuscar") return rebuscarCapa(req, res);
    if (acao === "duplicar") return duplicar(req, res);
    if (acao === "importar") return importar(req, res);
    if (acao === "publicar") {
      const b = await corpo(req);
      ok(await db().from("graveno_eventos").update({ publicado: b.publicado === true }).eq("id", String(b.id || "")));
      return json(res, 200, { evento: await carregarEvento(b.id) });
    }
  }
  throw erro(404, "Ação desconhecida.");
});

