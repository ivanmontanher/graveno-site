// Leitura de pastas públicas do Google Drive com chave de API e escolha da foto emblemática.
const API = "https://www.googleapis.com/drive/v3/files";
const PASTA = "application/vnd.google-apps.folder";
const ATALHO = "application/vnd.google-apps.shortcut";

function tipoLink(url) {
  const s = String(url || "").trim();
  if (/photos\.app\.goo\.gl|photos\.google\.com/i.test(s)) return "google_fotos";
  if (/drive\.google\.com|docs\.google\.com/i.test(s)) return "drive";
  return "outro";
}

function idDaPasta(url) {
  const s = String(url || "").trim();
  let m = /\/folders\/([A-Za-z0-9_-]{10,})/.exec(s);
  if (m) return m[1];
  m = /[?&]id=([A-Za-z0-9_-]{10,})/.exec(s);
  if (m) return m[1];
  return null;
}

function erroDrive(codigo, mensagem) {
  return Object.assign(new Error(mensagem), { codigo, publico: true, status: 400 });
}

async function chamar(params) {
  const chave = process.env.GOOGLE_DRIVE_API_KEY;
  if (!chave) throw erroDrive("sem_chave", "A chave do Google Drive (GOOGLE_DRIVE_API_KEY) ainda não foi configurada.");
  const u = new URL(API);
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
  u.searchParams.set("key", chave);
  u.searchParams.set("supportsAllDrives", "true");
  u.searchParams.set("includeItemsFromAllDrives", "true");
  for (let tentativa = 0; ; tentativa++) {
    const r = await fetch(u, { signal: AbortSignal.timeout(20000) });
    if (r.ok) return r.json();
    if ((r.status === 429 || r.status >= 500) && tentativa < 2) { await new Promise((ok) => setTimeout(ok, 600 * (tentativa + 1))); continue; }
    let motivo = "";
    try { motivo = (await r.json()).error.message || ""; } catch {}
    if (r.status === 404) throw erroDrive("restrita", "Não consegui abrir a pasta do Drive. Ela está restrita ou o link está errado. No Drive, mude o compartilhamento para \"Qualquer pessoa com o link\".");
    if (r.status === 403 && /key|API has not been used|disabled/i.test(motivo)) throw erroDrive("chave_invalida", "A chave do Google Drive foi recusada. Confira se a API do Drive está ativada e se a chave está certa.");
    if (r.status === 403) throw erroDrive("restrita", "A pasta do Drive está restrita. No Drive, mude o compartilhamento para \"Qualquer pessoa com o link\".");
    if (r.status === 400 && /API key not valid/i.test(motivo)) throw erroDrive("chave_invalida", "A chave do Google Drive não é válida.");
    throw erroDrive("falha", "O Google Drive não respondeu direito agora. Tente de novo em um minuto.");
  }
}

// Lista imagens e vídeos da pasta e das subpastas.
async function listarPasta(idRaiz, { maxPastas = 60, maxArquivos = 12000, prazoMs = 35000 } = {}) {
  const inicio = Date.now();
  const fila = [{ id: idRaiz, caminho: "" }];
  const vistas = new Set([idRaiz]);
  const imagens = [], videos = [];
  let incompleto = false;
  while (fila.length) {
    if (vistas.size > maxPastas || imagens.length + videos.length > maxArquivos || Date.now() - inicio > prazoMs) { incompleto = true; break; }
    const pasta = fila.shift();
    let pageToken;
    do {
      const params = {
        q: `'${pasta.id}' in parents and trashed = false`,
        pageSize: "1000",
        orderBy: "name_natural",
        fields: "nextPageToken,files(id,name,mimeType,size,createdTime,imageMediaMetadata(width,height,rotation,time),shortcutDetails(targetId,targetMimeType))",
      };
      if (pageToken) params.pageToken = pageToken;
      const r = await chamar(params);
      for (const f of r.files || []) {
        let mime = f.mimeType, id = f.id;
        if (mime === ATALHO && f.shortcutDetails) { mime = f.shortcutDetails.targetMimeType; id = f.shortcutDetails.targetId; }
        if (mime === PASTA) {
          if (!vistas.has(id)) { vistas.add(id); fila.push({ id, caminho: pasta.caminho ? `${pasta.caminho}/${f.name}` : f.name }); }
        } else if (/^image\//.test(mime || "")) {
          const meta = f.imageMediaMetadata || {};
          let largura = meta.width || 0, altura = meta.height || 0;
          if (meta.rotation === 1 || meta.rotation === 3) [largura, altura] = [altura, largura];
          imagens.push({ id, nome: f.name, pasta: pasta.caminho, mime, tamanho: Number(f.size) || 0, largura, altura });
        } else if (/^video\//.test(mime || "")) {
          videos.push({ id, nome: f.name });
        }
      }
      pageToken = r.nextPageToken;
      if (Date.now() - inicio > prazoMs) { incompleto = Boolean(pageToken); break; }
    } while (pageToken);
  }
  return { imagens, videos, incompleto };
}

