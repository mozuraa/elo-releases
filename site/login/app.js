// Elo no navegador: o ecrã do Mac ao centro; menu à esquerda com o mesmo que a app do iPhone.
import { Ligacao, A, E, conviteDoCodigo, lerConvite, limparCodigo, macGuardado, esquecerMac, identidade, apagarTudo } from "./ligacao.js";
import { TEXTOS } from "./textos.js";
import qrcode from "./qrcode.js";

// ---------- idioma ----------
// A língua do navegador (das 15 do Elo); português do Brasil e chinês simplificado à parte; senão inglês.
function escolherIdioma() {
  const pedida = new URLSearchParams(location.search).get("lang");          // ex.: ?lang=ja
  for (const l of [pedida, ...(navigator.languages || [navigator.language || "en"])].filter(Boolean)) {
    const x = l.toLowerCase();
    if (x === "pt-br") return "pt-BR";
    if (x.startsWith("zh")) return "zh-Hans";
    const base = x.split("-")[0];
    if (TEXTOS[base]) return base;
  }
  return "en";
}
const idioma = escolherIdioma();
const T = TEXTOS[idioma] || TEXTOS.en;
if (idioma === "ar" || idioma === "ur") document.documentElement.dir = "rtl";
const t = (k) => T[k] ?? TEXTOS.en[k] ?? k;
document.documentElement.lang = idioma;
for (const el of document.querySelectorAll("[data-t]")) el.textContent = t(el.dataset.t);
for (const el of document.querySelectorAll("[data-ti]")) { el.title = t(el.dataset.ti); el.setAttribute("aria-label", t(el.dataset.ti)); }

const $ = (s) => document.querySelector(s);
const ligacao = new Ligacao();
const souMac = /Mac/.test(navigator.platform || navigator.userAgent);
let estado = null;               // último EstadoMac
let ecraInfo = null;             // último EcraMac (sem a imagem)
let apps = null, filtroApps = "";
const pref = {
  get fixo() { return localStorage.getItem("elo.fixo") === "1"; }, set fixo(v) { localStorage.setItem("elo.fixo", v ? "1" : "0"); },
  get menuTrancado() { return localStorage.getItem("elo.menuTrancado") === "1"; }, set menuTrancado(v) { localStorage.setItem("elo.menuTrancado", v ? "1" : "0"); },
  get seguro() { return localStorage.getItem("elo.seguro") !== "0"; }, set seguro(v) { localStorage.setItem("elo.seguro", v ? "1" : "0"); },
  get qualidade() { return localStorage.getItem("elo.qualidade") || "auto"; }, set qualidade(v) { localStorage.setItem("elo.qualidade", v); },
  /// Como a imagem viaja: auto (H.264), h264, hevc (menos dados, mesma nitidez), jpeg (imagens soltas).
  get formato() { return localStorage.getItem("elo.formato") || "auto"; }, set formato(v) { localStorage.setItem("elo.formato", v); },
};

// ---------- arranque ----------
async function arrancar() {
  // Telemóvel ou tablet: o controlo é na app Elo (este site é para computadores).
  if (eTelemovel()) { mostrarTelemovel(); return; }
  // Link de emparelhamento colado no endereço (#elo://emparelhar?…): só fica nesta página, nunca vai para o servidor.
  if (location.hash.startsWith("#elo://")) {
    const c = lerConvite(decodeURIComponent(location.hash.slice(1)));
    history.replaceState(null, "", location.pathname);
    if (c) { mostrarApp(); const r = await ligacao.emparelhar(c); if (!r.ok) mostrarEmparelhar(t("emp.erro.recusado")); return; }
  }
  if (await macGuardado()) { mostrarApp(); ligacao.ligar().catch(falhou); } else mostrarEmparelhar();
}
function eTelemovel() {
  const u = navigator.userAgent;
  return /iPhone|iPod|Android.+Mobile/.test(u) || /iPad|Android/.test(u) || (/Macintosh/.test(u) && navigator.maxTouchPoints > 1);
}
function mostrarTelemovel() {
  $("#app").hidden = true; $("#emparelhar").hidden = true;
  const s = document.createElement("section"); s.className = "telemovel";
  const icone = document.createElement("img"); icone.src = "/assets/img/palmside-64.png"; icone.alt = ""; icone.width = 64; icone.height = 64;
  const h = document.createElement("h1"); h.textContent = t("tel.titulo");
  const p = document.createElement("p"); p.textContent = t("tel.texto");
  const a = document.createElement("a"); a.className = "botao"; a.textContent = t("tel.botao");
  a.href = "https://apps.apple.com/app/id6839938297";
  s.append(icone, h, p, a); document.body.append(s);
}
// Nada pode ficar preso em silêncio: um erro inesperado volta ao ecrã de ligar, com o motivo.
function falhou(e) { console.error(e); mostrarEmparelhar(t("emp.erro.cofre") + (e?.message ? ` (${e.name || ""}: ${e.message})` : "")); }
window.addEventListener("unhandledrejection", (ev) => falhou(ev.reason));

function mostrarEmparelhar(erro) {
  $("#app").hidden = true; $("#emparelhar").hidden = false;
  if (!erro && new URLSearchParams(location.search).has("terminada")) { erro = t("n.terminada"); history.replaceState(null, "", location.pathname); }
  $("#erroEmp").textContent = erro || "";
  if (erro) abanar();
  esperarIphone();
  setTimeout(() => $("#codigo").focus(), 50);
}

// O computador mostra um código; no iPhone (Ajustes › Ligar um computador) escreve-se esse código e o iPhone
// deixa o convite do Mac no ponto de encontro, cifrado com ele. Aqui vai-se buscar de 2 em 2 segundos.
let esperaAtiva = 0;
async function esperarIphone() {
  const vez = ++esperaAtiva;
  const ALF = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const novo = () => [...crypto.getRandomValues(new Uint8Array(8))].map((b) => ALF[b % 32]).join("");
  let codigo = novo(), criado = Date.now();
  // Um carácter por quadradinho (lê-se e copia-se melhor), com um traço a meio.
  const mostrar = () => {
    const el = $("#meuCodigo"); el.setAttribute("aria-label", codigo.slice(0, 4) + "-" + codigo.slice(4));
    el.innerHTML = [...codigo].map((c, i) => (i === 4 ? '<i class="traco">-</i>' : "") + `<b style="--i:${i}">${c}</b>`).join("");
    desenharQR("elo://computador?c=" + codigo);
  };
  mostrar();
  while (vez === esperaAtiva && !$("#emparelhar").hidden) {
    await new Promise((r) => setTimeout(r, 2000));
    if (vez !== esperaAtiva || document.hidden) continue;
    if (Date.now() - criado > 4.5 * 60000) { codigo = novo(); criado = Date.now(); mostrar(); }
    let c = null;
    try { c = await conviteDoCodigo(codigo); } catch { continue; }
    $("#erroEmp").textContent = t("emp.a.ligar");
    let r; try { r = await ligacao.emparelhar(c); } catch (e) { falhou(e); return; }
    if (r.ok) { esperaAtiva++; mostrarApp(); return; }
    $("#erroEmp").textContent = t("emp.erro.recusado"); codigo = novo(); criado = Date.now(); mostrar();
  }
}
// O mesmo código em QR: a câmara do iPhone abre o Elo (elo://computador?c=…), que pede o convite ao Mac e liga sozinho.
function desenharQR(texto) {
  const q = qrcode(0, "M"); q.addData(texto); q.make();
  const n = q.getModuleCount(); let d = "";
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) d += `M${x} ${y}h1v1h-1z`;
  const el = $("#qrCodigo");
  el.innerHTML = `<svg viewBox="0 0 ${n} ${n}" shape-rendering="crispEdges" aria-hidden="true"><path fill="#000" d="${d}"/></svg>`;
  el.setAttribute("aria-label", t("emp.qr"));
}
// Código errado: o campo abana (3 oscilações) — feedback exagerado num momento raro.
function abanar() { const f = $("#formCodigo"); f.classList.remove("abanar"); void f.offsetWidth; f.classList.add("abanar"); }
function mostrarApp() {
  $("#emparelhar").hidden = true; $("#app").hidden = false;
  aplicarMenu(pref.fixo); desenharMenu(); avisoEcra("a-ligar");
  setTimeout(() => $("#palco").focus(), 50);
}

$("#codigo").addEventListener("input", (e) => {
  const c = limparCodigo(e.target.value).slice(0, 8);
  e.target.value = c.length > 4 ? c.slice(0, 4) + "-" + c.slice(4) : c;
});
$("#formCodigo").addEventListener("submit", async (e) => {
  e.preventDefault();
  const botao = e.target.querySelector("button"); botao.disabled = true; $("#erroEmp").textContent = t("emp.a.ligar");
  try {
    const c = await conviteDoCodigo($("#codigo").value);
    const r = await ligacao.emparelhar(c);
    if (r.ok) { mostrarApp(); $("#codigo").value = ""; } else $("#erroEmp").textContent = t("emp.erro.recusado");
  } catch (err) {
    $("#erroEmp").textContent = t(err.message === "rede" ? "emp.erro.rede" : "emp.erro.codigo"); abanar();
  } finally { botao.disabled = false; }
});

