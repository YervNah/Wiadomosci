/**
 * Polish News Telegram Bot (English posts)
 * Source: GNews API (free - https://gnews.io)
 * AI: Groq or Gemini (set AI_MODEL env var)
 *
 * Required env vars:
 *   TELEGRAM_TOKEN, TELEGRAM_CHANNEL
 *   GNEWS_API_KEY   (free at gnews.io - 100 req/day)
 *   AI_MODEL        "groq" or "gemini"
 *   GROQ_API_KEY    (free at groq.com)
 *   GEMINI_API_KEY  (free at aistudio.google.com) - only if AI_MODEL=gemini
 */

import fetch from "node-fetch";
import cron from "node-cron";
import fs from "fs";

// ── CONFIG ────────────────────────────────────────────────────────────────────
const TELEGRAM_TOKEN   = process.env.TELEGRAM_TOKEN;
const TELEGRAM_CHANNEL = process.env.TELEGRAM_CHANNEL;
const GNEWS_API_KEY    = process.env.GNEWS_API_KEY;
const AI_MODEL         = (process.env.AI_MODEL || "groq").toLowerCase();
const GEMINI_API_KEY   = process.env.GEMINI_API_KEY;
const GROQ_API_KEY     = process.env.GROQ_API_KEY;
const POSTED_IDS_FILE  = "./posted_ids.json";

// ── GNEWS TOPIC QUERIES ───────────────────────────────────────────────────────
// We fetch from multiple topic buckets to get a diverse and important mix.
// GNews free tier: 100 req/day. We use 4 queries/hour = 96/day max.
const GNEWS_QUERIES = [
  { topic: "breaking",     url: "https://gnews.io/api/v4/top-headlines?lang=pl&country=pl&max=10&apikey=" },
  { topic: "world",        url: "https://gnews.io/api/v4/top-headlines?lang=pl&topic=world&max=10&apikey=" },
  { topic: "nation",       url: "https://gnews.io/api/v4/top-headlines?lang=pl&topic=nation&max=10&apikey=" },
  { topic: "weather",      url: "https://gnews.io/api/v4/search?q=pogoda+OR+burza+OR+powodz+OR+IMGW&lang=pl&max=5&apikey=" },
];

// ── TOPIC SCORING ─────────────────────────────────────────────────────────────
const TOPIC_KEYWORDS = {
  geopolitics: [
    "tusk","nawrocki","premier","prezydent","minister","rzad","sejm","wybory","polityka"
  ],
  weather: [
    "pogoda","burza","powodz","huragan","upał","mróz","snieg","deszcz","ostrzezenie",
    "imgw","temperatura","fala","wichura","grad","zalanie","podtopienie"
  ],
  economy: [
    "inflacja","pkb","gospodarka","ceny","kryzys","budżet","zloty","euro","nbp",
    "stopy procentowe","bezrobocie","firma","bankructwo","recesja"
  ],
};

function scoreArticle(article) {
  const text = ((article.title || "") + " " + (article.description || "")).toLowerCase();
  let score = 0;
  for (const keywords of Object.values(TOPIC_KEYWORDS)) {
    for (const kw of keywords) {
      if (text.includes(kw)) score++;
    }
  }
  return score;
}
// Articles matching ANY of these are excluded — not internal politics
const EXCLUSION_KEYWORDS = [
  // Sports
  "mecz","liga","puchar","gol","bramka","koszykówka","siatkówka","tenis","wyścig",
  "formuła","olimpiada","mistrzostwa świata","mundial","euro 2024","nba","nhl","premier league",
  // Culture / entertainment
  "film","serial","netflix","premiera kinowa","koncert","festiwal muzyczny","oscar",
  "grammy","aktor","reżyser","piosenka","album","galeria","muzeum","teatr","opera",
  // International non-political
  "pogoda","huragan","trzęsienie","erupcja","powódź za granicą",
  "gwiazda","celebrity","influencer","tiktok","instagram",
  // Foreign sports teams / leagues
  "real madrid","barcelona","manchester","liverpool","juventus","bayern",
];

function isExcluded(article) {
  const text = ((article.title || "") + " " + (article.description || "")).toLowerCase();
  return EXCLUSION_KEYWORDS.some((kw) => text.includes(kw));
}
// ── DEDUPLICATION ─────────────────────────────────────────────────────────────
function normalizeTitle(title) {
  return (title || "").toLowerCase().replace(/[^a-z0-9ąćęłńóśźż]/g, "").slice(0, 80);
}

function loadPostedIds() {
  if (fs.existsSync(POSTED_IDS_FILE)) {
    return new Set(JSON.parse(fs.readFileSync(POSTED_IDS_FILE, "utf8")));
  }
  return new Set();
}

function savePostedItem(article, postedIds) {
  const keys = [article.url, normalizeTitle(article.title)].filter(Boolean);
  for (const k of keys) postedIds.add(k);
  fs.writeFileSync(POSTED_IDS_FILE, JSON.stringify([...postedIds].slice(-1000)));
}

