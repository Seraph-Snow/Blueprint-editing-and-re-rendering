"""
Floorplan Ingestion Pipeline
============================
Input:  Floorplan image (JPG/PNG) + known sqft
Output: Structured JSON with room positions in feet (x, z, width, depth)

Pipeline:
  Image → base64 encode → Gemini Vision API → percentage JSON
        → scale to feet → validate → save to output JSON

Usage:
  python ingest.py --image path/to/floorplan.png --sqft 1842 --output house.json
  python ingest.py --image path/to/floorplan.png --sqft 1842  # outputs to stdout

Get a free Gemini API key at: https://aistudio.google.com
"""

import urllib.request
import base64
import json
import math
import argparse
import sys
import os
from pathlib import Path


# ─────────────────────────────────────────────────────────────────────────────
# STEP 1: Image → base64
# ─────────────────────────────────────────────────────────────────────────────

def encode_image(image_path: str) -> tuple[str, str]:
    """
    Read image from disk and encode as base64.

    Input:  image_path (str) — absolute or relative path to JPG/PNG
    Output: (base64_string, media_type)
              base64_string — raw base64 encoded image data
              media_type    — "image/jpeg" or "image/png"
    """
    path = Path(image_path)
    if not path.exists():
        raise FileNotFoundError(f"Image not found: {image_path}")

    suffix = path.suffix.lower()
    media_type_map = {
        ".jpg":  "image/jpeg",
        ".jpeg": "image/jpeg",
        ".png":  "image/png",
        ".webp": "image/webp",
    }
    media_type = media_type_map.get(suffix)
    if not media_type:
        raise ValueError(f"Unsupported image type: {suffix}. Use JPG or PNG.")

    with open(path, "rb") as f:
        raw = f.read()

    encoded = base64.standard_b64encode(raw).decode("utf-8")
    print(f"[Step 1] ✓ Encoded image: {path.name} ({len(raw)//1024}KB, {media_type})")
    return encoded, media_type


# ─────────────────────────────────────────────────────────────────────────────
# STEP 2: Gemini Vision API → percentage-based room coordinates
# ─────────────────────────────────────────────────────────────────────────────

GEMINI_MODEL = "gemini-1.5-flash"
GEMINI_URL   = (
    "https://generativelanguage.googleapis.com/v1beta/models/"
    f"{GEMINI_MODEL}:generateContent"
)

SYSTEM_PROMPT = """You are an expert architectural floorplan analyzer.
Your job is to extract room layout information from floorplan images.

You MUST return ONLY valid JSON — no markdown, no explanation, no backticks.
The JSON must exactly match this schema:

{
  "floors": [
    {
      "floor_number": 1,
      "rooms": [
        {
          "name": "Room Name",
          "x_pct": 0.0,
          "z_pct": 0.0,
          "w_pct": 0.35,
          "d_pct": 0.45,
          "type": "living_room"
        }
      ]
    }
  ],
  "notes": "any observations about the layout"
}

COORDINATE SYSTEM (critical — read carefully):
- The floorplan image is treated as a top-down view
- x_pct: distance from the LEFT edge of the image (0.0 = left, 1.0 = right)
- z_pct: distance from the TOP edge of the image (0.0 = top, 1.0 = bottom)
- w_pct: room width as fraction of total image width (left-right dimension)
- d_pct: room depth as fraction of total image height (top-bottom dimension)
- All values must be between 0.0 and 1.0
- x_pct + w_pct must not exceed 1.0 (room stays within image bounds)
- z_pct + d_pct must not exceed 1.0

ROOM TYPES — use exactly one of:
  living_room, kitchen, bedroom, master_bedroom, bathroom, master_bathroom,
  dining_room, garage, hallway, laundry, office, closet, staircase, balcony,
  utility, storage, other

MULTI-FLOOR BUILDINGS:
- If the floorplan shows multiple floors side by side, identify them separately
- If only one floor is visible, return floor_number: 1 only

ACCURACY GUIDELINES:
- Measure from the outer walls of each room
- Include wall thickness in room dimensions
- If a room label is ambiguous, use context clues (adjacent to kitchen → likely dining)
- Estimate as accurately as possible — small errors (±5%) are acceptable
- If you cannot identify a room boundary clearly, make your best estimate

IMPORTANT: Return ONLY the JSON object. No preamble, no explanation."""


