import { useState, useRef, useCallback } from "react";
import Viewer3D from "./Viewer3D.jsx";

// ── Room Colors ───────────────────────────────────────────────────────────────
const ROOM_COLORS = {
  living_room:     { bg: "#1a3a2a", border: "#2d6a4f", label: "#74c69d" },
  kitchen:         { bg: "#3a2a0a", border: "#8b5e0a", label: "#ffd166" },
  bedroom:         { bg: "#1a1a3a", border: "#2d2d8b", label: "#74b4d4" },
  master_bedroom:  { bg: "#2a1a3a", border: "#5a2d8b", label: "#c49bd4" },
  bathroom:        { bg: "#0a2a3a", border: "#0a6a8b", label: "#64c4e4" },
  master_bathroom: { bg: "#0a1a3a", border: "#0a3a8b", label: "#74a4e4" },
  dining_room:     { bg: "#3a1a0a", border: "#8b3a0a", label: "#e4843a" },
  garage:          { bg: "#1e1e1e", border: "#444",    label: "#999"    },
  hallway:         { bg: "#151515", border: "#333",    label: "#666"    },
  office:          { bg: "#1a2a1a", border: "#2d5a2d", label: "#74c474" },
  other:           { bg: "#1a1a1a", border: "#3a3a3a", label: "#888"    },
};
const DEFAULT_COLOR = { bg: "#1a1a1a", border: "#3a3a3a", label: "#888" };
function getColor(type) { return ROOM_COLORS[type] || DEFAULT_COLOR; }

// ── Floorplan Canvas (2D SVG) ─────────────────────────────────────────────────
function FloorplanCanvas({ house, selectedFloor }) {
  if (!house) return null;
  const floor = house.floors.find(f => f.floor_number === selectedFloor);
  if (!floor || !floor.rooms.length) return null;

  const PAD = 40, CANVAS_W = 680, CANVAS_H = 480;
  const maxX = house.house_width_ft;
  const maxZ = house.house_depth_ft;
  const scaleX = (CANVAS_W - PAD * 2) / maxX;
  const scaleZ = (CANVAS_H - PAD * 2) / maxZ;
  const toSvgX = (x) => PAD + x * scaleX;
  const toSvgZ = (z) => PAD + z * scaleZ;

  return (
    <div style={{ background: "#0a0a0a", borderRadius: 12, padding: 16, border: "1px solid #222" }}>
      <svg width={CANVAS_W} height={CANVAS_H} style={{ display: "block" }}>
        {Array.from({ length: Math.ceil(maxX / 10) + 1 }, (_, i) => i * 10).map(x => (
          <line key={`gx${x}`} x1={toSvgX(x)} y1={PAD} x2={toSvgX(x)} y2={CANVAS_H - PAD} stroke="#1a1a1a" strokeWidth="1" />
        ))}
        {Array.from({ length: Math.ceil(maxZ / 10) + 1 }, (_, i) => i * 10).map(z => (
          <line key={`gz${z}`} x1={PAD} y1={toSvgZ(z)} x2={CANVAS_W - PAD} y2={toSvgZ(z)} stroke="#1a1a1a" strokeWidth="1" />
        ))}
        <rect x={PAD} y={PAD} width={CANVAS_W - PAD * 2} height={CANVAS_H - PAD * 2}
          fill="none" stroke="#333" strokeWidth="2" strokeDasharray="6 4" />
        {floor.rooms.map((room, i) => {
          const col = getColor(room.type);
          const rx = toSvgX(room.x), rz = toSvgZ(room.z);
          const rw = room.width * scaleX, rd = room.depth * scaleZ;
          const cx = rx + rw / 2, cz = rz + rd / 2;
          return (
            <g key={i}>
              <rect x={rx} y={rz} width={rw} height={rd} fill={col.bg} stroke={col.border} strokeWidth="1.5" rx="2" />
              <text x={cx} y={cz - 6} textAnchor="middle" fill={col.label} fontSize="11" fontFamily="monospace" fontWeight="600">{room.name}</text>
              <text x={cx} y={cz + 8} textAnchor="middle" fill={col.label} fontSize="9" fontFamily="monospace" opacity="0.7">{room.width.toFixed(0)}×{room.depth.toFixed(0)} ft</text>
              <text x={cx} y={cz + 20} textAnchor="middle" fill={col.label} fontSize="8" fontFamily="monospace" opacity="0.5">{(room.area_sqft ?? room.width * room.depth).toFixed(0)} sqft</text>
            </g>
          );
        })}
        <text x={CANVAS_W / 2} y={CANVAS_H - 8} textAnchor="middle" fill="#444" fontSize="10" fontFamily="monospace">← X axis ({maxX.toFixed(0)} ft) →</text>
        <text x={12} y={CANVAS_H / 2} textAnchor="middle" fill="#444" fontSize="10" fontFamily="monospace" transform={`rotate(-90, 12, ${CANVAS_H / 2})`}>← Z axis ({maxZ.toFixed(0)} ft) →</text>
      </svg>
    </div>
  );
}