// ---------- ligação ----------
let avisoQuebra = null;
ligacao.addEventListener("estado", (e) => {
  const { estado: s, motivo, nome } = e.detail;
  const p = $("#pilula");
  p.classList.toggle("ligado", s === "ligado");
  $("#pilulaTexto").textContent = s === "ligado" ? (nome || estado?.nome || "Mac") : t(s === "a-ligar" ? "estado.a.ligar" : "estado.desligado");
  if (s === "ligado") {
    if (nome) $("#nomeMac").textContent = nome;
    imagemPedida = false; comecarImagem();
    clearTimeout(p.calma); p.classList.remove("calma"); p.calma = setTimeout(() => p.classList.add("calma"), 2500);
  } else if (s === "recusado") {
    if (motivo === "esquecido" || motivo === "desconhecido") { esquecerMac(); mostrarEmparelhar(t("estado.esquecido")); }
  }
  // Quebra curta: fica a última imagem; o aviso só aparece se não voltar em 4 s.
  if (s === "ligado" || s === "recusado") { clearTimeout(avisoQuebra); avisoQuebra = null; }
  else if (s === "desligado" && !avisoQuebra) avisoQuebra = setTimeout(() => { if (ligacao.estado !== "ligado") avisoEcra("desligado"); }, temImagem() ? 4000 : 0);
});
window.addEventListener("online", () => ligacao.jaAgora());

ligacao.addEventListener("resposta", (e) => {
  const r = e.detail;
  if (r.estado) { estado = r.estado; $("#nomeMac").textContent = estado.nome; atualizarMenu(); if (!imagemPedida && ligacao.estado === "ligado") comecarImagem(); }
  if (r.apps) { apps = r.apps; desenharApps(); }
  if (r.aparelhos) { aparelhos = r.aparelhos; desenharAparelhos(); }
  if (r.estado && aparelhos === null && !aparelhosPedidos) pedirAparelhos();
  if (r.ecraMac) mostrarImagem(r.ecraMac);
  if (r.video) mostrarVideo(r.video);
});

// ---------- o ecrã do Mac ----------
// Vídeo H.264 (descodificado pelo hardware deste computador, via WebCodecs) quando o navegador o suporta;
// senão, imagens JPEG. Cada imagem mostrada é confirmada ao Mac, que nunca deixa acumular atraso na rede.
const img = $("#ecra");
const ctx = img.getContext("2d", { alpha: false, desynchronized: true });
const temImagem = () => img.classList.contains("com-imagem");
let formato = "VideoDecoder" in window ? "video" : "jpeg";
// HEVC: só se este navegador o descodificar (Safari e Chrome no Mac, com hardware). Falhou uma vez → H.264 nesta sessão.
let hevcPossivel = false, hevcFalhou = false, videoImpossivel = false;
if ("VideoDecoder" in window) VideoDecoder.isConfigSupported({ codec: "hvc1.1.6.L153.B0" }).then((r) => { hevcPossivel = !!r.supported; }).catch(() => {});
let decoder = null, configAtual = "";
const confirmarImagem = (n) => ligacao.enviarSo(A.ecra(E.recebi(n)));
// Macs com Elo anterior a 0.3.0 não conhecem "comecar": usam o pedido antigo (JPEG).
const versaoMin = (v, min) => { const a = String(v || "0").split(".").map(Number), b = min.split(".").map(Number); for (let i = 0; i < 3; i++) { if ((a[i] || 0) !== b[i]) return (a[i] || 0) > b[i]; } return true; };
let imagemPedida = false, vigiaImagem = null, errosVideo = 0;
// Voltar ao vídeo depois de passar a JPEG: 30 s, 2 min e depois de 5 em 5 min. Um minuto de vídeo sem falhas limpa a conta.
const ESPERAS_VIDEO = [30_000, 120_000, 300_000];
let videoSemSuporte = false, tentativasVideo = 0, aTentarVideo = false, relogioVideo = null;
let videosRecebidos = 0, videosMostrados = 0, videoBomDesde = 0;
let larguraPedida = 0, esperarChaveVideo = false, pedidoChave = 0;
/// Largura em píxeis reais que a imagem do Mac ocupa neste ecrã (0 = ainda não se sabe).
function larguraVista() {
  const palco = document.getElementById("palco")?.getBoundingClientRect();
  if (!palco || !palco.width) return 0;
  return Math.round(Math.min(palco.width, palco.height * 1.6) * (window.devicePixelRatio || 1));
}
// Se o vídeo não mostrar nenhuma imagem em 4 s (descodificador do navegador que falha em silêncio), passa a JPEG.
function passarAJpeg() {
  if (formato === "jpeg") return;
  formato = "jpeg"; videoImpossivel = true; aTentarVideo = false; videoBomDesde = 0;
  try { decoder?.close(); } catch {} decoder = null; configAtual = "";
  clearTimeout(relogioVideo);
  if (!videoSemSuporte) relogioVideo = setTimeout(tentarVideo, ESPERAS_VIDEO[Math.min(tentativasVideo++, ESPERAS_VIDEO.length - 1)]);
  comecarImagem();
}
function tentarVideo() {
  if (formato !== "jpeg" || pref.formato === "jpeg" || videoSemSuporte) return;
  if (document.hidden || ligacao.estado !== "ligado") { relogioVideo = setTimeout(tentarVideo, 5000); return; }
  videoImpossivel = false; aTentarVideo = true; errosVideo = 1;      // na tentativa, uma falha chega para voltar a JPEG
  comecarImagem();
}
/// Sem imagem de vídeo 4 s depois de a pedir: se já chegou vídeo, é o navegador que não o mostra → JPEG. Se não chegou
/// nada, é o Mac ou a ligação que estão lentos (JPEG seria mais pesado): espera até 12 s.
function vigiarVideo() {
  const r0 = videosRecebidos, m0 = videosMostrados, inicio = Date.now();
  const ver = () => {
    if (formato !== "video" || videosMostrados !== m0 || (temImagem() && !aTentarVideo)) return;
    if (ligacao.estado !== "ligado" || document.hidden) return;
    if (videosRecebidos === r0 && Date.now() - inicio < 11_500) { vigiaImagem = setTimeout(ver, 4000); return; }
    passarAJpeg();
  };
  vigiaImagem = setTimeout(ver, 4000);
}
function comecarImagem() {
  if (!estado) return;                                        // espera pelo primeiro estado (traz a versão do Elo no Mac)
  imagemPedida = true;
  clearTimeout(vigiaImagem);
  // Elo 0.5.6+: diz ao Mac a largura (px) que a imagem ocupa aqui, para não codificar mais do que se vê.
  const w = larguraVista(); larguraPedida = w;
  const novo = versaoMin(estado.versao, "0.5.12");                 // HEVC e Perfeita
  const qual = pref.qualidade === "perfeita" && !novo ? "nitida" : pref.qualidade;
  const q = versaoMin(estado.versao, "0.5.6") && w ? `${qual}@${w}` : qual;
  esperarChaveVideo = false;
  if (pref.formato === "jpeg") formato = "jpeg";
  else if (formato === "jpeg" && "VideoDecoder" in window && !videoImpossivel) formato = "video";   // voltou a escolher vídeo, ou nova tentativa
  if (formato === "video") vigiarVideo();
  const pedido = formato === "video" && novo && pref.formato === "hevc" && hevcPossivel && !hevcFalhou ? "hevc" : formato;
  if (versaoMin(estado.versao, "0.3.0")) ligacao.enviar(A.ecra(E.comecar(pedido, q)));
  else ligacao.enviar(A.ecra(E.iniciar()));
}

// Medidor (no menu): formato, imagens por segundo e dados por segundo.
const medida = { imagens: 0, bytes: 0, fps: 0, kbs: 0, formatoVisto: "", atrasos: [], atraso: null };
const tempos = new Map();     // contador → hora de captura no Mac
setInterval(() => {
  if (videoBomDesde && Date.now() - videoBomDesde > 60_000) { errosVideo = 0; tentativasVideo = 0; }
  medida.fps = medida.imagens; medida.kbs = Math.round(medida.bytes / 1024); medida.imagens = 0; medida.bytes = 0;
  const el = document.getElementById("medidor");
  if (medida.atrasos.length) { const a = medida.atrasos.sort((x, y) => x - y); medida.atraso = a[Math.floor(a.length / 2)]; medida.atrasos = []; }
  const ms = medida.atraso != null && medida.atraso >= 0 && medida.atraso < 5000 ? ` · ${Math.round(medida.atraso)} ms` : "";
  // Indicador discreto da ligação na pílula: verde (bom), amarelo (lento), vermelho (muito lento).
  const pil = document.getElementById("pilula");
  if (pil) pil.dataset.rede = medida.atraso == null || !medida.formatoVisto ? "" : medida.atraso < 150 ? "boa" : medida.atraso < 400 ? "media" : "ma";
  if (el) el.textContent = medida.formatoVisto ? `${medida.formatoVisto} · ${medida.fps} ${t("q.ips")} · ${medida.kbs} KB/s${ms}` : "—";
}, 1000);

function desenhar(fonte, w, h) {
  medida.imagens++;
  if (img.width !== w || img.height !== h) { img.width = w; img.height = h; ajustar(); }
  ctx.drawImage(fonte, 0, 0, w, h);
  if (!temImagem()) { img.classList.add("com-imagem"); ajustar(); }
}

