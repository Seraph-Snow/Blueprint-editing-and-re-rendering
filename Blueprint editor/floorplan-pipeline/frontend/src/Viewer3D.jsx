import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";

// ── Constants ─────────────────────────────────────────────────────────────────
const SCALE       = 0.3;   // 1 foot = 0.3 Three.js units
const WALL_H_MULT = 1;     // wall height multiplier
const WALL_THICK  = 0.15;  // wall thickness in Three.js units

const ROOM_COLORS = {
  living_room:     0x2d6a4f,
  kitchen:         0x8b5e0a,
  bedroom:         0x2d4a8b,
  master_bedroom:  0x5a2d8b,
  bathroom:        0x0a6a8b,
  master_bathroom: 0x0a3a8b,
  dining_room:     0x8b3a0a,
  garage:          0x444444,
  hallway:         0x333333,
  office:          0x2d5a2d,
  closet:          0x5a4a2d,
  laundry:         0x2d5a5a,
  washroom:        0x0a5a6a,
  other:           0x3a3a3a,
};

function getRoomColor(type) {
  return ROOM_COLORS[type?.toLowerCase()] ?? ROOM_COLORS.other;
}

// ── Build Three.js scene from house JSON ──────────────────────────────────────
function buildScene(scene, house) {
  // Clear existing meshes (keep lights/camera)
  const toRemove = [];
  scene.traverse(obj => {
    if (obj.isMesh || obj.isLineSegments) toRemove.push(obj);
  });
  toRemove.forEach(obj => {
    scene.remove(obj);
    obj.geometry?.dispose();
    obj.material?.dispose();
  });

  const ft = (v) => v * SCALE;

  house.floors.forEach(floor => {
    const yBase = ft(floor.floor_y_offset ?? 0);

    floor.rooms.forEach(room => {
      const x  = ft(room.x);
      const z  = ft(room.z);
      const rw = ft(room.width);
      const rd = ft(room.depth);
      const rh = ft(room.height ?? 9) * WALL_H_MULT;
      const cx = x + rw / 2;
      const cz = z + rd / 2;
      const cy = yBase + rh / 2;

      const color = getRoomColor(room.type);

      // ── Floor slab ──
      const floorGeo = new THREE.BoxGeometry(rw, 0.05, rd);
      const floorMat = new THREE.MeshLambertMaterial({ color, transparent: true, opacity: 0.85 });
      const floorMesh = new THREE.Mesh(floorGeo, floorMat);
      floorMesh.position.set(cx, yBase + 0.025, cz);
      floorMesh.userData = { roomName: room.name, roomType: room.type, isFloor: true };
      floorMesh.receiveShadow = true;
      scene.add(floorMesh);

      // ── 4 Walls ──
      const wallMat = new THREE.MeshLambertMaterial({ color, transparent: true, opacity: 0.45 });

      const walls = [
        // [width, height, depth, px, py, pz]
        [rw, rh, WALL_THICK, cx,       cy, z],            // North
        [rw, rh, WALL_THICK, cx,       cy, z + rd],       // South
        [WALL_THICK, rh, rd, x,        cy, cz],           // West
        [WALL_THICK, rh, rd, x + rw,   cy, cz],           // East
      ];

      walls.forEach(([w, h, d, px, py, pz]) => {
        const geo  = new THREE.BoxGeometry(w, h, d);
        const mesh = new THREE.Mesh(geo, wallMat.clone());
        mesh.position.set(px, yBase + h / 2, pz);
        mesh.castShadow    = true;
        mesh.receiveShadow = true;
        mesh.userData = { roomName: room.name, roomType: room.type, isWall: true };
        scene.add(mesh);
      });

      // ── Ceiling (subtle) ──
      const ceilGeo  = new THREE.BoxGeometry(rw, 0.04, rd);
      const ceilMat  = new THREE.MeshLambertMaterial({ color: 0x1a1a1a, transparent: true, opacity: 0.6 });
      const ceilMesh = new THREE.Mesh(ceilGeo, ceilMat);
      ceilMesh.position.set(cx, yBase + rh, cz);
      scene.add(ceilMesh);

      // ── Wireframe outline ──
      const edgesGeo  = new THREE.EdgesGeometry(new THREE.BoxGeometry(rw, rh, rd));
      const edgesMat  = new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.12 });
      const wireframe = new THREE.LineSegments(edgesGeo, edgesMat);
      wireframe.position.set(cx, yBase + rh / 2, cz);
      scene.add(wireframe);
    });
  });
}

