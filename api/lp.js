// /eventos/[slug]: landing page do evento, montada no servidor (título e imagem de compartilhamento próprios).
const { consulta } = require("./_lib/http");
const { db, ok, versoesCapa } = require("./_lib/db");
const { paginaEvento, paginaNaoEncontrada } = require("./_lib/lp-html");

function html(res, status, texto, cache) {
  res.statusCode = status;
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Cache-Control", cache);
  res.setHeader("X-Robots-Tag", "noindex, nofollow");
  res.end(texto);
}

module.exports = async (req, res) => {
  try {
    const slug = String(consulta(req).slug || "").toLowerCase();
    if (!/^[a-z0-9-]{1,90}$/.test(slug)) return html(res, 404, paginaNaoEncontrada(), "no-store");
    const lista = ok(await db().from("graveno_eventos")
      .select("slug,nome,data,atracoes,logo_url,flyer_url,capa_url,cor_destaque,qtd_fotos,locais:graveno_locais(nome,endereco)")
      .eq("slug", slug).eq("publicado", true).limit(1));
    if (!lista.length) return html(res, 404, paginaNaoEncontrada(), "no-store");
    const e = lista[0];
    const evento = { ...e, local_nome: e.locais && e.locais.nome, local_endereco: e.locais && e.locais.endereco };
    // Cache curto na borda: a página abre rápido e uma troca de capa aparece em até um minuto
    html(res, 200, paginaEvento(evento, versoesCapa(e.capa_url)), "public, max-age=0, s-maxage=60, stale-while-revalidate=300");
  } catch (e) {
    console.error("[lp]", e);
    html(res, 500, paginaNaoEncontrada(), "no-store");
  }
};
