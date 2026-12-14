// Testes das regras que não dependem de banco: npm test
process.env.SESSION_SECRET = "segredo-de-teste-com-tamanho-suficiente";
const test = require("node:test");
const assert = require("node:assert/strict");
const u = require("../api/_lib/util");
const drive = require("../api/_lib/drive");
const { versoesCapa } = require("../api/_lib/db");
const { paginaEvento, paginaNaoEncontrada } = require("../api/_lib/lp-html");
const { limparLinks } = require("../api/_lib/eventos");
// Os dados da carga ficam fora do Git; em outra máquina esses dois testes são pulados.
let EVENTOS = null;
try { ({ EVENTOS } = require("../scripts/dados-carga.local.js")); } catch {}

test("slug dos eventos", () => {
  assert.equal(u.slugify("Arena Sunset 12/12"), "arena-sunset-12-12");
  assert.equal(u.slugify("2º Festival de Fatias"), "2-festival-de-fatias");
  assert.equal(u.slugify("Areia Delas 1ª edição"), "areia-delas-1-edicao");
  assert.equal(u.slugify("  ///  "), "evento");
  if (!EVENTOS) return;
  const slugs = EVENTOS.map((e) => u.slugify(e.nome));
  assert.equal(new Set(slugs).size, 14, "os 14 eventos têm slugs diferentes");
});

test("carga inicial: grafia e dados", { skip: !EVENTOS }, () => {
  assert.equal(EVENTOS.length, 14);
  assert.ok(!JSON.stringify(EVENTOS).includes("Pontal"), "nunca Pontal");
  assert.equal(EVENTOS.filter((e) => e.csv).length, 8);
  assert.equal(EVENTOS.find((e) => e.nome === "Torneio Interno").links.length, 4);
});

test("telefone brasileiro", () => {
  assert.equal(u.normalizarTelefone("(19) 99316-3220"), "5519993163220");
  assert.equal(u.normalizarTelefone("5519993163220"), "5519993163220");
  assert.equal(u.normalizarTelefone("+55 19 3232-1010"), "551932321010");
  assert.equal(u.normalizarTelefone("019993163220"), "5519993163220");
  assert.equal(u.normalizarTelefone("99316-3220"), null, "sem DDD");
  assert.equal(u.normalizarTelefone("(19) 99999-9999"), null, "número repetido");
  assert.equal(u.normalizarTelefone("(19) 89316-3220"), null, "celular sem o 9");
  assert.equal(u.normalizarTelefone(""), null);
});

test("e-mail", () => {
  assert.ok(u.emailValido("ana@exemplo.com.br"));
  assert.ok(!u.emailValido("ana@exemplo"));
  assert.ok(!u.emailValido("ana exemplo.com"));
});

test("datas", () => {
  assert.equal(u.seloData("2026-11-22"), "NOV.22");
  assert.equal(u.seloData("2026-12-02"), "DEZ.02");
  assert.equal(u.seloData(null), "");
  assert.equal(u.seloData("bobagem"), "");
  assert.equal(u.dataLonga("2026-10-03"), "3 de outubro de 2026");
  assert.equal(u.lerDataHora("2026-11-22 21:03"), "2026-11-23T00:03:00.000Z", "horário de Brasília");
  assert.equal(u.lerDataHora("22/11/2026 21:03"), "2026-11-23T00:03:00.000Z");
  assert.equal(u.lerDataHora("ontem"), null);
});

test("token de visita e de admin", () => {
  const t = u.criarToken("vis", "abc-123", 1);
  assert.equal(u.lerToken(t, "vis"), "abc-123");
  assert.equal(u.lerToken(t, "adm"), null, "token de visitante não serve de admin");
  assert.equal(u.lerToken(t.slice(0, -2) + "xx", "vis"), null, "assinatura adulterada");
  assert.equal(u.lerToken(u.criarToken("vis", "abc", -1), "vis"), null, "vencido");
  assert.equal(u.lerToken("", "vis"), null);
});

test("senha do admin", () => {
  assert.ok(u.senhaConfere("segredo", "segredo"));
  assert.ok(!u.senhaConfere("segredo ", "segredo"));
  assert.ok(!u.senhaConfere("", ""), "senha vazia nunca entra");
});

test("CSV para o Excel", () => {
  const csv = u.gerarCsv([{ titulo: "Nome", valor: "nome" }, { titulo: "Obs", valor: "obs" }], [{ nome: "João; Silva", obs: 'disse "oi"' }, { nome: "=SOMA(A1)", obs: null }]);
  assert.equal(csv.charCodeAt(0), 0xfeff, "começa com BOM");
  const linhas = csv.slice(1).trim().split("\r\n");
  assert.equal(linhas[0], "Nome;Obs");
  assert.equal(linhas[1], '"João; Silva";"disse ""oi"""');
  assert.equal(linhas[2], "'=SOMA(A1);", "fórmula neutralizada");
});