// Pastas que não são entrega de fotos: bastidor, bruto, takes, criativo de anúncio.
const PASTA_RUIM = /(bruto|raw|take|criativ|anuncio|anúncio|making|bastidor|teste|descart|backup|logo|flyer|arte)/i;

// Nota de 0 a 100 para cada imagem. Função pura: os testes cobrem.
function pontuar(img, posicao, total) {
  const { largura: w, altura: h, tamanho } = img;
  if (!w || !h) return 0;
  const proporcao = w / h;
  if (proporcao < 1.2) return 0;                       // vertical ou quadrada não serve de capa
  if (proporcao > 2.6) return 0;                       // panorâmica demais
  if (/\.(png|gif|heic|heif|tiff?|bmp|svg)$/i.test(img.nome || "") && !/jpe?g|webp/i.test(img.mime || "")) return 0;
  const mp = (w * h) / 1e6;
  if (mp < 1.5) return 0;                              // resolução baixa

  // Resolução: até 40 pontos (satura em 20 MP)
  let nota = Math.min(mp, 20) / 20 * 40;
  // Proporção: 3:2 ou 16:9 é o ideal, até 15 pontos
  nota += 15 * Math.max(0, 1 - Math.abs(proporcao - 1.6) / 0.6);
  // Detalhe por pixel: foto aberta de ambiente, palco e público comprime pior do que retrato com fundo desfocado. Até 35 pontos.
  const bpp = tamanho > 0 ? (tamanho * 8) / (w * h) : 0;
  nota += 35 * Math.min(1, bpp / 4.5);
  // Posição na pasta: as primeiras costumam ser teste. O miolo e o fim (casa cheia, show) valem mais. Até 10 pontos.
  const rel = total > 1 ? posicao / (total - 1) : 0.5;
  const pular = Math.min(25, Math.max(3, Math.round(total * 0.06)));
  if (total > 12 && posicao < pular) nota *= 0.35;
  else nota += 10 * (1 - Math.abs(rel - 0.6) / 0.6);
  if (PASTA_RUIM.test(img.pasta || "")) nota *= 0.3;
  return Math.round(nota * 100) / 100;
}

// Escolhe a capa e as alternativas, espalhadas ao longo do evento para não vir oito fotos iguais.
function escolherCapas(imagens, quantidade = 9) {
  const total = imagens.length;
  const com = imagens.map((img, i) => ({ ...img, posicao: i, nota: pontuar(img, i, total) })).filter((x) => x.nota > 0);
  if (!com.length) return [];
  com.sort((a, b) => b.nota - a.nota);
  const escolhidas = [com[0]];
  const distMin = Math.max(1, Math.floor(total / (quantidade * 3)));
  for (const c of com.slice(1)) {
    if (escolhidas.length >= quantidade) break;
    if (escolhidas.every((e) => Math.abs(e.posicao - c.posicao) >= distMin)) escolhidas.push(c);
  }
  for (const c of com) { // completa se a regra de distância deixou faltar
    if (escolhidas.length >= quantidade) break;
    if (!escolhidas.includes(c)) escolhidas.push(c);
  }
  return escolhidas;
}


