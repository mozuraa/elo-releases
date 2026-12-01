// Elo — site interativo. Sem bibliotecas e sem rastreadores.
(() => {
  const raiz = document.documentElement;
  const calmo = false;   // as animações correm sempre (decisão do Rafael)
  const rato = matchMedia('(hover: hover) and (pointer: fine)').matches;
  const lim = (v, a, b) => Math.min(b, Math.max(a, v));

  // ── Rato global: luz, paralaxe ─────────────────────────────
  let mx = innerWidth / 2, my = innerHeight / 3, pedido = false;
  if (rato && !calmo) addEventListener('pointermove', e => {
    mx = e.clientX; my = e.clientY;
    if (!pedido) { pedido = true; requestAnimationFrame(() => {
      pedido = false;
      raiz.style.setProperty('--mx', mx + 'px'); raiz.style.setProperty('--my', my + 'px');
      raiz.style.setProperty('--px', ((mx / innerWidth) * 2 - 1).toFixed(3));
      raiz.style.setProperty('--py', ((my / innerHeight) * 2 - 1).toFixed(3));
    }); }
  }, { passive: true });

  // ── Rasto do rato: pequeno brilho verde que deixa rasto ───
  const tela = document.querySelector('[data-rasto]');
  if (tela && rato) {
    const ctx = tela.getContext('2d'), pontos = [], VIDA = 650;
    let dpr = 1, cor = '22,184,98';
    const medir = () => {
      dpr = Math.min(devicePixelRatio || 1, 2);
      tela.width = innerWidth * dpr; tela.height = innerHeight * dpr;
      const v = getComputedStyle(raiz).getPropertyValue('--verde').trim();
      const m = v.match(/^#([0-9a-f]{6})$/i);
      if (m) cor = [0, 2, 4].map(i => parseInt(m[1].slice(i, i + 2), 16)).join(',');
    };
    medir(); addEventListener('resize', medir);
    matchMedia('(prefers-color-scheme: dark)').addEventListener('change', medir);
    addEventListener('pointermove', e => {
      const t = performance.now(), u = pontos[pontos.length - 1];
      if (u) {   // preenche o caminho entre dois eventos para o rasto ficar contínuo
        const dx = e.clientX - u.x, dy = e.clientY - u.y, passos = Math.min(24, Math.floor(Math.hypot(dx, dy) / 5));
        for (let k = 1; k < passos; k++) pontos.push({ x: u.x + dx * k / passos, y: u.y + dy * k / passos, t: u.t + (t - u.t) * k / passos });
      }
      pontos.push({ x: e.clientX, y: e.clientY, t });
    }, { passive: true });
    const desenhar = agora => {
      ctx.clearRect(0, 0, tela.width, tela.height);
      while (pontos.length && agora - pontos[0].t > VIDA) pontos.shift();
      for (let i = 0; i < pontos.length; i++) {
        const p = pontos[i], vida = 1 - (agora - p.t) / VIDA, r = (4 + 14 * vida) * dpr;
        const g = ctx.createRadialGradient(p.x * dpr, p.y * dpr, 0, p.x * dpr, p.y * dpr, r);
        g.addColorStop(0, `rgba(${cor},${0.38 * vida})`); g.addColorStop(1, `rgba(${cor},0)`);
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(p.x * dpr, p.y * dpr, r, 0, Math.PI * 2); ctx.fill();
      }
      const u = pontos[pontos.length - 1];
      if (u) {   // brilho da ponta (pequeno)
        const r = 70 * dpr, g = ctx.createRadialGradient(u.x * dpr, u.y * dpr, 0, u.x * dpr, u.y * dpr, r);
        g.addColorStop(0, `rgba(${cor},.16)`); g.addColorStop(1, `rgba(${cor},0)`);
        ctx.fillStyle = g; ctx.fillRect(u.x * dpr - r, u.y * dpr - r, r * 2, r * 2);
      }
      requestAnimationFrame(desenhar);
    };
    requestAnimationFrame(desenhar);
  }

  // ── 1. O anel: escolhe o limite com o rato ────────────────
  const anel = document.querySelector('[data-anel]');
  if (anel) {
    const svg = anel.querySelector('svg'), carga = anel.querySelector('.anel-carga'), ponto = anel.querySelector('.anel-ponto');
    const marcas = anel.querySelector('.anel-marcas'), entrada = anel.querySelector('[data-limite-input]');
    const numero = document.querySelector('[data-limite]'), palco = document.querySelector('.palco');
    const R = 250, C = 2 * Math.PI * R, NS = 'http://www.w3.org/2000/svg';
    for (let v = 0; v < 100; v += 5) {           // marcas de 5 em 5 %
      const a = (v / 100) * 2 * Math.PI - Math.PI / 2, forte = v % 25 === 0, r1 = R + 34, r2 = R + (forte ? 52 : 44);
      const l = document.createElementNS(NS, 'line');
      l.setAttribute('x1', 300 + r1 * Math.cos(a)); l.setAttribute('y1', 300 + r1 * Math.sin(a));
      l.setAttribute('x2', 300 + r2 * Math.cos(a)); l.setAttribute('y2', 300 + r2 * Math.sin(a));
      if (forte) l.classList.add('forte'); marcas.append(l);
    }
    let alvo = 80, atual = calmo ? 80 : 20, ultimo = 80;
    const desenhar = v => {
      carga.style.strokeDasharray = `${(v / 100) * C} ${C}`;
      const a = (v / 100) * 2 * Math.PI - Math.PI / 2;
      ponto.setAttribute('transform', `translate(${300 + R * Math.cos(a)} ${300 + R * Math.sin(a)})`);
    };
    const definir = v => {
      alvo = lim(Math.round(v / 5) * 5, 20, 100);
      if (alvo !== ultimo) {
        ultimo = alvo; numero.textContent = alvo; entrada.value = alvo;
        numero.classList.remove('bump'); void numero.offsetWidth; numero.classList.add('bump');
        setTimeout(() => numero.classList.remove('bump'), 160);
      }
    };
    const loop = () => { atual += (alvo - atual) * 0.14; if (Math.abs(alvo - atual) < 0.05) atual = alvo; desenhar(atual); requestAnimationFrame(loop); };
    desenhar(atual); requestAnimationFrame(loop);
    const angulo = (x, y) => {
      const r = svg.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      let g = Math.atan2(y - cy, x - cx) * 180 / Math.PI + 90; if (g < 0) g += 360;
      return g / 3.6;
    };
    let tocou = false;
    if (rato) palco.addEventListener('pointermove', e => { tocou = true; definir(angulo(e.clientX, e.clientY)); });
    anel.addEventListener('pointerdown', e => { tocou = true; anel.setPointerCapture(e.pointerId); definir(angulo(e.clientX, e.clientY)); });
    anel.addEventListener('pointermove', e => { if (e.buttons) definir(angulo(e.clientX, e.clientY)); });
    entrada.addEventListener('input', () => { tocou = true; definir(+entrada.value); });
    if (!calmo) setTimeout(() => { if (!tocou) definir(80); }, 300);   // entrada: enche até 80 %
  }

  // ── Progresso de scroll de uma secção (0 → 1) ──────────────
  const progresso = el => { const r = el.getBoundingClientRect(); return lim(-r.top / (r.height - innerHeight), 0, 1); };

  // ── 2. Manifesto: palavras acendem ─────────────────────────
  const man = document.querySelector('[data-revelar-palavras]');
  let palavras = [];
  if (man) {
    const txt = man.textContent.trim(); man.textContent = '';
    txt.split(/\s+/).forEach((w, i, arr) => {
      const s = document.createElement('span'); s.className = 'p' + (w.startsWith('*') ? ' verde' : ''); s.textContent = w.replace(/\*/g, '');
      man.append(s, i < arr.length - 1 ? ' ' : '');
    });
    palavras = [...man.querySelectorAll('.p')];
  }

  // ── 3. Mochila: a tampa fecha com o scroll ─────────────────
  const moch = document.querySelector('.mochila'), port = document.querySelector('[data-portatil]');
  const legendas = [...document.querySelectorAll('[data-legenda]')], chips = [...document.querySelectorAll('[data-chip]')];
  const leque = document.querySelector('[data-leque]');

  const aoScroll = () => {
    if (man) {
      const r = man.getBoundingClientRect(), p = lim((innerHeight * 0.85 - r.top) / (r.height + innerHeight * 0.35), 0, 1);
      const n = calmo ? palavras.length : Math.round(p * palavras.length);
      palavras.forEach((w, i) => w.classList.toggle('on', i < n));
    }
    if (moch) {
      const p = calmo ? 1 : progresso(moch);
      port.style.setProperty('--abertura', (1 - lim((p - 0.12) / 0.42, 0, 1)).toFixed(3));
      const i = p < 0.3 ? 0 : p < 0.62 ? 1 : 2;
      legendas.forEach((l, j) => l.classList.toggle('on', j === i));
      chips.forEach((c, j) => c.classList.toggle('on', p > 0.5 + j * 0.08));
    }
    if (leque) {
      const r = leque.getBoundingClientRect(), p = lim(1 - (r.top + r.height / 2) / innerHeight, 0, 1);
      leque.style.setProperty('--abrir', (p * 2 - 0.6).toFixed(3));
    }
  };
  let sPedido = false;
  addEventListener('scroll', () => { if (!sPedido) { sPedido = true; requestAnimationFrame(() => { sPedido = false; aoScroll(); }); } }, { passive: true });
  addEventListener('resize', aoScroll); aoScroll();

  // ── Revelar ao entrar no ecrã (com cascata) ────────────────
  const obs = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('visto'); obs.unobserve(e.target); } }), { threshold: 0.15 });
  document.querySelectorAll('[data-revelar]').forEach(el => {
    const irmaos = [...el.parentElement.children].filter(x => x.hasAttribute('data-revelar'));
    el.style.setProperty('--atraso', irmaos.indexOf(el) * 70 + 'ms'); obs.observe(el);
  });

  // ── Cartões: inclinação 3D e foco de luz que segue o rato ─
  if (rato && !calmo) document.querySelectorAll('[data-tilt]').forEach(c => {
    c.addEventListener('pointermove', e => {
      const r = c.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
      c.style.setProperty('--ry', ((x - 0.5) * 8).toFixed(2) + 'deg'); c.style.setProperty('--rx', ((0.5 - y) * 8).toFixed(2) + 'deg');
      c.style.setProperty('--cx', x * 100 + '%'); c.style.setProperty('--cy', y * 100 + '%');
    });
    c.addEventListener('pointerleave', () => { c.style.setProperty('--rx', '0deg'); c.style.setProperty('--ry', '0deg'); });
  });

  // ── Botões-íman ────────────────────────────────────────────
  if (rato && !calmo) document.querySelectorAll('.iman').forEach(b => {
    b.addEventListener('pointermove', e => {
      const r = b.getBoundingClientRect();
      b.style.transform = `translate(${(e.clientX - r.left - r.width / 2) * 0.18}px, ${(e.clientY - r.top - r.height / 2) * 0.3}px)`;
    });
    b.addEventListener('pointerleave', () => { b.style.transform = ''; });
  });

  // ── Cartão da barra de menus: troca de ícone ───────────────
  const ic = document.querySelector('[data-icone]'), caixa = document.querySelector('[data-icones]');
  if (ic && caixa) {
    const lista = ['🔗', '🔋', '🎒', '🍃', '⚡', '●'], k = { i: 0 };
    const trocar = () => { ic.classList.add('troca'); setTimeout(() => { k.i = (k.i + 1) % lista.length; ic.textContent = lista[k.i]; ic.classList.remove('troca'); }, 140); };
    caixa.addEventListener('click', trocar);
    if (!calmo) setInterval(() => { if (!document.hidden) trocar(); }, 1800);
  }

  // ── Menu do telemóvel ──────────────────────────────────────
  const barra = document.querySelector('.barra'), botaoMenu = document.querySelector('[data-menu]');
  if (barra && botaoMenu) {
    const abrir = on => { barra.classList.toggle('aberta', on); botaoMenu.setAttribute('aria-expanded', String(on)); };
    botaoMenu.addEventListener('click', e => { e.stopPropagation(); abrir(!barra.classList.contains('aberta')); });
    barra.querySelectorAll('.barra__nav a').forEach(a => a.addEventListener('click', () => abrir(false)));
    document.addEventListener('click', e => { if (!barra.contains(e.target)) abrir(false); });
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && barra.classList.contains('aberta')) { abrir(false); botaoMenu.focus(); } });
    addEventListener('scroll', () => { if (barra.classList.contains('aberta')) abrir(false); }, { passive: true });
  }

  // ── Versão mais recente e língua ───────────────────────────
  fetch('/versao.json', { cache: 'no-cache' }).then(r => r.ok ? r.json() : null).then(v => {
    if (!v) return;
    document.querySelectorAll('[data-descarregar]').forEach(a => { if (v.dmg) a.href = v.dmg; });
    document.querySelectorAll('[data-versao]').forEach(e => { e.textContent = v.versao; });
    // Cartão "sempre na última versão": a versão anterior → a atual
    const [ma, mi] = String(v.versao).split('.').map(Number);
    document.querySelectorAll('[data-versao-antes]').forEach(e => { e.textContent = `${ma}.${Math.max(0, mi - 1)}`; });
  }).catch(() => {});
  const sel = document.querySelector('[data-linguas]');
  if (sel) sel.addEventListener('change', () => { try { localStorage.setItem('elo-lingua', sel.value); } catch {} location.href = '/' + sel.value + '/'; });
})();

