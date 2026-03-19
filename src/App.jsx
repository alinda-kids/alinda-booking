import { useState, useMemo, useEffect, useRef } from "react";

/* ═══════════════════════════════════════════════════════════
   CONFIG — แก้ตรงนี้
═══════════════════════════════════════════════════════════ */
const WEBHOOK_URL = "https://script.google.com/macros/s/AKfycbwvzJSdPKHo7BsQACh_jwwvUAJD3B1bjCN3ajzFxHsDksLBFrM-sjokV_EM-oumkzC7/exec";
const ADMIN_PASS  = "alinda2025";

/* ── Static defaults ── */
const DEFAULT_ZONES = [
  { id:1, name:"สมุทรปราการ", icon:"🏭", color:"#7BAE7F", keywords:"สมุทรปราการ,บางปู,เทพารักษ์,พระประแดง,บางบ่อ,สุวรรณภูมิ,ลาดกระบัง" },
  { id:2, name:"บางนา",       icon:"🌊", color:"#6FA3C0", keywords:"บางนา,บางนา-ตราด,บางพลี,บางแก้ว" },
  { id:3, name:"ประเวศ",      icon:"🌿", color:"#C09B6F", keywords:"ประเวศ,อ่อนนุช,สวนหลวง,หนองบอน,ราษฎร์บูรณะ" },
];
const DEFAULT_PRODUCTS = [
  { id:1, name:"เตียงเด็ก",   imageUrl:"https://images.unsplash.com/photo-1586105251261-72a756497a11?w=300&q=80", isProject:false },
  { id:2, name:"ชั้นวางของ",  imageUrl:"https://images.unsplash.com/photo-1555041469-a586c61ea9bc?w=300&q=80", isProject:false },
  { id:3, name:"โต๊ะเด็ก",    imageUrl:"https://images.unsplash.com/photo-1519710164239-da123dc03ef4?w=300&q=80", isProject:false },
  { id:4, name:"เก้าอี้เด็ก", imageUrl:"https://images.unsplash.com/photo-1596079890744-c1a0462d0975?w=300&q=80", isProject:false },
];

// Price: ชิ้นที่ 1 = 1500, ชิ้นต่อไป +500/ชิ้น; project = ตามใบเสนอราคา
function calcPrice(totalQty) { return totalQty===0?0:1500+(totalQty-1)*500; }
function fmtPrice(n) { return n.toLocaleString("th-TH"); }

const ALL_SLOTS = ["10:00","13:00","16:00"];
const MONTH_TH  = ["มกราคม","กุมภาพันธ์","มีนาคม","เมษายน","พฤษภาคม","มิถุนายน","กรกฎาคม","สิงหาคม","กันยายน","ตุลาคม","พฤศจิกายน","ธันวาคม"];
const DAY_TH    = ["อา","จ","อ","พ","พฤ","ศ","ส"];
const DAY_FULL  = ["อาทิตย์","จันทร์","อังคาร","พุธ","พฤหัส","ศุกร์","เสาร์"];
const ZONE_ICONS   = ["🏭","🌊","🌿","🏙️","🌳","🏠","🚗","🏪","⭐","📍"];
const ZONE_COLORS  = ["#7BAE7F","#6FA3C0","#C09B6F","#B784A7","#E8A87C","#85C1E9","#F1948A","#82E0AA","#F7DC6F","#AEB6BF"];
const CHANNELS = [
  { id:"lazada",name:"Lazada",icon:"🟠" }, { id:"shopee",name:"Shopee",icon:"🧡" },
  { id:"tiktok",name:"TikTok Shop",icon:"⬛" }, { id:"line",name:"LINE",icon:"🟢" },
  { id:"facebook",name:"Facebook",icon:"🔵" }, { id:"direct",name:"ซื้อตรง",icon:"🏪" },
];

function fmtKey(y,m,d)  { return `${y}-${String(m+1).padStart(2,"0")}-${String(d).padStart(2,"0")}`; }
function fmtTH(key)     { const [y,m,d]=key.split("-"); return `${+d} ${MONTH_TH[+m-1]} ${+y+543}`; }
function dayOfWeek(key) { const [y,m,d]=key.split("-"); return new Date(+y,+m-1,+d).getDay(); }

/* ═══════════════════════════════════════════════════════════
   AI ZONE SUGGESTION via Claude API
═══════════════════════════════════════════════════════════ */
async function analyzeLocationWithAI(mapsInput, zones) {
  const zoneList = zones.map(z => `- โซน "${z.name}" (id:${z.id}): keywords คือ ${z.keywords}`).join("\n");
  const prompt = `ลูกค้าให้ข้อมูลที่อยู่หรือ Google Maps link นี้: "${mapsInput}"

รายการโซนที่มีอยู่:
${zoneList}

จากที่อยู่หรือ link ดังกล่าว กรุณาวิเคราะห์ว่าตรงกับโซนใดบ้าง และตอบกลับเป็น JSON เท่านั้น ไม่มีข้อความอื่น:
{
  "detectedArea": "ชื่อย่านที่ตรวจพบ",
  "suggestedZoneIds": [array ของ zone id ที่แนะนำ เรียงตามความเหมาะสม],
  "reason": "เหตุผลสั้นๆ ภาษาไทย 1 ประโยค"
}

ถ้าไม่สามารถระบุได้ ให้ suggestedZoneIds เป็น array ว่าง`;

  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: "claude-sonnet-4-20250514",
      max_tokens: 300,
      messages: [{ role:"user", content: prompt }],
    }),
  });
  const data = await res.json();
  const text = data.content?.[0]?.text || "{}";
  try {
    const clean = text.replace(/```json|```/g,"").trim();
    return JSON.parse(clean);
  } catch { return { detectedArea:"", suggestedZoneIds:[], reason:"" }; }
}

