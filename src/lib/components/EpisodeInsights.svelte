<script>
  import { vaultGet, vaultGetAll, vaultPut, vaultDelete } from '../db/vault.js';
  import { getGroqApiKey } from '../ai/keyStore.js';

  let { episode = null, positionSec = 0, onSeek } = $props();
  let loading = $state(false);
  let error = $state('');
  let result = $state(null);
  let note = $state('');
  let savedNote = $state('');
  let bookmarks = $state([]);
  let reflections = $state([]);
  let answers = $state({});
  let saving = $state(false);
  let shareMessage = $state('');
  let requestId = 0;

  function fmt(value) {
    const s = Math.max(0, Math.floor(Number(value) || 0));
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  }
  function cleanDescription(value) {
    return String(value || '').replace(/<[^>]*>/g, ' ').replace(/&nbsp;/gi, ' ').replace(/&amp;/gi, '&').replace(/\s+/g, ' ').trim();
  }

  $effect(() => {
    const id = episode?.id;
    requestId += 1;
    result = null; error = ''; note = ''; savedNote = ''; bookmarks = []; reflections = []; answers = {}; shareMessage = '';
    if (id) void loadSaved(id);
  });

  async function loadSaved(id) {
    try {
      const [savedNoteRecord, savedBrief, all] = await Promise.all([
        vaultGet('studio', `note:${id}`), vaultGet('studio', `brief:${id}`), vaultGetAll('studio'),
      ]);
      if (episode?.id !== id) return;
      result = savedBrief?.result || null;
      savedNote = savedNoteRecord?.text || '';
      note = savedNote;
      bookmarks = all.filter(item => item.episodeId === id && item.kind === 'bookmark').sort((a,b) => a.position - b.position);
      reflections = all.filter(item => item.episodeId === id && item.kind === 'reflection').sort((a,b) => (a.createdAt || 0) - (b.createdAt || 0));
      answers = Object.fromEntries(reflections.map(item => [item.prompt, item.text]));
    } catch { /* The player remains usable if local storage is unavailable. */ }
  }

  async function generateBrief() {
    if (loading || !episode) return;
    const id = episode.id, token = ++requestId;
    loading = true; error = ''; result = null;
    try {
      const apiKey = await getGroqApiKey();
      if (!apiKey) throw new Error('Add your Groq API key in Settings before generating an episode brief.');
      const response = await fetch('/api/episode-insights', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-groq-api-key': apiKey },
        body: JSON.stringify({
          mode: 'brief',
          title: episode.title || 'Untitled episode',
          showTitle: episode.showTitle || 'Podcast',
          description: cleanDescription(episode.description),
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || `AI request failed (HTTP ${response.status})`);
      if (requestId !== token || episode?.id !== id) return;
      await vaultPut('studio', { id: `brief:${id}`, episodeId: id, kind: 'brief', result: data, updatedAt: Date.now() });
      result = data;
    } catch (err) {
      if (requestId === token) error = err?.message || 'Could not create the episode brief.';
    } finally {
      if (requestId === token) loading = false;
    }
  }

  async function saveNote() {
    if (!episode) return;
    saving = true;
    try {
      const text = note.trim();
      if (text) await vaultPut('studio', { id: `note:${episode.id}`, episodeId: episode.id, kind: 'episode-note', text, updatedAt: Date.now() });
      else await vaultDelete('studio', `note:${episode.id}`);
      savedNote = text;
    } catch (err) { error = err?.message || 'Could not save this note.'; }
    finally { saving = false; }
  }

  async function addBookmark() {
    if (!episode) return;
    const position = Math.max(0, Math.floor(Number(positionSec) || 0));
    if (bookmarks.some(item => Math.abs(item.position - position) < 3)) {
      shareMessage = 'There is already a bookmark near this moment.';
      return;
    }
    const item = { id: `bookmark:${episode.id}:${Date.now()}`, episodeId: episode.id, kind: 'bookmark', position, label: `Moment at ${fmt(position)}`, createdAt: Date.now() };
    await vaultPut('studio', item);
    bookmarks = [...bookmarks, item].sort((a,b) => a.position - b.position);
    shareMessage = 'Listening moment bookmarked.';
  }

  async function removeBookmark(item) {
    await vaultDelete('studio', item.id);
    bookmarks = bookmarks.filter(entry => entry.id !== item.id);
  }

  async function saveReflection(prompt) {
    const text = String(answers[prompt] || '').trim();
    const id = `reflection:${episode.id}:${encodeURIComponent(prompt)}`;
    if (!text) {
      await vaultDelete('studio', id);
      reflections = reflections.filter(item => item.prompt !== prompt);
      return;
    }
    const item = { id, episodeId: episode.id, kind: 'reflection', prompt, text, createdAt: Date.now() };
    await vaultPut('studio', item);
    reflections = [...reflections.filter(entry => entry.prompt !== prompt), item];
  }

  function briefText() {
    if (!result) return '';
    const points = (result.keyPoints || []).map(point => `• ${point}`).join('\n');
    const topics = (result.topics || []).join(' · ');
    return [episode?.title || 'Episode brief', episode?.showTitle || 'POD-WAVE', '', result.summary, points ? `\nKey ideas\n${points}` : '', topics ? `\nTopics: ${topics}` : '', '', 'Made with POD-WAVE'].filter(Boolean).join('\n');
  }

  function makeShareCard() {
    const canvas = document.createElement('canvas');
    canvas.width = 1200; canvas.height = 1500;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Image export is not available in this browser.');
    const bg = ctx.createLinearGradient(0, 0, 1200, 1500);
    bg.addColorStop(0, '#102c32'); bg.addColorStop(1, '#09131f');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, 1200, 1500);
    ctx.fillStyle = '#68e4c5'; ctx.font = '800 30px Arial'; ctx.fillText('✦  POD-WAVE  /  EPISODE BRIEF', 84, 100);
    ctx.fillStyle = '#ffffff'; ctx.font = '700 62px Arial';
    let y = 230;
    const drawWrapped = (value, font, color, maxWidth, lineHeight, maxLines = 8) => {
      ctx.font = font; ctx.fillStyle = color;
      const words = String(value || '').split(/\s+/); let line = '', count = 0;
      for (const word of words) {
        const test = line ? line + ' ' + word : word;
        if (ctx.measureText(test).width > maxWidth && line) {
          ctx.fillText(line, 84, y); y += lineHeight; line = word; count++;
          if (count >= maxLines) break;
        } else line = test;
      }
      if (line && count < maxLines) { ctx.fillText(line, 84, y); y += lineHeight; }
    };
    drawWrapped(episode?.title || 'Episode brief', '700 62px Arial', '#ffffff', 1030, 76, 3);
    y += 10;
    drawWrapped(episode?.showTitle || 'Podcast', '400 30px Arial', '#91a3b0', 1030, 42, 1);
    y += 55;
    drawWrapped(result.summary, '400 34px Arial', '#e2eeee', 1030, 52, 7);
    if (result.keyPoints?.length) {
      y += 45; ctx.font = '700 34px Arial'; ctx.fillStyle = '#68e4c5'; ctx.fillText('KEY IDEAS', 84, y); y += 55;
      for (const point of result.keyPoints.slice(0, 5)) {
        ctx.fillStyle = '#68e4c5'; ctx.beginPath(); ctx.arc(96, y - 10, 7, 0, Math.PI * 2); ctx.fill();
        drawWrapped(point, '400 28px Arial', '#d8e5e8', 990, 42, 2); y += 12;
        if (y > 1320) break;
      }
    }
    ctx.fillStyle = '#91a3b0'; ctx.font = '700 22px Arial'; ctx.fillText('MADE FOR CURIOUS LISTENERS  ·  POD-WAVE', 84, 1420);
    return new Promise((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('Could not render the share card.')), 'image/png'));
  }

  async function shareBrief() {
    if (!result) return;
    const text = briefText();
    shareMessage = '';
    try {
      const blob = await makeShareCard();
      const file = new File([blob], 'pod-wave-episode-brief.png', { type: 'image/png' });
      if (navigator.share && navigator.canShare?.({ files: [file] })) {
        await navigator.share({ title: `Episode brief: ${episode.title}`, text, files: [file] });
      } else {
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url; link.download = 'pod-wave-episode-brief.png'; link.click();
        URL.revokeObjectURL(url);
        if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(text);
        shareMessage = 'Share card saved as a PNG. Brief text copied when clipboard access is available.';
      }
    } catch (err) {
      if (err?.name !== 'AbortError') shareMessage = err?.message || 'Could not create the share card.';
    }
  }
