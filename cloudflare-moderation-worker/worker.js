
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
  "nudity-2.1,violence,gore-2.0,weapon,offensive,self-harm,recreational_drug,audio-moderation";

const AUDIO_CATEGORIES =
  "sexual,insult,discriminatory,inappropriate,email,phone_number,link,extremism,weapon,medical,drug,self_harm,violence,platform_evasion,off_platform_mention,content_trade,money_transaction,minor";

const RISK_KEY =
  /(sexual_activity|sexual_display|erotica|violence|gore|weapon|offensive|self.?harm|recreational.?drug|hate|insult|discriminatory)/i;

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
  const response = await fetch(
    "https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=" +
      encodeURIComponent(apiKey),
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ idToken: token })
    }
  );

  const data = await readJson(response);

  if (!response.ok || !data.users?.[0]?.localId) {
    throw new Error("Firebase login token verify nahi hua.");
  }

  return data.users[0];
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
  const frames = data.data?.frames;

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
  const audio = data.data?.audio;

  if (
    !audio ||
    !Array.isArray(audio.detected_categories)
  ) {
    throw new Error("Sightengine audio scan result confirm nahi hua.");
  }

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

async function saveQueue(env, token, record) {
  const base = (env.FIREBASE_DATABASE_URL || "")
    .replace(/\/$/, "");

  if (!base) {
    throw new Error("FIREBASE_DATABASE_URL missing hai.");
  }

  const response = await fetch(
    base + "/contentSafetyQueue.json?auth=" +
      encodeURIComponent(token),
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(record)
    }
  );

  const data = await readJson(response);

  if (!response.ok || !data.name) {
    throw new Error(
      data?.error ||
      "Firebase review queue mein record save nahi hua. RTDB rules check karein."
    );
  }

  return data.name;
}

export default {
  async fetch(request, env) {
    if (request.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: corsHeaders
      });
    }

    const url = new URL(request.url);

    if (request.method === "GET" && url.pathname === "/health") {
      return json({
        ok: true,
        service: "Gen Video Live Moderation",
        configured: {
          firebase:
            !!env.FIREBASE_API_KEY &&
            !!env.FIREBASE_DATABASE_URL,
          sightengine:
            !!env.SIGHTENGINE_API_USER &&
            !!env.SIGHTENGINE_API_SECRET,
          acrcloud:
            !!env.ACRCLOUD_HOST &&
            !!env.ACRCLOUD_ACCESS_KEY &&
            !!env.ACRCLOUD_ACCESS_SECRET
        }
      });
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

    const videoUrl =
      typeof body.videoUrl === "string"
        ? body.videoUrl
        : "";

    let parsed;

    try {
      parsed = new URL(videoUrl);
    } catch {
      return json({
        error: "Video URL valid nahi hai."
      }, 400);
    }

    if (
      parsed.protocol !== "https:" ||
      parsed.hostname !== "res.cloudinary.com" ||
      !parsed.pathname.startsWith(
        "/esfbp8hc/video/upload/"
      )
    ) {
      return json({
        error: "Sirf Gen Video Live ke apne Cloudinary video uploads scan ho sakte hain."
      }, 400);
    }

    const record = {
      reporterId: account.localId,
      reporterUsername: account.displayName || "",
      category: "Automatic upload moderation",
      description: "Video upload pre-publication scan",
      targetUrl: videoUrl,
      createdAt: Date.now(),
      status: "pending_review",
      engine: "cloudflare-moderation-v2",
      moderationStatus: "pending_review",
      providerResults: {},
      decisionReasons: []
    };

    try {
      const [safety, copyright] = await Promise.allSettled([
        sightengineCheck(videoUrl, env),
        acrcloudCheck(videoUrl, env)
      ]);

      if (safety.status === "fulfilled") {
        record.providerResults.sightengine = safety.value;
      } else {
        record.decisionReasons.push(
          "AI safety scan: " + safeMessage(safety.reason)
        );
      }

      if (copyright.status === "fulfilled") {
        record.providerResults.acrcloud = copyright.value;
      } else {
        record.decisionReasons.push(
          "Copyright scan: " + safeMessage(copyright.reason)
        );
      }

      const unsafe =
        safety.status === "fulfilled" &&
        safety.value.status === "flagged";

      const copyrightMatch =
        copyright.status === "fulfilled" &&
        copyright.value.status === "match_found";

      const bothChecksPassed =
        safety.status === "fulfilled" &&
        safety.value.status === "passed" &&
        copyright.status === "fulfilled" &&
        copyright.value.status === "no_match";

      if (unsafe) {
        record.decisionReasons.push(
          "Unsafe content indicators mile; manual review zaroori hai."
        );
      }

      if (copyrightMatch) {
        record.decisionReasons.push(
          "Music fingerprint match mila; rights verification manual review mein hogi."
        );
      }

      record.moderationStatus = bothChecksPassed
        ? "approved"
        : "pending_review";

      record.status = record.moderationStatus;

      const queueId = await saveQueue(env, token, record);

      return json({
        ok: true,
        decision: record.moderationStatus,
        queueId,
        safety:
          record.providerResults.sightengine?.status ||
          "pending_review",
        copyright:
          record.providerResults.acrcloud?.status ||
          "pending_review",
        reasons: record.decisionReasons
      });
    } catch (error) {
      record.decisionReasons.push(safeMessage(error));

      try {
        const queueId = await saveQueue(env, token, record);

        return json({
          ok: true,
          decision: "pending_review",
          queueId,
          safety:
            record.providerResults.sightengine?.status ||
            "pending_review",
          copyright:
            record.providerResults.acrcloud?.status ||
            "pending_review",
          reasons: record.decisionReasons
        });
      } catch (queueError) {
        return json({
          error: "Moderation complete nahi hui aur review queue save nahi ho saki.",
          details: safeMessage(queueError)
        }, 503);
      }
    }
  }
};
