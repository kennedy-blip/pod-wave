# POD-WAVE AI Experience Roadmap

## Product direction

POD-WAVE is moving toward an AI-assisted listening experience without turning the player into a cluttered dashboard. Listening remains the primary action; intelligence appears when a listener asks for it.

## Phase 1 — Experience foundation (this change)

- Give the compact player a stronger visual hierarchy, show artwork, progress indicator, and subtle playback activity.
- Expand the player into a focused listening surface with artwork, seek controls, speed, sleep timer, and episode intelligence.
- Add an AI episode brief generated from the episode's publisher-provided RSS description/show notes.
- Keep the source boundary visible: this first release does not claim to analyze the audio or produce a transcript.
- Keep the AI provider key on the server. The browser calls `/api/episode-insights`; it never receives the provider secret.

### Configuration

Set these variables in the Vercel project environment and redeploy:

- `OPENAI_API_KEY` — required, server-side secret.
- `OPENAI_MODEL` — optional; defaults to `gpt-4o-mini`.
- `UPSTASH_REDIS_REST_URL` — required distributed rate-limit store URL.
- `UPSTASH_REDIS_REST_TOKEN` — required server-side Upstash REST token.

Until the key is configured, the AI panel returns a clear setup message and the rest of POD-WAVE remains usable.

### Production safety gate

The endpoint now fails closed unless Upstash Redis REST is configured. It applies a distributed limit of five episode-brief requests per IP per 60-second window. The endpoint also bounds input length and upstream timeout. Add provider usage budgets and monitor spend before public launch; the IP limit is a basic abuse-control layer, not account-level entitlement management.

## Phase 2 — Transcript-aware intelligence

- Detect transcript references supplied by podcast RSS feeds (including Podcasting 2.0 transcript metadata).
- Fetch and parse supported transcript formats safely.
- Show a readable transcript with clear source attribution.
- Add transcript-backed chapter suggestions and timestamp references only when the transcript/audio metadata supports them.
- Clearly distinguish transcript-derived insights from show-notes-only briefs.

## Phase 3 — Ask the episode

- Add a question box grounded in the available episode transcript or show notes.
- Return citations to transcript segments or source passages.
- Say when the available source does not contain an answer rather than inventing one.
- Keep questions scoped to the currently selected episode.

## Phase 4 — Personal listening intelligence

- Local-first listening insights: recurring topics, saved takeaways, and completed episodes.
- Listener-controlled preferences and data export/deletion.
- Optional cross-device sync only after authenticated accounts and a durable backend are implemented.
- Personalized recommendations should explain which listening signals influenced each suggestion.

## Release checks

- `npm ci`
- `npm run guard`
- `npm run test:golden`
- `npm run build`
- Verify the AI route returns a helpful 503 without configuration and a structured brief with a valid key.
- Verify long, empty, malformed, and HTML-heavy descriptions are rejected or safely normalized.
- Verify playback, seek, sleep timer, offline downloads, and navigation still work with AI disabled.
- Test the expanded player on narrow mobile screens and with reduced-motion enabled.