function isAlreadyPosted(article, postedIds) {
  return (
    (article.url   && postedIds.has(article.url)) ||
    postedIds.has(normalizeTitle(article.title))
  );
}

// ── HELPERS ───────────────────────────────────────────────────────────────────
function escapeHtml(str) {
  return (str || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function sourceToHashtag(sourceName) {
  return "#" + (sourceName || "")
    .replace(/[^a-zA-Z0-9 ]/g, "")
    .split(" ").filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join("");
}

const POLISH_STOPWORDS = new Set([
  "w","z","i","a","na","do","że","się","nie","to","jak","po","przez","o","ale",
  "co","go","tak","już","ten","ta","te","tej","tego","temu","tym","przy","dla",
  "od","ze","bo","czy","no","jest","był","była","były","będzie","jego","jej","ich",
  "jeszcze","też","tylko","zostal","zostala","które","który","ktora","oraz","jako",
  "gdzie","kiedy","gdy","więc","zatem","jednak","nowe","nowy","nowa","przed","nad"
]);

function extractTitleHashtags(title) {
  return [...new Set(
    title
      .replace(/[„""«»()[\]{}<>:;,!?.'"/\\|]/g, " ")
      .split(/\s+/)
      .filter((w) => w.length >= 4)
      .map((w) => w.toLowerCase())
      .filter((w) => !POLISH_STOPWORDS.has(w))
  )]
  .slice(0, 4)
  .map((w) => "#" + w.charAt(0).toUpperCase() + w.slice(1));
}

function buildFallback(article, sourceTag) {
  let summary = (article.description || article.title || "").slice(0, 180).trim();
  const lastPunct = Math.max(summary.lastIndexOf("."), summary.lastIndexOf("!"), summary.lastIndexOf("?"));
  if (!summary.match(/[.!?]$/)) {
    summary = lastPunct > 20 ? summary.slice(0, lastPunct + 1) : summary + ".";
  }
  return { title: null, summary, hashtags: [...extractTitleHashtags(article.title || ""), sourceTag].filter(Boolean) };
}

// ── AI ────────────────────────────────────────────────────────────────────────
async function callGemini(systemPrompt, userPrompt) {
  const res = await fetch(
    "https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key=" + GEMINI_API_KEY,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ parts: [{ text: systemPrompt + "\n\n" + userPrompt }] }],
        generationConfig: { temperature: 0.3, maxOutputTokens: 300 },
      }),
    }
  );
  const data = await res.json();
  if (!data.candidates?.length) { console.warn("Gemini no candidates:", JSON.stringify(data)); return null; }
  return data.candidates[0]?.content?.parts?.[0]?.text?.trim() || null;
}

async function callGroq(systemPrompt, userPrompt) {
  const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    headers: { "Content-Type": "application/json", "Authorization": "Bearer " + GROQ_API_KEY },
    body: JSON.stringify({
      model: "llama-3.1-8b-instant",
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user",   content: userPrompt },
      ],
      max_tokens: 300,
      temperature: 0.3,
    }),
  });
  const data = await res.json();
  return data.choices?.[0]?.message?.content?.trim() || null;
}

async function generateSummaryAndHashtags(article) {
  const sourceTag  = sourceToHashtag(article.source?.name || "");
  const titleTags  = extractTitleHashtags(article.title || "");

  const systemPrompt =
    "You are the editor of an English-language Telegram channel about Polish news. Reply ONLY with valid JSON, no extras, markdown or comments.";

  const userPrompt =
    "Title (Polish): " + (article.title || "") + "\n"
    + "Description (Polish): " + (article.description || "").slice(0, 500) + "\n\n"
    + "Task 1 — TITLE: Translate the title into English, faithfully and concisely.\n\n"
    + "Task 2 — SUMMARY: Write 1-2 complete sentences in English (max 200 chars). "
    + "Must end with a full stop. Do not cut off mid-sentence.\n\n"
    + "Task 3 — HASHTAGS: Generate exactly 4 hashtags in English (proper names unchanged).\n"
    + "Each hashtag must be a concrete keyword from the title or description "
    + "(person, country, city, topic, event). "
    + "FORBIDDEN: #News #Breaking #Updates.\n"
    + "Example for 'Tusk spotkal sie z Scholzem w Berlinie': #Poland #Tusk #Scholz #Berlin\n\n"
    + '{"title":"English title","summary":"Sentence ending with a full stop.","hashtags":["#Word1","#Word2","#Word3","#Word4"]}';

  try {
    const text = AI_MODEL === "gemini"
      ? await callGemini(systemPrompt, userPrompt)
      : await callGroq(systemPrompt, userPrompt);

    if (!text) return buildFallback(article, sourceTag);

    const clean = text.replace(/```json|```/g, "").trim();
    const parsed = JSON.parse(clean);

    let summary = (parsed.summary || "").trim();
    if (summary && !summary.match(/[.!?]$/)) {
      const lastPunct = Math.max(summary.lastIndexOf("."), summary.lastIndexOf("!"), summary.lastIndexOf("?"));
      summary = lastPunct > 20 ? summary.slice(0, lastPunct + 1) : summary + ".";
    }
    if (!summary) summary = (article.title || "") + ".";

    const aiTags   = (parsed.hashtags || []).map((h) => h.startsWith("#") ? h : "#" + h);
    const merged   = [...new Set([...aiTags, ...titleTags])].slice(0, 5);
    const hashtags = merged.filter((h) => h !== sourceTag).concat(sourceTag);

    return { title: (parsed.title || "").trim() || null, summary, hashtags };
  } catch (err) {
    console.warn("AI error (" + AI_MODEL + "), using fallback:", err.message);
    return buildFallback(article, sourceTag);
  }
}