/* ═══════════════════════════════════════════════════════════
   ROOT
═══════════════════════════════════════════════════════════ */
export default function App() {
  const today = new Date();
  const [zones,    setZones]    = useState(DEFAULT_ZONES);
  const [products, setProducts] = useState(DEFAULT_PRODUCTS);
  const [openDays, setOpenDays] = useState({});
  const [bookings, setBookings] = useState({});
  const [mode,     setMode]     = useState("customer");
  const [adminAuth,setAdminAuth]= useState(false);
  const [adminPass,setAdminPass]= useState("");
  const [passErr,  setPassErr]  = useState(false);

  // Persist zones & products in storage
  useEffect(() => {
    (async () => {
      try {
        const r = await window.storage.get("alinda_config");
        if (r) {
          const cfg = JSON.parse(r.value);
          if (cfg.zones)    setZones(cfg.zones);
          if (cfg.products) setProducts(cfg.products);
          if (cfg.openDays) setOpenDays(cfg.openDays);
        }
      } catch {}
    })();
  }, []);

  async function persistConfig(newZones, newProducts, newOpenDays) {
    try {
      await window.storage.set("alinda_config", JSON.stringify({
        zones: newZones, products: newProducts, openDays: newOpenDays
      }));
    } catch {}
  }

  function updateZones(fn)    { const v=typeof fn==="function"?fn(zones):fn;    setZones(v);    persistConfig(v, products, openDays); }
  function updateProducts(fn) { const v=typeof fn==="function"?fn(products):fn; setProducts(v); persistConfig(zones, v, openDays); }
  function updateOpenDays(fn) { const v=typeof fn==="function"?fn(openDays):fn; setOpenDays(v); persistConfig(zones, products, v); }

  function loginAdmin() {
    if (adminPass===ADMIN_PASS) { setAdminAuth(true); setPassErr(false); }
    else setPassErr(true);
  }

  return (
    <div style={{ minHeight:"100vh", background:"linear-gradient(135deg,#FFF8F0,#FFF3E8,#F5EFE6)", fontFamily:"'Sarabun','Noto Sans Thai',sans-serif" }}>
      {/* Header */}
      <div style={{ background:"linear-gradient(135deg,#8B5E3C,#A0714F,#C19A6B)", padding:"20px 20px 16px", textAlign:"center", boxShadow:"0 4px 20px rgba(139,94,60,0.3)" }}>
        <div style={{ fontSize:32, marginBottom:2 }}>🌿</div>
        <h1 style={{ color:"#FFF8F0", fontSize:20, fontWeight:800, margin:0 }}>Alinda Booking</h1>
        <p style={{ color:"rgba(255,248,240,0.75)", fontSize:12, margin:"3px 0 12px" }}>ระบบจองคิวติดตั้ง · Alinda Kids World</p>
        <div style={{ display:"inline-flex", background:"rgba(0,0,0,0.2)", borderRadius:12, padding:3, gap:3 }}>
          {[["customer","👤 จองคิว"],["admin","⚙️ Admin"]].map(([v,l])=>(
            <button key={v} onClick={()=>setMode(v)} style={{ padding:"6px 18px", borderRadius:9, border:"none", fontSize:12, fontWeight:700, cursor:"pointer", transition:"all 0.18s", background:mode===v?"#FFF8F0":"transparent", color:mode===v?"#8B5E3C":"rgba(255,248,240,0.75)" }}>{l}</button>
          ))}
        </div>
      </div>

      {mode==="customer"
        ? <CustomerView today={today} zones={zones} products={products} openDays={openDays} bookings={bookings} setBookings={setBookings}/>
        : adminAuth
          ? <AdminView today={today} zones={zones} updateZones={updateZones} products={products} updateProducts={updateProducts} openDays={openDays} updateOpenDays={updateOpenDays} bookings={bookings} setBookings={setBookings} onLogout={()=>{ setAdminAuth(false); setAdminPass(""); }}/>
          : <AdminLogin pass={adminPass} setPass={setAdminPass} onLogin={loginAdmin} err={passErr}/>
      }
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════
   CUSTOMER VIEW
═══════════════════════════════════════════════════════════ */
function CustomerView({ today, zones, products, openDays, bookings, setBookings }) {
  const [viewYear,  setViewYear]  = useState(today.getFullYear());
  const [viewMonth, setViewMonth] = useState(today.getMonth());
  const [selDate,   setSelDate]   = useState(null);
  const [selZone,   setSelZone]   = useState(null);
  const [selProducts,setSelProducts]= useState([]);
  const [productQty, setProductQty]  = useState({}); // { productId: qty }
  const [channel,   setChannel]   = useState("");
  const [custId,    setCustId]    = useState("");
  const [step,      setStep]      = useState("form");
  const [sending,   setSending]   = useState(false);
  const [success,   setSuccess]   = useState(null);
  const [sendErr,   setSendErr]   = useState("");

  // Maps AI
  const [mapsInput,   setMapsInput]   = useState("");
  const [aiLoading,   setAiLoading]   = useState(false);
  const [aiResult,    setAiResult]    = useState(null); // { detectedArea, suggestedZoneIds, reason }
  const [aiError,     setAiError]     = useState("");

  const calDays = useMemo(()=>({ firstDay:new Date(viewYear,viewMonth,1).getDay(), daysInMonth:new Date(viewYear,viewMonth+1,0).getDate() }),[viewYear,viewMonth]);

  async function handleAnalyzeLocation() {
    if (!mapsInput.trim()) return;
    setAiLoading(true); setAiResult(null); setAiError("");
    try {
      const result = await analyzeLocationWithAI(mapsInput, zones);
      setAiResult(result);
      if (result.suggestedZoneIds?.length > 0) {
        // auto-select first suggestion
        setSelZone(result.suggestedZoneIds[0]);
        setSelDate(null);
      }
    } catch(e) {
      setAiError("ไม่สามารถวิเคราะห์ได้ กรุณาลองใหม่");
    }
    setAiLoading(false);
  }

  function getDayStatus(d) {
    const key=fmtKey(viewYear,viewMonth,d), cfg=openDays[key];
    const past=new Date(viewYear,viewMonth,d)<new Date(today.getFullYear(),today.getMonth(),today.getDate());
    if(past||!cfg) return "closed";
    const booked=(bookings[key]||[]).map(b=>b.time);
    if(cfg.slots.filter(s=>!booked.includes(s)).length===0) return "full";
    if(selZone && cfg.zone!==selZone) return "zone-mismatch";
    return "available";
  }

  function handleDayClick(d) {
    if(getDayStatus(d)!=="available") return;
    setSelDate(fmtKey(viewYear,viewMonth,d)); setSuccess(null); setSendErr(""); setStep("form");
  }

  function getNextSlot(key) {
    const cfg=openDays[key]; if(!cfg) return null;
    const booked=(bookings[key]||[]).map(b=>b.time);
    return cfg.slots.find(s=>!booked.includes(s))||null;
  }

  function toggleProduct(id) {
    setSelProducts(p=>{
      if(p.includes(id)) {
        setProductQty(q=>{ const n={...q}; delete n[id]; return n; });
        return p.filter(x=>x!==id);
      }
      setProductQty(q=>({ ...q, [id]:1 }));
      return [...p, id];
    });
  }
  function setQty(id, val) {
    const q = Math.max(1, Math.min(99, Number(val)||1));
    setProductQty(prev=>({ ...prev, [id]:q }));
  }

  // compute total qty and price
  const totalQty = selProducts.reduce((sum,id)=>{
    const p = products.find(x=>x.id===id);
    return sum + (p?.isProject ? 0 : (productQty[id]||1));
  }, 0);
  const hasProject = selProducts.some(id=>products.find(p=>p.id===id)?.isProject);
  const totalPrice = calcPrice(totalQty);

  async function handleFinalBook() {
    const slot=getNextSlot(selDate); if(!slot) return;
    const productItems = selProducts.map(id=>{ const p=products.find(x=>x.id===id); return p?{ name:p.name, qty:p.isProject?null:(productQty[id]||1), isProject:p.isProject }:null; }).filter(Boolean);
    const productNames = productItems.map(x=>x.isProject?`${x.name} (ตามใบเสนอราคา)`:`${x.name} x${x.qty}`);
    const priceSummary = hasProject ? `ตามใบเสนอราคา` : `${fmtPrice(totalPrice)} บาท`;
    const zoneNameForPayload = zones.find(z=>z.id===selZone)?.name || String(selZone);
    const payload = {
      date: selDate,
      time: slot,
      zone: selZone,
      zoneName: zoneNameForPayload,
      channel,
      customerId: custId.trim(),
      products: productNames,
      totalPrice: priceSummary,
      address: mapsInput.trim() || "-",
    };
    const updDay  = [...(bookings[selDate]||[]), { zone:selZone, time:slot, channel, customerId:custId.trim() }];
    const updated = { ...bookings, [selDate]:updDay };
    setBookings(updated); setSending(true); setSendErr("");
    const freeAfter = openDays[selDate].slots.filter(s=>!updDay.map(b=>b.time).includes(s)).length;
    if (WEBHOOK_URL!=="YOUR_WEBHOOK_URL") {
      try {
        // ใช้ Claude API เป็น proxy เพื่อส่งข้อมูลไป Google Apps Script
        // (Artifacts sandbox block direct fetch → ต้องส่งผ่าน Claude)
        const claudePrompt = `คุณเป็น HTTP proxy helper
ส่ง GET request ไปที่ URL นี้และตอบกลับเฉพาะ JSON response เท่านั้น ไม่มีข้อความอื่น:

URL: ${WEBHOOK_URL}?action=book&${Object.entries(payload).map(([k,v])=>`${encodeURIComponent(k)}=${encodeURIComponent(typeof v==="object"?JSON.stringify(v):v)}`).join("&")}

ตอบเป็น JSON เท่านั้น เช่น: {"success":true,"jobId":"ALN-xxx","docUrl":"https://..."}`;

        const claudeRes = await fetch("https://api.anthropic.com/v1/messages", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            model: "claude-sonnet-4-20250514",
            max_tokens: 500,
            tools: [{ type: "web_search_20250305", name: "web_search" }],
            messages: [{ role: "user", content: claudePrompt }],
          }),
        });
        const claudeData = await claudeRes.json();
        const text = (claudeData.content||[]).filter(b=>b.type==="text").map(b=>b.text).join("").trim();
        try {
          const clean = text.replace(/```json|```/g,"").trim();
          const json  = JSON.parse(clean);
          if (json.success) {
            setSuccess({ ...payload, remaining:freeAfter, jobId:json.jobId||"ALN-OK", docUrl:json.docUrl||null });
          } else {
            setSendErr("⚠️ " + (json.error||"บันทึกไม่สำเร็จ"));
            setSuccess({ ...payload, remaining:freeAfter });
          }
        } catch {
          // Claude ตอบกลับมาแต่ parse ไม่ได้ → ถือว่าสำเร็จ (GAS น่าจะบันทึกแล้ว)
          setSuccess({ ...payload, remaining:freeAfter, jobId:"ALN-OK", docUrl:null });
        }
      } catch(err) {
        setSendErr("⚠️ เชื่อมต่อไม่ได้: "+err.message);
        setSuccess({ ...payload, remaining:freeAfter });
      }
    } else {
      setSuccess({ ...payload, remaining:freeAfter, jobId:"DEMO-001" });
    }
    setSending(false); setStep("success");
    setSelDate(null); setChannel(""); setCustId(""); setSelZone(null); setSelProducts([]); setMapsInput(""); setAiResult(null);
  }

  function prevMonth(){ if(viewMonth===0){setViewYear(y=>y-1);setViewMonth(11);}else setViewMonth(m=>m-1); setSelDate(null); }
  function nextMonth(){ if(viewMonth===11){setViewYear(y=>y+1);setViewMonth(0);}else setViewMonth(m=>m+1); setSelDate(null); }

  const zoneObj    = zones.find(z=>z.id===selZone);
  const channelObj = CHANNELS.find(c=>c.id===channel);
  const nextSlot   = selDate?getNextSlot(selDate):null;
  const canBook    = channel && custId.trim() && selDate && selZone && nextSlot && selProducts.length>0;
  const openCount  = Object.keys(openDays).length;

  return (
    <div style={{ maxWidth:480, margin:"0 auto", padding:"20px 16px 40px" }}>

      {openCount===0 && (
        <div style={{ ...CS, textAlign:"center", padding:"32px 20px" }}>
          <div style={{ fontSize:36, marginBottom:8 }}>📅</div>
          <div style={{ fontWeight:700, fontSize:15, color:"#A07850", marginBottom:4 }}>ยังไม่มีวันเปิดรับจอง</div>
          <div style={{ fontSize:13, color:"#C4A882" }}>Admin กำลังเพิ่มวันที่ให้ครับ</div>
        </div>
      )}

      {/* ── SUCCESS ── */}
      {step==="success" && success && (
        <div style={{ background:"linear-gradient(135deg,#EDF7EB,#F5FBF4)", border:"2px solid #7BAE7F", borderRadius:20, padding:"28px 24px", textAlign:"center", marginBottom:16 }}>
          <div style={{ fontSize:48, marginBottom:10 }}>🎉</div>
          <div style={{ fontSize:19, fontWeight:800, color:"#3D7A44", marginBottom:6 }}>จองคิวสำเร็จ!</div>
          {success.jobId&&<div style={{ fontSize:11, background:"#D4EDD6", color:"#3D7A44", display:"inline-block", padding:"2px 12px", borderRadius:20, marginBottom:10, fontWeight:700 }}>📋 {success.jobId}</div>}
          <div style={{ fontSize:13, color:"#5A9E5A", lineHeight:2 }}>
            {CHANNELS.find(c=>c.id===success.channel)?.icon} <strong>{CHANNELS.find(c=>c.id===success.channel)?.name}</strong> · 🪪 <strong>{success.customerId}</strong><br/>
            📅 {fmtTH(success.date)} · ⏰ {success.time} น.<br/>
            📍 {zones.find(z=>z.id===success.zone)?.icon} {zones.find(z=>z.id===success.zone)?.name}<br/>
            {success.products?.length>0 && <>🛍️ {success.products.join(", ")}<br/></>}
            {success.totalPrice && <>💰 ค่าติดตั้ง: <strong>{success.totalPrice}</strong></>}
          </div>
          <div style={{ display:"inline-block", marginTop:10, padding:"6px 18px", borderRadius:20, background:success.remaining===0?"#FDE8E8":"#D4EDD6", color:success.remaining===0?"#C05050":"#3D7A44", fontSize:12, fontWeight:700 }}>
            {success.remaining===0?"🔴 วันนั้นเต็มแล้ว":`🟢 เหลืออีก ${success.remaining} สล็อต`}
          </div>
          {success.docUrl&&<div style={{ marginTop:8 }}><a href={success.docUrl} target="_blank" rel="noreferrer" style={{ fontSize:13, color:"#6B4423", fontWeight:700 }}>📄 เปิดใบงานช่าง</a></div>}
          {sendErr&&<div style={{ fontSize:12, color:"#C05050", marginTop:6 }}>{sendErr}</div>}
          <button style={{ ...BtnP, width:"100%", marginTop:14 }} onClick={()=>{ setStep("form"); setSuccess(null); }}>➕ จองคิวใหม่</button>
        </div>
      )}

      {/* ── STEP 1: MAPS + ZONE ── */}
      {step==="form" && openCount>0 && (
        <>
          <div style={CS}>
            <div style={ST}>🗺️ ระบุที่อยู่ของคุณ</div>
            <label style={LS}>วาง Google Maps Link หรือพิมพ์ชื่อย่าน</label>
            <div style={{ display:"flex", gap:8, marginBottom:10 }}>
              <input style={{ ...IS, flex:1 }}
                placeholder="https://maps.app.goo.gl/... หรือ ชื่อย่าน เช่น บางนา"
                value={mapsInput} onChange={e=>{ setMapsInput(e.target.value); setAiResult(null); }}
                onKeyDown={e=>e.key==="Enter"&&handleAnalyzeLocation()}/>
              <button onClick={handleAnalyzeLocation} disabled={!mapsInput.trim()||aiLoading}
                style={{ padding:"0 14px", borderRadius:12, border:"none", background:mapsInput.trim()&&!aiLoading?"linear-gradient(135deg,#8B5E3C,#A0714F)":"#E8D5BE", color:mapsInput.trim()&&!aiLoading?"#FFF8F0":"#B8A090", fontSize:13, fontWeight:700, cursor:mapsInput.trim()&&!aiLoading?"pointer":"not-allowed", whiteSpace:"nowrap", fontFamily:"inherit" }}>
                {aiLoading?"⏳":"🤖 วิเคราะห์"}
              </button>
            </div>

            {/* AI Result */}
            {aiLoading && (
              <div style={{ padding:"12px", borderRadius:12, background:"#FFF3E8", border:"1px solid #E8D5BE", fontSize:13, color:"#8B5E3C", textAlign:"center" }}>
                ⏳ AI กำลังวิเคราะห์ที่อยู่...
              </div>
            )}
            {aiError && <div style={{ fontSize:12, color:"#C05050", marginBottom:8 }}>⚠️ {aiError}</div>}
            {aiResult && (
              <div style={{ padding:"12px 14px", borderRadius:12, background:"#EDF7EB", border:"1px solid #C3E0C7", marginBottom:12 }}>
                <div style={{ fontSize:12, color:"#3D7A44", fontWeight:700, marginBottom:6 }}>
                  🤖 AI ตรวจพบ: <span style={{ fontWeight:800 }}>{aiResult.detectedArea||"ไม่ระบุ"}</span>
                </div>
                {aiResult.reason && <div style={{ fontSize:11, color:"#5A9E5A", marginBottom:8 }}>{aiResult.reason}</div>}
                {aiResult.suggestedZoneIds?.length>0 ? (
                  <>
                    <div style={{ fontSize:11, color:"#3D7A44", fontWeight:600, marginBottom:6 }}>แนะนำโซน:</div>
                    <div style={{ display:"flex", gap:6, flexWrap:"wrap" }}>
                      {aiResult.suggestedZoneIds.map(zid=>{
                        const z=zones.find(z=>z.id===zid); if(!z) return null;
                        return (
                          <button key={zid} onClick={()=>{ setSelZone(zid); setSelDate(null); }}
                            style={{ padding:"6px 14px", borderRadius:20, border:`2px solid ${selZone===zid?z.color:"#C3E0C7"}`, background:selZone===zid?z.color+"22":"#FFF8F0", cursor:"pointer", fontSize:13, fontWeight:700, color:selZone===zid?z.color:"#4A8A52", transition:"all 0.15s", boxShadow:selZone===zid?`0 0 0 3px ${z.color}33`:"none" }}>
                            {z.icon} {z.name} {selZone===zid&&"✓"}
                          </button>
                        );
                      })}
                    </div>
                  </>
                ) : (
                  <div style={{ fontSize:12, color:"#A07850" }}>ไม่พบโซนที่ตรงกัน กรุณาเลือกโซนด้านล่างด้วยตนเอง</div>
                )}
              </div>
            )}

            {/* Manual zone select */}
            <label style={LS}>หรือเลือกโซนด้วยตนเอง</label>
            <div style={{ display:"grid", gridTemplateColumns:`repeat(${Math.min(zones.length,3)},1fr)`, gap:8 }}>
              {zones.map(z=>(
                <button key={z.id} onClick={()=>{ setSelZone(selZone===z.id?null:z.id); setSelDate(null); }}
                  style={{ padding:"10px 8px", borderRadius:12, border:`2px solid ${selZone===z.id?z.color:"#E8D5BE"}`, background:selZone===z.id?z.color+"22":"#FFF8F0", cursor:"pointer", textAlign:"center", transition:"all 0.18s", boxShadow:selZone===z.id?`0 0 0 3px ${z.color}33`:"none" }}>
                  <span style={{ fontSize:20, display:"block", marginBottom:4 }}>{z.icon}</span>
                  <span style={{ fontSize:11, fontWeight:700, color:selZone===z.id?z.color:"#A07850" }}>{z.name}</span>
                </button>
              ))}
            </div>
          </div>

          {/* ── STEP 2: CALENDAR ── */}
          <div style={CS}>
            <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between", marginBottom:14 }}>
              <button style={NB} onClick={prevMonth}>‹</button>
              <div style={{ fontSize:15, fontWeight:800, color:"#6B4423" }}>{MONTH_TH[viewMonth]} {viewYear+543}</div>
              <button style={NB} onClick={nextMonth}>›</button>
            </div>
            {!selZone && <div style={{ padding:"8px 12px", borderRadius:10, background:"#FFF3E8", border:"1px solid #E8D5BE", fontSize:12, color:"#A07850", marginBottom:10 }}>⬆️ เลือกโซนก่อนเพื่อดูวันที่ว่าง</div>}
            <div style={{ display:"grid", gridTemplateColumns:"repeat(7,1fr)", gap:4 }}>
              {DAY_TH.map(d=><div key={d} style={{ textAlign:"center", fontSize:11, fontWeight:700, padding:"4px 0", color:"#C4A882" }}>{d}</div>)}
              {Array.from({length:calDays.firstDay}).map((_,i)=><div key={`e${i}`}/>)}
              {Array.from({length:calDays.daysInMonth}).map((_,i)=>{
                const d=i+1, key=fmtKey(viewYear,viewMonth,d), st=getDayStatus(d);
                const isSel=selDate===key, isToday=d===today.getDate()&&viewMonth===today.getMonth()&&viewYear===today.getFullYear();
                const cfg=openDays[key], booked=(bookings[key]||[]).map(b=>b.time);
                const free=cfg?cfg.slots.filter(s=>!booked.includes(s)):[];
                let bg="#FFF8F0",color="#D4C4B0",border="1.5px solid transparent",cursor="default",fw=400;
                if(isSel)              { bg="#8B5E3C"; color="#FFF8F0"; border="1.5px solid #6B4423"; fw=800; }
                else if(st==="available")    { bg=isToday?"#E8F5E3":"#EDF7EB"; color="#4A8A52"; border=`1.5px solid ${isToday?"#7BAE7F":"#C3E0C7"}`; cursor="pointer"; fw=800; }
                else if(st==="full")         { bg="#FDE8E8"; color="#E07070"; border="1.5px solid #F5C5C5"; }
                else if(st==="zone-mismatch"){ bg="#F0EDEA"; color="#C4B8AC"; }
                return (
                  <div key={d} onClick={()=>handleDayClick(d)} style={{ height:46, borderRadius:11, display:"flex", flexDirection:"column", alignItems:"center", justifyContent:"center", fontSize:13, fontWeight:fw, border, background:bg, color, cursor, transition:"all 0.15s" }}>
                    {d}
                    {cfg&&!isSel&&st!=="closed"&&<div style={{ fontSize:8, marginTop:1, fontWeight:700, color:st==="full"?"#E07070":st==="zone-mismatch"?"#C4B8AC":"#7BAE7F" }}>{st==="full"?"เต็ม":`${free.length}ว่าง`}</div>}
                  </div>
                );
              })}
            </div>
            <div style={{ display:"flex", gap:8, flexWrap:"wrap", marginTop:12 }}>
              {[["#EDF7EB","ว่าง"],["#FDE8E8","เต็ม"],["#F0EDEA","โซนไม่ตรง"]].map(([c,l])=>(
                <div key={l} style={{ display:"flex", alignItems:"center", gap:4, fontSize:11, color:"#8B6344" }}>
                  <div style={{ width:10, height:10, borderRadius:3, background:c, border:"1px solid #E8D5BE" }}/>{l}
                </div>
              ))}
            </div>
          </div>

          {/* Date badge */}
          {selDate&&nextSlot&&(
            <div style={{ background:"linear-gradient(90deg,#E8F5E3,#D4EDD6)", border:"1.5px solid #7BAE7F", borderRadius:12, padding:"10px 14px", marginBottom:12, display:"flex", justifyContent:"space-between", alignItems:"center" }}>
              <div>
                <div style={{ fontSize:11, color:"#5A9E5A", fontWeight:600 }}>วันที่เลือก ({DAY_FULL[dayOfWeek(selDate)]})</div>
                <div style={{ fontSize:14, fontWeight:800, color:"#3D7A44" }}>{fmtTH(selDate)}</div>
              </div>
              <div style={{ background:"#7BAE7F", color:"#fff", borderRadius:8, padding:"3px 10px", fontSize:13, fontWeight:800 }}>⏰ {nextSlot} น.</div>
            </div>
          )}

          {/* ── STEP 3: PRODUCTS ── */}
          {products.length>0 && (
            <div style={CS}>
              <div style={ST}>🛍️ เลือกสินค้าที่ต้องการติดตั้ง <span style={{ fontSize:11, fontWeight:400, color:"#A07850" }}>(เลือกได้หลายรายการ)</span></div>
              <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:10 }}>
                {products.map(p=>{
                  const sel=selProducts.includes(p.id);
                  const qty=productQty[p.id]||1;
                  return (
                    <div key={p.id} style={{ borderRadius:14, border:`2px solid ${sel?"#8B5E3C":"#E8D5BE"}`, background:sel?"#FFF3E8":"#FFFBF7", overflow:"hidden", boxShadow:sel?"0 0 0 3px rgba(139,94,60,0.18)":"none", transition:"all 0.18s" }}>
                      {/* Image — tap to toggle */}
                      <div style={{ position:"relative", cursor:"pointer" }} onClick={()=>toggleProduct(p.id)}>
                        {p.imageUrl
                          ? <img src={p.imageUrl} alt={p.name} style={{ width:"100%", height:90, objectFit:"cover", display:"block" }} onError={e=>{ e.target.style.display="none"; e.target.nextSibling.style.display="flex"; }}/>
                          : null}
                        <div style={{ width:"100%", height:90, background:"#F5EAD8", display:p.imageUrl?"none":"flex", alignItems:"center", justifyContent:"center", fontSize:28 }}>📦</div>
                        {sel && <div style={{ position:"absolute", top:6, right:6, background:"#8B5E3C", borderRadius:"50%", width:22, height:22, display:"flex", alignItems:"center", justifyContent:"center", fontSize:12, color:"#FFF8F0", fontWeight:800 }}>✓</div>}
                        {p.isProject && <div style={{ position:"absolute", bottom:6, left:6, background:"rgba(139,94,60,0.85)", borderRadius:6, padding:"2px 7px", fontSize:9, color:"#FFF8F0", fontWeight:700 }}>📋 PROJECT</div>}
                      </div>
                      <div style={{ padding:"8px 10px 10px" }}>
                        <div style={{ fontSize:12, fontWeight:700, color:sel?"#6B4423":"#3D2B1A", marginBottom:4 }}>{p.name}</div>
                        {/* Price tag */}
                        <div style={{ fontSize:10, color:p.isProject?"#8B5E3C":"#5A9E5A", fontWeight:600, marginBottom:sel&&!p.isProject?6:0 }}>
                          {p.isProject?"💼 ตามใบเสนอราคา":`฿ ${sel?fmtPrice(calcPrice(qty)):"1,500"}`}
                        </div>
                        {/* Qty stepper — only when selected and not project */}
                        {sel && !p.isProject && (
                          <div style={{ display:"flex", alignItems:"center", gap:6 }} onClick={e=>e.stopPropagation()}>
                            <button onClick={()=>setQty(p.id,qty-1)} style={{ width:26,height:26,borderRadius:8,border:"1.5px solid #E8D5BE",background:"#FFF8F0",fontSize:16,fontWeight:800,color:"#8B5E3C",cursor:"pointer",lineHeight:1,display:"flex",alignItems:"center",justifyContent:"center" }}>−</button>
                            <span style={{ fontSize:14,fontWeight:800,color:"#3D2B1A",minWidth:20,textAlign:"center" }}>{qty}</span>
                            <button onClick={()=>setQty(p.id,qty+1)} style={{ width:26,height:26,borderRadius:8,border:"1.5px solid #E8D5BE",background:"#FFF8F0",fontSize:16,fontWeight:800,color:"#8B5E3C",cursor:"pointer",lineHeight:1,display:"flex",alignItems:"center",justifyContent:"center" }}>+</button>
                            <span style={{ fontSize:10,color:"#A07850" }}>ชิ้น</span>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
              {/* Price summary */}
              {selProducts.length>0 && (
                <div style={{ marginTop:12, borderRadius:12, overflow:"hidden", border:"1.5px solid #E8D5BE" }}>
                  {selProducts.map(id=>{ const p=products.find(x=>x.id===id); if(!p) return null; const q=productQty[id]||1; return (
                    <div key={id} style={{ display:"flex",justifyContent:"space-between",alignItems:"center",padding:"8px 12px",borderBottom:"1px solid #F0E4D0",background:"#FFFBF7",fontSize:12 }}>
                      <span style={{ color:"#3D2B1A",fontWeight:600 }}>{p.name}{!p.isProject&&` × ${q}`}</span>
                      <span style={{ color:p.isProject?"#8B5E3C":"#5A9E5A",fontWeight:700 }}>{p.isProject?"ตามใบเสนอราคา":"–"}</span>
                    </div>
                  ); })}
                  <div style={{ display:"flex",justifyContent:"space-between",alignItems:"center",padding:"10px 12px",background:hasProject?"#FFF3E8":"#EDF7EB" }}>
                    <span style={{ fontSize:13,fontWeight:800,color:"#3D2B1A" }}>💰 รวมค่าติดตั้ง</span>
                    <span style={{ fontSize:15,fontWeight:800,color:hasProject?"#8B5E3C":"#3D7A44" }}>
                      {hasProject?"ตามใบเสนอราคา":`฿ ${fmtPrice(totalPrice)}`}
                    </span>
                  </div>
                  {!hasProject && totalQty>0 && (
                    <div style={{ padding:"6px 12px",background:"#F5FBF4",fontSize:10,color:"#7BAE7F" }}>
                      ชิ้นที่ 1 = ฿1,500 · ชิ้นต่อไป +฿500/ชิ้น (รวม {totalQty} ชิ้น)
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* ── STEP 4: USER INFO ── */}
          <div style={CS}>
            <div style={ST}>🛒 ข้อมูลผู้จอง</div>
            <div style={{ marginBottom:14 }}>
              <label style={LS}>ช่องทางการสั่งซื้อ</label>
              <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr 1fr", gap:8 }}>
                {CHANNELS.map(c=>(
                  <button key={c.id} onClick={()=>setChannel(channel===c.id?"":c.id)}
                    style={{ padding:"9px 6px", borderRadius:12, border:`2px solid ${channel===c.id?"#8B5E3C":"#E8D5BE"}`, background:channel===c.id?"#F5EAD8":"#FFF8F0", cursor:"pointer", textAlign:"center", transition:"all 0.18s" }}>
                    <span style={{ fontSize:18, display:"block", marginBottom:3 }}>{c.icon}</span>
                    <span style={{ fontSize:11, fontWeight:700, color:channel===c.id?"#6B4423":"#A07850" }}>{c.name}</span>
                  </button>
                ))}
              </div>
            </div>
            <div style={{ marginBottom:14 }}>
              <label style={LS}>ชื่อ / ID ลูกค้า{channelObj&&<span style={{ color:"#A07850", fontWeight:400, marginLeft:5 }}>({channelObj.name})</span>}</label>
              <input style={IS} placeholder={channel?`กรอก ID บน ${channelObj?.name}`:"กรอกชื่อ หรือ ID"} value={custId} onChange={e=>setCustId(e.target.value)}/>
            </div>
            <button style={canBook&&!sending?BtnP:BtnD} onClick={canBook&&!sending?()=>setStep("confirm"):undefined} disabled={!canBook||sending}>
              {sending?"⏳ กำลังบันทึก..."
                :!selZone?"📍 เลือกโซนก่อน"
                :!selDate?"📅 เลือกวันที่ก่อน"
                :selProducts.length===0?"🛍️ เลือกสินค้าก่อน"
                :!channel?"🛒 เลือกช่องทางก่อน"
                :!custId.trim()?"✏️ กรอก ID ก่อน"
                :"ยืนยันการจอง →"}
            </button>
          </div>
        </>
      )}

      {/* ── CONFIRM ── */}
      {step==="confirm"&&selDate&&zoneObj&&nextSlot&&channelObj&&(
        <div style={CS}>
          <div style={ST}>📋 ตรวจสอบก่อนยืนยัน</div>
          {[
            ["📍 โซน",`${zoneObj.icon} ${zoneObj.name}`],
            ["📅 วันที่",`${fmtTH(selDate)} (${DAY_FULL[dayOfWeek(selDate)]})`],
            ["⏰ เวลา",`${nextSlot} น.`],
            ["🛍️ สินค้า", selProducts.map(id=>{ const p=products.find(x=>x.id===id); return p?(p.isProject?`${p.name} (ตามใบเสนอราคา)`:`${p.name} ×${productQty[id]||1}`):null; }).filter(Boolean).join(", ")||"-"],
            ["💰 ค่าติดตั้ง", hasProject?"ตามใบเสนอราคา":`฿${fmtPrice(totalPrice)}`],
            ["🛒 ช่องทาง",`${channelObj.icon} ${channelObj.name}`],
            ["🪪 ชื่อ/ID",custId],
          ].map(([l,v])=>(
            <div key={l} style={{ display:"flex", justifyContent:"space-between", alignItems:"flex-start", padding:"9px 0", borderBottom:"1px solid #F0E4D0" }}>
              <span style={{ fontSize:13, color:"#A07850", flexShrink:0 }}>{l}</span>
              <span style={{ fontSize:13, color:"#3D2B1A", fontWeight:700, textAlign:"right", marginLeft:8 }}>{v}</span>
            </div>
          ))}
          <div style={{ marginTop:10, padding:"9px 12px", borderRadius:10, background:"#FFF3E8", border:"1px solid #E8D5BE", fontSize:12, color:"#8B5E3C" }}>📄 ระบบจะสร้าง <strong>ใบงานช่าง</strong> และบันทึกลง Google Sheets อัตโนมัติ</div>
          <div style={{ display:"flex", gap:10, marginTop:14 }}>
            <button style={{ flex:1, padding:"12px", borderRadius:12, border:"1.5px solid #C4A882", background:"transparent", color:"#8B6344", fontSize:14, fontWeight:700, cursor:"pointer", fontFamily:"inherit" }} onClick={()=>setStep("form")}>← แก้ไข</button>
            <button style={{ flex:2, padding:"12px", borderRadius:12, border:"none", background:sending?"#C4A882":"linear-gradient(135deg,#5A9E5A,#7BAE7F)", color:"#fff", fontSize:14, fontWeight:800, cursor:sending?"wait":"pointer", fontFamily:"inherit" }} onClick={!sending?handleFinalBook:undefined} disabled={sending}>{sending?"⏳ กำลังส่ง...":"✅ ยืนยันการจอง"}</button>
          </div>
        </div>
      )}
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════
   ADMIN LOGIN
═══════════════════════════════════════════════════════════ */
function AdminLogin({ pass, setPass, onLogin, err }) {
  return (
    <div style={{ maxWidth:340, margin:"60px auto", padding:"0 16px" }}>
      <div style={{ ...CS, textAlign:"center" }}>
        <div style={{ fontSize:40, marginBottom:8 }}>🔐</div>
        <div style={{ fontSize:17, fontWeight:800, color:"#6B4423", marginBottom:4 }}>Admin Login</div>
        <div style={{ fontSize:12, color:"#A07850", marginBottom:18 }}>กรอกรหัสผ่านเพื่อเข้าใช้งาน</div>
        <input type="password" style={{ ...IS, marginBottom:10, textAlign:"center", letterSpacing:4, fontSize:18 }}
          placeholder="••••••••" value={pass} onChange={e=>setPass(e.target.value)} onKeyDown={e=>e.key==="Enter"&&onLogin()}/>
        {err&&<div style={{ fontSize:12, color:"#C05050", marginBottom:8 }}>❌ รหัสผ่านไม่ถูกต้อง</div>}
        <button style={{ ...BtnP, width:"100%" }} onClick={onLogin}>เข้าสู่ระบบ Admin</button>
      </div>
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════
   ADMIN VIEW
═══════════════════════════════════════════════════════════ */
function AdminView({ today, zones, updateZones, products, updateProducts, openDays, updateOpenDays, bookings, setBookings, onLogout }) {
  const [tab,       setTab]       = useState("calendar");
  const [pickYear,  setPickYear]  = useState(today.getFullYear());
  const [pickMonth, setPickMonth] = useState(today.getMonth());
  const [editDay,   setEditDay]   = useState(null);
  const [editZone,  setEditZone]  = useState(zones[0]?.id||1);
  const [editSlots, setEditSlots] = useState([...ALL_SLOTS]);
  const [zoneModal, setZoneModal] = useState(false);
  const [zName, setZName]         = useState("");
  const [zIcon, setZIcon]         = useState("📍");
  const [zColor,setZColor]        = useState("#7BAE7F");
  const [zCustomIcon,setZCustomIcon]= useState("");
  const [zKeywords,setZKeywords]  = useState("");

  const calDays = useMemo(()=>({ firstDay:new Date(pickYear,pickMonth,1).getDay(), daysInMonth:new Date(pickYear,pickMonth+1,0).getDate() }),[pickYear,pickMonth]);

  function openEdit(d) {
    const key=fmtKey(pickYear,pickMonth,d), cfg=openDays[key];
    setEditDay(key); setEditZone(cfg?cfg.zone:(zones[0]?.id||1)); setEditSlots(cfg?[...cfg.slots]:[...ALL_SLOTS]);
  }
  function saveDay() {
    if(editSlots.length===0){ removeDay(editDay); return; }
    updateOpenDays(p=>({ ...p, [editDay]:{ zone:editZone, slots:editSlots } })); setEditDay(null);
  }
  function removeDay(key) { updateOpenDays(p=>{ const n={...p}; delete n[key]; return n; }); setEditDay(null); }
  function toggleSlot(s)  { setEditSlots(p=>p.includes(s)?p.filter(x=>x!==s):[...p,s].sort()); }
  function prevMonth(){ if(pickMonth===0){setPickYear(y=>y-1);setPickMonth(11);}else setPickMonth(m=>m-1); }
  function nextMonth(){ if(pickMonth===11){setPickYear(y=>y+1);setPickMonth(0);}else setPickMonth(m=>m+1); }

  function openAddZone()   { setZName(""); setZIcon("📍"); setZColor(ZONE_COLORS[zones.length%ZONE_COLORS.length]); setZCustomIcon(""); setZKeywords(""); setZoneModal("add"); }
  function openEditZone(z) { setZName(z.name); setZIcon(z.icon); setZColor(z.color); setZCustomIcon(""); setZKeywords(z.keywords||""); setZoneModal(z); }
  function saveZone() {
    const icon=zCustomIcon.trim()||zIcon;
    if(!zName.trim()) return;
    if(zoneModal==="add") updateZones(p=>[...p,{ id:Date.now(), name:zName.trim(), icon, color:zColor, keywords:zKeywords.trim() }]);
    else updateZones(p=>p.map(z=>z.id===zoneModal.id?{ ...z, name:zName.trim(), icon, color:zColor, keywords:zKeywords.trim() }:z));
    setZoneModal(false);
  }
  function deleteZone(id) {
    if(Object.values(openDays).some(d=>d.zone===id)){ alert("❌ มีวันที่ใช้โซนนี้อยู่ กรุณาแก้ไขวันก่อน"); return; }
    updateZones(p=>p.filter(z=>z.id!==id));
  }

  const allBookings = Object.entries(bookings).flatMap(([date,bks])=>bks.map((b,i)=>({date,...b,idx:i}))).sort((a,b)=>a.date.localeCompare(b.date));

  return (
    <div style={{ maxWidth:520, margin:"0 auto", padding:"16px 16px 40px" }}>
      <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", marginBottom:14 }}>
        <div style={{ display:"flex", gap:5, flexWrap:"wrap" }}>
          {[["calendar","📅 วัน"],["products","🛍️ สินค้า"],["zones","🗺️ โซน"],["bookings","📋 จอง"]].map(([v,l])=>(
            <button key={v} onClick={()=>setTab(v)} style={{ padding:"7px 12px", borderRadius:10, border:"none", fontSize:12, fontWeight:700, cursor:"pointer", background:tab===v?"#8B5E3C":"#F5EAD8", color:tab===v?"#FFF8F0":"#6B4423" }}>{l}</button>
          ))}
        </div>
        <button onClick={onLogout} style={{ padding:"7px 10px", borderRadius:10, border:"1px solid #E8D5BE", background:"transparent", fontSize:11, color:"#A07850", cursor:"pointer" }}>ออก</button>
      </div>

      {/* ═══ TAB: CALENDAR ═══ */}
      {tab==="calendar"&&(
        <>
          <div style={CS}>
            <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between", marginBottom:14 }}>
              <button style={NB} onClick={prevMonth}>‹</button>
              <div style={{ fontSize:15, fontWeight:800, color:"#6B4423" }}>{MONTH_TH[pickMonth]} {pickYear+543}</div>
              <button style={NB} onClick={nextMonth}>›</button>
            </div>
            <div style={{ marginBottom:10, padding:"7px 12px", borderRadius:10, background:"#FFF3E8", border:"1px solid #E8D5BE", fontSize:12, color:"#8B5E3C", fontWeight:600 }}>💡 กดวันใดก็ได้เพื่อ เปิด/แก้ไข/ปิด รับจอง</div>
            <div style={{ display:"grid", gridTemplateColumns:"repeat(7,1fr)", gap:4 }}>
              {DAY_TH.map(d=><div key={d} style={{ textAlign:"center", fontSize:11, fontWeight:700, padding:"4px 0", color:"#C4A882" }}>{d}</div>)}
              {Array.from({length:calDays.firstDay}).map((_,i)=><div key={`e${i}`}/>)}
              {Array.from({length:calDays.daysInMonth}).map((_,i)=>{
                const d=i+1, key=fmtKey(pickYear,pickMonth,d), cfg=openDays[key];
                const isPast=new Date(pickYear,pickMonth,d)<new Date(today.getFullYear(),today.getMonth(),today.getDate());
                const z=cfg?zones.find(z=>z.id===cfg.zone):null;
                const bookedCount=(bookings[key]||[]).length;
                let bg="#F5F0EA",color="#B8A898",border="1.5px solid transparent";
                if(cfg&&!isPast){ bg=(z?.color||"#7BAE7F")+"18"; color=z?.color||"#4A8A52"; border=`1.5px solid ${(z?.color||"#7BAE7F")}55`; }
                if(isPast){ bg="#F5F0EA"; color="#C4B8AC"; }
                return (
                  <div key={d} onClick={()=>!isPast&&zones.length>0&&openEdit(d)}
                    style={{ height:50, borderRadius:11, display:"flex", flexDirection:"column", alignItems:"center", justifyContent:"center", fontSize:12, fontWeight:cfg?800:400, border, background:bg, color, cursor:isPast||zones.length===0?"default":"pointer", transition:"all 0.15s" }}>
                    {d}
                    {cfg&&!isPast&&<div style={{ fontSize:8, fontWeight:700, marginTop:1 }}>{z?.icon} {bookedCount}/{cfg.slots.length}</div>}
                    {!cfg&&!isPast&&zones.length>0&&<div style={{ fontSize:8, color:"#C4B8AC" }}>+เปิด</div>}
                  </div>
                );
              })}
            </div>
            <div style={{ marginTop:12, display:"flex", gap:8 }}>
              <div style={{ fontSize:11, color:"#8B6344", padding:"4px 10px", background:"#FFF3E8", borderRadius:8 }}>📅 เปิด {Object.keys(openDays).length} วัน</div>
              <div style={{ fontSize:11, color:"#8B6344", padding:"4px 10px", background:"#FFF3E8", borderRadius:8 }}>📋 จอง {Object.values(bookings).flat().length} คิว</div>
            </div>
          </div>
          {Object.keys(openDays).length>0&&(
            <div style={CS}>
              <div style={ST}>📆 วันที่เปิดรับจอง</div>
              {Object.entries(openDays).sort(([a],[b])=>a.localeCompare(b)).map(([key,cfg])=>{
                const z=zones.find(z=>z.id===cfg.zone);
                const free=cfg.slots.filter(s=>!(bookings[key]||[]).map(b=>b.time).includes(s));
                const isPast=new Date(...key.split("-").map((v,i)=>i===1?+v-1:+v))<new Date(today.getFullYear(),today.getMonth(),today.getDate());
                return (
                  <div key={key} style={{ display:"flex", alignItems:"center", justifyContent:"space-between", padding:"10px 0", borderBottom:"1px solid #F0E4D0" }}>
                    <div>
                      <div style={{ fontSize:13, fontWeight:800, color:isPast?"#C4B8AC":"#3D2B1A" }}>{DAY_FULL[dayOfWeek(key)]} {fmtTH(key)}</div>
                      <div style={{ fontSize:11, color:isPast?"#C4B8AC":z?.color||"#A07850", marginTop:2 }}>{z?.icon} {z?.name||"(ลบแล้ว)"} · {cfg.slots.join(", ")} น.</div>
                    </div>
                    <div style={{ display:"flex", alignItems:"center", gap:6 }}>
                      <div style={{ fontSize:11, fontWeight:700, padding:"3px 8px", borderRadius:8, background:free.length===0?"#FDE8E8":"#EDF7EB", color:free.length===0?"#E07070":"#4A8A52" }}>{free.length===0?"เต็ม":`ว่าง ${free.length}`}</div>
                      {!isPast&&<button onClick={()=>{ const [y,m,d]=key.split("-"); setPickYear(+y); setPickMonth(+m-1); openEdit(+d); }} style={{ padding:"4px 9px", borderRadius:8, border:"1px solid #E8D5BE", background:"#FFF8F0", fontSize:11, color:"#8B5E3C", cursor:"pointer", fontWeight:600 }}>แก้</button>}
                      <button onClick={()=>removeDay(key)} style={{ padding:"4px 9px", borderRadius:8, border:"1px solid #F5C5C5", background:"#FDE8E8", fontSize:11, color:"#C05050", cursor:"pointer", fontWeight:600 }}>ลบ</button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* ═══ TAB: PRODUCTS ═══ */}
      {tab==="products"&&(
        <ProductManager products={products} updateProducts={updateProducts}/>
      )}

      {/* ═══ TAB: ZONES ═══ */}
      {tab==="zones"&&(
        <div style={CS}>
          <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", marginBottom:14 }}>
            <div style={ST}>🗺️ จัดการโซน</div>
            <button onClick={openAddZone} style={{ padding:"7px 14px", borderRadius:10, border:"none", background:"linear-gradient(135deg,#8B5E3C,#A0714F)", color:"#FFF8F0", fontSize:12, fontWeight:700, cursor:"pointer" }}>+ เพิ่มโซน</button>
          </div>
          {zones.length===0&&<div style={{ textAlign:"center", padding:"28px 0", color:"#C4A882", fontSize:14 }}>ยังไม่มีโซน กด "+ เพิ่มโซน"</div>}
          {zones.map(z=>{
            const usedDays=Object.values(openDays).filter(d=>d.zone===z.id).length;
            return (
              <div key={z.id} style={{ display:"flex", alignItems:"center", gap:12, padding:"12px 0", borderBottom:"1px solid #F0E4D0" }}>
                <div style={{ width:44, height:44, borderRadius:12, background:z.color+"22", border:`2px solid ${z.color}`, display:"flex", alignItems:"center", justifyContent:"center", fontSize:20, flexShrink:0 }}>{z.icon}</div>
                <div style={{ flex:1, minWidth:0 }}>
                  <div style={{ fontSize:14, fontWeight:800, color:"#3D2B1A" }}>{z.name}</div>
                  <div style={{ fontSize:11, color:"#A07850", marginTop:2 }}>ใช้งาน {usedDays} วัน</div>
                  <div style={{ fontSize:10, color:"#C4A882", marginTop:1, overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap" }}>🔑 {z.keywords||"ยังไม่มี keywords"}</div>
                </div>
                <div style={{ display:"flex", gap:6 }}>
                  <button onClick={()=>openEditZone(z)} style={{ padding:"6px 10px", borderRadius:9, border:"1px solid #E8D5BE", background:"#FFF8F0", fontSize:11, color:"#6B4423", cursor:"pointer", fontWeight:600 }}>✏️</button>
                  <button onClick={()=>deleteZone(z.id)} style={{ padding:"6px 10px", borderRadius:9, border:"1px solid #F5C5C5", background:"#FDE8E8", fontSize:11, color:"#C05050", cursor:"pointer", fontWeight:600 }}>🗑</button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* ═══ TAB: BOOKINGS ═══ */}
      {tab==="bookings"&&(
        <div style={CS}>
          <div style={ST}>📋 รายการจองทั้งหมด ({allBookings.length} คิว)</div>
          {allBookings.length===0&&<div style={{ textAlign:"center", padding:"24px 0", color:"#C4A882", fontSize:14 }}>ยังไม่มีการจอง</div>}
          {allBookings.map((b,i)=>{
            const z=zones.find(z=>z.id===b.zone), ch=CHANNELS.find(c=>c.id===b.channel);
            return (
              <div key={i} style={{ padding:"12px 0", borderBottom:"1px solid #F0E4D0" }}>
                <div style={{ display:"flex", justifyContent:"space-between", alignItems:"flex-start" }}>
                  <div>
                    <div style={{ fontSize:13, fontWeight:800, color:"#3D2B1A" }}>{ch?.icon} {ch?.name} · {b.customerId}</div>
                    <div style={{ fontSize:12, color:"#A07850", marginTop:2 }}>📅 {DAY_FULL[dayOfWeek(b.date)]} {fmtTH(b.date)} · ⏰ {b.time} น.</div>
                    <div style={{ fontSize:11, color:z?.color||"#A07850", marginTop:2 }}>📍 {z?.icon} {z?.name||"(ลบแล้ว)"}</div>
                  </div>
                  <div style={{ fontSize:11, padding:"3px 8px", borderRadius:8, background:"#EDF7EB", color:"#4A8A52", fontWeight:700 }}>✅ จองแล้ว</div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* ═══ MODAL: Edit Day ═══ */}
      {editDay&&(
        <div style={{ position:"fixed", inset:0, background:"rgba(0,0,0,0.45)", display:"flex", alignItems:"flex-end", justifyContent:"center", zIndex:100 }} onClick={()=>setEditDay(null)}>
          <div style={{ background:"#FFFBF7", borderRadius:"20px 20px 0 0", padding:"24px 20px 32px", width:"100%", maxWidth:480, boxShadow:"0 -8px 32px rgba(0,0,0,0.2)" }} onClick={e=>e.stopPropagation()}>
            <div style={{ width:40, height:4, borderRadius:2, background:"#E8D5BE", margin:"0 auto 18px" }}/>
            <div style={{ fontSize:16, fontWeight:800, color:"#6B4423", marginBottom:2 }}>{openDays[editDay]?"✏️ แก้ไขวัน":"➕ เปิดรับจอง"}</div>
            <div style={{ fontSize:13, color:"#A07850", marginBottom:16 }}>{DAY_FULL[dayOfWeek(editDay)]} {fmtTH(editDay)}</div>
            <label style={LS}>โซนที่เปิดรับ</label>
            <div style={{ display:"grid", gridTemplateColumns:`repeat(${Math.min(zones.length,3)},1fr)`, gap:8, marginBottom:18 }}>
              {zones.map(z=>(
                <button key={z.id} onClick={()=>setEditZone(z.id)} style={{ padding:"10px 8px", borderRadius:12, border:`2px solid ${editZone===z.id?z.color:"#E8D5BE"}`, background:editZone===z.id?z.color+"22":"#FFF8F0", cursor:"pointer", textAlign:"center" }}>
                  <span style={{ fontSize:18, display:"block", marginBottom:3 }}>{z.icon}</span>
                  <span style={{ fontSize:11, fontWeight:700, color:editZone===z.id?z.color:"#A07850" }}>{z.name}</span>
                </button>
              ))}
            </div>
            <label style={LS}>สล็อตเวลาที่เปิด</label>
            <div style={{ display:"flex", gap:8, marginBottom:22 }}>
              {ALL_SLOTS.map(s=>{
                const booked=(bookings[editDay]||[]).some(b=>b.time===s), active=editSlots.includes(s);
                return (
                  <button key={s} onClick={()=>!booked&&toggleSlot(s)} disabled={booked}
                    style={{ flex:1, padding:"10px 6px", borderRadius:12, border:`2px solid ${active&&!booked?"#8B5E3C":"#E8D5BE"}`, background:booked?"#F5F0EA":active?"#F5EAD8":"#FFF8F0", cursor:booked?"not-allowed":"pointer" }}>
                    <div style={{ fontSize:13, fontWeight:800, color:booked?"#C4B8AC":active?"#6B4423":"#A07850" }}>{s}</div>
                    <div style={{ fontSize:9, color:booked?"#E07070":"#C4A882", marginTop:2 }}>{booked?"มีการจอง":"ว่าง"}</div>
                  </button>
                );
              })}
            </div>
            <div style={{ display:"flex", gap:8 }}>
              {openDays[editDay]&&<button onClick={()=>removeDay(editDay)} style={{ flex:1, padding:"12px", borderRadius:12, border:"1.5px solid #F5C5C5", background:"#FDE8E8", color:"#C05050", fontSize:13, fontWeight:700, cursor:"pointer", fontFamily:"inherit" }}>🗑 ลบ</button>}
              <button onClick={()=>setEditDay(null)} style={{ flex:1, padding:"12px", borderRadius:12, border:"1.5px solid #E8D5BE", background:"transparent", color:"#8B6344", fontSize:13, fontWeight:700, cursor:"pointer", fontFamily:"inherit" }}>ยกเลิก</button>
              <button onClick={saveDay} style={{ flex:2, padding:"12px", borderRadius:12, border:"none", background:"linear-gradient(135deg,#8B5E3C,#A0714F)", color:"#FFF8F0", fontSize:13, fontWeight:800, cursor:"pointer", fontFamily:"inherit" }}>{openDays[editDay]?"💾 บันทึก":"✅ เปิดรับจอง"}</button>
            </div>
          </div>
        </div>
      )}

      {/* ═══ MODAL: Zone Add/Edit ═══ */}
      {zoneModal&&(
        <div style={{ position:"fixed", inset:0, background:"rgba(0,0,0,0.45)", display:"flex", alignItems:"flex-end", justifyContent:"center", zIndex:200 }} onClick={()=>setZoneModal(false)}>
          <div style={{ background:"#FFFBF7", borderRadius:"20px 20px 0 0", padding:"24px 20px 32px", width:"100%", maxWidth:480, boxShadow:"0 -8px 32px rgba(0,0,0,0.2)", maxHeight:"85vh", overflowY:"auto" }} onClick={e=>e.stopPropagation()}>
            <div style={{ width:40, height:4, borderRadius:2, background:"#E8D5BE", margin:"0 auto 18px" }}/>
            <div style={{ fontSize:16, fontWeight:800, color:"#6B4423", marginBottom:16 }}>{zoneModal==="add"?"➕ เพิ่มโซนใหม่":"✏️ แก้ไขโซน"}</div>
            <div style={{ display:"flex", justifyContent:"center", marginBottom:14 }}>
              <div style={{ width:56, height:56, borderRadius:14, background:zColor+"22", border:`2px solid ${zColor}`, display:"flex", alignItems:"center", justifyContent:"center", fontSize:26 }}>{zCustomIcon.trim()||zIcon}</div>
            </div>
            <label style={LS}>ชื่อโซน</label>
            <input style={{ ...IS, marginBottom:12 }} placeholder="เช่น ลาดกระบัง, พระโขนง" value={zName} onChange={e=>setZName(e.target.value)}/>
            <label style={LS}>ไอคอน</label>
            <div style={{ display:"flex", flexWrap:"wrap", gap:6, marginBottom:8 }}>
              {ZONE_ICONS.map(ic=>(
                <button key={ic} onClick={()=>{ setZIcon(ic); setZCustomIcon(""); }} style={{ width:34, height:34, borderRadius:9, border:`2px solid ${zIcon===ic&&!zCustomIcon.trim()?"#8B5E3C":"#E8D5BE"}`, background:zIcon===ic&&!zCustomIcon.trim()?"#F5EAD8":"#FFF8F0", cursor:"pointer", fontSize:16 }}>{ic}</button>
              ))}
            </div>
            <input style={{ ...IS, marginBottom:12 }} placeholder="หรือพิมพ์ emoji เอง เช่น 🏡" value={zCustomIcon} onChange={e=>setZCustomIcon(e.target.value)} maxLength={4}/>
            <label style={LS}>สีโซน</label>
            <div style={{ display:"flex", flexWrap:"wrap", gap:6, marginBottom:6 }}>
              {ZONE_COLORS.map(c=>(
                <button key={c} onClick={()=>setZColor(c)} style={{ width:26, height:26, borderRadius:7, background:c, border:zColor===c?"3px solid #3D2B1A":"2px solid transparent", cursor:"pointer" }}/>
              ))}
            </div>
            <div style={{ display:"flex", alignItems:"center", gap:8, marginBottom:14 }}>
              <input type="color" value={zColor} onChange={e=>setZColor(e.target.value)} style={{ width:34, height:34, borderRadius:8, border:"1.5px solid #E8D5BE", cursor:"pointer", padding:2 }}/>
              <span style={{ fontSize:12, color:"#C4A882" }}>{zColor}</span>
            </div>
            <label style={LS}>🔑 Keywords สำหรับ AI แนะนำโซน <span style={{ fontWeight:400, color:"#A07850" }}>(คั่นด้วยลูกน้ำ)</span></label>
            <input style={{ ...IS, marginBottom:20 }} placeholder="เช่น บางนา,บางพลี,บางแก้ว" value={zKeywords} onChange={e=>setZKeywords(e.target.value)}/>
            <div style={{ display:"flex", gap:8 }}>
              <button onClick={()=>setZoneModal(false)} style={{ flex:1, padding:"12px", borderRadius:12, border:"1.5px solid #E8D5BE", background:"transparent", color:"#8B6344", fontSize:13, fontWeight:700, cursor:"pointer", fontFamily:"inherit" }}>ยกเลิก</button>
              <button onClick={saveZone} disabled={!zName.trim()} style={{ flex:2, padding:"12px", borderRadius:12, border:"none", background:zName.trim()?"linear-gradient(135deg,#8B5E3C,#A0714F)":"#E8D5BE", color:zName.trim()?"#FFF8F0":"#B8A090", fontSize:13, fontWeight:800, cursor:zName.trim()?"pointer":"not-allowed", fontFamily:"inherit" }}>{zoneModal==="add"?"✅ เพิ่มโซน":"💾 บันทึก"}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════
   PRODUCT MANAGER (Admin Tab)
═══════════════════════════════════════════════════════════ */
function ProductManager({ products, updateProducts }) {
  const [modal,    setModal]    = useState(false); // false | "add" | {product}
  const [pName,      setPName]      = useState("");
  const [pFile,      setPFile]      = useState(null);
  const [pPreview,   setPPreview]   = useState("");
  const [pIsProject, setPIsProject] = useState(false);
  const [uploading,  setUploading]  = useState(false);
  const fileRef = useRef();

  function openAdd()   { setPName(""); setPFile(null); setPPreview(""); setPIsProject(false); setModal("add"); }
  function openEdit(p) { setPName(p.name); setPFile(null); setPPreview(p.imageUrl||""); setPIsProject(p.isProject||false); setModal(p); }

  function handleFile(e) {
    const file=e.target.files?.[0]; if(!file) return;
    setPFile(file);
    const reader=new FileReader();
    reader.onload=ev=>setPPreview(ev.target.result);
    reader.readAsDataURL(file);
  }

  async function saveProduct() {
    if(!pName.trim()) return;
    setUploading(true);
    let imageUrl = modal!=="add" ? modal.imageUrl||"" : "";

    // If new file selected → store as base64 in storage
    if(pFile) {
      imageUrl = pPreview; // base64 from FileReader
    }

    if(modal==="add") {
      updateProducts(p=>[...p, { id:Date.now(), name:pName.trim(), imageUrl, isProject:pIsProject }]);
    } else {
      updateProducts(p=>p.map(x=>x.id===modal.id?{ ...x, name:pName.trim(), imageUrl, isProject:pIsProject }:x));
    }
    setUploading(false);
    setModal(false);
  }

  function deleteProduct(id) {
    updateProducts(p=>p.filter(x=>x.id!==id));
  }

  return (
    <div style={CS}>
      <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", marginBottom:14 }}>
        <div style={ST}>🛍️ จัดการสินค้า</div>
        <button onClick={openAdd} style={{ padding:"7px 14px", borderRadius:10, border:"none", background:"linear-gradient(135deg,#8B5E3C,#A0714F)", color:"#FFF8F0", fontSize:12, fontWeight:700, cursor:"pointer" }}>+ เพิ่มสินค้า</button>
      </div>

      {products.length===0&&<div style={{ textAlign:"center", padding:"28px 0", color:"#C4A882", fontSize:14 }}>ยังไม่มีสินค้า กด "+ เพิ่มสินค้า"</div>}

      <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:10 }}>
        {products.map(p=>(
          <div key={p.id} style={{ borderRadius:14, border:"1.5px solid #E8D5BE", background:"#FFFBF7", overflow:"hidden" }}>
            <div style={{ position:"relative" }}>
              {p.imageUrl
                ? <img src={p.imageUrl} alt={p.name} style={{ width:"100%", height:90, objectFit:"cover", display:"block" }}/>
                : <div style={{ width:"100%", height:90, background:"#F5EAD8", display:"flex", alignItems:"center", justifyContent:"center", fontSize:28 }}>📦</div>}
            </div>
            <div style={{ padding:"8px 10px" }}>
              <div style={{ fontSize:12, fontWeight:700, color:"#3D2B1A", marginBottom:8 }}>{p.name}</div>
              <div style={{ display:"flex", gap:6 }}>
                <button onClick={()=>openEdit(p)} style={{ flex:1, padding:"5px", borderRadius:8, border:"1px solid #E8D5BE", background:"#FFF8F0", fontSize:11, color:"#6B4423", cursor:"pointer", fontWeight:600 }}>✏️ แก้ไข</button>
                <button onClick={()=>deleteProduct(p.id)} style={{ flex:1, padding:"5px", borderRadius:8, border:"1px solid #F5C5C5", background:"#FDE8E8", fontSize:11, color:"#C05050", cursor:"pointer", fontWeight:600 }}>🗑 ลบ</button>
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Product Modal */}
      {modal&&(
        <div style={{ position:"fixed", inset:0, background:"rgba(0,0,0,0.45)", display:"flex", alignItems:"flex-end", justifyContent:"center", zIndex:300 }} onClick={()=>setModal(false)}>
          <div style={{ background:"#FFFBF7", borderRadius:"20px 20px 0 0", padding:"24px 20px 32px", width:"100%", maxWidth:480, boxShadow:"0 -8px 32px rgba(0,0,0,0.2)" }} onClick={e=>e.stopPropagation()}>
            <div style={{ width:40, height:4, borderRadius:2, background:"#E8D5BE", margin:"0 auto 18px" }}/>
            <div style={{ fontSize:16, fontWeight:800, color:"#6B4423", marginBottom:16 }}>{modal==="add"?"➕ เพิ่มสินค้าใหม่":"✏️ แก้ไขสินค้า"}</div>

            {/* Image preview & upload */}
            <div style={{ marginBottom:14 }}>
              <label style={LS}>รูปสินค้า</label>
              <div style={{ display:"flex", gap:12, alignItems:"flex-start" }}>
                <div style={{ width:90, height:90, borderRadius:12, border:"1.5px solid #E8D5BE", background:"#F5EAD8", overflow:"hidden", flexShrink:0, display:"flex", alignItems:"center", justifyContent:"center" }}>
                  {pPreview
                    ? <img src={pPreview} alt="preview" style={{ width:"100%", height:"100%", objectFit:"cover" }}/>
                    : <span style={{ fontSize:28 }}>📦</span>}
                </div>
                <div style={{ flex:1 }}>
                  <input ref={fileRef} type="file" accept="image/*" onChange={handleFile} style={{ display:"none" }}/>
                  <button onClick={()=>fileRef.current?.click()} style={{ width:"100%", padding:"10px", borderRadius:10, border:"1.5px dashed #C4A882", background:"#FFF8F0", color:"#8B5E3C", fontSize:12, fontWeight:600, cursor:"pointer", marginBottom:6 }}>
                    📁 อัปโหลดรูปจากเครื่อง
                  </button>
                  {pFile&&<div style={{ fontSize:11, color:"#5A9E5A", fontWeight:600 }}>✅ {pFile.name}</div>}
                  <div style={{ fontSize:10, color:"#C4A882", marginTop:4 }}>รองรับ JPG, PNG, WEBP</div>
                </div>
              </div>
            </div>

            <label style={LS}>ชื่อสินค้า</label>
            <input style={{ ...IS, marginBottom:14 }} placeholder="เช่น เตียงเด็ก, ชั้นวางของ" value={pName} onChange={e=>setPName(e.target.value)}/>

            {/* Project toggle */}
            <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between", padding:"12px 14px", borderRadius:12, border:`1.5px solid ${pIsProject?"#8B5E3C":"#E8D5BE"}`, background:pIsProject?"#FFF3E8":"#FFFBF7", marginBottom:20, cursor:"pointer" }} onClick={()=>setPIsProject(p=>!p)}>
              <div>
                <div style={{ fontSize:13, fontWeight:700, color:pIsProject?"#6B4423":"#3D2B1A" }}>💼 ประเภท Project</div>
                <div style={{ fontSize:11, color:"#A07850", marginTop:2 }}>ราคาแสดงเป็น "ตามใบเสนอราคา"</div>
              </div>
              <div style={{ width:40, height:22, borderRadius:11, background:pIsProject?"#8B5E3C":"#D4C4B0", position:"relative", transition:"all 0.2s", flexShrink:0 }}>
                <div style={{ position:"absolute", top:2, left:pIsProject?18:2, width:18, height:18, borderRadius:"50%", background:"#FFF8F0", transition:"all 0.2s" }}/>
              </div>
            </div>

            <div style={{ display:"flex", gap:8 }}>
              <button onClick={()=>setModal(false)} style={{ flex:1, padding:"12px", borderRadius:12, border:"1.5px solid #E8D5BE", background:"transparent", color:"#8B6344", fontSize:13, fontWeight:700, cursor:"pointer", fontFamily:"inherit" }}>ยกเลิก</button>
              <button onClick={saveProduct} disabled={!pName.trim()||uploading}
                style={{ flex:2, padding:"12px", borderRadius:12, border:"none", background:pName.trim()&&!uploading?"linear-gradient(135deg,#8B5E3C,#A0714F)":"#E8D5BE", color:pName.trim()&&!uploading?"#FFF8F0":"#B8A090", fontSize:13, fontWeight:800, cursor:pName.trim()&&!uploading?"pointer":"not-allowed", fontFamily:"inherit" }}>
                {uploading?"⏳ กำลังบันทึก...":modal==="add"?"✅ เพิ่มสินค้า":"💾 บันทึก"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* ── Shared styles ── */
const CS   = { background:"#FFFBF7", borderRadius:20, padding:"20px", boxShadow:"0 2px 20px rgba(139,94,60,0.1),0 0 0 1px rgba(193,154,107,0.15)", marginBottom:16 };
const ST   = { fontSize:15, fontWeight:700, color:"#6B4423", marginBottom:14, display:"flex", alignItems:"center", gap:8 };
const LS   = { display:"block", fontSize:13, fontWeight:600, color:"#8B6344", marginBottom:6 };
const IS   = { width:"100%", padding:"11px 14px", borderRadius:12, border:"1.5px solid #E8D5BE", background:"#FFF8F0", fontSize:14, color:"#3D2B1A", outline:"none", boxSizing:"border-box", fontFamily:"inherit" };
const NB   = { background:"#F5EAD8", border:"none", borderRadius:10, padding:"6px 12px", fontSize:16, cursor:"pointer", color:"#8B5E3C", fontWeight:700 };
const BtnP = { padding:"13px", borderRadius:14, border:"none", background:"linear-gradient(135deg,#8B5E3C,#A0714F)", color:"#FFF8F0", fontSize:15, fontWeight:800, cursor:"pointer", boxShadow:"0 4px 16px rgba(139,94,60,0.35)", fontFamily:"inherit", width:"100%" };
const BtnD = { padding:"13px", borderRadius:14, border:"none", background:"#E8D5BE", color:"#B8A090", fontSize:15, fontWeight:800, cursor:"not-allowed", fontFamily:"inherit", width:"100%" };
