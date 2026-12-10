/* DataAgile · botão de feedback (o megafone). OBRIGATÓRIO em toda aplicação DataAgile.
   JavaScript puro, sem dependência: funciona com qualquer backend (PHP, Python, Java, .NET, Node...).
   O backend só precisa de uma rota POST multipart que abre o chamado no GLPI (contrato em references/megafone-feedback.md).

   Uso:
     <div id="da-feedback-slot"></div>   (no topo, ao lado do avatar)
     <link rel="stylesheet" href="assets/shell/feedback.css"> <script src="assets/shell/feedback.js"></script>
     DAFeedback.init({ endpoint: '/api/v1/feedback', enabled: true, produto: 'PR Monitor', versao: '1.22.1', commit: 'f05fe70' });

   Opções:
     enabled   false (ou GLPI não configurado no servidor) = o botão NÃO aparece
     headers   () => ({ 'X-CSRF': ... })  cabeçalhos extras (a sessão do usuário vai por cookie)
     simular   true = não envia nada; mostra um número de chamado de mentira (só para protótipo)
   Fluxo: menu (Reportar erro, Sugestão de melhoria, Feedback geral) -> descrição obrigatória -> várias imagens (10 MB cada)
          -> gravação da aba do Chrome (webm, 5 min, 50 MB; exige HTTPS) -> mira (elemento ou área) com print
          -> dados técnicos com prévia e consentimento -> POST -> número e link do chamado. */
