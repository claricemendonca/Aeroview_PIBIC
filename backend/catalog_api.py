"""
AeroView — catalog_api.py
API de catálogo de camadas: registra, lista e remove layers.
Expõe metadados de cada voo (data, GSD, bbox, sensor, URLs).

Deploy:
    pip install fastapi uvicorn sqlalchemy asyncpg geoalchemy2 python-multipart
    uvicorn catalog_api:app --host 0.0.0.0 --port 8001 --reload
"""

import os
import json
from datetime import datetime
from typing import Optional, List

from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, HttpUrl
from sqlalchemy import create_engine, Column, String, Float, Boolean, DateTime, Text
from sqlalchemy.orm import declarative_base, sessionmaker
from sqlalchemy.exc import IntegrityError

# ── CONFIG ────────────────────────────────────────────────

DATABASE_URL = os.getenv("DATABASE_URL", "postgresql://aeroview:aeroview2024@localhost:5432/aeroview")
TITILER_URL  = os.getenv("TITILER_URL",  "http://localhost:8000")
DATA_DIR     = os.getenv("DATA_DIR",     "./dados")
CORS_ORIGINS = os.getenv("CORS_ORIGINS", "*").split(",")

engine = create_engine(DATABASE_URL, pool_pre_ping=True)
Session = sessionmaker(bind=engine)
Base = declarative_base()

# ── MODELS ────────────────────────────────────────────────

class LayerRecord(Base):
    __tablename__ = "layers"

    id          = Column(String, primary_key=True)
    name        = Column(String, nullable=False)
    type        = Column(String, nullable=False)   # ortho|dem|dsm|ndvi|vector|pointcloud|base
    cog_url     = Column(Text, nullable=True)
    wfs_url     = Column(Text, nullable=True)
    geojson_url = Column(Text, nullable=True)
    copc_url    = Column(Text, nullable=True)
    bands       = Column(String, default="1,2,3")
    rescale     = Column(String, default="0,255")
    colormap    = Column(String, nullable=True)
    date        = Column(String, nullable=True)    # YYYY-MM-DD
    gsd         = Column(Float,  nullable=True)    # cm/pixel
    sensor      = Column(String, nullable=True)
    bbox        = Column(String, nullable=True)    # "minx,miny,maxx,maxy"
    enabled     = Column(Boolean, default=True)
    opacity     = Column(Float, default=1.0)
    swatch      = Column(String, nullable=True)
    badge       = Column(String, nullable=True)
    created_at  = Column(DateTime, default=datetime.utcnow)

Base.metadata.create_all(engine)

# ── SCHEMAS ───────────────────────────────────────────────

class LayerCreate(BaseModel):
    id:          Optional[str] = None
    name:        str
    type:        str
    cog_url:     Optional[str] = None
    wfs_url:     Optional[str] = None
    geojson_url: Optional[str] = None
    copc_url:    Optional[str] = None
    bands:       Optional[str] = "1,2,3"
    rescale:     Optional[str] = "0,255"
    colormap:    Optional[str] = None
    date:        Optional[str] = None
    gsd:         Optional[float] = None
    sensor:      Optional[str] = None
    bbox:        Optional[str] = None
    enabled:     bool = True
    opacity:     float = 1.0
    swatch:      Optional[str] = None
    badge:       Optional[str] = None

class LayerOut(LayerCreate):
    id:         str
    created_at: Optional[datetime]
    tile_url:   Optional[str] = None

    class Config:
        from_attributes = True

# ── APP ───────────────────────────────────────────────────

