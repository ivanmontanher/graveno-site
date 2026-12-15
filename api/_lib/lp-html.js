// Monta o HTML da landing page de um evento. Função pura: recebe os dados públicos e devolve texto.
// Nunca recebe os links das fotos: eles só chegam ao navegador pela API, depois do cadastro.
const { esc, seloData, dataLonga, milhar, corValida, corTexto } = require("./util");

const V = "3"; // versão dos arquivos estáticos (muda para furar o cache)
const WHATS = "5519993163220";
const SITE = "https://graveno.com.br";

function wa(mensagem) {
  return `https://wa.me/${WHATS}?text=${encodeURIComponent(mensagem)}`;
}

function cabecalho({ titulo, descricao, url, imagem, cor, indexar }) {
  const estiloCor = cor ? `<style>:root{--acao:${cor};--acao-texto:${corTexto(cor)}}</style>` : "";
  return `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(titulo)}</title>
<meta name="description" content="${esc(descricao)}">
<meta name="robots" content="${indexar ? "index, follow" : "noindex, nofollow"}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Graveno">
<meta property="og:locale" content="pt_BR">
<meta property="og:url" content="${esc(url)}">
<meta property="og:title" content="${esc(titulo)}">
<meta property="og:description" content="${esc(descricao)}">
<meta property="og:image" content="${esc(imagem)}">
<meta property="og:image:secure_url" content="${esc(imagem)}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(titulo)}">
<meta name="twitter:description" content="${esc(descricao)}">
<meta name="twitter:image" content="${esc(imagem)}">
<meta name="theme-color" content="#0E0D0B">
<link rel="canonical" href="${esc(url)}">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="preload" href="/ev/fontes/MontserratAlternates-800.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/ev/eventos.css?v=${V}">
${estiloCor}
</head>`;
}

function formulario(botao) {
  return `<form class="ev-form" id="form-cadastro" novalidate>
  <div class="ev-dupla">
    <label class="ev-campo"><span>Nome</span><input name="nome" type="text" autocomplete="given-name" autocapitalize="words" required maxlength="80"></label>
    <label class="ev-campo"><span>Sobrenome</span><input name="sobrenome" type="text" autocomplete="family-name" autocapitalize="words" required maxlength="120"></label>
  </div>
  <label class="ev-campo"><span>E-mail</span><input name="email" type="email" autocomplete="email" inputmode="email" autocapitalize="off" required maxlength="160"></label>
  <label class="ev-campo"><span>WhatsApp com DDD</span><input name="telefone" type="tel" autocomplete="tel-national" inputmode="numeric" placeholder="(19) 99999-9999" required maxlength="20"></label>
  <p class="ev-aviso">Confira o número. É por ele que a gente fala com você.</p>
  <label class="ev-isca" aria-hidden="true">Site<input name="site" type="text" tabindex="-1" autocomplete="off"></label>
  <label class="ev-check"><input name="consentimento" type="checkbox" required><span>Concordo em receber contato do local do evento e da Graveno, conforme a LGPD.</span></label>
  <p class="ev-erro" id="form-erro" role="alert" hidden></p>
  <button class="ev-botao ev-botao--cheio" type="submit">${esc(botao)}</button>
  <p class="ev-legal">Seus dados são usados apenas para contato do local e da Graveno.</p>
</form>`;
}

const LOGO = `<img src="/ev/graveno-branco.png?v=${V}" alt="Graveno" width="900" height="177">`;

// Apresentação da Graveno: aparece em toda LP e no painel geral.
function blocoGraveno(origem) {
  return `<section class="ev-secao ev-graveno">
  <div class="ev-miolo">
    <a class="ev-graveno-logo" href="${SITE}" aria-label="Graveno, ir para o site">${LOGO}</a>
    <p class="ev-rotulo">Foto, vídeo e drone</p>
    <h2 class="ev-titulo ev-titulo--grande">Cobertura completa para o seu evento</h2>
    <p class="ev-texto">Show, torneio, inauguração, festa de fim de ano. Não tem segunda tomada. A Graveno chega antes e fica até o último take.</p>
    <ul class="ev-pilares">
      <li><b>01</b><h3>Foto e vídeo</h3><p>Equipe no local do começo ao fim, com câmera e áudio.</p></li>
      <li><b>02</b><h3>Drone</h3><p>O plano aéreo que a maioria das equipes não consegue fazer.</p></li>
      <li><b>03</b><h3>Página de fotos</h3><p>Seu evento ganha uma página como esta, pronta para divulgar.</p></li>
    </ul>
    <div class="ev-acoes">
      <a class="ev-botao" href="${esc(wa(`Oi! Quero a Graveno no meu evento. Origem: ${origem}.`))}" target="_blank" rel="noopener">Quero a Graveno no meu evento</a>
      <a class="ev-botao ev-botao--linha" href="${SITE}">Conhecer a Graveno</a>
    </div>
    <p class="ev-graveno-insta"><a href="https://instagram.com/gravenobr" target="_blank" rel="noopener">@gravenobr</a> no Instagram e no <a href="https://www.youtube.com/@gravenobr/videos" target="_blank" rel="noopener">YouTube</a></p>
  </div>
</section>`;
}

function rodape(extra) {
  return `<footer class="ev-rodape">
  <a class="ev-rodape-logo" href="${SITE}" aria-label="Graveno, ir para o site">${LOGO}</a>
  <p>Fotos oficiais por Graveno</p>
  <p class="ev-rodape-links"><a href="${SITE}">graveno.com.br</a>${extra || ""}<a href="${esc(wa("Oi! Quero falar com a equipe da Graveno."))}" target="_blank" rel="noopener">WhatsApp</a></p>
</footer>`;
}

