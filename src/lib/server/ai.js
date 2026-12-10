import { createHash } from 'node:crypto';

export function cleanText(value, maxLength = 10000) {
  return String(value || '').replace(/<script[\s\S]*?<\/script>/gi,' ').replace(/<style[\s\S]*?<\/style>/gi,' ').replace(/<[^>]+>/g,' ').replace(/&nbsp;/gi,' ').replace(/&amp;/gi,'&').replace(/&quot;/gi,'"').replace(/&#39;/gi,"'").replace(/\s+/g,' ').trim().slice(0,maxLength);
}

export async function enforceAiRateLimit(req,res,scope,max=5,windowSeconds=60) {
  const url=process.env.UPSTASH_REDIS_REST_URL?.replace(/\/+$/,'');
  const token=process.env.UPSTASH_REDIS_REST_TOKEN;
  if(!url||!token){res.status(503).json({error:'AI is paused until distributed request protection is configured.'});return false;}
  const forwarded=req.headers?.['x-forwarded-for']||req.headers?.['x-real-ip']||'unknown';
  const ip=String(forwarded).split(',')[0].trim().slice(0,128)||'unknown';
  const digest=createHash('sha256').update(ip).digest('hex').slice(0,24);
  try {
    const response=await fetch(url+'/pipeline',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify([['INCR',`podwave:${scope}:${digest}`],['EXPIRE',`podwave:${scope}:${digest}`,windowSeconds,'NX'],['TTL',`podwave:${scope}:${digest}`]])});
    const commands=await response.json().catch(()=>null);
    if(!response.ok||!Array.isArray(commands)||commands.some(x=>x?.error))throw new Error('rate limit store unavailable');
    const count=Number(commands[0]?.result),ttl=Number(commands[2]?.result);
    if(!Number.isFinite(count))throw new Error('invalid rate limit response');
    if(count>max){res.setHeader('Retry-After',String(Number.isFinite(ttl)&&ttl>0?ttl:windowSeconds));res.status(429).json({error:'You have reached the AI request limit. Try again shortly.'});return false;}
    return true;
  } catch(error){console.error('[pod-wave ai protection]',error?.message);res.status(503).json({error:'AI is unavailable because request protection could not be verified.'});return false;}
}

export async function groqChat(messages,{apiKey,temperature=0.2,maxTokens=1200,json=false,timeoutMs=30000}={}) {
  const key=typeof apiKey==='string'?apiKey.trim():'';
  if(!key||key.length>512)throw Object.assign(new Error('Connect your Groq API key in Settings to use AI features.'),{statusCode:401});
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),timeoutMs);
  try {
    const response=await fetch('https://api.groq.com/openai/v1/chat/completions',{method:'POST',signal:controller.signal,headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify({model:process.env.GROQ_MODEL||'openai/gpt-oss-20b',messages,temperature,max_completion_tokens:maxTokens,...(json?{response_format:{type:'json_object'}}:{})})});
    const data=await response.json().catch(()=>({}));
    if(!response.ok)throw Object.assign(new Error(response.status===429?'Groq is busy or its rate limit has been reached.':'Groq could not complete this request. Check the model and account quota.'),{statusCode:response.status===429?429:502});
    const content=data.choices?.[0]?.message?.content;
    if(typeof content!=='string'||!content.trim())throw new Error('Groq returned an empty response.');
    return content;
  } catch(error){if(error?.name==='AbortError')throw Object.assign(new Error('The Groq request timed out.'),{statusCode:504});throw error;}
  finally{clearTimeout(timer);}
}
