# 🇵🇱 Polish News Telegram Bot — English edition

Hourly bot that posts the most important Polish news to the Telegram channel
[@wiadomosci_polski](https://t.me/wiadomosci_polski) — **in English**: translated
title, short English summary, hashtags, photo and a "Read more" link to the
original Polish article.

## How it runs now (since 21 December 2026)

Posting is handled by Muse (Chief of Stuff), replacing the Groq/Gemini
summarisation step:

- **Schedule:** every hour on the hour (Europe/Warsaw), one post per run.
- **Selection:** most important new Polish story from the last ~2 hours —
  politics/geopolitics, economy, serious weather warnings (IMGW), major world
  events affecting Poland. Sport and entertainment are excluded.
- **Sources:** Polish portals (WP, Onet, TVN24, Gazeta.pl, Polsat News,
  RMF FM, Radio ZET, Zero.pl). Only real article URLs are used; nothing is invented.
- **Language:** everything in the post is English. The linked article stays Polish.
- **Deduplication:** posted URLs/titles are remembered; repeats are skipped.
  If nothing genuinely new, nothing is posted that hour.
- **Format:**

  ```
  📰 <b>Title in English</b>

  1–2 sentence English summary.

  #Hashtag1 #Hashtag2 #Hashtag3 #Hashtag4 #Source

  📌 Source | Read more
  ```

Full process: [PROCESS.md](PROCESS.md). Agent skill: [SKILL.md](SKILL.md).

## Legacy bot.js

`bot.js` is the original standalone Node bot (GNews + Groq/Gemini → Telegram).
It has been updated to produce English posts too (English title/summary/hashtags,
"Read more"), in case it is ever run again. Do not run it at the same time as
the Muse schedule, or the channel gets double posts.

Required env vars for `bot.js`: `TELEGRAM_TOKEN`, `TELEGRAM_CHANNEL`,
`GNEWS_API_KEY`, `AI_MODEL` (`groq` or `gemini`), `GROQ_API_KEY` / `GEMINI_API_KEY`.
Never commit real tokens or keys to this repo.
