// Elo — ligação do site ao Mac, pelo servidor de passagem. O site comporta-se como um iPhone emparelhado:
// mesmo olá, mesma prova do convite, mesmo canal cifrado. As chaves privadas ficam no IndexedDB, não exportáveis.
import * as C from "./cripto.js";

// O próprio site (palmside.cloudlabsdev.com, elo-remote.pages.dev ou uma pré-visualização *.elo-remote.pages.dev); em testes locais, o site publicado.
const ORIGEM = /^palmside\.cloudlabsdev\.com$|(^|\.)(login-)?elo-remote\.pages\.dev$/.test(location.hostname) ? location.host : "elo-remote.pages.dev";
const BASE = `wss://${ORIGEM}/v1/s/`;
const ENCONTRO = `https://${ORIGEM}/v1/p/`;

// ---------- cofre (IndexedDB) ----------
function bd() {
  return new Promise((ok, erro) => {
    const r = indexedDB.open("elo", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("cofre");
    r.onsuccess = () => ok(r.result); r.onerror = () => erro(r.error);
  });
}
// O Safari grava chaves Ed25519/X25519 mas às vezes não as consegue voltar a ler: o pedido não acaba nem dá erro
// (só um DataCloneError solto). Por isso a leitura tem limite de tempo e qualquer falha conta como "não há nada".
async function ler(k) {
  const d = await bd();
  return new Promise((ok) => {
    const fim = setTimeout(() => ok(undefined), 2500);
    const acabar = (v) => { clearTimeout(fim); ok(v); };
    try {
      const t = d.transaction("cofre"), r = t.objectStore("cofre").get(k);
      r.onsuccess = () => { try { acabar(r.result); } catch { acabar(undefined); } };
      r.onerror = (e) => { e.preventDefault?.(); acabar(undefined); };
      t.onerror = (e) => { e.preventDefault?.(); acabar(undefined); };
      t.onabort = () => acabar(undefined);
    } catch { acabar(undefined); }
  });
}
async function gravar(k, v) { const d = await bd(); return new Promise((ok, erro) => { try { const t = d.transaction("cofre", "readwrite"); t.objectStore("cofre").put(v, k); t.oncomplete = () => ok(); t.onerror = () => erro(t.error); t.onabort = () => erro(t.error || new Error("cofre")); } catch (e) { erro(e); } }); }
async function apagar(k) { const d = await bd(); return new Promise((ok) => { const t = d.transaction("cofre", "readwrite"); t.objectStore("cofre").delete(k); t.oncomplete = () => ok(); }); }

let identidadeEmMemoria = null;
async function abrirIdentidade(g) {
  if (!g) return null;
  if (g.formato === "pkcs8") { try { return { ...g, ...(await C.importarPrivadas(g.xPkcs8, g.edPkcs8)) }; } catch { return null; } }
  return g;
}
export async function identidade() {
  if (identidadeEmMemoria) return identidadeEmMemoria;
  let id = await abrirIdentidade(await ler("identidade"));
  if (id && !(await C.chavesValidas(id))) id = null;
  if (!id) {
    await apagar("mac");                          // chaves novas = este navegador tem de ser ligado outra vez
    const base = { telefoneID: "web-" + crypto.randomUUID(), nome: nomeDoNavegador() };
    // 1.º: chaves não exportáveis guardadas tal como estão — e confirma já que voltam a ler-se bem.
    // (Sem as curvas no WebCrypto, novasChaves já devolve chaves em JavaScript, que se guardam sem problema.)
    const k = await C.novasChaves(false);
    let guardou = false;
    try { await gravar("identidade", { ...base, ...k }); guardou = await C.chavesValidas(await abrirIdentidade(await ler("identidade")) || {}); } catch {}
    if (guardou) id = { ...base, ...k };
    else if (k.formato === "js") throw new Error("cofre");
    else {
      // 2.º (Safari): guarda a parte privada em PKCS#8 e reimporta-a como não exportável.
      try {
        const e = await C.novasChaves(true);
        const g = { ...base, formato: "pkcs8", xPub: e.xPub, edPub: e.edPub, ...(await C.exportarPrivadas(e)) };
        await gravar("identidade", g);
        id = await abrirIdentidade(await ler("identidade"));
      } catch { id = null; }
      // 3.º: as mesmas curvas em JavaScript (funciona em qualquer navegador com IndexedDB).
      if (!id || !(await C.chavesValidas(id))) {
        const j = C.novasChavesJS();
        await gravar("identidade", { ...base, ...j });
        id = await abrirIdentidade(await ler("identidade"));
        if (!id || !(await C.chavesValidas(id))) throw new Error("cofre");
      }
    }
  }
  identidadeEmMemoria = id;
  return id;
}
export const macGuardado = () => ler("mac");
export async function esquecerMac() { await apagar("mac"); }
/// Apaga tudo o que este navegador sabe (chaves incluídas). Sem as chaves, nunca mais entra — só com um código novo.
export async function apagarTudo() {
  identidadeEmMemoria = null;
  await new Promise((ok) => { const r = indexedDB.deleteDatabase("elo"); r.onsuccess = r.onerror = r.onblocked = () => ok(); });
  for (const k of Object.keys(localStorage)) if (k.startsWith("elo.")) localStorage.removeItem(k);
  try { sessionStorage.clear(); } catch {}
}

function nomeDoNavegador() {
  const ua = navigator.userAgent;
  const nav = /Edg\//.test(ua) ? "Edge" : /OPR\//.test(ua) ? "Opera" : /Firefox\//.test(ua) ? "Firefox" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : "Navegador";
  const so = /Windows/.test(ua) ? "Windows" : /iPhone/.test(ua) ? "iPhone" : /iPad/.test(ua) ? "iPad" : /Mac OS X/.test(ua) ? "Mac" : /CrOS/.test(ua) ? "ChromeOS" : /Android/.test(ua) ? "Android" : /Linux/.test(ua) ? "Linux" : /iPhone|iPad/.test(ua) ? "iOS" : "";
  return so ? `${nav} · ${so}` : nav;
}

// ---------- convite ----------
export function lerConvite(texto) {
  try {
    const u = new URL(String(texto).trim().replace(/^#/, ""));
    if (u.protocol !== "elo:" || u.host !== "emparelhar") return null;
    const q = u.searchParams;
    const c = { macID: q.get("id"), nome: q.get("n"), k: C.deB64(q.get("k")), s: C.deB64(q.get("s")), a: C.deB64(q.get("a") || ""), c: C.deB64(q.get("c") || "") };
    if (!c.macID || c.k.length !== 32 || c.s.length !== 32 || c.a.length !== 32 || c.c.length !== 16) return null;
    return c;
  } catch { return null; }
}

export const limparCodigo = (s) => String(s).toUpperCase().replace(/[^A-Z0-9]/g, "");

/// Vai buscar ao ponto de encontro o convite que o Mac deixou, cifrado com o código de 8 letras.
export async function conviteDoCodigo(codigo) {
  codigo = limparCodigo(codigo);
  if (codigo.length !== 8) throw new Error("codigo");
  const sala = C.hex(await C.sha256(C.enc.encode("elo-encontro-v1|" + codigo)));
  const r = await fetch(ENCONTRO + sala, { cache: "no-store" });
  if (r.status === 404) throw new Error("codigo");
  if (!r.ok) throw new Error("rede");
  const caixa = new Uint8Array(await r.arrayBuffer());
  const chave = await C.hkdf(C.enc.encode(codigo), C.enc.encode("elo-encontro-sal"), C.enc.encode("elo-encontro-chave"));
  const k = await crypto.subtle.importKey("raw", chave, "AES-GCM", false, ["decrypt"]);
  let texto;
  try { texto = C.dec.decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: caixa.subarray(0, 12) }, k, caixa.subarray(12))); }
  catch { throw new Error("codigo"); }
  const c = lerConvite(texto);
  if (!c) throw new Error("codigo");
  return c;
}

