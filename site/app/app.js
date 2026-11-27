// Elo no navegador: o ecrã do Mac ao centro; menu à esquerda com o mesmo que a app do iPhone.
import { Ligacao, A, E, conviteDoCodigo, lerConvite, limparCodigo, macGuardado, esquecerMac, identidade } from "./ligacao.js";
import { TEXTOS } from "./textos.js";

// ---------- idioma ----------
const idioma = (navigator.language || "pt").toLowerCase().startsWith("pt") ? "pt" : "en";
const T = TEXTOS[idioma] || TEXTOS.en;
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
  get modo() { return localStorage.getItem("elo.modo") || "simples"; }, set modo(v) { localStorage.setItem("elo.modo", v); },
  get fixo() { return localStorage.getItem("elo.fixo") === "1"; }, set fixo(v) { localStorage.setItem("elo.fixo", v ? "1" : "0"); },
  get qualidade() { return localStorage.getItem("elo.qualidade") || "auto"; }, set qualidade(v) { localStorage.setItem("elo.qualidade", v); },
};

// ---------- arranque ----------
async function arrancar() {
  // Link de emparelhamento colado no endereço (#elo://emparelhar?…): só fica nesta página, nunca vai para o servidor.
  if (location.hash.startsWith("#elo://")) {
    const c = lerConvite(decodeURIComponent(location.hash.slice(1)));
    history.replaceState(null, "", location.pathname);
    if (c) { mostrarApp(); const r = await ligacao.emparelhar(c); if (!r.ok) mostrarEmparelhar(t("emp.erro.recusado")); return; }
  }
  if (await macGuardado()) { mostrarApp(); ligacao.ligar().catch(falhou); } else mostrarEmparelhar();
}
// Nada pode ficar preso em silêncio: um erro inesperado volta ao ecrã de ligar, com o motivo.
function falhou(e) { console.error(e); mostrarEmparelhar(t("emp.erro.cofre") + (e?.message ? ` (${e.name || ""}: ${e.message})` : "")); }
window.addEventListener("unhandledrejection", (ev) => falhou(ev.reason));

function mostrarEmparelhar(erro) {
  $("#app").hidden = true; $("#emparelhar").hidden = false;
  $("#erroEmp").textContent = erro || "";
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
  const mostrar = () => { $("#meuCodigo").textContent = codigo.slice(0, 4) + "-" + codigo.slice(4); };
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
    $("#erroEmp").textContent = t(err.message === "rede" ? "emp.erro.rede" : "emp.erro.codigo");
  } finally { botao.disabled = false; }
});

// ---------- ligação ----------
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
  } else if (s === "desligado") avisoEcra("desligado");
});

