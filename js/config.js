/**
 * AeroView — config.js
 * Edite este arquivo para apontar para seus próprios serviços.
 * Todos os parâmetros podem ser sobrescritos via query string da URL:
 *   ?titiler=http://...&center=-49.26,-25.43&zoom=15
 */

window.AEROVIEW_CONFIG = {

  /* ── SERVIÇOS DE BACKEND ─────────────────────────────── */

  // TiTiler: servidor dinâmico de tiles COG (FastAPI + Rasterio)
  // https://github.com/developmentseed/titiler
  // Deploy: docker run -p 8000:8000 ghcr.io/developmentseed/titiler:latest
  titilerUrl: getParam('titiler') || 'http://localhost:8000',

  // API de catálogo: lista as camadas disponíveis
  // Ver backend/catalog_api.py para implementação de referência
  catalogUrl: getParam('catalog') || 'http://localhost:8001',

  // GeoServer (opcional): para WFS/WMS de vetores
  geoserverUrl: getParam('geoserver') || 'http://localhost:8080/geoserver',

  // COPC Server: Nginx servindo .copc.laz para nuvem de pontos
  copcUrl: getParam('copc') || 'http://localhost:8002',

  /* ── MAPA BASE ───────────────────────────────────────── */

  // Estilo MapLibre (pode ser qualquer estilo GL compatible)
  // OpenFreeMap.org — sem token, open source
  mapStyle: 'https://tiles.openfreemap.org/styles/dark',

  // Centro inicial do mapa [longitude, latitude]
  initialCenter: getParamArray('center') || [-59.968881, -3.09991],

  // Zoom inicial
  initialZoom: parseInt(getParam('zoom')) || 16,

  // Inclinação e rotação iniciais (para modo 3D)
  initialPitch: 0,
  initialBearing: 0,

  /* ── CATÁLOGO PADRÃO (demo) ──────────────────────────── */
  // Substitua pelas suas URLs reais ou deixe que a API de catálogo carregue automaticamente.
  // Formato COG para tiles: {titilerUrl}/cog/tiles/{z}/{x}/{y}.png?url={cog_url}&bidx=1,2,3
  // Formato COG ponto: {titilerUrl}/cog/point/{lon},{lat}?url={cog_url}

  defaultLayers: [
    {
      id: 'ortho-2024',
      name: 'Ortofoto 2024',
      type: 'ortho',
      enabled: true,
      opacity: 1.0,
      cogUrl: 'http://aeroview-copc/dados/ortofoto_peld01_mercator_rgb.tif',   // substituir por URL do .tif COG
      // Ex: 'https://storage.exemplo.com/levantamentos/2024-08/ortho.tif'
      bands: '1,2,3',
      rescale: '0,255',
      date: '2024-08-14',
      gsd: 3.8,
      sensor: 'RGB DJI L1',
      swatch: 'linear-gradient(135deg,#3a6 0%,#4a8 100%)',
      badge: 'COG',
    },
    {
      id: 'dem-2024',
      name: 'MDT 2024',
      type: 'dem',
      enabled: false,
      opacity: 0.7,
      cogUrl: null,   // substituir por URL do DEM COG
      bands: '1',
      rescale: '800,1200',
      colormap: 'terrain',
      date: '2024-08-14',
      gsd: 10,
      swatch: 'linear-gradient(135deg,#b63 0%,#fa4 100%)',
      badge: 'DEM',
    },
    {
      id: 'dsm-2024',
      name: 'MDS 2024',
      type: 'dsm',
      enabled: false,
      opacity: 0.65,
      cogUrl: null,
      bands: '1',
      rescale: '800,1250',
      colormap: 'viridis',
      date: '2024-08-14',
      gsd: 10,
      swatch: 'linear-gradient(135deg,#25a 0%,#5af 100%)',
      badge: 'DSM',
    },
    {
      id: 'pointcloud-2024',
      type: 'pointcloud',
      name: 'Nuvem de pontos 2024',
      enabled: false,
      opacity: 1.0,
      copcUrl: null,  // substituir por URL do .copc.laz
      date: '2024-08-14',
      points: '~12M',
      swatch: 'linear-gradient(135deg,#559 0%,#88f 100%)',
      badge: 'COPC',
    },

    {
      id: 'arvores-peld',
      type: 'vector',
      name: 'Inventário Florestal (Árvores)',
      enabled: true,
      opacity: 1.0,
      geojsonUrl: 'http://localhost:8001/arvores/geojson', // Rota criada na catalog_api.py
      color: '#2ec4b6',
      swatch: '#2ec4b6',
      badge: 'GeoJSON',
    },

    {
      id: 'parcelas',
      type: 'vector',
      name: 'Parcelas',
      enabled: true,
      opacity: 1.0,
      // URL WFS ou GeoJSON direto
      wfsUrl: null,
      geojsonUrl: "http://aeroview-copc/dados/PONTOS_PELD_NR.geojson",
      color: '#4B8EF7',
      swatch: '#4B8EF7',
      badge: 'WFS',
    },
    {
      id: 'osm-base',
      type: 'base',
      name: 'OpenStreetMap',
      enabled: true,
      opacity: 1.0,
      swatch: '#555',
      badge: 'XYZ',
    },
  ],

  /* ── COLORMAPS disponíveis para DEM/DSM ─────────────── */
  colormaps: [
    { value: 'terrain',  label: 'Terrain' },
    { value: 'viridis',  label: 'Viridis' },
    { value: 'plasma',   label: 'Plasma' },
    { value: 'inferno',  label: 'Inferno' },
    { value: 'rdylgn',   label: 'RdYlGn' },
    { value: 'greys_r',  label: 'Cinza invertido' },
    { value: 'hillshade',label: 'Hillshade' },
  ],

  /* ── OPÇÕES DE EXPORTAÇÃO ────────────────────────────── */
  exportFormats: ['GeoTIFF', 'PNG', 'GeoJSON', 'CSV'],

};

/* helpers */
function getParam(name) {
  return new URLSearchParams(window.location.search).get(name) || null;
}
function getParamArray(name) {
  const v = getParam(name);
  if (!v) return null;
  return v.split(',').map(Number);
}