// Ecrã do Mac ao centro: inclina-se com o rato, o cursor do Mac segue o teu, os aparelhos à volta mexem-se em profundidade.
// Sem rato (telemóvel), o cursor passeia sozinho e "toca" de vez em quando.
(() => {
  const cena = document.querySelector('[data-cena]'); if (!cena) return;
  const ecra = cena.querySelector('[data-ecra]'), toque = cena.querySelector('[data-toque]');
  const aparelhos = [...cena.querySelectorAll('[data-prof]')];
  const semMov = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const pos = (x, y) => { ecra.style.setProperty('--cx', (8 + x * 84).toFixed(1) + '%'); ecra.style.setProperty('--cy', (10 + y * 80).toFixed(1) + '%'); };
  const tocar = () => { toque.classList.remove('vivo'); void toque.offsetWidth; toque.classList.add('vivo'); };
  let auto = null;
  const passear = () => {
    if (semMov || auto) return;
    let t = 0; auto = setInterval(() => { t += 1; pos(.5 + .35 * Math.sin(t / 9), .5 + .3 * Math.sin(t / 6)); if (t % 28 === 0) tocar(); }, 120);
  };
  cena.closest('section').addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse' || semMov) return;
    if (auto) { clearInterval(auto); auto = null; }
    const r = cena.getBoundingClientRect(), nx = (e.clientX - r.left) / r.width, ny = (e.clientY - r.top) / r.height;
    ecra.style.setProperty('--ry', ((nx - .5) * 10).toFixed(2) + 'deg'); ecra.style.setProperty('--rx', ((.5 - ny) * 8).toFixed(2) + 'deg');
    const er = ecra.getBoundingClientRect();
    pos(Math.min(1, Math.max(0, (e.clientX - er.left) / er.width)), Math.min(1, Math.max(0, (e.clientY - er.top) / er.height)));
    for (const a of aparelhos) { const k = +a.dataset.prof; a.style.setProperty('--px', ((nx - .5) * -k).toFixed(1) + 'px'); a.style.setProperty('--py', ((ny - .5) * -k).toFixed(1) + 'px'); }
  });
  cena.closest('section').addEventListener('pointerdown', (e) => { if (e.pointerType === 'mouse') tocar(); });
  cena.closest('section').addEventListener('pointerleave', () => { ecra.style.setProperty('--rx', '0deg'); ecra.style.setProperty('--ry', '0deg'); passear(); });
  passear();
})();