test("leitura de CSV", () => {
  const m = u.lerCsv('﻿nome,sobrenome,evento\r\nAna,"Silva, Souza","2º Festival"\nBia,,\n');
  assert.deepEqual(m, [["nome", "sobrenome", "evento"], ["Ana", "Silva, Souza", "2º Festival"], ["Bia", "", ""]]);
  assert.deepEqual(u.lerCsv("a;b\n1;2"), [["a", "b"], ["1", "2"]], "detecta ponto e vírgula");
});

test("cor de destaque", () => {
  assert.equal(u.corValida("#f0569a"), "#F0569A");
  assert.equal(u.corValida("rosa"), null);
  assert.equal(u.corValida("#fff;}body{display:none"), null);
  assert.equal(u.corTexto("#F47B20"), "#14100B");
  assert.equal(u.corTexto("#3B1D6E"), "#FFFFFF");
});

test("aparelho", () => {
  assert.equal(u.aparelho("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Mobile/15E148"), "celular");
  assert.equal(u.aparelho("Mozilla/5.0 (Linux; Android 14; SM-X200) AppleWebKit Safari"), "tablet");
  assert.equal(u.aparelho("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)"), "computador");
});

test("links do Drive e do Google Fotos", () => {
  assert.equal(drive.idDaPasta("https://drive.google.com/drive/folders/1AbCdEfGhIjKlMnOpQrStUvWxYz012345?usp=sharing"), "1AbCdEfGhIjKlMnOpQrStUvWxYz012345");
  assert.equal(drive.idDaPasta("https://drive.google.com/drive/u/0/folders/1ZyXwVuTsRqPoNmLkJiHgFeDcBa-98765"), "1ZyXwVuTsRqPoNmLkJiHgFeDcBa-98765");
  assert.equal(drive.idDaPasta("https://drive.google.com/open?id=1ZyXwVuTsRqPoNmLkJiHgFeDcBa-98765"), "1ZyXwVuTsRqPoNmLkJiHgFeDcBa-98765");
  assert.equal(drive.tipoLink("https://photos.app.goo.gl/AbCdEfGhIjKlMnOpQ"), "google_fotos");
  assert.equal(drive.tipoLink("https://drive.google.com/drive/folders/abc"), "drive");
  assert.deepEqual(limparLinks([{ url: " " }, { rotulo: "Álbum 1", url: "https://photos.app.goo.gl/x" }]), [{ rotulo: "Álbum 1", url: "https://photos.app.goo.gl/x" }]);
  assert.throws(() => limparLinks([{ url: "javascript:alert(1)" }]));
  assert.throws(() => limparLinks([{ url: "http://sem-https.com/pasta" }]));
});

test("escolha da foto emblemática", () => {
  const foto = (nome, largura, altura, mb, pasta = "") => ({ id: nome, nome, pasta, mime: "image/jpeg", largura, altura, tamanho: mb * 1e6 });
  const pasta = [];
  for (let i = 0; i < 100; i++) pasta.push(foto(`IMG_${i}.jpg`, 6000, 4000, 6));
  pasta[0] = foto("teste.jpg", 6000, 4000, 14);            // a melhor em números, mas é a primeira da pasta
  pasta[40] = foto("vertical.jpg", 4000, 6000, 14);        // vertical
  pasta[55] = foto("palco-aberto.jpg", 6000, 4000, 13);    // aberta, cheia de detalhe, no miolo
  pasta[70] = foto("pequena.jpg", 1200, 800, 0.4);         // baixa resolução
  const escolhidas = drive.escolherCapas(pasta, 9);
  assert.equal(escolhidas[0].nome, "palco-aberto.jpg");
  assert.equal(escolhidas.length, 9);
  assert.ok(escolhidas.every((e) => e.largura > e.altura), "só horizontais");
  assert.ok(!escolhidas.some((e) => ["vertical.jpg", "pequena.jpg", "teste.jpg"].includes(e.nome)));
  const posicoes = escolhidas.map((e) => e.posicao).sort((a, b) => a - b);
  assert.ok(posicoes[8] - posicoes[0] > 20, "alternativas espalhadas pelo evento");
  assert.equal(drive.pontuar(foto("v.jpg", 3000, 4500, 5), 50, 100), 0);
  assert.ok(drive.pontuar(foto("a.jpg", 6000, 4000, 8, "Takes brutos"), 50, 100) < drive.pontuar(foto("a.jpg", 6000, 4000, 8), 50, 100));
  assert.deepEqual(drive.escolherCapas([foto("v.jpg", 3000, 4500, 5)]), [], "pasta só com verticais fica sem capa automática");
});