def analyze_floorplan(image_b64: str, media_type: str, api_key: str) -> dict:
    """
    Send image to Gemini Vision API and get percentage-based room coordinates.

    Input:  image_b64  — base64 encoded image string
            media_type — "image/jpeg" or "image/png"
            api_key    — Google Gemini API key (from aistudio.google.com)

    Output: dict with structure:
            {
              "floors": [
                {
                  "floor_number": 1,
                  "rooms": [
                    {
                      "name": "Kitchen",
                      "x_pct": 0.0,   ← 0% from left
                      "z_pct": 0.0,   ← 0% from top
                      "w_pct": 0.35,  ← 35% of image width
                      "d_pct": 0.45,  ← 45% of image height
                      "type": "kitchen"
                    }
                  ]
                }
              ],
              "notes": "..."
            }

    Gemini request format:
      POST https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=API_KEY
      {
        "system_instruction": { "parts": [{ "text": SYSTEM_PROMPT }] },
        "contents": [{
          "parts": [
            { "inline_data": { "mime_type": "image/png", "data": "<base64>" } },
            { "text": "Analyze this floorplan..." }
          ]
        }],
        "generationConfig": { "temperature": 0.1 }
      }
    """
    print("[Step 2] Sending image to Gemini Vision API...")

    # Build request payload
    payload = {
        "system_instruction": {
            "parts": [{ "text": SYSTEM_PROMPT }]
        },
        "contents": [{
            "parts": [
                {
                    "inline_data": {
                        "mime_type": media_type,
                        "data": image_b64,
                    }
                },
                {
                    "text": (
                        "Analyze this floorplan image. "
                        "Extract every room you can identify. "
                        "Return ONLY the JSON with percentage-based coordinates."
                    )
                }
            ]
        }],
        "generationConfig": {
            "temperature": 0.1,       # Low temp = more deterministic JSON output
            "maxOutputTokens": 2000,
        }
    }

    # Make HTTP request using only stdlib (no extra packages needed)
    url     = f"{GEMINI_URL}?key={api_key}"
    body    = json.dumps(payload).encode("utf-8")
    headers = { "Content-Type": "application/json" }

    req  = urllib.request.Request(url, data=body, headers=headers, method="POST")
    with urllib.request.urlopen(req) as resp:
        response_data = json.loads(resp.read().decode("utf-8"))

    # Extract text from Gemini response
    # Structure: response.candidates[0].content.parts[0].text
    raw_response = response_data["candidates"][0]["content"]["parts"][0]["text"]
    print(f"[Step 2] ✓ Received response ({len(raw_response)} chars)")

    # Strip markdown code fences if model includes them despite instructions
    clean = raw_response.strip()
    if clean.startswith("```"):
        clean = clean.split("```")[1]
        if clean.startswith("json"):
            clean = clean[4:]
        clean = clean.strip()
    if clean.endswith("```"):
        clean = clean[:-3].strip()

    try:
        result = json.loads(clean)
    except json.JSONDecodeError as e:
        print(f"[Step 2] ✗ Failed to parse JSON response: {e}")
        print(f"Raw response:\n{raw_response}")
        raise ValueError("Gemini returned invalid JSON. See raw response above.")

    return result


# ─────────────────────────────────────────────────────────────────────────────
# STEP 3: Percentage coordinates → Real feet
# ─────────────────────────────────────────────────────────────────────────────

def get_image_dimensions(image_path: str) -> tuple[int, int]:
    """Get pixel dimensions of the image."""
    try:
        from PIL import Image
        with Image.open(image_path) as img:
            return img.size  # (width_px, height_px)
    except ImportError:
        # Fallback: assume 4:3 aspect ratio if PIL not available
        print("[Step 3] Warning: Pillow not installed. Assuming 4:3 aspect ratio.")
        print("         Install with: pip install Pillow")
        return (1200, 900)


