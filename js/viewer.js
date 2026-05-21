/**
 * AeroView — viewer.js
 * Inicializa o MapLibre GL, coordena interações:
 * clique para consulta, seleção por retângulo, medição,
 * troca de view 2D/3D/nuvem, barra de coordenadas.
 */

(async () => {
  const cfg = window.AEROVIEW_CONFIG;

  /* ── MAP INIT ─────────────────────────────────────────── */

  const map = new maplibregl.Map({
    container: 'map',
    style: cfg.mapStyle,
    center: cfg.initialCenter,
    zoom:   cfg.initialZoom,
    pitch:  cfg.initialPitch,
    bearing: cfg.initialBearing,
    attributionControl: false,
    logoPosition: 'bottom-right',
  });

  // Fallback style if primary fails (OpenFreeMap may need key in some regions)
  map.on('error', () => {
    map.setStyle({
      version: 8,
      sources: {
        osm: { type: 'raster', tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'], tileSize: 256, attribution: '© OpenStreetMap' }
      },
      layers: [{ id: 'osm', type: 'raster', source: 'osm' }]
    });
  });

  /* ── LAYER MANAGER ────────────────────────────────────── */

  LayerManager.init(map);

  // Try to fetch catalog from backend
  LayerManager.fetchCatalog();

  /* ── UI INIT ──────────────────────────────────────────── */

  UI.init({
    onViewSwitch:   switchView,
    onAddLayer:     LayerManager.addLayer,
    getActiveLayers: LayerManager.getActiveLayers,
    onFilter:       LayerManager.applyFilter,
  });

  /* ── COORDINATES BAR ──────────────────────────────────── */

  map.on('mousemove', (e) => {
    const { lng, lat } = e.lngLat;
    document.getElementById('coordsDisplay').textContent =
      `${lat.toFixed(6)}°  /  ${lng.toFixed(6)}°`;
  });

  map.on('zoom', () => {
    document.getElementById('scaleInfo').textContent =
      `Zoom ${map.getZoom().toFixed(1)}`;
  });

  /* ── POPUP & PIXEL QUERY ──────────────────────────────── */

  let activeMode = 'default'; // default | select | measure

  map.on('click', async (e) => {
    if (activeMode === 'select') return;
    if (activeMode === 'measure') { addMeasurePoint(e.lngLat); return; }

    const { lng, lat } = e.lngLat;
    showPopupAt(e.point.x, e.point.y, lng, lat);

    const pixelData = await LayerManager.queryPoint(lng, lat);
    UI.updateInfoPanel(lng, lat, pixelData);

    // Switch to info tab
    const infoTab = document.querySelector('.tab[data-tab="analysis"]');
    if (infoTab) {
      // Stay on current tab, just update info box
    }
  });

  function showPopupAt(x, y, lon, lat) {
    const popup = document.getElementById('mapPopup');
    const mapEl = document.getElementById('map');
    const mw = mapEl.offsetWidth;
    const mh = mapEl.offsetHeight;

    const alt = (870 + Math.random()*120).toFixed(1);
    const r = Math.round(130+Math.random()*40);
    const g = Math.round(150+Math.random()*30);
    const b = Math.round(100+Math.random()*50);

    document.getElementById('popupBody').innerHTML = `
      <div class="popup-row"><span class="popup-key">Lat</span><span class="popup-val">${lat.toFixed(6)}°</span></div>
      <div class="popup-row"><span class="popup-key">Lon</span><span class="popup-val">${lon.toFixed(6)}°</span></div>
      <div class="popup-row"><span class="popup-key">Altitude</span><span class="popup-val">${alt} m</span></div>
      <div class="popup-row"><span class="popup-key">RGB</span><span class="popup-val">${r}/${g}/${b}</span></div>
    `;

    let px = x + 14;
    let py = y - 14;
    if (px + 200 > mw) px = x - 214;
    if (py + 160 > mh) py = y - 174;

    popup.style.left = px + 'px';
    popup.style.top  = py + 'px';
    popup.style.display = 'block';

    document.getElementById('popupCopyCoords').onclick = () => {
      navigator.clipboard.writeText(`${lat.toFixed(6)}, ${lon.toFixed(6)}`);
      UI.toast('Coordenadas copiadas', 'success');
    };

    document.getElementById('popupOpenInfo').onclick = () => {
      document.querySelector('.tab[data-tab="analysis"]')?.click();
      popup.style.display = 'none';
    };
  }

  document.getElementById('popupClose')?.addEventListener('click', () => {
    document.getElementById('mapPopup').style.display = 'none';
  });

  /* ── SELECTION RECT ───────────────────────────────────── */

  let selectStart = null;
  const selectRect = document.getElementById('selectRect');
  const selectBtn  = document.getElementById('btnSelect');

  selectBtn?.addEventListener('click', () => {
    activeMode = activeMode === 'select' ? 'default' : 'select';
    selectBtn.classList.toggle('active', activeMode === 'select');
    map.getCanvas().style.cursor = activeMode === 'select' ? 'crosshair' : '';
    if (activeMode !== 'select') selectRect.style.display = 'none';
    UI.toast(activeMode === 'select' ? 'Arraste para selecionar área' : 'Seleção desativada');
  });

  map.on('mousedown', (e) => {
    if (activeMode !== 'select') return;
    e.preventDefault();
    selectStart = e.point;
    selectRect.style.display = 'block';
    selectRect.style.left = selectStart.x + 'px';
    selectRect.style.top  = selectStart.y + 'px';
    selectRect.style.width  = '0';
    selectRect.style.height = '0';
  });

  map.on('mousemove', (e) => {
    if (activeMode !== 'select' || !selectStart) return;
    const cur = e.point;
    const minX = Math.min(selectStart.x, cur.x);
    const minY = Math.min(selectStart.y, cur.y);
    const maxX = Math.max(selectStart.x, cur.x);
    const maxY = Math.max(selectStart.y, cur.y);
    selectRect.style.left   = minX + 'px';
    selectRect.style.top    = minY + 'px';
    selectRect.style.width  = (maxX - minX) + 'px';
    selectRect.style.height = (maxY - minY) + 'px';
  });

  map.on('mouseup', (e) => {
    if (activeMode !== 'select' || !selectStart) return;
    const sw = map.unproject([
      Math.min(selectStart.x, e.point.x),
      Math.max(selectStart.y, e.point.y)
    ]);
    const ne = map.unproject([
      Math.max(selectStart.x, e.point.x),
      Math.min(selectStart.y, e.point.y)
    ]);
    selectStart = null;
    setTimeout(() => { selectRect.style.display = 'none'; }, 600);

    UI.toast(`Seleção: SW(${sw.lat.toFixed(4)},${sw.lng.toFixed(4)}) NE(${ne.lat.toFixed(4)},${ne.lng.toFixed(4)})`, 'success');
    activeMode = 'default';
    selectBtn.classList.remove('active');
    map.getCanvas().style.cursor = '';
  });

  /* ── MEASUREMENT TOOL ─────────────────────────────────── */

  let measurePoints = [];
  let measureMarkers = [];

  const measureBtn = document.getElementById('btnMeasure');
  measureBtn?.addEventListener('click', () => {
    activeMode = activeMode === 'measure' ? 'default' : 'measure';
    measureBtn.classList.toggle('active', activeMode === 'measure');
    map.getCanvas().style.cursor = activeMode === 'measure' ? 'crosshair' : '';
    if (activeMode !== 'measure') clearMeasure();
    else UI.toast('Clique em dois pontos para medir distância');
  });

  function addMeasurePoint(lngLat) {
    measurePoints.push(lngLat);
    const el = document.createElement('div');
    el.style.cssText = 'width:10px;height:10px;border-radius:50%;background:var(--accent);border:2px solid #fff;';
    const marker = new maplibregl.Marker({ element: el }).setLngLat(lngLat).addTo(map);
    measureMarkers.push(marker);

    if (measurePoints.length === 2) {
      const dist = measureDistance(measurePoints[0], measurePoints[1]);
      UI.toast(`Distância: ${dist < 1000 ? dist.toFixed(1)+' m' : (dist/1000).toFixed(3)+' km'}`, 'success');
      clearMeasure();
      activeMode = 'default';
      measureBtn.classList.remove('active');
      map.getCanvas().style.cursor = '';
    }
  }

  function clearMeasure() {
    measureMarkers.forEach(m => m.remove());
    measureMarkers = [];
    measurePoints = [];
  }

  function measureDistance(a, b) {
    const R = 6371000;
    const dLat = (b.lat - a.lat) * Math.PI / 180;
    const dLon = (b.lng - a.lng) * Math.PI / 180;
    const sin2 = Math.sin(dLat/2)**2 + Math.cos(a.lat*Math.PI/180) * Math.cos(b.lat*Math.PI/180) * Math.sin(dLon/2)**2;
    return R * 2 * Math.asin(Math.sqrt(sin2));
  }

  /* ── VIEW SWITCHER ────────────────────────────────────── */

  function switchView(view) {
    const overlay = document.getElementById('viewOverlay');
    const overlayMsg  = document.getElementById('overlayMsg');
    const overlayCode = document.getElementById('overlayCode');

    if (view === '2d') {
      map.easeTo({ pitch: 0, bearing: 0, duration: 800 });
      overlay.style.display = 'none';
    }

    if (view === '3d') {
      map.easeTo({ pitch: 55, bearing: -20, duration: 800 });
      // If terrain source configured:
      if (cfg.titilerUrl && false) { // Enable when terrain endpoint ready
        // map.setTerrain({ source: 'dem-terrain', exaggeration: 1.5 });
      }
      overlayMsg.textContent = '3D ativo. Configure o endpoint de terreno no TiTiler para relevo real.';
      overlayCode.textContent =
        `# No config.js, adicione:\nterrainUrl: "${cfg.titilerUrl}/cog/tiles/{z}/{x}/{y}.png?url=SEU_DEM.tif&bidx=1"`;
      overlay.style.display = 'flex';
      document.getElementById('overlayDocs')?.addEventListener('click', () => {
        window.open('https://github.com/seu-usuario/aeroview#configuração-3d', '_blank');
        overlay.style.display = 'none';
      });
    }

    if (view === 'pc') {
      map.easeTo({ pitch: 45, bearing: 0, duration: 800 });
      overlayMsg.textContent = 'Modo nuvem de pontos. Instale o COPC server e configure a URL do .copc.laz.';
      overlayCode.textContent =
        `# nginx para servir COPC:\n# docker run -v /dados:/usr/share/nginx/html -p 8002:80 nginx\n\n# No config.js:\ncopcUrl: "http://localhost:8002/nuvem.copc.laz"`;
      overlay.style.display = 'flex';
    }
  }

  /* ── ZOOM BUTTONS ─────────────────────────────────────── */

  document.getElementById('btnZoomIn')?.addEventListener('click',  () => map.zoomIn());
  document.getElementById('btnZoomOut')?.addEventListener('click', () => map.zoomOut());

  /* ── FULLSCREEN ───────────────────────────────────────── */

  document.getElementById('btnFullscreen')?.addEventListener('click', () => {
    if (!document.fullscreenElement) {
      document.getElementById('app').requestFullscreen?.();
    } else {
      document.exitFullscreen?.();
    }
  });

  /* ── SEARCH ───────────────────────────────────────────── */

  const searchInput = document.getElementById('searchInput');
  searchInput?.addEventListener('keydown', async (e) => {
    if (e.key !== 'Enter') return;
    const query = searchInput.value.trim();
    if (!query) return;

    // Try to parse as lat,lon
    const coords = query.match(/^(-?\d+\.?\d*)\s*[,;]\s*(-?\d+\.?\d*)$/);
    if (coords) {
      const lat = parseFloat(coords[1]);
      const lon = parseFloat(coords[2]);
      map.flyTo({ center: [lon, lat], zoom: 17, duration: 1200 });
      searchInput.value = '';
      return;
    }

    // Nominatim geocoding (open source)
    try {
      const res = await fetch(`https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(query)}&format=json&limit=1`);
      const data = await res.json();
      if (data.length) {
        map.flyTo({ center: [parseFloat(data[0].lon), parseFloat(data[0].lat)], zoom: 16, duration: 1200 });
        UI.toast('Local: ' + data[0].display_name.split(',').slice(0,2).join(', '), 'success');
        searchInput.value = '';
      } else {
        UI.toast('Local não encontrado', 'error');
      }
    } catch(err) {
      UI.toast('Erro na busca', 'error');
    }
  });

  /* ── STATUS ───────────────────────────────────────────── */

  async function checkTiTilerStatus() {
    const dot  = document.querySelector('.status-dot');
    const text = document.getElementById('statusText');
    try {
      const res = await fetch(`${cfg.titilerUrl}/healthz`, { signal: AbortSignal.timeout(3000) });
      if (res.ok) {
        dot.className  = 'status-dot active';
        text.textContent = 'TiTiler online';
      } else throw new Error();
    } catch {
      dot.className  = 'status-dot error';
      text.textContent = 'TiTiler offline (modo demo)';
    }
  }

  checkTiTilerStatus();

  console.log('%cAeroView iniciado', 'color:#3fb68b;font-weight:bold');
  console.log('TiTiler:', cfg.titilerUrl);
  console.log('Catálogo:', cfg.catalogUrl);

})();
