<script>
  import { vaultGet, vaultGetAll, vaultPut, vaultDelete } from '../db/vault.js';
  import { getGroqApiKey } from '../ai/keyStore.js';

  let { episode = null, onSeek } = $props();
  let loading = $state(false);
  let transcribing = $state(false);
  let error = $state('');
  let result = $state(null);
  let transcript = $state(null);
  let question = $state('');
  let answer = $state(null);
  let chapters = $state([]);
  let takeaways = $state([]);
  let note = $state('');
  let showTranscript = $state(false);
  let requestId = 0;

  function fmt(value) {
    const s=Math.max(0,Math.floor(Number(value)||0));
    return `${Math.floor(s/60)}:${String(s%60).padStart(2,'0')}`;
  }

  $effect(() => {
    const id=episode?.id;
    requestId+=1;
    result=null;answer=null;chapters=[];error='';transcript=null;takeaways=[];note='';showTranscript=false;
    if(id) void loadSaved(id);
  });

  async function loadSaved(id) {
    try {
      const [saved,all]=await Promise.all([vaultGet('studio',`transcript:${id}`),vaultGetAll('studio')]);
      if(episode?.id!==id)return;
      transcript=saved||null;
      takeaways=all.filter(item=>item.episodeId===id&&item.kind==='takeaway').sort((a,b)=>(b.createdAt||0)-(a.createdAt||0));
    } catch { /* Local insights remain optional if storage is unavailable. */ }
  }

  async function transcribe() {
    if(!episode?.enclosureUrl||transcribing)return;
    const id=episode.id;
    transcribing=true;error='';result=null;answer=null;chapters=[];
    try {
      const headers={'Content-Type':'application/json'};
      if(!episode.transcriptUrl){const key=await getGroqApiKey();if(!key)throw new Error('Add your Groq API key in Settings before transcribing audio.');headers['x-groq-api-key']=key;}
      const response=await fetch('/api/transcribe',{method:'POST',headers,body:JSON.stringify(episode.transcriptUrl?{transcriptUrl:episode.transcriptUrl}:{audioUrl:episode.enclosureUrl})});
      const data=await response.json().catch(()=>({}));
      if(!response.ok)throw new Error(data.error||`Transcription failed (HTTP ${response.status})`);
      if(episode?.id!==id)return;
      transcript={...data,episodeId:id,createdAt:Date.now()};
      await vaultPut('studio',{id:`transcript:${id}`,episodeId:id,kind:'transcript',...transcript});
      await generate('brief',transcript);
    } catch(err) { error=err.message||'Could not transcribe this episode.'; }
    finally { transcribing=false; }
  }

  async function generate(mode='brief',source=transcript) {
    if(loading||!episode)return;
    const id=episode.id,token=++requestId;
    loading=true;error='';
    if(mode==='brief')result=null;
    if(mode==='ask')answer=null;
    if(mode==='chapters')chapters=[];
    const description=String(episode.description||'').replace(/<[^>]*>/g,' ').replace(/\s+/g,' ').trim();
    try {
      const apiKey=await getGroqApiKey();
      if(!apiKey)throw new Error('Add your Groq API key in Settings before using episode AI.');
      const response=await fetch('/api/episode-insights',{method:'POST',headers:{'Content-Type':'application/json','x-groq-api-key':apiKey},body:JSON.stringify({
        mode,title:episode.title||'Untitled episode',showTitle:episode.showTitle||'Podcast',
        description,transcript:source?.transcript||'',segments:source?.segments||[],
        duration:source?.duration||episode.durationSec||null,question:question.trim(),
      })});
      const data=await response.json().catch(()=>({}));
      if(!response.ok)throw new Error(data.error||`AI request failed (HTTP ${response.status})`);
      if(requestId!==token||episode?.id!==id)return;
      if(mode==='brief')result=data;
      if(mode==='ask')answer=data;
      if(mode==='chapters')chapters=data.chapters||[];
    } catch(err) { if(requestId===token)error=err.message||'Could not create episode insights.'; }
    finally { if(requestId===token)loading=false; }
  }

  async function removeTranscript() {
    if (!episode) return;
    await vaultDelete('studio', `transcript:${episode.id}`);
    transcript = null; result = null; answer = null; chapters = []; showTranscript = false;
  }

  async function saveTakeaway() {
    const value=note.trim();
    if(!value||!episode)return;
    const item={id:`takeaway:${episode.id}:${Date.now()}`,episodeId:episode.id,kind:'takeaway',text:value,createdAt:Date.now()};
    await vaultPut('studio',item);
    takeaways=[item,...takeaways];note='';
  }
  async function removeTakeaway(item) {
    await vaultDelete('studio',item.id);
    takeaways=takeaways.filter(x=>x.id!==item.id);
  }