// ── Camera reset ──────────────────────────────────────────────────────────────
function resetCamera(camera, controls, house) {
  const w = ft(house.house_width_ft ?? 50);
  const d = ft(house.house_depth_ft ?? 40);
  const maxDim = Math.max(w, d);
  camera.position.set(w / 2, maxDim * 1.1, d + maxDim * 0.8);
  controls.target.set(w / 2, 0, d / 2);
  controls.update();
}
function ft(v) { return v * SCALE; }

// ── Room label overlay ─────────────────────────────────────────────────────────
function RoomLabels({ house, camera, renderer }) {
  // We skip SVG overlay for now and just use the info panel on hover
  return null;
}

// ── AI Modification Panel ─────────────────────────────────────────────────────
function AIPanel({ house, apiKey, onUpdate }) {
  const [prompt,    setPrompt]    = useState("");
  const [loading,   setLoading]   = useState(false);
  const [history,   setHistory]   = useState([]);

  const suggestions = [
    "Make the kitchen bigger",
    "Add a balcony to the master bedroom",
    "Merge the dining area and family room",
    "Add a garage",
    "Make all bedrooms larger",
  ];

  const runModification = async (instruction) => {
    if (!instruction.trim()) return;
    if (!apiKey) { alert("No API key — go back to ingestion page and run pipeline first"); return; }

    setLoading(true);
    setHistory(h => [...h, { role: "user", text: instruction }]);

    const systemPrompt = `You are a house layout editor.
You will receive a house layout JSON and a modification instruction.
Return ONLY the modified JSON — same exact schema, no explanation, no markdown.

RULES:
- Keep all existing fields (house_id, sqft, bedrooms, bathrooms, garage, house_width_ft, house_depth_ft, ingestion)
- Only modify the floors/rooms arrays as instructed
- All coordinates (x, z, width, depth) are in FEET
- Rooms must not overlap — adjust neighboring rooms if needed
- width = left-right dimension, depth = front-back dimension
- height is always 9 (feet)
- Keep rooms within house_width_ft and house_depth_ft bounds
- If adding a room, place it logically adjacent to related rooms
- Return valid JSON only`;

    const payload = {
      system_instruction: { parts: [{ text: systemPrompt }] },
      contents: [{
        parts: [{
          text: `Instruction: ${instruction}\n\nCurrent layout JSON:\n${JSON.stringify(house, null, 2)}`
        }]
      }],
      generationConfig: {
        temperature: 0.2,
        maxOutputTokens: 16000,
        responseMimeType: "application/json",
      }
    };

    try {
      const url  = `/gemini/gemini-2.5-flash:generateContent?key=${apiKey}`;
      const resp = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (!resp.ok) {
        const err = await resp.json();
        throw new Error(err.error?.message || resp.statusText);
      }

      const data    = await resp.json();
      let rawText   = data.candidates?.[0]?.content?.parts?.[0]?.text || "";

      rawText = rawText.trim();
      if (rawText.startsWith("```")) {
        rawText = rawText.split("```")[1];
        if (rawText.startsWith("json")) rawText = rawText.slice(4);
        rawText = rawText.trim();
      }
      if (rawText.endsWith("```")) rawText = rawText.slice(0, -3).trim();

      const updated = JSON.parse(rawText);
      setHistory(h => [...h, { role: "ai", text: `✓ Applied: "${instruction}"` }]);
      onUpdate(updated);
      setPrompt("");
    } catch (e) {
      setHistory(h => [...h, { role: "error", text: `✗ ${e.message}` }]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%", gap: 12 }}>
      <div style={{ fontSize: 10, color: "#555", letterSpacing: "0.1em" }}>AI MODIFICATIONS</div>

      {/* Suggestions */}
      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        <div style={{ fontSize: 9, color: "#444" }}>QUICK EDITS</div>
        {suggestions.map((s, i) => (
          <button key={i} onClick={() => runModification(s)}
            disabled={loading}
            style={{
              background: "#0d0d0d", border: "1px solid #222",
              borderRadius: 6, padding: "7px 10px", color: "#666",
              fontFamily: "monospace", fontSize: 10, cursor: "pointer",
              textAlign: "left", transition: "all 0.15s",
            }}
            onMouseEnter={e => { e.target.style.borderColor = "#2d6a4f"; e.target.style.color = "#74c69d"; }}
            onMouseLeave={e => { e.target.style.borderColor = "#222";    e.target.style.color = "#666"; }}
          >
            {s}
          </button>
        ))}
      </div>

      {/* Custom input */}
      <div style={{ marginTop: "auto" }}>
        <div style={{ fontSize: 9, color: "#444", marginBottom: 6 }}>CUSTOM INSTRUCTION</div>
        <textarea
          value={prompt}
          onChange={e => setPrompt(e.target.value)}
          onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); runModification(prompt); }}}
          placeholder="Describe what to change..."
          rows={3}
          style={{
            width: "100%", background: "#0d0d0d", border: "1px solid #2a2a2a",
            borderRadius: 6, padding: "8px 10px", color: "#ccc",
            fontFamily: "monospace", fontSize: 11, resize: "none",
            outline: "none", boxSizing: "border-box",
          }}
        />
        <button onClick={() => runModification(prompt)} disabled={loading || !prompt.trim()}
          style={{
            width: "100%", marginTop: 6, padding: "9px 0",
            background: loading ? "#111" : "#1a3a1a",
            border: `1px solid ${loading ? "#222" : "#2d6a4f"}`,
            borderRadius: 6, color: loading ? "#444" : "#74c69d",
            fontFamily: "monospace", fontSize: 11, fontWeight: 700,
            cursor: loading ? "not-allowed" : "pointer", letterSpacing: "0.08em",
          }}>
          {loading ? "⟳  MODIFYING..." : "▶  APPLY CHANGE"}
        </button>
      </div>

      {/* History log */}
      {history.length > 0 && (
        <div style={{
          background: "#050505", border: "1px solid #1a1a1a",
          borderRadius: 6, padding: 10, maxHeight: 150, overflowY: "auto",
        }}>
          {history.map((h, i) => (
            <div key={i} style={{
              fontFamily: "monospace", fontSize: 10, marginBottom: 4,
              color: h.role === "user" ? "#888" : h.role === "error" ? "#e07070" : "#74c69d",
            }}>
              {h.role === "user" ? "▸ " : ""}{h.text}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ── Room Info Panel ───────────────────────────────────────────────────────────
function RoomInfo({ house }) {
  if (!house) return null;
  const allRooms = house.floors.flatMap(f =>
    f.rooms.map(r => ({ ...r, floor: f.floor_number }))
  );
  const totalArea = allRooms.reduce((s, r) => s + (r.area_sqft ?? r.width * r.depth), 0);

  return (
    <div style={{ overflowY: "auto", maxHeight: "100%" }}>
      <div style={{ fontSize: 10, color: "#555", letterSpacing: "0.1em", marginBottom: 12 }}>
        ROOM SUMMARY — {allRooms.length} ROOMS
      </div>
      {house.floors.map(floor => (
        <div key={floor.floor_number} style={{ marginBottom: 16 }}>
          <div style={{ fontSize: 9, color: "#444", marginBottom: 8, letterSpacing: "0.08em" }}>
            FLOOR {floor.floor_number}
          </div>
          {floor.rooms.map((room, i) => {
            const color = "#" + getRoomColor(room.type).toString(16).padStart(6, "0");
            const area  = room.area_sqft ?? Math.round(room.width * room.depth);
            return (
              <div key={i} style={{
                display: "flex", alignItems: "center", gap: 8,
                padding: "6px 8px", marginBottom: 4,
                background: "#0d0d0d", borderRadius: 6,
                border: "1px solid #1a1a1a",
              }}>
                <div style={{
                  width: 8, height: 8, borderRadius: 2, flexShrink: 0,
                  background: color,
                }} />
                <div style={{ flex: 1, fontFamily: "monospace", fontSize: 10, color: "#aaa" }}>
                  {room.name}
                </div>
                <div style={{ fontFamily: "monospace", fontSize: 9, color: "#555" }}>
                  {room.width?.toFixed(0)}×{room.depth?.toFixed(0)} ft
                </div>
                <div style={{ fontFamily: "monospace", fontSize: 9, color: "#444" }}>
                  {area.toFixed(0)} sqft
                </div>
              </div>
            );
          })}
        </div>
      ))}
      <div style={{
        borderTop: "1px solid #1a1a1a", paddingTop: 10, marginTop: 4,
        fontFamily: "monospace", fontSize: 10, color: "#555",
        display: "flex", justifyContent: "space-between",
      }}>
        <span>Total computed</span>
        <span style={{ color: "#74c69d" }}>{totalArea.toFixed(0)} sqft</span>
      </div>
    </div>
  );
}

// ── Main 3D Viewer ────────────────────────────────────────────────────────────
export default function Viewer3D({ house: initialHouse, apiKey, onBack }) {
  const mountRef    = useRef(null);
  const sceneRef    = useRef(null);
  const cameraRef   = useRef(null);
  const controlsRef = useRef(null);
  const rendererRef = useRef(null);
  const frameRef    = useRef(null);

  const [house,      setHouse]      = useState(initialHouse);
  const [activeTab,  setActiveTab]  = useState("ai");
  const [viewMode,   setViewMode]   = useState("3d");  // "3d" | "top"
  const [roomCount,  setRoomCount]  = useState(0);

  // ── Init Three.js ──
  useEffect(() => {
    if (!mountRef.current) return;

    const W = mountRef.current.clientWidth  || window.innerWidth - 280;
    const H = mountRef.current.clientHeight || window.innerHeight;

    // Scene
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x080808);
    scene.fog = new THREE.Fog(0x080808, 20, 60);
    sceneRef.current = scene;

    // Grid
    const grid = new THREE.GridHelper(80, 80, 0x1a1a1a, 0x111111);
    scene.add(grid);

    // Lights
    const ambient = new THREE.AmbientLight(0xffffff, 0.6);
    scene.add(ambient);

    const dirLight = new THREE.DirectionalLight(0xffffff, 0.8);
    dirLight.position.set(10, 20, 10);
    dirLight.castShadow = true;
    scene.add(dirLight);

    const fillLight = new THREE.DirectionalLight(0x4488ff, 0.3);
    fillLight.position.set(-10, 5, -10);
    scene.add(fillLight);

    // Camera
    const camera = new THREE.PerspectiveCamera(50, W / H, 0.1, 200);
    camera.position.set(8, 12, 18);
    cameraRef.current = camera;

    // Renderer
    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setSize(W, H);
    renderer.setPixelRatio(window.devicePixelRatio);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    mountRef.current.appendChild(renderer.domElement);
    rendererRef.current = renderer;

    // Controls
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping  = true;
    controls.dampingFactor  = 0.08;
    controls.minDistance    = 2;
    controls.maxDistance    = 60;
    controls.maxPolarAngle  = Math.PI / 2.05;
    controlsRef.current = controls;

    // Animation loop
    const animate = () => {
      frameRef.current = requestAnimationFrame(animate);
      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    // Resize handler
    const onResize = () => {
      if (!mountRef.current) return;
      const w = mountRef.current.clientWidth;
      const h = mountRef.current.clientHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener("resize", onResize);
    onResize();

    return () => {
      window.removeEventListener("resize", onResize);
      cancelAnimationFrame(frameRef.current);
      renderer.dispose();
      if (mountRef.current && renderer.domElement.parentNode === mountRef.current) {
        mountRef.current.removeChild(renderer.domElement);
      }
    };
  }, []);

  // ── Build scene when house changes ──
  useEffect(() => {
    if (!sceneRef.current || !house) return;
    buildScene(sceneRef.current, house);
    setRoomCount(house.floors.reduce((s, f) => s + f.rooms.length, 0));
    if (cameraRef.current && controlsRef.current) {
      resetCamera(cameraRef.current, controlsRef.current, house);
    }
  }, [house]);

  // ── View mode toggle ──
  useEffect(() => {
    if (!cameraRef.current || !controlsRef.current || !house) return;
    const w = ft(house.house_width_ft ?? 50);
    const d = ft(house.house_depth_ft ?? 40);
    if (viewMode === "top") {
      cameraRef.current.position.set(w / 2, 25, d / 2);
      controlsRef.current.target.set(w / 2, 0, d / 2);
      controlsRef.current.maxPolarAngle = 0.01;
    } else {
      cameraRef.current.position.set(w / 2, 12, d + 10);
      controlsRef.current.target.set(w / 2, 0, d / 2);
      controlsRef.current.maxPolarAngle = Math.PI / 2.05;
    }
    controlsRef.current.update();
  }, [viewMode]);

  const handleUpdate = (updatedHouse) => {
    setHouse(updatedHouse);
  };

  const downloadJson = () => {
    const blob = new Blob([JSON.stringify(house, null, 2)], { type: "application/json" });
    const a    = document.createElement("a");
    a.href     = URL.createObjectURL(blob);
    a.download = `${house.house_id}_modified.json`;
    a.click();
  };

  return (
    <div style={{
      display: "flex", height: "100vh", background: "#080808",
      fontFamily: "monospace", color: "#ccc",
    }}>

      {/* ── 3D Viewport ── */}
      <div style={{ flex: 1, position: "relative" }}>
        <div ref={mountRef} style={{ width: "100%", height: "100%" }} />

        {/* Top bar */}
        <div style={{
          position: "absolute", top: 16, left: 16, right: 16,
          display: "flex", alignItems: "center", justifyContent: "space-between",
          pointerEvents: "none",
        }}>
          <div style={{
            background: "#080808cc", border: "1px solid #1a1a1a",
            borderRadius: 8, padding: "8px 14px",
            display: "flex", alignItems: "center", gap: 12,
            pointerEvents: "all",
          }}>
            <button onClick={onBack} style={{
              background: "none", border: "none", color: "#555",
              cursor: "pointer", fontFamily: "monospace", fontSize: 11,
              padding: 0,
            }}>
              ← Back
            </button>
            <div style={{ width: 1, height: 14, background: "#222" }} />
            <span style={{ fontSize: 12, color: "#ccc", fontWeight: 700 }}>
              {house.house_id}
            </span>
            <span style={{ fontSize: 10, color: "#555" }}>
              {house.sqft?.toLocaleString()} sqft · {roomCount} rooms
            </span>
          </div>

          {/* View controls */}
          <div style={{
            background: "#080808cc", border: "1px solid #1a1a1a",
            borderRadius: 8, padding: "4px", display: "flex", gap: 4,
            pointerEvents: "all",
          }}>
            {[["3d", "3D"], ["top", "TOP"]].map(([mode, label]) => (
              <button key={mode} onClick={() => setViewMode(mode)} style={{
                padding: "5px 12px", borderRadius: 6, border: "none",
                background: viewMode === mode ? "#1a3a1a" : "transparent",
                color: viewMode === mode ? "#74c69d" : "#555",
                fontFamily: "monospace", fontSize: 10, cursor: "pointer",
                fontWeight: 700,
              }}>
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* Controls hint */}
        <div style={{
          position: "absolute", bottom: 16, left: 16,
          background: "#080808aa", border: "1px solid #111",
          borderRadius: 6, padding: "6px 10px",
          fontSize: 9, color: "#333", lineHeight: 1.8,
        }}>
          ORBIT: left drag  ·  PAN: right drag  ·  ZOOM: scroll
        </div>

        {/* Download button */}
        <button onClick={downloadJson} style={{
          position: "absolute", bottom: 16, right: 16,
          padding: "8px 16px", background: "#0a1a0a",
          border: "1px solid #2d6a4f", borderRadius: 6,
          color: "#74c69d", fontFamily: "monospace", fontSize: 11,
          cursor: "pointer",
        }}>
          ↓ Export JSON
        </button>
      </div>

      {/* ── Right Panel ── */}
      <div style={{
        width: 280, borderLeft: "1px solid #1a1a1a",
        display: "flex", flexDirection: "column",
        background: "#090909",
      }}>
        {/* Tabs */}
        <div style={{
          display: "flex", borderBottom: "1px solid #1a1a1a", flexShrink: 0,
        }}>
          {[["ai", "✦ AI Edit"], ["rooms", "≡ Rooms"]].map(([id, label]) => (
            <button key={id} onClick={() => setActiveTab(id)} style={{
              flex: 1, padding: "12px 0", background: "none",
              border: "none", borderBottom: `2px solid ${activeTab === id ? "#2d6a4f" : "transparent"}`,
              color: activeTab === id ? "#74c69d" : "#444",
              fontFamily: "monospace", fontSize: 10, cursor: "pointer",
              letterSpacing: "0.08em", fontWeight: 700,
            }}>
              {label}
            </button>
          ))}
        </div>

        {/* Tab content */}
        <div style={{ flex: 1, padding: 16, overflow: "hidden" }}>
          {activeTab === "ai" && (
            <AIPanel house={house} apiKey={apiKey} onUpdate={handleUpdate} />
          )}
          {activeTab === "rooms" && (
            <RoomInfo house={house} />
          )}
        </div>
      </div>
    </div>
  );
}