function mostrarImagem(m) {
  ecraInfo = { largura: m.largura, altura: m.altura, erro: m.erro, toques: m.toques };
  if (m.erro === "gravacao") { avisoEcra("gravacao"); return; }
  if (m.erro === "pro") { clearTimeout(vigiaImagem); avisoEcra("pro"); return; }
  if (!m.imagem) return;
  const png = m.tipo === "png";                                   // imagem perfeita do ecrã parado (por cima do vídeo)
  medida.bytes += m.imagem.length * 0.75;
  if (!png) medida.formatoVisto = "JPEG " + m.largura + "×" + m.altura;
  const bin = atob(m.imagem), u8 = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
  createImageBitmap(new Blob([u8], { type: png ? "image/png" : "image/jpeg" })).then((bmp) => {
    if (png) medida.imagens--;                                    // não conta como imagem de vídeo no medidor
    desenhar(bmp, bmp.width, bmp.height); bmp.close(); confirmarImagem(m.contador);
    avisoEcra(m.toques === false ? "acess" : null);
  }).catch(() => confirmarImagem(m.contador));
}

/// Texto do codec HEVC a partir do hvcC (ISO/IEC 14496-15): hvc1.<perfil>.<compatibilidade>.<L|H><nível>.<restrições>
function codecHEVC(c) {
  const espaco = ["", "A", "B", "C"][c[1] >> 6], tier = (c[1] >> 5) & 1 ? "H" : "L", perfil = c[1] & 0x1f;
  let compat = ((c[2] << 24) | (c[3] << 16) | (c[4] << 8) | c[5]) >>> 0, inv = 0;
  for (let i = 0; i < 32; i++) { inv = (inv << 1) | (compat & 1); compat >>>= 1; }
  const restr = Array.from(c.slice(6, 12)); while (restr.length && restr[restr.length - 1] === 0) restr.pop();
  return [`hvc1`, `${espaco}${perfil}`, (inv >>> 0).toString(16), `${tier}${c[12]}`, ...restr.map((b) => b.toString(16).toUpperCase())].join(".");
}

async function prepararDecoder(cfg, hevc) {
  const chave = (hevc ? "h:" : "") + cfg.join(",");
  if (decoder && chave === configAtual && decoder.state === "configured") return true;
  const h = (n) => n.toString(16).padStart(2, "0");
  const codec = hevc ? codecHEVC(cfg) : `avc1.${h(cfg[1])}${h(cfg[2])}${h(cfg[3])}`;
  const config = { codec, description: cfg, optimizeForLatency: true, hardwareAcceleration: "prefer-hardware" };
  try {
    const sup = await VideoDecoder.isConfigSupported(config);
    if (!sup.supported) { delete config.hardwareAcceleration; if (!(await VideoDecoder.isConfigSupported(config)).supported) throw new Error(codec); }
  } catch {
    if (hevc) { hevcFalhou = true; comecarImagem(); return false; }   // sem HEVC → pede H.264
    videoSemSuporte = true; passarAJpeg(); return false;   // sem H.264 neste navegador → JPEG
  }
  try { decoder?.close(); } catch {}
  decoder = new VideoDecoder({
    output: (frame) => {
      videosMostrados++; aTentarVideo = false; videoBomDesde ||= Date.now();
      const n = frame.timestamp; desenhar(frame, frame.displayWidth, frame.displayHeight); frame.close(); confirmarImagem(n);
      const t0 = tempos.get(n); if (t0) { medida.atrasos.push(Date.now() - t0); tempos.delete(n); }
      if (tempos.size > 100) tempos.clear();
    },
    error: () => {
      decoder = null; configAtual = ""; videoBomDesde = 0;
      if (hevc && !hevcFalhou) { hevcFalhou = true; comecarImagem(); return; }       // HEVC falhou: H.264
      if (++errosVideo >= 2) passarAJpeg(); else comecarImagem();
    },   // pede outra imagem-chave; à 2.ª falha, JPEG
  });
  decoder.configure(config); configAtual = chave;
  return true;
}

let filaVideo = Promise.resolve();
let ultimoSeq = null;
function mostrarVideo(v) {
  ecraInfo = { largura: v.largura, altura: v.altura, toques: v.toques };
  if (formato !== "video") { confirmarImagem(v.contador); return; }          // vídeo que ainda vinha a caminho depois de passar a JPEG
  videosRecebidos++;
  const hevc = v.codec === "hevc";
  medida.bytes += v.dados.length * 0.75; medida.formatoVisto = (hevc ? "HEVC " : "H.264 ") + v.largura + "×" + v.altura;
  filaVideo = filaVideo.then(async () => {
    const bin = atob(v.dados), dados = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) dados[i] = bin.charCodeAt(i);
    if (v.config) {
      const c = atob(v.config), cfg = new Uint8Array(c.length);
      for (let i = 0; i < c.length; i++) cfg[i] = c.charCodeAt(i);
      if (!(await prepararDecoder(cfg, hevc))) return;
    }
    if (!decoder || decoder.state !== "configured") { confirmarImagem(v.contador); return; }
    // Atrasado: saltar uma imagem intermédia estragava a imagem até à chave seguinte. Agora salta-se até uma chave
    // nova (pedida ao Mac uma vez por segundo, no máximo).
    // Elo 0.5.23+: falta uma imagem de vídeo (número seguido) → as seguintes viriam estragadas até à próxima chave.
    const falta = v.seq != null && !v.chave && ultimoSeq != null && v.seq !== ultimoSeq + 1;
    if (v.seq != null) ultimoSeq = v.seq;
    if (v.chave) esperarChaveVideo = false;
    if (!v.chave && (falta || esperarChaveVideo || decoder.decodeQueueSize > 3)) {
      confirmarImagem(v.contador);
      if (!esperarChaveVideo || Date.now() - pedidoChave > 1000) { esperarChaveVideo = true; pedidoChave = Date.now(); comecarImagem(); esperarChaveVideo = true; }
      return;
    }
    if (v.tempo) tempos.set(v.contador, v.tempo);
    try { decoder.decode(new EncodedVideoChunk({ type: v.chave ? "key" : "delta", timestamp: v.contador, data: dados })); }
    catch { confirmarImagem(v.contador); passarAJpeg(); return; }
    avisoEcra(v.toques === false ? "acess" : null);
  }).catch(() => {});
}

let vigiaLargura = null;
window.addEventListener("resize", () => {
  clearTimeout(vigiaLargura);
  vigiaLargura = setTimeout(() => {
    const w = larguraVista();
    if (imagemPedida && larguraPedida && w && Math.abs(w - larguraPedida) / larguraPedida > 0.15) comecarImagem();
  }, 800);
});

// ---------- ecrã inteiro ----------
// Só fica a imagem do Mac. A barra volta quando o rato encosta à margem de cima e se demora lá um instante
// (a barra de menus do Mac também mora ali: passar por ela não pode tapá-la).
const soToque = matchMedia("(hover: none)").matches;
let inteiro = false, relogioBarra = null, relogioMargem = null;
const emInteiro = () => !!(document.fullscreenElement || document.webkitFullscreenElement);
function barraInteiro(v, demora = 0) {
  clearTimeout(relogioBarra);
  relogioBarra = setTimeout(() => {
    if (!v && (soToque || !$("#painelApps").hidden || !$("#painelLink").hidden)) return;
    $("#app").classList.toggle("com-barra", v);
  }, demora);
}
function alternarInteiro() {
  const r = document.documentElement;
  try {
    const p = emInteiro() ? (document.exitFullscreen || document.webkitExitFullscreen).call(document)
      : (r.requestFullscreen || r.webkitRequestFullscreen).call(r);
    p?.catch?.(() => {});
  } catch { /* o navegador não deixou: fica como está */ }
}
function mudouInteiro() {
  inteiro = emInteiro();
  $("#app").classList.toggle("inteiro", inteiro);
  const b = $("#barraEcra [data-barra=inteiro]");
  b.title = t(inteiro ? "g.inteiro.sair" : "g.inteiro"); b.setAttribute("aria-label", b.title); b.setAttribute("aria-pressed", String(inteiro));
  clearTimeout(relogioMargem); relogioMargem = null;
  if (inteiro) {
    barraInteiro(true);
    setTimeout(() => { if (inteiro) barraInteiro(false); }, 2500);
    // Onde o navegador deixa, Esc vai para o Mac e mantê-lo premido sai do ecrã inteiro.
    navigator.keyboard?.lock?.(["Escape"])?.catch(() => {});
  } else { barraInteiro(false); navigator.keyboard?.unlock?.(); }
  ajustar(); $("#palco").focus();
}
for (const e of ["fullscreenchange", "webkitfullscreenchange"]) document.addEventListener(e, mudouInteiro);
document.addEventListener("mousemove", (ev) => {
  if (!inteiro) return;
  if (ev.clientY <= 2 && !ev.buttons) { relogioMargem ??= setTimeout(() => barraInteiro(true), 450); return; }
  clearTimeout(relogioMargem); relogioMargem = null;
  if (ev.clientY > 70 && $("#app").classList.contains("com-barra")) barraInteiro(false, 500);
});