def percentages_to_feet(
    pct_data: dict,
    total_sqft: float,
    image_path: str
) -> dict:
    """
    Convert percentage-based coordinates to real feet.

    Input:  pct_data    — dict from analyze_floorplan() with x_pct, z_pct, w_pct, d_pct
            total_sqft  — known square footage of the house
            image_path  — path to original image (for aspect ratio)

    Output: dict with same structure but x, z, width, depth in FEET:
            {
              "floors": [
                {
                  "floor_number": 1,
                  "floor_y_offset": 0,    ← Y height offset in feet (0 for floor 1)
                  "rooms": [
                    {
                      "name": "Kitchen",
                      "type": "kitchen",
                      "x": 0.0,           ← feet from left
                      "z": 0.0,           ← feet from front
                      "width": 18.2,      ← feet (left-right)
                      "depth": 23.4,      ← feet (front-back)
                      "height": 9,        ← feet (floor to ceiling, default)
                      "area_sqft": 426.0  ← computed area
                    }
                  ]
                }
              ]
            }

    Math:
      - aspect_ratio = image_width_px / image_height_px
      - house_width_ft  = sqrt(total_sqft * aspect_ratio)
      - house_depth_ft  = sqrt(total_sqft / aspect_ratio)
      - room_x_ft       = x_pct * house_width_ft
      - room_z_ft       = z_pct * house_depth_ft
      - room_width_ft   = w_pct * house_width_ft
      - room_depth_ft   = d_pct * house_depth_ft
    """
    img_w_px, img_h_px = get_image_dimensions(image_path)
    aspect_ratio = img_w_px / img_h_px

    # Derive real-world dimensions from sqft + aspect ratio
    house_width_ft = math.sqrt(total_sqft * aspect_ratio)
    house_depth_ft = math.sqrt(total_sqft / aspect_ratio)

    print(f"[Step 3] Image: {img_w_px}×{img_h_px}px  |  Aspect: {aspect_ratio:.2f}")
    print(f"[Step 3] Derived house: {house_width_ft:.1f}ft wide × {house_depth_ft:.1f}ft deep")

    DEFAULT_WALL_HEIGHT = 9  # feet, standard ceiling height

    result_floors = []
    num_floors = len(pct_data.get("floors", []))

    for floor in pct_data.get("floors", []):
        floor_num = floor["floor_number"]
        # Y offset: each floor stacks on top of previous
        # Floor 1 = 0, Floor 2 = 9ft, Floor 3 = 18ft, etc.
        floor_y_offset = (floor_num - 1) * DEFAULT_WALL_HEIGHT

        rooms_ft = []
        for room in floor.get("rooms", []):
            x_ft     = room["x_pct"] * house_width_ft
            z_ft     = room["z_pct"] * house_depth_ft
            width_ft = room["w_pct"] * house_width_ft
            depth_ft = room["d_pct"] * house_depth_ft
            area     = width_ft * depth_ft

            rooms_ft.append({
                "name":       room["name"],
                "type":       room.get("type", "other"),
                "x":          round(x_ft,     2),
                "z":          round(z_ft,     2),
                "width":      round(width_ft, 2),
                "depth":      round(depth_ft, 2),
                "height":     DEFAULT_WALL_HEIGHT,
                "area_sqft":  round(area, 1),
            })

        result_floors.append({
            "floor_number":   floor_num,
            "floor_y_offset": floor_y_offset,
            "rooms":          rooms_ft,
        })

    print(f"[Step 3] ✓ Converted {sum(len(f['rooms']) for f in result_floors)} rooms to feet")
    return {
        "floors": result_floors,
        "house_width_ft": round(house_width_ft, 2),
        "house_depth_ft": round(house_depth_ft, 2),
        "notes": pct_data.get("notes", ""),
    }


# ─────────────────────────────────────────────────────────────────────────────
# STEP 4: Validation
# ─────────────────────────────────────────────────────────────────────────────

