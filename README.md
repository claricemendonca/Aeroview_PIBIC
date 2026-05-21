# AeroView

Visualizador open source de aerolevantamentos: ortofotos COG, modelos de terreno/superfície (DEM/DSM) e nuvens de pontos COPC, com interface 3D incorporável em qualquer portal web.

```
┌─────────────────────────────────────────────────────┐
│  Painel de camadas │         MapLibre GL             │
│  ─────────────────│──────────────────────────────── │
│  ☑ Ortofoto COG   │  Mapa 2D/3D interativo          │
│  ☐ MDT DEM        │  Click → consulta pixel         │
│  ☐ Nuvem COPC     │  Seleção por retângulo          │
│  ☑ Vetores WFS    │  Medição de distância           │
│  ─────────────────│  Geocoding Nominatim             │
│  Filtros / Análise│  Status TiTiler em tempo real   │
└─────────────────────────────────────────────────────┘
```

## Stack

| Componente | Tecnologia | Função |
|---|---|---|
| Tile server | **TiTiler** (FastAPI + Rasterio) | Servir tiles dinâmicos de COG |
| Frontend mapa | **MapLibre GL JS** | Mapa 2D/3D no browser |
| Nuvem de pontos | **Nginx + HTTP Range** | Stream COPC por octree |
| Vetores | **GeoServer** (opcional) | WMS/WFS |
| Catálogo | **FastAPI + PostGIS** | Registro e filtro de camadas |
| Frontend | Vanilla JS + CSS | Zero frameworks, levíssimo |

Tudo open source, sem tokens proprietários.

---

## Início rápido

### 1. Clone o repositório

```bash
git clone https://github.com/seu-usuario/aeroview.git
cd aeroview
```

### 2. Suba o stack completo

```bash
docker compose up -d
```

Aguarde ~60s. Serviços disponíveis:

| URL | Serviço |
|---|---|
| http://localhost | **AeroView** (viewer) |
| http://localhost:8000/docs | TiTiler API |
| http://localhost:8001/docs | Catálogo API |
| http://localhost:8002 | COPC server |
| http://localhost:8080/geoserver | GeoServer |

### 3. Abra o viewer

Acesse **http://localhost** no browser.

Por padrão carrega em modo demo (sem dados reais). Adicione seus dados conforme a seção abaixo.

---

## Adicionando seus dados

### Ortofotos e DEMs (GeoTIFF → COG)

Seus arquivos `.tif` precisam estar no formato COG (*Cloud Optimized GeoTIFF*). A conversão é feita uma única vez:

```bash
# Instalar dependências do script
pip install click httpx

# Converter um arquivo
python scripts/convert_to_cog.py ortofoto.tif \
    --output dados/ortofoto_2024.tif \
    --register \
    --name "Ortofoto Agosto 2024" \
    --type ortho \
    --date 2024-08-14 \
    --gsd 3.8 \
    --cog-base-url http://localhost:8000

# Converter pasta inteira em lote
python scripts/convert_to_cog.py \
    --batch ./originais/ \
    --output-dir ./dados/ \
    --register \
    --date 2024-08-14
```

> **Requisito:** GDAL instalado (`sudo apt install gdal-bin` ou `conda install gdal`)

Após a conversão, o arquivo `.tif` COG deve estar acessível via URL para o TiTiler. Se estiver na pasta `./dados/`, o Docker já expõe em `http://localhost:8002/dados/`.

A URL de tiles que o frontend usa tem o formato:
```
http://localhost:8000/cog/tiles/{z}/{x}/{y}.png?url=http://localhost:8002/dados/ortofoto_2024.tif&bidx=1,2,3&rescale=0,255
```

### Nuvens de pontos (LAZ → COPC)

```bash
# Requer PDAL instalado
pip install click
python scripts/convert_to_copc.py nuvem.laz \
    --output dados/nuvem_2024.copc.laz

# Lote
python scripts/convert_to_copc.py --batch ./laz/ --output-dir ./dados/
```

O arquivo `.copc.laz` fica acessível em `http://localhost:8002/dados/nuvem_2024.copc.laz`.

### Via interface web

Clique em **+ Adicionar** no painel de camadas e preencha:
- **URL**: endpoint TiTiler ou URL direta do COG
- **Tipo**: Ortofoto, DEM, DSM, NDVI, Vetor ou Nuvem
- **Bandas / Rescale**: ajuste para seus dados

---

## Configuração

Edite `js/config.js` para apontar para seus serviços:

