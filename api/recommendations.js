import { cleanText, enforceAiRateLimit, groqChat } from '../src/lib/server/ai.js';

export default async function handler(req,res){
 res.setHeader('Cache-Control','no-store');
 if(req.method!=='POST'){res.setHeader('Allow','POST');return res.status(405).json({error:'Method not allowed'});}
 const apiKey=String(req.headers['x-groq-api-key']||'').trim();
 if(!apiKey||apiKey.length>512)return res.status(401).json({error:'Connect your Groq API key in Settings to use AI recommendations.'});
 let body=req.body;if(typeof body==='string'){try{body=JSON.parse(body);}catch{body=null;}}
 if(!body||typeof body!=='object'||Array.isArray(body))return res.status(400).json({error:'Invalid recommendation request.'});
 const history=Array.isArray(body.listeningHistory)?body.listeningHistory.slice(0,12).map(x=>cleanText(x,100)): [];
 const interests=Array.isArray(body.interests)?body.interests.slice(0,20).map(x=>cleanText(x,80)): [];
 const candidates=(Array.isArray(body.candidates)?body.candidates:[]).slice(0,30).map((x,i)=>({id:String(x.id||'p'+i).slice(0,20),title:cleanText(x.title,180),author:cleanText(x.author,120),genre:cleanText(x.genre,100)})).filter(x=>x.title);
 if(!candidates.length)return res.status(400).json({error:'No real podcast candidates were supplied.'});
 if(!await enforceAiRateLimit(req,res,'recommendations',3,60))return;
 try{
  const raw=await groqChat([
   {role:'system',content:'Recommend only from the supplied real podcast candidate list. Use listening history and interests as weak preference signals. Never invent shows, IDs, availability, or claims. Do not recommend a show already present in listening history if there are alternatives. Return JSON exactly: picks (array of objects with id and reason). Select at most 4, only IDs present in candidates. Explain the match briefly and avoid claiming you know episode contents.'},
   {role:'user',content:JSON.stringify({listeningHistory:history,interests,candidates})},
  ],{apiKey,json:true,maxTokens:700,temperature:0.2});
  const start=raw.indexOf('{'),end=raw.lastIndexOf('}');
  if(start<0||end<start)throw new Error('Invalid recommendation response.');
  const parsed=JSON.parse(raw.slice(start,end+1));
  const byId=new Map(candidates.map(x=>[x.id,x]));
  const picks=(Array.isArray(parsed.picks)?parsed.picks:[]).slice(0,4).map(p=>({id:String(p.id||''),reason:cleanText(p.reason,220)})).filter(p=>byId.has(p.id)&&p.reason);
  return res.status(200).json({picks,source:'groq-ranked-real-trending-catalog'});
 }catch(error){console.error('[pod-wave recommendations]',error?.message||'unknown error');return res.status(error?.statusCode||502).json({error:error?.message||'Could not prepare recommendations.'});}
}
