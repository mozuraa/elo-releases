// A minha conta (Elo) — fala diretamente com o Supabase (Auth + base de dados + função "conta").
// Sem bibliotecas: só fetch. A sessão fica neste navegador (localStorage) e renova-se sozinha.
(() => {
  const SB = "https://qfmusdryhcrojsjrkwpn.supabase.co";
  const CHAVE = "sb_publishable_rUade29eQbuEPUq8auws2A_z4bBJuaQ";   // pública por natureza
  const raiz = document.querySelector("[data-conta]");
  if (!raiz) return;
  const T = JSON.parse(document.getElementById("conta-t").textContent);
  const LINGUA = document.documentElement.dataset.codigo || location.pathname.split("/")[1] || "en";
  const DE = new URLSearchParams(location.search).get("de");          // "ios" esconde a parte de pagamentos (regras da Apple)
  const $ = s => raiz.querySelector(s);
  const fmt = (s, ...v) => v.reduce((a, x) => a.replace("%s", x), s);

  // ---------- sessão ----------
  const GUARDA = "elo-sessao";
  let sessao = null;
  try { sessao = JSON.parse(localStorage.getItem(GUARDA)); } catch { }
  const guardar = s => {
    sessao = s ? { access_token: s.access_token, refresh_token: s.refresh_token,
      expira: s.expires_at ? s.expires_at * 1000 : Date.now() + (s.expires_in || 3600) * 1000,
      email: s.user?.email ?? sessao?.email, id: s.user?.id ?? sessao?.id } : null;
    if (sessao) localStorage.setItem(GUARDA, JSON.stringify(sessao)); else localStorage.removeItem(GUARDA);
  };

  async function auth(caminho, corpo, metodo = "POST", comToken = false) {
    const h = { apikey: CHAVE, "Content-Type": "application/json" };
    if (comToken) h.Authorization = "Bearer " + sessao.access_token;
    const r = await fetch(SB + "/auth/v1/" + caminho, { method: metodo, headers: h, body: corpo ? JSON.stringify(corpo) : undefined });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(j.error_code || j.msg || "erro"), { estado: r.status, codigo: j.error_code });
    return j;
  }
  async function token() {
    if (!sessao) throw new Error("sem_sessao");
    if (Date.now() > sessao.expira - 60_000) {
      try { guardar(await auth("token?grant_type=refresh_token", { refresh_token: sessao.refresh_token })); }
      catch (e) { if (e.estado >= 400 && e.estado < 500) { guardar(null); mostrar(); } throw e; }
    }
    return sessao.access_token;
  }
  async function api(caminho, { metodo = "GET", corpo, prefer } = {}) {
    const h = { apikey: CHAVE, Authorization: "Bearer " + await token(), "Content-Type": "application/json" };
    if (prefer) h.Prefer = prefer;
    const r = await fetch(SB + caminho, { method: metodo, headers: h, body: corpo ? JSON.stringify(corpo) : undefined });
    const j = r.status === 204 ? null : await r.json().catch(() => null);
    if (r.status === 401) { guardar(null); mostrar(); }
    if (!r.ok) throw Object.assign(new Error(j?.erro || j?.message || "erro"), { estado: r.status, erro: j?.erro, faltam: j?.faltam });
    return j;
  }

  // ---------- este navegador como aparelho ----------
  function idNavegador() {
    let id = localStorage.getItem("elo-aparelho");
    if (!id) { id = crypto.randomUUID(); localStorage.setItem("elo-aparelho", id); }
    return id;
  }
  function nomeNavegador() {
    const u = navigator.userAgent;
    const nav = /Edg\//.test(u) ? "Edge" : /Firefox\//.test(u) ? "Firefox" : /Chrome\//.test(u) ? "Chrome" : /Safari\//.test(u) ? "Safari" : "Browser";
    const so = /iPhone/.test(u) ? "iPhone" : /iPad/.test(u) ? "iPad" : /Android/.test(u) ? "Android" : /Mac OS X/.test(u) ? "macOS" : /Windows/.test(u) ? "Windows" : /Linux/.test(u) ? "Linux" : "";
    return { nome: nav, sistema: so };
  }
  // entrada: como este navegador entrou na conta ("email" = código ou link do email, "app" = aberto a partir da app).
  const registarNavegador = (entrada) => { const n = nomeNavegador();
    return api("/rest/v1/rpc/registar_dispositivo", { metodo: "POST", corpo: { p_id: idNavegador(), p_tipo: "navegador",
      p_nome: n.nome, p_modelo: null, p_sistema: n.sistema, p_versao: null, ...(entrada ? { p_entrada: entrada } : {}) } }).catch(() => {}); };

  // ---------- vistas ----------
  const vista = nome => raiz.querySelectorAll("[data-vista]").forEach(v => v.hidden = v.dataset.vista !== nome);
  const erro = (onde, e) => {
    const m = e?.estado === 429 || e?.codigo === "over_email_send_rate_limit" ? T.conta_erro_espera
      : e?.codigo === "otp_expired" || e?.codigo === "otp_disabled" || e?.estado === 403 ? T.conta_erro_codigo : T.conta_erro;
    $(onde).textContent = m;
  };
  async function mostrar() {
    $("[data-a-carregar]").hidden = true;
    if (!sessao) { vista("entrar"); $("[data-form=email]").hidden = false; $("[data-form=codigo]").hidden = true; return; }
    vista("conta");
    $("[data-email]").textContent = sessao.email || "";
    if (DE === "ios") $("[data-pagamento]").hidden = true;
    try {
      const [[p], aparelhos] = await Promise.all([
        api("/rest/v1/perfis?select=*"),
        api("/rest/v1/dispositivos?select=*&order=ultimo_uso.desc")]);
      if (p) preencherPerfil(p);
      desenharAparelhos(aparelhos || []);
    } catch (e) { if (sessao) erro("[data-erro-conta]", e); }
  }

  let vigiasPago = 0, tentouComprar = false, planoPendente = null;
  const COMPRAR = ["anual", "mensal"].includes(new URLSearchParams(location.search).get("comprar")) ? new URLSearchParams(location.search).get("comprar") : null;

  /// Subscrever o Pro: o servidor só cria o pagamento se os dados de faturação estiverem preenchidos.
  async function subscrever(plano) {
    const botoes = document.querySelectorAll("[data-subscrever]"); botoes.forEach(b => b.disabled = true);
    try {
      const { url } = await api("/functions/v1/conta/checkout", { metodo: "POST", corpo: { plano, lingua: LINGUA } });
      location.href = url;
    } catch (e) {
      botoes.forEach(b => b.disabled = false);
      if (e.erro === "dados_em_falta") {
        planoPendente = plano;
        const f = $("[data-form=dados]"), aviso = $("[data-dados-falta]");
        aviso.hidden = false;
        for (const k of ["nome", "morada", "codigo_postal", "cidade", "pais"]) f.elements[k].removeAttribute("aria-invalid");
        for (const k of e.faltam || []) f.elements[k]?.setAttribute("aria-invalid", "true");
        f.scrollIntoView({ behavior: "smooth", block: "center" });
        f.elements[(e.faltam || ["nome"])[0]]?.focus({ preventScroll: true });
      } else erro("[data-erro-conta]", e);
    }
  }
  document.querySelectorAll("[data-subscrever]").forEach(b => b.addEventListener("click", () => subscrever(b.dataset.subscrever)));
  function preencherPerfil(p) {
    const pro = p.plano !== "gratis" && (!p.pro_ate || new Date(p.pro_ate) > new Date());
    // Sem Pro: comprar já ligado a esta conta (o email e a conta vão no link do Stripe). No iPhone não (regras da Apple).
    const comprar = $("[data-comprar]");
    comprar.hidden = pro || DE === "ios";
    // Veio de "Obter Pro" (site ou Mac): segue para o pagamento logo que os dados estejam preenchidos.
    if (COMPRAR && !pro && DE !== "ios" && !tentouComprar) { tentouComprar = true; setTimeout(() => subscrever(COMPRAR), 300); }
    // Voltou do pagamento: o Stripe avisa o servidor em segundos; volta a ler o plano até o Pro aparecer.
    const pago = new URLSearchParams(location.search).get("pago");
    $("[data-pago]").hidden = !pago || pro;
    if (pago && !pro && vigiasPago++ < 10) setTimeout(mostrar, 3000);
    $("[data-plano]").textContent = pro ? T.conta_pro : T.conta_gratis;
    $("[data-plano-ate]").textContent = pro && p.pro_ate ? fmt(T.conta_pro_ate, new Date(p.pro_ate).toLocaleDateString(LINGUA)) : "";
    const f = $("[data-form=dados]");
    for (const k of ["nome", "empresa", "nif", "morada", "codigo_postal", "cidade"]) f.elements[k].value = p[k] || "";
    f.elements.pais.value = p.pais || "PT";
  }

  const ICONE = { mac: "💻", iphone: "📱", ipad: "📱", navegador: "🌐" };
  function desenharAparelhos(lista) {
    const ul = $("[data-aparelhos]"); ul.replaceChildren();
    $("[data-aparelhos-vazio]").hidden = lista.length > 0;
    const rel = new Intl.RelativeTimeFormat(LINGUA, { numeric: "auto" });
    const aqui = localStorage.getItem("elo-aparelho");
    for (const d of lista) {
      const li = document.createElement("li");
      const dias = Math.round((new Date(d.ultimo_uso) - Date.now()) / 864e5);
      const quando = Math.abs(dias) < 1 ? rel.format(0, "day") : rel.format(dias, "day");
      const nome = document.createElement("div");
      nome.className = "conta-aparelho";
      const t = document.createElement("strong");
      t.textContent = `${ICONE[d.tipo] || "•"}  ${d.nome || d.tipo}${d.id === aqui ? " · " + T.conta_este : ""}`;
      const s = document.createElement("span");
      const entrada = { email: T.conta_entrada_email, mac: T.conta_entrada_mac, app: T.conta_entrada_app }[d.entrada] || T.conta_entrada_conta;
      s.textContent = [entrada, d.modelo, d.sistema, d.versao_app && "Elo " + d.versao_app, fmt(T.conta_visto, quando)].filter(Boolean).join(" · ");
      nome.append(t, s);
      const b = document.createElement("button");
      b.type = "button"; b.className = "conta-link conta-link--perigo"; b.textContent = T.conta_remover;
      b.addEventListener("click", async () => {
        b.disabled = true;
        try {
          await api("/rest/v1/rpc/remover_dispositivo", { metodo: "POST", corpo: { p_id: d.id } });
          if (d.id === aqui) { guardar(null); localStorage.removeItem("elo-aparelho"); return mostrar(); }
          li.remove(); $("[data-aparelhos-vazio]").hidden = ul.children.length > 0;
        } catch (e) { b.disabled = false; erro("[data-erro-conta]", e); }
      });
      li.append(nome, b); ul.append(li);
    }
  }

  // Países (nomes na língua da página)
  (() => {
    const cod = "PT BR ES FR DE IT NL BE LU IE AT CH GB US CA AO MZ CV GW ST TL PL CZ SK HU RO BG GR CY MT HR SI DK SE FI NO IS EE LV LT IN CN JP KR ID PK BD RU UA TR SA AE EG MA ZA NG MX AR CL CO PE AU NZ SG".split(" ");
    let nomes; try { nomes = new Intl.DisplayNames([LINGUA], { type: "region" }); } catch { }
    const sel = $("[data-paises]");
    cod.map(c => [c, nomes?.of(c) || c]).sort((a, b) => a[1].localeCompare(b[1], LINGUA))
      .forEach(([c, n]) => sel.add(new Option(n, c)));
  })();

  // ---------- entrar ----------
  let emailPedido = "";
  $("[data-form=email]").addEventListener("submit", async ev => {
    ev.preventDefault(); $("[data-erro]").textContent = "";
    const f = ev.currentTarget, email = f.elements.email.value.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { f.elements.email.focus(); return; }
    f.querySelector("button").disabled = true;
    try {
      await auth("otp", { email, create_user: true, data: { lingua: LINGUA } });
      emailPedido = email;
      f.hidden = true;
      const c = $("[data-form=codigo]"); c.hidden = false;
      $("[data-codigo-texto]").textContent = fmt(T.conta_codigo_x, email);
      c.elements.codigo.value = ""; c.elements.codigo.focus();
    } catch (e) { erro("[data-erro]", e); }
    f.querySelector("button").disabled = false;
  });
  $("[data-form=codigo]").addEventListener("submit", async ev => {
    ev.preventDefault(); $("[data-erro]").textContent = "";
    const f = ev.currentTarget, codigo = f.elements.codigo.value.replace(/\D/g, "");
    if (codigo.length < 6) { f.elements.codigo.focus(); return; }
    f.querySelector("button[type=submit]").disabled = true;
    try {
      guardar(await auth("verify", { type: "email", email: emailPedido, token: codigo }));
      await registarNavegador("email"); await mostrar();
    } catch (e) { erro("[data-erro]", e); }
    f.querySelector("button[type=submit]").disabled = false;
  });
  $("[data-form=codigo]").elements.codigo.addEventListener("input", ev => {
    const v = ev.target.value.replace(/\D/g, ""); ev.target.value = v;
    if (v.length === 6 || v.length === 8) ev.target.form.requestSubmit();   // entra sozinho ao completar
  });
  $("[data-outro-email]").addEventListener("click", () => {
    $("[data-form=codigo]").hidden = true; $("[data-form=email]").hidden = false; $("[data-erro]").textContent = "";
    $("[data-form=email]").elements.email.focus();
  });

  $("[data-sair]").addEventListener("click", async () => {
    // Remover este navegador já termina a sessão dele; se falhar, termina-a diretamente.
    try { await api("/rest/v1/rpc/remover_dispositivo", { metodo: "POST", corpo: { p_id: idNavegador() } }); }
    catch { try { await auth("logout", null, "POST", true); } catch { } }
    guardar(null); mostrar();
  });

  // ---------- dados ----------
  $("[data-form=dados]").addEventListener("submit", async ev => {
    ev.preventDefault();
    const f = ev.currentTarget, ok = $("[data-guardado]"); ok.textContent = "";
    const corpo = {};
    for (const k of ["nome", "empresa", "nif", "morada", "codigo_postal", "cidade", "pais"]) corpo[k] = f.elements[k].value.trim() || null;
    corpo.pais = corpo.pais || "PT"; corpo.nif = corpo.nif && corpo.nif.replace(/\s+/g, "").toUpperCase();
    f.querySelector("button").disabled = true;
    try {
      await api("/rest/v1/perfis?id=eq." + sessao.id, { metodo: "PATCH", corpo, prefer: "return=minimal" }); ok.textContent = T.conta_guardado;
      $("[data-dados-falta]").hidden = true;
      for (const k of ["nome", "morada", "codigo_postal", "cidade", "pais"]) f.elements[k].removeAttribute("aria-invalid");
      // Estava a meio de subscrever: com os dados guardados, segue para o pagamento.
      if (planoPendente) { const p = planoPendente; planoPendente = null; subscrever(p); }
    }
    catch (e) { erro("[data-erro-conta]", e); }
    f.querySelector("button").disabled = false;
  });

  $("[data-form=mudar-email]").addEventListener("submit", async ev => {
    ev.preventDefault();
    const f = ev.currentTarget, email = f.elements.email.value.trim().toLowerCase(), ok = $("[data-email-ok]");
    ok.textContent = "";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email === sessao.email) { f.elements.email.focus(); return; }
    try { await token(); await auth("user", { email }, "PUT", true); ok.textContent = T.conta_email_enviado; f.reset(); }
    catch (e) { erro("[data-erro-conta]", e); }
  });

  // ---------- pagamentos (portal do Stripe) ----------
  $("[data-portal]").addEventListener("click", async ev => {
    const b = ev.currentTarget; b.disabled = true;
    try { const { url } = await api("/functions/v1/conta/portal", { metodo: "POST", corpo: { lingua: LINGUA } }); location.href = url; }
    catch (e) {
      if (e.erro === "pagamentos_brevemente") { $("[data-portal-nota]").hidden = false; b.hidden = true; }
      else erro("[data-erro-conta]", e);
      b.disabled = false;
    }
  });

  // ---------- apagar ----------
  $("[data-apagar]").addEventListener("click", ev => { ev.currentTarget.hidden = true; const f = $("[data-form=apagar]"); f.hidden = false; f.elements.email.focus(); });
  $("[data-apagar-cancelar]").addEventListener("click", () => { $("[data-form=apagar]").hidden = true; $("[data-form=apagar]").reset(); $("[data-apagar]").hidden = false; });
  $("[data-form=apagar]").addEventListener("submit", async ev => {
    ev.preventDefault();
    const f = ev.currentTarget, conf = f.elements.email.value.trim().toLowerCase();
    if (conf !== sessao.email) { f.elements.email.focus(); f.elements.email.setAttribute("aria-invalid", "true"); return; }
    f.querySelector("button[type=submit]").disabled = true;
    try {
      await api("/functions/v1/conta/apagar", { metodo: "POST", corpo: { confirmar: sessao.email } });
      guardar(null); localStorage.removeItem("elo-aparelho"); mostrar();
    } catch (e) { erro("[data-erro-conta]", e); f.querySelector("button[type=submit]").disabled = false; }
  });

  // ---------- arranque ----------
  (async () => {
    const h = new URLSearchParams(location.hash.slice(1));
    if (h.has("ligacao") || h.has("access_token") || h.has("error_code")) history.replaceState(null, "", location.pathname + location.search);
    try {
      if (h.has("ligacao")) {               // vindo da app (Mac/iPhone): entra já com sessão
        guardar(await auth("verify", { type: "magiclink", token_hash: h.get("ligacao") }));
        await registarNavegador("app");
      } else if (h.has("access_token")) {   // vindo do link do email
        guardar({ access_token: h.get("access_token"), refresh_token: h.get("refresh_token"), expires_at: +h.get("expires_at") || 0,
          expires_in: +h.get("expires_in") || 3600 });
        const u = await auth("user", null, "GET", true); guardar({ ...sessao, expires_at: sessao.expira / 1000, user: u });
        await registarNavegador("email");
      }
    } catch (e) { guardar(null); }
    mostrar();
  })();
})();
