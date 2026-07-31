/**
 * AeroView — layers.js
 * Gerencia camadas: renderização no sidebar, adição ao mapa,
 * construção de URLs TiTiler, opacidade, colormaps.
 */

const LayerManager = (() => {
  const cfg = window.AEROVIEW_CONFIG;
  let map = null;
  let layers = [];
  let onClickCallback = null;

  /* ── INIT ─────────────────────────────────────────────── */

  function init(mapInstance) {
    map = mapInstance;
    layers = JSON.parse(JSON.stringify(cfg.defaultLayers));
    renderSidebar();
    map.on('load', () => {
      layers.forEach(l => addToMap(l));
    });
  }

  /* ── URL BUILDERS ─────────────────────────────────────── */

  function buildTileUrl(layer) {
    if (!layer.cogUrl) return null;
    const base = `${cfg.titilerUrl}/cog/tiles/WebMercatorQuad/{z}/{x}/{y}.png`;
    const params = new URLSearchParams({ url: layer.cogUrl });
    if (layer.bands) {
  layer.bands.split(',').forEach(b => params.append('bidx', b));
}
    if (layer.rescale)  params.set('rescale', layer.rescale);
    if (layer.colormap) params.set('colormap_name', layer.colormap);
    return `${base}?${params.toString()}`;
  }

  function buildPointUrl(layer, lon, lat) {
    if (!layer.cogUrl) return null;
    return `${cfg.titilerUrl}/cog/point/${lon},${lat}?url=${encodeURIComponent(layer.cogUrl)}&bidx=${layer.bands || '1,2,3'}`;
  }


/* ── MAP LAYER ADD ────────────────────────────────────── */

  function addToMap(layer) {
    if (!map.isStyleLoaded()) return;

    if (layer.type === 'base') return; // Handled pelo estilo do mapa

    /* --- 1. RASTER / IMAGENS (Ortofoto, DEM, NDVI) --- */
    if (['ortho','dem','dsm','ndvi'].includes(layer.type) && layer.cogUrl) {
      const tileUrl = buildTileUrl(layer);
      if (!tileUrl) return;

      if (!map.getSource(layer.id)) {
        map.addSource(layer.id, { type: 'raster', tiles: [tileUrl], tileSize: 256 });
      }
      if (!map.getLayer(layer.id)) {
        map.addLayer({
          id: layer.id,
          type: 'raster',
          source: layer.id,
          paint: { 'raster-opacity': layer.enabled ? layer.opacity : 0 },
        });
      }
    }

    /* --- 2. VETORES (Desenha Polígonos, Linhas e Pontos juntas) --- */
    if (layer.type === 'vector' && (layer.geojsonUrl || layer.wfsUrl)) {
      const url = layer.geojsonUrl || buildWfsUrl(layer);

      // Adiciona a fonte dos dados se ainda não existir
      if (!map.getSource(layer.id)) {
        map.addSource(layer.id, { type: 'geojson', data: url });
      }

      // A) POLÍGONOS (Área interna das Parcelas)
      if (!map.getLayer(layer.id + '-fill')) {
        map.addLayer({
          id: layer.id + '-fill',
          type: 'fill',
          source: layer.id,
          filter: ['==', '$type', 'Polygon'], // Aplica só para Polígonos
          paint: {
            'fill-color': layer.color || '#4B8EF7',
            'fill-opacity': (layer.enabled ? layer.opacity : 0) * 0.2
          }
        });
      }

      // B) LINHAS (Contorno de Parcelas e Trilhas)
      if (!map.getLayer(layer.id + '-line')) {
        map.addLayer({
          id: layer.id + '-line',
          type: 'line',
          source: layer.id,
          filter: ['in', '$type', 'LineString', 'Polygon'], // Para Linhas e Bordas
          paint: {
            'line-color': layer.color || '#4B8EF7',
            'line-width': 2,
            'line-opacity': layer.enabled ? layer.opacity : 0
          }
        });
      }

      // C) PONTOS (Para as Árvores do Inventário)
      if (!map.getLayer(layer.id + '-circle')) {
        map.addLayer({
          id: layer.id + '-circle',
          type: 'circle',
          source: layer.id,
          filter: ['==', '$type', 'Point'], // Aplica só para Pontos
          paint: {
            'circle-radius': 6,
            'circle-color': layer.color || '#2ec4b6',
            'circle-stroke-width': 1.5,
            'circle-stroke-color': '#ffffff',
            'circle-opacity': layer.enabled ? layer.opacity : 0,
            'circle-stroke-opacity': layer.enabled ? layer.opacity : 0
          }
        });

        // Muda a seta do mouse ao passar por cima da árvore
        map.on('mouseenter', layer.id + '-circle', () => { map.getCanvas().style.cursor = 'pointer'; });
        map.on('mouseleave', layer.id + '-circle', () => { map.getCanvas().style.cursor = ''; });

        // Abre a janela (Popup) ao clicar em uma Árvore
        map.on('click', layer.id + '-circle', (e) => {
          if (!e.features.length) return;
          const props = e.features[0].properties;
          const coordinates = e.features[0].geometry.coordinates.slice();

          const htmlContent = `
            <div style="font-family: sans-serif; padding: 6px; color: #222;">
              <h4 style="margin: 0 0 8px 0; color: #2ec4b6; border-bottom: 1px solid #ccc; padding-bottom: 4px;">
                 🌳 Árvore ${props.id_arvore || props.id_ponto_gps || ''}
              </h4>
              <table style="width:100%; font-size:12px; border-collapse:collapse; text-align:left;">
                <tr><td style="padding:2px 4px;"><b>Projeto:</b></td><td>${props.nome_projeto || '-'}</td></tr>
                <tr><td style="padding:2px 4px;"><b>Parcela:</b></td><td>${props.id_parcela || '-'}</td></tr>
                <tr><td style="padding:2px 4px;"><b>Nome Pop.:</b></td><td>${props.nome_popular || '-'}</td></tr>
                <tr><td style="padding:2px 4px;"><b>Científico:</b></td><td><i>${props.nome_cientifico || '-'}</i></td></tr>
                <tr><td style="padding:2px 4px;"><b>Família:</b></td><td>${props.familia || '-'}</td></tr>
                <tr><td style="padding:2px 4px;"><b>DAP:</b></td><td>${props.dap_cm ? props.dap_cm + ' cm' : '-'}</td></tr>
                <tr><td style="padding:2px 4px;"><b>Altura:</b></td><td>${props.altura_m ? props.altura_m + ' m' : '-'}</td></tr>
                <tr><td style="padding:2px 4px;"><b>Status:</b></td><td>${props.status_individuo || '-'}</td></tr>
              </table>
            </div>
          `;

          new maplibregl.Popup()
            .setLngLat(coordinates)
            .setHTML(htmlContent)
            .addTo(map);
        });
      }
    }
  }
 
  /* ── SIDEBAR RENDER ───────────────────────────────────── */

  function renderSidebar() {
    const groups = {
      raster:     ['ortho','dem','dsm','ndvi'],
      pointcloud: ['pointcloud'],
      vector:     ['vector'],
      base:       ['base'],
    };

    for (const [group, types] of Object.entries(groups)) {
      const container = document.getElementById(`${group}-layers`);
      if (!container) continue;
      container.innerHTML = '';
      layers.filter(l => types.includes(l.type)).forEach(l => {
        container.appendChild(buildLayerItem(l));
      });
    }

    // Populate filter select
    const sel = document.getElementById('filterLayerSelect');
    if (sel) {
      sel.innerHTML = layers.map(l => `<option value="${l.id}">${l.name}</option>`).join('');
    }
  }

  function buildLayerItem(layer) {
    const wrap = document.createElement('div');

    // Swatch style
    const swatchStyle = layer.swatch.startsWith('linear') || layer.swatch.startsWith('#')
      ? (layer.swatch.startsWith('#') ? `background:${layer.swatch}` : `background:${layer.swatch}`)
      : `background:${layer.swatch}`;

    wrap.innerHTML = `
      <div class="layer-item" data-id="${layer.id}">
        <div class="layer-toggle ${layer.enabled ? 'on' : ''}" data-id="${layer.id}"></div>
        <div class="layer-swatch" style="${swatchStyle}"></div>
        <span class="layer-name">${layer.name}</span>
        <span class="layer-badge">${layer.badge || ''}</span>
      </div>
      <div class="layer-controls" data-id="${layer.id}">
        <div class="control-row">
          <span class="control-label">Opac.</span>
          <input type="range" min="0" max="100" value="${Math.round(layer.opacity * 100)}"
            data-id="${layer.id}" data-ctrl="opacity">
          <span class="control-val" data-id="${layer.id}" data-out="opacity">${Math.round(layer.opacity*100)}%</span>
        </div>
        ${(layer.type === 'dem' || layer.type === 'dsm') ? buildColormapRow(layer) : ''}
        ${layer.type === 'pointcloud' ? buildPointSizeRow(layer) : ''}
      </div>
    `;

    // Toggle click
    wrap.querySelector('.layer-toggle').addEventListener('click', (e) => {
      e.stopPropagation();
      toggleLayer(layer.id);
    });

    // Opacity slider
    const opSlider = wrap.querySelector(`input[data-ctrl="opacity"]`);
    if (opSlider) {
      opSlider.addEventListener('input', (e) => {
        const val = parseInt(e.target.value) / 100;
        setOpacity(layer.id, val);
        wrap.querySelector(`[data-out="opacity"]`).textContent = e.target.value + '%';
      });
    }

    // Colormap select
    const cmSel = wrap.querySelector(`select[data-ctrl="colormap"]`);
    if (cmSel) {
      cmSel.addEventListener('change', (e) => setColormap(layer.id, e.target.value));
    }

    return wrap;
  }

  function buildColormapRow(layer) {
    const opts = cfg.colormaps.map(c =>
      `<option value="${c.value}" ${c.value === layer.colormap ? 'selected' : ''}>${c.label}</option>`
    ).join('');
    return `
      <div class="control-row colormap-row">
        <label>Cores</label>
        <select data-ctrl="colormap" data-id="${layer.id}" class="styled-select" style="font-size:11px;padding:3px 6px">${opts}</select>
      </div>
    `;
  }

  function buildPointSizeRow(layer) {
    return `
      <div class="control-row">
        <span class="control-label">Tamanho</span>
        <input type="range" min="1" max="8" value="2" data-id="${layer.id}" data-ctrl="pointsize">
        <span class="control-val">2px</span>
      </div>
    `;
  }

  /* ── LAYER CONTROLS ───────────────────────────────────── */

  function toggleLayer(id) {
    const layer = layers.find(l => l.id === id);
    if (!layer) return;
    layer.enabled = !layer.enabled;

    // Update toggle UI
    document.querySelectorAll(`.layer-toggle[data-id="${id}"]`).forEach(el => {
      el.classList.toggle('on', layer.enabled);
    });

    // Update map
    const opacity = layer.enabled ? layer.opacity : 0;
    try {
      if (map.getLayer(id)) map.setPaintProperty(id, 'raster-opacity', opacity);
      if (map.getLayer(id+'-line')) map.setPaintProperty(id+'-line', 'line-opacity', opacity);
      if (map.getLayer(id+'-fill')) map.setPaintProperty(id+'-fill', 'fill-opacity', opacity * 0.15);
    } catch(e) {}
  }

  function setOpacity(id, val) {
    const layer = layers.find(l => l.id === id);
    if (!layer) return;
    layer.opacity = val;
    if (!layer.enabled) return;
    try {
      if (map.getLayer(id)) map.setPaintProperty(id, 'raster-opacity', val);
      if (map.getLayer(id+'-line')) map.setPaintProperty(id+'-line', 'line-opacity', val);
    } catch(e) {}
  }

  function setColormap(id, colormap) {
    const layer = layers.find(l => l.id === id);
    if (!layer || !layer.cogUrl) return;
    layer.colormap = colormap;
    const newUrl = buildTileUrl(layer);
    try {
      if (map.getSource(id)) {
        map.getSource(id).setTiles([newUrl]);
      }
    } catch(e) {}
  }

  /* ── QUERY POINT ──────────────────────────────────────── */

  async function queryPoint(lon, lat) {
    const results = {};
    for (const layer of layers) {
      if (!layer.enabled || !layer.cogUrl) continue;
      const url = buildPointUrl(layer, lon, lat);
      if (!url) continue;
      try {
        const res = await fetch(url);
        if (res.ok) {
          const data = await res.json();
          results[layer.id] = { layer, values: data.values };
        }
      } catch(e) {
        // TiTiler not available — return demo data
        results[layer.id] = { layer, values: [
          Math.round(130 + Math.random()*40),
          Math.round(150 + Math.random()*30),
          Math.round(100 + Math.random()*50)
        ]};
      }
    }
    return results;
  }

  /* ── ADD LAYER (from modal) ───────────────────────────── */

  function addLayer(layerDef) {
    const existing = layers.find(l => l.id === layerDef.id);
    if (existing) {
      layers = layers.filter(l => l.id !== layerDef.id);
    }
    layers.push(layerDef);
    renderSidebar();
    if (map.isStyleLoaded()) addToMap(layerDef);
    UI.toast('Camada adicionada: ' + layerDef.name, 'success');
  }

  /* ── FILTER ───────────────────────────────────────────── */

  function applyFilter(opts) {
    layers.forEach(layer => {
      let visible = true;
      if (opts.dateFrom && layer.date && layer.date < opts.dateFrom) visible = false;
      if (opts.dateTo   && layer.date && layer.date > opts.dateTo)   visible = false;
      if (opts.gsdMax   && layer.gsd  && layer.gsd > opts.gsdMax)   visible = false;
      if (visible !== layer.enabled) toggleLayer(layer.id);
    });
    UI.toast('Filtro aplicado');
  }

  /* ── CATALOG FETCH ────────────────────────────────────── */

  async function fetchCatalog() {
    try {
      const res = await fetch(`${cfg.catalogUrl}/layers`);
      if (!res.ok) return;
      const data = await res.json();
      data.layers.forEach(l => addLayer(l));
    } catch(e) {
      console.info('AeroView: API de catálogo não disponível, usando camadas padrão.');
    }
  }

  /* ── GET LAYERS (for embed code) ─────────────────────── */

  function getActiveLayers() {
    return layers.filter(l => l.enabled).map(l => l.id);
  }

  return { init, toggleLayer, setOpacity, queryPoint, addLayer, applyFilter, fetchCatalog, getActiveLayers };
})();
