<script>
  import { vaultGetAll, vaultPut } from '../db/vault.js';
  let status=$state('');
  let busy=$state(false);
  let fileInput;

  async function exportBackup(){
    busy=true;status='';
    try{
      const [subscriptions,episodes,settings,studio]=await Promise.all([
        vaultGetAll('subscriptions'),vaultGetAll('episodes'),vaultGetAll('settings'),vaultGetAll('studio'),
      ]);
      const safeSettings=settings.filter(item=>!['groqApiKeyCipher','groqApiCryptoKey'].includes(item.key));
      const backup={format:'pod-wave-library',version:1,exportedAt:new Date().toISOString(),subscriptions,episodes,settings:safeSettings,studio};
      const blob=new Blob([JSON.stringify(backup,null,2)],{type:'application/json'});
      const url=URL.createObjectURL(blob),anchor=document.createElement('a');
      anchor.href=url;anchor.download='pod-wave-listening-backup.json';anchor.click();
      URL.revokeObjectURL(url);status='Your listening data backup was exported. Offline audio files are not included.';
    }catch(error){status=error.message||'Could not export your backup.';}
    finally{busy=false;}
  }

  async function importBackup(event){
    const file=event.currentTarget.files?.[0];
    if(!file)return;
    busy=true;status='';
    try{
      if(file.size>10*1024*1024)throw new Error('Backup file must be 10 MB or smaller.');
      const data=JSON.parse(await file.text());
      if(data.format!=='pod-wave-library'||data.version!==1)throw new Error('This is not a supported POD-WAVE backup.');
      const limits={subscriptions:500,episodes:10000,settings:500,studio:5000};
      for(const store of Object.keys(limits)){
        const rows=data[store];
        if(!Array.isArray(rows)||rows.length>limits[store])throw new Error('Backup structure is invalid or too large.');
      }
      for(const item of data.subscriptions){if(typeof item?.id!=='string'||!item.id)continue;await vaultPut('subscriptions',item);}
      for(const item of data.episodes){if(typeof item?.id!=='string'||!item.id)continue;await vaultPut('episodes',item);}
      for(const item of data.settings){if(typeof item?.key!=='string'||!item.key||['groqApiKeyCipher','groqApiCryptoKey'].includes(item.key))continue;await vaultPut('settings',item);}
      for(const item of data.studio){if(typeof item?.id!=='string'||!item.id)continue;await vaultPut('studio',item);}
      status='Backup imported. Reload POD-WAVE to refresh your library. Existing records with matching IDs were updated.';
    }catch(error){status=error.message||'Could not import this backup.';}
    finally{busy=false;if(fileInput)fileInput.value='';}
  }
</script>

<section class="backup-panel">
  <div><strong>Library backup</strong><p>Move your subscriptions, listening progress and saved AI notes between devices. Offline audio is excluded.</p></div>
  <div class="backup-actions">
    <button onclick={exportBackup} disabled={busy}>Export backup</button>
    <button onclick={()=>fileInput?.click()} disabled={busy}>Import backup</button>
    <input bind:this={fileInput} type="file" accept="application/json,.json" onchange={importBackup} hidden />
  </div>
  {#if status}<p class="backup-status" role="status">{status}</p>{/if}
</section>

<style>
  .backup-panel{display:flex;align-items:center;justify-content:space-between;gap:14px;flex-wrap:wrap;padding:15px;border:1px solid var(--border);border-radius:15px;background:var(--surface)}
  .backup-panel strong{font-size:12px}.backup-panel p{max-width:540px;margin:5px 0 0;color:var(--text-muted);font-size:10px;line-height:1.55}
  .backup-actions{display:flex;gap:7px;flex-wrap:wrap}.backup-actions button{border:1px solid var(--border);border-radius:9px;padding:8px 10px;background:var(--surface-strong);color:var(--text);font-size:10px;font-weight:750;cursor:pointer}.backup-actions button:first-child{background:var(--accent);color:#06201d;border-color:transparent}.backup-actions button:disabled{opacity:.5}
  .backup-status{flex-basis:100%;margin:0!important;color:var(--accent)!important}
</style>