// ---------- ligação ----------
async function salaDe(assinaturaMac) { return C.hex(await C.sha256(C.juntar(C.enc.encode("elo-sala-v2"), assinaturaMac))); }

async function urlAssinada(id, assinaturaMac, convite) {
  const sala = await salaDe(assinaturaMac);
  const t = String(Math.floor(Date.now() / 1000)), n = C.b64u(C.aleatorio(16));
  const sig = await C.assinar(id.ed, C.enc.encode(`elo|tel|${sala}|${t}|${n}`));
  const q = new URLSearchParams({ papel: "tel", pk: C.b64u(id.edPub), t, n, sig: C.b64u(sig) });
  if (convite) q.set("convite", C.b64u(convite));
  return BASE + sala + "?" + q;
}

/// A internet chega ao servidor de passagem? (Sem ser WebSocket, responde sempre 426.)
async function servidorResponde(assinaturaMac) {
  try {
    const r = await fetch(`https://${ORIGEM}/v1/s/${await salaDe(assinaturaMac)}`, { cache: "no-store", signal: AbortSignal.timeout(4000) });
    return r.status === 426;
  } catch { return false; }
}

/// Uma ligação ao Mac. Eventos: estado("a-ligar"|"ligado"|"desligado"|"recusado"), resposta(obj).
export class Ligacao extends EventTarget {
  constructor() { super(); this.proximoID = 1; this.estado = "desligado"; this.tentativa = 0; this.pendentes = new Map(); }

