import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import vm from 'node:vm';

const source=await fs.readFile(new URL('./loadouts.js',import.meta.url),'utf8');
const leagueSource=await fs.readFile(new URL('./league.js',import.meta.url),'utf8');
const evolve=(id,target,effect='')=>({id,name:'Evolve',action:'evolve',evolutionTargets:target,effect,year:1997});
const mon=(id,name,moves=[],extra={})=>({id,name,hp:120,year:1997,ownMoves:[...moves,...[1,2,3,4].map(n=>({id:id+'-move-'+n,name:'Move '+n}))],...extra});
const cards=[
 mon('charmander','Charmander',[],{year:2026}),
 mon('og-charmander','Charmander',[evolve('evolve-charmander',['charmeleon'])]),
 mon('strong-charmander','Strong Charmander'),
 mon('charmeleon','Charmeleon',[evolve('evolve-charmeleon',['charizard'])]),
 mon('charizard','Charizard'),
 mon('bulbasaur','Bulbasaur',[evolve('evolve-bulbasaur',['ivysaur'])]),
 mon('ivysaur','Ivysaur',[evolve('evolve-ivysaur',undefined,'Ivysaur evovles into Venusaur. Its maximum HP becomes 160 and it heals 20 HP.')]),
 mon('venusaur','Venusaur'),
 mon('eevee','Eevee',[evolve('evolve-eevee',['vaporeon','jolteon','flareon'])]),
 ...['Vaporeon','Jolteon','Flareon'].map(name=>mon(name.toLowerCase(),name,[{id:'devolve-'+name.toLowerCase(),name:'Devolve',action:'devolve'}])),
 mon('gengar','Gengar',[],{year:2026}),mon('metagross','Metagross',[],{year:2026}),
 mon('unknown','Unknown',[evolve('evolve-unknown')]),
];
const get=id=>cards.find(p=>p.id===id);
function app(saved){
 const data=new Map(saved?[['plakoro-loadouts-v2',JSON.stringify(saved)]]:[]),w={localStorage:{getItem:k=>data.get(k)||null,setItem:(k,v)=>data.set(k,v)},ChronicleOG:{card:m=>m,originalId:id=>id},document:{addEventListener(){}}};w.window=w;
 vm.runInNewContext(source,w);vm.runInNewContext(leagueSource,w);
 return {L:w.Loadouts,G:w.League,data};
}
function choose(L,id,moves=[]){return L.replace({pokemon:id,moves,hp:get(id).hp,edition:'OG'},cards);}
function child(L,index,id,moves=[]){L.requirements(cards);L.stage(index,L.current().hp,cards);return choose(L,id,moves);}
function ready(L,id,first){const moves=first?[first,...get(id).ownMoves.filter(m=>m.name.startsWith('Move ')).slice(0,3).map(m=>m.id)]:get(id).ownMoves.filter(m=>m.name.startsWith('Move ')).slice(0,4).map(m=>m.id);return choose(L,id,moves);}

