// Trigger Cloudflare Workers Builds for the configured production branch.
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS, GET",
  "Access-Control-Allow-Headers": "Content-Type",
  "Content-Type": "application/json",
};

function json(data, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: corsHeaders });
}

export default {
  async fetch(request, env) {
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders });
    }

    const url = new URL(request.url);
    if (request.method === "GET" && url.pathname === "/test") {
      const page = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Gen Video Live AI Test</title><style>body{font-family:Arial;background:#10101a;color:white;padding:20px}main{max-width:560px;margin:24px auto;background:#1c1c2b;padding:20px;border-radius:16px}h2{color:#ff4fc8}textarea{box-sizing:border-box;width:100%;min-height:100px;padding:12px;border-radius:10px;background:#10101a;color:white;border:1px solid #555;font-size:16px}button{width:100%;padding:14px;margin-top:12px;background:#ff315f;color:white;border:0;border-radius:10px;font-size:16px}pre{white-space:pre-wrap;overflow-wrap:anywhere;background:#25253a;padding:12px;border-radius:10px}</style><main><h2>Gen Video Live — AI Test</h2><p>Apna sawal likhein. API key yahan dalne ki zaroorat nahi.</p><textarea id="q">Gen Video Live mein account kaise banate hain?</textarea><button id="send">AI se jawab lein</button><pre id="status">Ready</pre><pre id="answer">Jawab yahan nazar aayega.</pre></main><script>document.getElementById("send").onclick=async()=>{const b=document.getElementById("send"),s=document.getElementById("status"),a=document.getElementById("answer"),message=document.getElementById("q").value.trim();if(!message){s.textContent="Pehle sawal likhein.";return}b.disabled=true;s.textContent="AI se rabta ho raha hai...";a.textContent="";try{const r=await fetch("/",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({message,history:[]})});const d=await r.json();if(!r.ok)throw new Error(d.details||d.error||("HTTP "+r.status));s.textContent="Jawab mil gaya!";a.textContent=d.reply||"AI ne khaali jawab diya."}catch(e){s.textContent="Test fail hua";a.textContent=e.message}finally{b.disabled=false}};</script></html>`;
      return new Response(page, { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
    }
    if (request.method === "GET" && url.pathname === "/") {
      return json({ ok: true, service: "Gen Video Live Help Chat AI" });
    }

    if (request.method !== "POST") {
      return json({ error: "Method not allowed" }, 405);
    }

    if (!env.GEMINI_API_KEY) {
      return json({ error: "Server is missing GEMINI_API_KEY secret." }, 500);
    }

    let body;
    try {
      body = await request.json();
    } catch {
      return json({ error: "Request body must be valid JSON." }, 400);
    }

    const message = typeof body.message === "string" ? body.message.trim() : "";
    if (!message) return json({ error: "Please enter a message." }, 400);
    if (message.length > 4000) return json({ error: "Message is too long." }, 400);

    const history = Array.isArray(body.history) ? body.history.slice(-10) : [];
    const contents = [];
    for (const item of history) {
      if (!item || typeof item.text !== "string") continue;
      const role = item.role === "assistant" || item.role === "model" ? "model" : "user";
      const text = item.text.trim().slice(0, 2000);
      if (text) contents.push({ role, parts: [{ text }] });
    }
    contents.push({ role: "user", parts: [{ text: message }] });

    const systemText = [
      "You are Help Chat AI inside the Gen Video Live social video app.",
      "Help users understand signup, login, profiles, video uploads, reels, likes, comments, follows, messaging, privacy, and app settings.",
      "Be friendly, concise, and give simple step-by-step instructions.",
      "Do not claim to access or change a user's account, password, videos, or settings.",
      "Never ask users to share passwords, verification codes, or API keys.",
      "If a question is unrelated to Gen Video Live, politely say you mainly help with the app.",
      "Reply in the same language as the user's message."
    ].join(" ");

    try {
      const geminiUrl = "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent";
      const retryableStatuses = new Set([429, 500, 502, 503, 504]);
      let response;
      let lastNetworkError;

      // Retry temporary overload and network failures up to 3 total attempts.
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          response = await fetch(geminiUrl, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "x-goog-api-key": env.GEMINI_API_KEY,
            },
            // Stop a slow Gemini attempt before the Cloudflare request times out.
            signal: AbortSignal.timeout(20000),
            body: JSON.stringify({
              systemInstruction: { parts: [{ text: systemText }] },
              contents,
              generationConfig: { temperature: 0.6, maxOutputTokens: 700 },
            }),
          });

          if (!retryableStatuses.has(response.status) || attempt === 2) break;
        } catch (error) {
          lastNetworkError = error;
          if (attempt === 2) throw error;
        }

        // Wait 1.2 seconds, then 2.5 seconds before the next attempt.
        await new Promise(resolve => setTimeout(resolve, attempt === 0 ? 1200 : 2500));
      }

      if (!response && lastNetworkError) throw lastNetworkError;
      const result = await response.json();
      if (!response.ok) {
        return json({
          error: "AI service request failed.",
          details: result.error?.message || "Please try again later.",
        }, 502);
      }

      const answer = (result.candidates || [])
        .flatMap(candidate => candidate.content?.parts || [])
        .map(part => part.text || "")
        .join("")
        .trim();

      if (!answer) return json({ error: "AI returned an empty answer. Please try again." }, 502);
      return json({ reply: answer });
    } catch (error) {
      // Return a short diagnostic message without exposing secrets.
      return json({
        error: "Could not contact the AI service.",
        details: String(error?.message || error || "Unknown Worker error").slice(0, 300),
      }, 502);
    }
  },
};