// ── Room Table ────────────────────────────────────────────────────────────────
function RoomTable({ house, selectedFloor }) {
  if (!house) return null;
  const floor = house.floors.find(f => f.floor_number === selectedFloor);
  if (!floor) return null;
  return (
    <div style={{ overflowX: "auto" }}>
      <table style={{ width: "100%", borderCollapse: "collapse", fontFamily: "monospace", fontSize: 12 }}>
        <thead>
          <tr style={{ borderBottom: "1px solid #333" }}>
            {["Room", "Type", "X (ft)", "Z (ft)", "W (ft)", "D (ft)", "H (ft)", "Area"].map(h => (
              <th key={h} style={{ padding: "8px 12px", color: "#555", textAlign: "left", fontWeight: 600, fontSize: 10 }}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {floor.rooms.map((room, i) => {
            const col = getColor(room.type);
            return (
              <tr key={i} style={{ borderBottom: "1px solid #1a1a1a" }}>
                <td style={{ padding: "7px 12px", color: col.label, fontWeight: 600 }}>{room.name}</td>
                <td style={{ padding: "7px 12px", color: "#555", fontSize: 10 }}>{room.type}</td>
                <td style={{ padding: "7px 12px", color: "#888" }}>{room.x.toFixed(1)}</td>
                <td style={{ padding: "7px 12px", color: "#888" }}>{room.z.toFixed(1)}</td>
                <td style={{ padding: "7px 12px", color: "#888" }}>{room.width.toFixed(1)}</td>
                <td style={{ padding: "7px 12px", color: "#888" }}>{room.depth.toFixed(1)}</td>
                <td style={{ padding: "7px 12px", color: "#888" }}>{room.height}</td>
                <td style={{ padding: "7px 12px", color: "#666" }}>{(room.area_sqft ?? room.width * room.depth).toFixed(0)} sqft</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

// ── Pipeline Step Card ────────────────────────────────────────────────────────
function StepCard({ number, title, status, detail }) {
  const statusColor = { idle: "#333", running: "#f4c542", done: "#2d6a4f", error: "#8b2d2d" }[status];
  const statusLabel = { idle: "WAITING", running: "PROCESSING...", done: "COMPLETE", error: "ERROR" }[status];
  return (
    <div style={{ background: "#0d0d0d", border: `1px solid ${statusColor}`, borderRadius: 10, padding: "16px 20px", marginBottom: 12, transition: "border-color 0.3s" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
        <div style={{ width: 28, height: 28, borderRadius: "50%", background: statusColor + "22", border: `1px solid ${statusColor}`, display: "flex", alignItems: "center", justifyContent: "center", fontFamily: "monospace", fontSize: 12, color: statusColor, flexShrink: 0 }}>
          {status === "done" ? "✓" : status === "error" ? "✗" : number}
        </div>
        <div style={{ flex: 1 }}>
          <div style={{ fontFamily: "monospace", fontSize: 13, color: "#ccc", fontWeight: 600 }}>{title}</div>
          {detail && <div style={{ fontFamily: "monospace", fontSize: 10, color: "#555", marginTop: 2 }}>{detail}</div>}
        </div>
        <div style={{ fontFamily: "monospace", fontSize: 9, color: statusColor, letterSpacing: "0.1em", padding: "2px 8px", background: statusColor + "11", borderRadius: 4 }}>
          {statusLabel}
        </div>
      </div>
    </div>
  );
}

// ── Main App ──────────────────────────────────────────────────────────────────
export default function App() {

  // ALL hooks must be declared before any conditional returns
  const [page,          setPage]          = useState("ingest");
  const [apiKey,        setApiKey]        = useState("");
  const [imageFile,     setImageFile]     = useState(null);
  const [imagePreview,  setImagePreview]  = useState(null);
  const [sqft,          setSqft]          = useState("");
  const [houseId,       setHouseId]       = useState("H001");
  const [bedrooms,      setBedrooms]      = useState("");
  const [bathrooms,     setBathrooms]     = useState("");
  const [garage,        setGarage]        = useState("0");
  const [steps,         setSteps]         = useState({ encode: "idle", analyze: "idle", convert: "idle", validate: "idle", output: "idle" });
  const [pipelineLog,   setPipelineLog]   = useState([]);
  const [resultJson,    setResultJson]    = useState(null);
  const [selectedFloor, setSelectedFloor] = useState(1);
  const [activeTab,     setActiveTab]     = useState("canvas");
  const [validation,    setValidation]    = useState(null);
  const [isRunning,     setIsRunning]     = useState(false);

  const fileInputRef = useRef(null);

  const log = useCallback((msg, type = "info") => {
    const colors = { info: "#888", success: "#2d6a4f", warn: "#f4c542", error: "#c0392b" };
    setPipelineLog(prev => [...prev, { msg, color: colors[type], ts: new Date().toLocaleTimeString() }]);
  }, []);

  const setStep = useCallback((step, status) => {
    setSteps(prev => ({ ...prev, [step]: status }));
  }, []);

  const toBase64 = (file) => new Promise((res, rej) => {
    const reader = new FileReader();
    reader.onload  = () => res(reader.result.split(",")[1]);
    reader.onerror = () => rej(new Error("Failed to read file"));
    reader.readAsDataURL(file);
  });

  const handleImageChange = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    setImageFile(file);
    setImagePreview(URL.createObjectURL(file));
    log(`Image loaded: ${file.name} (${(file.size / 1024).toFixed(0)}KB)`);
  };

  const downloadJson = () => {
    if (!resultJson) return;
    const blob = new Blob([JSON.stringify(resultJson, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${resultJson.house_id}.json`;
    a.click();
  };

  const runPipeline = async () => {
    if (!apiKey)    return alert("Please enter your Gemini API key.\nGet a free one at: aistudio.google.com");
    if (!imageFile) return alert("Please upload a floorplan image");
    if (!sqft)      return alert("Please enter the square footage");

    setIsRunning(true);
    setPipelineLog([]);
    setResultJson(null);
    setValidation(null);
    setSteps({ encode: "idle", analyze: "idle", convert: "idle", validate: "idle", output: "idle" });

    try {
      // Step 1: Encode
      setStep("encode", "running");
      log("Encoding image to base64...");
      const b64 = await toBase64(imageFile);
      const mediaType = imageFile.type === "image/png" ? "image/png" : "image/jpeg";
      log(`✓ Encoded: ${(b64.length / 1024).toFixed(0)}KB base64`, "success");
      setStep("encode", "done");

      // Step 2: Gemini Vision
      setStep("analyze", "running");
      log("Sending to Gemini Vision API (gemini-2.5-flash)...");

      const systemPrompt = `You are an expert architectural floorplan analyzer.
Return ONLY valid JSON — no markdown, no explanation, no backticks.
Schema:
{
  "floors": [
    {
      "floor_number": 1,
      "rooms": [
        { "name": "Room Name", "x_pct": 0.0, "z_pct": 0.0, "w_pct": 0.35, "d_pct": 0.45, "type": "living_room" }
      ]
    }
  ],
  "notes": ""
}
COORDINATES: x_pct=distance from left (0-1), z_pct=distance from top (0-1),
w_pct=room width fraction of total image width, d_pct=room depth fraction of total image height.
All values must be between 0.0 and 1.0. Always write decimals with leading zero: 0.5 not .5
ROOM TYPES: living_room, kitchen, bedroom, master_bedroom, bathroom, master_bathroom,
dining_room, garage, hallway, laundry, office, closet, staircase, balcony, utility, storage, other.
Return ONLY the JSON object.`;

      const geminiPayload = {
        system_instruction: { parts: [{ text: systemPrompt }] },
        contents: [{
          parts: [
            { inline_data: { mime_type: mediaType, data: b64 } },
            { text: "Analyze this floorplan. Return ONLY a JSON object. All decimal numbers must have a leading zero (0.5 not .5)." }
          ]
        }],
        generationConfig: {
          temperature: 0.0,
          maxOutputTokens: 16000,
          responseMimeType: "application/json",
        }
      };

      const geminiUrl = `/gemini/gemini-2.5-flash:generateContent?key=${apiKey}`;
      const apiResponse = await fetch(geminiUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(geminiPayload),
      });

      if (!apiResponse.ok) {
        const err = await apiResponse.json();
        throw new Error(`Gemini API error: ${err.error?.message || apiResponse.statusText}`);
      }

      const apiData = await apiResponse.json();
      let rawText = apiData.candidates?.[0]?.content?.parts?.[0]?.text || "";
      if (!rawText) throw new Error("Gemini returned empty response.");

      rawText = rawText.trim();
      if (rawText.startsWith("```")) {
        rawText = rawText.split("```")[1];
        if (rawText.startsWith("json")) rawText = rawText.slice(4);
        rawText = rawText.trim();
      }
      if (rawText.endsWith("```")) rawText = rawText.slice(0, -3).trim();
      rawText = rawText.replace(/:\s*\.(\d)/g, ': 0.$1').replace(/,\s*}/g, '}').replace(/,\s*]/g, ']');

      const pctData = JSON.parse(rawText);
      const totalRooms = pctData.floors.reduce((sum, f) => sum + f.rooms.length, 0);
      log(`✓ Gemini found ${totalRooms} rooms across ${pctData.floors.length} floor(s)`, "success");
      setStep("analyze", "done");

      // Step 3: Convert to feet
      setStep("convert", "running");
      log("Converting percentages to feet...");
      const img = new Image();
      img.src = imagePreview;
      await new Promise(r => { img.onload = r; });
      const aspect = img.naturalWidth / img.naturalHeight;
      const totalSqft = parseFloat(sqft);
      const houseW = Math.sqrt(totalSqft * aspect);
      const houseD = Math.sqrt(totalSqft / aspect);
      log(`House dimensions: ${houseW.toFixed(1)}ft wide × ${houseD.toFixed(1)}ft deep`);

      const feetFloors = pctData.floors.map(floor => ({
        floor_number:   floor.floor_number,
        floor_y_offset: (floor.floor_number - 1) * 9,
        rooms: floor.rooms.map(room => {
          const wFt = room.w_pct * houseW;
          const dFt = room.d_pct * houseD;
          return {
            name:      room.name,
            type:      room.type || "other",
            x:         Math.round(room.x_pct * houseW * 100) / 100,
            z:         Math.round(room.z_pct * houseD * 100) / 100,
            width:     Math.round(wFt * 100) / 100,
            depth:     Math.round(dFt * 100) / 100,
            height:    9,
            area_sqft: Math.round(wFt * dFt * 10) / 10,
          };
        })
      }));
      log("✓ Converted all rooms to feet", "success");
      setStep("convert", "done");

      // Step 4: Validate
      setStep("validate", "running");
      log("Validating layout...");
      const allRooms = feetFloors.flatMap(f => f.rooms);
      const computedSqft = allRooms.reduce((s, r) => s + r.area_sqft, 0);
      const accuracy = (computedSqft / totalSqft) * 100;
      const diff = Math.abs(100 - accuracy);
      const warns = [], errors = [];
      allRooms.forEach(r => { if (r.width < 4 || r.depth < 4) warns.push(`'${r.name}' is very small: ${r.width.toFixed(1)}×${r.depth.toFixed(1)} ft`); });
      if (diff > 40) errors.push(`Area mismatch: ${computedSqft.toFixed(0)} vs ${totalSqft} sqft (${diff.toFixed(0)}% off)`);
      else if (diff > 20) warns.push(`Area mismatch: ${computedSqft.toFixed(0)} vs ${totalSqft} sqft (${diff.toFixed(0)}% off)`);
      warns.forEach(w => log(`⚠ ${w}`, "warn"));
      errors.forEach(e => log(`✗ ${e}`, "error"));
      const validResult = { valid: errors.length === 0, warnings: warns, errors, computed_sqft: Math.round(computedSqft * 10) / 10, sqft_accuracy_pct: Math.round(accuracy * 10) / 10 };
      setValidation(validResult);
      log(`Area check: ${computedSqft.toFixed(0)} computed / ${totalSqft} stated = ${accuracy.toFixed(1)}%`, diff < 20 ? "success" : diff < 40 ? "warn" : "error");
      setStep("validate", validResult.valid ? "done" : "error");

      // Step 5: Assemble
      setStep("output", "running");
      log("Assembling final house JSON...");
      const houseJson = {
        house_id:       houseId || "H001",
        sqft:           totalSqft,
        bedrooms:       parseInt(bedrooms) || 0,
        bathrooms:      parseInt(bathrooms) || 0,
        garage:         parseInt(garage) || 0,
        house_width_ft: Math.round(houseW * 100) / 100,
        house_depth_ft: Math.round(houseD * 100) / 100,
        floors:         feetFloors,
        ingestion: {
          source_image:      imageFile.name,
          computed_sqft:     validResult.computed_sqft,
          sqft_accuracy_pct: validResult.sqft_accuracy_pct,
          warnings:          validResult.warnings,
          errors:            validResult.errors,
        }
      };
      setResultJson(houseJson);
      setSelectedFloor(1);
      setStep("output", "done");
      log(`✓ Pipeline complete! ${totalRooms} rooms extracted.`, "success");

    } catch (err) {
      log(`Pipeline error: ${err.message}`, "error");
    } finally {
      setIsRunning(false);
    }
  };

  // ── Conditional render — AFTER all hooks ──────────────────────────────────
  if (page === "viewer" && resultJson) {
    return (
      <Viewer3D
        house={resultJson}
        apiKey={apiKey}
        onBack={() => setPage("ingest")}
      />
    );
  }

  // ── Ingestion Page ────────────────────────────────────────────────────────
  const inputStyle = {
    background: "#0d0d0d", border: "1px solid #2a2a2a", borderRadius: 6,
    padding: "8px 12px", color: "#ccc", fontFamily: "monospace", fontSize: 12,
    width: "100%", outline: "none", boxSizing: "border-box",
  };
  const labelStyle = {
    fontFamily: "monospace", fontSize: 10, color: "#555",
    letterSpacing: "0.08em", display: "block", marginBottom: 4,
  };

  return (
    <div style={{ background: "#080808", minHeight: "100vh", color: "#ccc", fontFamily: "monospace" }}>

      {/* Header */}
      <div style={{ borderBottom: "1px solid #1a1a1a", padding: "20px 32px", display: "flex", alignItems: "center", gap: 16 }}>
        <div style={{ width: 36, height: 36, background: "#1a2a1a", border: "1px solid #2d6a4f", borderRadius: 8, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 16 }}>⌂</div>
        <div>
          <div style={{ fontSize: 14, color: "#ccc", fontWeight: 700, letterSpacing: "0.1em" }}>FLOORPLAN INGESTION PIPELINE</div>
          <div style={{ fontSize: 10, color: "#444", marginTop: 2 }}>image → gemini vision → coordinates → validated JSON</div>
        </div>
      </div>

      <div style={{ display: "flex", minHeight: "calc(100vh - 77px)" }}>

        {/* Left Panel — Config */}
        <div style={{ width: 320, borderRight: "1px solid #1a1a1a", padding: 24, overflowY: "auto", flexShrink: 0 }}>

          <div style={{ marginBottom: 20 }}>
            <label style={labelStyle}>GEMINI API KEY</label>
            <input type="password" value={apiKey} onChange={e => setApiKey(e.target.value)} placeholder="AIza..." style={inputStyle} />
            <div style={{ fontSize: 9, color: "#333", marginTop: 4 }}>Free key → aistudio.google.com</div>
          </div>

          <div style={{ marginBottom: 20 }}>
            <label style={labelStyle}>FLOORPLAN IMAGE</label>
            <div onClick={() => fileInputRef.current?.click()} style={{ border: "1px dashed #2a2a2a", borderRadius: 8, padding: 16, cursor: "pointer", textAlign: "center", background: "#0a0a0a", minHeight: 80, display: "flex", alignItems: "center", justifyContent: "center", flexDirection: "column", gap: 8 }}>
              {imagePreview
                ? <img src={imagePreview} alt="floorplan" style={{ maxWidth: "100%", maxHeight: 150, borderRadius: 4 }} />
                : <><div style={{ fontSize: 24, opacity: 0.3 }}>⊞</div><div style={{ fontSize: 10, color: "#444" }}>Click to upload JPG / PNG</div></>
              }
            </div>
            <input ref={fileInputRef} type="file" accept="image/jpeg,image/png,image/webp" onChange={handleImageChange} style={{ display: "none" }} />
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginBottom: 20 }}>
            <div><label style={labelStyle}>HOUSE ID</label><input value={houseId} onChange={e => setHouseId(e.target.value)} style={inputStyle} /></div>
            <div><label style={labelStyle}>SQFT *</label><input value={sqft} onChange={e => setSqft(e.target.value)} placeholder="1842" style={inputStyle} /></div>
            <div><label style={labelStyle}>BEDROOMS</label><input value={bedrooms} onChange={e => setBedrooms(e.target.value)} placeholder="3" style={inputStyle} /></div>
            <div><label style={labelStyle}>BATHROOMS</label><input value={bathrooms} onChange={e => setBathrooms(e.target.value)} placeholder="2" style={inputStyle} /></div>
            <div><label style={labelStyle}>GARAGE</label><input value={garage} onChange={e => setGarage(e.target.value)} placeholder="0" style={inputStyle} /></div>
          </div>

          <button onClick={runPipeline} disabled={isRunning} style={{ width: "100%", padding: "12px 0", background: isRunning ? "#111" : "#1a3a1a", border: `1px solid ${isRunning ? "#2a2a2a" : "#2d6a4f"}`, borderRadius: 8, color: isRunning ? "#444" : "#74c69d", fontFamily: "monospace", fontSize: 12, fontWeight: 700, letterSpacing: "0.1em", cursor: isRunning ? "not-allowed" : "pointer", transition: "all 0.2s" }}>
            {isRunning ? "⟳  PROCESSING..." : "▶  RUN PIPELINE"}
          </button>

          {validation && (
            <div style={{ marginTop: 16, padding: "12px 16px", borderRadius: 8, background: validation.valid ? "#0a1a0a" : "#1a0a0a", border: `1px solid ${validation.valid ? "#2d6a4f" : "#8b2d2d"}` }}>
              <div style={{ fontSize: 11, fontWeight: 700, color: validation.valid ? "#74c69d" : "#e07070", marginBottom: 6 }}>
                {validation.valid ? "✓ VALIDATION PASSED" : "⚠ VALIDATION ISSUES"}
              </div>
              <div style={{ fontSize: 10, color: "#555" }}>{validation.computed_sqft} sqft computed · {validation.sqft_accuracy_pct}% accuracy</div>
              {validation.warnings.map((w, i) => <div key={i} style={{ fontSize: 10, color: "#b8860b", marginTop: 4 }}>⚠ {w}</div>)}
              {validation.errors.map((e, i)   => <div key={i} style={{ fontSize: 10, color: "#e07070", marginTop: 4 }}>✗ {e}</div>)}
            </div>
          )}
        </div>

        {/* Middle Panel — Steps + Log */}
        <div style={{ width: 320, borderRight: "1px solid #1a1a1a", padding: 24, overflowY: "auto", flexShrink: 0 }}>
          <div style={{ fontSize: 10, color: "#444", letterSpacing: "0.1em", marginBottom: 16 }}>PIPELINE STEPS</div>
          <StepCard number="1" title="Encode Image"    status={steps.encode}   detail="image file → base64 string" />
          <StepCard number="2" title="Gemini Vision"   status={steps.analyze}  detail="base64 → percentage coordinates" />
          <StepCard number="3" title="Scale to Feet"   status={steps.convert}  detail="percentages × house dimensions" />
          <StepCard number="4" title="Validate Layout" status={steps.validate} detail="overlap check + area verification" />
          <StepCard number="5" title="Assemble JSON"   status={steps.output}   detail="final house JSON ready for 3D render" />

          <div style={{ marginTop: 20 }}>
            <div style={{ fontSize: 10, color: "#444", letterSpacing: "0.1em", marginBottom: 8 }}>PIPELINE LOG</div>
            <div style={{ background: "#050505", border: "1px solid #1a1a1a", borderRadius: 8, padding: 12, maxHeight: 280, overflowY: "auto", fontFamily: "monospace", fontSize: 10 }}>
              {pipelineLog.length === 0
                ? <div style={{ color: "#333" }}>Awaiting pipeline run...</div>
                : pipelineLog.map((entry, i) => (
                    <div key={i} style={{ color: entry.color, marginBottom: 3 }}>
                      <span style={{ color: "#333" }}>[{entry.ts}]</span> {entry.msg}
                    </div>
                  ))
              }
            </div>
          </div>
        </div>

        {/* Right Panel — Output */}
        <div style={{ flex: 1, padding: 24, overflowY: "auto" }}>
          {!resultJson ? (
            <div style={{ height: "100%", display: "flex", alignItems: "center", justifyContent: "center", flexDirection: "column", gap: 12 }}>
              <div style={{ fontSize: 40, opacity: 0.1 }}>⌂</div>
              <div style={{ fontSize: 11, color: "#333" }}>Upload a floorplan and run the pipeline to see results</div>
            </div>
          ) : (
            <>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 20 }}>
                <div>
                  <div style={{ fontSize: 13, color: "#ccc", fontWeight: 700 }}>{resultJson.house_id} — {resultJson.sqft.toLocaleString()} sqft</div>
                  <div style={{ fontSize: 10, color: "#444", marginTop: 2 }}>
                    {resultJson.house_width_ft}ft × {resultJson.house_depth_ft}ft · {resultJson.floors.reduce((s, f) => s + f.rooms.length, 0)} rooms · {resultJson.floors.length} floor(s)
                  </div>
                </div>
                <div style={{ display: "flex", gap: 8 }}>
                  <button onClick={downloadJson} style={{ padding: "8px 16px", background: "#0a1a0a", border: "1px solid #2d6a4f", borderRadius: 6, color: "#74c69d", fontFamily: "monospace", fontSize: 11, cursor: "pointer" }}>
                    ↓ Download JSON
                  </button>
                  <button onClick={() => setPage("viewer")} style={{ padding: "8px 16px", background: "#1a1a3a", border: "1px solid #2d2d8b", borderRadius: 6, color: "#74b4d4", fontFamily: "monospace", fontSize: 11, cursor: "pointer", fontWeight: 700 }}>
                    ⬡ View in 3D
                  </button>
                </div>
              </div>

              {resultJson.floors.length > 1 && (
                <div style={{ display: "flex", gap: 8, marginBottom: 16 }}>
                  {resultJson.floors.map(f => (
                    <button key={f.floor_number} onClick={() => setSelectedFloor(f.floor_number)} style={{ padding: "6px 14px", background: selectedFloor === f.floor_number ? "#1a3a1a" : "#0d0d0d", border: `1px solid ${selectedFloor === f.floor_number ? "#2d6a4f" : "#222"}`, borderRadius: 6, color: selectedFloor === f.floor_number ? "#74c69d" : "#555", fontFamily: "monospace", fontSize: 11, cursor: "pointer" }}>
                      Floor {f.floor_number}
                    </button>
                  ))}
                </div>
              )}

              <div style={{ display: "flex", gap: 4, marginBottom: 16, borderBottom: "1px solid #1a1a1a" }}>
                {[["canvas", "⊞ Floor Plan"], ["table", "≡ Room Data"], ["json", "{ } JSON"]].map(([id, label]) => (
                  <button key={id} onClick={() => setActiveTab(id)} style={{ padding: "8px 16px", background: "none", border: "none", borderBottom: `2px solid ${activeTab === id ? "#2d6a4f" : "transparent"}`, color: activeTab === id ? "#74c69d" : "#444", fontFamily: "monospace", fontSize: 11, cursor: "pointer", transition: "all 0.2s" }}>
                    {label}
                  </button>
                ))}
              </div>

              {activeTab === "canvas" && <FloorplanCanvas house={resultJson} selectedFloor={selectedFloor} />}
              {activeTab === "table"  && <div style={{ background: "#0a0a0a", borderRadius: 12, border: "1px solid #1a1a1a" }}><RoomTable house={resultJson} selectedFloor={selectedFloor} /></div>}
              {activeTab === "json"   && <pre style={{ background: "#050505", border: "1px solid #1a1a1a", borderRadius: 12, padding: 20, fontSize: 11, color: "#74c69d", overflowX: "auto", margin: 0, lineHeight: 1.6 }}>{JSON.stringify(resultJson, null, 2)}</pre>}
            </>
          )}
        </div>
      </div>
    </div>
  );
}