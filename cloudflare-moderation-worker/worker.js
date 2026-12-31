// AI Calling Agent routes integrated on feature/share-repost-inbox.

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS, GET",
  "Access-Control-Allow-Headers": "Authorization, Content-Type",
  "Content-Type": "application/json",
  "Cache-Control": "no-store"
};

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: corsHeaders
  });

const SAFE_MODELS =
  "nudity-2.1,violence,gore-2.0,weapon,offensive,self-harm,recreational_drug,audio-moderation,genai,deepfake";

const AUDIO_CATEGORIES =
  "sexual,insult,discriminatory,email,phone_number,link,extremism,weapon,medical,drug,self_harm,violence,platform_evasion,off_platform_mention,content_trade,money_transaction,minor";

const RISK_KEY =
  /(sexual_activity|sexual_display|erotica|violence|gore|weapon|offensive|self.?harm|recreational.?drug|hate|insult|discriminatory)/i;

function pakistanDateKey() {
  return new Date(Date.now() + 5 * 60 * 60 * 1000).toISOString().slice(0,10);
}

function safeMessage(error) {
  return error?.message || "Moderation service error.";
}

async function readJson(response) {
  try {
    return await response.json();
  } catch {
    return {};
  }
}

async function verifyFirebaseToken(token, apiKey) {
  // The Firebase Web API key is public client configuration. Try the Worker
  // secret first, then the exact key used by the Android app if the secret
  // was accidentally configured with a different project's key.
  const appApiKey = "AIzaSyCoE-u18gD7wBg20dtLBtctQbM6KHzUFtk";
  const keys = [...new Set([apiKey, appApiKey].filter(Boolean))];
  let lastCode = "UNKNOWN";

  for (const key of keys) {
    const response = await fetch(
      "https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=" +
        encodeURIComponent(key),
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idToken: token })
      }
    );
    const data = await readJson(response);
    if (response.ok && data.users?.[0]?.localId) return data.users[0];
    lastCode = data.error?.message || "HTTP_" + response.status;
    // A different key can fix API_KEY_INVALID; token errors won't improve
    // by trying another key, but keep the response diagnostic precise.
    if (!String(lastCode).includes("API_KEY_INVALID")) break;
  }
  throw new Error("Firebase token verify failed: " + lastCode);
}


async function listFirebaseAuthUsers(env, localIds) {
  const service = JSON.parse(env.FIREBASE_SERVICE_ACCOUNT_JSON || "{}");
  const projectId = service.project_id;
  if (!projectId) throw new Error("Firebase service account JSON mein project_id missing hai.");
  const ids = [...new Set((localIds || []).filter(id => typeof id === "string" && id))];
  if (!ids.length) return [];
  const accessToken = await getFirebaseAdminToken(env);
  const all = [];
  for (let i = 0; i < ids.length; i += 100) {
    const response = await fetch(
      "https://identitytoolkit.googleapis.com/v1/projects/" +
        encodeURIComponent(projectId) + "/accounts:lookup",
      {
        method: "POST",
        headers: {
          "Authorization": "Bearer " + accessToken,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ localId: ids.slice(i, i + 100) })
      }
    );
    const data = await readJson(response);
    if (!response.ok) {
      const detail = data.error?.message || "HTTP " + response.status;
      throw new Error("Firebase Auth lookup fail: " + detail);
    }
    all.push(...(data.users || []));
  }
  return all;
}

async function findAuthUserByEmail(env, email) {
  const service = JSON.parse(env.FIREBASE_SERVICE_ACCOUNT_JSON || "{}");
  if (!service.project_id) throw new Error("Firebase service account project_id missing hai.");
  const accessToken = await getFirebaseAdminToken(env);
  const response = await fetch(
    "https://identitytoolkit.googleapis.com/v1/projects/" +
      encodeURIComponent(service.project_id) + "/accounts:lookup",
    {
      method: "POST",
      headers: { "Authorization": "Bearer " + accessToken, "Content-Type": "application/json" },
      body: JSON.stringify({ email: [email] })
    }
  );
  const data = await readJson(response);
  if (!response.ok) throw new Error(data.error?.message || "Firebase account lookup fail hui.");
  return (data.users || []).find(user =>
    String(user.email || "").trim().toLowerCase() === email
  ) || null;
}

async function passwordRecoveryCodeHash(env, uid, code) {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(String(env.FIREBASE_SERVICE_ACCOUNT_JSON || "")),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const bytes = new Uint8Array(await crypto.subtle.sign(
    "HMAC", key, new TextEncoder().encode(uid + ":" + code)
  ));
  return [...bytes].map(value => value.toString(16).padStart(2, "0")).join("");
}

function constantTimeTextEqual(left, right) {
  const a = String(left || ""), b = String(right || "");
  if (a.length !== b.length) return false;
  let mismatch = 0;
  for (let i = 0; i < a.length; i++) mismatch |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return mismatch === 0;
}

async function emailUnsubscribeSignature(env, uid) {
  const keyMaterial = String(env.FIREBASE_SERVICE_ACCOUNT_JSON || "");
  if (!keyMaterial) throw new Error("Email unsubscribe signing key missing hai.");
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(keyMaterial),
    { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const bytes = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(uid)));
  return [...bytes].map(x => x.toString(16).padStart(2, "0")).join("");
}