/// A imagem ocupa o maior tamanho possível no palco, sem cortar (muda quando o menu abre ou fecha).
function ajustar() {
  const palco = $("#palco").getBoundingClientRect();
  const w = img.width || 16, h = img.height || 10;
  // Ecrã inteiro: sem margens (num ecrã de toque a barra fica sempre à vista, por isso guarda-se o espaço dela).
  const margem = inteiro ? 0 : 16, cima = inteiro && !soToque ? 0 : 64;
  const s = Math.min((palco.width - margem * 2) / w, (palco.height - cima - margem) / h);
  img.style.width = Math.max(0, Math.floor(w * s)) + "px";
  img.style.height = Math.max(0, Math.floor(h * s)) + "px";
  img.style.marginTop = (cima - margem) + "px";
}
new ResizeObserver(ajustar).observe($("#palco"));

function avisoEcra(tipo) {
  const a = $("#avisoEcra");
  img.title = tipo === "acess" ? t("ecra.acess") : "";
  if (!tipo || tipo === "acess") { a.hidden = true; return; }
  if (tipo === "a-ligar" && temImagem()) return;
  const html = {
    // Esqueleto do ecrã do Mac (16:10) enquanto liga, em vez de uma roda a girar.
    "a-ligar": `<div class="esqueleto"><div class="esq-ecra"><span></span><span></span><span></span></div><p>${t("ecra.a.ligar")}</p></div>`,
    desligado: `<div><strong>${t("ecra.sem.ligacao.t")}</strong>${t("ecra.sem.ligacao")}</div>`,
    gravacao: `<div><strong>${t("ecra.gravacao.t")}</strong>${t("ecra.gravacao")}</div>`,
    pro: `<div><strong>${t("ecra.pro.t")}</strong>${t("ecra.pro")}<p><a class="botao" href="https://palmside.cloudlabsdev.com/${idioma.toLowerCase()}/#precos" target="_blank" rel="noopener">${t("ecra.pro.ver")}</a></p></div>`,
  }[tipo];
  if (html) { a.innerHTML = html; a.hidden = false; }
}

