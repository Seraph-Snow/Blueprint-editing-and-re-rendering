# Floorplan Ingestion Pipeline

Converts a floorplan image → structured JSON with room coordinates in feet,
ready for 3D rendering with Three.js.

```
floorplan.png  →  Claude Vision API  →  percentage coords
               →  scale to feet      →  validated JSON
               →  x,z,width,depth    →  ready for 3D render
```

---

## Setup

### 1. Install Python dependencies
```bash
cd backend
pip install Pillow
# No extra packages needed — Gemini calls use Python's built-in urllib
```

### 2. Get your free Gemini API key
1. Go to **https://aistudio.google.com**
2. Click **"Get API Key"** → Create API key
3. Free tier: **1,500 requests/day**, **15 RPM** — no credit card needed

### 3. Set your API key
```bash
# Mac/Linux
export GEMINI_API_KEY=AIza...your-key-here

# Windows
set GEMINI_API_KEY=AIza...your-key-here
```

### 4. Install frontend dependencies
```bash
cd frontend
npm install
```

---

## Usage

### Option A — Browser UI (Recommended)

```bash
cd frontend
npm run dev
# Open http://localhost:5173
```

The UI lets you:
- Upload any floorplan image
- Enter house metadata (sqft, bedrooms, etc.)
- Watch the pipeline run step by step
- See the 2D floorplan rendered from extracted coordinates
- View room data in a table
- Download the final JSON

### Option B — Command Line

```bash
cd backend

# Single house
python ingest.py \
  --image ../samples/my_floorplan.png \
  --sqft 1842 \
  --id H001 \
  --bedrooms 3 \
  --bathrooms 2 \
  --garage 1 \
  --output ../output/H001.json

# Or set env var instead of --api-key flag:
# export GEMINI_API_KEY=AIza...

# Batch (multiple houses from manifest)
python batch_ingest.py \
  --manifest ../manifest.csv \
  --output-dir ../output
```

---

## Output JSON Format

```json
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
```

---

## Coordinate System

```
Top-down view:

Z (depth / front-back)
^
|  [Bedroom 1] [Bedroom 2]
|  [Living Rm] [Kitchen  ]
|  [Garage   ] [Bathroom ]
+-------------------------> X (width / left-right)

Y = vertical (floor 1 = 0ft, floor 2 = 9ft, floor 3 = 18ft)
```

- `x, z` = bottom-left corner of room
- `width` = room size along X axis (left-right)
- `depth` = room size along Z axis (front-back)
- `height` = room height along Y axis (floor to ceiling)
- All values in **feet**

### To convert to Three.js units:
```javascript
const SCALE = 0.3  // 1 foot = 0.3 Three.js units

mesh.position.set(
  (room.x + room.width / 2) * SCALE,   // center X
  (floor.floor_y_offset + room.height / 2) * SCALE,  // center Y
  (room.z + room.depth / 2) * SCALE    // center Z
)
```

---

## Pipeline Steps

| Step | Input | Output |
|------|-------|--------|
| 1. Encode | Image file | base64 string |
| 2. Analyze | base64 + prompt | {floors: [{rooms: [{x_pct, z_pct, w_pct, d_pct}]}]} |
| 3. Scale | pct coords + sqft + aspect ratio | {x, z, width, depth} in feet |
| 4. Validate | feet coords | overlap check + area verification |
| 5. Assemble | validated rooms | complete house JSON |

---

## Accuracy Notes

The pipeline derives real-world dimensions by combining:
- **Known sqft** (from listing data)
- **Image aspect ratio** (from pixel dimensions)

Formula:
```
house_width_ft = sqrt(sqft × aspect_ratio)
house_depth_ft = sqrt(sqft / aspect_ratio)
```

Typical accuracy: **75-90%** for clean architectural drawings.
Errors increase with:
- Irregular/non-rectangular house shapes
- Decorative elements in the image
- Low resolution images

---

## Files

```
floorplan-pipeline/
├── backend/
│   ├── ingest.py         ← Main pipeline (single house)
│   ├── batch_ingest.py   ← Batch processing (multiple houses)
│   └── layout_engine.py  ← Auto-layout algorithm (for AI modifications)
├── frontend/
│   ├── src/
│   │   ├── App.jsx       ← Main UI
│   │   └── main.jsx      ← React entry point
│   ├── index.html
│   ├── package.json
│   └── vite.config.js
├── manifest.csv          ← Example batch manifest
└── README.md
```

---

## Next Steps

After this pipeline works:
1. **3D Renderer** — Feed the JSON into Three.js to render rooms as boxes
2. **Database** — Store house JSONs in SQLite with FastAPI
3. **AI Modifier** — Claude API modifies the JSON on natural language commands
4. **Auto-repack** — `layout_engine.py` reassigns coordinates after AI changes