// ───────────── Sem chave de API: lê a listagem pública da pasta ─────────────
// Funciona para pastas compartilhadas com "Qualquer pessoa com o link". Não traz largura e altura,
// então medimos uma amostra de miniaturas espalhadas pelo evento.
const UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36";

function lerListagemPublica(html) {
  const itens = [];
  for (const pedaco of String(html).split('<div class="flip-entry" id="entry-').slice(1)) {
    const id = /^([A-Za-z0-9_-]+)"/.exec(pedaco);
    const mime = /googleusercontent\.com\/\d+\/type\/([a-z0-9.+-]+\/[a-z0-9.+-]+)"/i.exec(pedaco);
    const titulo = /flip-entry-title">([^<]*)</.exec(pedaco);
    const mini = /flip-entry-thumb"><img src="([^"]+)"/.exec(pedaco);
    if (!id) continue;
    itens.push({
      id: id[1], nome: titulo ? titulo[1].replace(/&amp;/g, "&").replace(/&#39;/g, "'").replace(/&quot;/g, '"') : "",
      mime: mime ? mime[1] : (/\/drive\/folders\//.test(pedaco) ? PASTA : ""), mini: mini ? mini[1].replace(/&amp;/g, "&") : null,
    });
  }
  return itens;
}

async function listarPastaPublica(idRaiz, { maxPastas = 40, prazoMs = 30000 } = {}) {
  const inicio = Date.now();
  const fila = [{ id: idRaiz, caminho: "" }], vistas = new Set([idRaiz]);
  const imagens = [], videos = [];
  let incompleto = false;
  while (fila.length) {
    if (vistas.size > maxPastas || Date.now() - inicio > prazoMs) { incompleto = true; break; }
    const pasta = fila.shift();
    let r;
    try { r = await fetch(`https://drive.google.com/embeddedfolderview?id=${pasta.id}`, { headers: { "User-Agent": UA }, redirect: "follow", signal: AbortSignal.timeout(20000) }); }
    catch { throw erroDrive("falha", "O Google Drive não respondeu direito agora. Tente de novo em um minuto."); }
    const html = r.ok ? await r.text() : "";
    if (!r.ok || !html.includes("flip-entries")) {
      if (pasta.id !== idRaiz) continue; // subpasta fechada: segue com o resto
      throw erroDrive("restrita", "Não consegui abrir a pasta do Drive. Ela está restrita ou o link está errado. No Drive, mude o compartilhamento para \"Qualquer pessoa com o link\".");
    }
    for (const f of lerListagemPublica(html)) {
      if (f.mime === PASTA) { if (!vistas.has(f.id)) { vistas.add(f.id); fila.push({ id: f.id, caminho: pasta.caminho ? `${pasta.caminho}/${f.nome}` : f.nome }); } }
      else if (/^image\//.test(f.mime) || (!f.mime && /\.(jpe?g|png|webp|heic)$/i.test(f.nome))) imagens.push({ id: f.id, nome: f.nome, pasta: pasta.caminho, mime: f.mime || "image/jpeg", mini: f.mini, tamanho: 0, largura: 0, altura: 0 });
      else if (/^video\//.test(f.mime) || (!f.mime && /\.(mp4|mov|m4v|avi)$/i.test(f.nome))) videos.push({ id: f.id, nome: f.nome });
    }
  }
  // Ordem natural pelo nome do arquivo (ordem em que foram fotografadas)
  imagens.sort((a, b) => (a.pasta + "/" + a.nome).localeCompare(b.pasta + "/" + b.nome, "pt-BR", { numeric: true }));
  return { imagens, videos, incompleto };
}

// Mede uma amostra de miniaturas e devolve as melhores candidatas a capa.
async function candidatasPorAmostra(imagens, quantidade = 9, amostra = 40) {
  const sharp = require("sharp");
  const boas = imagens.filter((i) => !PASTA_RUIM.test(i.pasta || ""));
  const base = boas.length ? boas : imagens;
  const pular = base.length > 12 ? Math.min(25, Math.max(3, Math.round(base.length * 0.06))) : 0; // as primeiras costumam ser teste
  const uteis = base.slice(pular);
  const passo = Math.max(1, uteis.length / amostra);
  const escolhidas = [];
  for (let x = 0; x < uteis.length && escolhidas.length < amostra; x += passo) escolhidas.push({ ...uteis[Math.floor(x)], posicao: pular + Math.floor(x) });
  const medidas = [];
  const fila = [...escolhidas];
  const medir = async () => {
    while (fila.length) {
      const img = fila.shift();
      try {
        const url = img.mini ? img.mini.replace(/=s\d+$/, "=s480") : `https://drive.google.com/thumbnail?id=${img.id}&sz=w480`;
        const r = await fetch(url, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(12000) });
        if (!r.ok) continue;
        const buf = Buffer.from(await r.arrayBuffer());
        const m = await sharp(buf).metadata();
        if (!m.width || !m.height) continue;
        const proporcao = m.width / m.height;
        if (proporcao < 1.2 || proporcao > 2.6) continue; // só horizontais
        // Mais bytes por pixel = mais detalhe = foto aberta (ambiente, palco, público)
        const detalhe = (buf.length * 8) / (m.width * m.height);
        const rel = base.length > 1 ? img.posicao / (base.length - 1) : 0.5;
        const nota = 55 * Math.min(1, detalhe / 2.2) + 25 * Math.max(0, 1 - Math.abs(proporcao - 1.6) / 0.6) + 20 * (1 - Math.abs(rel - 0.6) / 0.6);
        medidas.push({ ...img, largura: m.width, altura: m.height, nota: Math.round(nota * 100) / 100 });
      } catch {}
    }
  };
  await Promise.all([medir(), medir(), medir(), medir(), medir(), medir()]);
  return medidas.sort((a, b) => b.nota - a.nota).slice(0, quantidade);
}

async function baixarImagem(id) {
  const chave = process.env.GOOGLE_DRIVE_API_KEY;
  const tentativas = [
    chave ? `${API}/${id}?alt=media&supportsAllDrives=true&key=${chave}` : null,
    `https://drive.google.com/thumbnail?id=${id}&sz=w2400`,
    `https://lh3.googleusercontent.com/d/${id}=w2400`,
  ].filter(Boolean);
  for (const url of tentativas) {
    try {
      const r = await fetch(url, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(25000), redirect: "follow" });
      if (!r.ok || !/^image\//.test(r.headers.get("content-type") || "")) continue;
      const buf = Buffer.from(await r.arrayBuffer());
      if (buf.length > 20000) return buf;
    } catch {}
  }
  return null;
}

// Analisa a pasta inteira: contagem, capa e alternativas (ainda sem baixar nada).
async function analisarPasta(url) {
  const tipo = tipoLink(url);
  if (tipo === "google_fotos") throw erroDrive("google_fotos", "Link do Google Fotos: não dá para buscar a capa sozinho. Suba uma foto de capa do computador.");
  const id = idDaPasta(url);
  if (tipo !== "drive" || !id) throw erroDrive("link_invalido", "Esse link não parece ser de uma pasta do Google Drive. Suba uma foto de capa do computador.");
  // Com a chave usamos a API oficial (traz resolução e tamanho). Sem ela, a listagem pública.
  const comChave = Boolean(process.env.GOOGLE_DRIVE_API_KEY);
  const { imagens, videos, incompleto } = comChave ? await listarPasta(id) : await listarPastaPublica(id);
  if (!imagens.length && !videos.length) throw erroDrive("vazia", "A pasta do Drive está vazia ou restrita. Confira se o compartilhamento está em \"Qualquer pessoa com o link\".");
  return { id, qtdFotos: imagens.length, qtdVideos: videos.length, incompleto, candidatas: comChave ? escolherCapas(imagens, 9) : await candidatasPorAmostra(imagens, 9) };
}

module.exports = { tipoLink, idDaPasta, listarPasta, listarPastaPublica, lerListagemPublica, candidatasPorAmostra, pontuar, escolherCapas, baixarImagem, analisarPasta };