ligacao.addEventListener("resposta", (e) => {
  const r = e.detail;
  if (r.estado) { estado = r.estado; $("#nomeMac").textContent = estado.nome; atualizarMenu(); if (!imagemPedida && ligacao.estado === "ligado") comecarImagem(); }
  if (r.apps) { apps = r.apps; desenharApps(); }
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
let decoder = null, configAtual = "";
const confirmarImagem = (n) => ligacao.enviarSo(A.ecra(E.recebi(n)));
// Macs com Elo anterior a 0.3.0 não conhecem "comecar": usam o pedido antigo (JPEG).
const versaoMin = (v, min) => { const a = String(v || "0").split(".").map(Number), b = min.split(".").map(Number); for (let i = 0; i < 3; i++) { if ((a[i] || 0) !== b[i]) return (a[i] || 0) > b[i]; } return true; };
let imagemPedida = false;
function comecarImagem() {
  if (!estado) return;                                        // espera pelo primeiro estado (traz a versão do Elo no Mac)
  imagemPedida = true;
  if (versaoMin(estado.versao, "0.3.0")) ligacao.enviar(A.ecra(E.comecar(formato, pref.qualidade)));
  else ligacao.enviar(A.ecra(E.iniciar()));
}

// Medidor (no menu): formato, imagens por segundo e dados por segundo.
const medida = { imagens: 0, bytes: 0, fps: 0, kbs: 0, formatoVisto: "", atrasos: [], atraso: null };
const tempos = new Map();     // contador → hora de captura no Mac
setInterval(() => {
  medida.fps = medida.imagens; medida.kbs = Math.round(medida.bytes / 1024); medida.imagens = 0; medida.bytes = 0;
  const el = document.getElementById("medidor");
  if (medida.atrasos.length) { const a = medida.atrasos.sort((x, y) => x - y); medida.atraso = a[Math.floor(a.length / 2)]; medida.atrasos = []; }
  const ms = medida.atraso != null && medida.atraso >= 0 && medida.atraso < 5000 ? ` · ${Math.round(medida.atraso)} ms` : "";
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
  if (!m.imagem) return;
  medida.bytes += m.imagem.length * 0.75; medida.formatoVisto = "JPEG " + m.largura + "×" + m.altura;
  const bin = atob(m.imagem), u8 = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
  createImageBitmap(new Blob([u8], { type: "image/jpeg" })).then((bmp) => {
    desenhar(bmp, bmp.width, bmp.height); bmp.close(); confirmarImagem(m.contador);
    avisoEcra(m.toques === false ? "acess" : null);
  }).catch(() => confirmarImagem(m.contador));
}

async function prepararDecoder(cfg) {
  const chave = cfg.join(",");
  if (decoder && chave === configAtual && decoder.state === "configured") return true;
  const h = (n) => n.toString(16).padStart(2, "0");
  const config = { codec: `avc1.${h(cfg[1])}${h(cfg[2])}${h(cfg[3])}`, description: cfg, optimizeForLatency: true, hardwareAcceleration: "prefer-hardware" };
  try {
    const sup = await VideoDecoder.isConfigSupported(config);
    if (!sup.supported) { delete config.hardwareAcceleration; if (!(await VideoDecoder.isConfigSupported(config)).supported) throw new Error("h264"); }
  } catch {
    formato = "jpeg"; comecarImagem(); return false;                  // sem H.264 neste navegador → JPEG
  }
  try { decoder?.close(); } catch {}
  decoder = new VideoDecoder({
    output: (frame) => {
      const n = frame.timestamp; desenhar(frame, frame.displayWidth, frame.displayHeight); frame.close(); confirmarImagem(n);
      const t0 = tempos.get(n); if (t0) { medida.atrasos.push(Date.now() - t0); tempos.delete(n); }
      if (tempos.size > 100) tempos.clear();
    },
    error: () => { decoder = null; configAtual = ""; comecarImagem(); },   // pede outra imagem-chave
  });
  decoder.configure(config); configAtual = chave;
  return true;
}

let filaVideo = Promise.resolve();
function mostrarVideo(v) {
  ecraInfo = { largura: v.largura, altura: v.altura, toques: v.toques };
  medida.bytes += v.dados.length * 0.75; medida.formatoVisto = "H.264 " + v.largura + "×" + v.altura;
  filaVideo = filaVideo.then(async () => {
    const bin = atob(v.dados), dados = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) dados[i] = bin.charCodeAt(i);
    if (v.config) {
      const c = atob(v.config), cfg = new Uint8Array(c.length);
      for (let i = 0; i < c.length; i++) cfg[i] = c.charCodeAt(i);
      if (!(await prepararDecoder(cfg))) return;
    }
    if (!decoder || decoder.state !== "configured") { confirmarImagem(v.contador); return; }
    if (!v.chave && decoder.decodeQueueSize > 3) { confirmarImagem(v.contador); return; }
    if (v.tempo) tempos.set(v.contador, v.tempo);
    decoder.decode(new EncodedVideoChunk({ type: v.chave ? "key" : "delta", timestamp: v.contador, data: dados }));
    avisoEcra(v.toques === false ? "acess" : null);
  }).catch(() => {});
}

/// A imagem ocupa o maior tamanho possível no palco, sem cortar (muda quando o menu abre ou fecha).
function ajustar() {
  const palco = $("#palco").getBoundingClientRect();
  const w = img.width || 16, h = img.height || 10;
  const margem = 16, cima = 64;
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
    "a-ligar": `<div><div class="roda"></div>${t("ecra.a.ligar")}</div>`,
    desligado: `<div><strong>${t("ecra.sem.ligacao.t")}</strong>${t("ecra.sem.ligacao")}</div>`,
    gravacao: `<div><strong>${t("ecra.gravacao.t")}</strong>${t("ecra.gravacao")}</div>`,
  }[tipo];
  if (html) { a.innerHTML = html; a.hidden = false; }
}

// Coordenadas entre 0 e 1 na imagem
function coords(ev) {
  const r = img.getBoundingClientRect();
  return [Math.min(1, Math.max(0, (ev.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (ev.clientY - r.top) / r.height))];
}
const enviarEcra = (e) => ligacao.enviarSo(A.ecra(e));

let premido = null, arrastar = false, ultimoMover = 0, moverPendente = null;
img.addEventListener("mousedown", (ev) => {
  if (ev.button !== 0) return;
  ev.preventDefault(); $("#palco").focus();
  premido = { x: ev.clientX, y: ev.clientY, c: coords(ev) }; arrastar = false;
});
window.addEventListener("mousemove", (ev) => {
  if (!temImagem()) return;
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
img.addEventListener("contextmenu", (ev) => { ev.preventDefault(); enviarEcra(E.direito(...coords(ev))); });
let rolarAcum = [0, 0], rolarRelogio = null;
img.addEventListener("wheel", (ev) => {
  ev.preventDefault();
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
  const s = ev.clipboardData?.getData("text"); if (s) { ev.preventDefault(); enviarEcra(E.texto(s.slice(0, 5000))); }
});

// ---------- menu ----------
function aplicarMenu(aberto) {
  $("#app").classList.toggle("menu-aberto", aberto);
  $("#botaoMenu").setAttribute("aria-expanded", String(aberto));
  $("#fixar").setAttribute("aria-pressed", String(pref.fixo));
  for (const b of document.querySelectorAll("[data-modo]")) b.classList.toggle("ativo", b.dataset.modo === pref.modo);
  // Acompanha a animação do menu para a imagem crescer/encolher com ele.
  const fim = performance.now() + 380; const passo = () => { ajustar(); if (performance.now() < fim) requestAnimationFrame(passo); }; passo();
}
$("#botaoMenu").addEventListener("click", () => aplicarMenu(!$("#app").classList.contains("menu-aberto")));
$("#fixar").addEventListener("click", () => { pref.fixo = !pref.fixo; aplicarMenu(true); });
for (const b of document.querySelectorAll("[data-modo]")) b.addEventListener("click", () => { pref.modo = b.dataset.modo; aplicarMenu(true); desenharMenu(); });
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
  sol: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.4 1.4M17.6 17.6L19 19M5 19l1.4-1.4M17.6 6.4L19 5"/>',
};
const svg = (n) => `<svg viewBox="0 0 24 24">${ic[n]}</svg>`;
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

function desenharMenu() {
  const av = pref.modo === "avancado";
  $("#conteudoMenu").innerHTML = `
    <div class="bateria">
      <div class="anel"><svg viewBox="0 0 64 64"><circle class="fundo-anel" cx="32" cy="32" r="27"/><circle class="frente" id="anelFrente" cx="32" cy="32" r="27" stroke-dasharray="169.6" stroke-dashoffset="169.6"/></svg></div>
      <div><div class="pct" id="pct">—</div><div class="det" id="det"></div></div>
    </div>
    <section class="grupo"><h2>${t("g.acoes")}</h2>
      <div class="botoes">
        <button class="botao-acao" id="bMochila">${svg("mochila")}<span>${t("a.mochila")}</span><small id="sMochila"></small></button>
        <button class="botao-acao" id="bProteger">${svg("escudo")}<span>${t("a.proteger")}</span><small id="sProteger"></small></button>
        <button class="botao-acao" id="bApagar">${svg("ecra")}<span>${t("a.apagar")}</span></button>
        <button class="botao-acao" id="bBloquear" data-confirmar="1">${svg("cadeado")}<span>${t("a.bloquear")}</span></button>
        <button class="botao-acao" id="bDormir" data-confirmar="1">${svg("lua")}<span>${t("a.dormir")}</span></button>
        <button class="botao-acao" id="bPoupanca">${svg("folha")}<span>${t("a.poupanca")}</span><small id="sPoupanca"></small></button>
      </div>
    </section>
    <section class="grupo"><h2>${t("g.imagem")}</h2><div class="lista">
      <div class="linha"><span class="rotulo">${t("q.qualidade")}</span>
        <div class="segmentado" id="segQualidade">
          ${["auto", "nitida", "rapida"].map((q) => `<button data-q="${q}" class="${pref.qualidade === q ? "ativo" : ""}">${t("q." + q)}</button>`).join("")}
        </div></div>
      <div class="linha"><span class="rotulo"><small id="medidor">—</small></span></div>
    </div></section>
    <section class="grupo"><h2>${t("g.som")}</h2><div class="lista">
      <div class="linha"><button class="icone" id="bSom" title="${t("s.silenciar")}">${svg("som")}</button><input type="range" id="rVolume" min="0" max="1" step="0.02" aria-label="${t("s.volume")}"></div>
      <div class="linha"><span class="ic">${svg("sol")}</span><input type="range" id="rBrilho" min="0" max="1" step="0.02" aria-label="${t("s.brilho")}"></div>
    </div></section>
    <section class="grupo"><h2>${t("g.teclas")}</h2><div class="botoes">
      <button class="botao-acao" data-tecla="espaco" data-mods="cmd">${svg("procurar")}<span>${t("t.spotlight")}</span></button>
      <button class="botao-acao" data-tecla="tab" data-mods="cmd">${svg("app")}<span>${t("t.apps")}</span></button>
    </div></section>
    <section class="grupo"><h2>${t("g.link")}</h2>
      <form id="formLink" class="linha-link" autocomplete="off">
        <input class="pesquisa" id="campoLink" type="text" inputmode="url" autocapitalize="off" spellcheck="false" placeholder="${t("l.placeholder")}">
        <button class="primario" type="submit">${t("l.abrir")}</button>
      </form>
      <p class="nota-link" id="notaLink">${t("l.nota")}</p>
    </section>
    <section class="grupo"><h2>${t("g.apps")}</h2>
      <input class="pesquisa" id="pApps" placeholder="${t("apps.procurar")}" value="${esc(filtroApps)}">
      <div class="lista apps" id="listaApps"><div class="linha"><span class="rotulo" style="color:var(--sec)">${t("apps.carregar")}</span></div></div>
    </section>
    ${av ? avancado() : ""}
    ${av ? `<section class="grupo"><h2>${t("g.navegador")}</h2><div class="lista">
      <div class="linha"><span class="rotulo">${t("n.nome")}</span><span class="valor" id="nomeNav"></span></div>
      <button class="linha perigo" id="bEsquecer"><span class="rotulo">${t("n.esquecer")}<small>${t("n.esquecer.sub")}</small></span></button>
    </div></section>` : ""}
  `;
  ligarMenu();
  atualizarMenu();
  if (apps) desenharApps(); else ligacao.enviar(A.ecra(E.listarApps()));
  if (av) identidade().then((id) => { const n = $("#nomeNav"); if (n) n.textContent = id.nome; });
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
    <section class="grupo"><h2>${t("g.bateria")}</h2><div class="lista">
      ${interruptor("limitarCarga", t("b.limitar"))}
      <label class="linha"><span class="rotulo">${t("b.modo")}</span><select data-def="modoCarga"><option value="manter">${t("b.manter")}</option><option value="ciclo">${t("b.ciclo")}</option></select></label>
      <div data-so="manter">${deslizador("limite", t("b.limite"), 20, 100, 5, " %")}</div>
      <div data-so="ciclo">${deslizador("cicloAlto", t("b.alto"), 50, 100, 5, " %")}${deslizador("cicloBaixo", t("b.baixo"), 15, 60, 5, " %")}</div>
    </div></section>
    <section class="grupo"><h2>${t("g.mochila")}</h2><div class="lista">
      <label class="linha"><span class="rotulo">${t("m.horas")}</span><select data-def="mochilaHoras">${horas}</select></label>
      ${deslizador("mochilaBateriaMin", t("m.min"), 10, 40, 5, " %")}
      ${interruptor("mochilaTempAtiva", t("m.temp"))}
      ${deslizador("mochilaTempMax", t("m.tempmax"), 40, 50, 1, " °C")}
      ${interruptor("apagarAoFechar", t("m.apagar"))}
      ${interruptor("bloquearAoFechar", t("m.bloquear"))}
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

function confirmar(botao, acao) {
  if (botao.classList.contains("confirmar")) { botao.classList.remove("confirmar"); botao.querySelector("span").textContent = botao.dataset.rotulo; acao(); return; }
  botao.dataset.rotulo = botao.querySelector("span").textContent;
  botao.classList.add("confirmar"); botao.querySelector("span").textContent = t("a.confirmar");
  setTimeout(() => { if (botao.classList.contains("confirmar")) { botao.classList.remove("confirmar"); botao.querySelector("span").textContent = botao.dataset.rotulo; } }, 3000);
}

let defRelogio = null, defPendente = null;
function mudarDef(chave, valor) {
  if (!estado?.definicoes) return;
  defPendente = { ...(defPendente || estado.definicoes), [chave]: valor };
  estado.definicoes = defPendente; atualizarMenu();
  clearTimeout(defRelogio);
  defRelogio = setTimeout(() => { ligacao.enviar(A.definicoes(defPendente)); defPendente = null; }, 350);
}

function ligarMenu() {
  const c = $("#conteudoMenu");
  $("#bMochila").onclick = () => estado && ligacao.enviar(A.mochila(!estado.mochila));
  $("#bProteger").onclick = () => estado && ligacao.enviar(A.protegerBateria(!estado.protegerBateria));
  $("#bApagar").onclick = () => ligacao.enviar(A.apagarEcra());
  $("#bBloquear").onclick = (e) => confirmar(e.currentTarget, () => ligacao.enviar(A.bloquear()));
  $("#bDormir").onclick = (e) => confirmar(e.currentTarget, () => ligacao.enviar(A.dormir()));
  $("#bPoupanca").onclick = () => estado && ligacao.enviar(A.poupanca(!estado.poupanca));
  $("#bSom").onclick = () => estado && ligacao.enviar(A.silenciar(!estado.silenciado));
  let rv, rb;
  $("#rVolume").oninput = (e) => { clearTimeout(rv); rv = setTimeout(() => ligacao.enviar(A.volume(+e.target.value)), 120); };
  $("#rBrilho").oninput = (e) => { clearTimeout(rb); rb = setTimeout(() => ligacao.enviar(A.brilho(+e.target.value)), 120); };
  for (const b of c.querySelectorAll("[data-tecla]")) b.onclick = () => { enviarEcra(E.tecla(b.dataset.tecla, b.dataset.mods.split(","))); $("#palco").focus(); };
  $("#pApps").oninput = (e) => { filtroApps = e.target.value; desenharApps(); };
  $("#formLink").onsubmit = async (e) => {
    e.preventDefault();
    const campo = $("#campoLink"), url = campo.value.trim(); if (!url) return;
    const r = await ligacao.enviar(A.abrirLink(url));
    $("#notaLink").textContent = r && r.ok ? t("l.aberto") : t("l.erro");
    if (r && r.ok) { campo.value = ""; if (!pref.fixo) aplicarMenu(false); $("#palco").focus(); }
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
  const bE = $("#bEsquecer");
  if (bE) bE.onclick = (e) => confirmar(e.currentTarget, async () => { ligacao.fechar(); await esquecerMac(); location.reload(); });
}

function atualizarMenu() {
  if (!estado || !$("#pct")) return;
  const s = estado;
  $("#pct").innerHTML = `${s.percentagem}<small> %</small>`;
  $("#anelFrente").setAttribute("stroke-dashoffset", String(169.6 * (1 - s.percentagem / 100)));
  const fonte = s.aDescarregar ? t("bat.ciclo") : s.aCarregar ? t("bat.carregar") : s.naCorrente ? t("bat.corrente") : t("bat.bateria");
  $("#det").textContent = `${fonte} · ${s.temperatura.toFixed(0)} °C · ${t("bat.saude")} ${s.saude} %`;
  $("#subEstado").textContent = `${s.percentagem} % · ${fonte}`;
  const marcar = (id, on, sub) => { const b = $(id); if (!b) return; b.classList.toggle("ligado", !!on); const sm = b.querySelector("small"); if (sm && sub !== undefined) sm.textContent = sub; };
  marcar("#bMochila", s.mochila, t(s.mochila ? "ligado" : "desligado"));
  marcar("#bProteger", s.protegerBateria, s.protegerBateria && s.limite ? `${s.limite} %` : t("desligado"));
  marcar("#bPoupanca", s.poupanca, t(s.poupanca ? "ligado" : "desligado"));
  const rv = $("#rVolume"), rb = $("#rBrilho");
  if (rv && document.activeElement !== rv && s.volume != null) rv.value = s.volume;
  if (rb && document.activeElement !== rb && s.brilho != null) rb.value = s.brilho;
  const d = s.definicoes;
  if (d) for (const el of document.querySelectorAll("#conteudoMenu [data-def]")) {
    const v = d[el.dataset.def]; if (v === undefined || document.activeElement === el) continue;
    if (el.type === "checkbox") el.checked = !!v; else el.value = String(v);
    const val = document.querySelector(`[data-valor="${el.dataset.def}"]`); if (val) val.textContent = v + (el.dataset.sufixo || "");
  }
  if (d) for (const el of document.querySelectorAll("[data-so]")) el.hidden = el.dataset.so !== d.modoCarga || !d.limitarCarga;
}

function desenharApps() {
  const l = $("#listaApps"); if (!l || !apps) return;
  const f = filtroApps.trim().toLowerCase();
  const lista = apps.filter((a) => !f || a.nome.toLowerCase().includes(f)).slice(0, 200);
  l.innerHTML = lista.map((a, i) => `<button class="linha" data-i="${i}"><span class="ic">${svg("app")}</span><span class="rotulo">${esc(a.nome)}</span></button>`).join("");
  for (const b of l.querySelectorAll("button")) b.onclick = () => { enviarEcra(E.abrirApp(lista[+b.dataset.i].caminho)); if (!pref.fixo) aplicarMenu(false); $("#palco").focus(); };
}

// Ao voltar a esta página, retoma a imagem; ao sair, pára-a (poupa a bateria do Mac).
document.addEventListener("visibilitychange", () => {
  if (ligacao.estado !== "ligado") return;
  if (document.hidden) ligacao.enviar(A.ecra(E.parar())); else comecarImagem();
});
window.addEventListener("pagehide", () => { if (ligacao.estado === "ligado") ligacao.enviar(A.ecra(E.parar())); });

// Só em testes locais (localhost/#demo): dados de exemplo, sem Mac.
if (location.hostname === "localhost" && location.hash === "#demo") {
  mostrarApp();
  estado = { nome: "MacBook Air", percentagem: 83, aCarregar: false, naCorrente: true, temperatura: 29, saude: 100, ciclos: 68,
    protegerBateria: true, limite: 80, mochila: true, poupanca: false, volume: 0.4, brilho: 0.6, silenciado: false,
    definicoes: { limitarCarga: true, avancado: true, modoCarga: "ciclo", limite: 80, cicloAlto: 90, cicloBaixo: 20, aDescarregar: true,
      mochilaHoras: 0, mochilaBateriaMin: 10, mochilaTempAtiva: false, mochilaTempMax: 45, apagarAoFechar: true, bloquearAoFechar: false,
      avisoLimite: true, avisoCiclo: true, avisoTemp: true, avisoTempMax: 40, avisoQuente: true, avisoAcordado: true, religarWiFi: true, religarAbertas: false } };
  apps = ["Calculator", "Calendar", "Notes", "Safari", "Xcode"].map((n) => ({ nome: n, caminho: "/Applications/" + n + ".app" }));
  $("#nomeMac").textContent = estado.nome; desenharMenu();
  $("#pilula").classList.add("ligado"); $("#pilulaTexto").textContent = estado.nome;
  const demo = new Image(); demo.onload = () => { desenhar(demo, demo.naturalWidth, demo.naturalHeight); avisoEcra(null); }; demo.src = "/assets/img/mochila-pt-escuro.jpg";
} else arrancar();
