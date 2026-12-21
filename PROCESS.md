# Process — Polish news to Telegram (English)

Owner-approved 21 December 2026. This replaces the Groq/Gemini + GNews pipeline
in `bot.js` with Muse preparing the news directly.

## Schedule
- Every hour on the hour, Europe/Warsaw. One post per run.
- Job: `polish-news-telegram-hourly` (owner goal: `polish-news-telegram-channel`).
- Routine successful posts are not reported in chat; failures are.

## Channel
- Channel: `@wiadomosci_polski` (https://t.me/wiadomosci_polski)
- Bot: `@Wiadomosci_polskie_bot`
- Token lives only in Muse's secure storage (custom connector `custom.telegram`,
  host `api.telegram.org`). Never commit, print or paste the token anywhere.

## Each run
1. **Find** the most important NEW Polish story from the last ~2 hours.
   Search Polish news (politics/geopolitics/economy/weather warnings) and/or
   check Polish portals: WP, Onet, TVN24, Gazeta.pl, Polsat News, RMF FM,
   Radio ZET, Zero.pl. Prefer a story with a real article URL and a photo.
2. **Dedupe** against the posted list (`posted.json`: url, title, posted_at).
   Skip repeats. If nothing genuinely new/important, post nothing this hour.
3. **Select** by importance: Polish politics/geopolitics (Tusk, Nawrocki, Sejm,
   government, elections), economy (inflation, budget, NBP, prices), serious
   weather warnings (IMGW, storms, floods), major world events affecting Poland.
   Exclude sport, film/series/Netflix, concerts, celebrity/influencer content.
4. **Write in English** (translated faithfully from the Polish source):
   - 📰 bold English title
   - 1–2 complete English sentences, max ~200 chars, ending with a full stop;
     neutral and factual, disputed claims attributed to the source
   - 4 concrete English hashtags (proper names unchanged) + source hashtag;
     never #News / #Breaking
   - 📌 source name | Read more (link to the original Polish article)
   - Escape `&`, `<`, `>` for Telegram HTML parse mode.
   - Only real URLs returned by search/fetch. Never invent facts or links.
5. **Post** with photo if available (`sendPhoto`), otherwise text
   (`sendMessage`), HTML parse mode. Verify `ok: true` in the API response.
   On failure, do not blindly retry (the post may have landed); report it.
6. **Record** the posted URL/title/time in the dedupe list (keep last 1000).

## Rules
- Everything in the Telegram post is English; the linked article stays Polish.
- One story per hour; quality over filling the slot.
- The legacy `bot.js` must not run at the same time (double posts).
