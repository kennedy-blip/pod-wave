# POD-WAVE — AI listening experience and release roadmap

## Product direction

POD-WAVE is an AI-assisted podcast player. Playback stays primary; AI tools are available in the expanded player when a listener chooses to use them. AI features must be grounded in publisher show notes or an episode transcript and must identify which source they used.

## Delivered in this release

### Groq provider and user-managed credentials
- All text intelligence uses the Groq OpenAI-compatible chat-completions endpoint.
- Default text model: `openai/gpt-oss-20b`.
- Default transcription model: `whisper-large-v3-turbo`.
- Each listener connects their own Groq key in the Settings tab; there is no shared application Groq key.
- The browser encrypts the key with AES-GCM using a non-exportable Web Crypto key stored in IndexedDB. This protects the stored value at rest, but not against malicious extensions, injected scripts or a compromised device.
- The key is sent in an HTTPS request header to the POD-WAVE API and forwarded to Groq for that request only. The server does not persist it or log it.
- Keys are browser/device-specific and excluded from library backups. Users must reconnect on another device.
- No OpenAI key or OpenAI API endpoint is required.

### Transcript intelligence
- Parse Podcasting 2.0 RSS transcript references.
- Load public publisher transcripts, including WebVTT and SRT timing blocks, with bounded size and public-host validation.
- If no publisher transcript is supplied, offer Groq Whisper transcription of the episode audio.
- Audio transcription is capped at 24 MB per request to bound server memory and processing time. Longer episodes need a publisher transcript or a future chunked transcription pipeline.
- Save transcripts locally in IndexedDB.
- Generate an episode brief from show notes or transcript.
- Ask questions about the current episode; transcript-backed answers can cite timestamped segments.
- Suggest chapters only from transcript timestamps, then validate each suggested timestamp against a real segment before returning it.
- Tap transcript citations or chapters to seek the player.

### Personal listening intelligence
- Persist recent searches and listened-to shows locally.
- Rank recommendations with Groq using only real trending catalog candidates returned by POD-WAVE's existing catalog source.
- Show a short reason for each recommendation; AI cannot invent a show outside the supplied catalog.
- Save and delete personal episode takeaways locally.
- Export/import subscriptions, episode metadata, listening progress, settings, transcripts and takeaways as a portable JSON backup. Downloaded audio is deliberately excluded.

### Request protection
- AI endpoints require the Upstash Redis REST rate-limit store and fail closed if it is unavailable.
- Limits: episode intelligence 8/minute/IP; publisher transcript retrieval 10/minute/IP; audio transcription 2/minute/IP; recommendations 3/minute/IP.
- Input/output sizes and upstream timeouts are bounded. Provider usage budgets and monitoring should also be enabled in the Groq console.

## Vercel environment variables

Required for protected AI endpoints:
- `UPSTASH_REDIS_REST_URL` — Upstash Redis REST URL.
- `UPSTASH_REDIS_REST_TOKEN` — Upstash Redis REST token.

No `GROQ_API_KEY`, `GROQ_MODEL` or `GROQ_TRANSCRIPTION_MODEL` environment variable is required. Each user supplies their own Groq key in Settings. Do not put personal user keys in Vercel, source code, GitHub or support chats.

## Remaining platform stage: authenticated cross-device sync

Live cross-device synchronization is intentionally not claimed as complete. The current vault is local IndexedDB, and a real sync service needs a chosen identity provider, durable database, account ownership rules, conflict resolution, deletion/export semantics, and server-side authorization. The portable backup/import flow provides user-controlled transfer until that infrastructure is selected and configured. Do not sync private listening data to an anonymous shared endpoint.

## Release validation

- `npm ci`
- `npm run guard`
- `npm run test:golden`
- `npm run build`
- `node --check` all API handlers and shared server modules
- Verify AI endpoints return useful setup errors when Groq or Upstash is not configured.
- Verify malformed inputs, empty show notes, oversized audio/transcripts, private-network URLs, redirects, and rate-limit failures are rejected.
- Verify transcript references, Q&A citations, chapters, local takeaways, backup import/export, recommendations, playback, seeking, sleep timer and offline downloads.
- Test on narrow mobile screens and Android WebView before public rollout.