function blocoContato(mensagem) {
  return `<section class="ev-secao ev-contato">
  <div class="ev-miolo">
    <p class="ev-rotulo">Fale com o time</p>
    <h2 class="ev-titulo">Precisa de ajuda com suas fotos?</h2>
    <p class="ev-texto">Não achou sua foto ou o link não abriu? Chama a gente no WhatsApp.</p>
    <div class="ev-acoes"><a class="ev-botao ev-botao--linha" href="${esc(wa(mensagem))}" target="_blank" rel="noopener">Chamar no WhatsApp</a></div>
  </div>
</section>`;
}

// evento: { slug, nome, data, atracoes, logo_url, flyer_url, cor_destaque, qtd_fotos }
// O local do evento não aparece na página: a Graveno cobre eventos de vários lugares.
// capa: { d, m, og } vindos de versoesCapa()
function paginaEvento(evento, capa) {
  const nome = evento.nome;
  const selo = seloData(evento.data);
  const longa = dataLonga(evento.data);
  const atracoes = (evento.atracoes || "").trim();
  const cor = corValida(evento.cor_destaque);
  const fotos = Number(evento.qtd_fotos) > 0 ? `${milhar(evento.qtd_fotos)} fotos disponíveis` : "";
  const url = `${SITE}/eventos/${evento.slug}`;
  const titulo = `Fotos de ${nome} | Graveno`;
  const descricao = [`Receba as fotos oficiais de ${nome}`, longa ? `em ${longa}` : ""].filter(Boolean).join(", ") + ". Cobertura Graveno.";
  const ogImagem = /^https?:/.test(capa.og) ? capa.og : SITE + capa.og;

  const marca = evento.logo_url
    ? `<h1 class="ev-logo"><img src="${esc(evento.logo_url)}" alt="${esc(nome)}" width="520" height="300"></h1>`
    : `<h1 class="ev-nome">${esc(nome)}</h1>`;

  return `${cabecalho({ titulo, descricao, url, imagem: ogImagem, cor, indexar: false })}
<body class="ev" data-pagina="lp" data-slug="${esc(evento.slug)}">
<header class="ev-topo">
  <picture class="ev-fundo">
    <source media="(max-width: 700px)" srcset="${esc(capa.m)}">
    <img src="${esc(capa.d)}" alt="" fetchpriority="high" decoding="async">
  </picture>
  <p class="ev-por"><span>Fotos oficiais por</span><a href="${SITE}" aria-label="Graveno, ir para o site">${LOGO}</a></p>
  <div class="ev-topo-conteudo">
    ${selo ? `<p class="ev-selo">${esc(selo)}</p>` : ""}
    ${marca}
    ${atracoes ? `<p class="ev-linha">${esc(atracoes)}</p>` : ""}
    <a class="ev-botao ev-desce" href="#fotos">Quero minhas fotos</a>
  </div>
</header>

<main>
<section class="ev-secao ev-fotos" id="fotos">
  <div class="ev-miolo ev-miolo--estreito">
    <div id="bloco-cadastro">
      <p class="ev-rotulo">Fotos oficiais</p>
      <h2 class="ev-titulo">Receba suas fotos</h2>
      ${fotos ? `<p class="ev-conta">${esc(fotos)}</p>` : ""}
      ${formulario("QUERO MINHAS FOTOS")}
    </div>
    <div id="bloco-liberado" hidden>
      <p class="ev-rotulo">Fotos oficiais</p>
      <h2 class="ev-titulo">Suas fotos estão liberadas</h2>
      ${fotos ? `<p class="ev-conta">${esc(fotos)}</p>` : ""}
      <div class="ev-links" id="links-fotos"></div>
      <p class="ev-legal">O álbum abre em outra aba. Marca a gente nas suas postagens: @gravenobr</p>
    </div>
  </div>
</section>

${evento.flyer_url ? `<section class="ev-secao ev-flyer">
  <div class="ev-miolo ev-miolo--estreito"><img src="${esc(evento.flyer_url)}" alt="Flyer de ${esc(nome)}" loading="lazy" decoding="async"></div>
</section>` : ""}

${blocoGraveno("lp_" + evento.slug)}
${blocoContato(`Oi! Preciso de ajuda com as fotos do evento ${nome}.`)}
</main>

${rodape(`<a href="/eventos">Todos os eventos</a>`)}
<script src="/ev/eventos.js?v=${V}" defer></script>
</body>
</html>`;
}

function paginaNaoEncontrada() {
  return `${cabecalho({ titulo: "Evento não encontrado | Graveno", descricao: "Esse evento não está disponível.", url: `${SITE}/eventos`, imagem: `${SITE}/assets/og/graveno-og.jpg`, indexar: false })}
<body class="ev">
<main class="ev-vazio">
  <div class="ev-miolo ev-miolo--estreito">
    <p class="ev-rotulo">Graveno</p>
    <h1 class="ev-titulo">Evento não encontrado</h1>
    <p class="ev-texto">O link pode estar errado ou o evento saiu do ar.</p>
    <div class="ev-acoes">
      <a class="ev-botao" href="/eventos">Ver todos os eventos</a>
      <a class="ev-botao ev-botao--linha" href="${esc(wa("Oi, não encontrei meu evento na página de fotos da Graveno."))}" target="_blank" rel="noopener">Falar com a equipe</a>
    </div>
  </div>
</main>
</body>
</html>`;
}

module.exports = { paginaEvento, paginaNaoEncontrada, formulario, blocoGraveno, rodape, wa, V };
