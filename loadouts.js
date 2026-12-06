'use strict';
// Shared by Android, the downloadable HTML and the hosted app.
window.Loadouts=(()=>{
 const KEY='plakoro-loadouts-v2',blank=(parent=null)=>({pokemon:null,moves:[],hp:null,edition:'OG',parent});
 const blankDie=()=>({a:'',b:'',s1:'',s2:'',d1:'',d2:''});
 const bounded=(n,max)=>Math.min(max,Math.max(0,Math.floor(Number(n)||0)));
 function normalizeStages(x={}){const stages=(Array.isArray(x.stages)?x.stages:[]).slice(0,256).map((t,j)=>({pokemon:typeof t?.pokemon==='string'?t.pokemon:null,moves:[...new Set((Array.isArray(t?.moves)?t.moves:[]).filter(m=>typeof m==='string'))].slice(0,4),hp:Number.isFinite(t?.hp)?Math.max(0,t.hp):null,edition:'OG',parent:j===0?null:Number.isInteger(t?.parent)&&t.parent>=0&&t.parent<j?t.parent:0}));return {stages:stages.length?stages:[blank()],stage:bounded(x.stage,Math.max(0,stages.length-1))};}
 function normalizeLeague(x={}){const mode=x.mode==='doubles'?'doubles':'singles',limit=mode==='doubles'?4:3,indices=a=>[...new Set((Array.isArray(a)?a:[]).filter(i=>Number.isInteger(i)&&i>=0&&i<6))];const selected=indices(x.selected).slice(0,limit);return {mode,member:bounded(x.member,5),phase:['party','choose','moves','battle'].includes(x.phase)?x.phase:'party',onlyOwned:x.onlyOwned!==false,selected,active:indices(x.active).filter(i=>selected.includes(i)).slice(0,mode==='doubles'?2:1),party:Array.from({length:6},(_,i)=>{const p=x.party?.[i]||{};return {...normalizeStages(p),dice:Array.from({length:3},(_,j)=>Object.fromEntries(Object.keys(blankDie()).map(k=>[k,typeof p.dice?.[j]?.[k]==='string'?p.dice[j][k]:''])))};})};}
 let state={version:2,active:0,chronicle:false,slots:Array.from({length:30},()=>({...normalizeStages(),format:'single',league:null}))},storage=true;
 try{const s=JSON.parse(localStorage.getItem(KEY));if(s?.version===2&&Array.isArray(s.slots)){state.active=bounded(s.active,29);state.chronicle=!!s.chronicle;state.slots=state.slots.map((v,i)=>{const x=s.slots[i];return x?{...normalizeStages(x),format:x.format==='league'?'league':'single',league:x.league?normalizeLeague(x.league):x.format==='league'?normalizeLeague():null}:v;});}else{const old=JSON.parse(localStorage.getItem('plakoro-loadout-v1'));if(old?.pokemon)state.slots[0].stages[0]={...blank(),pokemon:old.pokemon,moves:[...new Set(old.moves||[])].slice(0,4)};}}catch(e){storage=false;}
 const savedSlot=()=>state.slots[state.active],isLeague=()=>savedSlot().format==='league';
 const slot=()=>isLeague()?savedSlot().league.party[savedSlot().league.member]:savedSlot(),current=()=>slot().stages[slot().stage];
 function save(){try{localStorage.setItem(KEY,JSON.stringify(state));storage=true;}catch(e){storage=false;}return storage;}
 function select(i){if(!Number.isInteger(i)||i<0||i>29)throw Error('Choose a loadout slot.');state.active=i;save();return current();}
 function setFormat(format){if(!['single','league'].includes(format))throw Error('Choose a format.');const s=savedSlot();if(format==='league'&&!s.league){s.league=normalizeLeague({party:[s],onlyOwned:window.EnecoroCollection?.state.onlyOwned});}s.format=format;save();return current();}
 // HP follows the currently played Pokémon across evolution/devolution. Older
 // saves may have no tracked HP yet, so carry the outgoing card's displayed HP.
 function stage(i,baseHp,all){if(!Number.isInteger(i)||i<0||i>=slot().stages.length)throw Error('Choose a loadout stage.');if(i&&!requirements(all).indices.includes(i))throw Error('Select Evolve on the preceding Pokémon to unlock this stage.');const value=Number.isFinite(current().hp)?current().hp:Number.isFinite(baseHp)?Math.max(0,baseHp):null;slot().stage=i;current().hp=value;save();return current();}
 function replace(value,all){assertAllowed(all.find(p=>p.id===value.pokemon),all);const parent=current().parent,hp=slot().stage===0?value.hp:current().hp;slot().stages[slot().stage]={...blank(parent),...value,hp,parent};if(slot().stage===0)slot().stages=slot().stages.slice(0,1);save();return current();}
 function hp(delta,max){const x=current();x.hp=Math.max(0,Math.min(9999,(Number.isFinite(x.hp)?x.hp:Number(max)||0)+delta));save();return x.hp;}
 function species(p){return (p.species||p.name||'').toLowerCase().trim().replace(/^(?:(?:dx|strong|legendary|surfing)\s+)+/,'').trim();}
 function surfing(p){return p.form==='surfing'||/^(?:(?:dx|strong|legendary)\s+)*surfing\s+pikachu$/i.test(String(p.name||'').trim());}
 function movesFor(p,all,edition='OG',chronicle=false){const family=species(p),seen=new Set(),out=[];for(const owner of all){if(species(owner)!==family)continue;for(const move of owner.ownMoves||owner.moves||[]){const m=ChronicleOG.card(move);if(!m)continue;if((m.year||owner.year)===1997&&!chronicle)continue;
 // A card's printed owner takes priority over the folder or Pokémon that carries it.
 const declaredOwner=String(m.owner||'').trim();
 const exclusive=m.surfingOnly===true||(declaredOwner?surfing({name:declaredOwner,form:m.form}):m.surfingOnly!==false&&surfing(owner));if(exclusive&&!surfing(p))continue;
 if(!seen.has(m.id)){seen.add(m.id);out.push(m);}}}return out;}
 let originalsSaved=false;
 function useOriginals(){
  let changed=!originalsSaved;
  for(const saved of state.slots)for(const group of [saved,...(saved.league?.party||[])])for(const stage of group.stages){
   const pokemon=ChronicleOG.originalId(stage.pokemon),moves=[...new Set(stage.moves.map(ChronicleOG.originalId))];
   if(stage.edition!=='OG'||pokemon!==stage.pokemon||JSON.stringify(moves)!==JSON.stringify(stage.moves)){stage.pokemon=pokemon;stage.moves=moves;stage.edition='OG';changed=true;}
  }
  if(changed){save();originalsSaved=true;}
 }
 const isEvolve=m=>m?.action==='evolve'||/^(?:evolve|evolution chance)(?:[!\s]|$)/i.test(m?.name||'');
 const isDevolve=m=>m?.action==='devolve'||/^devolve(?:\s|$)/i.test(m?.name||'');
 function selected(index,all,s=slot()){const t=s.stages[index],p=all.find(p=>p.id===t?.pokemon);return p?movesFor(p,all,t.edition,true).filter(m=>t.moves.includes(m.id)):[];}
 // Follow the Plakoro cards, not the wider Pokémon evolution tree: Gengar,
 // Metagross, etc. remain starters unless an Evolve card names them as a target.
 function cardTargets(p,moves){
  const out=[...(p.evolvesTo||[])];
  for(const m of moves.filter(isEvolve)){
   out.push(...(m.evolutionTargets||[]));
   // Older cached imports may lack targets. The current Ivysaur OG card also
   // spells "evolves" as "evovles"; accept that spelling without changing art.
   const text=m.effect||m.battle?.fields?.move_text_0||'';
   const match=/\b(?:evolves?|evovles?)\s+(?:it\s+|this pok[eé]mon\s+)?into\s+(.+?)(?:[.!?;\n]|$)/i.exec(text);
   if(match)out.push(...match[1].split(/,|\bor\b|\band\b/i));
  }
  return [...new Set(out.filter(t=>typeof t==='string').map(t=>t.trim().toLowerCase()).filter(t=>t&&!/^its?\s+(?:maximum\s+)?hp\b/i.test(t)))];
 }
 function matches(p,targets,all){return targets.some(t=>t===p.id.toLowerCase()||species(all.find(c=>c.id.toLowerCase()===t)||{name:t})===species(p));}
 const evolutionGraphs=new WeakMap();
 function predecessors(p,all){
  let graph=evolutionGraphs.get(all);
  if(!graph){graph=[];for(const owner of all){const targets=cardTargets(owner,owner.ownMoves||owner.moves||[]);if(targets.length)graph.push({owner,targets});}evolutionGraphs.set(all,graph);}
  return [...new Set(graph.filter(x=>matches(p,x.targets,all)).map(x=>species(x.owner)))];
 }
 function targets(index,all,s=slot()){const t=s.stages[index],p=all.find(p=>p.id===t?.pokemon),moves=selected(index,all,s).filter(isEvolve);return p&&moves.length?cardTargets(p,moves):[];}
 // Validate the entire parent chain, including when opening an older save.
 function fits(p,all,index,s){
  if(!p)return false;if(index===0)return !predecessors(p,all).length;
  const parent=s.stages[index]?.parent;
  if(!Number.isInteger(parent)||parent<0||parent>=index)return false;
  const previous=all.find(c=>c.id===s.stages[parent]?.pokemon);
  return fits(previous,all,parent,s)&&matches(p,targets(parent,all,s),all);
 }
 function allows(p,all,index=slot().stage,s=slot()){return fits(p,all,index,s)&&(index===0||requirements(all,s).indices.includes(index));}
 function selectionReason(p,all,index=slot().stage,s=slot()){
  if(!p)return 'Choose an available Pokémon.';
  if(index===0){const names=predecessors(p,all).map(name=>all.find(c=>species(c)===name)?.species||all.find(c=>species(c)===name)?.name||name);if(names.length)return p.name+' requires Evolve on '+names.join(' or ')+'. Choose the preceding Pokémon first, then select Evolve and set up its evolution loadout.';}
  return 'Select Evolve on the preceding Pokémon, then choose the evolution named on that card.';
 }
 function assertAllowed(p,all,index=slot().stage,s=slot()){if(!allows(p,all,index,s))throw Error(selectionReason(p,all,index,s));}
 function requirements(all,s=slot()){
  const indices=[],children={};let changed=false,devo=false;
  function visit(index){
   indices.push(index);const p=all.find(p=>p.id===s.stages[index]?.pokemon);if(!fits(p,all,index,s)||!selected(index,all,s).some(isEvolve))return;
   const existing=s.stages.map((t,i)=>({t,i})).filter(x=>x.i>index&&x.t.parent===index).map(x=>x.i);
   const branching=existing.some(i=>fits(all.find(p=>p.id===s.stages[i].pokemon),all,i,s)&&selected(i,all,s).some(isDevolve));devo||=branching;
   const count=branching?3:1;
   while(existing.length<count&&s.stages.length<256){existing.push(s.stages.length);s.stages.push(blank(index));changed=true;}
   children[index]=existing.slice(0,count);for(const child of children[index])visit(child);
  }
  visit(0);if(changed)save();
  return {evo:indices.length>1,devo,count:indices.length,indices,children};
 }
 return {state,blank,blankDie,normalizeLeague,savedSlot,isLeague,setFormat,slot,current,save,select,stage,replace,hp,species,surfing,movesFor,useOriginals,isEvolve,isDevolve,selected,targets,predecessors,allows,selectionReason,assertAllowed,requirements,storage:()=>storage};
})();
