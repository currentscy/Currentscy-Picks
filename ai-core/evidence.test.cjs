const {test}=require('node:test'),assert=require('node:assert/strict');
const {fuse,check}=require('./evidence.js');
const game={gameKey:'nfl:401873108',start:'2026-12-08T01:15:00Z'};
const registry={
 a:{enabled:true,authorized:true,independent:true,hosts:['a.example.org'],eventIds:{'nfl:401873108':'a100'}},
 b:{enabled:true,authorized:true,independent:true,hosts:['b.example.org'],eventIds:{'nfl:401873108':'b200'}}
};
const a={provider:'a',providerEventId:'a100',sourceObservationId:'1',gameKey:game.gameKey,
 kind:'injury',entityId:'nfl:player:100',value:{status:'out'},observedAt:'2026-12-07T16:00:00Z',
 effectiveAt:'2026-12-07T16:00:00Z',sourceUrl:'https://a.example.org/g/1'};
const b={...a,provider:'b',providerEventId:'b200',sourceObservationId:'2',sourceUrl:'https://b.example.org/g/2'};
const time=Date.parse('2026-12-07T20:00:00Z');
test('single publisher cannot authenticate facts',()=>{const r=fuse(game,[a],registry,time);assert.equal(r.verified.length,0);assert.equal(r.modelEligible,false)});
test('two independently mapped publishers with same claim may corroborate',()=>{const r=fuse(game,[a,b],registry,time);assert.equal(r.verified.length,1);assert.equal(r.verified[0].value.status,'out')});
test('two publishers disagreeing on an injury cannot corroborate',()=>{const r=fuse(game,[a,{...b,value:{status:'healthy'}}],registry,time);assert.equal(r.verified.length,0);assert.equal(r.conflicts.length,1)});
test('a provider-supplied verified flag is insufficient',()=>{const r=fuse(game,[{...a,verified:true}],registry,time);assert.equal(r.verified.length,0)});
test('deny unauthorized source host and mismatched event mapping',()=>{assert.equal(check({...a,sourceUrl:'https://attacker.example/a'},game,registry,time).ok,false);assert.equal(check({...b,providerEventId:'wrong'},game,registry,time).ok,false)});
test('no postcutoff or postkickoff observations used to rewrite a forecast',()=>{assert.equal(check({...a,observedAt:'2026-12-08T03:00:00Z'},game,registry,time).ok,false);assert.equal(check({...a,effectiveAt:'2026-12-08T04:00:00Z'},game,registry,Date.parse('2026-12-08T06:00:00Z')).ok,false)});
test('same host cannot count as independent corroboration',()=>{const same={...registry,b:{...registry.b,hosts:['a.example.org']}};const r=fuse(game,[a,{...b,sourceUrl:'https://a.example.org/g/2'}],same,time);assert.equal(r.verified.length,0)});
test('no provider registry means no externally verified claims',()=>{const r=fuse(game,[a,b],{},time);assert.equal(r.verified.length,0);assert.equal(r.rejected.length,2)});
