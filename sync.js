'use strict';
// Data updates only: never execute code from the upstream database.
window.PlakoroSync = (()=>{
 const API='https://api.github.com/repos/Jollto/PlakoroDB',RAW='https://raw.githubusercontent.com/Jollto/PlakoroDB/';
 function rows(s){const out={};for(const line of s.split('\n')){const m=/^\|\s*([^|]+?)\s*\|\s*([^|]*?)\s*\|/.exec(line);if(m&&!m[1].trim().startsWith('-'))out[m[1].trim()]=m[2].trim();}return out;}
 function slug(s){return s.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');}
 function unique(items,key){return new Set(items.map(x=>x[key])).size===items.length;}
 function setName(code){return code.startsWith('ST')?'Starter Set':code.startsWith('PR')?'Promo':/^EB[CW](\d+)/.test(code)?'Exploration Box '+Number(/^EB[CW](\d+)/.exec(code)[1]):/^ES[CW](\d+)/.test(code)?'Evolution Set '+Number(/^ES[CW](\d+)/.exec(code)[1]):'PlakoroDB';}
 function parseCharacters(text,tree,pending){return text.split(/^### /m).slice(1).map(block=>{
  const r=rows(block);if(!r.Code)return null;
  // PlakoroDB now groups character PNGs under ST, EB01, EB02, etc.
  // Match the card's exact code within the English character image subtree.
  const candidates=tree.filter(f=>f.path.startsWith('database/cards/characards/')&&f.path.split('/').pop().startsWith(r.Code+'_')&&f.path.endsWith('.png'));
  if(!candidates.length&&pending){pending.push({kind:'pokemon',id:r.Name?slug(r.Name):r.Code,code:r.Code,name:r.Name||r.Code});return null;}
  if(candidates.length!==1||!r.Name||!r.HP||!Number.isFinite(Number(r.HP))||Number(r.HP)<=0)throw Error('Character data is incomplete or ambiguous: '+r.Code);
  const image=candidates[0];return {id:slug(r.Name),name:r.Name,code:r.Code,type:r.Type||'',weakness:r.Weakness||'',hp:Number(r.HP),image:image.path,imageSha:image.sha,set:setName(r.Code),moves:[]};
 }).filter(Boolean);}
 function parseMoves(text,p,tree,pending){return text.split(/^#### /m).slice(1).map(block=>{
  const r=rows(block);if(!r.Code)return null;
  const candidates=tree.filter(f=>f.path.startsWith('database/cards/wazacards/')&&f.path.endsWith('/'+r.Code+'.png'));
  if(!candidates.length&&pending){pending.push({kind:'move',id:r.Code,code:r.Code,name:r.Name||r.Code,owner:p.id});return null;}
  const [owner,...evolutions]=String(r['Pokémon']||'').split(/\s*(?:→|->)\s*/);
  if(candidates.length!==1||!r.Name||owner!==p.name)throw Error('Move data is incomplete or ambiguous: '+r.Code);
  const image=candidates[0];return {id:r.Code,name:r.Name,owner,species:owner,year:2026,japanese:r.Japanese||'',type:r.Type||'',energy:r.Energy||'',damage:r.Damage||'',effect:r.Effect||'',orientations:Object.fromEntries(['Standing','Handstand','Back','Down','Sideways'].filter(k=>r[k]).map(k=>[k,r[k]])),image:image.path,imageSha:image.sha,set:setName(r.Code),...(evolutions.length?{action:'evolve',evolutionTargets:evolutions.map(s=>s.toLowerCase())}:{})};
 }).filter(Boolean);}
 function parseMoveCatalogue(texts,pokemon,tree,pending){
  const owners=new Map(pokemon.map(p=>[p.name,p])),standalone=[];
  for(const text of texts)for(const block of text.split(/^#### /m).slice(1)){
   const r=rows(block);if(!r.Code)continue;const owner=String(r['Pokémon']||'').split(/\s*(?:→|->)\s*/)[0];
   const p=owners.get(owner)||{id:slug(owner),name:owner},moves=parseMoves('#### '+block,p,tree,pending);
   if(owners.has(owner))p.moves.push(...moves);else standalone.push(...moves);
  }
  return standalone;
 }
 function keepPending(next,previous,pending){
  // Text may be published before its PNG. Preserve an existing complete card
  // in that case, and let other ready updates through; never create fake art.
  const old=new Map((previous.pokemon||[]).map(p=>[p.id,p])),missing=new Set(pending.filter(x=>x.kind==='move').map(x=>x.id));
  const pokemon=next.pokemon.map(p=>{const ids=new Set(p.moves.map(m=>m.id)),merged={...p,moves:[...p.moves,...(old.get(p.id)?.moves||[]).filter(m=>missing.has(m.id)&&!ids.has(m.id))]};return merged.moves.length<4&&pending.some(x=>x.owner===p.id)?old.get(p.id)||null:merged;}).filter(Boolean);
  for(const item of pending.filter(x=>x.kind==='pokemon'))if(old.has(item.id)&&!pokemon.some(p=>p.id===item.id))pokemon.push({...old.get(item.id),moves:[...old.get(item.id).moves]});
  const standalone=[];
  for(const move of next.moves||[]){const owner=pokemon.find(p=>p.name===move.owner);if(owner)owner.moves=[...owner.moves.filter(m=>m.id!==move.id),move];else standalone.push(move);}
  const used=new Set([...pokemon.flatMap(p=>p.moves),...standalone].map(m=>m.id));
  for(const move of previous.moves||[])if(missing.has(move.id)&&!used.has(move.id)){const owner=pokemon.find(p=>p.name===move.owner);if(owner)owner.moves.push(move);else standalone.push(move);used.add(move.id);}
  return {...next,pokemon,moves:standalone,sourceComplete:pending.length===0,warnings:pending.map(x=>'Pending '+x.code+' ('+x.name+'): original PNG not uploaded yet.')};
 }
 function validate(d){if(!d||!Array.isArray(d.pokemon)||!d.pokemon.length||!/^[a-f0-9]{40}$/.test(d.revision)||!unique(d.pokemon,'id'))throw Error('Invalid database');for(const p of d.pokemon){if(!p.id||!p.name||!p.image||!Array.isArray(p.moves)||p.moves.length<4||!unique(p.moves,'id')||p.moves.some(m=>!m.id||!m.name||!m.image))throw Error('Incomplete Pokémon cards');}if(d.moves!==undefined&&(!Array.isArray(d.moves)||!unique(d.moves,'id')||d.moves.some(m=>!m.id||!m.name||!m.image||!m.owner)))throw Error('Incomplete standalone move cards');return d;}
 async function request(url,kind='json'){const ctrl=new AbortController(),timeout=setTimeout(()=>ctrl.abort(),30000);try{const r=await fetch(url,{signal:ctrl.signal,cache:'no-store',credentials:'omit'});if(!r.ok)throw Error(r.status===403||r.status===429?'GitHub is limiting update checks. Try again later.':'Could not download the complete database.');return await r[kind]();}finally{clearTimeout(timeout);}}
 async function pool(items,fn){let cursor=0;await Promise.all(Array.from({length:Math.min(4,items.length)},async()=>{while(cursor<items.length){const i=cursor++;await fn(items[i],i);}}));}
 const readImage=blob=>new Promise((resolve,reject)=>{if(!blob.size||!/^image\//.test(blob.type))return reject(Error('Invalid card image'));const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(Error('Card image could not be saved'));reader.readAsDataURL(blob);});
 async function download(current,status){if(window.PublishedCards?.enabled){try{const published=await PublishedCards.download('plakoro',current,status);return published?validate(published):null;}catch(e){status('Checking the original card database…');}}const commits=await request(API+'/commits?per_page=1');const head=commits[0];if(!head||!/^[a-f0-9]{40}$/.test(head.sha))throw Error('No valid database revision');if(head.sha===current.revision)return null;const result=await request(API+'/git/trees/'+head.sha+'?recursive=1');if(result.truncated||!Array.isArray(result.tree))throw Error('Database listing incomplete');const tree=result.tree.filter(f=>f.type==='blob');const raw=path=>RAW+head.sha+'/'+path.split('/').map(encodeURIComponent).join('/');
  status('Downloading Pokémon and move updates…');const pending=[],chars=await request(raw('database/text/characards.md'),'text');const mons=parseCharacters(chars,tree,pending);if(!mons.length||!unique(mons,'id'))throw Error('No valid Pokémon found');
  const moveFiles=tree.filter(f=>/^database\/text\/wazacards\/.*\.md$/.test(f.path));const texts=[];await pool(moveFiles,async f=>texts.push(await request(raw(f.path),'text')));
  const moves=parseMoveCatalogue(texts,mons,tree,pending);
  const d={source:current.source,revision:head.sha,sourceUpdatedAt:head.commit?.committer?.date,snapshotDate:head.commit?.committer?.date?.slice(0,10)||new Date().toISOString().slice(0,10),pokemon:mons,moves};validate(keepPending(d,current,pending));
  const playseat='extras/playseat/1P Playseat.png',event='extras/Plakoro Event Floor rules.md';if(tree.some(f=>f.path===playseat)&&tree.some(f=>f.path===event)){d.rules={basic:{image:await readImage(await request(raw(playseat),'blob'))},event:{text:await request(raw(event),'text')}};}
  const used=new Set([...mons.flatMap(p=>p.moves),...moves].map(m=>m.image));const sourceMoves=tree.filter(f=>/^database\/cards\/wazacards\/.*\.png$/.test(f.path));if(sourceMoves.some(f=>!used.has(f.path)))throw Error('Some cards are not mapped yet. Keeping the previous database.');
  const previous=new Map([...current.pokemon.flatMap(p=>[p,...p.moves]),...(current.moves||[])].filter(c=>c.imageSha&&c.image.startsWith('data:image/')).map(c=>[c.imageSha,c.image]));const cards=[...mons.flatMap(p=>[p,...p.moves]),...moves];let done=0;
  await pool(cards,async c=>{c.image=previous.get(c.imageSha)||await readImage(await request(raw(c.image),'blob'));done++;status(`Downloading cards: ${done}/${cards.length}`);});return validate(keepPending(d,current,pending));
 }
 const offline=CardCache.create('plakoro-database-v1',2);
 async function cached(){const d=await offline.load();return d?validate(d):null;}
 async function save(d){await offline.save(validate(d));try{await offline.prune();}catch(e){}}
 return {parseCharacters,parseMoves,parseMoveCatalogue,keepPending,validate,download,cached,save};
})();
