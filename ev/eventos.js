// Graveno · fotos de eventos (LP de cada evento e painel geral).
// O acesso vale só para esta visita: fica no sessionStorage e some ao fechar a aba.
(function () {
  "use strict";
  var CHAVE = "graveno_fotos", CHAVE_ENTRADA = "graveno_entrada";
  var pagina = document.body.dataset.pagina, slug = document.body.dataset.slug || "";
  var MESES = ["JAN", "FEV", "MAR", "ABR", "MAI", "JUN", "JUL", "AGO", "SET", "OUT", "NOV", "DEZ"];

  function $(id) { return document.getElementById(id); }
  function ler(chave) { try { return JSON.parse(sessionStorage.getItem(chave) || "null"); } catch (e) { return null; } }
  function gravar(chave, v) { try { sessionStorage.setItem(chave, JSON.stringify(v)); } catch (e) {} }
  function el(tag, classe, texto) { var n = document.createElement(tag); if (classe) n.className = classe; if (texto) n.textContent = texto; return n; }

  // Origem: guarda só a primeira página da visita, com UTMs e de onde a pessoa veio
  var entrada = ler(CHAVE_ENTRADA);
  if (!entrada) {
    var p = new URLSearchParams(location.search);
    entrada = {
      utm_source: p.get("utm_source") || "", utm_medium: p.get("utm_medium") || "", utm_campaign: p.get("utm_campaign") || "",
      utm_content: p.get("utm_content") || "", referrer: document.referrer || "", pagina_entrada: location.pathname + location.search,
    };
    gravar(CHAVE_ENTRADA, entrada);
  }

  function api(acao, dados) {
    return fetch("/api/publico?acao=" + acao, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(dados) })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) { var e = new Error(j.erro || "Não deu certo. Tente de novo."); e.status = r.status; throw e; } return j; }); });
  }

  // Máscara leve do WhatsApp: (19) 99999-9999
  function mascarar(v) {
    var d = v.replace(/\D/g, "");
    if (d.length > 11 && d.indexOf("55") === 0) d = d.slice(2);
    d = d.slice(0, 11);
    if (d.length < 3) return d.length ? "(" + d : "";
    if (d.length < 7) return "(" + d.slice(0, 2) + ") " + d.slice(2);
    if (d.length < 11) return "(" + d.slice(0, 2) + ") " + d.slice(2, 6) + "-" + d.slice(6);
    return "(" + d.slice(0, 2) + ") " + d.slice(2, 7) + "-" + d.slice(7);
  }

  function prepararFormulario(aoLiberar) {
    var form = $("form-cadastro"), erro = $("form-erro");
    if (!form) return;
    form.telefone.addEventListener("input", function () { form.telefone.value = mascarar(form.telefone.value); });
    form.addEventListener("submit", function (ev) {
      ev.preventDefault();
      var botao = form.querySelector("button[type=submit]"), rotulo = botao.textContent;
      function falhar(msg, campo) { erro.textContent = msg; erro.hidden = false; if (campo) campo.focus(); }
      erro.hidden = true;
      var d = {
        nome: form.nome.value.trim(), sobrenome: form.sobrenome.value.trim(), email: form.email.value.trim(),
        telefone: form.telefone.value, consentimento: form.consentimento.checked, site: form.site.value, slug: slug || null, origem: entrada,
      };
      if (d.nome.length < 2) return falhar("Escreva seu nome.", form.nome);
      if (d.sobrenome.length < 2) return falhar("Escreva seu sobrenome.", form.sobrenome);
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(d.email)) return falhar("Confira seu e-mail.", form.email);
      var dig = d.telefone.replace(/\D/g, "");
      if (dig.length < 10 || dig.length > 11) return falhar("Confira seu WhatsApp: precisa do DDD e do número completo.", form.telefone);
      if (!d.consentimento) return falhar("Marque a caixa de consentimento para continuar.", form.consentimento);
      botao.disabled = true; botao.textContent = "Liberando...";
      api("cadastrar", d).then(function (r) {
        gravar(CHAVE, { token: r.token });
        aoLiberar(r);
      }).catch(function (e) {
        falhar(e.message);
      }).then(function () { botao.disabled = false; botao.textContent = rotulo; });
    });
  }

  // ───────── LP do evento ─────────
  function mostrarLinks(links) {
    var caixa = $("links-fotos");
    caixa.textContent = "";
    if (!links || !links.length) {
      caixa.appendChild(el("p", "ev-texto", "As fotos deste evento ainda estão subindo. Volte daqui a pouco."));
    }
    (links || []).forEach(function (l) {
      var a = el("a", "ev-botao ev-botao--cheio ev-botao--grande", links.length > 1 && l.rotulo ? l.rotulo.toUpperCase() : "VER MINHAS FOTOS");
      a.href = l.url; a.target = "_blank"; a.rel = "noopener";
      a.addEventListener("click", function () {
        var acesso = ler(CHAVE);
        if (!acesso) return;
        var corpo = JSON.stringify({ token: acesso.token, link_id: l.id });
        try {
          if (!navigator.sendBeacon || !navigator.sendBeacon("/api/publico?acao=clique", new Blob([corpo], { type: "application/json" }))) throw 0;
        } catch (e) { fetch("/api/publico?acao=clique", { method: "POST", headers: { "Content-Type": "application/json" }, body: corpo, keepalive: true }); }
      });
      caixa.appendChild(a);
    });
    $("bloco-cadastro").hidden = true;
    $("bloco-liberado").hidden = false;
    var desce = document.querySelector(".ev-desce");
    if (desce) desce.textContent = "Ver minhas fotos";
  }

  function iniciarLp() {
    prepararFormulario(function (r) { mostrarLinks(r.links); $("fotos").scrollIntoView({ block: "start" }); });
    var acesso = ler(CHAVE);
    if (acesso && acesso.token) {
      // Já se cadastrou nesta visita (aqui ou no painel geral): libera sem pedir de novo
      api("links", { token: acesso.token, slug: slug }).then(function (r) { mostrarLinks(r.links); })
        .catch(function (e) { if (e.status === 401) sessionStorage.removeItem(CHAVE); });
    }
  }

  // ───────── Painel geral ─────────
  var eventos = [];
  function semAcento(s) { return String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase(); }
  function dataCard(d) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(d || ""); return m ? m[3] + " " + MESES[Number(m[2]) - 1] + " " + m[1] : ""; }

  function desenharGrade() {
    var grade = $("grade"), busca = semAcento($("busca").value.trim()), local = $("filtro-local").value;
    grade.textContent = "";
    var lista = eventos.filter(function (e) { return (!busca || semAcento(e.nome).indexOf(busca) >= 0) && (!local || e.local === local); });
    $("nada").hidden = lista.length > 0;
    lista.forEach(function (e) {
      var a = el("a", "pn-card " + (e.capa ? "pn-card--foto" : "pn-card--liso"));
      a.href = "/eventos/" + e.slug;
      if (e.capa) {
        var foto = el("img", "pn-card-foto"); foto.src = e.capaGrande || e.capa; foto.alt = ""; foto.loading = "lazy"; foto.decoding = "async";
        a.appendChild(foto);
      }
      if (e.logo && e.capa) {
        var logo = el("img", "pn-card-logo"); logo.src = e.logo; logo.alt = e.nome; logo.loading = "lazy";
        a.appendChild(logo);
        a.setAttribute("aria-label", e.nome);
      } else a.appendChild(el("h2", "pn-card-nome", e.nome));
      var meta = el("p", "pn-card-meta");
      if (e.local) meta.appendChild(el("span", "", e.local));
      var data = dataCard(e.data);
      if (data) meta.appendChild(el("span", "pn-card-data", data));
      if (meta.childNodes.length) a.appendChild(meta);
      grade.appendChild(a);
    });
  }

  function mostrarPainel(lista) {
    eventos = lista || [];
    var sel = $("filtro-local"), locais = [];
    eventos.forEach(function (e) { if (e.local && locais.indexOf(e.local) < 0) locais.push(e.local); });
    locais.sort().forEach(function (l) { var o = el("option", "", l); o.value = l; sel.appendChild(o); });
    $("bloco-cadastro").hidden = true;
    $("bloco-lista").hidden = false;
    desenharGrade();
    window.scrollTo(0, 0);
  }

  function iniciarPainel() {
    prepararFormulario(function (r) { mostrarPainel(r.eventos); });
    $("busca").addEventListener("input", desenharGrade);
    $("filtro-local").addEventListener("change", desenharGrade);
    var acesso = ler(CHAVE);
    if (acesso && acesso.token) {
      api("eventos", { token: acesso.token }).then(function (r) { mostrarPainel(r.eventos); })
        .catch(function (e) { if (e.status === 401) sessionStorage.removeItem(CHAVE); });
    }
  }

  if (pagina === "lp") iniciarLp();
  if (pagina === "painel") iniciarPainel();
})();