  mudar(e, detalhe) { this.estado = e; this.dispatchEvent(new CustomEvent("estado", { detail: { estado: e, ...detalhe } })); }

  /// Emparelhar com um convite (do código ou do link) e ligar.
  async emparelhar(convite) {
    const id = await identidade();
    return this.abrir(id, { macID: convite.macID, nome: convite.nome, k: convite.k, a: convite.a }, convite);
  }

  /// Ligar ao Mac já emparelhado.
  async ligar() {
    const mac = await macGuardado();
    if (!mac) return false;
    const id = await identidade();
    this.abrir(id, mac, null);
    return true;
  }

  async abrir(id, mac, convite) {
    this.fechar(true);
    this.parado = false;
    const vez = this.vez = (this.vez || 0) + 1;                // duas tentativas ao mesmo tempo: só a última abre
    this.mudar("a-ligar");
    const url = await urlAssinada(id, mac.a, convite ? convite.c : null);
    if (this.parado || vez !== this.vez) return { ok: false, motivo: "fechou" };
    const ws = new WebSocket(url); ws.binaryType = "arraybuffer";
    let abriu = false;
    this.ws = ws; this.canal = null; this.buffer = new Uint8Array(0);
    const nonceTel = C.aleatorio(32);
    return new Promise((resolver) => {
      let acabou = false;
      const fim = (ok, motivo) => { if (!acabou) { acabou = true; resolver({ ok, motivo }); } };
      ws.onopen = async () => {
        abriu = true; this.recusas = 0;
        const ola = { versao: 1, telefoneID: id.telefoneID, nome: id.nome, chavePublica: C.b64(id.xPub), nonce: C.b64(nonceTel), chaveAssinatura: C.b64(id.edPub) };
        if (this.queda) { ola.queda = this.queda; this.queda = null; }       // porque caiu a anterior (só para o registo do Mac)
        if (convite) ola.prova = C.b64(await C.hmac(convite.s, C.juntar(id.xPub, nonceTel)));
        ws.send(C.embrulhar(C.enc.encode(JSON.stringify(ola))));
      };
      // As mensagens são tratadas uma de cada vez, pela ordem em que chegam (o canal tem contadores).
      let fila = Promise.resolve();
      this.ultimoSinal = Date.now();
      ws.onmessage = (ev) => { if (this.ws === ws) this.ultimoSinal = Date.now(); fila = fila.then(() => tratar(ev)).catch(() => {}); };
      const tratar = async (ev) => {
        if (this.ws !== ws) return;
        if (typeof ev.data === "string") return;            // "pong"
        this.buffer = C.juntar(this.buffer, new Uint8Array(ev.data));
        while (this.buffer.length >= 4) {
          const n = new DataView(this.buffer.buffer, this.buffer.byteOffset).getUint32(0, false);
          if (n > (8 << 20)) { this.buffer = new Uint8Array(0); break; }   // nunca fica preso numa mensagem impossível
          if (this.buffer.length < 4 + n) break;
          const m = this.buffer.slice(4, 4 + n); this.buffer = this.buffer.slice(4 + n);
          if (!this.canal) {
            let r; try { r = JSON.parse(C.dec.decode(m)); } catch { ws.close(); return; }
            if (!r.aceite) { this.mudar("recusado", { motivo: r.motivo }); fim(false, r.motivo); ws.close(); return; }
            const macPub = C.deB64(r.chavePublica);
            if (C.hex(macPub) !== C.hex(mac.k)) { this.mudar("recusado", { motivo: "chave" }); fim(false, "chave"); ws.close(); return; }
            this.canal = await C.CanalSeguro.criar(id.x, macPub, nonceTel, C.deB64(r.nonce));
            const guardar = { macID: r.macID, nome: r.nome, k: mac.k, a: mac.a };
            await gravar("mac", guardar); this.mac = guardar;
            this.tentativa = 0;
            this.mudar("ligado", { nome: r.nome });
            this.enviar({ estado: {} });                    // a primeira ordem cifrada confirma a chave deste navegador no Mac
            fim(true);
          } else {
            let r; try { r = this.canal.decifrar(m); } catch { ws.close(); return; }
            const p = this.pendentes.get(r.id); if (p) { this.pendentes.delete(r.id); p(r); }
            this.dispatchEvent(new CustomEvent("resposta", { detail: r }));
          }
        }
      };
      const caiu = async (ev) => {
        if (this.ws !== ws) return;
        const estavaLigado = !!this.canal;
        this.ws = null; this.canal = null; clearInterval(this.vigia);
        if (estavaLigado && !this.parado) {
          this.queda = ev.motivo || (!navigator.onLine ? "sem rede" : `fechada (código ${ev.code ?? "?"})`) + (document.hidden ? ", página escondida" : "");
        }
        if (ev.code === 4003) { this.mudar("recusado", { motivo: "esquecido" }); fim(false, "esquecido"); return; }
        fim(false, "fechou");
        if (this.parado || this.estado === "recusado") return;
        // O servidor recusa à porta (a ligação nem abre) quem não está autorizado: ao fim de 3 vezes seguidas, com
        // internet, este navegador já não está ligado ao Mac (foi removido, ou perdeu as chaves) → pede um código novo.
        // Só conta como recusa se a internet chegar mesmo ao servidor: com mau Wi-Fi, 3 falhas faziam esquecer o Mac.
        this.mudar("desligado");
        const atraso = Math.min(10000, [300, 1000, 2000, 4000][this.tentativa] ?? 8000); this.tentativa++;
        clearTimeout(this.relogio); this.relogio = setTimeout(() => this.ligar(), atraso);
        if (!abriu && navigator.onLine && !convite && (await servidorResponde(mac.a))) {
          if (this.estado !== "ligado" && (this.recusas = (this.recusas || 0) + 1) >= 6) {
            this.recusas = 0; this.fechar(true); this.mudar("recusado", { motivo: "desconhecido" });
          }
        }
      };
      ws.onclose = caiu;
      // O Mac manda o estado de 2 em 2 s: 10 s de silêncio é uma ligação morta (o navegador podia demorar minutos a dar por isso).
      let presa = 0;
      clearInterval(this.vigia);
      this.vigia = setInterval(() => {
        if (this.ws !== ws) return;
        // Fecho que não se completa em 4 s, ou 10 s sem sinal: dá-a como caída e volta a ligar.
        if (ws.readyState >= 2 ? ++presa >= 2 : Date.now() - this.ultimoSinal > 10000) {
          try { ws.close(); } catch {}
          caiu({ code: 1006, motivo: ws.readyState >= 2 ? "fecho que não acabou" : `${Math.round((Date.now() - this.ultimoSinal) / 1000)} s sem sinal${document.hidden ? ", página escondida" : ""}` });
        }
      }, 2000);
    });
  }

