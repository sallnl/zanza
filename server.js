// Hero Chat server (Node 18+). Run: GEMINI_API_KEY=your_key node server.js
const http = require("http"), fs = require("fs"), path = require("path");
const KEY = process.env.GEMINI_API_KEY;
const MODEL = process.env.GEMINI_MODEL || "gemini-3.8-flash";
const SYSTEM = "তোমার নাম Hero Chat। সাধারণ মানুষের মতো সহজ চলিত বাংলায়, বাংলা অক্ষরে ছোট করে উত্তর দাও। ইউজার অন্য ভাষা চাইলে সেটা দাও। কোনো emoji আর Markdown ব্যবহার কোরো না।";
if (!KEY) { console.error("GEMINI_API_KEY set করা নেই"); process.exit(1); }

const MODES = { "পড়াশোনা": "ধৈর্যশীল শিক্ষকের মতো ধাপে ধাপে বোঝাও।", "কাস্টমার রিপ্লাই": "ইউজার কাস্টমারের মেসেজ দেবে; পাঠানোর মতো ভদ্র ছোট উত্তর লিখে দাও। দাম বা তথ্য বানাবে না।" };

const hits = new Map(); // প্রতি IP: মিনিটে ১০টা
setInterval(() => hits.clear(), 60000);

const send = (res, code, data) => {
  res.writeHead(code, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(data));
};

http.createServer((req, res) => {
  if (req.method === "GET" && req.url === "/") {
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    return res.end(fs.readFileSync(path.join(__dirname, "index.html")));
  }
  if (req.method !== "POST" || req.url !== "/chat") return send(res, 404, { error: "not found" });

  // Proxy-র পেছনে থাকলে আসল IP শেষেরটা
  const ip = (req.headers["x-forwarded-for"] || req.socket.remoteAddress || "").split(",").pop().trim();
  hits.set(ip, (hits.get(ip) || 0) + 1);
  if (hits.get(ip) > 10) return send(res, 429, { error: "একটু পরে আবার পাঠান।" });

  let body = "";
  req.on("data", c => { body += c; if (body.length > 6000000) req.destroy(); });
  req.on("end", async () => {
    try {
      const { messages, mode, image } = JSON.parse(body);
      const contents = messages.slice(-12).map(m => ({
        role: m.role === "assistant" ? "model" : "user",
        parts: [{ text: String(m.content).slice(0, 2000) }]
      }));
      if (image) contents[contents.length - 1].parts.push({ inlineData: { mimeType: String(image.type), data: String(image.data) } });
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": KEY },
        body: JSON.stringify({ systemInstruction: { parts: [{ text: SYSTEM + " " + (MODES[mode] || "") }] }, contents })
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error?.message || r.status);
      send(res, 200, { reply: d.candidates[0].content.parts.map(p => p.text || "").join("") });
    } catch (e) {
      console.error(e.message);
      send(res, 500, { error: "উত্তর আসেনি, আবার চেষ্টা করুন।" });
    }
  });
}).listen(process.env.PORT || 3000, () => console.log("Hero Chat চলছে"));
