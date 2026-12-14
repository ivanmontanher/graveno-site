// Graveno · painel admin de eventos. A senha é conferida no servidor; aqui não existe segredo nenhum.
(function () {
  "use strict";
  var SITE = "https://graveno.com.br";
  var estado = { eventos: [], locais: [], origens: [], editando: null, pagina: 0, imp: null };

  function $(id) { return document.getElementById(id); }
  function el(tag, classe, texto) { var n = document.createElement(tag); if (classe) n.className = classe; if (texto !== undefined && texto !== null) n.textContent = texto; return n; }
  function limpar(n) { n.textContent = ""; return n; }
  function mostrar(n, sim) { n.hidden = !sim; }

  var toastTimer;
  function avisar(msg) { var t = $("toast"); t.textContent = msg; t.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(function () { t.hidden = true; }, 2600); }

  function api(acao, dados, params) {
    var url = "/api/admin?acao=" + acao + (params ? "&" + params : "");
    var op = dados === undefined ? { credentials: "same-origin" } : { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify(dados) };
    return fetch(url, op).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) {
        if (r.status === 401 && acao !== "login") { telaLogin(); }
        if (!r.ok) throw new Error(j.erro || (r.status === 413 ? "Arquivo grande demais. Envie uma imagem menor." : "Não deu certo. Tente de novo."));
        return j;
      });
    });
  }

  function copiar(texto) {
    var feito = function () { avisar("Link copiado"); };
    if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(texto).then(feito, function () { prompt("Copie o link:", texto); });
    var t = el("textarea"); t.value = texto; document.body.appendChild(t); t.select();
    try { document.execCommand("copy"); feito(); } catch (e) { prompt("Copie o link:", texto); }
    t.remove();
  }

  function dataBr(d) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(d || ""); return m ? m[3] + "/" + m[2] + "/" + m[1] : ""; }
  function dataHora(iso) { return iso ? new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "2-digit", hour: "2-digit", minute: "2-digit" }) : ""; }
  function telefoneBr(t) { var d = String(t || "").replace(/\D/g, ""); var m = /^55(\d{2})(\d{4,5})(\d{4})$/.exec(d); return m ? "(" + m[1] + ") " + m[2] + "-" + m[3] : t || ""; }
  function linkLp(slug) { return SITE + "/eventos/" + slug; }

  // Reduz a imagem no navegador antes de enviar (foto de câmera tem 10 MB ou mais)
  function lerImagem(arquivo, lado, comTransparencia) {
    return new Promise(function (ok, falha) {
      if (!arquivo) return ok(null);
      var url = URL.createObjectURL(arquivo), img = new Image();
      img.onload = function () {
        var escala = Math.min(1, lado / Math.max(img.naturalWidth, img.naturalHeight));
        var c = document.createElement("canvas");
        c.width = Math.round(img.naturalWidth * escala); c.height = Math.round(img.naturalHeight * escala);
        c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        ok(comTransparencia ? c.toDataURL("image/png") : c.toDataURL("image/jpeg", 0.88));
      };
      img.onerror = function () { URL.revokeObjectURL(url); falha(new Error("Não consegui abrir essa imagem. Use JPG ou PNG.")); };
      img.src = url;
    });
  }

  // ───────── Login ─────────
  function telaLogin() { mostrar($("tela-painel"), false); mostrar($("tela-login"), true); }
  function telaPainel() { mostrar($("tela-login"), false); mostrar($("tela-painel"), true); carregarEventos(); }

  $("form-login").addEventListener("submit", function (ev) {
    ev.preventDefault();
    var f = ev.target, erro = $("login-erro"), b = f.querySelector("button");
    erro.hidden = true; b.disabled = true;
    api("login", { senha: f.senha.value }).then(function () { f.reset(); telaPainel(); })
      .catch(function (e) { erro.textContent = e.message; erro.hidden = false; })
      .then(function () { b.disabled = false; });
  });
  $("sair").addEventListener("click", function () { api("sair", {}).then(telaLogin, telaLogin); });

  // ───────── Abas ─────────
  document.querySelectorAll(".adm-abas button").forEach(function (b) {
    b.addEventListener("click", function () {
      document.querySelectorAll(".adm-abas button").forEach(function (o) { o.setAttribute("aria-selected", o === b ? "true" : "false"); });
      ["eventos", "cadastros", "importar"].forEach(function (a) { mostrar($("aba-" + a), a === b.dataset.aba); });
      if (b.dataset.aba === "cadastros") { estado.pagina = 0; carregarCadastros(); }
    });
  });

  // ───────── Eventos ─────────
  function carregarEventos() {
    return api("eventos").then(function (r) {
      estado.eventos = r.eventos; estado.locais = r.locais; estado.origens = r.origens;
      desenharEventos(); preencherSelecoes();
    }).catch(function (e) { if (!$("tela-painel").hidden) avisar(e.message); });
  }

  function botao(texto, classe, acao) { var b = el("button", "ev-botao ev-botao--pequeno " + (classe || "ev-botao--linha"), texto); b.type = "button"; b.addEventListener("click", acao); return b; }

  function desenharEventos() {
    var lista = limpar($("lista-eventos"));
    mostrar($("sem-eventos"), !estado.eventos.length);
    estado.eventos.forEach(function (e) {
      var card = el("article", "adm-evento" + (e.publicado ? "" : " adm-evento--oculto"));
      var foto = el("img", "adm-evento-foto"); foto.src = e.capa; foto.alt = ""; foto.loading = "lazy";
      card.appendChild(foto);
      var info = el("div");
      var nome = el("h2", "adm-evento-nome", e.nome);
      if (!e.publicado) nome.appendChild(el("span", "adm-etiqueta", "Oculto"));
      if (e.capa_padrao) nome.appendChild(el("span", "adm-etiqueta", "Capa padrão"));
      info.appendChild(nome);
      info.appendChild(el("p", "adm-evento-meta", [e.local, dataBr(e.data), e.qtd_fotos ? e.qtd_fotos + " fotos" : "", e.qtd_videos ? e.qtd_videos + " vídeos" : ""].filter(Boolean).join(" · ")));
      info.appendChild(el("p", "adm-evento-link", linkLp(e.slug)));
      var num = el("p", "adm-evento-numeros");
      var c1 = el("span"); c1.appendChild(el("b", "", String(e.cadastros))); c1.appendChild(document.createTextNode(" cadastros"));
      var c2 = el("span"); c2.appendChild(el("b", "", String(e.cliques))); c2.appendChild(document.createTextNode(" cliques nas fotos"));
      num.appendChild(c1); num.appendChild(c2); info.appendChild(num);
      card.appendChild(info);
      var acoes = el("div", "adm-evento-acoes");
      acoes.appendChild(botao("Copiar link", "", function () { copiar(linkLp(e.slug)); }));
      acoes.appendChild(botao("Editar", "ev-botao--linha", function () { abrirEvento(e); }));
      acoes.appendChild(botao("Stories", "ev-botao--linha", function () { abrirEvento(e); $("evento-stories").scrollIntoView({ block: "start" }); }));
      acoes.appendChild(botao(e.publicado ? "Ocultar" : "Mostrar", "ev-botao--linha", function () {
        api("publicar", { id: e.id, publicado: !e.publicado }).then(function () { avisar(e.publicado ? "Evento oculto" : "Evento no ar"); carregarEventos(); }).catch(function (x) { avisar(x.message); });
      }));
      acoes.appendChild(botao("Duplicar", "ev-botao--linha", function () {
        api("duplicar", { id: e.id }).then(function (r) { carregarEventos(); abrirEvento(r.evento); }).catch(function (x) { avisar(x.message); });
      }));
      card.appendChild(acoes);
      if (e.aviso) card.appendChild(el("p", "adm-alerta", e.aviso));
      lista.appendChild(card);
    });
  }

  function preencherSelecoes() {
    var dl = limpar($("locais"));
    estado.locais.forEach(function (l) { var o = el("option"); o.value = l.nome; dl.appendChild(o); });
    var f = $("filtros");
    function encher(sel, itens, primeiro) {
      var atual = sel.value; limpar(sel);
      var o0 = el("option", "", primeiro); o0.value = ""; sel.appendChild(o0);
      itens.forEach(function (i) { var o = el("option", "", i[1]); o.value = i[0]; sel.appendChild(o); });
      sel.value = atual;
    }
    var evs = estado.eventos.map(function (e) { return [e.id, e.nome]; });
    encher(f.evento, evs.concat([["painel", "Painel geral (sem evento)"]]), "Todos os eventos");
    encher(f.local, estado.locais.map(function (l) { return [l.id, l.nome]; }), "Todos os locais");
    encher(f.origem, estado.origens.map(function (o) { return [o, o]; }), "Todas as origens");
    encher($("imp-evento"), evs, "Nenhum evento (só a origem)");
  }

  // ───────── Formulário de evento ─────────
  var dlg = $("dialogo-evento"), form = $("form-evento");

  function linhaLink(l, primeiro) {
    var linha = el("div", "adm-link-linha");
    var r = el("input", "ev-entrada"); r.type = "text"; r.placeholder = "Nome do álbum (opcional)"; r.maxLength = 60; r.value = (l && l.rotulo) || ""; r.dataset.campo = "rotulo"; r.setAttribute("aria-label", "Nome do álbum");
    var u = el("input", "ev-entrada"); u.type = "url"; u.placeholder = primeiro ? "Cole o link da pasta do Drive *" : "Cole o link"; u.value = (l && l.url) || ""; u.dataset.campo = "url"; u.inputMode = "url"; u.setAttribute("aria-label", "Link das fotos");
    if (primeiro) { r.hidden = true; }
    linha.appendChild(r); linha.appendChild(u);
    return linha;
  }
  function mostrarRotulos() {
    var linhas = $("links").children, varias = linhas.length > 1;
    for (var i = 0; i < linhas.length; i++) linhas[i].firstChild.hidden = !varias;
  }
  $("mais-link").addEventListener("click", function () { $("links").appendChild(linhaLink(null, false)); mostrarRotulos(); });

  function desenharCapas(e) {
    var caixa = limpar($("capas"));
    e.alternativas.forEach(function (a) {
      var b = el("button"); b.type = "button"; b.setAttribute("aria-pressed", a.url === e.capa_url ? "true" : "false");
      var i = el("img"); i.src = a.mini; i.alt = "Usar esta foto como capa"; i.loading = "lazy"; b.appendChild(i);
      b.addEventListener("click", function () {
        api("capa", { id: e.id, url: a.url }).then(function (r) { avisar("Capa trocada"); atualizarEditando(r.evento); }).catch(function (x) { avisar(x.message); });
      });
      caixa.appendChild(b);
    });
    mostrar(caixa, e.alternativas.length > 0);
  }

  // ───────── Stories de divulgação ─────────
  // Desenhados aqui no navegador. A foto escolhida vale só para o story e não muda a capa da LP.
  var story = { eventoId: null, fotoUrl: null, foto: null, logoEvento: null, logoUrl: null, logoGraveno: null, vez: 0 };
  // Logo escolhido no formulário e ainda não salvo: { img, url } de um arquivo novo, ou tirar = true
  var logoNovo = { img: null, url: null, tirar: false };

  // O logo que vale agora: o arquivo recém-escolhido, nenhum (se mandou tirar) ou o já salvo
  function logoDaVez() {
    if (logoNovo.img) return logoNovo.img;
    if (logoNovo.tirar) return null;
    return story.logoEvento;
  }

  function mostrarLogo() {
    var e = estado.editando, caixa = limpar($("logo-previa"));
    var src = logoNovo.url || (!logoNovo.tirar && e && e.logo) || "";
    if (src) { var i = el("img"); i.src = src; i.alt = ""; caixa.appendChild(i); }
    else caixa.appendChild(el("span", null, "Sem logo: vai o nome"));
    mostrar($("logo-tirar"), Boolean(src));
  }

  function zerarLogoNovo() {
    if (logoNovo.url) URL.revokeObjectURL(logoNovo.url);
    logoNovo = { img: null, url: null, tirar: false };
    form.logo.value = "";
  }

  function carregarImg(url) {
    return new Promise(function (ok) {
      if (!url) return ok(null);
      var i = new Image();
      if (/^https?:/.test(url)) { i.crossOrigin = "anonymous"; url += (url.indexOf("?") < 0 ? "?" : "&") + "story=1"; }
      i.onload = function () { ok(i); }; i.onerror = function () { ok(null); };
      i.src = url;
    });
  }

  function pintarStories() {
    var e = estado.editando; if (!e || !window.GravenoStories) return;
    var dados = { nome: form.nome.value.trim() || e.nome, cor: form.usar_cor.checked ? form.cor.value : "", foto: story.foto, logoEvento: logoDaVez(), logoGraveno: story.logoGraveno, pos: Number($("story-pos").value) / 100 };
    GravenoStories.desenhar($("story-1"), 1, dados);
    GravenoStories.desenhar($("story-2"), 2, dados);
  }

  function fotoDoStory(url, imgPronta) {
    var vez = ++story.vez;
    story.fotoUrl = url;
    Array.prototype.forEach.call($("story-fotos").children, function (b) { b.setAttribute("aria-pressed", b.dataset.url === url ? "true" : "false"); });
    return (imgPronta ? Promise.resolve(imgPronta) : carregarImg(url)).then(function (img) {
      if (vez !== story.vez) return;
      story.foto = img;
      // Foto em pé: começa mostrando a parte de cima, onde costuma estar o rosto
      $("story-pos").value = img && img.naturalHeight > img.naturalWidth ? 25 : 50;
      pintarStories();
    });
  }

  function prepararStories(e) {
    mostrar($("evento-stories"), true);
    var fotos = e.alternativas.length ? e.alternativas : [{ url: e.capa_url || "/ev/capa-padrao-d.webp", mini: e.capa }];
    var caixa = limpar($("story-fotos"));
    fotos.forEach(function (a) {
      var b = el("button"); b.type = "button"; b.dataset.url = a.url;
      var i = el("img"); i.src = a.mini; i.alt = "Usar esta foto no story"; i.loading = "lazy"; b.appendChild(i);
      b.addEventListener("click", function () { fotoDoStory(a.url); });
      caixa.appendChild(b);
    });
    var mesmo = story.eventoId === e.id;
    story.eventoId = e.id;
    var esperas = [GravenoStories.fontesProntas()];
    if (!story.logoGraveno) esperas.push(carregarImg("/ev/graveno-branco.png?v=3").then(function (i) { story.logoGraveno = i; }));
    if (!mesmo || story.logoUrl !== e.logo) { story.logoUrl = e.logo; story.logoEvento = null; esperas.push(carregarImg(e.logo).then(function (i) { if (story.logoUrl === e.logo) story.logoEvento = i; })); }
    Promise.all(esperas).then(function () {
      if (story.eventoId !== e.id) return;
      // Mesmo evento: mantém a foto que já estava escolhida. Evento novo: começa pela capa.
      if (mesmo && story.foto) { fotoDoStory(story.fotoUrl, story.foto); return; }
      var inicial = fotos.filter(function (a) { return a.url === e.capa_url; })[0] || fotos[0];
      fotoDoStory(inicial.url);
    });
  }

  $("story-pos").addEventListener("input", pintarStories);
  form.nome.addEventListener("input", pintarStories);
  form.logo.addEventListener("change", function () {
    var arq = form.logo.files[0]; if (!arq) return;
    var url = URL.createObjectURL(arq), img = new Image();
    img.onload = function () {
      if (logoNovo.url) URL.revokeObjectURL(logoNovo.url);
      logoNovo = { img: img, url: url, tirar: false };
      mostrarLogo(); pintarStories();
      avisar(estado.editando ? "Logo escolhido. Clique em Salvar para ir para a página." : "Logo escolhido");
    };
    img.onerror = function () { URL.revokeObjectURL(url); form.logo.value = ""; avisar("Não consegui abrir essa imagem. Use PNG ou JPG."); };
    img.src = url;
  });
  $("logo-tirar").addEventListener("click", function () {
    var tinha = Boolean(estado.editando && estado.editando.logo);
    zerarLogoNovo();
    logoNovo.tirar = tinha;
    mostrarLogo(); pintarStories();
    if (tinha) avisar("Clique em Salvar para voltar a mostrar o nome");
  });
  $("story-arquivo").addEventListener("change", function (ev) {
    var arq = ev.target.files[0]; if (!arq) return;
    var url = URL.createObjectURL(arq), img = new Image();
    img.onload = function () { fotoDoStory("arquivo:" + arq.name, img); };
    img.onerror = function () { avisar("Não consegui abrir essa imagem. Use JPG ou PNG."); };
    img.src = url; ev.target.value = "";
  });
  document.querySelectorAll("[data-story]").forEach(function (b) {
    b.addEventListener("click", function () {
      var e = estado.editando; if (!e) return;
      try {
        $("story-" + b.dataset.story).toBlob(function (blob) {
          if (!blob) return avisar("Não consegui gerar a imagem. Tente outra foto.");
          var a = el("a"); a.href = URL.createObjectURL(blob); a.download = "story-" + b.dataset.story + "-" + e.slug + ".jpg";
          document.body.appendChild(a); a.click(); a.remove();
          setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
          avisar("Story baixado");
        }, "image/jpeg", 0.95);
      } catch (x) { avisar("Não consegui gerar a imagem. Use uma foto do computador."); }
    });
  });

  function atualizarEditando(e) {
    estado.editando = e;
    desenharCapas(e);
    prepararStories(e);
    var aviso = $("evento-aviso"); aviso.textContent = e.aviso || ""; mostrar(aviso, Boolean(e.aviso));
    mostrarLogo();
    $("flyer-atual").textContent = e.flyer ? "Já tem flyer. Escolha outro arquivo para trocar." : "";
    carregarEventos();
  }

  function mostrarPronto(e) {
    var url = linkLp(e.slug);
    $("pronto-link").textContent = url;
    $("pronto-copiar").onclick = function () { copiar(url); };
    $("pronto-abrir").href = "/eventos/" + e.slug;
    $("pronto-qr").href = "/api/admin?acao=qr&slug=" + e.slug;
    mostrar($("evento-pronto"), true);
  }

  function abrirEvento(e) {
    form.reset();
    zerarLogoNovo();
    estado.editando = e || null;
    $("evento-titulo").textContent = e ? "Editar evento" : "Novo evento";
    $("evento-salvar").textContent = e ? "Salvar" : "Salvar e criar a LP";
    mostrar($("evento-erro"), false); mostrar($("evento-espera"), false);
    mostrar($("evento-pronto"), false); mostrar($("evento-capa"), Boolean(e)); mostrar($("evento-stories"), false);
    var links = limpar($("links"));
    (e && e.links.length ? e.links : [null]).forEach(function (l, i) { links.appendChild(linhaLink(l, i === 0)); });
    mostrarRotulos();
    if (e) {
      form.nome.value = e.nome; form.local.value = e.local; form.data.value = e.data || ""; form.atracoes.value = e.atracoes;
      form.usar_cor.checked = Boolean(e.cor_destaque); if (e.cor_destaque) form.cor.value = e.cor_destaque;
      atualizarEditando(e); mostrarPronto(e);
    } else {
      mostrar($("evento-aviso"), false); $("flyer-atual").textContent = ""; mostrarLogo();
    }
    if (!dlg.open) dlg.showModal();
    dlg.scrollTop = 0;
    if (!e) form.nome.focus();
  }
  $("novo-evento").addEventListener("click", function () { abrirEvento(null); });
  dlg.querySelector("[data-fechar]").addEventListener("click", function () { dlg.close(); });

  form.addEventListener("submit", function (ev) {
    ev.preventDefault();
    var erro = $("evento-erro"), b = $("evento-salvar"), rotulo = b.textContent, novo = !estado.editando;
    erro.hidden = true;
    var links = [];
    Array.prototype.forEach.call($("links").children, function (linha) {
      var u = linha.querySelector("[data-campo=url]").value.trim();
      if (u) links.push({ rotulo: linha.querySelector("[data-campo=rotulo]").value.trim(), url: u });
    });
    function falhar(msg) { erro.textContent = msg; erro.hidden = false; erro.scrollIntoView({ block: "center" }); }
    if (form.nome.value.trim().length < 2) return falhar("Dê um nome ao evento.");
    if (!links.length) return falhar("Cole o link das fotos.");
    b.disabled = true; b.textContent = "Salvando..."; mostrar($("evento-espera"), novo);
    Promise.all([lerImagem(form.logo.files[0], 1200, true), lerImagem(form.flyer.files[0], 1600, false)]).then(function (imgs) {
      return api("salvar", {
        id: estado.editando ? estado.editando.id : null, nome: form.nome.value, local: form.local.value, data: form.data.value,
        atracoes: form.atracoes.value, cor_destaque: form.usar_cor.checked ? form.cor.value : "", links: links, logo: imgs[0], flyer: imgs[1],
        remover_logo: logoNovo.tirar && !imgs[0],
      });
    }).then(function (r) {
      avisar(novo ? "LP criada" : "Evento salvo");
      zerarLogoNovo(); form.flyer.value = "";
      $("evento-titulo").textContent = "Editar evento"; $("evento-salvar").textContent = "Salvar";
      mostrar($("evento-capa"), true);
      atualizarEditando(r.evento); mostrarPronto(r.evento);
      dlg.scrollTop = 0;
    }).catch(function (e) { falhar(e.message); b.textContent = rotulo; })
      .then(function () { b.disabled = false; if (estado.editando) b.textContent = "Salvar"; mostrar($("evento-espera"), false); });
  });

  $("capa-arquivo").addEventListener("change", function (ev) {
    var arq = ev.target.files[0]; if (!arq || !estado.editando) return;
    avisar("Enviando a capa...");
    lerImagem(arq, 2400, false).then(function (img) { return api("capa", { id: estado.editando.id, imagem: img }); })
      .then(function (r) { avisar("Capa trocada"); atualizarEditando(r.evento); })
      .catch(function (e) { avisar(e.message); }).then(function () { ev.target.value = ""; });
  });
  $("capa-rebuscar").addEventListener("click", function (ev) {
    if (!estado.editando) return;
    var b = ev.currentTarget; b.disabled = true; avisar("Buscando no Drive. Pode levar até um minuto.");
    api("rebuscar", { id: estado.editando.id }).then(function (r) { avisar(r.evento.aviso ? "Veja o aviso" : "Capa atualizada"); atualizarEditando(r.evento); })
      .catch(function (e) { avisar(e.message); }).then(function () { b.disabled = false; });
  });

  // ───────── Cadastros ─────────
  function paramsFiltro() {
    var f = $("filtros"), p = new URLSearchParams();
    ["busca", "evento", "local", "origem", "de", "ate"].forEach(function (c) { if (f[c].value) p.set(c, f[c].value.trim()); });
    return p;
  }
  function lista(titulo, itens) {
    var c = el("div", "adm-total"); c.appendChild(el("h3", "", titulo));
    var ul = el("ul");
    itens.forEach(function (i) { var li = el("li"); li.appendChild(el("span", "", i.nome)); li.appendChild(el("b", "", String(i.total))); ul.appendChild(li); });
    if (!itens.length) ul.appendChild(el("li", "", "Nada ainda"));
    c.appendChild(ul); return c;
  }
  function carregarCadastros() {
    var p = paramsFiltro();
    $("csv-tudo").href = "/api/admin?acao=csv&" + p.toString();
    $("csv-telefones").href = "/api/admin?acao=csv&tipo=telefones&" + p.toString();
    p.set("pagina", estado.pagina);
    api("cadastros", undefined, p.toString()).then(function (r) {
      var tot = limpar($("totais"));
      var c = el("div", "adm-total"); c.appendChild(el("h3", "", "Total")); c.appendChild(el("p", "adm-total-num", String(r.totais.total))); tot.appendChild(c);
      tot.appendChild(lista("Por evento", r.totais.por_evento)); tot.appendChild(lista("Por origem", r.totais.por_origem));
      var corpo = limpar($("linhas-cadastros"));
      r.cadastros.forEach(function (l) {
        var tr = el("tr");
        [l.nome, l.sobrenome, telefoneBr(l.telefone), l.email, l.evento_nome || "Painel geral", l.origem + (l.utm_source ? " · " + l.utm_source : ""), dataHora(l.criado_em)]
          .forEach(function (v) { tr.appendChild(el("td", "", v || "")); });
        corpo.appendChild(tr);
      });
      if (!r.cadastros.length) { var tr = el("tr"), td = el("td", "", "Nenhum cadastro com esses filtros."); td.colSpan = 7; tr.appendChild(td); corpo.appendChild(tr); }
      var paginas = Math.max(1, Math.ceil(r.totais.total / r.por_pagina));
      $("pag-info").textContent = "Página " + (estado.pagina + 1) + " de " + paginas;
      $("pag-anterior").disabled = estado.pagina <= 0; $("pag-proxima").disabled = estado.pagina + 1 >= paginas;
    }).catch(function (e) { avisar(e.message); });
  }
  var espera;
  function refiltrar() { clearTimeout(espera); espera = setTimeout(function () { estado.pagina = 0; carregarCadastros(); }, 300); }
  $("filtros").addEventListener("input", refiltrar);
  $("filtros").addEventListener("reset", function () { setTimeout(refiltrar, 0); });
  $("filtros").addEventListener("submit", function (e) { e.preventDefault(); refiltrar(); });
  $("pag-anterior").addEventListener("click", function () { estado.pagina--; carregarCadastros(); });
  $("pag-proxima").addEventListener("click", function () { estado.pagina++; carregarCadastros(); });

  // ───────── Importar ─────────
  function lerCsv(t) {
    if (t.charCodeAt(0) === 0xfeff) t = t.slice(1);
    var prim = t.split(/\r?\n/, 1)[0] || "", sep = (prim.match(/;/g) || []).length > (prim.match(/,/g) || []).length ? ";" : ",";
    var linhas = [], linha = [], campo = "", aspas = false;
    for (var i = 0; i < t.length; i++) {
      var c = t[i];
      if (aspas) { if (c === '"') { if (t[i + 1] === '"') { campo += '"'; i++; } else aspas = false; } else campo += c; }
      else if (c === '"' && campo === "") aspas = true;
      else if (c === sep) { linha.push(campo); campo = ""; }
      else if (c === "\n" || c === "\r") { if (c === "\r" && t[i + 1] === "\n") i++; linha.push(campo); campo = ""; if (linha.length > 1 || linha[0] !== "") linhas.push(linha); linha = []; }
      else campo += c;
    }
    if (campo !== "" || linha.length) { linha.push(campo); if (linha.length > 1 || linha[0] !== "") linhas.push(linha); }
    return linhas;
  }
  var CAMPOS = [["nome", "Nome", /^(nome|name|primeiro)/i], ["sobrenome", "Sobrenome", /sobrenome|last/i], ["email", "E-mail", /mail/i], ["telefone", "WhatsApp", /fone|whats|celular|phone/i], ["data", "Data do cadastro", /data|date|criado/i]];

  function linhasMapeadas() {
    var imp = estado.imp, mapa = {};
    CAMPOS.forEach(function (c) { mapa[c[0]] = $("imp-col-" + c[0]).value; });
    return imp.linhas.map(function (l, i) {
      var o = { linha: i + 2 };
      CAMPOS.forEach(function (c) { o[c[0]] = mapa[c[0]] === "" ? "" : (l[Number(mapa[c[0]])] || "").trim(); });
      return o;
    });
  }
  function desenharPrevia() {
    var corpo = limpar($("imp-previa"));
    linhasMapeadas().slice(0, 6).forEach(function (l) {
      var tr = el("tr"); [l.nome, l.sobrenome, l.email, l.telefone, l.data].forEach(function (v) { tr.appendChild(el("td", "", v)); }); corpo.appendChild(tr);
    });
    $("imp-conta").textContent = estado.imp.linhas.length + " linhas no arquivo. A prévia mostra as 6 primeiras.";
  }
  $("imp-arquivo").addEventListener("change", function (ev) {
    var arq = ev.target.files[0]; if (!arq) return;
    arq.text().then(function (texto) {
      var m = lerCsv(texto);
      if (m.length < 2) { avisar("Esse arquivo não tem linhas para importar."); return; }
      estado.imp = { cabecalho: m[0], linhas: m.slice(1) };
      var mapa = limpar($("imp-mapa"));
      CAMPOS.forEach(function (c) {
        var lab = el("label", "ev-campo"); lab.appendChild(el("span", "", c[1]));
        var sel = el("select"); sel.id = "imp-col-" + c[0];
        var o0 = el("option", "", "Não tem"); o0.value = ""; sel.appendChild(o0);
        m[0].forEach(function (h, i) { var o = el("option", "", h || "Coluna " + (i + 1)); o.value = String(i); sel.appendChild(o); });
        var achou = -1;
        m[0].forEach(function (h, i) { if (achou < 0 && c[2].test(h) && !(c[0] === "nome" && /sobrenome/i.test(h))) achou = i; });
        sel.value = achou >= 0 ? String(achou) : "";
        sel.addEventListener("change", desenharPrevia);
        lab.appendChild(sel); mapa.appendChild(lab);
      });
      $("imp-resultado").textContent = ""; mostrar($("imp-erro"), false); mostrar($("imp-etapas"), true);
      desenharPrevia();
    });
  });
  $("imp-gravar").addEventListener("click", function (ev) {
    if (!estado.imp) { avisar("Escolha o arquivo de novo."); return; }
    var b = ev.currentTarget, erro = $("imp-erro"), todas = linhasMapeadas();
    var evento = $("imp-evento").value, origem = $("imp-origem").value.trim() || "importado";
    if (!confirm("Gravar " + todas.length + " contatos com a origem \"" + origem + "\"?")) return;
    erro.hidden = true; b.disabled = true;
    var gravados = 0, rejeitados = [], i = 0;
    function proximo() {
      if (i >= todas.length) return Promise.resolve();
      var lote = todas.slice(i, i + 1000); i += 1000;
      $("imp-resultado").textContent = "Gravando... " + Math.min(i, todas.length) + " de " + todas.length;
      return api("importar", { linhas: lote, evento_id: evento || null, origem: origem }).then(function (r) { gravados += r.gravados; rejeitados = rejeitados.concat(r.rejeitados); return proximo(); });
    }
    proximo().then(function () {
      var motivos = {};
      rejeitados.forEach(function (r) { motivos[r.motivo] = (motivos[r.motivo] || 0) + 1; });
      var txt = gravados + " contatos gravados. " + rejeitados.length + " rejeitados" + (rejeitados.length ? " (" + Object.keys(motivos).map(function (k) { return motivos[k] + " " + k; }).join(", ") + ")" : "") + ".";
      $("imp-resultado").textContent = txt; avisar("Importação concluída");
      $("imp-arquivo").value = ""; estado.imp = null; carregarEventos();
    }).catch(function (e) { erro.textContent = e.message + " Já foram gravados " + gravados + " contatos antes do erro."; erro.hidden = false; })
      .then(function () { b.disabled = false; });
  });

  // ───────── Início ─────────
  api("sessao").then(function (r) { if (r.logado) telaPainel(); else telaLogin(); }).catch(telaLogin);
})();