test("versões da capa", () => {
  const v = versoesCapa("https://x.supabase.co/storage/v1/object/public/eventos/id/capa-ab12-d.webp");
  assert.equal(v.m, "https://x.supabase.co/storage/v1/object/public/eventos/id/capa-ab12-m.webp");
  assert.equal(v.og, "https://x.supabase.co/storage/v1/object/public/eventos/id/capa-ab12-og.jpg");
  assert.equal(v.padrao, false);
  assert.equal(versoesCapa(null).padrao, true);
  assert.equal(versoesCapa(null).d, "/ev/capa-padrao-d.webp");
});

const completo = {
  slug: "baguncinha-22-11", nome: "Baguncinha 22/11", data: "2026-11-22", atracoes: "Samba de Dom, Paulinho Sorriso", logo_url: "https://img/logo.webp",
  flyer_url: "https://img/flyer.webp", cor_destaque: "#F0569A", qtd_fotos: 1300, local_nome: "Arena Pontel Beach", local_endereco: "R. Heleni de Araújo Lalier, 67",
};
const capa = versoesCapa("https://img/capa-1-d.webp");

test("LP completa", () => {
  const h = paginaEvento(completo, capa);
  for (const trecho of ["NOV.22", "Samba de Dom", "1.300 fotos disponíveis", "QUERO MINHAS FOTOS", "FOTOS OFICIAIS".toLowerCase() && "Fotos oficiais", "Receba suas fotos",
    "Seus dados são usados apenas para contato do local e da Graveno.", "Cobertura completa para o seu evento", "/ev/graveno-branco.png", "@gravenobr", "Quero a Graveno no meu evento", "Conhecer a Graveno", "Fotos oficiais por",
    'property="og:image" content="https://img/capa-1-og.jpg"', "<title>Fotos de Baguncinha 22/11 | Graveno</title>", "--acao:#F0569A", "https://img/flyer.webp", "wa.me/5519993163220"]) {
    assert.ok(h.includes(trecho), "falta: " + trecho);
  }
  // O local e o endereço não aparecem na página
  for (const fora of ["Arena Pontel Beach", "R. Heleni de Araújo Lalier"]) assert.ok(!h.includes(fora), "não devia aparecer: " + fora);
});

test("LP genérica: sem logo, flyer, atrações e data, sem buraco", () => {
  const h = paginaEvento({ slug: "torneio-interno", nome: "Torneio Interno", data: null, atracoes: null, logo_url: null, flyer_url: null, cor_destaque: null, qtd_fotos: null, local_nome: "Arena Pontel Beach", local_endereco: null }, versoesCapa(null));
  assert.ok(h.includes('<h1 class="ev-nome">Torneio Interno</h1>'), "nome em tipografia grande no lugar do logo");
  assert.ok(!h.includes("ev-selo"), "sem selo de data");
  assert.ok(!h.includes("ev-flyer"), "sem bloco de flyer");
  assert.ok(!h.includes("fotos disponíveis"));
  assert.ok(h.includes("/ev/capa-padrao-d.webp"), "capa padrão da Graveno");
  assert.ok(!/undefined|null|NaN|\[object/.test(h), "nenhum undefined, null ou NaN no HTML");
  const minimo = paginaEvento({ slug: "x", nome: "X" }, versoesCapa(undefined));
  assert.ok(!/undefined|null|NaN|\[object/.test(minimo));
  assert.ok(!/undefined|null|NaN/.test(paginaNaoEncontrada()));
});

test("o link das fotos nunca está no HTML da LP", () => {
  // A função que monta a página nem recebe os links. Mesmo que alguém passe por engano, eles não são impressos.
  const h = paginaEvento({ ...completo, links: [{ url: "https://drive.google.com/drive/folders/SEGREDO" }], evento_links: [{ url: "https://photos.app.goo.gl/SEGREDO" }] }, capa);
  assert.ok(!/drive\.google\.com|photos\.app\.goo\.gl|SEGREDO/.test(h));
});

test("textos do evento não quebram o HTML", () => {
  const h = paginaEvento({ ...completo, nome: '<script>alert("x")</script>', atracoes: '"><img src=x onerror=alert(1)>' }, capa);
  assert.ok(!h.includes("<script>alert"));
  assert.ok(!h.includes("<img src=x"));
});
