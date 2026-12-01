import test from 'node:test';
import assert from 'node:assert/strict';
import {cardIdentity,scanCatalogue} from './catalogue.mjs';
const png=Uint8Array.from([137,80,78,71,13,10,26,10]);
const path=['1997','Evolution Set 1','OGs'];
function fixture(pairs){
 const files=[],data=new Map();let n=0;
 for(const {name,kind='Moves',fields,modified=2,product='Evolution Set 1',editorKind=kind,edition='OGs'} of pairs){
  const image={id:'image'+n,name:name+'.png',path:['1997',product,edition,kind],modified};
  const editor={id:'editor'+n++,name:name+'.koro',path:['1997',product,edition,editorKind],modified};
  files.push(image,editor);data.set(image.id,png);data.set(editor.id,new TextEncoder().encode(JSON.stringify(fields)));
 }
 return {files,data};
}
async function scan(pairs,change=()=>{}){
 const {files,data}=fixture(pairs);change(files);
 return scanCatalogue({read:async f=>data.get(f.id)},async()=>{},()=>{},{files,folders:[]});
}
test('named and legacy filenames retain complete subgroup identities',()=>{
 const old=cardIdentity({name:'OGW01-1-01.png',path:[...path,'Moves']});
 assert.equal(old.id,'OGW01-1-01');assert.equal(old.editor,'ogw01-1-01.koro');
 const named=cardIdentity({name:'OG_01-2-00_Pikachu_120000_Volts.png',path:[...path,'Moves']});
 assert.equal(named.id,'OG_01-2-00_Pikachu_120000_Volts');assert.equal(named.series,'01');assert.equal(named.kind,'move');
 assert.equal(cardIdentity({name:'OG_49-00_Charmeleon_Charmeleon.png',path:[...path,'Pokémon']}).kind,'pokemon');
 assert.equal(cardIdentity({name:'OG_49-00_Charmeleon_Charmeleon.png',path:[...path,'Unknown']}),null);
});
test('new character PNG replaces an older export without changing saved Pokemon IDs',async()=>{
 const pairs=[{name:'OG_49-00_Charmeleon_Charmeleon',kind:'Pokemon',fields:{mon_name:'Charmeleon',hp:'14 '},modified:20},{name:'OGC49-001',kind:'Pokemon',fields:{mon_name:'Charmeleon',hp:'12 '},modified:10}];
 for(const input of [pairs,[...pairs].reverse()]){
  const result=await scan(input);assert.equal(result.warnings.length,0);assert.equal(result.pokemon.length,1);
  assert.equal(result.pokemon[0].id,'1997-charmeleon-49');assert.equal(result.pokemon[0].hp,140);assert.equal(result.pokemon[0].code,'OG_49-00');
 }
});
test('named moves use their exact editor and the printed owner, including Surfing exclusivity',async()=>{
 const result=await scan([
  {name:'OG_18-05_Surfing_Pikachu_Surf',fields:{mon_name:'Surfing Pikachu',move_name:'Surf',water_energy:2},editorKind:'Editor files'},
  {name:'OG_18-01_Pikachu_Lightning_Strike',fields:{mon_name:'Pikachu',move_name:'Lightning Strike'}},
  {name:'OG_08-2-00_Mewtwo_DX_Sharp_Claw',fields:{mon_name:'Mewtwo (DX)',move_name:'Sharp Claw'}},
  {name:'OG_08-2-00_Mewtwo_Sharp_Claw',fields:{mon_name:'Mewtwo',move_name:'Sharp Claw'}}
 ]);
 assert.equal(result.warnings.length,0);assert.equal(new Set(result.moves.map(m=>m.id)).size,4);
 assert.equal(result.moves.find(m=>m.name==='Surf').surfingOnly,true);
 assert.equal(result.moves.find(m=>m.name==='Lightning Strike').surfingOnly,false);
 assert(result.moves.filter(m=>m.name==='Sharp Claw').every(m=>m.species==='Mewtwo'));
});
test('new Evolve wording identifies Charizard, branching Eevee and devolution targets',async()=>{
 const result=await scan([
  {name:'OG_49-10_Charmeleon_Evolve',fields:{mon_name:'Charmeleon',move_name:'Evolve',move_text_0:'Evolve Charmeleon into Charizard. Set its maximum HP to 160 and heal 20 damage.'}},
  {name:'OG_52-03_Eevee_Evolve',fields:{mon_name:'Eevee',move_name:'Evolve',move_text_0:'Evolve Eevee into Flareon, Jolteon or Vaporeon.'}},
  {name:'OG_52-23_Vaporeon_Devolve',fields:{mon_name:'Vaporeon',move_name:'Devolve',move_text_0:'Devolve Vaporeon into Eevee.'}}
 ]);
 assert.deepEqual(result.moves.find(m=>m.owner==='Charmeleon').evolutionTargets,['charizard']);
 assert.deepEqual(result.moves.find(m=>m.owner==='Eevee').evolutionTargets,['flareon','jolteon','vaporeon']);
 assert.deepEqual(result.moves.find(m=>m.owner==='Vaporeon').devolutionTargets,['eevee']);
});
test('an editor from another product cannot silently supply a named card',async()=>{
 const result=await scan([{name:'OG_49-10_Charmeleon_Evolve',fields:{mon_name:'Charmeleon',move_name:'Evolve'}}],files=>{files.find(f=>f.name.endsWith('.koro')).path[1]='Different product';});
 assert.equal(result.moves.length,0);assert.equal(result.complete,false);assert.match(result.warnings[0],/Missing matching/);
});
test('RE exports stay excluded and missing original PNGs are not synthesized',async()=>{
 const result=await scan([{name:'RE_49-10_Charmeleon_Evolve',edition:'REs',fields:{mon_name:'Charmeleon',move_name:'Evolve'}},{name:'OG_49-10_Charmeleon_Evolve',fields:{mon_name:'Charmeleon',move_name:'Evolve'}}],files=>{files.splice(files.findIndex(f=>f.name==='OG_49-10_Charmeleon_Evolve.png'),1);});
 assert.equal(result.pokemon.length,0);assert.equal(result.moves.length,0);
});
