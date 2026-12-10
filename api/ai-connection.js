import { enforceAiRateLimit } from '../src/lib/server/ai.js';

export default async function handler(req,res){
  res.setHeader('Cache-Control','no-store');
  res.setHeader('X-Content-Type-Options','nosniff');
  if(req.method!=='POST'){res.setHeader('Allow','POST');return res.status(405).json({error:'Method not allowed'});}
  const apiKey=String(req.headers['x-groq-api-key']||'').trim();
  if(!apiKey||apiKey.length>512)return res.status(400).json({error:'Enter a Groq API key to test the connection.'});
  if(!await enforceAiRateLimit(req,res,'ai-connection',6,60))return;
  try{
    const response=await fetch('https://api.groq.com/openai/v1/models',{headers:{Authorization:'Bearer '+apiKey},signal:AbortSignal.timeout(12000)});
    if(response.status===401||response.status===403)return res.status(401).json({error:'Groq rejected this key. Check that it is correct and active.'});
    if(!response.ok)return res.status(502).json({error:'Groq could not verify the key right now. Try again shortly.'});
    const data=await response.json().catch(()=>({}));
    return res.status(200).json({ok:true,provider:'groq',availableModels:Array.isArray(data.data)?data.data.length:0});
  }catch(error){
    console.error('[pod-wave ai connection]',error?.name==='AbortError'?'timeout':'upstream unavailable');
    return res.status(502).json({error:'Could not reach Groq to test this key. Try again shortly.'});
  }
}