</script>

<section class="insights-card" aria-label="POD-WAVE AI studio">
  <div class="insights-heading">
    <div class="insights-mark">✦</div>
    <div><p class="insights-eyebrow">POD-WAVE INTELLIGENCE · GROQ</p><h3>Go beyond listening</h3></div>
    <span class="ai-tag">AI</span>
  </div>
  <p class="insights-intro">Create a brief from publisher notes or transcribe the audio for timestamped questions and chapter suggestions.</p>

  {#if transcript}
    <div class="transcript-status"><span>✓ Transcript saved on this device</span><small>{transcript.language ? transcript.language.toUpperCase() : 'Detected language'} · {transcript.segments?.length || 0} timed segments</small><button class="minor-button" onclick={removeTranscript}>Remove</button></div>
  {:else}
    <button class="insights-button secondary" onclick={transcribe} disabled={transcribing||(!episode?.enclosureUrl&&!episode?.transcriptUrl)}>{transcribing?'Loading transcript / transcribing audio…':'♫ Create transcript'}</button>
    <p class="limit-note">Publisher transcripts load directly when available. Otherwise audio transcription supports files up to 24 MB per request and uses your Groq account quota.</p>
  {/if}

  <div class="action-row">
    <button class="insights-button" onclick={()=>generate('brief')} disabled={loading}>{loading?'Working…':'✦ Generate episode brief'}</button>
    {#if transcript}
      <button class="minor-button" onclick={()=>showTranscript=!showTranscript}>{showTranscript?'Hide transcript':'Read transcript'}</button>
    {/if}
  </div>

  {#if showTranscript&&transcript}
    <div class="transcript-box">{#each (transcript.segments||[]) as segment,i}
      <button class="transcript-line" onclick={()=>onSeek?.(segment.start)}><time>{fmt(segment.start)}</time><span>{segment.text}</span></button>
    {/each}
    {#if !transcript.segments?.length}<p>{transcript.transcript}</p>{/if}</div>
  {/if}

  {#if result}
    <div class="insights-result">
      <p class="summary">{result.summary}</p>
      {#if result.keyPoints?.length}<h4>Key ideas</h4><ul>{#each result.keyPoints as point}<li>{point}</li>{/each}</ul>{/if}
      {#if result.topics?.length}<div class="topic-list">{#each result.topics as topic}<span>{topic}</span>{/each}</div>{/if}
      {#if result.questions?.length}<h4>Think about</h4><ul>{#each result.questions as item}<li>{item}</li>{/each}</ul>{/if}
      <p class="source-note">Source: {result.source==='groq-transcript'?'Groq Whisper transcript':'publisher show notes'}. No unsupported audio claims.</p>
    </div>
  {/if}

  {#if transcript}
    <div class="tool-section">
      <h4>Ask this episode</h4>
      <form class="ask-row" onsubmit={(event)=>{event.preventDefault();generate('ask');}}>
        <input bind:value={question} placeholder="Ask about a point in this episode…" aria-label="Question about this episode"/>
        <button class="insights-button" type="submit" disabled={loading||!question.trim()}>Ask</button>
      </form>
      {#if answer}
        <div class="answer-box"><p>{answer.answer}</p>
          {#if answer.citations?.length}
            <div class="citation-list"><strong>Transcript references</strong>
              {#each answer.citations as index}
                {@const segment=transcript.segments?.[index]}
                {#if segment}<button onclick={()=>onSeek?.(segment.start)}><time>{fmt(segment.start)}</time> {segment.text}</button>{/if}
              {/each}
            </div>
          {/if}
          <small>Grounded in {answer.source==='timestamped-transcript'?'timestamped transcript':'episode source text'}.</small>
        </div>
      {/if}
    </div>
    <div class="tool-section">
      <div class="section-heading"><h4>Suggested chapters</h4><button class="minor-button" onclick={()=>generate('chapters')} disabled={loading||!transcript.segments?.length}>Generate</button></div>
      {#if chapters.length}
        <div class="chapter-list">{#each chapters as chapter}<button onclick={()=>onSeek?.(chapter.startSec)}><time>{fmt(chapter.startSec)}</time><span><strong>{chapter.title}</strong><small>{chapter.summary}</small></span></button>{/each}</div>
      {:else}<p class="limit-note">Create chapters from the transcript's real timestamps.</p>{/if}
    </div>
  {/if}

  <div class="tool-section">
    <h4>Save a takeaway</h4>
    <div class="ask-row"><input bind:value={note} maxlength="500" placeholder="A thought worth keeping…" aria-label="Takeaway note"/><button class="insights-button" onclick={saveTakeaway} disabled={!note.trim()}>Save</button></div>
    {#if takeaways.length}
      <div class="takeaway-list">{#each takeaways as item}<div><p>{item.text}</p><button aria-label="Delete takeaway" onclick={()=>removeTakeaway(item)}>×</button></div>{/each}</div>
    {/if}
  </div>
  {#if error}<p class="insights-error" role="alert">{error}</p>{/if}
</section>

<style>
  .insights-card{display:flex;flex-direction:column;gap:11px;padding:15px;border:1px solid rgba(104,228,197,.2);border-radius:16px;background:linear-gradient(135deg,rgba(37,102,91,.17),rgba(20,34,47,.7))}
  .insights-heading{display:flex;align-items:center;gap:10px}.insights-mark{width:32px;height:32px;display:grid;place-items:center;border-radius:10px;background:var(--accent-soft);color:var(--accent);font-size:18px}
  .insights-eyebrow{margin:0 0 3px;color:var(--accent);font-size:8px;font-weight:850;letter-spacing:.13em}h3{margin:0;color:var(--text);font-size:13px}
  .ai-tag{margin-left:auto;padding:4px 7px;border:1px solid rgba(104,228,197,.28);border-radius:7px;color:var(--accent);font-size:9px;font-weight:800}
  .insights-intro,.limit-note{margin:0;color:var(--text-muted);font-size:10px;line-height:1.6}.limit-note{font-size:9px}
  .action-row,.ask-row,.section-heading{display:flex;align-items:center;gap:8px}.action-row{flex-wrap:wrap}
  .insights-button,.minor-button{border:0;border-radius:9px;padding:9px 11px;background:var(--accent);color:#06201d;font-size:10px;font-weight:850;cursor:pointer}
  .insights-button:disabled,.minor-button:disabled{opacity:.5;cursor:not-allowed}.insights-button.secondary{background:var(--surface-strong);color:var(--text);border:1px solid var(--border)}
  .minor-button{background:var(--surface-strong);color:var(--accent);border:1px solid var(--border)}
  .transcript-status{display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;color:var(--accent);font-size:10px}.transcript-status small{color:var(--text-muted)}
  .transcript-box{max-height:220px;overflow:auto;padding:8px;border:1px solid var(--border);border-radius:10px;background:rgba(5,12,18,.45)}
  .transcript-line{display:flex;gap:10px;width:100%;padding:6px;border:0;background:transparent;color:#c5d2d8;text-align:left;font-size:10px;line-height:1.55;cursor:pointer}.transcript-line:hover{background:var(--accent-soft)}time{flex:0 0 auto;color:var(--accent);font-variant-numeric:tabular-nums}
  .insights-result,.tool-section{display:flex;flex-direction:column;gap:8px}.tool-section{padding-top:11px;border-top:1px solid var(--border)}.summary{margin:0;color:var(--text);font-size:12px;line-height:1.7}
  h4{margin:0;color:var(--text);font-size:11px}.insights-result ul{margin:0;padding-left:18px;color:#c5d2d8;font-size:11px;line-height:1.7}.topic-list{display:flex;flex-wrap:wrap;gap:5px}.topic-list span{padding:5px 8px;border:1px solid var(--border);border-radius:99px;color:var(--accent);font-size:9px}
  .source-note,.answer-box small{margin:0;color:var(--text-muted);font-size:9px}.ask-row input{flex:1;width:100%;font-size:10px}.answer-box{padding:10px;border:1px solid var(--border);border-radius:10px;background:rgba(5,12,18,.35)}.answer-box p{margin:0 0 7px;color:var(--text);font-size:11px;line-height:1.7}
  .citation-list{display:flex;flex-direction:column;gap:4px;margin-bottom:7px}.citation-list strong{font-size:9px;color:var(--text-muted)}.citation-list button{display:flex;gap:8px;border:0;background:transparent;color:#c5d2d8;text-align:left;font-size:10px;cursor:pointer}
  .section-heading{justify-content:space-between}.chapter-list,.takeaway-list{display:flex;flex-direction:column;gap:6px}.chapter-list button{display:flex;gap:10px;align-items:flex-start;padding:8px;border:1px solid var(--border);border-radius:9px;background:var(--surface);text-align:left;cursor:pointer}.chapter-list span{display:flex;flex-direction:column;gap:3px}.chapter-list strong{font-size:10px;color:var(--text)}.chapter-list small{font-size:9px;color:var(--text-muted)}
  .takeaway-list>div{display:flex;gap:8px;align-items:flex-start;padding:8px;border:1px solid var(--border);border-radius:9px}.takeaway-list p{flex:1;margin:0;font-size:10px;line-height:1.6;color:#c5d2d8}.takeaway-list button{border:0;background:transparent;color:var(--text-muted);cursor:pointer}
  .insights-error{margin:0;color:#ffb2a9;font-size:10px;line-height:1.5}
</style>
