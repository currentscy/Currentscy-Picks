import test from 'node:test';import assert from 'node:assert/strict';import {validateSnapshot,handleMonitorRequest} from './adapter.js';
const sample=()=>({id:'soccer/esp.1:123',league:'soccer/esp.1',eventId:'123',modelVersion:'3.6.39',kickoff:'2099-01-01T20:00:00Z',sourceUrl:'https://site.api.espn.com/',homeXg:1.8,awayXg:1.1,homeWin:.54,awayWin:.23,draw:.23});
test('accepts pregame, sourced and normalized forecast',()=>assert.equal(validateSnapshot(sample()),null));
test('rejects fabricated or malformed probabilities',()=>assert.match(validateSnapshot({...sample(),homeWin:.95}),/distribution/));
test('rejects event ID mismatch',()=>assert.match(validateSnapshot({...sample(),id:'different'}),/mismatch/));
test('rejects predictions after kickoff',()=>assert.match(validateSnapshot({...sample(),kickoff:'2020-01-01T00:00:00Z'}),/Kickoff/));
test('write requires bearer authorization',async()=>{const r=await handleMonitorRequest(new Request('https://example.com/monitor-snapshot',{method:'POST'}),{});assert.equal(r.status,401)});
test('immutable duplicate returns conflict',async()=>{const token='a'.repeat(32),env={PREDICTIONS_WRITE_TOKEN:token,PREDICTIONS_DB:{prepare:()=>({bind:()=>({run:async()=>({meta:{changes:0}})})})}};const r=await handleMonitorRequest(new Request('https://example.com/monitor-snapshot',{method:'POST',headers:{Authorization:'Bearer '+token},body:JSON.stringify(sample())}),env);assert.equal(r.status,409)});