(function () {
  const MB = 1048576, MAX_IMG = 10, MAX_IMG_MB = 10, MAX_VIDEO_MB = 50, MAX_REC_S = 300;
  const CATS = { erro: 'Reportar erro', melhoria: 'Sugestão de melhoria', feedback: 'Feedback geral' };
  const $ = (s, r = document) => r.querySelector(s);
  const desktop = () => matchMedia('(min-width: 1025px)').matches;
  const tam = n => n >= MB ? (n / MB).toFixed(1).replace('.', ',') + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB';
  const mmss = s => String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
  const descreve = el => el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + [...el.classList].slice(0, 2).map(c => '.' + c).join('');
  const trilha = el => { const p = []; for (let n = el; n && n !== document.documentElement && p.length < 6; n = n.parentElement) p.unshift(descreve(n)); return p.join(' > '); };

  const ICONE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m3 11 18-5v12L3 14v-3z"/><path d="M11.6 16.8a3 3 0 1 1-5.8-1.6"/></svg>';
  const DIALOGO = `
<h2 id="daf-t">Reportar erro</h2>
<p class="da-sub" id="daf-d">Descreva com detalhes. A equipe DataAgile recebe como chamado.</p>
<div id="daf-form">
  <div class="da-campo"><label for="daf-msg">Descrição (obrigatório)</label><textarea id="daf-msg" rows="6" placeholder="Descreva o erro, a sugestão ou o seu feedback…"></textarea></div>
  <div class="da-campo"><span class="daf-rot" id="daf-img-r">Imagens (opcional, quantas precisar, até 10 MB cada)</span>
    <div class="da-acoes"><input class="da-vh" id="daf-file" type="file" accept="image/*" multiple aria-labelledby="daf-img-r"><label class="da-btn" for="daf-file">Escolher imagens</label><span class="da-sutil" id="daf-nome">Nenhuma imagem escolhida</span></div>
  </div>
  <div class="da-campo daf-so-desk da-esp" id="daf-rec-bloco"><span class="daf-rot">Gravação da tela (opcional)</span>
    <p class="da-sub">Grava a aba do Chrome enquanto você reproduz o erro, até 5 minutos. O Chrome vai pedir permissão: escolha esta aba. Nada sai do seu navegador até você enviar.</p>
    <p class="daf-erro" id="daf-rec-aviso" hidden>A gravação precisa de HTTPS e de um navegador com captura de tela. Abra o sistema por https:// e use o Chrome.</p>
    <div class="da-acoes"><button class="da-btn" type="button" id="daf-rec">Gravar a aba do Chrome</button></div>
  </div>
  <ul class="daf-anexos" id="daf-anexos" aria-label="Anexos do chamado"></ul>
  <div class="daf-so-desk da-esp"><button class="da-btn" type="button" id="daf-mira">Selecionar elemento na tela</button></div>
  <p class="da-sub da-esp" id="daf-elem" hidden></p>
  <div class="daf-so-desk da-esp" id="daf-tech">
    <label class="da-interruptor"><p>Incluir dados técnicos no chamado</p><input type="checkbox" id="daf-tech-on" checked></label>
    <p class="da-sub">Ajudam a equipe a entender o que aconteceu. Os dados técnicos levam só o endereço sem parâmetros. O print mostra a tela como está: confira se não há dado sensível visível antes de enviar.</p>
    <p class="da-sub" id="daf-tech-off" hidden>Dados técnicos: não serão enviados</p>
    <details><summary class="da-sutil">Ver o que será enviado</summary><pre class="daf-pre" id="daf-pre"></pre></details>
  </div>
  <p class="daf-erro" id="daf-erro" role="alert" hidden></p>
</div>
<div id="daf-ok" hidden>
  <p class="da-sub">Chamado <strong id="daf-num"></strong> aberto na equipe DataAgile. Obrigado! <a id="daf-link" target="_blank" rel="noreferrer">Abrir chamado</a></p>
  <p class="da-sub" id="daf-aviso-ok" hidden></p>
  <span class="da-exemplo" id="daf-sim" hidden>Simulação: nada foi enviado ao GLPI</span>
</div>
<div class="da-acoes da-acoes-fim"><button class="da-btn da-btn-texto" type="button" id="daf-cancel">Cancelar</button><button class="da-btn da-btn-acao" type="button" id="daf-enviar" disabled aria-disabled="true" title="Escreva a descrição para enviar">Enviar</button></div>`;

  function init(cfg) {
    cfg = Object.assign({ endpoint: '/api/v1/feedback', enabled: true, slot: '#da-feedback-slot', headers: () => ({}), simular: false, produto: document.title, versao: '', commit: '' }, cfg || {});
    const slot = $(cfg.slot);
    if (!cfg.enabled || !slot) return null; // sem GLPI configurado: sem botão

    /* ---- trilha técnica: cliques, navegação, rede (só método/rota/status) e erros de console ---- */
    const migalhas = [], erros = []; let mirando = false, gravando = false, fb = null, urls = [];
    const nota = (category, message, data) => { migalhas.push({ category, message: String(message).slice(0, 300), ts: Math.round(Date.now() / 1000), ...(data ? { data } : {}) }); if (migalhas.length > 100) migalhas.shift(); };
    document.addEventListener('click', e => { const el = e.target.closest('button, a, input, select, textarea'); if (el && !mirando) nota('ui.click', descreve(el)); }, true);
    addEventListener('hashchange', () => nota('navigation', location.hash));
    addEventListener('popstate', () => nota('navigation', location.pathname));
    addEventListener('error', e => erros.push(String(e.message).slice(0, 300)));
    const ce = console.error; console.error = function () { erros.push([...arguments].map(String).join(' ').slice(0, 300)); if (erros.length > 20) erros.shift(); return ce.apply(console, arguments); };
    const f0 = window.fetch; window.fetch = function (r, o) {
      const url = typeof r === 'string' ? r : (r && r.url) || '', method = ((o && o.method) || (r && r.method) || 'GET').toUpperCase();
      return f0.apply(this, arguments).then(res => { try { nota('fetch', method + ' ' + new URL(url, location.href).pathname, { method, path: new URL(url, location.href).pathname, status: res.status }); } catch (e) { /* ignora */ } return res; });
    };
    const techCtx = () => ({ version: 1, captured_at: new Date().toISOString(), release: cfg.produto + '@' + cfg.versao, user_agent: navigator.userAgent, viewport: { w: innerWidth, h: innerHeight }, lang: navigator.language, breadcrumbs: migalhas.slice(-20) });
    const rota = () => cfg.rota ? cfg.rota() : location.pathname + location.hash;

    /* ---- botão e menu ---- */
    slot.classList.add('da-popup-wrap');
    slot.innerHTML = '<button class="da-icone-btn da-megafone" type="button" id="daf-botao" data-testid="feedback-button" aria-label="Enviar feedback" aria-expanded="false" aria-haspopup="true" aria-controls="daf-menu" title="Enviar feedback">' + ICONE + '</button>'
      + '<div class="da-popup da-popup-estreito" id="daf-menu" role="menu" data-testid="feedback-menu" data-da-fecha-fora hidden>'
      + Object.keys(CATS).map(k => '<button type="button" role="menuitem" data-testid="feedback-cat-' + k + '" data-daf="' + k + '">' + CATS[k] + '</button>').join('') + '</div>';
    const dlg = document.createElement('dialog'); dlg.className = 'da-dialogo'; dlg.id = 'daf-dialogo'; dlg.setAttribute('data-testid', 'feedback-dialog'); dlg.setAttribute('aria-labelledby', 'daf-t'); dlg.innerHTML = DIALOGO; document.body.appendChild(dlg);
    const extra = document.createElement('div'); extra.innerHTML = '<div class="daf-mira-dica" id="daf-mira-dica" hidden>Clique ou arraste pra marcar uma área · Esc cancela<span id="daf-mira-rot"></span></div><div class="daf-mira-caixa" id="daf-mira-caixa" hidden></div><div class="daf-rec-bar" id="daf-rec-bar" role="status" hidden><span class="daf-rec-ponto" aria-hidden="true"></span><b>Gravando</b><span class="da-num" id="daf-rec-tempo">00:00</span><button class="da-btn" type="button" id="daf-rec-parar">Parar gravação</button></div>'; document.body.append(...extra.children);
    const menu = $('#daf-menu'), botao = $('#daf-botao');
    const podeGravar = () => desktop() && Boolean(navigator.mediaDevices && navigator.mediaDevices.getDisplayMedia) && typeof MediaRecorder !== 'undefined';
    const aviso = m => { const e = $('#daf-erro'); e.textContent = m || ''; e.hidden = !m; };

    function estado() { const ok = fb.msg.trim().length > 0 && !fb.enviando, b = $('#daf-enviar'); b.disabled = !ok; b.setAttribute('aria-disabled', String(!ok)); b.title = ok ? '' : 'Escreva a descrição para enviar'; b.textContent = fb.enviando ? 'Enviando…' : 'Enviar'; }
    function anexos() {
      urls.forEach(u => URL.revokeObjectURL(u)); urls = []; const ul = $('#daf-anexos'); ul.textContent = '';
      const item = (thumb, nome, info, rotulo, remover) => {
        const li = document.createElement('li'), t = document.createElement('div'), n = document.createElement('span'), i = document.createElement('small'), b = document.createElement('button');
        t.className = 'daf-nome'; n.textContent = nome; i.textContent = info; t.append(n, i);
        b.type = 'button'; b.className = 'da-btn da-btn-texto'; b.textContent = 'Remover'; b.setAttribute('aria-label', rotulo); b.addEventListener('click', remover); li.append(thumb, t, b); ul.appendChild(li);
      };
      fb.imgs.forEach((it, i) => {
        const th = document.createElement('img'), u = URL.createObjectURL(it.file); urls.push(u); th.src = u; th.alt = 'Pré-visualização de ' + it.file.name;
        item(th, it.file.name, (it.origem === 'mira' ? 'print da mira · ' : '') + tam(it.file.size), 'Remover imagem ' + it.file.name, () => { if (it.origem === 'mira') fb.ctx = null; fb.imgs.splice(i, 1); desenha(); });
      });
      if (fb.video) {
        const v = document.createElement('video'), u = URL.createObjectURL(fb.video.file); urls.push(u); v.src = u; v.controls = true; v.preload = 'metadata'; v.setAttribute('aria-label', 'Pré-visualização da gravação da tela');
        item(v, 'gravacao-tela.webm', mmss(fb.video.seg) + ' · ' + tam(fb.video.file.size) + ' · aba do Chrome', 'Remover gravação da tela', () => { fb.video = null; desenha(); });
      }
      const n = fb.imgs.length; $('#daf-nome').textContent = n ? n + (n === 1 ? ' imagem anexada' : ' imagens anexadas') : 'Nenhuma imagem escolhida';
    }
    function desenha() {
      $('#daf-t').textContent = CATS[fb.cat]; $('#daf-msg').value = fb.msg; anexos();
      $('#daf-elem').hidden = !fb.ctx; if (fb.ctx) $('#daf-elem').textContent = fb.ctx.modo === 'area' ? 'Área selecionada na tela' : 'Elemento selecionado: ' + (fb.ctx.breadcrumb_dom.split(' > ').pop() || fb.ctx.tag);
      $('#daf-mira').textContent = fb.ctx ? 'Selecionar outro elemento' : 'Selecionar elemento na tela';
      const ok = podeGravar(); $('#daf-rec-bloco').hidden = !desktop(); $('#daf-rec').disabled = !ok; $('#daf-rec-aviso').hidden = ok; $('#daf-rec').textContent = fb.video ? 'Gravar de novo' : 'Gravar a aba do Chrome';
      $('#daf-tech-on').checked = fb.incluiTech; $('#daf-tech-off').hidden = fb.incluiTech;
      $('#daf-pre').textContent = JSON.stringify({ ...(fb.incluiTech ? { tech_context: fb.tech } : {}), ...(fb.ctx ? { element_context: fb.ctx } : {}) }, null, 2); estado();
    }
    function abre(cat) {
      fb = { cat, msg: '', imgs: [], video: null, ctx: null, incluiTech: true, tech: desktop() ? techCtx() : null, enviando: false };
      $('#daf-form').hidden = false; $('#daf-ok').hidden = true; aviso(''); $('#daf-cancel').textContent = 'Cancelar'; $('#daf-enviar').hidden = false;
      $('#daf-d').textContent = 'Descreva com detalhes. A equipe DataAgile recebe como chamado.'; $('#daf-file').value = ''; desenha(); dlg.showModal();
    }
    botao.addEventListener('click', e => { e.stopPropagation(); const abrir = menu.hidden; if (window.DAShell) DAShell.fechar(); menu.hidden = !abrir; botao.setAttribute('aria-expanded', String(abrir)); });
    menu.addEventListener('click', e => { const b = e.target.closest('[data-daf]'); if (b) { menu.hidden = true; botao.setAttribute('aria-expanded', 'false'); abre(b.dataset.daf); } });
    document.addEventListener('click', e => { if (!e.target.closest('#da-feedback-slot, ' + cfg.slot)) { menu.hidden = true; botao.setAttribute('aria-expanded', 'false'); } });
    $('#daf-msg').addEventListener('input', e => { fb.msg = e.target.value; estado(); });
    $('#daf-tech-on').addEventListener('change', e => { fb.incluiTech = e.target.checked; desenha(); });
    $('#daf-cancel').addEventListener('click', () => dlg.close());
    dlg.addEventListener('close', () => { if (!mirando && !gravando) fb = null; });
    $('#daf-file').addEventListener('change', e => {
      const av = [];
      [...e.target.files].forEach(f => {
        if (!f.type.startsWith('image/')) av.push(f.name + ' não é imagem: ignorada.');
        else if (f.size > MAX_IMG_MB * MB) av.push(f.name + ' passa de ' + MAX_IMG_MB + ' MB: ignorada.');
        else if (fb.imgs.length >= MAX_IMG) av.push('Limite de ' + MAX_IMG + ' imagens: ' + f.name + ' ignorada.');
        else fb.imgs.push({ file: f, origem: 'arquivo' });
      });
      e.target.value = ''; aviso(av.join(' ')); desenha();
    });

    /* ---- envio ---- */
    $('#daf-enviar').addEventListener('click', async () => {
      if (!fb || !fb.msg.trim()) return; fb.enviando = true; estado(); aviso('');
      try {
        let r;
        if (cfg.simular) { await new Promise(ok => setTimeout(ok, 800)); r = { ticket_id: 4000 + Math.floor(Math.random() * 900), ticket_url: '#', simulado: true }; }
        else {
          const form = new FormData();
          form.append('category', fb.cat); form.append('message', fb.msg.trim()); form.append('route', rota());
          fb.imgs.forEach(it => form.append('attachments', it.file, it.file.name));
          if (fb.video) form.append('recording', fb.video.file, 'gravacao-tela.webm');
          if (fb.ctx) form.append('element_context', JSON.stringify(fb.ctx));
          if (fb.incluiTech && fb.tech) form.append('tech_context', JSON.stringify(fb.tech));
          const res = await f0.call(window, cfg.endpoint, { method: 'POST', body: form, credentials: 'same-origin', headers: cfg.headers() });
          if (!res.ok) throw new Error(res.status === 429 ? 'Muitos envios seguidos. Tente de novo em alguns minutos.' : 'Não foi possível abrir o chamado. Tente novamente.');
          r = await res.json();
        }
        $('#daf-num').textContent = '#' + r.ticket_id; $('#daf-link').href = r.ticket_url || '#'; $('#daf-sim').hidden = !r.simulado;
        const av = [r.attachment_error, r.tech_context_error].filter(Boolean).join(' '); $('#daf-aviso-ok').hidden = !av; $('#daf-aviso-ok').textContent = av;
        $('#daf-form').hidden = true; $('#daf-ok').hidden = false; $('#daf-enviar').hidden = true; $('#daf-cancel').textContent = 'Fechar'; $('#daf-d').textContent = 'Chamado aberto na equipe DataAgile.';
      } catch (err) { aviso(err.message || 'Não foi possível abrir o chamado. Tente novamente.'); }
      finally { if (fb) { fb.enviando = false; estado(); } }
    });

    /* ---- gravação da aba (getDisplayMedia + MediaRecorder); o diálogo fecha e volta com o vídeo ---- */
    $('#daf-rec').addEventListener('click', async () => {
      aviso(''); let stream;
      try { stream = await navigator.mediaDevices.getDisplayMedia({ video: { displaySurface: 'browser' }, audio: false, preferCurrentTab: true, selfBrowserSurface: 'include' }); }
      catch (err) { aviso('A gravação não começou: ' + (err && err.name === 'NotAllowedError' ? 'você cancelou ou o Chrome negou a permissão.' : 'o navegador não conseguiu capturar a tela.')); return; }
      fb.msg = $('#daf-msg').value; gravando = true; dlg.close();
      const tipo = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'].find(t => MediaRecorder.isTypeSupported(t));
      const rec = new MediaRecorder(stream, { ...(tipo ? { mimeType: tipo } : {}), videoBitsPerSecond: 1500000 }), partes = [], t0 = Date.now();
      const bar = $('#daf-rec-bar'), tempo = $('#daf-rec-tempo'); bar.hidden = false; tempo.textContent = '00:00';
      const parar = () => { if (rec.state !== 'inactive') rec.stop(); };
      const tick = setInterval(() => { const sg = Math.floor((Date.now() - t0) / 1000); tempo.textContent = mmss(sg); if (sg >= MAX_REC_S) parar(); }, 500);
      rec.ondataavailable = e => { if (e.data.size) partes.push(e.data); };
      rec.onstop = () => {
        clearInterval(tick); stream.getTracks().forEach(t => t.stop()); bar.hidden = true; gravando = false;
        const blob = new Blob(partes, { type: 'video/webm' }), seg = Math.max(1, Math.round((Date.now() - t0) / 1000));
        if (blob.size > MAX_VIDEO_MB * MB) aviso('A gravação ficou com ' + tam(blob.size) + ', acima de ' + MAX_VIDEO_MB + ' MB. Grave um trecho menor.');
        else { fb.video = { file: new File([blob], 'gravacao-tela.webm', { type: 'video/webm' }), seg }; fb.tech = techCtx(); }
        dlg.showModal(); desenha();
      };
      stream.getVideoTracks()[0].addEventListener('ended', parar); $('#daf-rec-parar').onclick = parar; rec.start(1000);
    });

    /* ---- mira: clique marca um elemento, arraste marca uma área, Esc cancela; o print é um quadro da aba recortado ---- */
    async function printDaArea(r) {
      const s = await navigator.mediaDevices.getDisplayMedia({ video: { displaySurface: 'browser' }, audio: false, preferCurrentTab: true, selfBrowserSurface: 'include' });
      try {
        const v = document.createElement('video'); v.srcObject = s; v.muted = true; await v.play(); await new Promise(ok => setTimeout(ok, 250));
        const k = v.videoWidth / innerWidth, c = document.createElement('canvas'); c.width = Math.max(1, Math.round(r.width * k)); c.height = Math.max(1, Math.round(r.height * k));
        c.getContext('2d').drawImage(v, r.left * k, r.top * k, r.width * k, r.height * k, 0, 0, c.width, c.height);
        return await new Promise(ok => c.toBlob(ok, 'image/png'));
      } finally { s.getTracks().forEach(t => t.stop()); }
    }
    $('#daf-mira').addEventListener('click', () => {
      fb.msg = $('#daf-msg').value; mirando = true; dlg.close(); document.body.classList.add('daf-mirando');
      const dica = $('#daf-mira-dica'), caixa = $('#daf-mira-caixa'), rot = $('#daf-mira-rot'); dica.hidden = false; rot.textContent = '';
      let alvo = null, ini = null, arrasto = false;
      const desenhaCaixa = r => { caixa.hidden = false; Object.assign(caixa.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' }); };
      const area = e => ({ left: Math.min(ini.x, e.clientX), top: Math.min(ini.y, e.clientY), width: Math.abs(e.clientX - ini.x), height: Math.abs(e.clientY - ini.y) });
      const sob = (x, y) => { const el = document.elementFromPoint(x, y); return el && !el.closest('#daf-mira-dica, #daf-mira-caixa') ? el : null; };
      const move = e => { if (ini && Math.hypot(e.clientX - ini.x, e.clientY - ini.y) > 5) arrasto = true; if (arrasto) { desenhaCaixa(area(e)); return; } alvo = sob(e.clientX, e.clientY); if (alvo) { desenhaCaixa(alvo.getBoundingClientRect()); rot.textContent = ' · ' + descreve(alvo); } };
      const bloqueia = e => { e.preventDefault(); e.stopPropagation(); };
      const desce = e => { bloqueia(e); ini = { x: e.clientX, y: e.clientY }; arrasto = false; };
      const sobe = e => { bloqueia(e); if (!ini) return; const eraArea = arrasto, r = eraArea ? area(e) : (alvo ? alvo.getBoundingClientRect() : null); const el = eraArea ? (sob(r.left + r.width / 2, r.top + r.height / 2) || alvo) : alvo; ini = null; if (r && el) fim(true, eraArea, el, r); };
      const tecla = e => { if (e.key === 'Escape') { bloqueia(e); fim(false); } };
      const ev = [['pointerdown', desce], ['pointermove', move], ['pointerup', sobe], ['click', bloqueia], ['keydown', tecla]];
      ev.forEach(([n, f]) => addEventListener(n, f, true));
      async function fim(ok, modoArea, el, r) {
        const termina = () => { ev.forEach(([n, f]) => removeEventListener(n, f, true)); caixa.hidden = true; dica.hidden = true; document.body.classList.remove('daf-mirando'); mirando = false; dlg.showModal(); desenha(); };
        if (!ok) { termina(); return; }
        rot.textContent = ' · capturando…'; let png = null;
        if (!cfg.simular && podeGravar()) { try { caixa.hidden = false; png = await printDaArea(modoArea ? r : r); } catch (err) { png = null; } }
        fb.ctx = { url: location.origin + location.pathname, rota: location.pathname + location.hash, viewport: { w: innerWidth, h: innerHeight }, tag: el.tagName.toLowerCase(), classes: [...el.classList].slice(0, 8), data_attrs: Object.fromEntries([...el.attributes].filter(a => a.name.startsWith('data-')).map(a => [a.name.slice(5), a.value.slice(0, 80)])), texto_visivel: (el.innerText || '').trim().slice(0, 120) || null, breadcrumb_dom: trilha(el), console_errors: erros.slice(-5), modo: modoArea ? 'area' : 'elemento' };
        fb.tech = techCtx(); fb.imgs = fb.imgs.filter(x => x.origem !== 'mira');
        if (png) fb.imgs.push({ file: new File([png], 'mira-' + (modoArea ? 'area' : 'elemento') + '.png', { type: 'image/png' }), origem: 'mira' });
        termina();
      }
    });
    return { abrir: abre };
  }
  window.DAFeedback = { init };
})();