// ── GNEWS FETCH ───────────────────────────────────────────────────────────────
async function fetchAllNews() {
  const allArticles = [];

  for (const q of GNEWS_QUERIES) {
    try {
      console.log("Fetching GNews topic: " + q.topic);
      const res  = await fetch(q.url + GNEWS_API_KEY);
      const data = await res.json();

      if (data.errors) {
        console.warn("GNews error for " + q.topic + ":", JSON.stringify(data.errors));
        continue;
      }

      const articles = (data.articles || []).map((a) => ({ ...a, _topic: q.topic }));
      allArticles.push(...articles);
    } catch (err) {
      console.warn("Failed fetching GNews " + q.topic + ": " + err.message);
    }
  }

  return allArticles;
}

// ── TELEGRAM ──────────────────────────────────────────────────────────────────
async function sendPhotoToTelegram(channelId, imageUrl, caption) {
  const res = await fetch("https://api.telegram.org/bot" + TELEGRAM_TOKEN + "/sendPhoto", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: channelId, photo: imageUrl, caption, parse_mode: "HTML" }),
  });
  return res.json();
}

async function sendMessageToTelegram(channelId, text) {
  const res = await fetch("https://api.telegram.org/bot" + TELEGRAM_TOKEN + "/sendMessage", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: channelId, text, parse_mode: "HTML", disable_web_page_preview: false }),
  });
  return res.json();
}

// ── MAIN ──────────────────────────────────────────────────────────────────────
async function runNewsBot() {
  console.log("\n[" + new Date().toISOString() + "] Running (model: " + AI_MODEL + ")...");
  const postedIds = loadPostedIds();

  let articles;
  try {
    articles = await fetchAllNews();
  } catch (err) {
    console.error("Failed to fetch news:", err.message);
    return;
  }

  const newArticles = articles.filter((a) => !isAlreadyPosted(a, postedIds));
  console.log("Total fetched: " + articles.length + " | New: " + newArticles.length);

  if (newArticles.length === 0) {
    console.log("Nothing new to post this hour.");
    return;
  }

  // Score and pick the most important article
  const scored = newArticles
    .map((a) => ({ a, score: scoreArticle(a) }))
    .sort((x, y) => y.score - x.score);

  console.log("Top 3 candidates:");
  scored.slice(0, 3).forEach((s) =>
    console.log("  [score:" + s.score + "] " + (s.a.title || "").slice(0, 70))
  );

  const article = scored[0].a;
  const title   = article.title || "Brak tytulu";
  const link    = article.url   || "";
  const image   = article.image || null;

  try {
    console.log("Processing: " + title.slice(0, 70));
    const { title: englishTitle, summary, hashtags } = await generateSummaryAndHashtags(article);

    const caption =
      "&#x1F4F0; <b>" + escapeHtml(englishTitle || title) + "</b>\n\n" +
      escapeHtml(summary) + "\n\n" +
      hashtags.join(" ") + "\n\n" +
      "&#x1F4CC; <i>" + escapeHtml(article.source?.name || "") + "</i>  |  <a href=\"" + link + "\">Read more</a>";

    let result = null;

    // Try with image first
    if (image) {
      result = await sendPhotoToTelegram(TELEGRAM_CHANNEL, image, caption);
      if (!result.ok) {
        console.warn("Photo failed (" + result.description + "), retrying as text...");
        result = null;
      }
    }

    // Fall back to text-only if no image or image failed
    if (!result || !result.ok) {
      result = await sendMessageToTelegram(TELEGRAM_CHANNEL, caption);
    }

    if (result.ok) {
      console.log("Posted: " + title.slice(0, 70));
      savePostedItem(article, postedIds);
    } else {
      console.error("Telegram failed:", result.description);
    }

  } catch (err) {
    console.error("Error processing article:", err.message);
  }

  console.log("Done. Next run in 1 hour.\n");
}

// ── START ─────────────────────────────────────────────────────────────────────
console.log("Polish News Bot starting...");
console.log("Channel : " + TELEGRAM_CHANNEL);
console.log("AI model: " + AI_MODEL);
console.log("Source  : GNews API (gnews.io)");
console.log("Schedule: every hour\n");

runNewsBot();
cron.schedule("0 * * * *", runNewsBot);