def validate_layout(feet_data: dict, stated_sqft: float) -> dict:
    """
    Validate the converted layout for common errors.

    Input:  feet_data    — dict from percentages_to_feet()
            stated_sqft  — original stated square footage

    Output: dict with validation results:
            {
              "valid": True/False,
              "warnings": [...],
              "errors": [...],
              "computed_sqft": 1823.4,
              "sqft_accuracy_pct": 98.9
            }

    Checks:
      1. No room has impossible dimensions (< 4ft or > 100ft in any direction)
      2. Total room area is within 25% of stated sqft
      3. Rooms don't overlap each other (AABB check)
      4. All coordinates are positive
    """
    warnings = []
    errors = []
    all_rooms = []

    for floor in feet_data["floors"]:
        for room in floor["rooms"]:
            all_rooms.append({**room, "floor": floor["floor_number"]})

    # Check 1: Dimension sanity
    for room in all_rooms:
        if room["width"] < 4 or room["depth"] < 4:
            warnings.append(
                f"Room '{room['name']}' (floor {room['floor']}) is very small: "
                f"{room['width']:.1f}ft × {room['depth']:.1f}ft"
            )
        if room["width"] > 80 or room["depth"] > 80:
            warnings.append(
                f"Room '{room['name']}' (floor {room['floor']}) seems very large: "
                f"{room['width']:.1f}ft × {room['depth']:.1f}ft"
            )
        if room["x"] < 0 or room["z"] < 0:
            errors.append(
                f"Room '{room['name']}' has negative coordinates: "
                f"x={room['x']}, z={room['z']}"
            )

    # Check 2: Total area vs stated sqft
    computed_sqft = sum(r["area_sqft"] for r in all_rooms)
    accuracy = (computed_sqft / stated_sqft) * 100 if stated_sqft > 0 else 0
    sqft_diff_pct = abs(100 - accuracy)

    if sqft_diff_pct > 40:
        errors.append(
            f"Area mismatch: computed {computed_sqft:.0f} sqft vs stated {stated_sqft} sqft "
            f"({sqft_diff_pct:.0f}% off). Layout may be inaccurate."
        )
    elif sqft_diff_pct > 20:
        warnings.append(
            f"Area mismatch: computed {computed_sqft:.0f} sqft vs stated {stated_sqft} sqft "
            f"({sqft_diff_pct:.0f}% off)."
        )

    # Check 3: Overlap detection (same floor only)
    for floor in feet_data["floors"]:
        rooms = floor["rooms"]
        for i, a in enumerate(rooms):
            for b in rooms[i+1:]:
                # AABB overlap test
                a_right  = a["x"] + a["width"]
                a_bottom = a["z"] + a["depth"]
                b_right  = b["x"] + b["width"]
                b_bottom = b["z"] + b["depth"]

                overlap_x = a["x"] < b_right  and b["x"] < a_right
                overlap_z = a["z"] < b_bottom and b["z"] < a_bottom

                if overlap_x and overlap_z:
                    # Allow small overlaps (< 1ft) — could be wall thickness artifact
                    overlap_w = min(a_right, b_right) - max(a["x"], b["x"])
                    overlap_d = min(a_bottom, b_bottom) - max(a["z"], b["z"])
                    if overlap_w > 1.0 and overlap_d > 1.0:
                        warnings.append(
                            f"Rooms overlap on floor {floor['floor_number']}: "
                            f"'{a['name']}' and '{b['name']}' "
                            f"(overlap: {overlap_w:.1f}ft × {overlap_d:.1f}ft)"
                        )

    valid = len(errors) == 0

    print(f"[Step 4] Validation: {'✓ PASSED' if valid else '✗ FAILED'}")
    if warnings:
        for w in warnings:
            print(f"[Step 4]   ⚠ {w}")
    if errors:
        for e in errors:
            print(f"[Step 4]   ✗ {e}")
    print(f"[Step 4] Area: {computed_sqft:.0f} sqft computed vs {stated_sqft} stated ({accuracy:.1f}%)")

    return {
        "valid":             valid,
        "warnings":          warnings,
        "errors":            errors,
        "computed_sqft":     round(computed_sqft, 1),
        "sqft_accuracy_pct": round(accuracy, 1),
    }


# ─────────────────────────────────────────────────────────────────────────────
# STEP 5: Assemble final house JSON
# ─────────────────────────────────────────────────────────────────────────────

def assemble_house_json(
    house_id: str,
    feet_data: dict,
    validation: dict,
    metadata: dict
) -> dict:
    """
    Assemble the final house JSON ready for database storage and 3D rendering.

    Input:  house_id   — unique identifier e.g. "H001"
            feet_data  — from percentages_to_feet()
            validation — from validate_layout()
            metadata   — { sqft, bedrooms, bathrooms, garage, source_image }

    Output: Complete house JSON ready for:
            - SQLite storage
            - Three.js 3D renderer
            - AI modification engine

    {
      "house_id": "H001",
      "sqft": 1842,
      "bedrooms": 3,
      "bathrooms": 2,
      "garage": 1,
      "house_width_ft": 52.3,
      "house_depth_ft": 35.2,
      "floors": [
        {
          "floor_number": 1,
          "floor_y_offset": 0,
          "rooms": [
            {
              "name": "Kitchen",
              "type": "kitchen",
              "x": 0.0,
              "z": 0.0,
              "width": 18.2,
              "depth": 14.5,
              "height": 9,
              "area_sqft": 263.9
            }
          ]
        }
      ],
      "ingestion": {
        "source_image": "floorplan.png",
        "computed_sqft": 1823.4,
        "sqft_accuracy_pct": 98.9,
        "warnings": [],
        "errors": []
      }
    }
    """
    house = {
        "house_id":       house_id,
        "sqft":           metadata.get("sqft", 0),
        "bedrooms":       metadata.get("bedrooms", 0),
        "bathrooms":      metadata.get("bathrooms", 0),
        "garage":         metadata.get("garage", 0),
        "house_width_ft": feet_data["house_width_ft"],
        "house_depth_ft": feet_data["house_depth_ft"],
        "floors":         feet_data["floors"],
        "ingestion": {
            "source_image":      metadata.get("source_image", ""),
            "computed_sqft":     validation["computed_sqft"],
            "sqft_accuracy_pct": validation["sqft_accuracy_pct"],
            "warnings":          validation["warnings"],
            "errors":            validation["errors"],
        }
    }
    return house


