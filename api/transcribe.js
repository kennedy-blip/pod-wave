import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { enforceAiRateLimit } from '../src/lib/server/ai.js';

const MAX_AUDIO_BYTES=24*1024*1024;
const MAX_TRANSCRIPT_BYTES=2*1024*1024;
export const config = { maxDuration: 60 };
function privateIp(ip){
 const v=isIP(ip);
 if(v===4){const [a,b]=ip.split('.').map(Number);return a===0||a===10||a===127||a>=224||(a===100&&b>=64&&b<=127)||(a===169&&b===254)||(a===172&&b>=16&&b<=31)||(a===192&&(b===168||b===0))||(a===198&&(b===18||b===19));}
 if(v===6){const s=ip.toLowerCase();return s==='::'||s==='::1'||s.startsWith('fc')||s.startsWith('fd')||/^fe[89ab]/.test(s)||s.startsWith('ff')||s.startsWith('::ffff:')||s.startsWith('2001:db8:');}
 return true;
}
async function publicUrl(value){
 let u;try{u=new URL(value);}catch{throw new Error('Invalid episode audio URL.');}
 if(!['http:','https:'].includes(u.protocol)||u.username||u.password)throw new Error('Only public HTTP(S) audio URLs are supported.');
 const host=u.hostname.replace(/^\[|\]$/g,'').toLowerCase();
 if(host==='localhost'||host.endsWith('.localhost')||host.endsWith('.local'))throw new Error('Private network hosts are blocked.');
 if(isIP(host)){if(privateIp(host))throw new Error('Private network hosts are blocked.');}
 else {const addresses=await lookup(host,{all:true,verbatim:true});if(!addresses.length||addresses.some(x=>privateIp(x.address)))throw new Error('Audio host must resolve only to public addresses.');}
 return u;
}
function parseTimestamp(value){
 const parts=value.replace(',','.').split(':').map(Number);
 if(parts.some(x=>!Number.isFinite(x)))return null;
 return parts.length===3?parts[0]*3600+parts[1]*60+parts[2]:parts.length===2?parts[0]*60+parts[1]:null;
}
function parseTranscriptText(raw){
 const source=String(raw||'').replace(/^\uFEFF/,'').trim();
 const blocks=source.split(/\r?\n\s*\r?\n/);
 const segments=[];
 for(const block of blocks){
  const lines=block.split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
  const timing=lines.find(line=>line.includes('-->'));
  if(!timing)continue;
  const match=/(\d{1,2}:\d{2}(?::\d{2})?[.,]\d{1,3})\s*-->\s*(\d{1,2}:\d{2}(?::\d{2})?[.,]\d{1,3})/.exec(timing);
  if(!match)continue;
  const start=parseTimestamp(match[1]),end=parseTimestamp(match[2]);
  const text=lines.slice(lines.indexOf(timing)+1).join(' ').replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim();
  if(text&&start!==null)segments.push({start,end:end??start,text:text.slice(0,1200)});
 }
 const transcript=segments.length?segments.map(s=>s.text).join(' '):source.replace(/^WEBVTT[^\n]*\n/i,'').replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim();
 if(!transcript)throw new Error('Publisher transcript was empty or in an unsupported format.');
 return {transcript:transcript.slice(0,120000),segments:segments.slice(0,4000),language:null,duration:segments.at(-1)?.end||null,source:'publisher-transcript'};
}
async function fetchPublisherTranscript(value){
 let u=await publicUrl(value);
 for(let i=0;i<=4;i++){
  const r=await fetch(u,{redirect:'manual',signal:AbortSignal.timeout(15000),headers:{'User-Agent':'POD-WAVE/1.0','Accept':'text/vtt,text/plain,application/json,application/xml,*/*;q=0.5'}});
  if([301,302,303,307,308].includes(r.status)){const loc=r.headers.get('location');await r.body?.cancel().catch(()=>{});if(!loc||i===4)throw new Error('Too many transcript redirects.');u=await publicUrl(new URL(loc,u).toString());continue;}
  if(!r.ok||!r.body)throw new Error('Publisher transcript returned HTTP '+r.status+'.');
  if(Number(r.headers.get('content-length')||0)>MAX_TRANSCRIPT_BYTES){await r.body.cancel().catch(()=>{});throw new Error('Publisher transcript exceeds the 2 MB limit.');}
  const reader=r.body.getReader(),chunks=[];let size=0;
  try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>MAX_TRANSCRIPT_BYTES){await reader.cancel().catch(()=>{});throw new Error('Publisher transcript exceeds the 2 MB limit.');}chunks.push(Buffer.from(value));}}finally{reader.releaseLock();}
  return parseTranscriptText(Buffer.concat(chunks).toString('utf8'));
 }
 throw new Error('Unable to fetch publisher transcript.');
}
async function fetchAudio(value){
 let u=await publicUrl(value);
 for(let i=0;i<=4;i++){
  const r=await fetch(u,{redirect:'manual',signal:AbortSignal.timeout(30000),headers:{'User-Agent':'POD-WAVE/1.0','Accept':'audio/*,*/*;q=0.5'}});
  if([301,302,303,307,308].includes(r.status)){const loc=r.headers.get('location');await r.body?.cancel().catch(()=>{});if(!loc||i===4)throw new Error('Too many audio redirects.');u=await publicUrl(new URL(loc,u).toString());continue;}
  if(!r.ok||!r.body)throw new Error('Audio host returned HTTP '+r.status+'.');
  const type=(r.headers.get('content-type')||'').toLowerCase();
  if(!type.startsWith('audio/')&&!/\.(mp3|m4a|m4b|aac|ogg|opus|wav|flac|mp4|webm)(?:$|[?#])/i.test(u.href)){await r.body.cancel().catch(()=>{});throw new Error('Feed did not return a recognized audio file.');}
  if(Number(r.headers.get('content-length')||0)>MAX_AUDIO_BYTES){await r.body.cancel().catch(()=>{});throw new Error('Audio exceeds the 24 MB transcription limit.');}
  const reader=r.body.getReader(),chunks=[];let total=0;
  try{while(true){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>MAX_AUDIO_BYTES){await reader.cancel().catch(()=>{});throw new Error('Audio exceeds the 24 MB transcription limit.');}chunks.push(Buffer.from(value));}}finally{reader.releaseLock();}
  if(!total)throw new Error('Audio file is empty.');
  return {buffer:Buffer.concat(chunks),type:type.split(';')[0]||'audio/mpeg'};
 }
 throw new Error('Unable to fetch episode audio.');
}
export default async function handler(req,res){
 res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');
 if(req.method!=='POST'){res.setHeader('Allow','POST');return res.status(405).json({error:'Method not allowed'});}
 
 let body=req.body;if(typeof body==='string'){try{body=JSON.parse(body);}catch{body=null;}}
 const transcriptUrl=typeof body?.transcriptUrl==='string'?body.transcriptUrl.slice(0,4096):'';
 const audioUrl=typeof body?.audioUrl==='string'?body.audioUrl.slice(0,4096):'';
 if(!transcriptUrl&&!audioUrl)return res.status(400).json({error:'A publisher transcript URL or episode audio URL is required.'});
 if(transcriptUrl){
  if(!await enforceAiRateLimit(req,res,'publisher-transcript',10,60))return;
  try{return res.status(200).json(await fetchPublisherTranscript(transcriptUrl));}
  catch(error){return res.status(502).json({error:error?.message||'Could not load publisher transcript.'});}
 }
 const apiKey=String(req.headers['x-groq-api-key']||'').trim();
 if(!apiKey||apiKey.length>512)return res.status(401).json({error:'Connect your Groq API key in Settings to transcribe episode audio.'});
 if(!await enforceAiRateLimit(req,res,'transcribe',2,60))return;
 try{
  const audio=await fetchAudio(audioUrl),form=new FormData();
  form.append('file',new Blob([audio.buffer],{type:audio.type}),'podcast-audio');
  form.append('model',process.env.GROQ_TRANSCRIPTION_MODEL||'whisper-large-v3-turbo');
  form.append('response_format','verbose_json');form.append('timestamp_granularities[]','segment');
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),55000);
  let upstream;try{upstream=await fetch('https://api.groq.com/openai/v1/audio/transcriptions',{method:'POST',signal:controller.signal,headers:{Authorization:'Bearer '+apiKey},body:form});}finally{clearTimeout(timer);}
  const data=await upstream.json().catch(()=>({}));
  if(!upstream.ok)return res.status(upstream.status===429?429:502).json({error:upstream.status===429?'Groq transcription is busy. Try again shortly.':'Groq could not transcribe this audio. Check model availability and account limits.'});
  const transcript=String(data.text||'').trim().slice(0,120000);if(!transcript)throw new Error('Groq returned an empty transcript.');
  const segments=Array.isArray(data.segments)?data.segments.slice(0,4000).map(s=>({start:Math.max(0,Number(s.start)||0),end:Math.max(0,Number(s.end)||0),text:String(s.text||'').trim().slice(0,1200)})).filter(s=>s.text):[];
  return res.status(200).json({transcript,segments,language:data.language||null,duration:Number(data.duration)||null,source:'groq-whisper',model:data.model||'whisper-large-v3-turbo'});
 }catch(error){console.error('[pod-wave transcription]',error?.message||'unknown error');return res.status(error?.statusCode||502).json({error:error?.message||'Could not transcribe episode.'});}
}