// Coordenadas entre 0 e 1 na imagem
function coords(ev) {
  const r = img.getBoundingClientRect();
  return [Math.min(1, Math.max(0, (ev.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (ev.clientY - r.top) / r.height))];
}
const enviarEcra = (e) => ligacao.enviarSo(A.ecra(e));

// ---------- modo de segurança (só ver) ----------
// Como na app: com o modo ligado, o ecrã do Mac fica trancado (só ver) até se carregar no cadeado.
// O menu tem o seu próprio cadeado, no topo, ao lado do alfinete.
// Volta a trancar ao sair deste separador ou ao fim de 3 minutos sem mexer.
let desbloqueado = false, relogioTrancar = null;
const bloqueado = () => pref.seguro && !desbloqueado;
function desenharCadeado() {
  const b = $("#cadeadoEcra");
  b.hidden = !pref.seguro;
  b.classList.toggle("aberto", desbloqueado);
  b.innerHTML = `<svg viewBox="0 0 24 24"><rect x="5" y="10" width="14" height="10" rx="2"/><path d="${desbloqueado ? "M8 10V7a4 4 0 0 1 7.5-2" : "M8 10V7a4 4 0 0 1 8 0v3"}"/></svg><span>${t(desbloqueado ? "seg.trancar" : "seg.abrir")}</span>`;
  b.title = t(desbloqueado ? "seg.desbloqueado" : "seg.soVer");
  b.setAttribute("aria-label", b.title);
  $("#app").classList.toggle("so-ver", bloqueado());
}
// Cadeado do menu: tranca só os botões, interruptores e deslizadores do menu (fica como se deixou).
const menuTrancado = () => pref.menuTrancado;
function desenharCadeadoMenu() {
  const b = $("#trancarMenu"), v = menuTrancado();
  b.setAttribute("aria-pressed", String(v));
  b.innerHTML = `<svg viewBox="0 0 24 24"><rect x="5" y="10" width="14" height="10" rx="2"/><path d="${v ? "M8 10V7a4 4 0 0 1 8 0v3" : "M8 10V7a4 4 0 0 1 7.5-2"}"/></svg>`;
  b.title = t(v ? "menu.trancado" : "menu.trancar"); b.setAttribute("aria-label", b.title);
  $("#conteudoMenu")?.classList.toggle("travado", v);
}
function lembrarCadeadoMenu() { const b = $("#trancarMenu"); b.classList.remove("lembrar"); void b.offsetWidth; b.classList.add("lembrar"); }
$("#trancarMenu").addEventListener("click", () => { pref.menuTrancado = !pref.menuTrancado; desenharCadeadoMenu(); });
function trancar(v) { desbloqueado = !v; clearTimeout(relogioTrancar); if (desbloqueado) mexeu(); desenharCadeado(); }
function mexeu() { if (!desbloqueado) return; clearTimeout(relogioTrancar); relogioTrancar = setTimeout(() => trancar(true), 3 * 60000); }
function lembrarCadeado() { if (inteiro) barraInteiro(true); const b = $("#cadeadoEcra"); b.classList.remove("lembrar"); void b.offsetWidth; b.classList.add("lembrar"); }
$("#cadeadoEcra").addEventListener("click", () => { trancar(desbloqueado); $("#palco").focus(); });
// O menu trancado: os botões, interruptores e deslizadores não respondem (exceto o grupo "Navegador").
for (const tipo of ["pointerdown", "click", "keydown"]) {
  $("#conteudoMenu").addEventListener(tipo, (ev) => {
    if (!menuTrancado() || ev.target.closest(".livre")) return;
    // Caixas de texto (link, procurar apps): escreve-se à vontade; só o envio para o Mac fica trancado.
    const texto = ev.target.closest('input[type="text"], input[type="search"], input[type="url"], input:not([type])');
    if (texto && !(tipo === "keydown" && ev.key === "Enter")) return;
    if (tipo === "keydown" && !["Enter", " ", "ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(ev.key)) return;
    if (!ev.target.closest("button, input, select, label, a")) return;
    ev.preventDefault(); ev.stopPropagation(); if (tipo !== "keydown" || ev.key === "Enter") lembrarCadeadoMenu();
  }, true);
}
$("#conteudoMenu").addEventListener("submit", (ev) => { if (menuTrancado()) { ev.preventDefault(); ev.stopPropagation(); lembrarCadeadoMenu(); } }, true);
for (const tipo of ["pointerdown", "keydown", "wheel"]) document.addEventListener(tipo, mexeu, { passive: true });

let premido = null, arrastar = false, ultimoMover = 0, moverPendente = null;
img.addEventListener("mousedown", (ev) => {
  if (ev.button !== 0) return;
  if (bloqueado()) { ev.preventDefault(); lembrarCadeado(); return; }
  ev.preventDefault(); $("#palco").focus();
  premido = { x: ev.clientX, y: ev.clientY, c: coords(ev) }; arrastar = false;
});
window.addEventListener("mousemove", (ev) => {
  if (!temImagem() || bloqueado()) return;
  const dentro = ev.target === img;
  if (premido && !arrastar && Math.hypot(ev.clientX - premido.x, ev.clientY - premido.y) > 4) {
    arrastar = true; enviarEcra(E.premir(...premido.c));
  }
  if (!dentro && !arrastar) return;
  // No máximo ~25 movimentos por segundo.
  moverPendente = coords(ev);
  const agora = performance.now();
  if (agora - ultimoMover > 40) { ultimoMover = agora; enviarEcra(E.mover(...moverPendente)); moverPendente = null; }
});
window.addEventListener("mouseup", (ev) => {
  if (!premido || ev.button !== 0) return;
  const c = coords(ev);
  if (arrastar) enviarEcra(E.largar(...c));
  else enviarEcra(ev.detail >= 2 ? E.duplo(...c) : E.toque(...c));
  premido = null; arrastar = false;
});
img.addEventListener("contextmenu", (ev) => { ev.preventDefault(); if (bloqueado()) { lembrarCadeado(); return; } enviarEcra(E.direito(...coords(ev))); });
let rolarAcum = [0, 0], rolarRelogio = null;
img.addEventListener("wheel", (ev) => {
  ev.preventDefault();
  if (bloqueado()) return;
  const f = ev.deltaMode === 1 ? 16 : ev.deltaMode === 2 ? 400 : 1;
  rolarAcum[0] -= ev.deltaX * f; rolarAcum[1] -= ev.deltaY * f;
  if (!rolarRelogio) rolarRelogio = setTimeout(() => {
    enviarEcra(E.rolar(Math.round(rolarAcum[0]), Math.round(rolarAcum[1]))); rolarAcum = [0, 0]; rolarRelogio = null;
  }, 50);
}, { passive: false });

// Teclado: o que se escreve com o ecrã focado vai para o Mac.
const ESPECIAIS = { Enter: "enter", Backspace: "apagar", Tab: "tab", Escape: "esc", ArrowLeft: "esquerda", ArrowRight: "direita",
  ArrowUp: "cima", ArrowDown: "baixo", Delete: "suprimir", Home: "inicio", End: "fim", PageUp: "pagcima", PageDown: "pagbaixo" };
for (let i = 1; i <= 12; i++) ESPECIAIS["F" + i] = "f" + i;
const CODIGOS = { Minus: "-", Equal: "=", BracketLeft: "[", BracketRight: "]", Backslash: "\\", Semicolon: ";", Quote: "'",
  Comma: ",", Period: ".", Slash: "/", Backquote: "`", Space: "espaco" };
function modificadores(ev) {
  const m = [];
  if (souMac ? ev.metaKey : ev.ctrlKey) m.push("cmd");          // no Windows, Ctrl faz de ⌘
  if (souMac ? ev.ctrlKey : ev.metaKey) m.push("ctrl");
  if (ev.altKey && !ev.getModifierState("AltGraph")) m.push("opt");
  if (ev.shiftKey) m.push("shift");
  return m;
}
let textoPendente = "", textoRelogio = null;
function escrever(s) {
  textoPendente += s; clearTimeout(textoRelogio);
  textoRelogio = setTimeout(() => { enviarEcra(E.texto(textoPendente)); textoPendente = ""; }, 30);
}
$("#palco").addEventListener("keydown", (ev) => {
  if (ev.target !== $("#palco")) return;
  if (bloqueado()) { if (ev.key.length === 1 || ESPECIAIS[ev.key]) { ev.preventDefault(); lembrarCadeado(); } return; }
  const m = modificadores(ev);
  if (m.includes("cmd") && ev.code === "KeyV") return;            // colar: vai pelo evento "paste" (texto deste computador)
  if (["Shift", "Control", "Alt", "Meta", "AltGraph", "CapsLock"].includes(ev.key)) return;
  let nome = ESPECIAIS[ev.key];
  if (!nome && (m.includes("cmd") || m.includes("ctrl") || m.includes("opt"))) {
    nome = ev.code.startsWith("Key") ? ev.code.slice(3).toLowerCase() : ev.code.startsWith("Digit") ? ev.code.slice(5) : CODIGOS[ev.code];
  }
  if (nome) { ev.preventDefault(); clearTimeout(textoRelogio); if (textoPendente) { enviarEcra(E.texto(textoPendente)); textoPendente = ""; }
    enviarEcra(E.tecla(nome, m)); return; }
  if (ev.key.length === 1 || [...ev.key].length === 1) { ev.preventDefault(); escrever(ev.key); }
});
$("#palco").addEventListener("paste", (ev) => {
  if (bloqueado()) { ev.preventDefault(); lembrarCadeado(); return; }
  const s = ev.clipboardData?.getData("text"); if (s) { ev.preventDefault(); enviarEcra(E.texto(s.slice(0, 5000))); }
});

// ---------- terminar sessão ----------
// O Mac deixa de autorizar este navegador (o servidor põe-no fora e não o deixa voltar) e as chaves daqui são apagadas.
// Não há forma de voltar a entrar com este navegador: só com um código novo, criado no iPhone ou no Mac.
async function terminarSessao() {
  if (ligacao.estado === "ligado" && versaoMin(estado?.versao, "0.3.1")) {
    await Promise.race([ligacao.enviar(A.esquecerEste()), new Promise((r) => setTimeout(r, 3000))]);
  }
  ligacao.fechar(true);
  await apagarTudo();
  location.replace(location.pathname + "?terminada=1");
}

// ---------- menu ----------
function aplicarMenu(aberto) {
  $("#app").classList.toggle("menu-aberto", aberto);
  $("#botaoMenu").setAttribute("aria-expanded", String(aberto));
  $("#fixar").setAttribute("aria-pressed", String(pref.fixo));
  // Acompanha a animação do menu para a imagem crescer/encolher com ele.
  const fim = performance.now() + 380; const passo = () => { ajustar(); if (performance.now() < fim) requestAnimationFrame(passo); }; passo();
}
$("#botaoMenu").addEventListener("click", () => aplicarMenu(!$("#app").classList.contains("menu-aberto")));
$("#fixar").addEventListener("click", () => { pref.fixo = !pref.fixo; aplicarMenu(true); });
// Menu não fixo: fecha quando se volta ao ecrã do Mac.
img.addEventListener("mousedown", () => { if (!pref.fixo && $("#app").classList.contains("menu-aberto")) aplicarMenu(false); });
document.addEventListener("keydown", (ev) => { if (ev.key === "Escape" && ev.target !== $("#palco") && !pref.fixo) aplicarMenu(false); });

const ic = {
  mochila: '<path d="M8 6V5a4 4 0 0 1 8 0v1"/><rect x="5" y="6" width="14" height="15" rx="4"/><path d="M9 13h6"/>',
  escudo: '<path d="M12 3l7 3v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6z"/><path d="M13 8l-3 5h4l-3 4"/>',
  ecra: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M4 4l16 12"/>',
  cadeado: '<rect x="5" y="10" width="14" height="10" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
  lua: '<path d="M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5z"/>',
  folha: '<path d="M5 19c0-9 6-14 15-14 0 9-5 15-14 15"/><path d="M5 19l7-7"/>',
  procurar: '<circle cx="11" cy="11" r="6"/><path d="M20 20l-4.5-4.5"/>',
  app: '<rect x="4" y="4" width="16" height="16" rx="4"/>',
  som: '<path d="M4 9v6h4l5 4V5L8 9z"/><path d="M16 9a4 4 0 0 1 0 6"/>',
  ficha: '<path d="M9 3v5M15 3v5"/><path d="M6 8h12v3a6 6 0 0 1-12 0z"/><path d="M12 17v4"/>',
  parar: '<circle cx="12" cy="12" r="9"/><rect x="9" y="9" width="6" height="6" rx="1"/>',
  ciclo: '<path d="M20 12a8 8 0 0 1-14 5.3M4 12a8 8 0 0 1 14-5.3"/><path d="M18 3v4h-4M6 21v-4h4"/>',
  cheia: '<rect x="3" y="7" width="16" height="10" rx="3"/><path d="M21 11v2"/><rect x="5.5" y="9.5" width="11" height="5" rx="1.5" fill="currentColor"/>',
  sol: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.4 1.4M17.6 17.6L19 19M5 19l1.4-1.4M17.6 6.4L19 5"/>',
};
const svg = (n) => `<svg viewBox="0 0 24 24">${ic[n]}</svg>`;
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

function desenharMenu() {
  // Menu curto (redesign 14 dez): bateria, Proteger bateria, Modo mochila e a qualidade da imagem.
  // Tudo o resto vive em "Mais definições…", uma segunda vista dentro do próprio menu.
  const linhaSw = (id, icone, rotulo) => `<label class="linha" id="${id}"><span class="ic">${svg(icone)}</span><span class="rotulo">${rotulo}<small></small></span><input type="checkbox" class="interruptor"></label>`;
  $("#conteudoMenu").innerHTML = `
    <div class="vista-menu" id="vPrincipal">
    <div class="bateria">
      <div class="anel"><svg viewBox="0 0 64 64"><circle class="fundo-anel" cx="32" cy="32" r="27"/><circle class="frente" id="anelFrente" cx="32" cy="32" r="27" stroke-dasharray="169.6" stroke-dashoffset="169.6"/></svg></div>
      <div><div class="pct" id="pct">—</div><div class="det" id="det"></div></div>
    </div>
    <section class="grupo" id="grupoAtu" hidden><div class="lista atualizacao"><strong id="atuTitulo"></strong><small id="atuTexto"></small>
      <div class="atu-botoes" id="atuBotoes"><button id="atuDepois">${t("atu.depois")}</button><button class="primario" id="atuAgora">${t("atu.agora")}</button></div></div></section>
    <section class="grupo"><div class="lista">
      ${linhaSw("bProteger", "escudo", t("a.proteger"))}
      ${linhaSw("bMochila", "mochila", t("a.mochila"))}
      ${linhaSw("bSempre", "ficha", t("sempre.titulo"))}
    </div></section>
    <section class="grupo"><h2>${t("q.qualidade")}</h2><div class="lista lista--qualidade">
      <div class="segmentado" id="segQualidade">
        ${["auto", "nitida", "perfeita", "rapida"].map((q) => `<button data-q="${q}" class="${pref.qualidade === q ? "ativo" : ""}">${t("q." + q)}</button>`).join("")}
      </div>
      <small class="medidor" id="medidor">—</small>
    </div></section>
    <section class="grupo livre"><div class="lista">
      <button class="linha" id="bMais"><span class="rotulo">${t("m.mais")}</span><span class="seta" aria-hidden="true">›</span></button>
      <button class="linha perigo" id="bTerminar"><span class="rotulo">${t("n.terminar")}</span></button>
    </div></section>
    </div>

    <div class="vista-menu" id="vMais" hidden>
    <button class="voltar livre" id="bVoltar"><span aria-hidden="true">‹</span> ${t("m.voltar")}</button>
    <h2 class="titulo-mais">${t("m.mais.t")}</h2>
    <section class="grupo" id="grupoModos"><h2>${t("g.bateria")}</h2>
      <div class="lista">
        <label class="linha"><span class="rotulo">${t("a.proteger")}<small id="notaProteger"></small></span><input type="checkbox" class="interruptor" data-def="limitarCarga"></label>
        <div class="linha estado-auto" id="estadoAuto" hidden><span class="rotulo"><b id="autoTitulo"></b><small id="autoPorque"></small></span></div>
      </div>
      <div id="blocoModos">
      <h2 class="sub-grupo">${t("b.modo")}</h2>
      <div class="lista">
        ${MODOS.map((m) => `<button class="linha modo" data-energia="${m}"><span class="ic">${svg(ICONE_MODO[m])}</span><span class="rotulo">${t("modo." + m)}${m === "auto" ? ` <em class="selo">${t("modos.recomendado")}</em>` : ""}</span><span class="visto">✓</span></button>`).join("")}
      </div>
      <h2 class="sub-grupo" id="tituloDefModo"></h2>
      <div class="lista">
        <label class="linha" id="linhaTotal" hidden><span class="rotulo">${t("modos.total.botao")}</span><input type="checkbox" class="interruptor" id="cTotal"></label>
        <div data-so="manter">${deslizador("limite", t("b.limite"), 20, 100, 5, " %")}<p class="nota-link nota-modo" id="notaAbaixo80" hidden>${t("carga.abaixo80")}</p></div>
        <div data-so="ciclo">${deslizador("cicloAlto", t("b.alto"), 50, 100, 5, " %")}${deslizador("cicloBaixo", t("b.baixo"), 15, 60, 5, " %")}</div>
      </div>
      </div>
    </section>
    <section class="grupo"><div class="lista">
      <label class="linha"><span class="rotulo">${t("a.poupanca")}</span><input type="checkbox" class="interruptor" id="cPoupanca"></label>
    </div></section>
    ${avancado()}
    <section class="grupo"><h2>${t("g.imagem")}</h2><div class="lista">
      <div class="linha linha--seg"><span class="rotulo">${t("q.formato")}</span>
        <div class="segmentado" id="segFormato">
          ${[["auto", t("q.auto")], ["h264", "H.264"], ["hevc", "HEVC"], ["jpeg", "JPEG"]].map(([f, n]) => `<button data-f="${f}" class="${pref.formato === f ? "ativo" : ""}">${n}</button>`).join("")}
        </div></div>
    </div></section>
    <section class="grupo" id="grupoQR" hidden><h2>${t("m.aparelhos")}</h2><div class="lista" id="listaQR"></div>
      <p class="nota-modo">${t("ap.so.navegadores")}</p></section>
    <section class="grupo livre"><h2>${t("g.navegador")}</h2><div class="lista">
      <label class="linha"><span class="rotulo">${t("seg.modo")}</span><input type="checkbox" class="interruptor" id="cSeguro"${pref.seguro ? " checked" : ""}></label>
      <div class="linha"><span class="rotulo">${t("n.nome")}</span><span class="valor" id="nomeNav"></span></div>
    </div></section>
    <a class="guia-link" href="https://palmside.cloudlabsdev.com/${idioma.toLowerCase()}/guia/" target="_blank" rel="noopener">${t("m.guia")} ↗</a>
    </div>
  `;
  ligarMenu();
  atualizarMenu();
  if (apps) desenharApps(); else ligacao.enviar(A.ecra(E.listarApps()));
  if (aparelhos) desenharAparelhos(); else pedirAparelhos();
  identidade().then((id) => { const n = $("#nomeNav"); if (n) n.textContent = id.nome; });
}
/// Mostra o menu principal ou "Mais definições…".
function vistaMenu(mais) {
  $("#vPrincipal").hidden = mais; $("#vMais").hidden = !mais;
  $("#conteudoMenu").scrollTop = 0;
  (mais ? $("#bVoltar") : $("#bMais"))?.focus({ preventScroll: true });
}

// Modos de energia (Mac 0.4.0+ conhece o automático).
const MODOS = ["auto", "manter", "ciclo"];   // "Sem limite" = Proteger bateria desligado
const ICONE_MODO = { auto: "ficha", manter: "parar", ciclo: "ciclo", total: "cheia" };
function modoAtual(d) { return !d.limitarCarga ? "total" : d.automatico ? "auto" : d.modoCarga === "ciclo" ? "ciclo" : "manter"; }
function escolherModo(m) {
  const d = { total: { limitarCarga: false }, auto: { limitarCarga: true, automatico: true, modoCarga: "manter" },
    manter: { limitarCarga: true, automatico: false, modoCarga: "manter", avancado: true },
    ciclo: { limitarCarga: true, automatico: false, modoCarga: "ciclo", avancado: true } }[m];
  if (m !== "auto") d.cargaTotal = false;
  mudarDefs(d);
}
/// Substitui %d, %.0f, %.1f e %% pela ordem, como no Swift.
function fmt(s, ...v) { let i = 0; return s.replace(/%(\.\d)?([df%])/g, (_, p, c) => c === "%" ? "%" : c === "d" ? String(v[i++]) : Number(v[i++]).toFixed(p ? +p[1] : 0)); }
/// Markdown mínimo dos textos do guia: **negrito**, *itálico* e mudanças de linha.
function md(s) { return esc(s).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/\*(.+?)\*/g, "<i>$1</i>").replace(/\n/g, "<br>"); }
function textoAuto(s) {
  const e = s.auto, a = 80;
  const titulo = { aCarregar: fmt(t("auto.e.carregar"), a), emRepouso: fmt(t("auto.e.repouso"), s.percentagem), aArrefecer: t("auto.e.arrefecer"),
    cargaTotal: t("auto.e.total"), naBateria: t("bat.bateria"), critica: t("bat.carregar") }[e];
  let porque = { aCarregar: fmt(t("auto.p.carregar"), a), emRepouso: t("auto.p.repouso"), aArrefecer: fmt(t("auto.p.arrefecer"), s.temperatura, 33),
    cargaTotal: t("auto.p.total"), naBateria: fmt(t("auto.p.bateria"), a), critica: t("auto.p.critica") }[e];
  if (porque && s.carregadorFraco) porque += " " + t("auto.p.fraco");
  return titulo ? { titulo, porque } : null;
}

function interruptor(id, rotulo, sub) {
  return `<label class="linha"><span class="rotulo">${rotulo}${sub ? `<small>${sub}</small>` : ""}</span><input type="checkbox" class="interruptor" data-def="${id}"></label>`;
}
function deslizador(id, rotulo, min, max, passo, sufixo) {
  return `<div class="linha" style="flex-wrap:wrap"><span class="rotulo">${rotulo}</span><span class="valor" data-valor="${id}"></span>
    <input type="range" data-def="${id}" min="${min}" max="${max}" step="${passo}" data-sufixo="${sufixo}"></div>`;
}
function avancado() {
  const horas = [0, 1, 2, 4, 8, 12].map((h) => `<option value="${h}">${h ? h + " " + t("m.h") : t("m.sem")}</option>`).join("");
  return `
    <section class="grupo" id="grupoMochila"><h2>${t("g.mochila")}</h2><div class="lista">
      <label class="linha"><span class="rotulo">${t("m.horas")}</span><select data-def="mochilaHoras">${horas}</select></label>
      ${deslizador("mochilaBateriaMin", t("m.min"), 10, 40, 5, " %")}
      ${interruptor("mochilaTempAtiva", t("m.temp"))}
      ${deslizador("mochilaTempMax", t("m.tempmax"), 40, 50, 1, " °C")}
      ${interruptor("apagarAoFechar", t("m.apagar"), t("mochila.apagar.nota"))}
    </div></section>
    <section class="grupo"><h2>${t("g.avisos")}</h2><div class="lista">
      ${interruptor("avisoLimite", t("v.limite"))}${interruptor("avisoCiclo", t("v.ciclo"))}${interruptor("avisoTemp", t("v.temp"))}
      ${deslizador("avisoTempMax", t("v.tempmax"), 35, 50, 1, " °C")}
      ${interruptor("avisoQuente", t("v.quente"))}${interruptor("avisoAcordado", t("v.acordado"))}
    </div></section>
    <section class="grupo"><h2>${t("g.internet")}</h2><div class="lista">
      ${interruptor("religarWiFi", t("i.religar"), t("i.religar.sub"))}${interruptor("religarAbertas", t("i.abertas"), t("i.abertas.sub"))}
    </div></section>`;
}

// ---------- aparelhos por código QR (Elo 0.5.16+) ----------
let aparelhos = null, aparelhosPedidos = false, meuID = null;
identidade().then((i) => { meuID = i?.telefoneID ?? null; if (aparelhos) desenharAparelhos(); }).catch(() => {});
function pedirAparelhos() {
  if (ligacao.estado !== "ligado" || !versaoMin(estado?.versao, "0.5.16")) return;
  aparelhosPedidos = true; ligacao.enviar(A.aparelhos());
}
function desenharAparelhos() {
  const g = $("#grupoQR"), l = $("#listaQR");
  if (!g || !l || !aparelhos) return;
  g.hidden = false; l.replaceChildren();
  const rel = new Intl.RelativeTimeFormat(document.documentElement.lang || undefined, { numeric: "auto" });
  const quando = (d) => {
    const min = Math.round((new Date(d) - Date.now()) / 60000);
    return Math.abs(min) < 60 ? rel.format(min, "minute") : Math.abs(min) < 1440 ? rel.format(Math.round(min / 60), "hour") : rel.format(Math.round(min / 1440), "day");
  };
  for (const a of aparelhos) {
    const linha = document.createElement("div"); linha.className = "linha aparelho";
    const rot = document.createElement("span"); rot.className = "rotulo";
    const sub = document.createElement("small");
    // "visto" e "desde" chegam como segundos desde 2001 (datas do Swift).
    const data = (v) => new Date((v + 978307200) * 1000);
    sub.textContent = [a.modelo && a.modelo !== a.nome ? a.modelo : null, a.id === meuID ? t("ap.este") : null,
      a.ligado ? t("ap.ligado") : t("ap.visto").replace("%s", quando(data(a.visto ?? a.desde)))].filter(Boolean).join(" · ");
    rot.append(a.nome, sub); linha.append(rot);
    // O navegador só pode tirar o acesso a outros navegadores; o iPhone e o iPad tiram-se na app ou no Mac.
    if (a.id !== meuID && a.tipo === "navegador") {
      const b = document.createElement("button"); b.type = "button"; b.className = "mini-perigo";
      const s = document.createElement("span"); s.textContent = t("ap.terminar"); b.append(s);
      b.onclick = () => confirmar(b, () => {
        aparelhos = aparelhos.filter((x) => x.id !== a.id); desenharAparelhos();
        ligacao.enviar(A.esquecerAparelho(a.id)); setTimeout(pedirAparelhos, 600);
      });
      linha.append(b);
    }
    l.append(linha);
  }
}

function confirmar(botao, acao) {
  if (botao.classList.contains("confirmar")) { botao.classList.remove("confirmar"); botao.querySelector("span").textContent = botao.dataset.rotulo; acao(); return; }
  botao.dataset.rotulo = botao.querySelector("span").textContent;
  botao.classList.add("confirmar"); botao.querySelector("span").textContent = t("a.confirmar");
  setTimeout(() => { if (botao.classList.contains("confirmar")) { botao.classList.remove("confirmar"); botao.querySelector("span").textContent = botao.dataset.rotulo; } }, 3000);
}

let defRelogio = null, defPendente = null;
function mudarDef(chave, valor) { mudarDefs({ [chave]: valor }); }
function mudarDefs(mudancas) {
  if (!estado?.definicoes) return;
  // A carga total só vai quando é mudada agora (um valor antigo podia voltar a ligá-la no Mac).
  const base = { ...(defPendente || estado.definicoes) };
  if (!defPendente && !("cargaTotal" in mudancas)) delete base.cargaTotal;
  defPendente = { ...base, ...mudancas };
  estado.definicoes = defPendente; atualizarMenu();
  clearTimeout(defRelogio);
  defRelogio = setTimeout(() => { ligacao.enviar(A.definicoes(defPendente)); defPendente = null; }, 350);
}

function ligarMenu() {
  const c = $("#conteudoMenu");
  const sw = (id) => $(id + " input");
  sw("#bMochila").onchange = (e) => {
    if (!estado) return;
    // Desligar com a tampa fechada põe o Mac a dormir: pergunta antes.
    if (estado.mochila && estado.tampaFechada && !confirm(t("mochila.dormir"))) { e.target.checked = true; return; }
    ligacao.enviar(A.mochila(e.target.checked));
  };
  $("#atuAgora").onclick = () => responderAtualizacao(true); $("#atuDepois").onclick = () => responderAtualizacao(false);
  sw("#bProteger").onchange = (e) => estado && ligacao.enviar(A.protegerBateria(e.target.checked));
  sw("#bSempre").onchange = (e) => estado && ligacao.enviar(A.sempreLigado(e.target.checked));
  $("#bMais").onclick = () => vistaMenu(true);
  $("#bVoltar").onclick = () => vistaMenu(false);
  for (const b of c.querySelectorAll("[data-energia]")) b.onclick = () => escolherModo(b.dataset.energia);
  $("#cTotal").onchange = (e) => mudarDefs({ cargaTotal: e.target.checked });
  $("#cPoupanca").onchange = (e) => estado && ligacao.enviar(A.poupanca(e.target.checked));
  for (const b of c.querySelectorAll("[data-f]")) b.onclick = () => {
    pref.formato = b.dataset.f; hevcFalhou = false;
    if (!videoSemSuporte) { videoImpossivel = false; errosVideo = 0; tentativasVideo = 0; clearTimeout(relogioVideo); }
    for (const o of c.querySelectorAll("[data-f]")) o.classList.toggle("ativo", o === b);
    if (formato === "video" && b.dataset.f !== "hevc") { try { decoder?.close(); } catch {} decoder = null; configAtual = ""; }
    comecarImagem();
  };
  for (const b of c.querySelectorAll("[data-q]")) b.onclick = () => {
    pref.qualidade = b.dataset.q;
    for (const o of c.querySelectorAll("[data-q]")) o.classList.toggle("ativo", o === b);
    comecarImagem();
  };
  for (const el of c.querySelectorAll("[data-def]")) {
    const k = el.dataset.def;
    el.addEventListener(el.type === "range" ? "input" : "change", () => {
      const v = el.type === "checkbox" ? el.checked : el.tagName === "SELECT" ? (k === "modoCarga" ? el.value : +el.value) : +el.value;
      mudarDef(k, v);
    });
  }
  $("#bTerminar").onclick = (e) => confirmar(e.currentTarget, terminarSessao);
  $("#cSeguro").onchange = (e) => { pref.seguro = e.target.checked; desbloqueado = false; desenharCadeado(); };
  desenharCadeado(); desenharCadeadoMenu();
}

// ---------- atualização da app do Mac (Palmside 0.5.33+): só com um Sim quando isso pode cortar o acesso ----------
let atu = null;            // { de: versão antiga, desde: hora, fim: "feita" | "semvolta" } enquanto o Mac se atualiza
let atuRespondida = null;
function mostrarAtualizacao(s) {
  const g = $("#grupoAtu"); if (!g) return;
  if (atu && s && s.versao !== atu.de && !atu.fim) { atu.fim = "feita"; setTimeout(() => { atu = null; mostrarAtualizacao(estado); }, 5000); }
  else if (atu?.fim === "semvolta" && s && ligacao.estado === "ligado") atu = null;
  const p = s?.atualizacao && s.atualizacao.versao !== atuRespondida ? s.atualizacao : null;
  g.hidden = !atu && !p;
  if (g.hidden) return;
  $("#atuBotoes").hidden = !!atu; $("#atuTexto").hidden = !!atu;
  $("#atuTitulo").textContent = atu ? t(atu.fim ? "atu." + atu.fim : "atu.curso") : t("atu.pronta");
  if (p && !atu) { $("#atuTexto").textContent = p.falta ? t("atu." + p.falta) : `Palmside ${p.versao}`; $("#atuAgora").disabled = !!p.falta; }
}
function responderAtualizacao(sim) {
  const p = estado?.atualizacao; if (!p) return;
  if (!sim) { atuRespondida = p.versao; ligacao.enviar(A.atualizar(false)); mostrarAtualizacao(estado); return; }
  if (p.risco && !confirm(`${t("atu.titulo")}\n\n${t("atu.risco")}`)) return;
  atu = { de: estado.versao }; ligacao.enviar(A.atualizar(true)); mostrarAtualizacao(estado);
  setTimeout(() => { if (atu && !atu.fim) { if (ligacao.estado === "ligado") atu = null; else atu.fim = "semvolta"; mostrarAtualizacao(ligacao.estado === "ligado" ? estado : null); } }, 60_000);
}

function atualizarMenu() {
  if (!estado || !$("#pct")) return;
  const s = estado;
  $("#pct").innerHTML = `${s.percentagem}<small> %</small>`;
  $("#anelFrente").setAttribute("stroke-dashoffset", String(169.6 * (1 - s.percentagem / 100)));
  const fonte = s.aDescarregar ? t("bat.ciclo") : s.aCarregar ? t("bat.carregar") : s.naCorrente ? t("bat.corrente") : t("bat.bateria");
  $("#det").textContent = `${fonte} · ${s.temperatura.toFixed(0)} °C · ${t("bat.saude")} ${s.saude} %`;
  $("#subEstado").textContent = `${s.percentagem} % · ${fonte}`;
  mostrarAtualizacao(s);
  // Macs sem bateria (iMac, Mac mini, …): sem anel, sem mochila nem modos; em vez disso "Sempre ligado".
  const sem = s.semBateria === true;
  // Uma linha do menu com interruptor: liga/desliga e o texto pequeno por baixo.
  const marcar = (id, on, sub) => { const b = $(id); if (!b) return; const i = b.querySelector("input"); if (i && document.activeElement !== i) i.checked = !!on; const sm = b.querySelector("small"); if (sm && sub !== undefined) sm.textContent = sub; };
  for (const id of ["#bMochila", "#bProteger", "#grupoModos"]) { const el = $(id); if (el) el.hidden = sem; }
  if (document.activeElement !== $("#cPoupanca")) $("#cPoupanca").checked = !!s.poupanca;
  $("#bSempre").hidden = !sem;
  $(".bateria .anel").hidden = sem;
  if (sem) {
    const sl = s.sempreLigado === true;
    $("#pct").innerHTML = `<span class="modelo">${esc(s.modelo || "Mac")}</span>`;
    if ($("#grupoMochila")) $("#grupoMochila").hidden = true;
    $("#det").textContent = t(sl ? "sempre.ligado" : "sempre.desligado");
    $("#subEstado").textContent = s.modelo || "Mac";
    marcar("#bSempre", sl, t(sl ? "sempre.ligado" : "sempre.desligado"));
    return;
  }
  marcar("#bMochila", s.mochila, s.ajudantePorAprovar ? t("mochila.aprovar.mac") : t(s.mochila ? "ligado" : "desligado"));
  const d0 = s.definicoes, modo = d0 ? modoAtual(d0) : null, ta = textoAuto(s);
  // Por baixo de "Proteger bateria": o modo e os valores ("Sempre na corrente · 80 %", "85 %", "90 → 20 %").
  const resumoModo = !d0 ? (s.limite ? `${s.limite} %` : "") : modo === "auto" ? `${t("modo.auto")} · 80 %` : modo === "manter" ? `${d0.limite} %`
    : modo === "ciclo" ? `${d0.cicloAlto} → ${d0.cicloBaixo} %` : "";
  marcar("#bProteger", s.protegerBateria, s.protegerBateria ? resumoModo : t("desligado"));
  if (ta) $("#det").textContent = `${ta.titulo} · ${s.temperatura.toFixed(0)} °C · ${t("bat.saude")} ${s.saude} %`;
  if ($("#grupoModos")) {
    $("#grupoModos").hidden = !d0;
    $("#estadoAuto").hidden = !(modo === "auto" && ta);
    $("#blocoModos").hidden = modo === "total";
    $("#notaProteger").textContent = modo === "total" ? t("modo.total.x") : resumoModo;
    if (modo !== "total") $("#tituloDefModo").textContent = t("modo." + modo);
    if (ta) { $("#autoTitulo").textContent = ta.titulo; $("#autoPorque").textContent = ta.porque + (s.ciclosMes != null ? " · " + fmt(t("modos.ciclosmes"), s.ciclosMes) : ""); }
    $("#linhaTotal").hidden = modo !== "auto";
    if (document.activeElement !== $("#cTotal")) $("#cTotal").checked = !!d0?.cargaTotal;
    for (const b of document.querySelectorAll("[data-energia]")) {
      b.classList.toggle("escolhido", b.dataset.energia === modo);
      b.setAttribute("aria-pressed", String(b.dataset.energia === modo));
      if (b.dataset.energia === "auto") b.hidden = d0 && d0.automatico == null;   // Mac anterior a 0.4.0
    }
  }
  const d = s.definicoes;
  if (d) for (const el of document.querySelectorAll("#conteudoMenu [data-def]")) {
    const v = d[el.dataset.def]; if (v === undefined || document.activeElement === el) continue;
    if (el.type === "checkbox") el.checked = !!v; else el.value = String(v);
    const val = document.querySelector(`[data-valor="${el.dataset.def}"]`); if (val) val.textContent = v + (el.dataset.sufixo || "");
  }
  if (d) for (const el of document.querySelectorAll("[data-so]")) el.hidden = el.dataset.so !== modoAtual(d);
  if (d && $("#notaAbaixo80")) $("#notaAbaixo80").hidden = !(d.limite < 80);
}

function desenharApps() {
  const l = $("#listaApps"); if (!l || !apps) return;
  const f = filtroApps.trim().toLowerCase();
  const lista = apps.filter((a) => !f || a.nome.toLowerCase().includes(f)).slice(0, 200);
  l.innerHTML = lista.map((a, i) => `<button class="linha" data-i="${i}"><span class="ic">${svg("app")}</span><span class="rotulo">${esc(a.nome)}</span></button>`).join("");
  for (const b of l.querySelectorAll("button")) b.onclick = () => { enviarEcra(E.abrirApp(lista[+b.dataset.i].caminho)); mostrarApps(false); $("#palco").focus(); };
}

function mostrarLink(v) {
  const p = $("#painelLink"); p.hidden = !v;
  $("#barraEcra [data-barra=link]").setAttribute("aria-expanded", String(v));
  if (v) { $("#notaLink").textContent = t("l.nota"); $("#campoLink").focus(); }
}
// ---------- Barra junto ao ecrã: Apps, Spotlight e Trocar de app ----------
function mostrarApps(v) {
  const p = $("#painelApps"); p.hidden = !v;
  $("#barraEcra [data-barra=apps]").setAttribute("aria-expanded", String(v));
  if (v) { if (!apps && ligacao.estado === "ligado") ligacao.enviar(A.ecra(E.listarApps())); desenharApps(); $("#pApps").value = filtroApps; $("#pApps").focus(); }
}
(() => {
  const barra = $("#barraEcra");
  barra.setAttribute("aria-label", t("g.teclas"));
  const nomes = { apps: t("g.apps"), spotlight: t("t.spotlight"), trocar: t("t.apps"), link: t("g.link"), inteiro: t("g.inteiro") };
  // O Safari do iPhone não deixa pôr uma página em ecrã inteiro: aí o botão não aparece.
  barra.querySelector("[data-barra=inteiro]").hidden = !(document.fullscreenEnabled || document.webkitFullscreenEnabled);
  for (const b of barra.querySelectorAll("[data-barra]")) {
    b.title = nomes[b.dataset.barra]; b.setAttribute("aria-label", nomes[b.dataset.barra]);
    b.addEventListener("click", () => {
      if (b.dataset.barra === "inteiro") return alternarInteiro();
      if (bloqueado()) { lembrarCadeado(); return; }
      if (b.dataset.barra === "apps") { mostrarLink(false); return mostrarApps($("#painelApps").hidden); }
      if (b.dataset.barra === "link") { mostrarApps(false); return mostrarLink($("#painelLink").hidden); }
      mostrarApps(false); mostrarLink(false);
      enviarEcra(b.dataset.barra === "spotlight" ? E.tecla("espaco", ["cmd"]) : E.tecla("tab", ["cmd"]));
      $("#palco").focus();
    });
  }
  $("#pApps").placeholder = t("apps.procurar");
  $("#pApps").addEventListener("input", (e) => { filtroApps = e.target.value; desenharApps(); });
  $("#pApps").addEventListener("keydown", (e) => { if (e.key === "Escape") mostrarApps(false); });
  document.addEventListener("pointerdown", (e) => { if (!$("#painelApps").hidden && !e.target.closest("#painelApps, #barraEcra")) mostrarApps(false); });
  document.addEventListener("pointerdown", (e) => { if (!$("#painelLink").hidden && !e.target.closest("#painelLink, #barraEcra")) mostrarLink(false); });
  // Abrir um link no Mac (antes estava no menu): fica junto ao ecrã, ao lado de Apps.
  $("#campoLink").placeholder = t("l.placeholder");
  $("#campoLink").addEventListener("keydown", (e) => { if (e.key === "Escape") mostrarLink(false); });
  $("#painelLink").addEventListener("submit", async (e) => {
    e.preventDefault();
    if (bloqueado()) { lembrarCadeado(); return; }
    const campo = $("#campoLink"), url = campo.value.trim(); if (!url) return;
    const r = await ligacao.enviar(A.abrirLink(url));
    $("#notaLink").textContent = r && r.ok ? t("l.aberto") : t("l.erro");
    if (r && r.ok) { campo.value = ""; setTimeout(() => mostrarLink(false), 700); $("#palco").focus(); }
  });
})();

// Ao voltar a esta página, retoma a imagem; ao sair, pára-a (poupa a bateria do Mac).
document.addEventListener("visibilitychange", () => {
  if (document.hidden && desbloqueado) trancar(true);
  if (!document.hidden) ligacao.jaAgora();
  if (ligacao.estado !== "ligado") return;
  if (document.hidden) ligacao.enviar(A.ecra(E.parar())); else comecarImagem();
});
window.addEventListener("pagehide", () => { if (ligacao.estado === "ligado") ligacao.enviar(A.ecra(E.parar())); });

// Só em testes locais (localhost/#demo): dados de exemplo, sem Mac.
if (location.hostname === "localhost" && location.hash.startsWith("#demo")) {
  mostrarApp();
  estado = { nome: "MacBook Air", percentagem: 83, aCarregar: false, naCorrente: true, temperatura: 29, saude: 100, ciclos: 68,
    protegerBateria: true, limite: 80, mochila: true, poupanca: false, volume: 0.4, brilho: 0.6, silenciado: false,
    auto: "emRepouso", ciclosMes: 1.2,
    definicoes: { automatico: true, limitarCarga: true, avancado: true, modoCarga: "manter", limite: 80, cicloAlto: 90, cicloBaixo: 20, aDescarregar: true,
      mochilaHoras: 0, mochilaBateriaMin: 10, mochilaTempAtiva: false, mochilaTempMax: 45, apagarAoFechar: true, bloquearAoFechar: false,
      avisoLimite: true, avisoCiclo: true, avisoTemp: true, avisoTempMax: 40, avisoQuente: true, avisoAcordado: true, religarWiFi: true, religarAbertas: false } };
  if (location.hash === "#demo-mini") Object.assign(estado, { semBateria: true, sempreLigado: true, modelo: "Mac mini (2024)" });
  if (location.hash === "#demo-atu") Object.assign(estado, { versao: "0.5.33", tampaFechada: true, atualizacao: { versao: "0.5.34", risco: true } });
  apps = ["Calculator", "Calendar", "Notes", "Safari", "Xcode"].map((n) => ({ nome: n, caminho: "/Applications/" + n + ".app" }));
  $("#nomeMac").textContent = estado.nome; desenharMenu();
  $("#pilula").classList.add("ligado"); $("#pilulaTexto").textContent = estado.nome;
  const demo = new Image(); demo.onload = () => { desenhar(demo, demo.naturalWidth, demo.naturalHeight); avisoEcra(null); }; demo.src = "/assets/img/mochila-pt-escuro.jpg";
} else arrancar();