test('only card-defined evolutions are excluded from a base loadout, in every version',()=>{
 const {L}=app();
 for(const id of ['charmeleon','charizard','ivysaur','venusaur','vaporeon','jolteon','flareon']){assert.equal(L.allows(get(id),cards),false,id);assert.throws(()=>choose(L,id),/requires Evolve/);}
 for(const id of ['charmander','og-charmander','strong-charmander','gengar','metagross'])assert.equal(L.allows(get(id),cards),true,id);
 assert.equal(L.current().pokemon,null);
});
test('the selected preceding Evolve unlocks only the immediate target',()=>{
 const {L}=app();choose(L,'charmander');assert.equal(L.requirements(cards).count,1);
 L.current().moves=['evolve-charmander'];assert.equal(L.requirements(cards).count,2);L.stage(1,60,cards);
 assert.equal(L.allows(get('charmeleon'),cards),true);
 for(const id of ['charizard','ivysaur','charmander','gengar'])assert.throws(()=>choose(L,id),/preceding Pokémon/);
 choose(L,'charmeleon');assert.equal(L.current().pokemon,'charmeleon');
});
test('multi-stage Evolve carries 60 HP forward and back without healing automatically',()=>{
 const {L}=app();choose(L,'charmander',['evolve-charmander']);L.current().hp=60;
 child(L,1,'charmeleon',['evolve-charmeleon']);assert.equal(L.current().hp,60);
 child(L,2,'charizard');assert.equal(L.current().hp,60);
 assert.deepEqual(Array.from(L.requirements(cards).indices),[0,1,2]);
 L.stage(0,120,cards);assert.equal(L.current().hp,60);
});
test('removing an ancestor Evolve relocks descendants without erasing their saved cards',()=>{
 const {L}=app();choose(L,'charmander',['evolve-charmander']);child(L,1,'charmeleon',['evolve-charmeleon']);child(L,2,'charizard');
 L.slot().stages[0].moves=[];
 assert.equal(L.allows(get('charmeleon'),cards,1),false);assert.equal(L.allows(get('charizard'),cards,2),false);
 assert.throws(()=>L.stage(2,60,cards),/preceding/);assert.deepEqual(Array.from(L.requirements(cards).indices),[0]);
 assert.equal(L.slot().stages[2].pokemon,'charizard');
 L.slot().stages[0].moves=['evolve-charmander'];assert.equal(L.allows(get('charizard'),cards,2),true);
 L.slot().stages[1].moves=[];assert.equal(L.allows(get('charizard'),cards,2),false);assert.equal(L.allows(get('charmeleon'),cards,1),true);
});
test('a stale wrong-parent stage cannot unlock another evolution',()=>{
 const {L}=app();choose(L,'bulbasaur',['evolve-bulbasaur']);L.requirements(cards);
 L.slot().stages[1]={...L.blank(0),pokemon:'charmeleon',moves:['evolve-charmeleon']};
 assert.equal(L.allows(get('charmeleon'),cards,1),false);assert.equal(L.requirements(cards).count,2);
 L.stage(1,60,cards);choose(L,'ivysaur',['evolve-ivysaur']);child(L,2,'venusaur');assert.equal(L.current().pokemon,'venusaur');
});
test('missing targets fail closed; the current Ivysaur typo is resolved from its card text',()=>{
 const {L}=app();choose(L,'unknown',['evolve-unknown']);L.requirements(cards);L.stage(1,120,cards);
 for(const p of cards)assert.equal(L.allows(p,cards),false,p.name);
 assert.equal(L.predecessors(get('venusaur'),cards)[0],'ivysaur');
});
test('Strong versions and modern versions can use the original preceding Pokémon Evolve',()=>{
 const {L}=app();choose(L,'strong-charmander',['evolve-charmander']);
 assert.equal(L.requirements(cards).count,2);child(L,1,'charmeleon');assert.equal(L.current().pokemon,'charmeleon');
});
test('Devolve keeps three sibling choices, each limited to the same preceding Evolve',()=>{
 const {L}=app();choose(L,'eevee',['evolve-eevee']);child(L,1,'vaporeon',['devolve-vaporeon']);
 assert.deepEqual(Array.from(L.requirements(cards).indices),[0,1,2,3]);
 child(L,2,'jolteon');child(L,3,'flareon');assert.equal(L.allows(get('charizard'),cards),false);
 L.slot().stages[1].moves=[];assert.deepEqual(Array.from(L.requirements(cards).indices),[0,1]);
 assert.equal(L.allows(get('flareon'),cards,3),false);assert.equal(L.slot().stages[3].pokemon,'flareon');
});
test('an older saved evolved base is retained but cannot be edited or treated as valid',()=>{
 const old={version:2,active:29,slots:Array.from({length:30},()=>({stages:[{pokemon:'charizard',moves:['old-move'],hp:60,parent:null}],stage:0}))};
 const {L}=app(old);assert.equal(L.state.slots.length,30);assert.equal(L.state.active,29);
 assert.equal(L.current().hp,60);assert.equal(L.current().moves[0],'old-move');assert.equal(L.allows(get('charizard'),cards),false);
 assert.throws(()=>choose(L,'charizard'),/requires Evolve/);assert.equal(L.current().moves[0],'old-move');
 choose(L,'charmander');assert.equal(L.current().pokemon,'charmander');
});
test('League rejects evolved party starters and does not share unlocks between party members',()=>{
 const {L,G}=app();L.setFormat('league');choose(L,'charmander',['evolve-charmander']);child(L,1,'charmeleon');
 G.selectMember(1);assert.throws(()=>choose(L,'charmeleon'),/requires Evolve/);
 G.member(1).stages[0].pokemon='charmeleon';assert(G.partyErrors(cards).some(t=>/Party member 2.*requires Evolve/.test(t)));
 assert.throws(()=>G.chooseTeam(cards),/requires Evolve/);
 assert.equal(G.member(0).stages[1].pokemon,'charmeleon');
});
test('League allows a complete valid evolution chain but rejects a wrong child before battle',()=>{
 const {L,G}=app();L.setFormat('league');
 for(let i=0;i<6;i++){G.selectMember(i);ready(L,'gengar');}
 G.selectMember(0);ready(L,'charmander','evolve-charmander');L.requirements(cards);L.stage(1,60,cards);ready(L,'charmeleon');
 G.state().selected=[0,1,2];assert.equal(G.partyErrors(cards).length,0);assert.equal(G.moveErrors(cards).length,0);
 G.member(0).stages[1].pokemon='charizard';G.member(0).stages[1].moves=get('charizard').ownMoves.map(m=>m.id);
 assert(G.moveErrors(cards).some(t=>/preceding Pokémon/.test(t)));assert.throws(()=>G.start(cards),/preceding Pokémon/);
});
test('published catalogue updates immediately change evolution eligibility',()=>{
 const {L}=app(),newBase=mon('new-base','New Base'),newEvolution=mon('new-evolution','New Evolution');
 const before=[...cards,newBase,newEvolution];assert.equal(L.allows(newEvolution,before),true);
 const after=[...cards,{...newBase,ownMoves:[evolve('new-evolve',['new-evolution'])]},newEvolution];
 assert.equal(L.allows(newEvolution,after),false);
});