  /// A rede voltou ou a página voltou a ver-se: tenta já, sem esperar pelo relógio.
  jaAgora() {
    if (this.parado || this.ws || this.estado !== "desligado") return;
    this.tentativa = 0; clearTimeout(this.relogio); this.ligar();
  }

  /// Envia uma ação (objeto no formato do Codable do Swift). Devolve uma promessa com a resposta.
  enviar(acao) {
    if (!this.ws || !this.canal || this.ws.readyState !== 1) return Promise.resolve(null);
    const id = this.proximoID++;
    this.ws.send(C.embrulhar(this.canal.cifrar({ id, acao })));
    return new Promise((ok) => { this.pendentes.set(id, ok); setTimeout(() => { if (this.pendentes.delete(id)) ok(null); }, 15000); });
  }

  /// Envia sem esperar resposta (rato, teclado, confirmações de imagens: dezenas por segundo).
  enviarSo(acao) {
    if (!this.ws || !this.canal || this.ws.readyState !== 1) return;
    this.ws.send(C.embrulhar(this.canal.cifrar({ id: this.proximoID++, acao })));
  }

  fechar(silencioso) {
    this.parado = true; clearTimeout(this.relogio); clearInterval(this.vigia);
    if (this.ws) { const w = this.ws; this.ws = null; try { w.close(); } catch {} }
    this.canal = null;
    if (!silencioso) this.mudar("desligado");
  }
}

