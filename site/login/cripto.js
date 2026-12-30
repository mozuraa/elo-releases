// Elo — criptografia do site. Igual à do Mac e do iPhone (CryptoKit):
//  • Ed25519 (entrar na sala do servidor de passagem) e X25519 + HKDF-SHA256 (chaves da sessão): WebCrypto do navegador.
//  • ChaCha20-Poly1305 (RFC 8439): aqui, porque o WebCrypto não o tem. Sem bibliotecas de terceiros.

import { ed25519, x25519 } from "./curvas.js";
const sub = globalThis.crypto.subtle;
export const enc = new TextEncoder();
export const dec = new TextDecoder();

// ---------- utilidades ----------
export function juntar(...partes) {
  const n = partes.reduce((s, p) => s + p.length, 0), r = new Uint8Array(n);
  let o = 0; for (const p of partes) { r.set(p, o); o += p.length; }
  return r;
}
export function aleatorio(n) { return globalThis.crypto.getRandomValues(new Uint8Array(n)); }
export function b64(u8) {
  let s = ""; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
  return btoa(s);
}
export function deB64(s) {
  s = String(s || "").replace(/-/g, "+").replace(/_/g, "/"); while (s.length % 4) s += "=";
  const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u;
}
export const b64u = (u8) => b64(u8).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
export const hex = (u8) => [...u8].map((b) => b.toString(16).padStart(2, "0")).join("");
export async function sha256(u8) { return new Uint8Array(await sub.digest("SHA-256", u8)); }
export async function hmac(chave, dados) {
  const k = await sub.importKey("raw", chave, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await sub.sign("HMAC", k, dados));
}
export async function hkdf(ikm, sal, info, n = 32) {
  const k = await sub.importKey("raw", ikm, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await sub.deriveBits({ name: "HKDF", hash: "SHA-256", salt: sal, info }, k, n * 8));
}

// ---------- chaves ----------
// Com WebCrypto (Chrome/Edge recentes, Safari 17+, Firefox): chaves não exportáveis, a parte privada nunca sai do navegador.
// Sem Ed25519/X25519 no WebCrypto (versões mais antigas: "NotSupportedError"): as mesmas curvas em JavaScript (curvas.js),
// com a chave privada guardada só neste navegador (IndexedDB). Uma chave em JavaScript tem `raw`; uma do WebCrypto tem `privateKey`.
let temWebCrypto = null;
export async function curvasNoWebCrypto() {
  if (temWebCrypto !== null) return temWebCrypto;
  try {
    const x = await sub.generateKey({ name: "X25519" }, false, ["deriveBits"]);
    const ed = await sub.generateKey({ name: "Ed25519" }, false, ["sign", "verify"]);
    await sub.exportKey("raw", x.publicKey); await sub.exportKey("raw", ed.publicKey);
    await sub.sign({ name: "Ed25519" }, ed.privateKey, enc.encode("t"));
    temWebCrypto = true;
  } catch { temWebCrypto = false; }
  return temWebCrypto;
}
export async function novasChaves(extraivel = false) {
  if (!(await curvasNoWebCrypto())) return novasChavesJS();
  const x = await sub.generateKey({ name: "X25519" }, extraivel, ["deriveBits"]);
  const ed = await sub.generateKey({ name: "Ed25519" }, extraivel, ["sign", "verify"]);
  return {
    x, ed,
    xPub: new Uint8Array(await sub.exportKey("raw", x.publicKey)),
    edPub: new Uint8Array(await sub.exportKey("raw", ed.publicKey)),
  };
}
export function novasChavesJS() {
  const xs = aleatorio(32), es = aleatorio(32);
  return { formato: "js", x: { raw: xs }, ed: { raw: es }, xPub: x25519.getPublicKey(xs), edPub: ed25519.getPublicKey(es) };
}
/// Para navegadores que não guardam bem chaves X25519/Ed25519 no IndexedDB (Safari): a parte privada vai em PKCS#8
/// e volta a ser importada como NÃO exportável sempre que a página abre.
export async function exportarPrivadas(k) {
  return { xPkcs8: new Uint8Array(await sub.exportKey("pkcs8", k.x.privateKey)), edPkcs8: new Uint8Array(await sub.exportKey("pkcs8", k.ed.privateKey)) };
}
export async function importarPrivadas(xPkcs8, edPkcs8) {
  return {
    x: { privateKey: await sub.importKey("pkcs8", xPkcs8, { name: "X25519" }, false, ["deriveBits"]) },
    ed: { privateKey: await sub.importKey("pkcs8", edPkcs8, { name: "Ed25519" }, false, ["sign"]) },
  };
}
/// A chave guardada ainda serve? (assina e confirma com a chave pública guardada)
export async function chavesValidas(id) {
  try {
    const m = enc.encode("elo-teste");
    const s = await assinar(id.ed, m);
    if (!ed25519.verify(s, m, id.edPub)) return false;
    await segredoPartilhado(id.x, id.xPub);
    return true;
  } catch { return false; }
}
export async function assinar(ed, dados) {
  if (ed.raw) return ed25519.sign(dados, ed.raw);
  return new Uint8Array(await sub.sign({ name: "Ed25519" }, ed.privateKey, dados));
}
export async function segredoPartilhado(x, outraPub) {
  if (x.raw) return x25519.getSharedSecret(x.raw, outraPub);
  const pub = await sub.importKey("raw", outraPub, { name: "X25519" }, false, []);
  return new Uint8Array(await sub.deriveBits({ name: "X25519", public: pub }, x.privateKey, 256));
}

