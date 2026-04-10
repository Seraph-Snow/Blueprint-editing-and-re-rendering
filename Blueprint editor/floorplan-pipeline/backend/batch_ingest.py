"""
Batch Floorplan Ingestion
=========================
Process multiple floorplan images from a manifest CSV/JSON file.

Manifest CSV format:
  image_path,sqft,house_id,bedrooms,bathrooms,garage
  images/house1.png,1842,H001,3,2,1
  images/house2.jpg,2200,H002,4,3,2

Usage:
  python batch_ingest.py --manifest manifest.csv --output-dir ./output
"""

import json
import csv
import os
import sys
import time
import argparse
from pathlib import Path
from ingest import run_pipeline


def load_manifest_csv(path: str) -> list[dict]:
    with open(path, newline="") as f:
        reader = csv.DictReader(f)
        return list(reader)


def load_manifest_json(path: str) -> list[dict]:
    with open(path) as f:
        return json.load(f)


def batch_ingest(manifest_path: str, output_dir: str, api_key: str = None):
    """
    Process all houses in a manifest file.

    Input:  manifest_path — CSV or JSON file listing houses to process
            output_dir    — directory to save output JSON files
            api_key       — Anthropic API key

    Output: One JSON file per house in output_dir
            + summary report: ingestion_report.json
    """
    Path(output_dir).mkdir(parents=True, exist_ok=True)

    # Load manifest
    ext = Path(manifest_path).suffix.lower()
    if ext == ".csv":
        houses = load_manifest_csv(manifest_path)
    elif ext == ".json":
        houses = load_manifest_json(manifest_path)
    else:
        raise ValueError(f"Unsupported manifest format: {ext}. Use CSV or JSON.")

    print(f"Found {len(houses)} houses in manifest.\n")

    results = []
    for i, house in enumerate(houses):
        house_id = house.get("house_id", f"H{i+1:03d}")
        print(f"\n[{i+1}/{len(houses)}] Processing {house_id}...")

        output_path = os.path.join(output_dir, f"{house_id}.json")

        try:
            result = run_pipeline(
                image_path=house["image_path"],
                total_sqft=float(house["sqft"]),
                house_id=house_id,
                bedrooms=int(house.get("bedrooms", 0)),
                bathrooms=int(house.get("bathrooms", 0)),
                garage=int(house.get("garage", 0)),
                output_path=output_path,
                api_key=api_key,
            )
            results.append({
                "house_id": house_id,
                "status": "success",
                "output": output_path,
                "sqft_accuracy": result["ingestion"]["sqft_accuracy_pct"],
                "warnings": len(result["ingestion"]["warnings"]),
                "errors": len(result["ingestion"]["errors"]),
            })
        except Exception as e:
            print(f"✗ Failed: {e}")
            results.append({
                "house_id": house_id,
                "status": "failed",
                "error": str(e),
            })

        # Rate limit: avoid hitting API too fast
        if i < len(houses) - 1:
            time.sleep(1)

    # Save summary report
    report_path = os.path.join(output_dir, "ingestion_report.json")
    with open(report_path, "w") as f:
        json.dump({
            "total": len(houses),
            "success": sum(1 for r in results if r["status"] == "success"),
            "failed":  sum(1 for r in results if r["status"] == "failed"),
            "results": results,
        }, f, indent=2)

    print(f"\n{'='*40}")
    print(f"Batch complete: {sum(1 for r in results if r['status']=='success')}/{len(houses)} succeeded")
    print(f"Report saved to: {report_path}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--manifest",   required=True, help="CSV or JSON manifest file")
    parser.add_argument("--output-dir", default="./output", help="Output directory")
    parser.add_argument("--api-key",    default=None)
    args = parser.parse_args()

    batch_ingest(
        manifest_path=args.manifest,
        output_dir=args.output_dir,
        api_key=args.api_key or os.environ.get("ANTHROPIC_API_KEY"),
    )
