// Elo — site. Sem bibliotecas e sem rastreadores. Nada segue o rato; o pouco movimento que há vem do scroll.
(() => {
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const calmo = matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Topo: fundo de vidro só depois de fazer scroll.
  const topo = $('.topo');
  if (topo) { const f = () => topo.classList.toggle('com-fundo', scrollY > 10); addEventListener('scroll', f, { passive: true }); f(); }

  // Versão mais recente (ligação direta ao .dmg) e língua.
  fetch('/versao.json', { cache: 'no-cache' }).then(r => r.ok ? r.json() : null).then(v => {
    if (!v) return;
    $$('[data-descarregar]').forEach(a => { if (v.dmg) a.href = v.dmg; });
    $$('[data-versao]').forEach(e => { e.textContent = v.versao; });
  }).catch(() => {});
  const sel = $('[data-linguas]');
  if (sel) sel.addEventListener('change', () => { try { localStorage.setItem('elo-lingua', sel.value); } catch {} location.href = '/' + sel.value + '/'; });

  // ── Só na página inicial ─────────────────────────────────
  const ecra = $('[data-ecra-mac]');
  if (!ecra) return;

  // O mesmo ecrã do Mac no iPhone, no navegador e na app (cópias da cena).
  $$('[data-espelho]').forEach(alvo => { const c = ecra.cloneNode(true); c.removeAttribute('data-ecra-mac'); alvo.appendChild(c); });

  // O iPhone sobe um pouco enquanto a cena entra no ecrã.
  const iphone = $('[data-iphone]'), cena = $('[data-cena]');
  if (iphone && cena && !calmo) {
    let pedido = 0;
    const mover = () => { pedido = 0; const p = Math.max(0, Math.min(1, cena.getBoundingClientRect().top / innerHeight)); iphone.style.setProperty('--p', p.toFixed(3)); };
    addEventListener('scroll', () => { if (!pedido) pedido = requestAnimationFrame(mover); }, { passive: true }); mover();
  }

  // Aparecer ao entrar no ecrã.
  document.documentElement.classList.add('js');
  const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('visivel'); io.unobserve(e.target); } }), { rootMargin: '0px 0px -8% 0px' });
  $$('.revelar').forEach(el => io.observe(el));

  // Anel: arrastar (ou setas) para escolher onde a carga para, de 50 a 100 %.
  const anel = $('[data-anel]');
  if (anel) {
    const arco = $('.anel__arco', anel), pega = $('.anel__pega', anel), valor = $('[data-valor]', anel), estado = $('[data-estado]', anel);
    const definir = v => {
      v = Math.round(Math.max(50, Math.min(100, v)));
      arco.setAttribute('stroke-dasharray', `${v} 100`);
      const a = v / 100 * 2 * Math.PI;
      pega.setAttribute('cx', (100 + 84 * Math.cos(a)).toFixed(2)); pega.setAttribute('cy', (100 + 84 * Math.sin(a)).toFixed(2));
      valor.textContent = v; anel.setAttribute('aria-valuenow', v); anel.setAttribute('aria-valuetext', v + ' %');
      estado.textContent = v === 100 ? anel.dataset.total : anel.dataset.parada;
    };
    const doPonteiro = ev => {
      const r = anel.getBoundingClientRect();
      let a = Math.atan2(ev.clientY - r.top - r.height / 2, ev.clientX - r.left - r.width / 2) + Math.PI / 2;
      if (a < 0) a += 2 * Math.PI;
      definir(a / (2 * Math.PI) * 100);
    };
    anel.addEventListener('pointerdown', e => { anel.setPointerCapture(e.pointerId); doPonteiro(e); });
    anel.addEventListener('pointermove', e => { if (anel.hasPointerCapture(e.pointerId)) doPonteiro(e); });
    anel.addEventListener('keydown', e => {
      const v = +anel.getAttribute('aria-valuenow');
      if (e.key === 'ArrowRight' || e.key === 'ArrowUp') { definir(v + 5); e.preventDefault(); }
      if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') { definir(v - 5); e.preventDefault(); }
    });
    definir(80);
  }
})();