app = FastAPI(
    title="AeroView Catalog API",
    description="Catálogo de camadas de aerolevantamento para o AeroView",
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ORIGINS,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ── HELPERS ───────────────────────────────────────────────

def build_tile_url(layer: LayerRecord) -> Optional[str]:
    if not layer.cog_url:
        return None
    params = f"url={layer.cog_url}"
    if layer.bands:    params += f"&bidx={layer.bands}"
    if layer.rescale:  params += f"&rescale={layer.rescale}"
    if layer.colormap: params += f"&colormap_name={layer.colormap}"
    return f"{TITILER_URL}/cog/tiles/{{z}}/{{x}}/{{y}}.png?{params}"

def record_to_out(r: LayerRecord) -> dict:
    d = {c.name: getattr(r, c.name) for c in r.__table__.columns}
    d["cogUrl"]     = d.pop("cog_url",     None)
    d["wfsUrl"]     = d.pop("wfs_url",     None)
    d["geojsonUrl"] = d.pop("geojson_url", None)
    d["copcUrl"]    = d.pop("copc_url",    None)
    d["tile_url"]   = build_tile_url(r)
    return d

def gen_id(name: str) -> str:
    import re, time
    slug = re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")
    return f"{slug}-{int(time.time()) % 10000}"

# ── ROUTES ────────────────────────────────────────────────

@app.get("/health")
def health():
    return {"status": "ok", "titiler": TITILER_URL}

@app.get("/layers", summary="Lista todas as camadas do catálogo")
def list_layers(
    type:     Optional[str]  = Query(None, description="Filtrar por tipo"),
    date_from:Optional[str]  = Query(None, description="Data mínima YYYY-MM-DD"),
    date_to:  Optional[str]  = Query(None, description="Data máxima YYYY-MM-DD"),
    gsd_max:  Optional[float]= Query(None, description="GSD máximo cm/pixel"),
    enabled:  Optional[bool] = Query(None, description="Apenas camadas ativas"),
):
    db = Session()
    try:
        q = db.query(LayerRecord)
        if type:      q = q.filter(LayerRecord.type == type)
        if date_from: q = q.filter(LayerRecord.date >= date_from)
        if date_to:   q = q.filter(LayerRecord.date <= date_to)
        if gsd_max:   q = q.filter(LayerRecord.gsd  <= gsd_max)
        if enabled is not None: q = q.filter(LayerRecord.enabled == enabled)
        layers = q.order_by(LayerRecord.created_at.desc()).all()
        return {"layers": [record_to_out(l) for l in layers]}
    finally:
        db.close()

@app.get("/layers/{layer_id}", summary="Detalhe de uma camada")
def get_layer(layer_id: str):
    db = Session()
    try:
        layer = db.query(LayerRecord).filter(LayerRecord.id == layer_id).first()
        if not layer:
            raise HTTPException(status_code=404, detail="Camada não encontrada")
        return record_to_out(layer)
    finally:
        db.close()

@app.post("/layers", status_code=201, summary="Registra nova camada")
def create_layer(payload: LayerCreate):
    db = Session()
    try:
        layer_id = payload.id or gen_id(payload.name)
        record = LayerRecord(
            id          = layer_id,
            name        = payload.name,
            type        = payload.type,
            cog_url     = payload.cog_url,
            wfs_url     = payload.wfs_url,
            geojson_url = payload.geojson_url,
            copc_url    = payload.copc_url,
            bands       = payload.bands,
            rescale     = payload.rescale,
            colormap    = payload.colormap,
            date        = payload.date,
            gsd         = payload.gsd,
            sensor      = payload.sensor,
            bbox        = payload.bbox,
            enabled     = payload.enabled,
            opacity     = payload.opacity,
            swatch      = payload.swatch or _default_swatch(payload.type),
            badge       = payload.badge  or _default_badge(payload.type),
        )
        db.add(record)
        db.commit()
        db.refresh(record)
        return record_to_out(record)
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=409, detail=f"Camada '{payload.id}' já existe")
    finally:
        db.close()

@app.put("/layers/{layer_id}", summary="Atualiza camada existente")
def update_layer(layer_id: str, payload: LayerCreate):
    db = Session()
    try:
        record = db.query(LayerRecord).filter(LayerRecord.id == layer_id).first()
        if not record:
            raise HTTPException(status_code=404, detail="Camada não encontrada")
        for field, value in payload.dict(exclude_unset=True).items():
            db_field = {"cog_url":"cog_url","wfs_url":"wfs_url",
                        "geojson_url":"geojson_url","copc_url":"copc_url"}.get(field, field)
            if hasattr(record, db_field):
                setattr(record, db_field, value)
        db.commit()
        db.refresh(record)
        return record_to_out(record)
    finally:
        db.close()

