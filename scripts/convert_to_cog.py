#!/usr/bin/env python3
"""
AeroView — convert_to_cog.py
Converte um GeoTIFF qualquer para Cloud Optimized GeoTIFF (COG)
e opcionalmente registra no catálogo AeroView.

Dependências:
    pip install gdal rasterio click httpx

Uso:
    python convert_to_cog.py INPUT.tif --output ./dados/OUTPUT.tif
    python convert_to_cog.py INPUT.tif --output ./dados/OUTPUT.tif --register --name "Ortofoto Ago/2024"
    python convert_to_cog.py INPUT.tif --output ./dados/OUTPUT.tif --type dem --colormap terrain

    # Converter pasta inteira:
    python convert_to_cog.py --batch ./originais/ --output-dir ./dados/
"""

import os
import sys
import subprocess
import json
from pathlib import Path

try:
    import click
    import httpx
except ImportError:
    print("Instale as dependências: pip install click httpx")
    sys.exit(1)

CATALOG_URL = os.getenv("CATALOG_URL", "http://localhost:8001")

# ── CONVERSÃO ─────────────────────────────────────────────

def convert_to_cog(input_path: Path, output_path: Path, overviews: bool = True) -> bool:
    """Converte GeoTIFF para COG usando GDAL."""
    output_path.parent.mkdir(parents=True, exist_ok=True)

    print(f"  → Convertendo: {input_path.name}")

    # Passo 1: Reprojetar para EPSG:4326 se necessário (opcional mas recomendado)
    # Passo 2: Gerar COG com LZW + overviews internos
    cmd = [
        "gdal_translate",
        str(input_path),
        str(output_path),
        "-of", "COG",
        "-co", "COMPRESS=LZW",
        "-co", "PREDICTOR=2",
        "-co", "BIGTIFF=IF_SAFER",
        "-co", "BLOCKSIZE=512",
        "-co", "OVERVIEWS=AUTO",
        "-co", "RESAMPLING=AVERAGE",
    ]

    result = subprocess.run(cmd, capture_output=True, text=True)
    if result.returncode != 0:
        print(f"  ✗ Erro GDAL:\n{result.stderr}")
        return False

    size_mb = output_path.stat().st_size / 1024 / 1024
    print(f"  ✓ COG gerado: {output_path.name} ({size_mb:.1f} MB)")
    return True


def get_raster_info(path: Path) -> dict:
    """Extrai metadados básicos via gdalinfo."""
    try:
        result = subprocess.run(
            ["gdalinfo", "-json", str(path)],
            capture_output=True, text=True
        )
        if result.returncode == 0:
            info = json.loads(result.stdout)
            # Extrair bbox
            wgs84 = info.get("wgs84Extent", {}).get("coordinates", [[]])[0]
            if wgs84:
                xs = [p[0] for p in wgs84]
                ys = [p[1] for p in wgs84]
                bbox = f"{min(xs)},{min(ys)},{max(xs)},{max(ys)}"
            else:
                bbox = None
            bands = len(info.get("bands", []))
            return {"bbox": bbox, "bands": bands, "info": info}
    except Exception:
        pass
    return {}


def register_in_catalog(layer_data: dict) -> bool:
    """Registra a camada no catálogo AeroView via API."""
    try:
        res = httpx.post(f"{CATALOG_URL}/layers", json=layer_data, timeout=10)
        if res.status_code in (200, 201):
            print(f"  ✓ Registrado no catálogo: {layer_data['id']}")
            return True
        elif res.status_code == 409:
            # Já existe — atualizar
            res2 = httpx.put(f"{CATALOG_URL}/layers/{layer_data['id']}", json=layer_data, timeout=10)
            if res2.status_code == 200:
                print(f"  ↻ Atualizado no catálogo: {layer_data['id']}")
                return True
        print(f"  ✗ Erro ao registrar: {res.status_code} {res.text}")
        return False
    except Exception as e:
        print(f"  ✗ Catálogo indisponível: {e}")
        return False


# ── CLI ───────────────────────────────────────────────────

@click.command()
@click.argument("input_file", required=False, type=click.Path(exists=True))
@click.option("--output",     "-o", type=click.Path(), help="Caminho do COG de saída")
@click.option("--batch",      "-b", type=click.Path(exists=True), help="Pasta com TIFs para converter em lote")
@click.option("--output-dir", "-d", type=click.Path(), default="./dados", help="Pasta de saída (modo lote)")
@click.option("--name",       "-n", default=None, help="Nome da camada no catálogo")
@click.option("--type",       "-t", "layer_type",
              type=click.Choice(["ortho","dem","dsm","ndvi","auto"]), default="auto",
              help="Tipo da camada")
