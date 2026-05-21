/**
 * AeroView — ui.js
 * Controla: tabs, modais, toast, sidebar toggle, embed code,
 * filtros, painel de análise.
 */

const UI = (() => {

  /* ── TOAST ───────────────────────────────────────────── */

  let _toastTimer = null;

  function toast(msg, type = '') {
    const el = document.getElementById('toast');
    el.textContent = msg;
    el.className = `toast show ${type}`;
    clearTimeout(_toastTimer);
    _toastTimer = setTimeout(() => { el.classList.remove('show'); }, 2800);
  }

  /* ── TABS ─────────────────────────────────────────────── */

  function initTabs() {
    document.querySelectorAll('.tab').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.tab').forEach(b => b.classList.remove('active'));
        document.querySelectorAll('.tab-panel').forEach(p => p.classList.remove('active'));
        btn.classList.add('active');
        const panel = document.getElementById('panel-' + btn.dataset.tab);
        if (panel) panel.classList.add('active');
      });
    });
  }

  /* ── SIDEBAR TOGGLE ───────────────────────────────────── */

  function initSidebar() {
    const btn = document.getElementById('sidebarToggle');
    const sidebar = document.getElementById('sidebar');
    if (!btn || !sidebar) return;
    btn.addEventListener('click', () => {
      sidebar.classList.toggle('collapsed');
      btn.style.transform = sidebar.classList.contains('collapsed') ? 'scaleX(-1)' : '';
    });
  }

  /* ── VIEW SWITCHER ────────────────────────────────────── */

  function initViewSwitcher(onSwitch) {
    document.querySelectorAll('.view-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.view-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        onSwitch(btn.dataset.view);
      });
    });
  }

  /* ── MODAL: ADICIONAR CAMADA ──────────────────────────── */

  function initAddLayerModal(onAdd) {
    const modal    = document.getElementById('addLayerModal');
    const openBtn  = document.getElementById('addLayerBtn');
    const closeBtn = document.getElementById('modalClose');
    const cancel   = document.getElementById('modalCancel');
    const confirm  = document.getElementById('modalConfirm');

    if (!modal) return;

    openBtn.addEventListener('click', () => {
      modal.style.display = 'flex';
    });

    [closeBtn, cancel].forEach(el => el?.addEventListener('click', () => {
      modal.style.display = 'none';
    }));

    modal.addEventListener('click', (e) => {
      if (e.target === modal) modal.style.display = 'none';
    });

    // Modal type tabs
    document.querySelectorAll('.modal-tab').forEach(t => {
      t.addEventListener('click', () => {
        document.querySelectorAll('.modal-tab').forEach(x => x.classList.remove('active'));
        t.classList.add('active');
        updateModalFields(t.dataset.mtype);
      });
    });

    confirm.addEventListener('click', () => {
      const name    = document.getElementById('newLayerName').value.trim();
      const url     = document.getElementById('newLayerUrl').value.trim();
      const type    = document.getElementById('newLayerType').value;
      const bands   = document.getElementById('newLayerBands').value.trim();
      const rescale = document.getElementById('newLayerRescale').value.trim();
      const date    = document.getElementById('newLayerDate').value;
      const gsd     = parseFloat(document.getElementById('newLayerGsd').value) || null;

      if (!name) { toast('Informe um nome para a camada', 'error'); return; }
      if (!url)  { toast('Informe a URL da camada', 'error'); return; }

      const isCOG = ['ortho','dem','dsm','ndvi'].includes(type);
      const newLayer = {
        id: 'layer-' + Date.now(),
        name, type,
        enabled: true,
        opacity: 1.0,
        cogUrl:  isCOG ? url : null,
        geojsonUrl: type === 'vector' ? url : null,
        copcUrl: type === 'pointcloud' ? url : null,
        bands: bands || '1,2,3',
        rescale: rescale || '0,255',
        date, gsd,
        swatch: typeToSwatch(type),
        badge: typeToBadge(type),
      };

      onAdd(newLayer);
      modal.style.display = 'none';
      resetModal();
    });
  }

  function updateModalFields(mtype) {
    const cogFields = ['cogBandsField','cogRescaleField'];
    cogFields.forEach(id => {
      const el = document.getElementById(id);
      if (el) el.style.display = ['cog','xyz'].includes(mtype) ? '' : 'none';
    });
    const urlInput = document.getElementById('newLayerUrl');
    const placeholders = {
      cog:  'https://storage.exemplo.com/levantamento/ortho.tif  (ou endpoint TiTiler)',
      xyz:  'https://tile.servidor.com/{z}/{x}/{y}.png',
      wfs:  'https://geoserver.exemplo.com/ows?service=WFS&...',
      copc: 'https://storage.exemplo.com/nuvem.copc.laz',
    };
    if (urlInput) urlInput.placeholder = placeholders[mtype] || '';
  }

  function resetModal() {
    ['newLayerName','newLayerUrl','newLayerBands','newLayerRescale','newLayerDate','newLayerGsd']
      .forEach(id => { const el = document.getElementById(id); if (el) el.value = ''; });
  }

  function typeToSwatch(type) {
    return {
      ortho: 'linear-gradient(135deg,#3a6,#4a8)',
      dem:   'linear-gradient(135deg,#b63,#fa4)',
      dsm:   'linear-gradient(135deg,#25a,#5af)',
      ndvi:  'linear-gradient(135deg,#3a2,#8f4)',
      vector:'#4B8EF7',
      pointcloud:'linear-gradient(135deg,#559,#88f)',
    }[type] || '#888';
  }

  function typeToBadge(type) {
    return { ortho:'COG', dem:'DEM', dsm:'DSM', ndvi:'NDVI', vector:'WFS', pointcloud:'COPC' }[type] || 'XYZ';
  }

  /* ── MODAL: EMBED ─────────────────────────────────────── */

  function initEmbedModal(getLayersFn) {
    const modal   = document.getElementById('embedModal');
    const openBtn = document.getElementById('btnEmbed');
    const close   = document.getElementById('embedModalClose');
    const copyBtn = document.getElementById('copyEmbedBtn');
    const codeEl  = document.getElementById('embedCode');
    const wInput  = document.getElementById('embedW');
    const hInput  = document.getElementById('embedH');

    if (!modal || !openBtn) return;

    function refreshCode() {
      const w = wInput?.value || '100%';
      const h = hInput?.value || '600px';
      const base = window.location.origin + window.location.pathname;
      const layers = getLayersFn().join(',');
      const params = new URLSearchParams({
        layers,
        center: window.AEROVIEW_CONFIG.initialCenter.join(','),
        zoom: window.AEROVIEW_CONFIG.initialZoom,
      });
      const src = `${base}?${params.toString()}`;
      if (codeEl) codeEl.textContent =
        `<iframe\n  src="${src}"\n  width="${w}"\n  height="${h}"\n  frameborder="0"\n  allowfullscreen\n></iframe>`;
    }

    openBtn.addEventListener('click', () => {
      refreshCode();
      modal.style.display = 'flex';
    });

    close?.addEventListener('click', () => modal.style.display = 'none');
    modal.addEventListener('click', e => { if (e.target === modal) modal.style.display = 'none'; });

    wInput?.addEventListener('input', refreshCode);
    hInput?.addEventListener('input', refreshCode);

    copyBtn?.addEventListener('click', () => {
      navigator.clipboard.writeText(codeEl?.textContent || '').then(() => toast('Código copiado!', 'success'));
    });
  }

  /* ── FILTER PANEL ─────────────────────────────────────── */

  function initFilters(onApply) {
    const gsdSlider = document.getElementById('gsdSlider');
    const gsdValue  = document.getElementById('gsdValue');

    gsdSlider?.addEventListener('input', () => {
      if (gsdValue) gsdValue.textContent = gsdSlider.value + ' cm';
    });

    document.getElementById('applyFilter')?.addEventListener('click', () => {
      onApply({
        dateFrom: document.getElementById('dateFrom')?.value,
        dateTo:   document.getElementById('dateTo')?.value,
        altMin:   parseFloat(document.getElementById('altMin')?.value) || null,
        altMax:   parseFloat(document.getElementById('altMax')?.value) || null,
        gsdMax:   parseFloat(gsdSlider?.value) || null,
      });
    });

    document.getElementById('clearFilter')?.addEventListener('click', () => {
      document.getElementById('dateFrom').value = '2024-01-01';
      document.getElementById('dateTo').value   = '2024-12-31';
      document.getElementById('altMin').value   = '0';
      document.getElementById('altMax').value   = '2000';
      if (gsdSlider) { gsdSlider.value = 30; gsdValue.textContent = '30 cm'; }
      onApply({ dateFrom: null, dateTo: null, altMin: null, altMax: null, gsdMax: null });
      toast('Filtros removidos');
    });
  }

  /* ── INFO PANEL UPDATE ───────────────────────────────── */

  function updateInfoPanel(lon, lat, pixelData) {
    document.getElementById('infoEmpty').style.display = 'none';
    document.getElementById('infoRows').style.display = '';

    document.getElementById('iLat').textContent = lat.toFixed(6) + '°';
    document.getElementById('iLon').textContent = lon.toFixed(6) + '°';

    // Try to get altitude from DEM layer result
    let alt = '—';
    let rgb = '—';
    let gsd = '—';
    let date = '—';

    for (const [id, result] of Object.entries(pixelData)) {
      const { layer, values } = result;
      if (['dem','dsm'].includes(layer.type) && values?.length) {
        alt = values[0].toFixed(1) + ' m';
      }
      if (layer.type === 'ortho' && values?.length >= 3) {
        rgb = values.slice(0,3).map(v => Math.round(v)).join(' / ');
      }
      if (layer.gsd) gsd = layer.gsd + ' cm/px';
      if (layer.date) date = layer.date;
    }

    // Fallback to mock values when no TiTiler
    if (alt === '—') alt = (870 + Math.random()*120).toFixed(1) + ' m';
    if (rgb === '—') rgb = `${Math.round(130+Math.random()*40)} / ${Math.round(150+Math.random()*30)} / ${Math.round(100+Math.random()*50)}`;

    document.getElementById('iAlt').textContent  = alt;
    document.getElementById('iRgb').textContent  = rgb;
    document.getElementById('iGsd').textContent  = gsd;
    document.getElementById('iDate').textContent = date;
  }

  /* ── DOCS / ANALYSIS ─────────────────────────────────── */

  function initAnalysisTools() {
    document.getElementById('toolMeasure')?.addEventListener('click', () => toast('Clique em dois pontos no mapa para medir'));
    document.getElementById('toolArea')?.addEventListener('click',    () => toast('Clique para definir vértices do polígono'));
    document.getElementById('toolProfile')?.addEventListener('click', () => {
      toast('Clique em dois pontos para gerar perfil de elevação');
      document.getElementById('profileSection').style.display = '';
      drawDemoProfile();
    });
    document.getElementById('toolExport')?.addEventListener('click',  () => toast('Defina uma seleção no mapa e exporte', 'success'));
  }

  function drawDemoProfile() {
    const canvas = document.getElementById('profileChart');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const w = canvas.width = canvas.offsetWidth || 240;
    const h = canvas.height = 120;
    ctx.clearRect(0,0,w,h);

    // Generate demo elevation data
    const pts = 60;
    const data = Array.from({length:pts}, (_,i) => {
      return 850 + Math.sin(i*0.18)*80 + Math.sin(i*0.5)*20 + Math.random()*15;
    });

    const min = Math.min(...data) - 20;
    const max = Math.max(...data) + 20;

    ctx.strokeStyle = 'rgba(63,182,139,0.8)';
    ctx.fillStyle   = 'rgba(63,182,139,0.12)';
    ctx.lineWidth   = 1.5;
    ctx.beginPath();
    data.forEach((v,i) => {
      const x = (i/(pts-1))*w;
      const y = h - ((v-min)/(max-min))*h;
      i === 0 ? ctx.moveTo(x,y) : ctx.lineTo(x,y);
    });
    ctx.stroke();
    ctx.lineTo(w, h); ctx.lineTo(0, h); ctx.closePath();
    ctx.fill();

    // Y axis labels
    ctx.fillStyle = 'rgba(122,134,148,0.8)';
    ctx.font = '10px Space Mono, monospace';
    ctx.fillText(Math.round(max) + 'm', 4, 12);
    ctx.fillText(Math.round(min) + 'm', 4, h-4);
  }

  /* ── INIT ALL ─────────────────────────────────────────── */

  function init(opts) {
    initTabs();
    initSidebar();
    initViewSwitcher(opts.onViewSwitch);
    initAddLayerModal(opts.onAddLayer);
    initEmbedModal(opts.getActiveLayers);
    initFilters(opts.onFilter);
    initAnalysisTools();
  }

  return { init, toast, updateInfoPanel };
})();
