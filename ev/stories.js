// Graveno · desenha os stories de divulgação de um evento (1080 x 1920) direto no navegador.
// Uso: GravenoStories.desenhar(canvas, 1 ou 2, { nome, cor, foto, logoEvento, logoGraveno, pos })
// A faixa de baixo fica vazia de propósito: é onde entra a figurinha de link do Instagram.
(function () {
  "use strict";
  var L = 1080, A = 1920, FAMILIA = '"Montserrat Alternates", system-ui, sans-serif';

  function fonte(peso, tam) { return peso + " " + tam + "px " + FAMILIA; }
  function rgba(hex, a) {
    var n = parseInt(hex.slice(1), 16);
    return "rgba(" + (n >> 16) + "," + ((n >> 8) & 255) + "," + (n & 255) + "," + a + ")";
  }
  function luminancia(hex) {
    var n = parseInt(hex.slice(1), 16);
    return (0.2126 * (n >> 16) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255;
  }

  // Maior tamanho de fonte em que o texto cabe na largura
  function caber(ctx, texto, peso, max, largura, min) {
    var t = max;
    for (; t > (min || 20); t -= 2) { ctx.font = fonte(peso, t); if (ctx.measureText(texto).width <= largura) break; }
    ctx.font = fonte(peso, t);
    return t;
  }

  function larguraEspacada(ctx, texto, esp) { return ctx.measureText(texto).width + esp * (texto.length - 1); }
  function textoEspacado(ctx, texto, x, y, esp) {
    for (var i = 0; i < texto.length; i++) { ctx.fillText(texto[i], x, y); x += ctx.measureText(texto[i]).width + esp; }
  }

  // Foto cobrindo a área; pos (0 a 1) move a foto no eixo que sobra
  function foto(ctx, img, x, y, w, h, pos) {
    if (!img) return;
    var iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height;
    var esc = Math.max(w / iw, h / ih), dw = iw * esc, dh = ih * esc;
    ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
    ctx.drawImage(img, x - (dw - w) * pos, y - (dh - h) * pos, dw, dh);
    ctx.restore();
  }

  function degrade(ctx, y0, y1, cor, a0, a1) {
    var g = ctx.createLinearGradient(0, y0, 0, y1);
    g.addColorStop(0, rgba(cor, a0)); g.addColorStop(1, rgba(cor, a1));
    ctx.fillStyle = g; ctx.fillRect(0, y0, L, y1 - y0);
  }

  // Marca do evento no alto: o logo, se tiver; senão o nome em letras grandes (até 2 linhas)
  function marca(ctx, d, centroY) {
    ctx.save();
    ctx.shadowColor = "rgba(0,0,0,.6)"; ctx.shadowBlur = 30; ctx.shadowOffsetY = 4;
    if (d.logoEvento) {
      var iw = d.logoEvento.naturalWidth, ih = d.logoEvento.naturalHeight, esc = Math.min(600 / iw, 250 / ih);
      ctx.drawImage(d.logoEvento, (L - iw * esc) / 2, centroY - (ih * esc) / 2, iw * esc, ih * esc);
      ctx.restore(); return;
    }
    var nome = String(d.nome || "").trim().toUpperCase(), linhas = [nome];
    ctx.font = fonte(800, 104);
    if (ctx.measureText(nome).width > 900 && nome.indexOf(" ") > 0) {
      // Quebra no espaço que deixa as duas linhas mais parecidas
      var palavras = nome.split(" "), melhor = null;
      for (var i = 1; i < palavras.length; i++) {
        var a = palavras.slice(0, i).join(" "), b = palavras.slice(i).join(" ");
        var dif = Math.abs(ctx.measureText(a).width - ctx.measureText(b).width);
        if (!melhor || dif < melhor.dif) melhor = { dif: dif, linhas: [a, b] };
      }
      linhas = melhor.linhas;
    }
    var maior = linhas.reduce(function (m, l) { return ctx.measureText(l).width > ctx.measureText(m).width ? l : m; });
    var tam = caber(ctx, maior, 800, linhas.length > 1 ? 92 : 104, 920, 36);
    ctx.fillStyle = "#fff"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    var passo = tam * 1.06, y = centroY - (passo * (linhas.length - 1)) / 2;
    linhas.forEach(function (l, i) { ctx.fillText(l, L / 2, y + passo * i); });
    ctx.restore();
  }

  // "FOTOS OFICIAIS POR" + logo da Graveno, numa linha só
  function assinatura(ctx, d, y) {
    var texto = "FOTOS OFICIAIS POR", esp = 8, altura = 60;
    ctx.save();
    ctx.font = fonte(700, 30); ctx.fillStyle = "#fff"; ctx.textAlign = "left"; ctx.textBaseline = "alphabetic";
    ctx.shadowColor = "rgba(0,0,0,.7)"; ctx.shadowBlur = 16;
    var lt = larguraEspacada(ctx, texto, esp), lg = d.logoGraveno ? altura * d.logoGraveno.naturalWidth / d.logoGraveno.naturalHeight : 0;
    var x = (L - (lt + 26 + lg)) / 2;
    textoEspacado(ctx, texto, x, y, esp);
    if (d.logoGraveno) ctx.drawImage(d.logoGraveno, x + lt + 26, y - altura + 12, lg, altura);
    ctx.restore();
  }

  function faixa(ctx, d, cx, cy, w, h, graus, texto, tamMax) {
    ctx.save();
    ctx.translate(cx, cy); ctx.rotate(graus * Math.PI / 180);
    ctx.shadowColor = "rgba(0,0,0,.45)"; ctx.shadowBlur = 30; ctx.shadowOffsetY = 10;
    ctx.fillStyle = d.cor; ctx.fillRect(-w / 2, -h / 2, w, h);
    ctx.shadowColor = "transparent";
    ctx.fillStyle = luminancia(d.cor) > 0.6 ? "#14100B" : "#fff";
    caber(ctx, texto, 800, tamMax, w - 90);
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText(texto, 0, 4);
    ctx.restore();
  }

  function seta(ctx, d, y) {
    ctx.save(); ctx.strokeStyle = d.cor; ctx.lineWidth = 6; ctx.lineCap = "round"; ctx.lineJoin = "round";
    ctx.beginPath(); ctx.moveTo(520, y); ctx.lineTo(540, y + 16); ctx.lineTo(560, y); ctx.stroke(); ctx.restore();
  }

  function confete(ctx, d, lista) {
    var cores = [d.cor, "#F5B642", "#ffffff"];
    lista.forEach(function (c) {
      ctx.save(); ctx.translate(c[0], c[1]); ctx.rotate(c[2] * Math.PI / 180);
      ctx.fillStyle = cores[c[3]]; ctx.fillRect(-5, -14, 10, 28); ctx.restore();
    });
  }

  function bolinhas(ctx, d, lista) {
    var cores = [d.cor, "#F5B642", "#FFE2B0"];
    lista.forEach(function (b) {
      ctx.save(); ctx.globalAlpha = b[4]; ctx.fillStyle = cores[b[3]];
      ctx.shadowColor = cores[b[3]]; ctx.shadowBlur = b[2] * 2;
      ctx.beginPath(); ctx.arc(b[0], b[1], b[2], 0, Math.PI * 2); ctx.fill(); ctx.restore();
    });
  }

  // Opção 1: "As fotos já estão disponíveis"
  function opcao1(ctx, d) {
    var fundo = "#0D0C12";
    ctx.fillStyle = fundo; ctx.fillRect(0, 0, L, A);
    foto(ctx, d.foto, 0, 150, L, 1180, d.pos);
    degrade(ctx, 150, 560, fundo, 0.94, 0);
    degrade(ctx, 860, 1330, fundo, 0, 1);
    marca(ctx, d, 262);
    assinatura(ctx, d, 1092);
    ctx.save();
    ctx.fillStyle = "#fff"; ctx.textAlign = "center"; ctx.textBaseline = "alphabetic";
    ctx.shadowColor = "rgba(0,0,0,.6)"; ctx.shadowBlur = 20;
    caber(ctx, "AS FOTOS JÁ ESTÃO", 800, 100, 900);
    ctx.fillText("AS FOTOS JÁ ESTÃO", L / 2, 1206);
    ctx.restore();
    faixa(ctx, d, L / 2, 1312, 820, 154, -2, "DISPONÍVEIS", 110);
    confete(ctx, d, [[48, 1168, -30, 0], [100, 1268, 18, 1], [66, 1362, -14, 2], [1044, 1180, 40, 1], [1020, 1282, 30, 2], [992, 1392, 10, 0]]);
    ctx.save(); ctx.fillStyle = "#fff"; ctx.textAlign = "center"; ctx.font = fonte(500, 38);
    ctx.fillText("Toque no link e baixe as suas", L / 2, 1474); ctx.restore();
    seta(ctx, d, 1502);
  }

  // Opção 2: "A espera acabou"
  function opcao2(ctx, d) {
    var fundo = "#120B06";
    ctx.fillStyle = fundo; ctx.fillRect(0, 0, L, A);
    foto(ctx, d.foto, 0, 0, L, 1130, d.pos);
    degrade(ctx, 0, 460, fundo, 0.9, 0);
    degrade(ctx, 680, 1130, fundo, 0, 1);
    var g = ctx.createRadialGradient(L / 2, 1420, 0, L / 2, 1420, 760);
    g.addColorStop(0, rgba(d.cor, 0.3)); g.addColorStop(1, rgba(d.cor, 0));
    ctx.fillStyle = g; ctx.fillRect(0, 700, L, A - 700);
    bolinhas(ctx, d, [[60, 300, 7, 1, .8], [1010, 210, 9, 0, .7], [970, 340, 5, 1, .9], [36, 745, 6, 1, .7], [1040, 690, 8, 0, .6], [78, 990, 9, 2, .7], [1058, 1030, 7, 1, .8],
      [30, 1180, 5, 0, .8], [972, 1152, 6, 1, .9], [84, 1338, 9, 1, .7], [104, 1356, 6, 0, .8], [1010, 1322, 5, 2, .8], [42, 1500, 6, 0, .6], [1060, 1502, 8, 1, .8], [1076, 1552, 6, 1, .6], [958, 1262, 4, 0, .9]]);
    marca(ctx, d, 200);
    assinatura(ctx, d, 986);
    // Título inclinado, em duas linhas
    ctx.save();
    ctx.fillStyle = "#fff"; ctx.textAlign = "center"; ctx.textBaseline = "alphabetic";
    ctx.shadowColor = "rgba(0,0,0,.55)"; ctx.shadowBlur = 24; ctx.shadowOffsetY = 6;
    ctx.font = fonte(800, 158);
    [["A ESPERA", 1138], ["ACABOU", 1284]].forEach(function (l) {
      ctx.setTransform(1, 0, -0.16, 1, 0.16 * (l[1] - 55), 0);
      ctx.fillText(l[0], L / 2, l[1]);
    });
    ctx.restore();
    faixa(ctx, d, L / 2, 1404, 830, 132, 2, "FOTOS DISPONÍVEIS", 72);
    // Linha final: nome do evento em destaque + chamada
    var nome = String(d.nome || "").trim(), resto = " · toque no link e ache as suas", tam = 40;
    ctx.save(); ctx.textBaseline = "alphabetic"; ctx.textAlign = "left";
    var ln, lr;
    for (; tam >= 26; tam -= 2) {
      ctx.font = fonte(800, tam); ln = ctx.measureText(nome).width;
      ctx.font = fonte(500, tam); lr = ctx.measureText(resto).width;
      if (ln + lr <= 980) break;
    }
    if (tam < 26) {
      ctx.font = fonte(500, 38); ctx.fillStyle = "#fff"; ctx.textAlign = "center";
      ctx.fillText("Toque no link e ache as suas", L / 2, 1548);
    } else {
      var x = (L - ln - lr) / 2;
      ctx.font = fonte(800, tam); ctx.fillStyle = luminancia(d.cor) < 0.25 ? "#F5B642" : d.cor; ctx.fillText(nome, x, 1548);
      ctx.font = fonte(500, tam); ctx.fillStyle = "#fff"; ctx.fillText(resto, x + ln, 1548);
    }
    ctx.restore();
    seta(ctx, d, 1582);
  }

  function desenhar(canvas, opcao, dados) {
    var d = {
      nome: dados.nome, cor: /^#[0-9a-f]{6}$/i.test(dados.cor || "") ? dados.cor : "#F47B20",
      foto: dados.foto, logoEvento: dados.logoEvento, logoGraveno: dados.logoGraveno,
      pos: Math.min(1, Math.max(0, dados.pos === undefined ? 0.5 : dados.pos)),
    };
    canvas.width = L; canvas.height = A;
    var ctx = canvas.getContext("2d");
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    (opcao === 2 ? opcao2 : opcao1)(ctx, d);
  }

  function fontesProntas() {
    if (!document.fonts || !document.fonts.load) return Promise.resolve();
    return Promise.all([500, 700, 800].map(function (p) { return document.fonts.load(fonte(p, 40)); })).catch(function () {});
  }

  window.GravenoStories = { desenhar: desenhar, fontesProntas: fontesProntas };
})();
