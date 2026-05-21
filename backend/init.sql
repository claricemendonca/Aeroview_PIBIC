-- AeroView — init.sql
-- Executado automaticamente pelo PostGIS na primeira inicialização

CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- Tabela principal de camadas (espelhada no SQLAlchemy da catalog_api)
CREATE TABLE IF NOT EXISTS layers (
    id          TEXT PRIMARY KEY,
    name        TEXT NOT NULL,
    type        TEXT NOT NULL,
    cog_url     TEXT,
    wfs_url     TEXT,
    geojson_url TEXT,
    copc_url    TEXT,
    bands       TEXT DEFAULT '1,2,3',
    rescale     TEXT DEFAULT '0,255',
    colormap    TEXT,
    date        TEXT,
    gsd         FLOAT,
    sensor      TEXT,
    bbox        TEXT,
    enabled     BOOLEAN DEFAULT TRUE,
    opacity     FLOAT DEFAULT 1.0,
    swatch      TEXT,
    badge       TEXT,
    created_at  TIMESTAMP DEFAULT NOW()
);

-- Tabela de voos (metadados do levantamento)
CREATE TABLE IF NOT EXISTS flights (
    id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name        TEXT NOT NULL,
    date        DATE NOT NULL,
    sensor      TEXT,
    altitude_m  FLOAT,
    gsd_cm      FLOAT,
    area_km2    FLOAT,
    pilot       TEXT,
    notes       TEXT,
    coverage    GEOMETRY(POLYGON, 4326),
    created_at  TIMESTAMP DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS flights_coverage_idx ON flights USING GIST(coverage);
CREATE INDEX IF NOT EXISTS layers_type_idx ON layers(type);
CREATE INDEX IF NOT EXISTS layers_date_idx ON layers(date);

-- Dados de exemplo (remova em produção)
INSERT INTO layers (id, name, type, bands, rescale, date, gsd, sensor, swatch, badge, enabled)
VALUES
  ('demo-ortho-2024', 'Ortofoto 2024 (demo)',  'ortho',      '1,2,3', '0,255',    '2024-08-14', 3.8,  'DJI L1 RGB',    'linear-gradient(135deg,#3a6,#4a8)', 'COG',  true),
  ('demo-dem-2024',   'MDT 2024 (demo)',        'dem',        '1',     '800,1200', '2024-08-14', 10.0, 'DJI L1 LiDAR',  'linear-gradient(135deg,#b63,#fa4)', 'DEM',  false),
  ('demo-dsm-2024',   'MDS 2024 (demo)',        'dsm',        '1',     '800,1250', '2024-08-14', 10.0, 'DJI L1 LiDAR',  'linear-gradient(135deg,#25a,#5af)', 'DSM',  false),
  ('demo-pc-2024',    'Nuvem de pontos (demo)', 'pointcloud', null,    null,       '2024-08-14', null, 'DJI L1 LiDAR',  'linear-gradient(135deg,#559,#88f)', 'COPC', false)
ON CONFLICT (id) DO NOTHING;