@click.option("--date",             default=None, help="Data do voo YYYY-MM-DD")
@click.option("--gsd",              type=float, default=None, help="Resolução GSD em cm/pixel")
@click.option("--sensor",           default=None, help="Nome do sensor")
@click.option("--bands",            default=None, help="Bandas (ex: 1,2,3)")
@click.option("--rescale",          default=None, help="Rescale (ex: 0,255)")
@click.option("--colormap",         default=None, help="Colormap para DEM/DSM (terrain, viridis...)")
@click.option("--register",         is_flag=True, default=False, help="Registrar no catálogo AeroView")
@click.option("--catalog-url",      default=CATALOG_URL, help="URL da API de catálogo")
@click.option("--cog-base-url",     default=None, help="URL base para acessar os COGs via HTTP")
def main(input_file, output, batch, output_dir, name, layer_type,
         date, gsd, sensor, bands, rescale, colormap, register, catalog_url, cog_base_url):
    """
    Converte GeoTIFF(s) para Cloud Optimized GeoTIFF e registra no AeroView.

    Exemplos:\n
        python convert_to_cog.py foto.tif -o dados/foto.tif --register\n
        python convert_to_cog.py --batch ./originais/ --output-dir ./dados/ --register
    """
    global CATALOG_URL
    CATALOG_URL = catalog_url

    files = []

    if batch:
        batch_path = Path(batch)
        files = list(batch_path.glob("*.tif")) + list(batch_path.glob("*.tiff"))
        if not files:
            print(f"Nenhum .tif encontrado em {batch}")
            sys.exit(1)
        out_dir = Path(output_dir)
        print(f"Modo lote: {len(files)} arquivo(s) → {out_dir}/")
    elif input_file:
        in_path  = Path(input_file)
        out_path = Path(output) if output else in_path.parent / (in_path.stem + "_cog.tif")
        files = [(in_path, out_path)]
    else:
        print("Informe INPUT_FILE ou use --batch")
        sys.exit(1)

    results = {"ok": 0, "fail": 0}

    for item in files:
        if isinstance(item, tuple):
            in_path, out_path = item
        else:
            in_path  = item
            out_path = Path(output_dir) / item.name

        print(f"\n[{in_path.name}]")

        ok = convert_to_cog(in_path, out_path)
        if not ok:
            results["fail"] += 1
            continue

        results["ok"] += 1

        if register:
            meta = get_raster_info(out_path)
            nb = meta.get("bands", 1)

            # Auto-detect type
            resolved_type = layer_type
            if resolved_type == "auto":
                stem = in_path.stem.lower()
                if any(x in stem for x in ["dem","mdt","dtm","terrain"]): resolved_type = "dem"
                elif any(x in stem for x in ["dsm","mds","surface"]):     resolved_type = "dsm"
                elif any(x in stem for x in ["ndvi","ndre","multi"]):     resolved_type = "ndvi"
                else: resolved_type = "ortho"

            # Auto rescale
            auto_rescale = rescale or ("0,255" if resolved_type == "ortho" else "0,2000")
            auto_bands   = bands or (",".join(str(i+1) for i in range(min(nb,3))))

            layer_id   = out_path.stem.lower().replace(" ","_").replace("/","_")
            layer_name = name or f"{in_path.stem} ({date or 'sem data'})"

            cog_url = None
            if cog_base_url:
                cog_url = f"{cog_base_url.rstrip('/')}/{out_path.name}"

            layer_data = {
                "id":       layer_id,
                "name":     layer_name,
                "type":     resolved_type,
                "cog_url":  cog_url,
                "bands":    auto_bands,
                "rescale":  auto_rescale,
                "colormap": colormap,
                "date":     date,
                "gsd":      gsd,
                "sensor":   sensor,
                "bbox":     meta.get("bbox"),
                "enabled":  True,
                "opacity":  1.0,
            }
            register_in_catalog(layer_data)

    print(f"\n{'─'*40}")
    print(f"Concluído: {results['ok']} ok, {results['fail']} falha(s)")


if __name__ == "__main__":
    main()