</script>

<section class="insights-card" aria-label="POD-WAVE Episode Companion">
  <div class="insights-heading">
    <div class="insights-mark">✦</div>
    <div><p class="insights-eyebrow">POD-WAVE · EPISODE COMPANION</p><h3>Your listening workspace</h3></div>
    <span class="ai-tag">COMPANION</span>
  </div>
  <p class="insights-intro">Understand the episode, save moments that matter, and keep your own thoughts alongside it.</p>

  <div class="brief-section">
    <div class="section-heading"><div><h4>Episode brief</h4><p class="section-hint">Grounded in the publisher's episode notes.</p></div><button class="insights-button" onclick={generateBrief} disabled={loading}>{loading ? 'Generating…' : result ? 'Refresh brief' : '✦ Generate episode brief'}</button></div>
    {#if result}
      <article class="brief-card">
        <div class="brief-card-top"><span>✦ POD-WAVE BRIEF</span><span>{result.source === 'publisher-show-notes' ? 'PUBLISHER NOTES' : 'EPISODE SOURCE'}</span></div>
        <h4>{episode.title}</h4>
        <p class="brief-show">{episode.showTitle || 'Podcast'}</p>
        <p class="summary">{result.summary}</p>
        {#if result.keyPoints?.length}<h5>Key ideas</h5><ul>{#each result.keyPoints as point}<li>{point}</li>{/each}</ul>{/if}
        {#if result.topics?.length}<div class="topic-list">{#each result.topics as topic}<span>{topic}</span>{/each}</div>{/if}
        <div class="brief-footer">Made for curious listeners · POD-WAVE</div>
      </article>
      <div class="share-row"><button class="minor-button" onclick={shareBrief}>↗ Share episode card</button><span class="source-note">Source: publisher show notes. No unsupported audio claims.</span></div>
      {#if result.questions?.length}
        <div class="reflection-block">
          <h4>Think about</h4>
          <p class="section-hint">Write a response and save it privately with this episode.</p>
          {#each result.questions as prompt}
            <div class="reflection-item">
              <label>{prompt}</label>
              <textarea rows="2" maxlength="1200" value={answers[prompt] || ''} oninput={(event) => answers = {...answers, [prompt]: event.currentTarget.value}} placeholder="Your thoughts…"></textarea>
              <div class="reflection-actions"><span>{reflections.some(item => item.prompt === prompt) ? 'Saved on this device' : 'Not saved yet'}</span><button class="minor-button" onclick={() => saveReflection(prompt)}>Save response</button></div>
            </div>
          {/each}
        </div>
      {/if}
    {/if}
  </div>

  <div class="tool-section">
    <div class="section-heading"><div><h4>My episode notes</h4><p class="section-hint">Private notes saved on this device.</p></div><span class="saved-tag">{savedNote ? 'SAVED' : 'LOCAL'}</span></div>
    <textarea bind:value={note} rows="3" maxlength="5000" placeholder="Write down an idea, reminder, or something you want to revisit…"></textarea>
    <div class="section-heading"><span class="source-note">{note.length}/5000 characters</span><button class="insights-button" onclick={saveNote} disabled={saving || note.trim() === savedNote}>{saving ? 'Saving…' : 'Save notes'}</button></div>
  </div>

  <div class="tool-section">
    <div class="section-heading"><div><h4>Listening bookmarks</h4><p class="section-hint">Save this moment at {fmt(positionSec)} and jump back later.</p></div><button class="insights-button" onclick={addBookmark}>＋ Bookmark moment</button></div>
    {#if bookmarks.length}
      <div class="bookmark-list">{#each bookmarks as item}
        <div class="bookmark-item"><button class="bookmark-jump" onclick={() => onSeek?.(item.position)}><span class="bookmark-time">{fmt(item.position)}</span><span>{item.label}</span><small>Jump to moment ↗</small></button><button class="delete-button" aria-label="Delete bookmark" onclick={() => removeBookmark(item)}>×</button></div>
      {/each}</div>
    {:else}<p class="empty-hint">No bookmarks yet. Add one while listening to save a moment.</p>{/if}
  </div>

  {#if shareMessage}<p class="status-message" role="status">{shareMessage}</p>{/if}
  {#if error}<p class="insights-error" role="alert">{error}</p>{/if}
</section>

<style>
  .insights-card{display:flex;flex-direction:column;gap:13px;padding:15px;border:1px solid rgba(104,228,197,.2);border-radius:16px;background:linear-gradient(135deg,rgba(37,102,91,.17),rgba(20,34,47,.7))}
  .insights-heading{display:flex;align-items:center;gap:10px}.insights-mark{width:34px;height:34px;display:grid;place-items:center;border-radius:10px;background:var(--accent-soft);color:var(--accent);font-size:18px}
  .insights-eyebrow{margin:0 0 3px;color:var(--accent);font-size:8px;font-weight:850;letter-spacing:.13em}h3{margin:0;color:var(--text);font-size:14px}
  .ai-tag,.saved-tag{margin-left:auto;padding:5px 8px;border:1px solid rgba(104,228,197,.28);border-radius:7px;color:var(--accent);font-size:8px;font-weight:850;letter-spacing:.06em}
  .insights-intro,.section-hint,.empty-hint{margin:0;color:var(--text-muted);font-size:10px;line-height:1.6}.section-hint{margin-top:3px;font-size:9px}
  .brief-section,.tool-section,.reflection-block{display:flex;flex-direction:column;gap:10px}.tool-section,.reflection-block{padding-top:13px;border-top:1px solid var(--border)}
  .section-heading,.share-row,.reflection-actions{display:flex;align-items:center;justify-content:space-between;gap:9px;flex-wrap:wrap}
  .insights-button,.minor-button{border:0;border-radius:9px;padding:9px 11px;background:var(--accent);color:#06201d;font-size:10px;font-weight:850;cursor:pointer}.insights-button:disabled{opacity:.5;cursor:not-allowed}
  .minor-button{background:var(--surface-strong);color:var(--accent);border:1px solid var(--border)}
  .brief-card{padding:13px;border:1px solid rgba(104,228,197,.2);border-radius:13px;background:linear-gradient(145deg,rgba(8,24,29,.9),rgba(18,31,44,.94));box-shadow:0 10px 28px rgba(0,0,0,.14)}
  .brief-card-top,.brief-footer{display:flex;justify-content:space-between;gap:8px;color:var(--accent);font-size:8px;font-weight:850;letter-spacing:.1em}
  .brief-card h4{margin:12px 0 3px;color:var(--text);font-size:14px;line-height:1.4}.brief-show{margin:0 0 10px;color:var(--text-muted);font-size:10px}
  .summary{margin:0;color:#e2eeee;font-size:11px;line-height:1.75}.brief-card h5{margin:12px 0 5px;color:var(--text);font-size:10px}
  .brief-card ul{margin:0;padding-left:17px;color:#c5d2d8;font-size:10px;line-height:1.7}.topic-list{display:flex;flex-wrap:wrap;gap:5px;margin-top:10px}.topic-list span{padding:5px 8px;border:1px solid var(--border);border-radius:99px;color:var(--accent);font-size:9px}
  .brief-footer{justify-content:flex-start;margin-top:13px;padding-top:9px;border-top:1px solid var(--border);color:var(--text-muted);font-size:7px}
  .source-note{margin:0;color:var(--text-muted);font-size:9px;line-height:1.5}.reflection-item{display:flex;flex-direction:column;gap:7px;padding:10px;border:1px solid var(--border);border-radius:11px;background:rgba(5,12,18,.24)}
  .reflection-item label{color:var(--text);font-size:10px;font-weight:700;line-height:1.5}.reflection-item textarea{width:100%;resize:vertical;font-size:10px;line-height:1.5}.reflection-actions span{color:var(--text-muted);font-size:8px}
  textarea{width:100%;resize:vertical;min-height:68px;font-size:10px;line-height:1.6}.bookmark-list{display:flex;flex-direction:column;gap:6px}
  .bookmark-item{display:flex;align-items:center;gap:8px;padding:7px;border:1px solid var(--border);border-radius:10px;background:rgba(5,12,18,.25)}
  .bookmark-jump{display:flex;align-items:center;gap:9px;flex:1;min-width:0;border:0;background:transparent;color:var(--text);text-align:left;cursor:pointer}
  .bookmark-time{padding:5px 7px;border-radius:7px;background:var(--accent-soft);color:var(--accent);font-size:10px;font-weight:850;font-variant-numeric:tabular-nums}
  .bookmark-jump span:nth-child(2){font-size:10px}.bookmark-jump small{margin-left:auto;color:var(--text-muted);font-size:8px;white-space:nowrap}
  .delete-button{width:27px;height:27px;border:1px solid var(--border);border-radius:8px;background:var(--surface-strong);color:var(--text-muted);font-size:16px;cursor:pointer}
  .status-message,.insights-error{margin:0;color:var(--accent);font-size:9px;line-height:1.5}.insights-error{color:#ffb2a9}
  @media(max-width:480px){.insights-card{padding:12px}.section-heading{align-items:flex-start}.bookmark-jump{flex-wrap:wrap}.bookmark-jump small{margin-left:0}}
</style>