```js
window.AEROVIEW_CONFIG = {
  titilerUrl:  'http://localhost:8000',
  catalogUrl:  'http://localhost:8001',
  geoserverUrl:'http://localhost:8080/geoserver',
  copcUrl:     'http://localhost:8002',

  initialCenter: [-49.2671, -25.4284], // [lon, lat]
  initialZoom: 14,

  defaultLayers: [
    {
      id: 'minha-ortofoto',
      name: 'Ortofoto 2024',
      type: 'ortho',
      enabled: true,
      cogUrl: 'http://localhost:8002/dados/ortofoto_2024.tif',
      bands: '1,2,3',
      rescale: '0,255',
      date: '2024-08-14',
      gsd: 3.8,
    },
    // ...
  ]
}
```

Você também pode passar parâmetros via URL:
```
http://localhost/?titiler=https://meu-titiler.com&center=-49.26,-25.43&zoom=16
```

---

## Incorporando em outro portal

O AeroView foi projetado para ser embutido via `<iframe>`. Clique no botão **`</>`** na barra de ferramentas do mapa para gerar o código automaticamente, ou use manualmente:

```html
<iframe
  src="http://seu-servidor/aeroview/?center=-49.2671,-25.4284&zoom=15"
  width="100%"
  height="600px"
  frameborder="0"
  allowfullscreen
></iframe>
```

### Web Component (avançado)

Para integração mais profunda sem iframe:

```html
<script src="http://seu-servidor/aeroview/js/config.js"></script>
<script src="http://seu-servidor/aeroview/js/layers.js"></script>
<script src="http://seu-servidor/aeroview/js/ui.js"></script>
<script src="http://seu-servidor/aeroview/js/viewer.js"></script>
<link rel="stylesheet" href="http://seu-servidor/aeroview/css/viewer.css">
<div id="app"><!-- estrutura do index.html --></div>
```

---

## API do catálogo

Documentação interativa em `http://localhost:8001/docs`.

```bash
# Listar camadas
curl http://localhost:8001/layers

# Filtrar por tipo e data
curl "http://localhost:8001/layers?type=ortho&date_from=2024-01-01"

# Registrar nova camada
curl -X POST http://localhost:8001/layers \
  -H "Content-Type: application/json" \
  -d '{
    "name": "Ortofoto Março 2025",
    "type": "ortho",
    "cog_url": "http://localhost:8002/dados/ortofoto_mar2025.tif",
    "bands": "1,2,3",
    "rescale": "0,255",
    "date": "2025-03-10",
    "gsd": 4.2
  }'

# Remover camada
curl -X DELETE http://localhost:8001/layers/ortofoto-marco-2025-1234
```

---

## Workflow de atualização de dados

A grande vantagem do stack COG é que **não há rebuild de tiles**. O ciclo é:

```
1. Novo voo → processa no WebODM ou similar → .tif gerado
2. python scripts/convert_to_cog.py novo.tif --output dados/novo.tif
3. curl -X POST http://localhost:8001/layers -d '{...}'
4. Pronto — o viewer serve o dado imediatamente
```

Automatize com um script de CI/CD ou cron job.

---

## Estrutura do projeto

```
aeroview/
├── index.html              # Frontend (página única)
├── css/
│   └── viewer.css          # Estilos (tema escuro técnico)
├── js/
│   ├── config.js           # Configuração e catálogo padrão
│   ├── layers.js           # Gerenciador de camadas + URLs TiTiler
│   ├── ui.js               # Tabs, modais, toast, filtros, análise
│   └── viewer.js           # MapLibre GL, interações, tools
├── backend/
│   ├── catalog_api.py      # API FastAPI de catálogo
│   ├── init.sql            # Inicialização PostGIS
│   ├── requirements.txt
│   └── Dockerfile.catalog
├── docker/
│   ├── nginx-viewer.conf   # Nginx para o frontend + proxy reverso
│   └── nginx-copc.conf     # Nginx para COPC com range requests
├── scripts/
│   ├── convert_to_cog.py   # Converter TIF → COG + registrar
│   └── convert_to_copc.py  # Converter LAZ → COPC
├── dados/                  # Coloque seus COGs aqui (não versionar)
│   └── .gitkeep
└── docker-compose.yml
```

---

## Requisitos mínimos de servidor

| Componente | RAM | CPU |
|---|---|---|
| TiTiler | 1 GB | 1 core |
| PostGIS | 512 MB | 0.5 core |
| GeoServer | 1 GB | 1 core |
| Nginx | 64 MB | mínimo |
| **Total** | **~3 GB** | **2–4 cores** |

Para dados grandes (ortofotos > 10 GB), recomenda-se 8 GB RAM e SSD para o TiTiler.

---

## Licença

MIT — use, modifique e incorpore livremente.
