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
      const response = await fetch(
        "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": env.GEMINI_API_KEY,
          },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: systemText }] },
            contents,
            generationConfig: { temperature: 0.6, maxOutputTokens: 700 },
          }),
        }
      );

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
      return json({ error: "Could not contact the AI service. Please try again." }, 502);
    }
  },
};
