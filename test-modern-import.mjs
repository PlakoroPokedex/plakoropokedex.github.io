import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import vm from 'node:vm';

const w={window:{},CardCache:{create:()=>({})}};
vm.runInNewContext(await fs.readFile(new URL('./sync.js',import.meta.url),'utf8'),w);
const parse=w.window.PlakoroSync;
const character=(name,code)=>`### ${name}\n| Name | ${name} |\n| Code | ${code} |\n| HP | 120 |\n| Type | Grass |\n`;
const move=(name,code)=>`#### ${name}\n| Name | ${name} |\n| Code | ${code} |\n| Pokémon | Bulbasaur |\n`;
const file=path=>({path,sha:'a'.repeat(40),type:'blob'});
test('character images work in both the old flat layout and new English product folders',()=>{
 for(const path of ['database/cards/characards/STC01-001_bulbasaur.png','database/cards/characards/ST/STC01-001_bulbasaur.png']){
  const cards=parse.parseCharacters(character('Bulbasaur','STC01-001'),[file('database_es/cards/characards/ST/STC01-001_bulbasaur.png'),file(path)]);
  assert.equal(cards.length,1);assert.equal(cards[0].image,path);assert.equal(cards[0].id,'bulbasaur');
 }
 const p=parse.parseCharacters(character('Greninja','EBC02-001'),[file('database/cards/characards/EB02/EBC02-001_greninja.png')]);assert.equal(p[0].set,'Exploration Box 2');
});
test('text-only uploads are reported pending while ready character and move cards import',()=>{
 const pending=[],tree=[file('database/cards/characards/ST/STC01-001_bulbasaur.png'),file('database/cards/wazacards/ES/ESW01-001.png')];
 const p=parse.parseCharacters(character('Bulbasaur','STC01-001')+character('Ivysaur','ESC01-002'),tree,pending)[0];
 const moves=parse.parseMoves(move('Hook','ESW01-001')+move('Unfinished move','ESW01-002'),p,tree,pending);
 assert.equal(moves.length,1);assert.equal(moves[0].name,'Hook');assert.equal(moves[0].set,'Evolution Set 1');
 assert.deepEqual(Array.from(pending,x=>x.code),['ESC01-002','ESW01-002']);
});
test('ambiguous images and invalid HP still reject an import',()=>{
 const text=character('Bulbasaur','STC01-001'),tree=[file('database/cards/characards/ST/STC01-001_bulbasaur.png')];
 assert.throws(()=>parse.parseCharacters(text,[...tree,file('database/cards/characards/duplicate/STC01-001_other.png')],[]),/ambiguous/);
 assert.throws(()=>parse.parseCharacters(text.replace('120','unknown'),tree,[]),/incomplete/);
 assert.throws(()=>parse.parseMoves(move('Hook','ESW01-001'),{id:'bulbasaur',name:'Bulbasaur'},[file('database/cards/wazacards/a/ESW01-001.png'),file('database/cards/wazacards/b/ESW01-001.png')],[]),/ambiguous/);
});
const card=(id,moves)=>({id,name:id,code:id,image:'cards/'+id+'.png',moves:moves.map(id=>({id,name:id,image:'cards/'+id+'.png'}))});
test('pending source files retain previous complete cards without retaining intentional removals',()=>{
 const previous={pokemon:[card('bulbasaur',['one','two','three','pending']),card('ivysaur',['a','b','c','d']),card('removed',['e','f','g','h'])]};
 const next={pokemon:[card('bulbasaur',['one','two','three','new'])]};
 const pending=[{kind:'move',id:'pending',owner:'bulbasaur',code:'pending',name:'Pending move'},{kind:'pokemon',id:'ivysaur',code:'ivysaur',name:'Ivysaur'}];
 const result=parse.keepPending(next,previous,pending);
 assert.deepEqual(Array.from(result.pokemon,p=>p.id),['bulbasaur','ivysaur']);
 assert.deepEqual(Array.from(result.pokemon[0].moves,m=>m.id),['one','two','three','new','pending']);
 assert.equal(result.sourceComplete,false);assert.equal(result.warnings.length,2);assert.equal(next.pokemon[0].moves.length,4);
 assert.equal(parse.keepPending(next,previous,[]).pokemon.length,1);
});
test('an unfinished new move set keeps the existing Pokémon or waits for four ready moves',()=>{
 const pending=[{kind:'move',id:'fourth',owner:'new',code:'fourth',name:'Fourth'}],next={pokemon:[card('new',['one','two','three'])]};
 assert.equal(parse.keepPending(next,{pokemon:[]},pending).pokemon.length,0);
 const previous={pokemon:[card('new',['old1','old2','old3','old4'])]};
 assert.equal(parse.keepPending(next,previous,pending).pokemon[0].moves[0].id,'old1');
});
test('ready moves import even while their Pokémon character PNG is pending',()=>{
 const text=move('Solar Beam','ESW01-009').replace('Bulbasaur','Venusaur'),pending=[];
 const moves=parse.parseMoveCatalogue([text],[],[file('database/cards/wazacards/ES/01-001_venusaur/ESW01-009.png')],pending);
 assert.equal(moves.length,1);assert.equal(moves[0].owner,'Venusaur');assert.equal(moves[0].year,2026);assert.equal(pending.length,0);
 const previous={pokemon:[card('venusaur',['a','b','c','d'])]};previous.pokemon[0].name='Venusaur';
 const merged=parse.keepPending({pokemon:[],moves},previous,[{kind:'pokemon',id:'venusaur',code:'ESC01-003',name:'Venusaur'}]);
 assert.equal(merged.moves.length,0);assert(merged.pokemon[0].moves.some(m=>m.id==='ESW01-009'));assert.equal(previous.pokemon[0].moves.length,4);
});
test('a printed evolution arrow assigns the move to the preceding Pokémon',()=>{
 const p={id:'bulbasaur',name:'Bulbasaur',moves:[]},text=move('Evolution Chance!','ESW01-004').replace('Bulbasaur','Bulbasaur→Ivysaur');
 const standalone=parse.parseMoveCatalogue([text],[p],[file('database/cards/wazacards/ES/ESW01-004.png')],[]);
 assert.equal(standalone.length,0);assert.equal(p.moves[0].action,'evolve');assert.deepEqual(Array.from(p.moves[0].evolutionTargets),['ivysaur']);
});
test('ready 2026 standalone moves are shared with the matching Chronicle Pokémon',async()=>{
 const context={window:{},ChronicleOG:{catalogue:d=>d,card:m=>m},localStorage:{getItem:()=>null,setItem(){}},document:{},PLAKORO_DATA:{pokemon:[],moves:[{id:'ESW02-009',name:'Flamethrower',owner:'Charizard',species:'Charizard',year:2026}]},CHRONICLE_DATA:{pokemon:[{id:'1997-charizard-49',name:'Charizard',species:'Charizard',year:1997,moves:[]}],moves:[]}};context.window=context;
 vm.createContext(context);vm.runInContext(await fs.readFile(new URL('./loadouts.js',import.meta.url),'utf8'),context);
 const app=await fs.readFile(new URL('./app.js',import.meta.url),'utf8');vm.runInContext(app.slice(0,app.indexOf('const app=document')),context);
 const shared=vm.runInContext("Loadouts.movesFor(allCards()[0],allCards(),'OG',true)",context);
 assert.equal(shared.length,1);assert.equal(shared[0].id,'ESW02-009');
});
