import { useEffect, useMemo, useState } from "react";
import axios from "axios";


export default function ControlPanel() {
  const API = "http://localhost:5000";


  // Connection
  const [botName, setBotName] = useState("");
  const [lanPort, setLanPort] = useState("");
  const [botId, setBotId] = useState("");
  const [playerName, setPlayerName] = useState("");


  // Task inputs
  const [woodCount, setWoodCount] = useState("16");


  // Output
  const [busy, setBusy] = useState(false);
  const [log, setLog] = useState([]);


  const [stairLevels, setStairLevels] = useState("10");
const [stairDir, setStairDir] = useState("north");
  // Telemetry
const [inv, setInv] = useState(null);
const [status, setStatus] = useState(null);
const [telemetryErr, setTelemetryErr] = useState("");
const [viewerPort, setViewerPort] = useState(null);



const [schemFiles, setSchemFiles] = useState([]);
const [schemFile, setSchemFile] = useState("");
const [schemErr, setSchemErr] = useState("");





  const client = useMemo(() => axios.create({ baseURL: API }), [API]);


//building 


  useEffect(() => {
  let alive = true;


  async function loadSchems() {
    try {
      const r = await client.get("/api/schematics");
      if (!alive) return;


      const files = r.data?.files || [];
      setSchemFiles(files);
      setSchemErr("");


      if (!schemFile && files.length) setSchemFile(files[0]);
    } catch (e) {
      if (!alive) return;
      setSchemErr(e?.response?.data?.error || e.message);
    }
  }


  loadSchems();
  return () => { alive = false; };
}, [client]); // don’t include schemFile here



   useEffect(() => {
   if (!botId) {
     setInv(null);
     setStatus(null);
    setTelemetryErr("");
     return;
  }


  let alive = true;
  let t = null;


  const tick = async () => {
     try {
       const [invRes, stRes] = await Promise.all([
        client.get(`/api/bot/${botId}/inventory-grid`),
         client.get(`/api/bot/${botId}/status`),
       ]);


       if (!alive) return;


       console.log("inventory-grid response:", invRes.data); // <-- add
    console.table(
      (invRes.data.slots || []).filter(s => !s.empty).map(s => ({
        slot: s.slot, name: s.name, count: s.count
      }))
    ); 


       setInv(invRes.data);
       setStatus(stRes.data);
       setTelemetryErr("");
     } catch (e) {
       if (!alive) return;
       // axios puts server json errors in e.response.data [web:741]
       setTelemetryErr(e?.response?.data?.error || e.message);
     } finally {
       if (alive) t = setTimeout(tick, 800);
     }
   };


   tick();
   return () => {
     alive = false;
     if (t) clearTimeout(t);
   };
 }, [botId, client]);




  function pushLog(obj) {
    setLog((prev) => [
      { t: new Date().toLocaleTimeString(), ...obj },
      ...prev,
    ].slice(0, 20));
  }


  async function call(actionName, fn) {
    setBusy(true);
    try {
      const data = await fn();
      pushLog({ action: actionName, ok: true, data });
    } catch (e) {
      pushLog({
        action: actionName,
        ok: false,
        data: e?.response?.data || { error: e.message },
      });
    } finally {
      setBusy(false);
    }
  }


  async function spawn() {
  if (!botName || !lanPort) return;
  return call("spawn", async () => {
    const r = await client.post("/api/spawn", {
      botName: botName.replace(" ", "_"),
      lanPort: Number(lanPort.replace(/\D/g, "")),
    });


    if (r.data?.id) setBotId(r.data.id);
    if (r.data?.viewerPort) setViewerPort(r.data.viewerPort); // <-- add this


    return r.data;
  });
}



  async function come() {
    if (!botId || !playerName) return;
    return call("come", async () => {
      const r = await client.post(`/api/bot/${botId}/come`, { playerName });
      return r.data;
    });
  }


  async function plough() {
    if (!botId || !playerName) return;
    return call("plough-around", async () => {
      const r = await client.post(`/api/bot/${botId}/plough-around`, { playerName });
      return r.data;
    });
  }


  async function plant() {
    if (!botId) return;
    return call("plant-nearby", async () => {
      const r = await client.post(`/api/bot/${botId}/plant-nearby`, {});
      return r.data;
    });
  }


  async function harvest() {
    if (!botId) return;
    return call("harvest-nearby", async () => {
      const r = await client.post(`/api/bot/${botId}/harvest-nearby`, { maxDistance: 25, limit: 200 });
      return r.data;
    });
  }


  async function feed() {
    if (!botId) return;
    return call("feed-animals", async () => {
      const r = await client.post(`/api/bot/${botId}/feed-animals`, { maxDistance: 16, limit: 10 });
      return r.data;
    });
  }


  async function chopWoods() {
    if (!botId) return;
    return call("chop-woods", async () => {
      const r = await client.post(`/api/bot/${botId}/chop-woods`, { count: Number(woodCount) || 1 });
      return r.data;
    });
  }


  async function digStairDown() {
  if (!botId) return;
  return call("dig-stair-down", async () => {
    const r = await client.post(`/api/bot/${botId}/dig-stair-down`, {
      levels: Number(stairLevels) || 1,
      dir: stairDir, // optional
    });
    return r.data;
  });
}



  async function store() {
    if (!botId) return;
    return call("store", async () => {
      const r = await client.post(`/api/bot/${botId}/store`, {});
      return r.data;
    });
  }


//building


  async function buildSchematicNearMe() {
  if (!botId || !playerName || !schemFile) return;


  return call("build-schematic", async () => {
    const r = await client.post(`/api/bot/${botId}/build-near-player`, {
      file: schemFile,
      playerName,
      // optional:
      // offset: { x: 3, y: 0, z: 3 }
    });
    return r.data;
  });
}


async function fightMe() {
  if (!botId || !playerName) return;
  return call("fight-me", async () => {
    const r = await client.post(`/api/bot/${botId}/fight-me`, { playerName });
    return r.data;
  });
}


async function stopFight() {
  if (!botId) return;
  return call("stop-fight", async () => {
    const r = await client.post(`/api/bot/${botId}/stop-fight`, {});
    return r.data;
  });
}




  const cardStyle = {
    border: "1px solid #2a2a2a",
    borderRadius: 12,
    padding: 12,
    background: "#111",
    color: "#eee",
  };


  const rowStyle = { display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" };
  const inputStyle = {
    flex: "1 1 180px",
    padding: "10px 12px",
    borderRadius: 10,
    border: "1px solid #333",
    background: "#0b0b0b",
    color: "#eee",
    outline: "none",
  };


  const btnStyle = (kind = "normal") => ({
    padding: "10px 12px",
    borderRadius: 10,
    border: "1px solid #333",
    background: kind === "primary" ? "#1f6feb" : "#151515",
    color: "#fff",
    cursor: busy ? "not-allowed" : "pointer",
    opacity: busy ? 0.6 : 1,
  });


  const slotBox = {
  background: "#2b2b2b",
  border: "2px solid #555",
  borderRadius: 8,
  aspectRatio: "1 / 1",
  position: "relative",
  overflow: "hidden",
  padding: 6,
};


function renderSlot(s) {
  if (!s || s.empty) return <div style={slotBox} />;


  const url = `/mc/assets/item/${s.name}.png`;


  return (
    <div style={slotBox} title={s.displayName || s.name}>
      <img
        src={url}
        alt={s.name}
        style={{ width: "100%", height: "100%", imageRendering: "pixelated" }}
      />
      <div style={{ position: "absolute", right: 6, bottom: 4, fontSize: 12, fontWeight: 700 }}>
        {s.count}
      </div>
    </div>
  );
}




const slots = inv?.slots || [];


const main = slots.slice(9, 36);     // 27 slots
const hotbar = slots.slice(36, 45);  // 9 slots


const rows = [main.slice(0, 9), main.slice(9, 18), main.slice(18, 27)];




  return (
    <div style={{ display: "grid", gap: 12, maxWidth: 820, margin: "0 auto" }}>
      <h2 style={{ margin: "8px 0", color: "#eee" }}>Minecraft Bot Control Panel</h2>


      {/* Connection */}
      <div style={cardStyle}>
        <h3 style={{ margin: "0 0 10px" }}>Connection</h3>


        <div style={rowStyle}>
          <input
            style={inputStyle}
            placeholder="Bot name"
            value={botName}
            onChange={(e) => setBotName(e.target.value)}
          />
          <input
            style={inputStyle}
            placeholder="LAN port"
            value={lanPort}
            onChange={(e) => setLanPort(e.target.value.replace(/\D/g, ""))}
          />
          <button style={btnStyle("primary")} onClick={spawn} disabled={busy}>
            SPAWN
          </button>
        </div>


        <div style={{ ...rowStyle, marginTop: 10 }}>
          <input
            style={inputStyle}
            placeholder="botId"
            value={botId}
            onChange={(e) => setBotId(e.target.value)}
          />
          <input
            style={inputStyle}
            placeholder="playerName"
            value={playerName}
            onChange={(e) => setPlayerName(e.target.value)}
          />
        </div>
      </div>


      {/* Farming / Movement */}
      <div style={cardStyle}>
        <h3 style={{ margin: "0 0 10px" }}>Farming & Movement</h3>
        <div style={rowStyle}>
          <button style={btnStyle()} onClick={come} disabled={busy}>COME</button>
          <button style={btnStyle()} onClick={plough} disabled={busy}>PLOUGH 5×5</button>
          <button style={btnStyle()} onClick={plant} disabled={busy}>PLANT</button>
          <button style={btnStyle()} onClick={harvest} disabled={busy}>HARVEST</button>
          <button style={btnStyle()} onClick={feed} disabled={busy}>FEED</button>
        </div>
      </div>


      {/* Wood / Storage */}
      <div style={cardStyle}>
        <h3 style={{ margin: "0 0 10px" }}>Wood & Storage</h3>
        <div style={rowStyle}>
          <button style={btnStyle()} onClick={chopWoods} disabled={busy}>CHOP WOODS</button>
          <input
            style={{ ...inputStyle, flex: "0 1 120px" }}
            placeholder="count"
            value={woodCount}
            onChange={(e) => setWoodCount(e.target.value.replace(/\D/g, ""))}
          />
          <button style={btnStyle()} onClick={store} disabled={busy}>STORE</button>
        </div>


        <div style={rowStyle}>
  <button style={btnStyle()} onClick={digStairDown} disabled={busy}>
    DIG STAIR DOWN
  </button>


  <input
    style={{ ...inputStyle, flex: "0 1 120px" }}
    placeholder="levels"
    value={stairLevels}
    onChange={(e) => setStairLevels(e.target.value.replace(/\D/g, ""))}
  />


  <input
    style={{ ...inputStyle, flex: "0 1 140px" }}
    placeholder="dir (north)"
    value={stairDir}
    onChange={(e) => setStairDir(e.target.value)}
  />
</div>


      </div>



      {/* Building */}
<div style={cardStyle}>
  <h3 style={{ margin: "0 0 10px" }}>Building</h3>


  {schemErr && <div style={{ color: "#ff7b72", marginBottom: 8 }}>{schemErr}</div>}


  <div style={rowStyle}>
    <select
      style={inputStyle}
      value={schemFile}
      onChange={(e) => setSchemFile(e.target.value)}
      disabled={schemFiles.length === 0}
    >
      {schemFiles.length === 0 && <option value="">No schematics found</option>}
      {schemFiles.map((f) => (
        <option key={f} value={f}>{f}</option>
      ))}
    </select>


    <button
      style={btnStyle()}
      onClick={buildSchematicNearMe}
      disabled={busy || !botId || !playerName || !schemFile}
      title={!playerName ? "Enter playerName first" : ""}
    >
      BUILD NEAR ME
    </button>
    <button style={btnStyle()} onClick={fightMe} disabled={busy || !botId || !playerName}>
  FIGHT ME
</button>
<button style={btnStyle()} onClick={stopFight} disabled={busy || !botId}>
  STOP FIGHT
</button>


  </div>


  <div style={{ color: "#aaa", marginTop: 8 }}>
    Put a chest with blocks near you, then click BUILD.
  </div>
</div>



      



      {/* Status + Inventory */}
<div style={cardStyle}>
  <h3 style={{ margin: "0 0 10px" }}>Status & Inventory</h3>


  {!botId && <div style={{ color: "#aaa" }}>Enter botId to view status/inventory.</div>}
  {botId && telemetryErr && <div style={{ color: "#ff7b72" }}>{telemetryErr}</div>}


    {inv?.equipment && (
  <div style={{ display: "flex", gap: 10, marginBottom: 10, flexWrap: "wrap" }}>
    <div>{renderSlot(inv.equipment.head)}</div>
    <div>{renderSlot(inv.equipment.torso)}</div>
    <div>{renderSlot(inv.equipment.legs)}</div>
    <div>{renderSlot(inv.equipment.feet)}</div>
    <div>{renderSlot(inv.equipment.offHand)}</div>
  </div>
)}



  <div style={{ display: "flex", gap: 16, alignItems: "flex-start", flexWrap: "wrap" }}>
    {/* Inventory grid */}
    <div style={{ minWidth: 360 }}>
      <div style={{ display: "grid", gap: 6 }}>
        {/* 3 rows */}
        {rows.map((row, idx) => (
          <div key={idx} style={{ display: "grid", gridTemplateColumns: "repeat(9, 1fr)", gap: 6, maxWidth: 420 }}>
            {row.map((s) => (
              <div key={s?.slot ?? Math.random()}>{renderSlot(s)}</div>
            ))}
          </div>
        ))}


        {/* hotbar */}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(9, 1fr)", gap: 6, maxWidth: 420, marginTop: 8 }}>
          {hotbar.map((s, i) => {
  const selected = i === inv?.quickBarSlot; // quickBarSlot is 0..8
  return (
    <div
      key={s?.slot ?? i}
      style={selected ? { outline: "2px solid #ffd54a", borderRadius: 10 } : null}
    >
      {renderSlot(s)}
    </div>
  );
})}


        </div>
      </div>
    </div>


    {/* Current task */}
    <div style={{ flex: "1 1 260px", border: "1px solid #222", background: "#0b0b0b", borderRadius: 12, padding: 12 }}>
      <div style={{ color: "#aaa", marginBottom: 6 }}>Current task</div>
      <div style={{ fontSize: 16, color: "#eee" }}>{status?.action || "unknown"}</div>
      {status?.startedAt && (
        <div style={{ color: "#aaa", marginTop: 6 }}>
          Running: {Math.floor((Date.now() - status.startedAt) / 1000)}s
        </div>
      )}
      <pre style={{ marginTop: 10, marginBottom: 0, whiteSpace: "pre-wrap", color: "#ddd" }}>
        {JSON.stringify(status?.details || {}, null, 2)}
      </pre>
    </div>


      {botId && !telemetryErr && (
  <div style={{ display: "flex", gap: 16, flexWrap: "wrap", marginBottom: 10, color: "#ddd" }}>
    <div>HP: {status?.health ?? "?"} / 20</div>
    <div>Food: {status?.food ?? "?"} / 20</div>
    <div>O2: {status?.oxygenLevel ?? "?"} / 20</div>
  </div>
)}



  </div>


{viewerPort && (
  <div style={{ ...cardStyle, padding: 8 }}>
    <h3 style={{ margin: "0 0 8px" }}>Bot POV</h3>
    <iframe
      src={`http://localhost:${viewerPort}/`}
      style={{ width: 360, height: 220, border: "1px solid #222", borderRadius: 12 }}
      title="Bot POV"
    />
  </div>
)}



</div>



      {/* Console */}
      <div style={cardStyle}>
        <h3 style={{ margin: "0 0 10px" }}>Console</h3>
        <div style={{ fontFamily: "monospace", fontSize: 13, display: "grid", gap: 8 }}>
          {log.length === 0 && <div style={{ color: "#aaa" }}>No actions yet.</div>}
          {log.map((x, i) => (
            <div key={i} style={{ padding: 10, borderRadius: 10, border: "1px solid #222", background: "#0b0b0b" }}>
              <div style={{ display: "flex", justifyContent: "space-between", color: x.ok ? "#7ee787" : "#ff7b72" }}>
                <span>{x.action}</span>
                <span>{x.t}</span>
              </div>
              <pre style={{ margin: 0, whiteSpace: "pre-wrap", color: "#ddd" }}>
                {JSON.stringify(x.data, null, 2)}
              </pre>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
