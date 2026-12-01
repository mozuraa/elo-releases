// Página Contacto: envia a mensagem para a função "contacto" (Supabase), que a manda por email para o suporte.
(() => {
  const f = document.querySelector('[data-contacto]'); if (!f) return;
  const T = JSON.parse(document.getElementById('ct-t').textContent);
  const URL_ = 'https://qfmusdryhcrojsjrkwpn.supabase.co/functions/v1/contacto';
  const aberto = Date.now();
  f.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const ok = f.querySelector('[data-ok]'), erro = f.querySelector('[data-erro]'); ok.textContent = ''; erro.textContent = '';
    const email = f.email.value.trim(), mensagem = f.mensagem.value.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { f.email.focus(); f.email.setAttribute('aria-invalid', 'true'); return; }
    f.email.removeAttribute('aria-invalid');
    if (mensagem.length < 5) { f.mensagem.focus(); return; }
    const b = f.querySelector('button'); b.disabled = true;
    try {
      const r = await fetch(URL_, { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, assunto: f.assunto.value, mensagem, website: f.website.value, lingua: document.documentElement.lang,
          segundos: Math.round((Date.now() - aberto) / 1000) }) });
      if (!r.ok) throw new Error(String(r.status));
      ok.textContent = T.ct_enviado; f.mensagem.value = '';
    } catch (e) { erro.textContent = T.ct_erro; }
    b.disabled = false;
  });
})();
