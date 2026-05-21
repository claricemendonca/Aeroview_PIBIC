#!/usr/bin/env python3
"""
AeroView — convert_to_copc.py
Converte nuvem de pontos .laz / .las para COPC (Cloud Optimized Point Cloud).
O formato COPC permite streaming eficiente por octree no browser via Potree/deck.gl.

Dependências:
    pip install click
    # PDAL deve estar instalado no sistema:
    # Ubuntu: sudo apt install pdal
    # conda:  conda install -c conda-forge pdal

Uso:
    python convert_to_copc.py nuvem.laz --output dados/nuvem.copc.laz
    python convert_to_copc.py --batch ./laz_originais/ --output-dir ./dados/
"""

import os
import sys
import subprocess
import json
from pathlib import Path

try:
    import click
except ImportError:
    print("pip install click")
    sys.exit(1)


def check_pdal():
    result = subprocess.run(["pdal", "--version"], capture_output=True, text=True)
    if result.returncode != 0:
        print("PDAL não encontrado. Instale: https://pdal.io/en/latest/download.html")
        sys.exit(1)
    print(f"PDAL: {result.stdout.strip()}")


def convert_to_copc(input_path: Path, output_path: Path) -> bool:
    output_path.parent.mkdir(parents=True, exist_ok=True)
    print(f"  → Convertendo: {input_path.name}")

    # Pipeline PDAL para conversão LAZ → COPC
    pipeline = {
        "pipeline": [
            {"type": "readers.las", "filename": str(input_path)},
            {
                "type": "writers.copc",
                "filename": str(output_path),
                # Hierarquia octal: quanto maior, mais detalhes por tile
                "forward": "all",
            }
        ]
    }

    pipeline_json = json.dumps(pipeline)
    result = subprocess.run(
        ["pdal", "pipeline", "--stdin"],
        input=pipeline_json, capture_output=True, text=True
    )

    if result.returncode != 0:
        print(f"  ✗ Erro PDAL:\n{result.stderr}")
        return False

    size_mb = output_path.stat().st_size / 1024 / 1024
    print(f"  ✓ COPC gerado: {output_path.name} ({size_mb:.1f} MB)")
    return True


def get_laz_info(path: Path) -> dict:
    result = subprocess.run(
        ["pdal", "info", "--metadata", str(path)],
        capture_output=True, text=True
    )
    if result.returncode == 0:
        try:
            data = json.loads(result.stdout)
            meta = data.get("metadata", {})
            return {
                "point_count": meta.get("count", 0),
                "minx": meta.get("minx"), "miny": meta.get("miny"),
                "maxx": meta.get("maxx"), "maxy": meta.get("maxy"),
                "minz": meta.get("minz"), "maxz": meta.get("maxz"),
            }
        except Exception:
            pass
    return {}


@click.command()
@click.argument("input_file", required=False, type=click.Path(exists=True))
@click.option("--output",     "-o", type=click.Path(), help="Arquivo .copc.laz de saída")
@click.option("--batch",      "-b", type=click.Path(exists=True), help="Pasta com .laz para conversão em lote")
@click.option("--output-dir", "-d", type=click.Path(), default="./dados", help="Pasta de saída (modo lote)")
def main(input_file, output, batch, output_dir):
    """
    Converte LAZ/LAS para COPC (Cloud Optimized Point Cloud).

    Exemplos:\n
        python convert_to_copc.py nuvem.laz -o dados/nuvem.copc.laz\n
        python convert_to_copc.py --batch ./laz/ --output-dir ./dados/
    """
    check_pdal()

    files = []

    if batch:
        batch_path = Path(batch)
        files = list(batch_path.glob("*.laz")) + list(batch_path.glob("*.las"))
        if not files:
            print(f"Nenhum .laz/.las encontrado em {batch}")
            sys.exit(1)
        out_dir = Path(output_dir)
        print(f"Modo lote: {len(files)} arquivo(s)")
        files = [(f, out_dir / (f.stem + ".copc.laz")) for f in files]
    elif input_file:
        in_path  = Path(input_file)
        out_path = Path(output) if output else in_path.parent / (in_path.stem + ".copc.laz")
        files = [(in_path, out_path)]
    else:
        print("Informe INPUT_FILE ou use --batch")
        sys.exit(1)

    ok = fail = 0
    for in_path, out_path in files:
        print(f"\n[{in_path.name}]")
        info = get_laz_info(in_path)
        if info.get("point_count"):
            print(f"  Pontos: {info['point_count']:,}")
        if convert_to_copc(in_path, out_path):
            ok += 1
        else:
            fail += 1

    print(f"\n{'─'*40}")
    print(f"Concluído: {ok} ok, {fail} falha(s)")
    print(f"\nPara servir via COPC server:")
    print(f"  docker run -v {Path(output_dir).resolve()}:/usr/share/nginx/html/dados -p 8002:80 nginx")
    print(f"  # Acesse: http://localhost:8002/dados/arquivo.copc.laz")


if __name__ == "__main__":
    main()
