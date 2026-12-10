import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { enforceAiRateLimit } from '../src/lib/server/ai.js';

const MAX_AUDIO_BYTES=24*1024*1024;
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
 if(!process.env.GROQ_API_KEY)return res.status(503).json({error:'Add GROQ_API_KEY to Vercel environment variables and redeploy.'});
 let body=req.body;if(typeof body==='string'){try{body=JSON.parse(body);}catch{body=null;}}
 const audioUrl=typeof body?.audioUrl==='string'?body.audioUrl.slice(0,4096):'';
 if(!audioUrl)return res.status(400).json({error:'Episode audio URL is required.'});
 if(!await enforceAiRateLimit(req,res,'transcribe',2,60))return;
 try{
  const audio=await fetchAudio(audioUrl),form=new FormData();
  form.append('file',new Blob([audio.buffer],{type:audio.type}),'podcast-audio');
  form.append('model',process.env.GROQ_TRANSCRIPTION_MODEL||'whisper-large-v3-turbo');
  form.append('response_format','verbose_json');form.append('timestamp_granularities[]','segment');
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),55000);
  let upstream;try{upstream=await fetch('https://api.groq.com/openai/v1/audio/transcriptions',{method:'POST',signal:controller.signal,headers:{Authorization:'Bearer '+process.env.GROQ_API_KEY},body:form});}finally{clearTimeout(timer);}
  const data=await upstream.json().catch(()=>({}));
  if(!upstream.ok)return res.status(upstream.status===429?429:502).json({error:upstream.status===429?'Groq transcription is busy. Try again shortly.':'Groq could not transcribe this audio. Check model availability and account limits.'});
  const transcript=String(data.text||'').trim().slice(0,120000);if(!transcript)throw new Error('Groq returned an empty transcript.');
  const segments=Array.isArray(data.segments)?data.segments.slice(0,4000).map(s=>({start:Math.max(0,Number(s.start)||0),end:Math.max(0,Number(s.end)||0),text:String(s.text||'').trim().slice(0,1200)})).filter(s=>s.text):[];
  return res.status(200).json({transcript,segments,language:data.language||null,duration:Number(data.duration)||null,source:'groq-whisper',model:data.model||process.env.GROQ_TRANSCRIPTION_MODEL||'whisper-large-v3-turbo'});
 }catch(error){console.error('[pod-wave transcription]',error?.message||'unknown error');return res.status(error?.statusCode||502).json({error:error?.message||'Could not transcribe episode.'});}
}
