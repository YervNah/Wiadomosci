# Skill — Polish news Telegram posting (English)

Use when posting Polish news to Yervand's Telegram channel
`@wiadomosci_polski`, or when changing how that channel is run.

## What to do
Follow [PROCESS.md](PROCESS.md) exactly: hourly, one top Polish story,
everything in the post in English (translated title, English summary,
English hashtags, "Read more"), photo when available, dedupe against the
posted list, skip the hour if nothing genuinely new.

## Posting mechanics (Muse)
- Connector: `custom.telegram` (Telegram Bot API, host `api.telegram.org`).
  The bot token is in secure storage as `bot<token>`; never ask for, print
  or commit it.
- Helper:
  `python3 ~/workspace/custom-connectors/custom.telegram/bin/telegram.py sendPhoto @wiadomosci_polski "<image_url>" <caption_file>`
  fallback:
  `python3 ~/workspace/custom-connectors/custom.telegram/bin/telegram.py sendMessage @wiadomosci_polski <caption_file>`
  Caption file contains the HTML-formatted post. Check `ok: true`.
- Note: the helper inserts the credential surrogate unquoted; percent-encoding
  it makes Telegram return 404.
- Schedule: cron `polish-news-telegram-hourly`, hourly on the hour
  Europe/Warsaw, owner goal `polish-news-telegram-channel`.
  Dedupe file: `~/workspace/goals/polish-news-telegram-channel/hidden_files/posted.json`.
- Routine posts: no chat report. Failures: report to Yervand, no blind retry.

## Selection taste
Politics/geopolitics, economy, serious weather warnings, world events
affecting Poland. No sport, entertainment, celebrity content.
Neutral wording; attribute disputed claims; real source links only.