// ---------- ações no formato do Swift (enum com valores associados: {"caso":{"_0":…}}) ----------
const um = (caso, v) => ({ [caso]: { _0: v } });
const dois = (caso, a, b) => ({ [caso]: { _0: a, _1: b } });
export const A = {
  estado: () => ({ estado: {} }),
  volume: (v) => um("volume", v), silenciar: (b) => um("silenciar", b), brilho: (v) => um("brilho", v),
  dormir: () => ({ dormir: {} }), bloquear: () => ({ bloquear: {} }), apagarEcra: () => ({ apagarEcra: {} }),
  atualizar: (b) => um("atualizar", b), mochila: (b) => um("mochila", b), protegerBateria: (b) => um("protegerBateria", b), abrirLink: (s) => um("abrirLink", s),
  definicoes: (d) => um("definicoes", d), poupanca: (b) => um("poupanca", b), esquecerEste: () => ({ esquecerEste: {} }),
  ecra: (e) => um("ecra", e), sempreLigado: (b) => um("sempreLigado", b),
  // Elo 0.5.16+: quem tem acesso ao Mac (por código QR) e tirar o acesso a um deles.
  aparelhos: () => ({ aparelhos: {} }), esquecerAparelho: (id) => um("esquecerAparelho", id),
};
export const E = {
  iniciar: () => ({ iniciar: {} }), parar: () => ({ parar: {} }),
  toque: (x, y) => dois("toque", x, y), duplo: (x, y) => dois("duplo", x, y), direito: (x, y) => dois("direito", x, y),
  rolar: (dx, dy) => dois("rolar", dx, dy), texto: (s) => um("texto", s), tecla: (n, m) => dois("tecla", n, m),
  listarApps: () => ({ listarApps: {} }), abrirApp: (c) => um("abrirApp", c),
  mover: (x, y) => dois("mover", x, y), premir: (x, y) => dois("premir", x, y), largar: (x, y) => dois("largar", x, y),
  comecar: (formato, qualidade) => dois("comecar", formato, qualidade), recebi: (n) => um("recebi", n),
};