# ─────────────────────────────────────────────────────────────────────────────
# MAIN PIPELINE
# ─────────────────────────────────────────────────────────────────────────────

def run_pipeline(
    image_path: str,
    total_sqft: float,
    house_id: str = "H001",
    bedrooms: int = 0,
    bathrooms: int = 0,
    garage: int = 0,
    output_path: str = None,
    api_key: str = None
) -> dict:
    """
    Run the full ingestion pipeline.

    Input:  image_path  — path to floorplan image
            total_sqft  — known square footage
            house_id    — unique ID for this house
            output_path — where to save JSON (None = stdout only)
            api_key     — Anthropic API key (or set ANTHROPIC_API_KEY env var)

    Output: Complete house JSON dict
    """
    api_key = api_key or os.environ.get("GEMINI_API_KEY")
    if not api_key:
        raise ValueError(
            "No API key provided. Set GEMINI_API_KEY environment variable "
            "or pass --api-key argument.\n"
            "Get a free key at: https://aistudio.google.com"
        )

    print(f"\n{'='*60}")
    print(f"  FLOORPLAN INGESTION PIPELINE")
    print(f"  House: {house_id} | {total_sqft} sqft | {image_path}")
    print(f"{'='*60}\n")

    # Step 1: Encode image
    image_b64, media_type = encode_image(image_path)

    # Step 2: Claude Vision → percentage coordinates
    pct_data = analyze_floorplan(image_b64, media_type, api_key)
    print(f"[Step 2] Rooms found: {sum(len(f['rooms']) for f in pct_data['floors'])}")

    # Step 3: Percentages → feet
    feet_data = percentages_to_feet(pct_data, total_sqft, image_path)

    # Step 4: Validate
    validation = validate_layout(feet_data, total_sqft)

    # Step 5: Assemble
    house_json = assemble_house_json(
        house_id=house_id,
        feet_data=feet_data,
        validation=validation,
        metadata={
            "sqft":         total_sqft,
            "bedrooms":     bedrooms,
            "bathrooms":    bathrooms,
            "garage":       garage,
            "source_image": image_path,
        }
    )

    # Output
    output_str = json.dumps(house_json, indent=2)

    if output_path:
        with open(output_path, "w") as f:
            f.write(output_str)
        print(f"\n[Done] ✓ Saved to: {output_path}")
    else:
        print(f"\n[Done] Output JSON:\n")
        print(output_str)

    return house_json


# ─────────────────────────────────────────────────────────────────────────────
# CLI
# ─────────────────────────────────────────────────────────────────────────────

if __name__ == "__main__":
    parser = argparse.ArgumentParser(
        description="Ingest a floorplan image and output structured house JSON"
    )
    parser.add_argument("--image",     required=True,  help="Path to floorplan image")
    parser.add_argument("--sqft",      required=True,  type=float, help="Total square footage")
    parser.add_argument("--id",        default="H001", help="House ID (default: H001)")
    parser.add_argument("--bedrooms",  default=0,      type=int)
    parser.add_argument("--bathrooms", default=0,      type=int)
    parser.add_argument("--garage",    default=0,      type=int)
    parser.add_argument("--output",    default=None,   help="Output JSON file path")
    parser.add_argument("--api-key",   default=None,   help="Google Gemini API key (or set GEMINI_API_KEY env var)")

    args = parser.parse_args()

    try:
        run_pipeline(
            image_path=args.image,
            total_sqft=args.sqft,
            house_id=args.id,
            bedrooms=args.bedrooms,
            bathrooms=args.bathrooms,
            garage=args.garage,
            output_path=args.output,
            api_key=args.api_key or os.environ.get("GEMINI_API_KEY"),
        )
    except Exception as e:
        print(f"\n✗ Pipeline failed: {e}")
        sys.exit(1)