// ---------- ChaCha20 ----------
function rotl(v, c) { return (v << c) | (v >>> (32 - c)); }
function bloco(chave32, contador, nonce32, saida) {
  const s = new Uint32Array(16);
  s[0] = 0x61707865; s[1] = 0x3320646e; s[2] = 0x79622d32; s[3] = 0x6b206574;
  s.set(chave32, 4); s[12] = contador; s.set(nonce32, 13);
  const x = s.slice();
  const qr = (a, b, c, d) => {
    x[a] += x[b]; x[d] = rotl(x[d] ^ x[a], 16); x[c] += x[d]; x[b] = rotl(x[b] ^ x[c], 12);
    x[a] += x[b]; x[d] = rotl(x[d] ^ x[a], 8);  x[c] += x[d]; x[b] = rotl(x[b] ^ x[c], 7);
  };
  for (let i = 0; i < 10; i++) {
    qr(0, 4, 8, 12); qr(1, 5, 9, 13); qr(2, 6, 10, 14); qr(3, 7, 11, 15);
    qr(0, 5, 10, 15); qr(1, 6, 11, 12); qr(2, 7, 8, 13); qr(3, 4, 9, 14);
  }
  for (let i = 0; i < 16; i++) saida[i] = (x[i] + s[i]) >>> 0;
}
const palavras = (u8) => { const d = new DataView(u8.buffer, u8.byteOffset, u8.byteLength), r = new Uint32Array(u8.length / 4); for (let i = 0; i < r.length; i++) r[i] = d.getUint32(i * 4, true); return r; };
function chacha20(chave, nonce, contador, dados) {
  const k = palavras(chave), n = palavras(nonce), r = new Uint8Array(dados.length);
  const ks = new Uint32Array(16), ksb = new Uint8Array(ks.buffer);   // little-endian (todos os navegadores atuais)
  for (let o = 0; o < dados.length; o += 64, contador++) {
    bloco(k, contador >>> 0, n, ks);
    const m = Math.min(64, dados.length - o);
    for (let i = 0; i < m; i++) r[o + i] = dados[o + i] ^ ksb[i];
  }
  return r;
}