@app.delete("/layers/{layer_id}", summary="Remove camada do catálogo")
def delete_layer(layer_id: str):
    db = Session()
    try:
        record = db.query(LayerRecord).filter(LayerRecord.id == layer_id).first()
        if not record:
            raise HTTPException(status_code=404, detail="Camada não encontrada")
        db.delete(record)
        db.commit()
        return {"deleted": layer_id}
    finally:
        db.close()

@app.get("/layers/{layer_id}/info", summary="Metadados do COG via TiTiler")
async def layer_info(layer_id: str):
    import httpx
    db = Session()
    try:
        record = db.query(LayerRecord).filter(LayerRecord.id == layer_id).first()
        if not record or not record.cog_url:
            raise HTTPException(status_code=404, detail="Camada ou COG não encontrado")
        async with httpx.AsyncClient() as client:
            res = await client.get(f"{TITILER_URL}/cog/info", params={"url": record.cog_url}, timeout=15)
            return res.json()
    finally:
        db.close()

# ── HELPERS INTERNOS ──────────────────────────────────────

def _default_swatch(type_: str) -> str:
    return {
        "ortho":      "linear-gradient(135deg,#3a6,#4a8)",
        "dem":        "linear-gradient(135deg,#b63,#fa4)",
        "dsm":        "linear-gradient(135deg,#25a,#5af)",
        "ndvi":       "linear-gradient(135deg,#3a2,#8f4)",
        "vector":     "#4B8EF7",
        "pointcloud": "linear-gradient(135deg,#559,#88f)",
    }.get(type_, "#888")

def _default_badge(type_: str) -> str:
    return {"ortho":"COG","dem":"DEM","dsm":"DSM","ndvi":"NDVI",
            "vector":"WFS","pointcloud":"COPC"}.get(type_, "XYZ")

# ── ENDPOINT PARA INVENTÁRIO FLORESTAL (GeoJSON) ──────────────────────────

@app.get("/arvores/geojson", summary="Retorna os pontos das árvores em formato GeoJSON")
def get_arvores_geojson(
    especie: Optional[str] = Query(None, description="Filtrar por nome popular ou científico"),
    parcela: Optional[str] = Query(None, description="Filtrar por ID da Parcela"),
    projeto: Optional[str] = Query(None, description="Filtrar por Nome do Projeto"),
    status:  Optional[str] = Query(None, description="Filtrar por Status do indivíduo (ex: Viva, Morta)")
):
    """
    Consulta o PostGIS e retorna os pontos das árvores com todas as suas propriedades
    do Excel/QGIS formatados em GeoJSON para renderização no MapLibre GL.
    """
    db = Session()
    try:
        sql = """
            SELECT json_build_object(
                'type', 'FeatureCollection',
                'features', COALESCE(json_agg(ST_AsGeoJSON(t.*)::json), '[]'::json)
            )
            FROM (
                SELECT 
                    id, 
                    nome_projeto,
                    responsavel_tecnico,
                    status_parcela,
                    id_parcela,
                    id_arvore,
                    id_ponto_gps,
                    longitude,
                    latitude,
                    nome_popular,
                    nome_cientifico,
                    familia,
                    pom_cm,
                    cap_cm,
                    dap_cm,
                    altura_m,
                    status_individuo,
                    tipo_morte,
                    obs1,
                    obs2,
                    geom 
                FROM arvores
                WHERE 1=1
        """
        params = {}
        if especie:
            sql += " AND (nome_popular ILIKE :especie OR nome_cientifico ILIKE :especie)"
            params["especie"] = f"%{especie}%"
        if parcela:
            sql += " AND id_parcela = :parcela"
            params["parcela"] = parcela
        if projeto:
            sql += " AND nome_projeto = :projeto"
            params["projeto"] = projeto
        if status:
            sql += " AND status_individuo = :status"
            params["status"] = status

        sql += ") AS t;"

        result = db.execute(sql, params).scalar()
        return json.loads(result) if result else {"type": "FeatureCollection", "features": []}
    finally:
        db.close()


# ── ENTRY POINT ───────────────────────────────────────────
if __name__ == "__main__":
    import uvicorn
    uvicorn.run("catalog_api:app", host="0.0.0.0", port=8001, reload=True)

