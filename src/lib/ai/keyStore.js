import { vaultGet, vaultPut, vaultDelete } from '../db/vault.js';

const KEY_RECORD='groqApiKeyCipher';
const CRYPTO_RECORD='groqApiCryptoKey';

function bytesToBase64(bytes){
  let binary='';
  for(const byte of bytes)binary+=String.fromCharCode(byte);
  return btoa(binary);
}
function base64ToBytes(value){
  const binary=atob(value);
  return Uint8Array.from(binary,char=>char.charCodeAt(0));
}
async function getCryptoKey(create=false){
  let record=await vaultGet('settings',CRYPTO_RECORD);
  if(record?.value)return record.value;
  if(!create)return null;
  const key=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);
  await vaultPut('settings',{key:CRYPTO_RECORD,value:key});
  return key;
}

export async function saveGroqApiKey(value){
  const apiKey=String(value||'').trim();
  if(!apiKey||apiKey.length>512)throw new Error('Enter a valid Groq API key.');
  if(!globalThis.crypto?.subtle)throw new Error('This browser does not support secure local key storage. Update your browser and use HTTPS.');
  const key=await getCryptoKey(true);
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const encrypted=await crypto.subtle.encrypt({name:'AES-GCM',iv},key,new TextEncoder().encode(apiKey));
  await vaultPut('settings',{key:KEY_RECORD,value:{iv:bytesToBase64(iv),ciphertext:bytesToBase64(new Uint8Array(encrypted))}});
}

export async function getGroqApiKey(){
  const [record,key]=await Promise.all([vaultGet('settings',KEY_RECORD),getCryptoKey(false)]);
  if(!record?.value?.iv||!record.value.ciphertext||!key)return '';
  try{
    const decrypted=await crypto.subtle.decrypt({name:'AES-GCM',iv:base64ToBytes(record.value.iv)},key,base64ToBytes(record.value.ciphertext));
    return new TextDecoder().decode(decrypted);
  }catch{return '';}
}

export async function hasGroqApiKey(){
  const record=await vaultGet('settings',KEY_RECORD);
  return Boolean(record?.value?.ciphertext);
}

export async function removeGroqApiKey(){
  await Promise.all([vaultDelete('settings',KEY_RECORD),vaultDelete('settings',CRYPTO_RECORD)]);
}
