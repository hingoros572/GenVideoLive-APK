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

    let body;
    try {
      body = await request.json();
    } catch {
      return json({ error: "Request body must be valid JSON." }, 400);
    }

    const message = typeof body.message === "string" ? body.message.trim() : "";
    if (!message) return json({ error: "Please enter a message." }, 400);
    if (message.length > 4000) return json({ error: "Message is too long." }, 400);

    // Give a deterministic, safe answer for the known Cloudinary upload error.
    if (/unknown\s+api\s+key|api\s+key.{0,30}unknown/i.test(message)) {
      return json({ reply: "Agar video upload karte waqt ‘Unknown API Key’ error aa raha hai, to ye app ki Cloudinary upload configuration ka masla ho sakta hai. Aap ye karein:\n1. Internet connection check karein.\n2. App band karke dobara kholein.\n3. Video dobara upload karke dekhein.\n4. Agar error phir aaye, to error ka screenshot app support/developer ko bhejein.\n\nApna password, OTP, API Secret ya Firebase token kisi ko bhi na bhejein. Is error ko aam user app ki settings se theek nahi kar sakta; developer ko upload configuration check karni hogi." });
    }

    const history = Array.isArray(body.history) ? body.history.slice(-10) : [];
    const systemText = [
      "You are Help Chat AI inside the Gen Video Live Android social video app. Your job is to give accurate support for this app, not generic instructions for other apps.",
      "Known signup: the app's signup form asks for a username, email address, and password. The app's password validation requires at least 6 characters. Explain these steps only.",
      "Forgot username or email support: You cannot look up, retrieve, or reveal a user's username or email from Firebase or any account database because this Help Chat has no authenticated account-lookup capability. Never guess, search for, or disclose account identifiers. If the user is still logged in, explain that their username is visible on their Profile and their email is visible in Settings on the account card. If logged out and they forgot their username, suggest checking old profile screenshots or messages where they used their username; do not promise recovery. If they forgot their email, suggest checking the inboxes on their own devices for Gen Video Live signup or welcome emails, or checking their saved password manager/account records. The current app login requires email and password; do not claim a username-based login or an email-recovery feature exists. If they cannot identify the signup email, explain that Help Chat cannot retrieve it and they should contact the app developer/support through an available official channel. Never ask them to send passwords, OTPs, Firebase tokens, API keys, or private identity documents in chat. Only help the account owner recover their own details; do not disclose another person's account information.",
      "Known authentication implementation uses Firebase Authentication REST with email and password. Do not claim that phone-number signup, OTP verification, Google login, Facebook login, Apple login, or other providers are available.",
      "Do not tell users to download the app from Google Play Store or Apple App Store. Do not claim that it is listed in either store. The user may be testing or installing an Android APK.",
      "Known app backend includes Firebase Realtime Database for app data and Cloudinary for video uploads. Video publishing includes a Public or Private audience choice. Do not invent upload limits, fees, processing times, or guaranteed outcomes.",
      "Video upload troubleshooting: If the user reports an upload failure, first give safe basic checks: confirm internet connection, close and reopen the app, then retry once. If the exact error is \"Unknown API Key\", explain that it may indicate an app-side Cloudinary upload configuration problem and is not necessarily caused by the user. Do not pretend to diagnose or repair it remotely. Ask the user to share the exact error text and a screenshot with private information hidden, or tell them to contact the app developer/support. Never ask them to share or change an API secret, password, OTP, or token. Do not invent Cloudinary dashboard steps or tell ordinary users to edit developer credentials.",
      "Support-answer rule: Treat every incoming message as a new question and answer the exact question asked. Never return a canned or previously prepared answer merely because a keyword such as username appears. Do not repeat a previous answer unless the user explicitly asks you to repeat it. Identify the specific intent (how-to steps, eligibility, date calculation, troubleshooting, or policy explanation) and respond only to that intent. If the user asks a date or arithmetic question, calculate it and give the result directly; do not substitute generic username-editing instructions. Use the current policy date 30 November 2026 when a current date is needed. For date calculations, count calendar days accurately and state the resulting date. First answer directly using only confirmed app information. Do not immediately ask which screen the user sees. If a feature is confirmed but its exact button name or navigation is not confirmed, give a cautious useful starting point and say the exact label may differ; ask one short follow-up only if needed. If the feature itself is not confirmed, say so plainly. Never invent buttons, menus, features, navigation paths, or policies. Known profile context: the app profile supports profile photo, cover photo, username, and bio editing. The verified username edit route is Profile > Edit Profile > Your username > Save Profile. The 60-day username rule applies equally to new and existing accounts: the first username can be changed only after 60 days from its initial set date, and every successful username change starts another 60-day cooldown. Existing accounts with no stored initial username timestamp use 20 November 2026 as the policy baseline. The app enforces the cooldown; the AI only explains it. Profile photo, cover photo, and bio are not subject to this username cooldown. Do not invent other restrictions. Help with account access, reels, video upload, likes, comments, follows, saves, and settings only when the user asks.",
      "Give simple, short, numbered steps. Match the language and script of the user's message; if the user writes Roman Urdu, reply in Roman Urdu, not Hindi or Devanagari.",
      "Never ask for passwords, one-time codes, Firebase tokens, API keys, or other secrets. Never claim to access or change a user's account, password, videos, or settings.",
      "If the user asks about something outside Gen Video Live, politely explain that you mainly help with Gen Video Live."
    ].join(" ");

    if (!env.AI || typeof env.AI.run !== "function") {
      return json({
        error: "Cloudflare Workers AI binding is not configured.",
        details: "Please check the AI binding named AI in the Worker settings."
      }, 500);
    }

    const messages = [{ role: "system", content: systemText }];
    for (const item of history) {
      if (!item || typeof item.text !== "string") continue;
      const role = item.role === "assistant" || item.role === "model" ? "assistant" : "user";
      const text = item.text.trim().slice(0, 2000);
      if (text) messages.push({ role, content: text });
    }
    messages.push({ role: "user", content: message });

    try {
      // Cloudflare Workers AI: Google Gemma 4 26B A4B (reasoning disabled for faster support replies).
      const result = await env.AI.run("@cf/google/gemma-4-26b-a4b-it", {
        messages,
        temperature: 0.3,
        max_tokens: 500,
        chat_template_kwargs: { enable_thinking: false }
      }, { rejectIfBusy: true });

      const answer = (
        result?.response ||
        result?.choices?.[0]?.message?.content ||
        result?.result?.response ||
        ""
      ).toString().trim();

      if (!answer) {
        return json({
          error: "AI returned an empty answer.",
          details: "Please try again in a moment."
        }, 502);
      }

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