// ---------- Poly1305 ----------
const P = (1n << 130n) - 5n;
function le(u8) { let v = 0n; for (let i = u8.length - 1; i >= 0; i--) v = (v << 8n) | BigInt(u8[i]); return v; }
function poly1305(chave, msg) {
  const r = le(chave.subarray(0, 16)) & 0x0ffffffc0ffffffc0ffffffc0fffffffn, s = le(chave.subarray(16, 32));
  let acc = 0n;
  const dv = new DataView(msg.buffer, msg.byteOffset, msg.byteLength);
  const cheios = msg.length - (msg.length % 16);
  for (let i = 0; i < cheios; i += 16) {
    const n = dv.getBigUint64(i, true) | (dv.getBigUint64(i + 8, true) << 64n) | (1n << 128n);
    acc = ((acc + n) * r) % P;
  }
  if (cheios < msg.length) {
    const resto = msg.subarray(cheios);
    acc = ((acc + (le(resto) | (1n << BigInt(8 * resto.length)))) * r) % P;
  }
  let t = (acc + s) & ((1n << 128n) - 1n);
  const out = new Uint8Array(16); for (let i = 0; i < 16; i++) { out[i] = Number(t & 0xffn); t >>= 8n; }
  return out;
}
function dadosMac(ct) {
  const pad = (16 - (ct.length % 16)) % 16, m = new Uint8Array(ct.length + pad + 16);
  m.set(ct, 0); const dv = new DataView(m.buffer);
  dv.setBigUint64(ct.length + pad, 0n, true); dv.setBigUint64(ct.length + pad + 8, BigInt(ct.length), true);
  return m;
}

/// ChaCha20-Poly1305 sem dados adicionais, no formato "combined" do CryptoKit: nonce (12) ‖ texto cifrado ‖ etiqueta (16).
export function selar(chave, nonce, texto) {
  const otk = chacha20(chave, nonce, 0, new Uint8Array(32));
  const ct = chacha20(chave, nonce, 1, texto);
  return juntar(nonce, ct, poly1305(otk, dadosMac(ct)));
}
export function abrir(chave, caixa) {
  if (caixa.length < 28) throw new Error("curta");
  const nonce = caixa.subarray(0, 12), ct = caixa.subarray(12, caixa.length - 16), tag = caixa.subarray(caixa.length - 16);
  const otk = chacha20(chave, nonce, 0, new Uint8Array(32));
  const esperado = poly1305(otk, dadosMac(ct));
  let d = 0; for (let i = 0; i < 16; i++) d |= esperado[i] ^ tag[i];
  if (d !== 0) throw new Error("etiqueta");
  return { nonce, texto: chacha20(chave, nonce, 1, ct) };
}

// ---------- Canal seguro (igual ao CanalSeguro do Swift; o site é o "telefone") ----------
export class CanalSeguro {
  static async criar(x, macPub, nonceTel, nonceMac) {
    const partilhado = await segredoPartilhado(x, macPub);
    const sal = juntar(nonceTel, nonceMac);
    const c = new CanalSeguro();
    c.envio = await hkdf(partilhado, sal, enc.encode("elo telefone->mac"));
    c.recebo = await hkdf(partilhado, sal, enc.encode("elo mac->telefone"));
    c.nEnvio = 0n; c.nRecebo = 0n;
    return c;
  }
  static nonce(n) { const u = new Uint8Array(12); new DataView(u.buffer).setBigUint64(4, n, false); return u; }
  cifrar(obj) {
    const caixa = selar(this.envio, CanalSeguro.nonce(this.nEnvio), enc.encode(JSON.stringify(obj)));
    this.nEnvio++; return caixa;
  }
  decifrar(caixa) {
    const { nonce, texto } = abrir(this.recebo, caixa);
    const esperado = CanalSeguro.nonce(this.nRecebo);
    for (let i = 0; i < 12; i++) if (nonce[i] !== esperado[i]) throw new Error("fora de ordem");
    this.nRecebo++;
    return JSON.parse(dec.decode(texto));
  }
}

// ---------- molduras: 4 bytes (big-endian) com o tamanho + conteúdo ----------
export function embrulhar(u8) { const m = new Uint8Array(4 + u8.length); new DataView(m.buffer).setUint32(0, u8.length, false); m.set(u8, 4); return m; }
