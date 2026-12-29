import test from 'node:test';
import assert from 'node:assert/strict';
import {withStrikerShotMap,groupArsenalShots} from './striker-shotmap.js';
const origin='https://currentscy.github.io',base='https://worker.example';
test('recovered Striker handler preserves other routes and never claims configuration is authentication',async()=>{
 const existing={fetch:async()=>new Response('existing'),scheduled:()=>42};
 const w=withStrikerShotMap(existing);
 assert.equal(await (await w.fetch(new Request(base+'/ai-health'),{})).text(),'existing');
 assert.equal(w.scheduled(),42);
 const health=await w.fetch(new Request(base+'/?endpoint=/striker-health',{headers:{Origin:origin}}),{STRIKERAPI_API_KEY:'test'});
 assert.deepEqual(await health.json(),{ok:true,configured:true,source:'StrikerAPI',configurationOnly:true,route:'/soccer-shot-map'});
 assert.equal((await w.fetch(new Request(base+'/soccer-shot-map',{headers:{Origin:origin}}),{})).status,503);
 assert.equal((await w.fetch(new Request(base+'/soccer-shot-map',{headers:{Origin:'https://other.example'}}),{})).status,403);
});
test('shot-map evidence is aggregated without raw shots or credentials',()=>{
 const x=groupArsenalShots({totals:{goals:1,xg:0.5},shots:[{x:.2,y:.4,xg:.5,outcome:'goal',player:'private'}]});
 assert.equal(x.groupedLocated,1);assert.equal(x.grid.cells[0].goals,1);
 assert.equal(JSON.stringify(x).includes('private'),false);
});