function emailAdminPage(apiKey) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Gen Video Live — Email Notifications</title><style>
  *{box-sizing:border-box}body{font-family:Arial,sans-serif;background:#10101a;color:#fff;margin:0;padding:16px}main{max-width:760px;margin:0 auto}h2{color:#ff4fc8}a{color:#ff9bc0}.card{background:#1c1c2b;border:1px solid #303047;border-radius:13px;padding:14px;margin:12px 0}input,textarea,select,button{width:100%;padding:12px;margin:6px 0;border:1px solid #44445a;border-radius:9px;font-size:15px}input,textarea,select{background:#25253a;color:#fff}textarea{min-height:130px;resize:vertical}button{background:#ff315f;color:#fff;border:0;font-weight:bold}button.secondary{background:#44445a}button:disabled{opacity:.5}.user{display:flex;gap:10px;align-items:center;padding:10px;border-bottom:1px solid #343448}.user input{width:20px;height:20px;margin:0}.muted{color:#aaa;font-size:12px}#status{color:#e7b94b;white-space:pre-wrap}.pill{display:inline-block;background:#303047;padding:4px 8px;border-radius:20px;font-size:12px}.row{display:flex;gap:8px}.row>*{flex:1}.hidden{display:none}
  </style></head><body><main><h2>Gen Video Live — Email Notifications</h2><p class="muted">Sirf verified registered accounts. Har email alag send hoti hai; recipients ek doosre ke addresses nahi dekh sakte.</p>
  <section id="login" class="card"><h3>Admin Login</h3><form id="loginForm" autocomplete="on"><input id="email" name="username" type="email" autocomplete="username" autocapitalize="none" spellcheck="false" placeholder="Admin email" required><input id="password" name="password" type="password" autocomplete="current-password" placeholder="Password" required><button id="loginBtn" type="button" onclick="try{document.getElementById('loginError').textContent='Button click receive hua; login process start ho rahi hai...';if(typeof window.loginAdmin==='function')window.loginAdmin();else document.getElementById('loginError').textContent='Login script load nahi hui. Page ko reload karein.'}catch(e){document.getElementById('loginError').textContent='Button error: '+(e.message||e)}">Login</button></form><p id="loginError" role="alert" aria-live="polite" style="color:#ff9a70;white-space:pre-wrap;min-height:20px">Email aur password enter karke Login dabayein.</p></section>
  <section id="panel" class="hidden">
    <div class="card"><div class="row"><h3>Registered Users</h3><button class="secondary" id="refresh" type="button">Refresh</button></div><div id="count" class="muted">Users load nahi hue</div><label class="user"><input type="checkbox" id="all"><strong>Select All verified users</strong></label><div id="users"></div></div>
    <div class="card"><h3>New Email</h3><input id="subject" maxlength="150" placeholder="Email subject"><textarea id="message" maxlength="5000" placeholder="Apna message likhein..."></textarea><p class="muted">Sender name: Gen Video Live. Domain verify hone tak test mode sirf admin ke apne verified email par send karega.</p><button id="send">Selected Users ko Email Bhejein</button><div id="status"></div></div>
    <div class="card"><h3>Recent Campaigns</h3><button class="secondary" id="campaignRefresh">Refresh Status</button><div id="campaigns"></div></div>
    <button class="secondary" id="logout">Logout</button>
  </section></main><script>window.onerror=function(message,source,line,column,error){var el=document.getElementById("loginError");if(el)el.textContent="Email Admin JavaScript error: "+String(message)+" (line "+line+")";return false};</script><script>
  try{
  const KEYS=[...new Set([${JSON.stringify(apiKey)},"AIzaSyCoE-u18gD7wBg20dtLBtctQbM6KHzUFtk"].filter(Boolean))];let token="",users=[];const $=id=>document.getElementById(id);
  async function api(path,data){const r=await fetch(path,{method:data?"POST":"GET",headers:{"Authorization":"Bearer "+token,"Content-Type":"application/json"},body:data?JSON.stringify(data):undefined});const d=await r.json();if(!r.ok)throw Error(d.error||"Request fail");return d}
  window.loginAdmin=async function(){const b=$("loginBtn"),email=$("email").value.trim(),password=$("password").value;if(b.disabled)return;$("loginError").textContent="Firebase se login verify ho raha hai...";if(!email||!password){$("loginError").textContent="Admin email aur password dono enter karein.";return}b.disabled=true;b.textContent="Checking...";try{let d=null,lastError="";for(const key of KEYS){const r=await fetch("https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key="+encodeURIComponent(key),{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({email,password,returnSecureToken:true})});d=await r.json().catch(()=>({}));if(r.ok)break;lastError=d.error?.message||("Firebase HTTP "+r.status);if(!String(lastError).includes("API_KEY_INVALID"))throw Error(lastError)}if(!d?.idToken)throw Error(lastError||"Firebase login key configuration error.");token=d.idToken;$("loginError").textContent="Login verify ho gaya. Admin data load ho raha hai...";$("login").classList.add("hidden");$("panel").classList.remove("hidden");await loadUsers();await loadCampaigns()}catch(e){$("loginError").textContent="Login fail: "+(e.message||"Unknown error")+". Email/password dobara check karein; boxes clear nahi kiye gaye.";$("email").value=email;$("password").value=password}finally{b.disabled=false;b.textContent="Login"}};$("loginForm").addEventListener("submit",event=>{event.preventDefault();window.loginAdmin()})
  async function loadUsers(){try{$("count").textContent="Verified users load ho rahe hain...";const d=await api("/admin/email/users");users=d.items||[];$("users").replaceChildren();for(const u of users){const label=document.createElement("label");label.className="user";const cb=document.createElement("input");cb.type="checkbox";cb.className="pick";cb.value=u.uid;const info=document.createElement("span");const name=document.createElement("strong");name.textContent=u.name||"User";const mail=document.createElement("div");mail.className="muted";mail.textContent=u.email;info.append(name,mail);label.append(cb,info);$("users").append(label)}$("count").textContent=users.length+" verified email account(s)";$("all").checked=false}catch(e){$("count").textContent=e.message}}
  $("all").onchange=()=>document.querySelectorAll(".pick").forEach(x=>x.checked=$("all").checked);
  $("refresh").onclick=loadUsers;$("campaignRefresh").onclick=loadCampaigns;
  $("send").onclick=async()=>{const selected=[...document.querySelectorAll(".pick:checked")].map(x=>x.value);const subject=$("subject").value.trim(),message=$("message").value.trim();if(!selected.length)return $("status").textContent="Pehle kam az kam ek verified user select karein.";if(!subject||!message)return $("status").textContent="Subject aur message dono likhein.";if(!confirm(selected.length+" selected account(s) ko email bhejni hai?"))return;const b=$("send");b.disabled=true;$("status").textContent="Email campaign process ho rahi hai...";try{const d=await api("/admin/email/send",{recipientIds:selected,subject,message});$("status").textContent="Campaign complete. Sent: "+d.sent+" | Failed: "+d.failed+" | Skipped: "+d.skipped+" | Domain verified hone tak test mode sirf admin email par send karta hai.";await loadCampaigns()}catch(e){$("status").textContent=e.message}finally{b.disabled=false}};
  async function loadCampaigns(){try{const d=await api("/admin/email/campaigns");$("campaigns").replaceChildren();for(const c of d.items||[]){const box=document.createElement("div");box.className="card";const title=document.createElement("strong");title.textContent=c.subject||"Email campaign";const detail=document.createElement("p");detail.className="muted";detail.textContent=new Date(c.createdAt||Date.now()).toLocaleString()+" • Sent "+(c.sent||0)+" • Failed "+(c.failed||0)+" • Skipped "+(c.skipped||0);box.append(title,detail);for(const r of Object.values(c.recipients||{})){const p=document.createElement("p");p.className="muted";p.textContent=(r.email||"")+" — "+(r.status||"pending")+(r.error?": "+r.error:"");box.append(p)}$("campaigns").append(box)}}catch(e){$("campaigns").textContent=e.message}}
  $("logout").onclick=()=>{token="";$("panel").classList.add("hidden");$("login").classList.remove("hidden");$("password").value=""};
  }catch(scriptError){$("loginError").textContent="Email Admin script startup error: "+(scriptError.message||scriptError)}
  </script></body></html>`;
}

function calculateVideoQuality(postData) {
  const meta=postData?.videoTechnicalMetadata||{};
  const width=Number(meta.width||0),height=Number(meta.height||0);
  const bytes=Number(meta.fileSizeBytes||0),duration=Number(meta.durationSeconds||postData?.duration||0);
  if(!width||!height||!duration||!bytes) return {status:"incomplete",score:null,level:"Needs Review",width,height,fileSizeBytes:bytes,durationSeconds:duration};
  const pixels=Math.max(width,height);
  const resolutionScore=pixels>=2160?40:pixels>=1440?36:pixels>=1080?32:pixels>=720?25:pixels>=480?16:7;
  const mbps=(bytes*8)/(duration*1000000);
  const bitrateScore=mbps>=8?30:mbps>=4?26:mbps>=2?21:mbps>=1?14:6;
  const durationScore=duration>=3&&duration<=180?10:duration>0?5:0;
  const ratio=width/height;
  const aspectScore=ratio>=0.45&&ratio<=2.4?10:3;
  const score=Math.max(0,Math.min(100,resolutionScore+bitrateScore+durationScore+aspectScore));
  return {status:"scored",score,level:score>=85?"Excellent":score>=70?"Good":score>=50?"Fair":"Low",width,height,bitrateMbps:Number(mbps.toFixed(2)),durationSeconds:duration};
}

function collectVisualRiskScores(value, output = [], path = "") {
  if (!value || typeof value !== "object") return output;

  for (const [key, child] of Object.entries(value)) {
    const nextPath = path ? path + "." + key : key;

    if (typeof child === "number" && RISK_KEY.test(key)) {
      output.push({
        category: nextPath,
        score: child
      });
    } else if (child && typeof child === "object") {
      collectVisualRiskScores(child, output, nextPath);
    }
  }

  return output;
}

async function sightengineCheck(videoUrl, env) {
  if (!env.SIGHTENGINE_API_USER || !env.SIGHTENGINE_API_SECRET) {
    throw new Error("Sightengine API secrets configure nahi hain.");
  }

  const form = new FormData();

  form.set("stream_url", videoUrl);
  form.set("models", SAFE_MODELS);
  form.set("audio_categories", AUDIO_CATEGORIES);
  form.set("api_user", env.SIGHTENGINE_API_USER);
  form.set("api_secret", env.SIGHTENGINE_API_SECRET);

  const response = await fetch(
    "https://api.sightengine.com/1.0/video/check-sync.json",
    {
      method: "POST",
      body: form,
      signal: AbortSignal.timeout(65000)
    }
  );

  const data = await readJson(response);

  if (!response.ok || data.status !== "success") {
    throw new Error(
      data.error?.message ||
      data.error ||
      "Sightengine scan complete nahi hui."
    );
  }

  // Visual results: data.frames
  const frames = data.data?.frames || data.frames;

  if (!Array.isArray(frames)) {
    throw new Error("Sightengine visual scan result confirm nahi hua.");
  }

  const visualRisks = [];

  for (const frame of frames) {
    collectVisualRiskScores(frame, visualRisks);
  }

  const highVisualRisks = visualRisks.filter(
    item => item.score >= 0.80
  );

  // Audio results: data.audio
  const audio = data.data?.audio || data.audio;

  if (
    !audio ||
    !Array.isArray(audio.detected_categories)
  ) {
    throw new Error("Sightengine audio scan result confirm nahi hua.");
  }

  const aiFrameScores = frames.map(frame => ({
    position: Number(frame?.info?.position ?? 0),
    aiGenerated: Number(frame?.type?.ai_generated),
    deepfake: Number(frame?.type?.deepfake)
  })).filter(frame => Number.isFinite(frame.aiGenerated) || Number.isFinite(frame.deepfake));
  const aiScores = aiFrameScores.map(frame => frame.aiGenerated).filter(Number.isFinite);
  const deepfakeScores = aiFrameScores.map(frame => frame.deepfake).filter(Number.isFinite);
  const maxAiScore = aiScores.length ? Math.max(...aiScores) : null;
  const maxDeepfakeScore = deepfakeScores.length ? Math.max(...deepfakeScores) : null;
  const aiDetection = {
    status: maxAiScore === null && maxDeepfakeScore === null ? "unverified" :
      (maxAiScore >= 0.80 || maxDeepfakeScore >= 0.50 ? "ai_involved" :
      (maxAiScore > 0.20 ? "uncertain" : "likely_original")),
    maxAiGeneratedScore: maxAiScore,
    maxDeepfakeScore,
    sampledFrames: aiFrameScores.length,
    frameScores: aiFrameScores.slice(0, 40)
  };

  const audioCategories = audio.detected_categories;
  const audioDetections = audio.detections || {};

  const audioFlags = audioCategories.map(category => ({
    category,
    details: audioDetections[category]?.details || [],
    severity: audioDetections[category]?.severity || "unknown"
  }));

  const flagged =
    highVisualRisks.length > 0 ||
    audioCategories.length > 0;

  return {
    status: flagged ? "flagged" : "passed",
    visualRisks: highVisualRisks.slice(0, 30),
    audioFlags: audioFlags.slice(0, 30),
    aiDetection,
    requestId: data.request?.id || null
  };
}

async function acrcloudCheck(videoUrl, env) {
  if (
    !env.ACRCLOUD_HOST ||
    !env.ACRCLOUD_ACCESS_KEY ||
    !env.ACRCLOUD_ACCESS_SECRET
  ) {
    throw new Error("ACRCloud fingerprint secrets configure nahi hain.");
  }

  const host = env.ACRCLOUD_HOST
    .trim()
    .replace(/^https?:\/\//i, "")
    .replace(/\/+$/, "");

  if (!/^[a-zA-Z0-9.-]+$/.test(host)) {
    throw new Error("ACRCloud host value valid nahi hai.");
  }

  const mediaResponse = await fetch(videoUrl, {
    signal: AbortSignal.timeout(30000)
  });

  if (!mediaResponse.ok) {
    throw new Error("Cloudinary video download nahi hui.");
  }

  const bytes = await mediaResponse.arrayBuffer();

  // ACRCloud sample must be below 5 MB.
  if (!bytes.byteLength || bytes.byteLength >= 5 * 1024 * 1024) {
    throw new Error(
      "ACRCloud sample 5 MB se kam nahi hai; manual review zaroori hai."
    );
  }

  const timestamp = String(Math.floor(Date.now() / 1000));
  const dataType = "audio";
  const signatureVersion = "1";

  const signText = [
    "POST",
    "/v1/identify",
    env.ACRCLOUD_ACCESS_KEY,
    dataType,
    signatureVersion,
    timestamp
  ].join("\n");

  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(env.ACRCLOUD_ACCESS_SECRET),
    {
      name: "HMAC",
      hash: "SHA-1"
    },
    false,
    ["sign"]
  );

  const signatureBytes = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(signText)
  );

  const signature = btoa(
    String.fromCharCode(...new Uint8Array(signatureBytes))
  );

  const form = new FormData();

  form.set(
    "sample",
    new Blob([bytes], { type: "video/mp4" }),
    "upload.mp4"
  );

  form.set("sample_bytes", String(bytes.byteLength));
  form.set("access_key", env.ACRCLOUD_ACCESS_KEY);
  form.set("timestamp", timestamp);
  form.set("signature", signature);
  form.set("data_type", dataType);
  form.set("signature_version", signatureVersion);

  const response = await fetch(
    "https://" + host + "/v1/identify",
    {
      method: "POST",
      body: form,
      signal: AbortSignal.timeout(30000)
    }
  );

  const data = await readJson(response);

  if (!response.ok) {
    throw new Error("ACRCloud fingerprint request fail hui.");
  }

  const resultCode = data.status?.code;

  if (resultCode !== 0 && resultCode !== 1001) {
    throw new Error(
      data.status?.msg || "ACRCloud response confirm nahi hua."
    );
  }

  const tracks = data.metadata?.music || [];

  return {
    status: tracks.length ? "match_found" : "no_match",
    tracks: tracks.slice(0, 5).map(track => ({
      title: track.title || "",
      artists: (track.artists || [])
        .map(artist => artist.name)
        .slice(0, 5),
      album: track.album?.name || "",
      isrc: track.external_ids?.isrc || ""
    })),
    code: resultCode
  };
}


// ZEGO Token04 generation. ServerSecret stays in Cloudflare Worker secrets.
function bytesToBase64(bytes) {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary);
}

async function generateZegoToken04(appId, userId, serverSecret, lifetimeSeconds = 3600) {
  if (!Number.isInteger(appId) || appId <= 0 || appId > 0xffffffff) {
    throw new Error("ZEGO_APP_ID valid nahi hai.");
  }
  if (!userId || userId.length > 128) throw new Error("Firebase user ID valid nahi hai.");
  const secretBytes = new TextEncoder().encode(serverSecret || "");
  if (secretBytes.length !== 32) throw new Error("ZEGO_SERVER_SECRET missing hai ya 32 bytes ka nahi hai.");

  const now = Math.floor(Date.now() / 1000);
  const expire = now + lifetimeSeconds;
  const nonceBytes = crypto.getRandomValues(new Uint8Array(4));
  const nonceView = new DataView(nonceBytes.buffer);
  const nonce = nonceView.getUint32(0, false) & 0x7fffffff;
  const alphabet = "0123456789abcdefghijklmnopqrstuvwxyz";
  const randomBytes = crypto.getRandomValues(new Uint8Array(16));
  const ivText = Array.from(randomBytes, value => alphabet[value % alphabet.length]).join("");
  const iv = new TextEncoder().encode(ivText);

  // Keep property order and field names identical to ZEGO's Token04 format.
  const tokenInfo = {
    app_id: appId,
    user_id: userId,
    ctime: now,
    expire,
    nonce,
    payload: ""
  };
  const aesKey = await crypto.subtle.importKey(
    "raw", secretBytes, { name: "AES-CBC" }, false, ["encrypt"]
  );
  // Web Crypto AES-CBC applies the PKCS#7 padding used by ZEGO Token04.
  const encrypted = new Uint8Array(await crypto.subtle.encrypt(
    { name: "AES-CBC", iv },
    aesKey,
    new TextEncoder().encode(JSON.stringify(tokenInfo))
  ));

  const packed = new Uint8Array(8 + 2 + iv.length + 2 + encrypted.length);
  const view = new DataView(packed.buffer);
  view.setBigUint64(0, BigInt(expire), false);
  view.setUint16(8, iv.length, false);
  packed.set(iv, 10);
  const cipherLengthOffset = 10 + iv.length;
  view.setUint16(cipherLengthOffset, encrypted.length, false);
  packed.set(encrypted, cipherLengthOffset + 2);
  return { token: "04" + bytesToBase64(packed), expire };
}

let cachedAdminToken = "";
let cachedAdminTokenExpiry = 0;

function base64Url(value) {
  const bytes = typeof value === "string" ? new TextEncoder().encode(value) : value;
  let binary = "";
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
}

async function getFirebaseAdminToken(env) {
  if (cachedAdminToken && Date.now() < cachedAdminTokenExpiry - 60000) return cachedAdminToken;
  if (!env.FIREBASE_SERVICE_ACCOUNT_JSON) throw new Error("FIREBASE_SERVICE_ACCOUNT_JSON secret missing hai.");
  let service;
  try { service = JSON.parse(env.FIREBASE_SERVICE_ACCOUNT_JSON); }
  catch { throw new Error("Firebase service account JSON parse nahi hua."); }
  if (!service.client_email || !service.private_key || !service.token_uri) {
    throw new Error("Firebase service account JSON mein required fields missing hain.");
  }
  const now = Math.floor(Date.now() / 1000);
  const unsigned = base64Url(JSON.stringify({alg:"RS256",typ:"JWT"})) + "." +
    base64Url(JSON.stringify({
      iss:service.client_email,
      scope:"https://www.googleapis.com/auth/userinfo.email https://www.googleapis.com/auth/firebase.database https://www.googleapis.com/auth/firebase.messaging https://www.googleapis.com/auth/identitytoolkit",
      aud:service.token_uri, iat:now, exp:now+3600
    }));
  const pem = service.private_key.replace(/-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----|\s/g,"");
  const binary = atob(pem);
  const keyBytes = new Uint8Array(binary.length);
  for (let i=0;i<binary.length;i++) keyBytes[i]=binary.charCodeAt(i);
  const privateKey = await crypto.subtle.importKey("pkcs8",keyBytes,
    {name:"RSASSA-PKCS1-v1_5",hash:"SHA-256"},false,["sign"]);
  const signature = await crypto.subtle.sign("RSASSA-PKCS1-v1_5",privateKey,new TextEncoder().encode(unsigned));
  const assertion = unsigned + "." + base64Url(new Uint8Array(signature));
  const form = new URLSearchParams({
    grant_type:"urn:ietf:params:oauth:grant-type:jwt-bearer", assertion
  });
  const response = await fetch(service.token_uri,{
    method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:form
  });
  const data = await readJson(response);
  if (!response.ok || !data.access_token) {
    throw new Error(data.error_description || data.error || "Firebase Admin access token nahi mila.");
  }
  cachedAdminToken=data.access_token;
  cachedAdminTokenExpiry=Date.now()+Number(data.expires_in||3600)*1000;
  return cachedAdminToken;
}

async function firebaseRequest(env,path,method,value) {
  const base=(env.FIREBASE_DATABASE_URL||"").replace(/\/$/,"");
  if(!base) throw new Error("FIREBASE_DATABASE_URL missing hai.");
  const token=await getFirebaseAdminToken(env);
  const response=await fetch(base+"/"+path+".json",{
    method,
    headers:{"Authorization":"Bearer "+token,"Content-Type":"application/json"},
    body:value===undefined?undefined:JSON.stringify(value)
  });
  const data=await readJson(response);
  if(!response.ok) throw new Error(data?.error||"Firebase Admin database request fail hui.");
  return data;
}
async function logAiAgentAudit(env, action, target, before, after) {
  await firebaseRequest(env, "aiAgentAudit", "POST", {
    adminId: env.ADMIN_UID,
    action: String(action || "").slice(0,80),
    target: String(target || "").slice(0,160),
    before: before ?? null,
    after: after ?? null,
    createdAt: Date.now()
  });
}
async function saveQueue(env,record) {
  const data=await firebaseRequest(env,"contentSafetyQueue","POST",record);
  if(!data?.name) throw new Error("Firebase review queue mein record save nahi hua.");
  return data.name;
}
async function updateQueue(env,queueId,patch) {
  await firebaseRequest(env,"contentSafetyQueue/"+queueId,"PATCH",patch);
}

async function listPendingQueue(env) {
 const data=await firebaseRequest(env,"contentSafetyQueue","GET");
 return Object.entries(data||{}).filter(([id,x])=>x&&x.moderationStatus==="pending_review"&&!x.postId).map(([id,x])=>({id,...x})).sort((a,b)=>(a.createdAt||0)-(b.createdAt||0));
}
async function requireAdmin(request,env) {
 if(!env.ADMIN_UID) throw new Error("ADMIN_UID secret configure nahi hai.");
 const h=request.headers.get("Authorization")||"",token=h.startsWith("Bearer ")?h.slice(7):"";
 if(!token) throw new Error("Admin login zaroori hai.");
 const user=await verifyFirebaseToken(token,env.FIREBASE_API_KEY);
 if(user.localId!==env.ADMIN_UID) throw new Error("Is account ko admin access nahi hai.");
 return user;
}
function adminPage(apiKey) {
 return `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>Gen Video Live Admin</title><style>
 body{font-family:Arial;background:#10101a;color:white;padding:16px}h2{color:#ff4fc8}input,button{box-sizing:border-box;width:100%;padding:13px;margin:7px 0;border:0;border-radius:9px}input{background:#25253a;color:white}button{background:#ff315f;color:white;font-weight:bold}.support-link{display:block;text-align:center;text-decoration:none;background:#e7b94b;color:#10101a;font-weight:bold;padding:14px;border-radius:9px;margin:12px 0}.card{background:#1c1c2b;padding:12px;margin:12px 0;border-radius:12px}video{width:100%;max-height:350px;background:black}.actions{display:flex;gap:8px}.actions button{flex:1}.muted{background:#44445a}#status{color:#e7b94b}</style></head><body>
 <h2>Gen Video Live — Admin Review</h2><a class="support-link" href="/admin/email">Email Notifications — Send Updates</a><a class="support-link" href="/admin/support">Support Inbox — Open Messages</a><a class="support-link" href="/admin/security">Security Center — Threat Monitoring</a><a class="support-link" href="/admin/followers">Fake Follower Detection — Review Accounts</a><section id="login"><p>Authorized admin account se login karein.</p><input id="email" type="email" placeholder="Admin email"><input id="password" type="password" placeholder="Password"><button id="loginBtn">Login</button></section>
 <section id="panel" hidden><p id="status">Loading...</p><button class="muted" id="refresh">Refresh</button><div id="items"></div><h3>Admin Activity</h3><div id="audit"></div><button class="muted" id="logout">Logout</button></section>
 <script>const KEY=${JSON.stringify(apiKey)};let token="";const $=x=>document.getElementById(x);
 $("loginBtn").onclick=async()=>{try{let r=await fetch("https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key="+encodeURIComponent(KEY),{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({email:$("email").value,password:$("password").value,returnSecureToken:true})});let d=await r.json();if(!r.ok)throw Error(d.error?.message||"Login fail");token=d.idToken;$("login").hidden=true;$("panel").hidden=false;await load()}catch(e){alert(e.message)}};
 async function call(path,data){let r=await fetch(path,{method:data?"POST":"GET",headers:{"Authorization":"Bearer "+token,"Content-Type":"application/json"},body:data?JSON.stringify(data):undefined});let d=await r.json();if(!r.ok)throw Error(d.error||"Request fail");return d}
 async function load(){try{$("status").textContent="Pending queue load ho rahi hai...";let d=await call("/admin/queue");$("items").replaceChildren();$("audit").replaceChildren();$("status").textContent=d.items.length+" pending video(s)";for(let x of d.items){let card=document.createElement("div");card.className="card";let h=document.createElement("h3");h.textContent=x.postData?.creator||x.reporterUsername||"Creator";card.append(h);let p=document.createElement("p");p.textContent="Review ID: "+x.id;card.append(p);let videoUrl=String(x.postData?.videoUrl||x.targetUrl||"").trim();let v=document.createElement("video");v.controls=true;v.playsInline=true;v.preload="metadata";if(videoUrl){v.src=videoUrl;card.append(v);let link=document.createElement("a");link.href=videoUrl;link.target="_blank";link.rel="noopener noreferrer";link.textContent="Video link kholen";link.style.cssText="display:block;color:#ff4fc8;word-break:break-all;margin:10px 0";card.append(link)}else{let missing=document.createElement("p");missing.textContent="Video URL record mein maujood nahi hai.";missing.style.color="#ffb45e";card.append(missing)}let reason=document.createElement("p");reason.textContent="Reasons: "+(x.decisionReasons||[]).join(" | ");card.append(reason);let ai=document.createElement("p");ai.textContent="AI authenticity: "+(x.aiClassification?.label||"Needs Review")+" · confidence: "+(x.aiClassification?.confidence==null?"N/A":Math.round(x.aiClassification.confidence*100)+"%");card.append(ai);let quality=document.createElement("p");quality.textContent="Technical video quality: "+(x.qualityAssessment?.score==null?"Not scored":x.qualityAssessment.score+"/100 · "+x.qualityAssessment.level);card.append(quality);let row=document.createElement("div");row.className="actions";for(let [label,decision] of [["Approve","approve"],["Reject","reject"]]){let b=document.createElement("button");b.textContent=label;b.onclick=async()=>{if(!confirm(label+" this video?"))return;try{await call("/admin/review",{queueId:x.id,decision});await load()}catch(e){alert(e.message)}};row.append(b)}card.append(row);$("items").append(card)}for(const a of (d.auditItems||[])){const line=document.createElement("p");line.className="card";line.textContent=(a.action||"Admin action")+" • "+(a.target||"")+" • "+(a.createdAt?new Date(a.createdAt).toLocaleString():"");$("audit").append(line)}}catch(e){$("status").textContent=e.message}}
 $("refresh").onclick=load;$("logout").onclick=()=>{token="";$("panel").hidden=true;$("login").hidden=false;$("items").replaceChildren()};</script></body></html>`;
}

function scoreFollowerActivity(events, profile, now = Date.now()) {
  const list = Object.values(events || {}).filter(x => x && typeof x === "object")
    .map(x => ({action:x.action === "unfollow" ? "unfollow" : "follow",
      targetId:String(x.targetId || ""), createdAt:Number(x.createdAt) || 0}))
    .filter(x => x.createdAt > 0 && x.createdAt <= now && now - x.createdAt <= 24*60*60*1000)
    .sort((a,b)=>a.createdAt-b.createdAt);
  const hour=list.filter(x=>now-x.createdAt<=60*60*1000);
  const ten=list.filter(x=>now-x.createdAt<=10*60*1000);
  const reasons=[]; let score=0;
  const fast=ten.filter(x=>x.action==="follow").length;
  const hourly=hour.filter(x=>x.action==="follow").length;
  if(fast>=10){score+=35;reasons.push("10 minutes mein bohat zyada follow activity");}
  else if(hourly>=20){score+=25;reasons.push("1 ghante mein unusual follow activity");}
  const grouped={};
  for(const x of list){if(!x.targetId)continue;(grouped[x.targetId] ||= []).push(x);}
  let churn=0;
  for(const arr of Object.values(grouped)){
    if(arr.filter(x=>x.action==="follow").length>=2 && arr.filter(x=>x.action==="unfollow").length>=2) churn++;
  }
  if(churn>=3){score+=30;reasons.push("Kai accounts ko baar-baar follow aur unfollow kiya gaya");}
  else if(churn>=1){score+=15;reasons.push("Follow/unfollow repeat pattern mila");}
  const created=Number(profile?.createdAt || profile?.accountCreatedAt || 0);
  if(created>0 && now-created<24*60*60*1000 && list.length>=8){
    score+=10;reasons.push("Naya account aur unusually tez follow activity");
  }
  score=Math.min(100,score);
  return {score,level:score>=60?"high":score>=30?"medium":"low",
    reasons,eventCount24h:list.length,reviewRequired:score>=30};
}

async function followerRiskOverview(env) {
  const base=(env.FIREBASE_DATABASE_URL||"").replace(/\/$/,"");
  if(!base) throw new Error("FIREBASE_DATABASE_URL missing hai.");
  const token=await getFirebaseAdminToken(env);
  const response=await fetch(base+"/followEvents.json?shallow=true",{
    headers:{Authorization:"Bearer "+token}
  });
  if(!response.ok) throw new Error("Follow activity index read nahi hua.");
  const keys=await readJson(response);
  const ids=Object.keys(keys||{}).filter(id=>/^[A-Za-z0-9_-]{1,128}$/.test(id)).slice(-100);
  const rows=await Promise.all(ids.map(async uid=>{
    const [events,profile,review]=await Promise.all([
      firebaseRequest(env,"followEvents/"+uid,"GET"),
      firebaseRequest(env,"users/"+uid,"GET"),
      firebaseRequest(env,"followerRiskReviews/"+uid,"GET")
    ]);
    const risk=scoreFollowerActivity(events,profile||{});
    return {uid,username:String(profile?.username||profile?.displayName||"User").slice(0,60),
      score:risk.score,level:risk.level,reasons:risk.reasons,eventCount24h:risk.eventCount24h,
      reviewStatus:String(review?.status||"pending"),reviewNote:String(review?.note||"").slice(0,300),
      reviewedAt:Number(review?.reviewedAt)||0,clientSignalsUnverified:true};
  }));
  rows.sort((a,b)=>b.score-a.score || b.eventCount24h-a.eventCount24h);
  const pending=rows.filter(x=>x.score>=30 && x.reviewStatus==="pending").length;
  const cleared=rows.filter(x=>x.reviewStatus==="approved").length;
  const rejected=rows.filter(x=>x.reviewStatus==="rejected").length;
  const info=rows.filter(x=>x.reviewStatus==="request_info").length;
  const low=rows.filter(x=>x.level==="low").length;
  return {ok:true,scanned:rows.length,estimatedGenuine:low,
    suspicious:rows.filter(x=>x.level==="high").length+rows.filter(x=>x.level==="medium").length,
    pendingReview:pending,manuallyCleared:cleared,markedSuspicious:rejected,awaitingInfo:info,
    note:"Estimated genuine = low-risk signal only; kisi account ki authenticity confirm nahi hoti. Client-reported signals unverified hain.",
    items:rows.slice(0,150)};
}

function fakeFollowerAdminPage(apiKey) {
 return `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>Follower Integrity</title><style>
 body{font-family:Arial;background:#10101a;color:#fff;padding:14px;margin:0}h2{color:#ff4fc8}input,button,textarea{box-sizing:border-box;width:100%;padding:12px;margin:6px 0;border:0;border-radius:9px}input,textarea{background:#25253a;color:#fff}button{background:#ff315f;color:#fff;font-weight:bold}.muted{background:#44445a}.gold{background:#e7b94b;color:#10101a}.card{background:#1c1c2b;padding:13px;border-radius:12px;margin:10px 0}.stats{display:grid;grid-template-columns:1fr 1fr;gap:8px}.stat{background:#25253a;padding:12px;border-radius:10px}.stat b{display:block;font-size:23px;color:#ff4fc8}.actions{display:grid;grid-template-columns:1fr 1fr;gap:6px}.small{font-size:12px;color:#bbb}#status{color:#e7b94b;white-space:pre-wrap}a{color:#ff4fc8}</style></head><body>
 <h2>Gen Video Live — Follower Integrity</h2><p><a href="/admin">‹ Admin Panel</a></p>
 <section id="login" class="card"><p>Admin account se login karein.</p><input id="email" type="email" placeholder="Admin email"><input id="password" type="password" placeholder="Password"><button id="loginBtn">Admin Login</button></section>
 <section id="panel" hidden><div class="stats" id="stats"></div><p class="small" id="note"></p><button class="muted" id="refresh">Refresh analysis</button><div id="items"></div><button class="muted" id="logout">Logout</button></section><p id="status">Admin login required.</p>
 <script>const KEY=${JSON.stringify(apiKey)};let token="";const $=id=>document.getElementById(id);
 async function api(path,body){const r=await fetch(path,{method:body?"POST":"GET",headers:{"Authorization":"Bearer "+token,"Content-Type":"application/json"},body:body?JSON.stringify(body):undefined});const d=await r.json();if(!r.ok)throw Error(d.error||"Request failed");return d}
 $("loginBtn").onclick=async()=>{try{const r=await fetch("https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key="+encodeURIComponent(KEY),{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({email:$("email").value,password:$("password").value,returnSecureToken:true})});const d=await r.json();if(!r.ok)throw Error(d.error?.message||"Login failed");token=d.idToken;$("login").hidden=true;$("panel").hidden=false;await load()}catch(e){$("status").textContent=e.message}};
 async function load(){try{$("status").textContent="Follower signals check ho rahe hain...";const d=await api("/admin/followers/overview");$("stats").replaceChildren();for(const [label,value] of [["Scanned accounts",d.scanned],["Estimated genuine",d.estimatedGenuine],["Suspicious signals",d.suspicious],["Manual review pending",d.pendingReview],["Manually cleared",d.manuallyCleared],["Marked suspicious",d.markedSuspicious]]){const el=document.createElement("div");el.className="stat";const b=document.createElement("b");b.textContent=String(value);el.append(b,document.createTextNode(label));$("stats").append(el)}$("note").textContent=d.note;$("items").replaceChildren();for(const x of d.items){const card=document.createElement("div");card.className="card";const h=document.createElement("h3");h.textContent="@"+x.username+" · "+x.level.toUpperCase()+" · "+x.score+"/100";card.append(h);const p=document.createElement("p");p.textContent="UID: "+x.uid+" | 24h events: "+x.eventCount24h;card.append(p);const reason=document.createElement("p");reason.textContent="Reasons: "+(x.reasons.length?x.reasons.join(" • "):"Koi strong risk pattern nahi mila.");card.append(reason);const status=document.createElement("p");status.className="small";status.textContent="Review: "+x.reviewStatus+" · Client signals unverified";card.append(status);const note=document.createElement("textarea");note.placeholder="Admin review note / user se required information";note.value=x.reviewNote||"";card.append(note);const actions=document.createElement("div");actions.className="actions";for(const [label,decision] of [["Clear after review","approved"],["Mark suspicious","rejected"],["Request information","request_info"]]){const b=document.createElement("button");b.textContent=label;b.className=decision==="approved"?"gold":decision==="request_info"?"muted":"";b.onclick=async()=>{if(!confirm(label+" for @"+x.username+"?"))return;try{await api("/admin/followers/review",{uid:x.uid,decision,note:note.value});await load()}catch(e){alert(e.message)}};actions.append(b)}card.append(actions);$("items").append(card)}$("status").textContent="Analysis loaded."}catch(e){$("status").textContent=e.message}}
 $("refresh").onclick=load;$("logout").onclick=()=>{token="";$("panel").hidden=true;$("login").hidden=false;$("items").replaceChildren();$("status").textContent="Logged out."};</script></body></html>`;
}

async function publishPost(env,postData) {
  const data=await firebaseRequest(env,"posts","POST",postData);
  if(!data?.name) throw new Error("Approved video Firebase posts mein publish nahi hui.");
  return data.name;
}



function aiCallingAdminPage(apiKey) {
 return `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>Gen Video Live AI Calling Agent</title><style>
 body{font-family:Arial;background:#10101a;color:#fff;padding:14px}h2{color:#ff4fc8}input,button,select{box-sizing:border-box;width:100%;padding:12px;margin:6px 0;border:0;border-radius:9px}input,select{background:#25253a;color:#fff}button{background:#ff315f;color:#fff;font-weight:bold}.card{background:#1c1c2b;padding:13px;border-radius:12px;margin:12px 0}.grid{display:grid;grid-template-columns:1fr 1fr;gap:8px}.grid label{font-size:12px;color:#ddd}.muted{background:#44445a}.gold{background:#e7b94b;color:#10101a}small{color:#aaa}#status{color:#e7b94b;white-space:pre-wrap}.tag{color:#ffd27a;font-weight:bold}
 </style></head><body><h2>Gen Video Live — AI Calling Agent</h2><a href="/admin/support" style="color:#ff4fc8">‹ Back to Support Inbox</a>
 <section id="login" class="card"><input id="email" type="email" placeholder="Admin email"><input id="password" type="password" placeholder="Password"><button onclick="login()">Admin Login</button></section>
 <section id="panel" hidden><div class="card"><h3>Global policy</h3><div class="grid">
 <label><input id="enabled" type="checkbox" style="width:auto"> Enable AI Calling Agent</label>
 <label><input id="defaultAccess" type="checkbox" style="width:auto"> Allow all users by default</label>
 <label><input id="allowInApp" type="checkbox" style="width:auto"> In-app voice calls</label>
 <label><input id="allowPhone" type="checkbox" style="width:auto"> External phone requests</label>
 </div><label>Default daily minutes (0 = no access)</label><input id="daily" type="number" min="0" max="1440" value="0"><label>Supported language labels (comma separated)</label><input id="languages" value="" placeholder="Provider-verified languages only"><button onclick="saveConfig()">Save policy</button></div>
 <div class="card"><h3>User access control</h3><input id="uid" placeholder="Firebase User UID"><input id="userMinutes" type="number" min="0" max="1440" value="0" placeholder="Daily minutes (0 = global limit)"><div class="grid"><button onclick="setAccess(true)">Allow user</button><button class="muted" onclick="setAccess(false)">Block user</button></div></div>
 <div class="card"><h3>Calling Agent Support Inbox</h3><button class="muted" onclick="load()">Refresh requests</button><div id="items"></div><h3>Admin audit trail</h3><div id="audit"></div></div><button class="muted" onclick="logout()">Logout</button></section>
 <p id="status">Admin login required.</p>
 <script>const KEY=${JSON.stringify(apiKey)};let token="";const $=id=>document.getElementById(id);
 async function login(){try{const r=await fetch("https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key="+encodeURIComponent(KEY),{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({email:$("email").value,password:$("password").value,returnSecureToken:true})});const d=await r.json();if(!r.ok)throw Error(d.error?.message||"Login failed");token=d.idToken;$("login").hidden=true;$("panel").hidden=false;await load()}catch(e){$("status").textContent=e.message}}
 async function api(path,body){const r=await fetch(path,{method:body?"POST":"GET",headers:{"Authorization":"Bearer "+token,"Content-Type":"application/json"},body:body?JSON.stringify(body):undefined});const d=await r.json();if(!r.ok)throw Error(d.error||"Request failed");return d}
 async function load(){try{$("status").textContent="Loading policy and requests...";const d=await api("/admin/ai-calls/data");const c=d.config||{};$("enabled").checked=c.enabled===true;$("defaultAccess").checked=c.defaultAccess===true;$("allowInApp").checked=c.allowInApp===true;$("allowPhone").checked=c.allowPhone===true;$("daily").value=Number(c.defaultDailyMinutes||0);$("languages").value=(c.languages||[]).join(", ");$("items").replaceChildren();$("audit").replaceChildren();$("status").textContent=d.items.length+" request(s) • provider activation is still separate";for(const x of d.items){const card=document.createElement("div");card.className="card";const title=document.createElement("h3");title.textContent=(x.username||"User")+" — "+(x.channel||"in_app");card.append(title);const detail=document.createElement("p");const u=d.usageByUser?.[x.userId]||{};detail.textContent="UID: "+x.userId+" | Status: "+x.status+" | Request: "+x.requestType+(x.phone?" | Phone: "+x.phone:"")+" | Today: "+Math.floor(Number(u.usedSeconds||0)/60)+"/"+Number(u.dailyMinutes||0)+" min";card.append(detail);const note=document.createElement("small");note.textContent=x.note||"";card.append(note);const row=document.createElement("div");row.className="grid";for(const [label,status] of [["Approve access","approved"],["Reject","rejected"],["Close","closed"]]){const b=document.createElement("button");b.textContent=label;b.onclick=async()=>{try{await api("/admin/ai-calls/status",{uid:x.userId,id:x.sessionId,status});if(status==="approved")await api("/admin/ai-agent/access",{uid:x.userId,allowed:true,dailyMinutes:Number($("daily").value||0)});await load()}catch(e){$("status").textContent=e.message}};row.append(b)}card.append(row);$("items").append(card)}}catch(e){$("status").textContent=e.message}}
 async function saveConfig(){try{const languages=$("languages").value.split(",").map(x=>x.trim()).filter(Boolean);await api("/admin/ai-agent/config",{enabled:$("enabled").checked,defaultAccess:$("defaultAccess").checked,allowInApp:$("allowInApp").checked,allowPhone:$("allowPhone").checked,defaultDailyMinutes:Number($("daily").value||0),languages});$("status").textContent="Policy saved."}catch(e){$("status").textContent=e.message}}
 async function setAccess(allowed){try{if(!$("uid").value.trim())throw Error("UID required");await api("/admin/ai-agent/access",{uid:$("uid").value.trim(),allowed,dailyMinutes:Number($("userMinutes").value||0)});$("status").textContent="User access updated."}catch(e){$("status").textContent=e.message}}
 function logout(){token="";$("panel").hidden=true;$("login").hidden=false;$("status").textContent="Logged out."}
 </script></body></html>`;
}

function supportAdminPage(apiKey) {
 return `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>Gen Video Live Support</title><style>
 body{font-family:Arial;background:#10101a;color:white;padding:14px}h2{color:#ff4fc8}input,button{box-sizing:border-box;width:100%;padding:12px;margin:6px 0;border:0;border-radius:9px}input{background:#25253a;color:white}button{background:#ff315f;color:white;font-weight:bold}.card{background:#1c1c2b;padding:12px;margin:10px 0;border-radius:12px}.msg{padding:9px;margin:6px 0;border-radius:9px;background:#303047}.user{color:#ffd27a}.reply{background:#472044}small{color:#aaa}#status{color:#e7b94b}
 </style></head><body><h2>Gen Video Live — Support Inbox</h2><a href="/admin/ai-calls" style="display:block;background:#e7b94b;color:#10101a;text-align:center;text-decoration:none;font-weight:bold;padding:12px;border-radius:9px;margin:10px 0">AI Calling Agent — Requests & Controls</a>
 <section id="login"><input id="email" type="email" placeholder="Admin email"><input id="password" type="password" placeholder="Password"><button onclick="login()">Admin Login</button></section>
 <section id="panel" hidden><button onclick="load()">Refresh Support Inbox</button><div id="status">Login karein</div><div id="items"></div></section>
 <script>
 const API_KEY=${JSON.stringify(apiKey)};let token="";const $=id=>document.getElementById(id);
 async function login(){try{let r=await fetch("https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key="+API_KEY,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({email: $("email").value,password:$("password").value,returnSecureToken:true})});let d=await r.json();if(!r.ok)throw Error(d.error?.message||"Login fail");token=d.idToken;loginBox();await load()}catch(e){alert(e.message)}}
 function loginBox(){document.getElementById("login").hidden=true;document.getElementById("panel").hidden=false}
 async function call(path,data){let r=await fetch(path,{method:data?"POST":"GET",headers:{"Authorization":"Bearer "+token,"Content-Type":"application/json"},body:data?JSON.stringify(data):undefined});let d=await r.json();if(!r.ok)throw Error(d.error||"Request fail");return d}
 async function load(){try{$("status").textContent="Messages load ho rahe hain...";let d=await call("/admin/support/threads");$("items").replaceChildren();$("status").textContent=d.items.length+" support conversation(s)";for(let x of d.items){let card=document.createElement("div");card.className="card";let h=document.createElement("h3");h.textContent=x.username+" ("+x.uid+")";card.append(h);for(let m of x.messages){let p=document.createElement("div");p.className="msg "+(m.senderType==="user"?"user":"reply");p.textContent=(m.senderType==="user"?"User: ":"Support: ")+(m.text||"");p.dataset.copyText=String(m.text||"");p.title="Long press to copy message";if(m.imageUrl){let img=document.createElement("img");img.src=m.imageUrl;img.alt="User screenshot";img.style.display="block";img.style.maxWidth="100%";img.style.maxHeight="320px";img.style.objectFit="contain";img.style.marginTop="8px";img.style.borderRadius="8px";p.append(img)}let pressTimer=null;let copiedAt=0;const copyThisMessage=async()=>{if(Date.now()-copiedAt<700)return;copiedAt=Date.now();const text=p.dataset.copyText||"";try{if(navigator.clipboard&&navigator.clipboard.writeText){await navigator.clipboard.writeText(text)}else{const t=document.createElement("textarea");t.value=text;t.style.position="fixed";t.style.opacity="0";document.body.append(t);t.select();document.execCommand("copy");t.remove()}$("status").textContent="Message text copied"}catch(e){$("status").textContent="Copy nahi ho saka; dobara long press karein"}};p.addEventListener("touchstart",()=>{pressTimer=setTimeout(copyThisMessage,550)},{passive:true});p.addEventListener("touchend",()=>clearTimeout(pressTimer));p.addEventListener("touchmove",()=>clearTimeout(pressTimer));p.addEventListener("contextmenu",e=>{e.preventDefault();copyThisMessage()});card.append(p)}let input=document.createElement("input");input.placeholder="User ko reply likhein";card.append(input);let btn=document.createElement("button");btn.textContent="Send Reply";btn.onclick=async()=>{try{btn.disabled=true;await call("/admin/support/reply",{uid:x.uid,message:input.value});input.value="";await load()}catch(e){alert(e.message)}finally{btn.disabled=false}};card.append(btn);$("items").append(card)}}catch(e){$("status").textContent=e.message}}
 </script></body></html>`;
}


const SECURITY_LIMITS = {
  "/moderate": { limit: 5, windowMs: 60000 },
  "/media/b2/upload-target": { limit: 20, windowMs: 60000 },
  "/help/chat": { limit: 12, windowMs: 60000 },
  "/help/history": { limit: 40, windowMs: 60000 },
  "/push/send": { limit: 30, windowMs: 60000 },
  "/zego/token": { limit: 20, windowMs: 60000 },
  "/admin/queue": { limit: 30, windowMs: 60000 },
  "/admin/review": { limit: 20, windowMs: 60000 },
  "/admin/support/threads": { limit: 20, windowMs: 60000 },
  "/admin/support/reply": { limit: 20, windowMs: 60000 },
  "/admin/email/users": { limit: 10, windowMs: 60000 },
  "/admin/email/send": { limit: 3, windowMs: 60000 },
  "/admin/email/campaigns": { limit: 10, windowMs: 60000 },
  "/email/unsubscribe": { limit: 10, windowMs: 60000 },
  "/auth/password-recovery/send": { limit: 3, windowMs: 600000 },
  "/auth/password-recovery/verify": { limit: 10, windowMs: 60000 }
};

function securityPolicy(pathname) {
  return SECURITY_LIMITS[pathname] || { limit: 60, windowMs: 60000 };
}

function securityClientKey(request, pathname) {
  const ip = request.headers.get("CF-Connecting-IP") || "unknown";
  const agent = (request.headers.get("User-Agent") || "unknown").slice(0, 160);
  return ip + "|" + agent + "|" + pathname;
}

async function recordSecurityIncident(env, incident) {
  try {
    await firebaseRequest(env, "securityIncidents", "POST", {
      type: "rate_limit",
      status: "open",
      createdAt: Date.now(),
      expiresAt: Date.now() + 30 * 24 * 60 * 60 * 1000,
      ip: incident.ip,
      route: incident.route,
      count: incident.count,
      windowMs: incident.windowMs,
      userAgent: incident.userAgent
    });
  } catch {
    // Rate limiting remains enforced by the Durable Object if incident logging fails.
  }
}

function securityAdminPage(apiKey) {
  return `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>Gen Video Live Security Center</title><style>
  body{font-family:Arial;background:#10101a;color:#fff;padding:14px}h2{color:#ff4fc8}input,button{box-sizing:border-box;width:100%;padding:12px;margin:6px 0;border:0;border-radius:9px}input{background:#25253a;color:#fff}button{background:#ff315f;color:#fff;font-weight:bold}.card{background:#1c1c2b;padding:12px;margin:10px 0;border-radius:12px}small{color:#aaa}.muted{background:#44445a}#status{color:#e7b94b}.open{color:#ff9a70}.done{color:#38d996}
  </style></head><body><h2>Gen Video Live — Security Center</h2><p>Suspicious request floods aur temporary restrictions ki monitoring.</p>
  <section id="login"><input id="email" type="email" placeholder="Admin email"><input id="password" type="password" placeholder="Password"><button id="loginBtn">Admin Login</button></section>
  <section id="panel" hidden><p id="status">Loading...</p><button class="muted" id="refresh">Refresh Incidents</button><div id="items"></div><button class="muted" id="logout">Logout</button></section>
  <script>const KEY=${JSON.stringify(apiKey)};let token="";const $=id=>document.getElementById(id);
  $("loginBtn").onclick=async()=>{try{const r=await fetch("https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key="+encodeURIComponent(KEY),{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({email:$("email").value,password:$("password").value,returnSecureToken:true})});const d=await r.json();if(!r.ok)throw Error(d.error?.message||"Login fail");token=d.idToken;$("login").hidden=true;$("panel").hidden=false;await load()}catch(e){alert(e.message)}};
  async function call(path,data){const r=await fetch(path,{method:data?"POST":"GET",headers:{"Authorization":"Bearer "+token,"Content-Type":"application/json"},body:data?JSON.stringify(data):undefined});const d=await r.json();if(!r.ok)throw Error(d.error||"Request fail");return d}
  async function load(){try{$("status").textContent="Security incidents load ho rahe hain...";const d=await call("/admin/security/events");$("items").replaceChildren();$("status").textContent=d.items.length+" incident(s)";for(const x of d.items){const c=document.createElement("div");c.className="card";const h=document.createElement("h3");h.textContent="Request flood — "+(x.route||"API");c.append(h);const p=document.createElement("p");p.textContent="IP: "+(x.ip||"unknown")+" | Requests: "+(x.count||0);c.append(p);const s=document.createElement("small");s.textContent="Time: "+new Date(x.createdAt||0).toLocaleString()+" | Status: "+(x.status||"open");s.className=x.status==="resolved"?"done":"open";c.append(s);const b=document.createElement("button");b.textContent=x.status==="resolved"?"Reviewed":"Mark Reviewed";b.disabled=x.status==="resolved";b.onclick=async()=>{try{b.disabled=true;await call("/admin/security/resolve",{id:x.id});await load()}catch(e){b.disabled=false;alert(e.message)}};c.append(b);$("items").append(c)}}catch(e){$("status").textContent=e.message}}
  $("refresh").onclick=load;$("logout").onclick=()=>{token="";$("panel").hidden=true;$("login").hidden=false;$("items").replaceChildren()};
  </script></body></html>`;
}

export class SecurityGate {
  constructor(state) {
    this.state = state;
  }

  async fetch(request) {
    const input = await request.json();
    const now = Date.now();
    const key = String(input.key || "unknown").slice(0, 400);
    const limit = Math.max(1, Math.min(1000, Number(input.limit) || 60));
    const windowMs = Math.max(1000, Math.min(3600000, Number(input.windowMs) || 60000));
    const storageKey = "rate:" + key;
    const current = await this.state.storage.get(storageKey) || {
      timestamps: [], blockedUntil: 0, strikes: 0
    };
    if (current.blockedUntil > now) {
      return Response.json({
        allowed: false,
        retryAfter: Math.max(1, Math.ceil((current.blockedUntil - now) / 1000)),
        count: current.timestamps.length
      });
    }
    const timestamps = (current.timestamps || []).filter(t => now - t < windowMs);
    timestamps.push(now);
    if (timestamps.length > limit) {
      const strikes = Math.min(5, (current.strikes || 0) + 1);
      const duration = strikes >= 3 ? 5 * 60 * 1000 : 60 * 1000;
      const blockedUntil = now + duration;
      await this.state.storage.put(storageKey, {
        timestamps: timestamps.slice(-limit - 1),
        blockedUntil,
        strikes,
        lastViolationAt: now
      }, { expirationTtl: 3600 });
      return Response.json({
        allowed: false,
        retryAfter: Math.ceil(duration / 1000),
        count: timestamps.length,
        blockedUntil,
        newIncident: true
      });
    }
    await this.state.storage.put(storageKey, {
      timestamps,
      blockedUntil: 0,
      strikes: current.strikes || 0,
      lastViolationAt: current.lastViolationAt || 0
    }, { expirationTtl: 3600 });
    return Response.json({ allowed: true, count: timestamps.length });
  }
}

export default {
  async fetch(request, env, ctx) {
    if (request.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: corsHeaders
      });
    }

    const url = new URL(request.url);

    // Rate-limit API traffic in a Durable Object shared across Worker isolates.
    const publicPage = request.method === "GET" &&
      ["/health", "/admin", "/admin/support", "/admin/security", "/admin/followers"].includes(url.pathname);
    if (!publicPage && env.SECURITY_GATE && request.method !== "OPTIONS") {
      const policy = securityPolicy(url.pathname);
      const ip = request.headers.get("CF-Connecting-IP") || "unknown";
      const userAgent = (request.headers.get("User-Agent") || "unknown").slice(0, 160);
      const gateId = env.SECURITY_GATE.idFromName(securityClientKey(request, url.pathname));
      const gate = env.SECURITY_GATE.get(gateId);
      try {
        const decisionResponse = await gate.fetch("https://security-gate/check", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            key: securityClientKey(request, url.pathname),
            limit: policy.limit,
            windowMs: policy.windowMs
          })
        });
        const decision = await decisionResponse.json();
        if (!decision.allowed) {
          if (decision.newIncident) {
            ctx.waitUntil(recordSecurityIncident(env, {
              ip, route: url.pathname, count: decision.count,
              windowMs: policy.windowMs, userAgent
            }));
          }
          return json({
            error: "Security protection ne bohat zyada requests ko temporary rok diya hai. Kuch dair baad dobara koshish karein.",
            code: "TEMPORARY_RATE_LIMIT",
            retryAfter: decision.retryAfter
          }, 429);
        }
      } catch (error) {
        // Fail open on protection infrastructure errors to avoid locking out all genuine users.
        // The API's existing Firebase authentication and authorization still apply.
      }
    }

    if (request.method === "GET" && url.pathname === "/health") {
      return json({
        ok: true,
        service: "Gen Video Live Moderation",
        configured: {
          firebase:
            !!env.FIREBASE_API_KEY &&
            !!env.FIREBASE_DATABASE_URL &&
            !!env.FIREBASE_SERVICE_ACCOUNT_JSON,
          admin: !!env.ADMIN_UID,
          securityGate: !!env.SECURITY_GATE,
          workersAI: !!env.AI,
          sightengine:
            !!env.SIGHTENGINE_API_USER &&
            !!env.SIGHTENGINE_API_SECRET,
          acrcloud:
            !!env.ACRCLOUD_HOST &&
            !!env.ACRCLOUD_ACCESS_KEY &&
            !!env.ACRCLOUD_ACCESS_SECRET,
          zego: !!env.ZEGO_APP_ID && !!env.ZEGO_SERVER_SECRET
        }
      });
    }





    // Public profile resolver: UID only, with a strict display-field allowlist.
    const publicProfileMatch = request.method === "GET" &&
      url.pathname.match(new RegExp("^/public/profile/([A-Za-z0-9_-]{1,128})$"));
    if (publicProfileMatch) {
      try {
        if (!env.FIREBASE_DATABASE_URL || !env.FIREBASE_SERVICE_ACCOUNT_JSON) {
          return json({ error: "Public profile service abhi configure nahi hai." }, 503);
        }
        const uid = publicProfileMatch[1];
        const record = await firebaseRequest(env, "users/" + encodeURIComponent(uid), "GET");
        if (!record || typeof record !== "object") return json({ error: "Yeh profile mojood nahi." }, 404);
        const privateProfile = record.isPrivate === true || record.privateAccount === true ||
          String(record.profilePrivacy || "").toLowerCase() === "private" ||
          String(record.privacy || "").toLowerCase() === "private";
        if (privateProfile) return json({ error: "Yeh profile public sharing ke liye available nahi." }, 404);
        const profile = {
          username: typeof record.username === "string" ? record.username.slice(0, 40) : "Gen Video Live User",
          profileImage: typeof record.profileImage === "string" && /^https:\/\//i.test(record.profileImage) ? record.profileImage.slice(0, 2048) : "",
          bio: typeof record.bio === "string" ? record.bio.slice(0, 300) : ""
        };
        return json({ ok: true, profile });
      } catch (error) {
        return json({ error: "Public profile load nahi ho saki." }, 503);
      }
    }

    // Single-item public share endpoint. Firebase is read with server-only Admin
    // credentials; only explicitly Public records and allowlisted display fields leave this Worker.
    const publicShareMatch = request.method === "GET" &&
      url.pathname.match(new RegExp("^/public/(video|story)/([A-Za-z0-9_-]{1,128})$"));
    if (publicShareMatch) {
      try {
        if (!env.FIREBASE_DATABASE_URL || !env.FIREBASE_SERVICE_ACCOUNT_JSON) {
          return json({ error: "Public share service abhi configure nahi hai." }, 503);
        }
        const kind = publicShareMatch[1];
        const id = publicShareMatch[2];
        const record = await firebaseRequest(env,
          (kind === "video" ? "posts/" : "stories/") + id, "GET");
        if (!record || typeof record !== "object") {
          return json({ error: "Yeh content mojood nahi ya remove ho chuka hai." }, 404);
        }
        if (String(record.privacy || "").trim().toLowerCase() !== "public") {
          return json({ error: "Yeh content public nahi hai." }, 404);
        }
        const mediaUrl = record.videoUrl || record.mediaUrl || record.url || "";
        let parsedMedia;
        try { parsedMedia = new URL(mediaUrl); } catch { parsedMedia = null; }
        if (!parsedMedia || parsedMedia.protocol !== "https:" ||
            parsedMedia.hostname !== "res.cloudinary.com") {
          return json({ error: "Is content ka public media link available nahi." }, 404);
        }
        const creator = typeof record.creator === "string"
          ? record.creator.slice(0, 100)
          : (record.creator && typeof record.creator === "object"
              ? { username: typeof record.creator.username === "string"
                  ? record.creator.username.slice(0, 40) : "" }
              : "");
        const post = { id, creator, privacy: "Public", videoUrl: mediaUrl };
        for (const key of ["caption", "title", "coverUrl", "thumbnailUrl", "createdAt"]) {
          if (record[key] !== undefined && record[key] !== null) post[key] = record[key];
        }
        return json({ ok: true, post });
      } catch (error) {
        return json({ error: "Public share load nahi ho saka." }, 503);
      }
    }

    // Public guest feed: Firebase Admin reads posts privately, then only explicitly Public
    // video records and a minimal public creator profile are returned to unauthenticated viewers.
    if (request.method === "GET" && url.pathname === "/public/feed") {
      try {
        if (!env.FIREBASE_DATABASE_URL || !env.FIREBASE_SERVICE_ACCOUNT_JSON) {
          return json({ error: "Public feed service abhi configure nahi hai." }, 503);
        }
        const rawPosts = await firebaseRequest(env, "posts", "GET");
        const publicEntries = Object.entries(rawPosts || {}).filter(([id, post]) =>
          post && typeof post === "object" &&
          String(post.privacy || "").trim().toLowerCase() === "public" &&
          typeof post.videoUrl === "string" && post.videoUrl.length > 0
        ).sort((a,b) => Number(b[1].createdAt || 0) - Number(a[1].createdAt || 0));
        const limit = Math.max(1, Math.min(30, Number(url.searchParams.get("limit")) || 20));
        const selected = publicEntries.slice(0, limit);
        const allowedPostFields = [
          "ownerId","userId","uid","creator","caption","privacy","videoUrl","thumbnailUrl",
          "coverUrl","music","createdAt","allowComments","videoType","duration","aspectRatio",
          "hashtags","soundId","soundTitle","soundArtist"
        ];
        const posts = selected.map(([id, post]) => {
          const clean = { id };
          for (const key of allowedPostFields) {
            if (post[key] !== undefined && post[key] !== null) clean[key] = post[key];
          }
          clean.ownerId = clean.ownerId || clean.userId || clean.uid || "";
          return clean;
        });
        const ownerIds = [...new Set(posts.map(post => post.ownerId).filter(Boolean))];
        const profiles = {};
        await Promise.all(ownerIds.map(async uid => {
          try {
            const profile = await firebaseRequest(env, "users/" + encodeURIComponent(uid), "GET");
            if (profile && typeof profile === "object") {
              profiles[uid] = {
                username: typeof profile.username === "string" ? profile.username.slice(0,40) : "",
                profileImage: typeof profile.profileImage === "string" ? profile.profileImage.slice(0,2048) : ""
              };
            }
          } catch (_) {}
        }));
        return json({ ok: true, posts, profiles, count: posts.length });
      } catch (error) {
        return json({ error: safeMessage(error) || "Public feed load nahi hui." }, 503);
      }
    }

    // Backblaze B2: issue short-lived upload credentials only to authenticated app users.
    // The permanent B2 application key never leaves this Worker.
    if (request.method === "POST" && url.pathname === "/media/b2/upload-target") {
      try {
        const auth = request.headers.get("Authorization") || "";
        const token = auth.startsWith("Bearer ") ? auth.slice(7) : "";
        if (!token) return json({ error: "Login required." }, 401);
        const account = await verifyFirebaseToken(token, env.FIREBASE_API_KEY);
        const appKeyId = String(env.B2_APPLICATION_KEY_ID || "");
        const appKey = String(env.B2_APPLICATION_KEY || "");
        const bucketId = String(env.B2_BUCKET_ID || "");
        const bucketName = String(env.B2_BUCKET_NAME || "");
        if (!appKeyId || !appKey || !bucketId || !bucketName) {
          return json({ error: "Backblaze B2 abhi configure nahi hua. Admin ko B2 secrets aur bucket details set karni hongi.", code: "B2_NOT_CONFIGURED" }, 503);
        }
        const body = await readJson(request);
        const category = String(body.category || "video");
        if (!["video", "story", "image"].includes(category)) return json({ error: "Media category invalid." }, 400);
        const contentType = String(body.contentType || "").toLowerCase().slice(0, 100);
        const allowedType = category === "image"
          ? /^image\/(jpeg|png|webp|gif)$/.test(contentType)
          : /^video\/(mp4|quicktime|webm|3gpp|x-m4v)$/.test(contentType);
        if (!allowedType) return json({ error: "Is media type ki upload ijazat nahi hai." }, 415);
        const extension = String(body.extension || (category === "image" ? "jpg" : "mp4")).toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 8);
        const objectName = "users/" + account.localId + "/" + category + "s/" + crypto.randomUUID() + "." + (extension || (category === "image" ? "jpg" : "mp4"));
        const basic = btoa(appKeyId + ":" + appKey);
        const authResponse = await fetch("https://api.backblazeb2.com/b2api/v4/b2_authorize_account", {
          headers: { "Authorization": "Basic " + basic }
        });
        const authData = await readJson(authResponse);
        if (!authResponse.ok || !authData.authorizationToken || !authData.apiInfo?.storageApi?.apiUrl) {
          throw new Error("Backblaze authorization fail: " + (authData.message || authData.code || authResponse.status));
        }
        const storageApi = authData.apiInfo.storageApi;
        const targetResponse = await fetch(storageApi.apiUrl + "/b2api/v4/b2_get_upload_url?bucketId=" + encodeURIComponent(bucketId), {
          headers: { "Authorization": authData.authorizationToken }
        });
        const targetData = await readJson(targetResponse);
        if (!targetResponse.ok || !targetData.uploadUrl || !targetData.authorizationToken) {
          throw new Error("Backblaze upload target nahi mila: " + (targetData.message || targetData.code || targetResponse.status));
        }
        const downloadUrl = String(storageApi.downloadUrl || "").replace(/\/$/, "");
        const publicUrl = downloadUrl + "/file/" + encodeURIComponent(bucketName) + "/" + objectName.split("/").map(encodeURIComponent).join("/");
        return json({
          ok: true,
          provider: "backblaze_b2",
          fileName: objectName,
          contentType,
          uploadUrl: targetData.uploadUrl,
          uploadAuthorizationToken: targetData.authorizationToken,
          publicUrl
        });
      } catch (error) {
        return json({ error: safeMessage(error) }, 400);
      }
    }

    // AI Calling Agent: authenticated user configuration, access requests and provider-neutral inbox.
    if (request.method === "GET" && url.pathname === "/ai-agent/config") {
      try {
        const auth = request.headers.get("Authorization") || "";
        const token = auth.startsWith("Bearer ") ? auth.slice(7) : "";
        if (!token) return json({ error: "Login required." }, 401);
        const account = await verifyFirebaseToken(token, env.FIREBASE_API_KEY);
        const [config, access, usage] = await Promise.all([
          firebaseRequest(env, "aiAgentConfig", "GET"),
          firebaseRequest(env, "aiCallAccess/" + account.localId, "GET"),
          firebaseRequest(env, "aiCallUsage/" + account.localId + "/" + pakistanDateKey(), "GET")
        ]);
        const policy = config || {};
        const userAccess = access || {};
        const allowed = policy.enabled === true && (userAccess.allowed === true || (policy.defaultAccess === true && userAccess.allowed !== false));
        const userDailyOverride = Number(userAccess.dailyMinutes || 0);
        const dailyMinutes = userDailyOverride > 0 ? userDailyOverride : Number(policy.defaultDailyMinutes || 0);
        const usedSeconds = Number(usage?.usedSeconds || 0);
        const limitSeconds = Math.max(0, dailyMinutes) * 60;
        return json({
          ok: true,
          enabled: policy.enabled === true,
          allowed,
          dailyMinutes: Math.max(0, dailyMinutes),
          usedSeconds,
          remainingSeconds: Math.max(0, limitSeconds - usedSeconds),
          allowInApp: policy.allowInApp === true,
          allowPhone: policy.allowPhone === true,
          languages: Array.isArray(policy.languages) ? policy.languages : [],
          providerConnected: false,
          providerName: "Not connected",
          callsEnabled: false,
          message: "AI calling provider tabhi active hoga jab real provider server-side configure aur test ho."
        });
      } catch (error) { return json({ error: safeMessage(error) }, 400); }
    }

    if (request.method === "GET" && url.pathname === "/ai-agent/history") {
      try {
        const auth = request.headers.get("Authorization") || "";
        const token = auth.startsWith("Bearer ") ? auth.slice(7) : "";
        if (!token) return json({ error: "Login required." }, 401);
        const account = await verifyFirebaseToken(token, env.FIREBASE_API_KEY);
        const data = await firebaseRequest(env, "aiCallSessions/" + account.localId, "GET");
        const items = Object.entries(data || {}).map(([id, item]) => ({ id, ...item }))
          .sort((a,b) => (b.createdAt || 0) - (a.createdAt || 0)).slice(0,50);
        return json({ ok: true, items });
      } catch (error) { return json({ error: safeMessage(error) }, 400); }
    }

    if (request.method === "POST" && url.pathname === "/ai-agent/request") {
      try {
        const auth = request.headers.get("Authorization") || "";
        const token = auth.startsWith("Bearer ") ? auth.slice(7) : "";
        if (!token) return json({ error: "Login required." }, 401);
        const account = await verifyFirebaseToken(token, env.FIREBASE_API_KEY);
        const body = await readJson(request);
        const channel = String(body.channel || "in_app");
        if (!["in_app", "phone"].includes(channel)) return json({ error: "Call channel invalid." }, 400);
        const phone = String(body.phone || "").trim();
        if (channel === "phone" && (!body.phoneConsent || !/^\+[1-9]\d{7,14}$/.test(phone))) {
          return json({ error: "External phone call ke liye valid international number aur explicit consent zaroori hai." }, 400);
        }
        const [config, access] = await Promise.all([
          firebaseRequest(env, "aiAgentConfig", "GET"),
          firebaseRequest(env, "aiCallAccess/" + account.localId, "GET")
        ]);
        const policy = config || {}, userAccess = access || {};
        const allowed = policy.enabled === true && (userAccess.allowed === true || (policy.defaultAccess === true && userAccess.allowed !== false));
        const userDailyOverride = Number(userAccess.dailyMinutes || 0);
        const dailyMinutes = userDailyOverride > 0 ? userDailyOverride : Number(policy.defaultDailyMinutes || 0);
        const usage = await firebaseRequest(env, "aiCallUsage/" + account.localId + "/" + pakistanDateKey(), "GET");
        const usedSeconds = Number(usage?.usedSeconds || 0);
        const remainingSeconds = Math.max(0, dailyMinutes * 60 - usedSeconds);
        const existingRequests = await firebaseRequest(env, "aiCallSessions/" + account.localId, "GET");
        const recentPending = Object.entries(existingRequests || {})
          .map(([id, item]) => ({ id, ...item }))
          .find(item => item.channel === channel && ["access_pending", "provider_pending"].includes(item.status) && Date.now() - Number(item.createdAt || 0) < 10 * 60 * 1000);
        if (recentPending) {
          return json({ ok: true, requestId: recentPending.id, status: recentPending.status, alreadyPending: true, providerConnected: false, message: "Is call type ki request pehle se pending hai. Admin Support Inbox mein usi request ko dekhega." });
        }
        const channelEnabled = channel === "in_app" ? policy.allowInApp === true : policy.allowPhone === true;
        const providerReady = false;
        const now = Date.now();
        const accessPending = !allowed || remainingSeconds <= 0 || !channelEnabled;
        const session = {
          userId: account.localId,
          username: String(account.displayName || "User").slice(0,60),
          channel,
          phone: channel === "phone" ? phone : null,
          phoneConsent: channel === "phone" ? true : false,
          transcriptConsent: body.transcriptConsent === true,
          requestType: accessPending ? "access_request" : (providerReady ? "provider_session_request" : "provider_setup_request"),
          status: accessPending ? "access_pending" : "provider_pending",
          provider: env.ZEGO_AI_AGENT_PROVIDER || null,
          providerConnected: false,
          chargedSeconds: 0,
          createdAt: now,
          updatedAt: now,
          note: !allowed ? "User ne AI Calling Agent access request ki." : (remainingSeconds <= 0 ? "Daily usage limit reached." : (!channelEnabled ? "Selected call channel abhi admin ne enable nahi kiya." : "Real calling provider abhi configure/test nahi hua."))
        };
        const saved = await firebaseRequest(env, "aiCallSessions/" + account.localId, "POST", session);
        if (!saved?.name) throw new Error("AI call request save nahi hui.");
        const inboxSaved = await firebaseRequest(env, "supportInbox/aiCalls", "POST", { sessionId: saved.name, ...session });
        if (inboxSaved?.name) await firebaseRequest(env, "aiCallSessions/" + account.localId + "/" + saved.name, "PATCH", { inboxId: inboxSaved.name });
        return json({ ok: true, requestId: saved.name, status: session.status, requestType: session.requestType, providerConnected: false, message: session.status === "access_pending" ? "Access request admin inbox mein bhej di gayi hai." : "Request admin inbox mein save ho gayi hai. Real provider connect hone tak call start nahi hogi." });
      } catch (error) { return json({ error: safeMessage(error) }, 400); }
    }

    if (request.method === "POST" && url.pathname === "/ai-agent/translate") {
      try {
        const auth = request.headers.get("Authorization") || "";
        const token = auth.startsWith("Bearer ") ? auth.slice(7) : "";
        if (!token) return json({ error: "Login required." }, 401);
        const account = await verifyFirebaseToken(token, env.FIREBASE_API_KEY);
        const [policy, userAccess, usage] = await Promise.all([
          firebaseRequest(env, "aiAgentConfig", "GET"),
          firebaseRequest(env, "aiCallAccess/" + account.localId, "GET"),
          firebaseRequest(env, "aiCallUsage/" + account.localId + "/" + pakistanDateKey(), "GET")
        ]);
        const overrideMinutes = Number(userAccess?.dailyMinutes || 0);
        const dailyMinutes = overrideMinutes > 0 ? overrideMinutes : Number(policy?.defaultDailyMinutes || 0);
        const allowed = policy?.enabled === true && (userAccess?.allowed === true || (policy?.defaultAccess === true && userAccess?.allowed !== false));
        if (!allowed) return json({ error: "AI translation access admin approval ke baad available hogi." }, 403);
        if (Number(usage?.usedSeconds || 0) >= dailyMinutes * 60) return json({ error: "Daily AI usage limit reached." }, 429);
        const body = await readJson(request);
        const text = String(body.text || "").trim().slice(0,1200);
        const language = String(body.language || "").trim().slice(0,50);
        if (!text || !language) return json({ error: "Text aur target language zaroori hain." }, 400);
        const translationResponse = await fetch("https://gen-live-background-api.vercel.app/api/transcribe", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "translate", language, segments: [{ id: "ai-call-caption", text }] })
        });
        const translationData = await translationResponse.json().catch(() => ({}));
        if (!translationResponse.ok || !Array.isArray(translationData.segments)) {
          return json({ error: translationData?.error || "Existing subtitle translation service unavailable hai." }, 502);
        }
        const translated = String(translationData.segments.find(item => String(item.id) === "ai-call-caption")?.text || "").trim();
        if (!translated) return json({ error: "Translation result empty hai." }, 502);
        return json({ ok: true, text: translated, language });
      } catch (error) { return json({ error: safeMessage(error) }, 400); }
    }

    if (request.method === "GET" && url.pathname === "/admin/ai-calls") {
      return new Response(aiCallingAdminPage(env.FIREBASE_API_KEY || ""), { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
    }
    if (request.method === "GET" && url.pathname === "/admin/ai-calls/data") {
      try {
        await requireAdmin(request, env);
        const [config, inbox, sessions, audit] = await Promise.all([
          firebaseRequest(env, "aiAgentConfig", "GET"),
          firebaseRequest(env, "supportInbox/aiCalls", "GET"),
          firebaseRequest(env, "aiCallSessions", "GET"),
          firebaseRequest(env, "aiAgentAudit", "GET")
        ]);
        const items = Object.entries(inbox || {}).map(([id, item]) => ({ id, ...item }))
          .sort((a,b) => (b.createdAt || 0) - (a.createdAt || 0)).slice(0,200);
        const usageByUser = {};
        const userIds = [...new Set(items.map(item => String(item.userId || "")).filter(Boolean))];
        await Promise.all(userIds.map(async uid => {
          const [access, usage] = await Promise.all([
            firebaseRequest(env, "aiCallAccess/" + uid, "GET"),
            firebaseRequest(env, "aiCallUsage/" + uid + "/" + pakistanDateKey(), "GET")
          ]);
          const override = Number(access?.dailyMinutes || 0);
          const dailyMinutes = override > 0 ? override : Number(config?.defaultDailyMinutes || 0);
          usageByUser[uid] = {
            allowed: access?.allowed === true || (config?.defaultAccess === true && access?.allowed !== false),
            dailyMinutes,
            usedSeconds: Number(usage?.usedSeconds || 0),
            remainingSeconds: Math.max(0, dailyMinutes * 60 - Number(usage?.usedSeconds || 0))
          };
        }));
        const auditItems = Object.entries(audit || {}).map(([id, item]) => ({ id, ...item }))
          .sort((a,b) => (b.createdAt || 0) - (a.createdAt || 0)).slice(0,50);
        return json({ ok: true, config: config || {}, items, usageByUser, auditItems, sessionUsers: Object.keys(sessions || {}).length });
      } catch (error) { return json({ error: safeMessage(error) }, 401); }
    }
    if (request.method === "POST" && url.pathname === "/admin/ai-agent/config") {
      try {
        await requireAdmin(request, env);
        const body = await readJson(request);
        const daily = Math.max(0, Math.min(1440, Math.floor(Number(body.defaultDailyMinutes) || 0)));
        const languages = Array.isArray(body.languages) ? body.languages.map(x => String(x).slice(0,40)).filter(Boolean).slice(0,40) : ["Urdu", "English"];
        const config = {
          enabled: body.enabled === true,
          defaultAccess: body.defaultAccess === true,
          defaultDailyMinutes: daily,
          allowInApp: body.allowInApp === true,
          allowPhone: body.allowPhone === true,
          languages,
          updatedAt: Date.now(),
          updatedBy: env.ADMIN_UID
        };
        const before = await firebaseRequest(env, "aiAgentConfig", "GET");
        await firebaseRequest(env, "aiAgentConfig", "PUT", config);
        await logAiAgentAudit(env, "update_policy", "aiAgentConfig", before, config);
        return json({ ok: true, config });
      } catch (error) { return json({ error: safeMessage(error) }, 400); }
    }
    if (request.method === "POST" && url.pathname === "/admin/ai-agent/access") {
      try {
        await requireAdmin(request, env);
        const body = await readJson(request);
        const uid = String(body.uid || "");
        if (!/^[A-Za-z0-9_-]{1,128}$/.test(uid)) return json({ error: "User ID invalid." }, 400);
        const dailyMinutes = Math.max(0, Math.min(1440, Math.floor(Number(body.dailyMinutes) || 0)));
        const access = { allowed: body.allowed === true, dailyMinutes, updatedAt: Date.now(), updatedBy: env.ADMIN_UID };
        const before = await firebaseRequest(env, "aiCallAccess/" + uid, "GET");
        await firebaseRequest(env, "aiCallAccess/" + uid, "PUT", access);
        await logAiAgentAudit(env, "update_user_access", uid, before, access);
        return json({ ok: true, uid, access });
      } catch (error) { return json({ error: safeMessage(error) }, 400); }
    }
    if (request.method === "POST" && url.pathname === "/admin/ai-calls/status") {
      try {
        await requireAdmin(request, env);
        const body = await readJson(request);
        const uid = String(body.uid || ""), id = String(body.id || ""), status = String(body.status || "");
        if (!/^[A-Za-z0-9_-]{1,128}$/.test(uid) || !/^[A-Za-z0-9_-]{1,128}$/.test(id) || !["access_pending","provider_pending","approved","rejected","closed"].includes(status)) return json({ error: "Status update invalid." }, 400);
        const sessionPath = "aiCallSessions/" + uid + "/" + id;
        const before = await firebaseRequest(env, sessionPath, "GET");
        if (!before) return json({ error: "AI call request nahi mili." }, 404);
        const patch = { status, updatedAt: Date.now(), adminNote: String(body.adminNote || "").slice(0,500) };
        await firebaseRequest(env, sessionPath, "PATCH", patch);
        if (before.inboxId) await firebaseRequest(env, "supportInbox/aiCalls/" + before.inboxId, "PATCH", patch);
        await logAiAgentAudit(env, "update_request_status", uid + "/" + id, before, patch);
        return json({ ok: true });
      } catch (error) { return json({ error: safeMessage(error) }, 400); }
    }

    // Authenticated Firebase Cloud Messaging delivery for one recipient.
    if (request.method === "POST" && url.pathname === "/push/send") {
      try {
        const auth = request.headers.get("Authorization") || "";
        const firebaseToken = auth.startsWith("Bearer ") ? auth.slice(7) : "";
        if (!firebaseToken) return json({ error: "Login required." }, 401);
        const sender = await verifyFirebaseToken(firebaseToken, env.FIREBASE_API_KEY);
        const body = await readJson(request);
        const recipientId = String(body.recipientId || "").trim();
        const kind = String(body.kind || "message");
        if (!recipientId || recipientId.length > 128) return json({ error: "Recipient missing." }, 400);
        if (!["message","audio_call","video_call","missed_audio_call","missed_video_call"].includes(kind)) {
          return json({ error: "Invalid notification type." }, 400);
        }
        if (recipientId === sender.localId) return json({ ok: true, sent: 0 });
        const tokens = await firebaseRequest(env, "deviceTokens/" + recipientId, "GET");
        const devices = Object.entries(tokens || {}).filter(([,v]) => v && v.token).map(([id,v]) => ({ id, token: String(v.token) }));
        if (!devices.length) return json({ ok: true, sent: 0, reason: "No registered recipient devices." });
        const service = JSON.parse(env.FIREBASE_SERVICE_ACCOUNT_JSON || "{}");
        const projectId = service.project_id;
        if (!projectId) throw new Error("Firebase service account project_id missing hai.");
        const accessToken = await getFirebaseAdminToken(env);
        const title = String(body.title || (kind === "message" ? "New message" : kind.includes("video") ? "Video call" : "Audio call")).slice(0, 90);
        const messageBody = String(body.body || (kind === "message" ? "Aapko naya message mila hai." : kind.includes("missed") ? "Missed call" : "Incoming call")).slice(0, 180);
        const channelId = kind === "message" ? "messages" : "calls";
        let sent = 0;
        const failures = [];
        for (const device of devices) {
          const response = await fetch("https://fcm.googleapis.com/v1/projects/" + encodeURIComponent(projectId) + "/messages:send", {
            method: "POST",
            headers: { "Authorization": "Bearer " + accessToken, "Content-Type": "application/json" },
            body: JSON.stringify({
              message: {
                token: device.token,
                notification: { title, body: messageBody },
                android: {
                  priority: "HIGH",
                  notification: {
                    channel_id: channelId,
                    sound: "default",
                    default_sound: true,
                    visibility: "PUBLIC"
                  }
                },
                data: { kind, senderId: sender.localId, recipientId }
              }
            })
          });
          const result = await readJson(response);
          if (response.ok) sent++;
          else {
            failures.push({ deviceId: device.id, error: result.error?.message || "FCM send failed" });
            if ([400,404].includes(response.status) && /UNREGISTERED|registration-token-not-registered/i.test(JSON.stringify(result))) {
              await firebaseRequest(env, "deviceTokens/" + recipientId + "/" + device.id, "DELETE");
            }
          }
        }
        return json({ ok: true, sent, failed: failures.length, failures });
      } catch (error) {
        return json({ error: safeMessage(error) }, 400);
      }
    }

    // Authenticated ZEGO RTC Token04 endpoint. Firebase UID is the ZEGO user ID.
    if (request.method === "POST" && url.pathname === "/zego/token") {
      try {
        const auth = request.headers.get("Authorization") || "";
        const firebaseToken = auth.startsWith("Bearer ") ? auth.slice(7) : "";
        if (!firebaseToken) return json({ error: "Login required." }, 401);
        if (!env.ZEGO_APP_ID || !env.ZEGO_SERVER_SECRET) {
          return json({ error: "ZEGO token service configuration missing hai." }, 503);
        }
        const account = await verifyFirebaseToken(firebaseToken, env.FIREBASE_API_KEY);
        const appId = Number(env.ZEGO_APP_ID);
        const generated = await generateZegoToken04(
          appId,
          account.localId,
          env.ZEGO_SERVER_SECRET,
          3600
        );
        return json({
          ok: true,
          appId,
          userId: account.localId,
          token: generated.token,
          expiresAt: generated.expire
        });
      } catch (error) {
        return json({ error: safeMessage(error) }, 400);
      }
    }

    // Authenticated Help Support and AI Help Chat API.
    if ((url.pathname === "/help/history" && request.method === "GET") ||
        (url.pathname === "/help/chat" && request.method === "POST")) {
      try {
        const auth=request.headers.get("Authorization")||"";
        const token=auth.startsWith("Bearer ")?auth.slice(7):"";
        if(!token) return json({error:"Login required."},401);
        const account=await verifyFirebaseToken(token,env.FIREBASE_API_KEY);
        const uid=account.localId;
        const kind=url.pathname==="/help/history"?(url.searchParams.get("type")||"support"):"";
        let body={};
        if(request.method==="POST") body=await request.json();
        const type=request.method==="POST"?String(body.type||"support"):kind;
        if(!["support","ai"].includes(type)) return json({error:"Chat type invalid."},400);
        const path=type==="ai"?"aiHelpChat":"helpSupportChat";
        if(request.method==="GET") {
          const items=await firebaseRequest(env,"users/"+uid+"/"+path,"GET");
          return json({ok:true,items:items||{}});
        }
        const message=String(body.message||"").trim();
        const imageUrl=String(body.imageUrl||"").trim();
        if((!message&&!imageUrl)||message.length>2000) return json({error:"Message ya screenshot bhejein. Text 2000 characters se zyada nahi ho sakta."},400);
        if(imageUrl) {
          let image;
          try { image=new URL(imageUrl); } catch { return json({error:"Screenshot URL valid nahi hai."},400); }
          if(image.protocol!=="https:"||image.hostname!=="res.cloudinary.com"||!image.pathname.startsWith("/esfbp8hc/image/upload/")) {
            return json({error:"Sirf Gen Video Live ke secure screenshot uploads allowed hain."},400);
          }
        }
        let ticket=null;
        if(type==="support") {
          const existingTickets=await firebaseRequest(env,"users/"+uid+"/helpTickets","GET");
          const activeTicket=Object.entries(existingTickets||{}).map(([id,item])=>({id,...item}))
            .filter(item=>["Pending","Under Review"].includes(item.status))
            .sort((a,b)=>(b.updatedAt||b.createdAt||0)-(a.updatedAt||a.createdAt||0))[0];
          if(activeTicket) {
            ticket={id:activeTicket.id,ticketNumber:activeTicket.ticketNumber,status:activeTicket.status,createdAt:activeTicket.createdAt};
            await firebaseRequest(env,"users/"+uid+"/helpTickets/"+activeTicket.id,"PATCH",{updatedAt:Date.now(),lastMessageAt:Date.now()});
          } else {
            const createdAt=Date.now();
            const ticketNumber="GVL-"+createdAt.toString(36).toUpperCase();
            const created=await firebaseRequest(env,"users/"+uid+"/helpTickets","POST",{
              ticketNumber,status:"Pending",category:String(body.category||"General").slice(0,60),
              subject:message.slice(0,100),description:message.slice(0,2000),
              createdAt,updatedAt:createdAt,expectedResponse:"1–2 days"
            });
            if(!created?.name) throw new Error("Support ticket create nahi hua.");
            ticket={id:created.name,ticketNumber,status:"Pending",createdAt};
          }
        }
        const userRecord={text:message,...(imageUrl?{imageUrl}:{}),...(ticket?{ticketNumber:ticket.ticketNumber,ticketStatus:ticket.status}:{}),senderId:uid,senderName:String(body.senderName||account.displayName||"User").slice(0,60),senderType:"user",createdAt:Date.now()};
        const saved=await firebaseRequest(env,"users/"+uid+"/"+path,"POST",userRecord);
        if(!saved?.name) throw new Error("Message save nahi hua.");
        let aiReply=null;
        let aiActionType=null;
        if(type==="ai") {
          const helpHistory=await firebaseRequest(env,"users/"+uid+"/"+path,"GET");
          const pastMessages=Object.values(helpHistory||{}).slice(-12);
          const passwordHelp=/forgot.{0,20}password|password.{0,30}(reset|change|badal|bhool|bhul|yaad nahi)|change.{0,20}password|reset.{0,20}password|password.{0,20}change|password.{0,20}reset/i.test(message);
          const asksForLink=/\b(link|url|button)\b|bhej do|bhej dein|send (me )?(the )?link|samajh nahi|nahi samjha|not understand|didn't understand/i.test(message);
          const previousPasswordHelp=pastMessages.slice(0,-1).some(x=>x.senderType==="user"&&/password|forgot|reset/i.test(String(x.text||"")));
          if(passwordHelp&&asksForLink || asksForLink&&previousPasswordHelp) {
            aiActionType="password_reset";
            aiReply="Theek hai. Neeche button dabayein. Firebase aapke registered email par secure password reset link bhejega. Email ka link khol kar naya password set kar lein.";
            await firebaseRequest(env,"users/"+uid+"/"+path,"POST",{
              text:aiReply,senderId:"gen-video-live-ai",senderName:"Gen Video Live AI",
              senderType:"ai",actionType:aiActionType,createdAt:Date.now()
            });
          } else if(passwordHelp) {
            aiReply="Bilkul, password change karne ka tareeqa yeh hai:\n1. Login screen par wapas jayein.\n2. “Forgot Password? Recover Account” par tap karein.\n3. Apne Gen Video Live account ka registered email likhein.\n4. Reset email bhejne ka button dabayein.\n5. Email ke Inbox ya Spam folder mein Firebase ka email kholein.\n6. Email mein diye gaye secure link par tap karke naya password set karein.\n\nAgar yeh steps samajh na aayein, isi chat mein “Link bhej dein” likhein. Main aapko reset link bhejne ka button de dunga.";
            await firebaseRequest(env,"users/"+uid+"/"+path,"POST",{
              text:aiReply,senderId:"gen-video-live-ai",senderName:"Gen Video Live AI",
              senderType:"ai",createdAt:Date.now()
            });
          } else {
          if(!env.AI) return json({ok:true,saved:true,aiConfigured:false,messageId:saved.name,error:"Cloudflare Workers AI binding configure nahi hai. Admin se AI binding enable karwani hogi."},503);
          const history=helpHistory;
          const recent=Object.values(history||{}).slice(-12).map(x=>{
            const role=x.senderType==="ai"?"assistant":"user";
            const text=String(x.text||"").slice(0,2000);
            if(!x.imageUrl) return {role,content:text};
            const parts=[];
            if(text) parts.push({type:"text",text});
            else parts.push({type:"text",text:"Please inspect this attached screenshot and explain the visible Gen Video Live issue."});
            parts.push({type:"image_url",image_url:{url:x.imageUrl}});
            return {role,content:parts};
          }).filter(x=>Array.isArray(x.content)||String(x.content||"").trim());
          try {
            const result=await env.AI.run("@cf/qwen/qwen3.8-27b",{messages:[
              {role:"system",content:"You are the official Gen Video Live app support assistant. Reply in simple Roman Urdu when the user writes Roman Urdu; otherwise reply in the user's language. Be concise, respectful, and give practical step-by-step help.\n\nCONFIRMED GEN VIDEO LIVE FACTS:\n- The Live feature unlocks only when the account reaches at least 1,000 real followers. Below 1,000 followers, Live stays locked. Do not say the requirement is unknown.\n- Users can sign up and log in with their account.\n- The app has a vertical video feed and a Create (+) flow for video uploads.\n- Video upload supports selecting a video from the phone gallery, adding a caption, choosing who can watch (Public or Private), and uploading/posting.\n- The server enforces an upload video duration of 10 to 30 seconds. If a video is outside this range, explain that it must be between 10 and 30 seconds.\n- Help Support is available for contacting the human support team.\n\nHELP CENTER CATEGORIES AND HOW TO GUIDE USERS:\n- Account: For login, signup, password recovery, username, profile and account access questions, explain the relevant safe steps one by one. For password recovery, first explain: return to Login, tap “Forgot Password? Recover Account”, enter the registered email, send the reset email, check Inbox/Spam, open Firebase's secure email link, and set a new password. Do not immediately send a reset link; offer it only if the user says they did not understand or asks for the link.\n- Privacy & Safety: For privacy, blocked accounts, harassment, abuse, suspicious activity or safety concerns, explain safe reporting and account-protection steps. Do not claim an unverified in-app control exists. For account-specific or urgent safety cases, guide them to Help Support and explain that a human team reviews the report.\n- Posts: For upload, feed, views and post questions, give clear step-by-step instructions using only confirmed features. Upload: tap Create (+), choose a gallery video, add caption if wanted, select Public or Private, then upload/post; video duration must be 10–30 seconds. For a video report, explain what information to prepare, then offer the Video Report page/button only if the user asks for it or cannot follow the explanation.\n- LIVE: Explain that LIVE unlocks at 1,000 real followers. For other LIVE features, give only confirmed steps; if exact steps are not confirmed, say so and direct the user to Help Support rather than guessing.\n- Using Gen Video Live: For messages, follows, likes, saves and app navigation, explain the steps only when supported by confirmed app behavior. If unsure about a button or menu, ask what the user sees or request a screenshot; do not invent instructions.\n- Monetization: For creator rewards, promotions, earnings, payments and eligibility, explain only verified information. Never invent payment methods, amounts, fees, payout dates or eligibility. For account/payment disputes, direct the user to Help Support.\n- Other: For settings, search, support history and other app questions, provide simple step-by-step guidance only for confirmed screens. Unknown topics should go to Help Support.\n- For every category, FIRST explain the process in simple Roman Urdu (or the user's language), numbered steps, and tell the user what to tap next. Do not jump away from AI chat just because a category keyword appears. If the user replies that they do not understand, asks “link bhejo”, “button kahan hai”, or requests a direct page, then provide a clear in-app page/action link or button when one exists. If no confirmed direct page exists, say so honestly and open/offer Help Support. Never fabricate URLs or deep links.\n\nANSWERING RULES:\n- Use only the confirmed facts above and information established in the conversation. Never invent a button, menu, policy, fee, feature, follower requirement, or account status.\n- If a detail is not confirmed, say honestly that you cannot confirm it and direct the user to Help Support; do not guess.\n- For the Live follower question, clearly answer: 1,000 real followers.\n- For video upload questions, explain: open Create (+), select the gallery video, add a caption if desired, choose Public or Private, then upload/post. Mention the 10–30 second duration rule.\n- Ask only one clear follow-up question when necessary.\n- Never claim you changed account data, checked a user's private account, or performed an action unless a tool actually confirmed it.\n- When the user attaches a screenshot, inspect the image carefully, describe only what is visible, and give safe step-by-step troubleshooting. Do not claim to see hidden account data or infer private information from the screenshot.\n- For account-specific issues, payment disputes, reports, or safety complaints, direct the user to Help Support for a human agent."},
              ...recent
            ]});
            const rawReply =
              result?.response ??
              result?.result?.response ??
              result?.choices?.[0]?.message?.content ??
              result?.result?.choices?.[0]?.message?.content ??
              result?.output_text ??
              result?.result?.output_text;
            if(typeof rawReply!=="string" || !rawReply.trim()) {
              throw new Error("AI model ne pehchanne wala text response nahi diya.");
            }
            aiReply=rawReply.trim().slice(0,4000);
            const aiRecord={text:aiReply,senderId:"gen-video-live-ai",senderName:"Gen Video Live AI",senderType:"ai",createdAt:Date.now()};
            await firebaseRequest(env,"users/"+uid+"/"+path,"POST",aiRecord);
          } catch(aiFailure) {
            // User ka sawal pehle hi save ho chuka hai; AI failure ko message-send failure na banayein.
            return json({ok:true,saved:true,messageId:saved.name,reply:null,aiError:safeMessage(aiFailure)});
          }
          }
        }
        return json({ok:true,saved:true,messageId:saved.name,reply:aiReply,actionType:aiActionType,ticket});
      } catch(e) { return json({error:safeMessage(e)},400); }
    }


    if (request.method === "GET" && url.pathname === "/email/unsubscribe") {
      try {
        const uid = String(url.searchParams.get("uid") || "");
        const signature = String(url.searchParams.get("sig") || "");
        if (!/^[A-Za-z0-9_-]{1,128}$/.test(uid) || !signature) return new Response("Unsubscribe link invalid hai.", { status: 400 });
        const expected = await emailUnsubscribeSignature(env, uid);
        if (signature.length !== expected.length) return new Response("Unsubscribe link invalid hai.", { status: 403 });
        let diff = 0;
        for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ signature.charCodeAt(i);
        if (diff !== 0) return new Response("Unsubscribe link invalid hai.", { status: 403 });
        await firebaseRequest(env, "users/" + uid + "/emailPreferences", "PATCH", { productUpdates: false, updatedAt: Date.now() });
        return new Response("<!doctype html><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><title>Unsubscribed</title><body style=\"font-family:Arial;background:#10101a;color:white;padding:32px;text-align:center\"><h2 style=\"color:#ff4fc8\">Gen Video Live</h2><p>Aap product update emails se unsubscribe ho gaye hain.</p></body>", { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
      } catch (e) { return new Response("Unsubscribe process nahi ho saka.", { status: 500 }); }
    }
    // App-only password recovery: one-time email OTP; no browser reset link.
    if (request.method === "POST" && url.pathname === "/auth/password-recovery/send") {
      try {
        if (!env.RESEND_API_KEY || !env.RESEND_FROM) {
          return json({ error: "Password recovery email service configure nahi hai." }, 503);
        }
        const body = await readJson(request);
        const email = String(body.email || "").trim().toLowerCase();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
          return json({ error: "Email address ka format valid nahi hai." }, 400);
        }
        const account = await findAuthUserByEmail(env, email);
        // Same response for unknown and unverified accounts to prevent account enumeration.
        if (!account || account.disabled === true || account.emailVerified !== true) {
          return json({ ok: true, message: "Agar verified account maujood hai to code email kar diya gaya hai." });
        }
        const uid = String(account.localId || "");
        if (!/^[A-Za-z0-9_-]{1,128}$/.test(uid)) {
          return json({ ok: true, message: "Agar verified account maujood hai to code email kar diya gaya hai." });
        }
        const now = Date.now();
        const existing = await firebaseRequest(env, "passwordRecovery/" + uid, "GET");
        if (existing?.lastSentAt && now - Number(existing.lastSentAt) < 60000) {
          return json({ error: "Naya code bhejne se pehle 60 seconds intezar karein." }, 429);
        }
        const random = new Uint32Array(1);
        crypto.getRandomValues(random);
        const code = String(random[0] % 1000000).padStart(6, "0");
        const record = {
          codeHash: await passwordRecoveryCodeHash(env, uid, code),
          createdAt: now,
          expiresAt: now + 5 * 60 * 1000,
          lastSentAt: now,
          attempts: 0
        };
        await firebaseRequest(env, "passwordRecovery/" + uid, "PUT", record);
        const html = "<div style=\"font-family:Arial,sans-serif;max-width:560px;margin:auto;color:#171727\">" +
          "<h2 style=\"color:#ff315f\">Gen Video Live</h2>" +
          "<p>Aapke password recovery code:</p>" +
          "<div style=\"font-size:32px;font-weight:bold;letter-spacing:8px;padding:18px;background:#f3f3f7;border-radius:12px;text-align:center\">" + code + "</div>" +
          "<p>Yeh code 5 minutes mein expire ho jayega. Is code ko kisi ke saath share na karein.</p>" +
          "<small>Agar aap ne password recovery request nahi ki, to is email ko ignore kar dein.</small></div>";
        const sent = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: { "Authorization": "Bearer " + env.RESEND_API_KEY, "Content-Type": "application/json" },
          body: JSON.stringify({
            from: env.RESEND_FROM,
            to: [email],
            subject: "Your Gen Video Live password recovery code",
            html,
            text: "Your Gen Video Live password recovery code is " + code + ". It expires in 5 minutes. Do not share this code."
          })
        });
        const sentData = await readJson(sent);
        if (!sent.ok) {
          await firebaseRequest(env, "passwordRecovery/" + uid, "DELETE");
          throw new Error(sentData.message || "Recovery email send nahi ho saki.");
        }
        return json({ ok: true, message: "Agar verified account maujood hai to code email kar diya gaya hai." });
      } catch (error) {
        return json({ error: safeMessage(error) }, 400);
      }
    }

    if (request.method === "POST" && url.pathname === "/auth/password-recovery/verify") {
      try {
        const body = await readJson(request);
        const email = String(body.email || "").trim().toLowerCase();
        const code = String(body.code || "").trim();
        const newPassword = String(body.newPassword || "");
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254 ||
            !/^\d{6}$/.test(code) || newPassword.length < 6 || newPassword.length > 128) {
          return json({ error: "Email, 6-digit code ya naya password valid nahi." }, 400);
        }
        const account = await findAuthUserByEmail(env, email);
        if (!account || account.disabled === true || account.emailVerified !== true || !account.localId) {
          return json({ error: "Code invalid ya expire ho gaya. Naya code mangwayein." }, 400);
        }
        const uid = String(account.localId);
        const path = "passwordRecovery/" + uid;
        const record = await firebaseRequest(env, path, "GET");
        if (!record || !record.codeHash || Number(record.expiresAt) < Date.now()) {
          await firebaseRequest(env, path, "DELETE");
          return json({ error: "Code expire ho gaya. Naya code mangwayein." }, 400);
        }
        const attempts = Number(record.attempts || 0);
        if (attempts >= 5) {
          await firebaseRequest(env, path, "DELETE");
          return json({ error: "Bohat zyada ghalat codes. Naya code mangwayein." }, 429);
        }
        const submittedHash = await passwordRecoveryCodeHash(env, uid, code);
        if (!constantTimeTextEqual(record.codeHash, submittedHash)) {
          const nextAttempts = attempts + 1;
          if (nextAttempts >= 5) await firebaseRequest(env, path, "DELETE");
          else await firebaseRequest(env, path, "PATCH", { attempts: nextAttempts });
          return json({ error: "Verification code sahi nahi hai." }, 400);
        }
        const service = JSON.parse(env.FIREBASE_SERVICE_ACCOUNT_JSON || "{}");
        if (!service.project_id) throw new Error("Firebase service account project_id missing hai.");
        const accessToken = await getFirebaseAdminToken(env);
        const updateResponse = await fetch(
          "https://identitytoolkit.googleapis.com/v1/projects/" +
            encodeURIComponent(service.project_id) + "/accounts:update",
          {
            method: "POST",
            headers: { "Authorization": "Bearer " + accessToken, "Content-Type": "application/json" },
            body: JSON.stringify({ localId: uid, password: newPassword, validSince: String(Math.floor(Date.now() / 1000)) })
          }
        );
        const updateData = await readJson(updateResponse);
        if (!updateResponse.ok) {
          const detail = updateData.error?.message || "Firebase password update fail hui.";
          if (detail.includes("WEAK_PASSWORD")) return json({ error: "Password kam az kam 6 characters ka hona chahiye." }, 400);
          throw new Error(detail);
        }
        await firebaseRequest(env, path, "DELETE");
        return json({ ok: true, message: "Password successfully reset ho gaya. Ab app mein login karein." });
      } catch (error) {
        return json({ error: safeMessage(error) }, 400);
      }
    }

    if (request.method === "GET" && url.pathname === "/admin/email") {
      return new Response(emailAdminPage(env.FIREBASE_API_KEY || ""), {
        headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" }
      });
    }
    if (request.method === "GET" && url.pathname === "/admin/email/users") {
      try {
        await requireAdmin(request, env);
        const profiles = await firebaseRequest(env, "users", "GET");
        const ids = Object.keys(profiles || {}).filter(uid => /^[A-Za-z0-9_-]{1,128}$/.test(uid));
        const authUsers = await listFirebaseAuthUsers(env, ids);
        const items = authUsers
          .filter(u => u && u.localId && u.email && u.emailVerified === true && u.disabled !== true)
          .map(u => ({
            uid: u.localId,
            email: String(u.email).slice(0, 254),
            name: String(profiles?.[u.localId]?.username || profiles?.[u.localId]?.displayName || u.displayName || "User").slice(0, 80)
          }))
          .sort((a,b) => a.name.localeCompare(b.name));
        return json({ ok: true, items, total: items.length });
      } catch (e) { return json({ error: safeMessage(e) }, 401); }
    }
    if (request.method === "GET" && url.pathname === "/admin/email/campaigns") {
      try {
        await requireAdmin(request, env);
        const data = await firebaseRequest(env, "adminEmailCampaigns", "GET");
        const items = Object.entries(data || {}).map(([id, item]) => ({ id, ...item }))
          .sort((a,b) => (b.createdAt || 0) - (a.createdAt || 0)).slice(0, 20);
        return json({ ok: true, items });
      } catch (e) { return json({ error: safeMessage(e) }, 401); }
    }
    if (request.method === "POST" && url.pathname === "/admin/email/send") {
      try {
        const admin = await requireAdmin(request, env);
        if (!env.RESEND_API_KEY) return json({ error: "Resend API key Worker secret mein configure nahi hai." }, 503);
        const body = await readJson(request);
        const subject = String(body.subject || "").trim().slice(0, 150);
        const message = String(body.message || "").trim().slice(0, 5000);
        const recipientIds = [...new Set((Array.isArray(body.recipientIds) ? body.recipientIds : []).map(x => String(x)).filter(x => /^[A-Za-z0-9_-]{1,128}$/.test(x)))];
        if (!subject || !message || !recipientIds.length) return json({ error: "Subject, message aur selected users zaroori hain." }, 400);
        if (recipientIds.length > 100) return json({ error: "Ek campaign mein maximum 100 recipients select karein." }, 400);
        const profiles = await firebaseRequest(env, "users", "GET");
        const authUsers = await listFirebaseAuthUsers(env, recipientIds);
        const authById = new Map(authUsers.map(u => [u.localId, u]));
        const campaign = {
          subject, createdAt: Date.now(), createdBy: env.ADMIN_UID,
          mode: env.RESEND_FROM ? "verified-domain" : "test-only",
          total: recipientIds.length, sent: 0, failed: 0, skipped: 0, recipients: {}
        };
        const saved = await firebaseRequest(env, "adminEmailCampaigns", "POST", campaign);
        const campaignId = saved?.name;
        if (!campaignId) throw new Error("Campaign record Firebase mein save nahi hui.");
        let sent = 0, failed = 0, skipped = 0;
        for (const uid of recipientIds) {
          const authUser = authById.get(uid);
          const email = String(authUser?.email || "").trim().toLowerCase();
          let status = "pending", error = "";
          if (!authUser || authUser.emailVerified !== true || authUser.disabled === true || !email) {
            status = "skipped"; error = "Email verified nahi hai ya account unavailable hai."; skipped++;
          } else if (!env.RESEND_FROM && email !== String(admin.email || "").toLowerCase()) {
            status = "skipped"; error = "Domain verification se pehle Resend test mode sirf admin ke apne email ko allow karta hai."; skipped++;
          } else if (String(profiles?.[uid]?.emailPreferences?.productUpdates) === "false") {
            status = "skipped"; error = "User ne product update emails opt out ki hui hain."; skipped++;
          } else {
            try {
              const unsubscribeUrl = new URL("/email/unsubscribe?uid=" + encodeURIComponent(uid) + "&sig=" + await emailUnsubscribeSignature(env, uid), request.url).toString();
              const html = "<div style=\"font-family:Arial,sans-serif;color:#171727;max-width:600px;margin:auto\"><h2 style=\"color:#ff315f\">Gen Video Live</h2><p>" +
                message.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/\n/g,"<br>") +
                "</p><hr><small>Gen Video Live — Watch • Create • Connect<br><a href=\"" + unsubscribeUrl + "\">Unsubscribe from product update emails</a></small></div>";
              const response = await fetch("https://api.resend.com/emails", {
                method: "POST",
                headers: { "Authorization": "Bearer " + env.RESEND_API_KEY, "Content-Type": "application/json" },
                body: JSON.stringify({
                  from: env.RESEND_FROM || "Gen Video Live <onboarding@resend.dev>",
                  to: [email], subject, html,
                  headers: { "X-Entity-Ref-ID": campaignId + "-" + uid }
                })
              });
              const result = await readJson(response);
              if (!response.ok) throw new Error(result.message || result.name || "Resend delivery request fail hui.");
              status = "sent"; sent++;
            } catch (e) { status = "failed"; error = String(e?.message || e).slice(0, 250); failed++; }
          }
          campaign.recipients[uid] = { email, status, error, updatedAt: Date.now() };
          await firebaseRequest(env, "adminEmailCampaigns/" + campaignId + "/recipients/" + uid, "PUT", campaign.recipients[uid]);
          await firebaseRequest(env, "adminEmailCampaigns/" + campaignId, "PATCH", { sent, failed, skipped });
        }
        return json({ ok: true, campaignId, sent, failed, skipped, total: recipientIds.length });
      } catch (e) { return json({ error: safeMessage(e) }, 400); }
    }

    if(request.method==="GET" && url.pathname==="/admin/support/threads") {
      try {
        await requireAdmin(request,env);
        const users=await firebaseRequest(env,"users","GET");
        const items=[];
        for(const [uid,profile] of Object.entries(users||{})) {
          const messages=profile?.helpSupportChat;
          const tickets=profile?.helpTickets;
          if((!messages||typeof messages!=="object")&&(!tickets||typeof tickets!=="object")) continue;
          const list=Object.entries(messages||{}).map(([id,m])=>({id,...m})).sort((a,b)=>(a.createdAt||0)-(b.createdAt||0));
          const latestTicket=Object.entries(tickets||{}).map(([id,t])=>({id,...t})).sort((a,b)=>(b.updatedAt||b.createdAt||0)-(a.updatedAt||a.createdAt||0))[0]||null;
          if(list.length||latestTicket) items.push({uid,username:profile.username||profile.displayName||list[0]?.senderName||"User",messages:list,ticket:latestTicket});
        }
        items.sort((a,b)=>(b.messages[b.messages.length-1]?.createdAt||0)-(a.messages[a.messages.length-1]?.createdAt||0));
        return json({ok:true,items});
      } catch(e) { return json({error:safeMessage(e)},401); }
    }
    if(request.method==="POST" && url.pathname==="/admin/support/reply") {
      try {
        await requireAdmin(request,env);
        const b=await request.json(),uid=String(b.uid||""),message=String(b.message||"").trim();
        if(!/^[A-Za-z0-9_-]{1,128}$/.test(uid)||!message||message.length>2000) return json({error:"User ya message valid nahi."},400);
        const now=Date.now();
        const ticketData=await firebaseRequest(env,"users/"+uid+"/helpTickets","GET");
        const active=Object.entries(ticketData||{}).map(([id,item])=>({id,...item}))
          .filter(item=>["Pending","Under Review"].includes(item.status))
          .sort((a,b)=>(b.updatedAt||b.createdAt||0)-(a.updatedAt||a.createdAt||0))[0];
        if(active) await firebaseRequest(env,"users/"+uid+"/helpTickets/"+active.id,"PATCH",{status:"Under Review",updatedAt:now,lastReplyAt:now});
        const record={text:message,senderId:env.ADMIN_UID,senderName:"Gen Video Live Support",senderType:"support",...(active?{ticketNumber:active.ticketNumber,ticketStatus:"Under Review"}:{}),createdAt:now};
        const saved=await firebaseRequest(env,"users/"+uid+"/helpSupportChat","POST",record);
        return json({ok:true,id:saved?.name||null,ticketNumber:active?.ticketNumber||null});
      } catch(e) { return json({error:safeMessage(e)},401); }
    }
    if(request.method==="GET" && url.pathname==="/admin/support") {
      return new Response(supportAdminPage(env.FIREBASE_API_KEY||""),{headers:{"Content-Type":"text/html; charset=utf-8","Cache-Control":"no-store"}});
    }



    if(request.method==="GET" && url.pathname==="/admin/followers") {
      return new Response(fakeFollowerAdminPage(env.FIREBASE_API_KEY||""),{headers:{"Content-Type":"text/html; charset=utf-8","Cache-Control":"no-store"}});
    }
    if(request.method==="GET" && url.pathname==="/admin/followers/overview") {
      try { await requireAdmin(request,env); return json(await followerRiskOverview(env)); }
      catch(e) { return json({error:safeMessage(e)},401); }
    }
    if(request.method==="POST" && url.pathname==="/admin/followers/review") {
      try {
        const admin=await requireAdmin(request,env), body=await request.json();
        const uid=String(body.uid||""), decision=String(body.decision||"");
        const note=String(body.note||"").trim().slice(0,500);
        if(!/^[A-Za-z0-9_-]{1,128}$/.test(uid) || !["approved","rejected","request_info"].includes(decision))
          return json({error:"Review request valid nahi."},400);
        await firebaseRequest(env,"followerRiskReviews/"+uid,"PUT",{
          status:decision,note,reviewedBy:admin.localId,reviewedAt:Date.now(),
          reviewType:"manual_human_review",automaticEnforcement:false
        });
        if(decision==="request_info") {
          await firebaseRequest(env,"users/"+uid+"/helpSupportChat","POST",{
            text:"Gen Video Live Team ko aapke account ki follower activity review karne ke liye kuch additional information chahiye. Barah-e-karam app ke Help & Support mein team ko message karein.",
            senderId:env.ADMIN_UID,senderName:"Gen Video Live Safety Review",
            senderType:"support",category:"Follower activity review",createdAt:Date.now()
          });
        }
        return json({ok:true,status:decision,automaticEnforcement:false,
          userNotified:decision==="request_info"});
      } catch(e) { return json({error:safeMessage(e)},401); }
    }

    if(request.method==="GET" && url.pathname==="/admin/security") {
      return new Response(securityAdminPage(env.FIREBASE_API_KEY||""),{headers:{"Content-Type":"text/html; charset=utf-8","Cache-Control":"no-store"}});
    }
    if(request.method==="GET" && url.pathname==="/admin/security/events") {
      try {
        await requireAdmin(request,env);
        const data=await firebaseRequest(env,"securityIncidents","GET");
        const items=Object.entries(data||{}).map(([id,item])=>({id,...item}))
          .sort((a,b)=>(b.createdAt||0)-(a.createdAt||0)).slice(0,100);
        return json({ok:true,items});
      } catch(e) { return json({error:safeMessage(e)},401); }
    }
    if(request.method==="POST" && url.pathname==="/admin/security/resolve") {
      try {
        await requireAdmin(request,env);
        const body=await request.json();
        const id=String(body.id||"");
        if(!/^[A-Za-z0-9_-]{5,100}$/.test(id)) return json({error:"Incident ID valid nahi."},400);
        await firebaseRequest(env,"securityIncidents/"+id,"PATCH",{status:"resolved",resolvedAt:Date.now()});
        return json({ok:true});
      } catch(e) { return json({error:safeMessage(e)},401); }
    }

    if(request.method==="GET" && url.pathname==="/admin") return new Response(adminPage(env.FIREBASE_API_KEY||""),{headers:{"Content-Type":"text/html; charset=utf-8","Cache-Control":"no-store"}});
    if(request.method==="GET" && url.pathname==="/admin/queue") {
      try { await requireAdmin(request,env); return json({ok:true,items:await listPendingQueue(env)}); }
      catch(e) { return json({error:safeMessage(e)},401); }
    }
    if(request.method==="POST" && url.pathname==="/admin/review") {
      try {
        const admin=await requireAdmin(request,env);
        const b=await request.json(),id=String(b.queueId||""),decision=String(b.decision||"");
        if(!/^[A-Za-z0-9_-]{5,100}$/.test(id)||!["approve","reject"].includes(decision)) return json({error:"Review request valid nahi hai."},400);
        const record=await firebaseRequest(env,"contentSafetyQueue/"+id,"GET");
        if(!record||record.moderationStatus!=="pending_review") return json({error:"Review item pending nahi hai ya process ho chuka hai."},409);
        const patch={moderationStatus:decision==="approve"?"approved":"rejected",status:decision==="approve"?"approved":"rejected",reviewedAt:Date.now()};
        if(decision==="approve") {
          if(!record.postData?.videoUrl||!record.postData?.ownerId) return json({error:"Queue post data mukammal nahi."},400);
          const classification=record.aiClassification||{status:"manual_review",label:"Needs Review",confidence:null};
          const isAi=classification.status==="ai_declared"||classification.status==="ai_involved";
          const postId=await publishPost(env,{...record.postData,
            aiGenerated:isAi,
            aiContentLabel:isAi?"AI Generated":(classification.status==="likely_original"?"Likely Original":"Needs Review"),
            aiContentClassification:{...classification,reviewedBy:admin.localId,reviewedAt:Date.now()},
            videoQualityAssessment:{...(record.qualityAssessment||{}),contentType:isAi?"AI Generated":(classification.status==="likely_original"?"Likely Original":"Unverified")},
            moderationStatus:"approved",moderationEngine:"cloudflare-manual-review",moderatedAt:Date.now()});
          patch.postId=postId;patch.publishedAt=Date.now();
        }
        await updateQueue(env,id,patch);return json({ok:true,decision,postId:patch.postId||null});
      } catch(e) { return json({error:safeMessage(e)},401); }
    }

    if (
      request.method !== "POST" ||
      url.pathname !== "/moderate"
    ) {
      return json({ error: "Not found" }, 404);
    }

    const auth = request.headers.get("Authorization") || "";
    const token = auth.startsWith("Bearer ")
      ? auth.slice(7)
      : "";

    if (!token || !env.FIREBASE_API_KEY) {
      return json({
        error: "Firebase authentication configuration missing hai."
      }, 401);
    }

    let account;
    let body;

    try {
      account = await verifyFirebaseToken(
        token,
        env.FIREBASE_API_KEY
      );

      body = await request.json();
    } catch (error) {
      return json({
        error: safeMessage(error)
      }, 401);
    }

    const postData = body.postData && typeof body.postData === "object" ? body.postData : null;
    const checks = body.checks && typeof body.checks === "object" ? body.checks : {};
    const copyrightEnabled = checks.copyright === true;
    const videoQualityEnabled = checks.videoQuality === true;
    if (!postData || typeof postData.videoUrl !== "string") return json({error:"postData.videoUrl missing hai."},400);
    if (videoQualityEnabled && postData.videoQualityCheckResult?.status !== "passed") {
      return json({error:"Video quality check complete/pass nahi hua. Post publish nahi ho sakti."},400);
    }
    if (String(postData.ownerId || postData.userId || "") !== account.localId) {
      return json({error:"Post owner aur login account match nahi karte."},403);
    }
    const videoUrl=postData.videoUrl;
    let parsed;
    try { parsed=new URL(videoUrl); } catch { return json({error:"Video URL valid nahi hai."},400); }
    if(parsed.protocol!=="https:" || parsed.hostname!=="res.cloudinary.com" ||
      !parsed.pathname.startsWith("/esfbp8hc/video/upload/")) {
      return json({error:"Sirf Gen Video Live ke apne Cloudinary video uploads scan ho sakte hain."},400);
    }

    // Enforce the same duration rule on the server; never trust the app's local check alone.
    const videoDuration = Number(postData.duration);
    if(!Number.isFinite(videoDuration) || videoDuration < 10 || videoDuration > 30) {
      return json({
        error:"Video duration 10 se 30 seconds ke darmiyan honi chahiye. Video publish nahi ho sakti."
      },400);
    }

    const record={
      reporterId:account.localId,
      reporterUsername:account.displayName||String(postData.creator||"User"),
      category:"Automatic upload moderation",
      description:"Video upload pre-publication scan",
      targetUrl:videoUrl,
      createdAt:Date.now(),
      status:"pending_review",
      moderationStatus:"pending_review",
      engine:"cloudflare-moderation-v3",
      providerResults:{},
      decisionReasons:[],
      postData
    };
    try {
      const [safety,copyright]=await Promise.allSettled([
        sightengineCheck(videoUrl,env),
        copyrightEnabled
          ? acrcloudCheck(videoUrl,env)
          : Promise.resolve({status:"skipped",tracks:[]})
      ]);
      if(safety.status==="fulfilled") record.providerResults.sightengine=safety.value;
      else record.decisionReasons.push("AI safety scan: "+safeMessage(safety.reason));
      if(copyright.status==="fulfilled") record.providerResults.acrcloud=copyright.value;
      else record.decisionReasons.push("Copyright scan: "+safeMessage(copyright.reason));

      const unsafe=safety.status==="fulfilled"&&safety.value.status==="flagged";
      const copyrightMatch=copyright.status==="fulfilled"&&copyright.value.status==="match_found";
      const copyrightPassed = !copyrightEnabled ||
        (copyright.status==="fulfilled"&&copyright.value.status==="no_match");
      const qualityAssessment=calculateVideoQuality(postData);
      record.qualityAssessment=qualityAssessment;
      const aiDetection=safety.status==="fulfilled"?safety.value.aiDetection:null;
      const aiUncertain=!aiDetection || ["uncertain","unverified"].includes(aiDetection.status);
      const aiDeclared=postData.aiGenerated===true||postData.aiAssistedEditing===true;
      const aiInvolved=aiDeclared || aiDetection?.status==="ai_involved";
      record.aiClassification={
        status:aiDeclared?"ai_declared":(aiDetection?.status||"unverified"),
        label:aiInvolved?"AI Generated":(aiDetection?.status==="likely_original"?"Likely Original":"Needs Review"),
        confidence:aiDetection?.maxAiGeneratedScore??null,
        deepfakeConfidence:aiDetection?.maxDeepfakeScore??null,
        detectionProvider:"Sightengine",
        checkedAt:Date.now()
      };
      const qualityComplete=qualityAssessment.status==="scored";
      const passed=safety.status==="fulfilled"&&safety.value.status==="passed"&&copyrightPassed&&!aiUncertain&&qualityComplete;
      if(unsafe) record.decisionReasons.push("Unsafe content indicators mile; manual review zaroori hai.");
      if(copyrightMatch) record.decisionReasons.push("Music fingerprint match mila; rights verification manual review mein hogi.");
      if(aiDetection?.status==="ai_involved") record.decisionReasons.push("AI-generated ya deepfake/AI-manipulated visual signal mila; AI Generated label apply hoga.");
      if(aiUncertain) record.decisionReasons.push("AI authenticity confidence clear nahi; ghalat label se bachne ke liye manual review zaroori hai.");
      if(!qualityComplete) record.decisionReasons.push("Technical quality metadata mukammal nahi; video quality grade verify karne ke liye manual review zaroori hai.");
      record.moderationStatus=passed?"approved":"pending_review";
      record.status=record.moderationStatus;

      const queueId=await saveQueue(env,record);
      if(record.moderationStatus==="approved") {
        try {
          const publishedPost={...postData,
            aiGenerated:aiDeclared||aiDetection?.status==="ai_involved",
            aiContentLabel:(aiDeclared||aiDetection?.status==="ai_involved")?"AI Generated":"Likely Original",
            aiContentClassification:record.aiClassification,
            videoQualityAssessment:{...qualityAssessment,contentType:(aiDeclared||aiDetection?.status==="ai_involved")?"AI Generated":"Likely Original"},
            moderationStatus:"approved",
            moderationEngine:"cloudflare-moderation-v4",moderatedAt:Date.now()};
          const postId=await publishPost(env,publishedPost);
          await updateQueue(env,queueId,{postId,publishedAt:Date.now(),
            moderationStatus:"approved",status:"approved"});
          return json({ok:true,decision:"approved",queueId,postId,
            safety:"passed",copyright:copyrightEnabled?"no_match":"skipped",
            aiClassification:record.aiClassification,
            videoQualityAssessment:{...qualityAssessment,contentType:aiInvolved?"AI Generated":"Likely Original"},reasons:[]});
        } catch(publishError) {
          record.moderationStatus="pending_review";
          record.status="pending_review";
          record.decisionReasons.push("Automatic publish fail hui: "+safeMessage(publishError));
          await updateQueue(env,queueId,{moderationStatus:"pending_review",
            status:"pending_review",decisionReasons:record.decisionReasons});
        }
      }
      return json({ok:true,decision:"pending_review",queueId,
        safety:record.providerResults.sightengine?.status||"pending_review",
        copyright:record.providerResults.acrcloud?.status||"pending_review",
        reasons:record.decisionReasons});
    } catch(error) {
      record.decisionReasons.push(safeMessage(error));
      try {
        const queueId=await saveQueue(env,record);
        return json({ok:true,decision:"pending_review",queueId,
          safety:record.providerResults.sightengine?.status||"pending_review",
          copyright:record.providerResults.acrcloud?.status||"pending_review",
          reasons:record.decisionReasons});
      } catch(queueError) {
        return json({error:"Moderation complete nahi hui aur review queue save nahi ho saki.",
          details:safeMessage(queueError)},503);
      }
    }
  }
};
