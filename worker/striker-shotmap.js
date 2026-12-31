/**
 * V3.7.5 — StrikerAPI Arsenal shot-map evidence.
 * Cloudflare Worker adapter; preserves the existing Worker and scheduled monitor.
 * Exposes only derived, grouped shot-map data, not StrikerAPI's per-shot feed.
 */
import {outboundFetch} from './provider-transport.mjs';
const MATCH_PATH = '/soccer-shot-map';
const API_URL = 'https://mcp.strikerapi.com/v1/get_shot_map';
const CACHE_SECONDS = 12 * 60 * 60;
const BIN_X = 12;
const BIN_Y = 12;

function responseJSON(value, status = 200, origin = 'https://currentscy.github.io', cacheSeconds = 0) {
  return new Response(JSON.stringify(value), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Access-Control-Allow-Origin': origin,
      'Access-Control-Allow-Methods': 'GET, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Cache-Control': cacheSeconds
        ? 'public, max-age=120, s-maxage=' + cacheSeconds
        : 'no-store',
      'Vary': 'Origin',
      'X-Content-Type-Options': 'nosniff'
    }
  });
}

function cleanNumber(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

export function groupArsenalShots(payload) {
  const totals = payload?.totals;
  if (!totals || !Array.isArray(payload?.shots)) throw new Error('Incomplete shot-map data');
  if (!Number.isFinite(Number(totals.goals)) || !Number.isFinite(Number(totals.xg))) {
    throw new Error('Missing reported season goals or xG');
  }

  const cells = new Map();
  let located = 0;
  for (const shot of payload.shots) {
    const x = Number(shot?.x), y = Number(shot?.y);
    if (!Number.isFinite(x) || !Number.isFinite(y) || x < 0 || x > 1 || y < 0 || y > 1) continue;
    const bx = Math.min(BIN_X - 1, Math.floor(x * BIN_X));
    const by = Math.min(BIN_Y - 1, Math.floor(y * BIN_Y));
    const key = bx + ':' + by;
    const cell = cells.get(key) || {x: bx, y: by, shots: 0, goals: 0, xg: 0};
    cell.shots++;
    if (shot.outcome === 'goal') cell.goals++;
    cell.xg += cleanNumber(shot.xg);
    cells.set(key, cell);
    located++;
  }
  return {
    totals: {
      shots: cleanNumber(totals.shots),
      located: cleanNumber(totals.located),
      goals: cleanNumber(totals.goals),
      on_target: cleanNumber(totals.on_target),
      xg: cleanNumber(totals.xg),
      xg_per_shot: cleanNumber(totals.xg_per_shot)
    },
    // Aggregated bins only; no player names, event IDs, shot coordinates, or raw records.
    grid: {columns: BIN_X, rows: BIN_Y, cells: [...cells.values()].map(v => ({
      x: v.x, y: v.y, shots: v.shots, goals: v.goals,
      xg: Number(v.xg.toFixed(3))
    }))},
    groupedLocated: located
  };
}

export function withStrikerShotMap(existingWorker) {
  if (!existingWorker || typeof existingWorker.fetch !== 'function') {
    throw new Error('Existing Worker handler required');
  }
  return {
    ...existingWorker,
    async fetch(request, env, ctx) {
      const url = new URL(request.url);
      const internal=url.pathname==='/internal/providers/striker';
      if(internal)return strikerConnection(request,env);
      const health=url.pathname==='/striker-health'||url.searchParams.get('endpoint')==='/striker-health';
      if (url.pathname !== MATCH_PATH && !health) return existingWorker.fetch(request, env, ctx);

      const allowed = env.ALLOWED_ORIGIN || 'https://currentscy.github.io';
      const origin = request.headers.get('Origin');
      if (origin && origin !== allowed) {
        return responseJSON({ok: false, error: 'Origin not permitted'}, 403, allowed);
      }
      if (request.method === 'OPTIONS') {
        return new Response(null, {
          status: 204,
          headers: {
            'Access-Control-Allow-Origin': allowed,
            'Access-Control-Allow-Methods': 'GET, OPTIONS',
            'Access-Control-Allow-Headers': 'Content-Type',
            'Vary': 'Origin'
          }
        });
      }
      if (request.method !== 'GET') {
        return responseJSON({ok: false, error: 'Method not allowed'}, 405, allowed);
      }

      if(health)return responseJSON({ok:true,configured:!!env.STRIKERAPI_API_KEY,source:'StrikerAPI',configurationOnly:true,route:MATCH_PATH},200,allowed);
      const seasonNow = new Date().getUTCMonth() >= 7
        ? new Date().getUTCFullYear() : new Date().getUTCFullYear() - 1;
      const season = Number(url.searchParams.get('season') || seasonNow);
      const team = String(url.searchParams.get('team') || 'ARS').toUpperCase();
      const against = url.searchParams.get('against') === '1';
      if (team !== 'ARS' || !Number.isInteger(season) ||
          season < seasonNow - 1 || season > seasonNow ||
          (url.searchParams.has('against') && !['0','1'].includes(url.searchParams.get('against')))) {
        return responseJSON({ok: false, error: 'Only Arsenal and the current or prior season are supported'}, 400, allowed);
      }
      if (!env.STRIKERAPI_API_KEY) {
        return responseJSON({ok: false, error: 'StrikerAPI key is not configured on the Worker'}, 503, allowed);
      }

      const cacheUrl = new URL(MATCH_PATH, url.origin);
      cacheUrl.searchParams.set('team', team);
      cacheUrl.searchParams.set('season', String(season));
      cacheUrl.searchParams.set('against', against ? '1' : '0');
      const cacheKey = new Request(cacheUrl.toString(), {method: 'GET'});
      const cache = typeof caches !== 'undefined' ? caches.default : null;
      if (cache) {
        try {
          const stored = await cache.match(cacheKey);
          if (stored) return stored;
        } catch (e) {
          console.warn('Shot-map cache read unavailable', String(e));
        }
      }

      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 16000);
      try {
        const upstream = await outboundFetch(API_URL, {
          method: 'POST',
          headers: {
            'x-api-key': env.STRIKERAPI_API_KEY,
            'content-type': 'application/json',
            'accept': 'application/json'
          },
          body: JSON.stringify({team, season, league: 'soccer', against, include_shots: true}),
          signal: controller.signal
        });
        if (!upstream.ok) {
          const status = upstream.status === 429 ? 429
            : upstream.status === 402 ? 503 : 502;
          return responseJSON({
            ok: false,
            error: upstream.status === 402 ? 'StrikerAPI credits exhausted'
              : upstream.status === 429 ? 'StrikerAPI rate limit reached'
              : 'StrikerAPI did not return shot-map data'
          }, status, allowed);
        }

        const document = await upstream.json();
        const source = document?.data ?? document;
        const derived = groupArsenalShots(source);
        const result = responseJSON({
          ok: true,
          source: 'StrikerAPI',
          team,
          season,
          against,
          fetchedAt: new Date().toISOString(),
          ...derived
        }, 200, allowed, CACHE_SECONDS);

        if (cache && ctx?.waitUntil) {
          ctx.waitUntil(cache.put(cacheKey, result.clone()).catch(e => {
            console.warn('Shot-map cache write unavailable', String(e));
          }));
        }
        return result;
      } catch (e) {
        console.warn('Shot-map upstream failed');
        return responseJSON({ok: false, error: 'Shot-map provider temporarily unavailable'}, 502, allowed);
      } finally {
        clearTimeout(timeout);
      }
    }
  };
}

async function strikerConnection(request,env){
 const reply=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
 const token=env.NFL_DIAGNOSTIC_TOKEN;
 if(!token||request.headers.get('Authorization')!=='Bearer '+token)return reply({ok:false,error:'unauthorized'},401);
 if(request.method!=='POST')return reply({ok:false,error:'method-not-allowed'},405);
 if(!env.STRIKERAPI_API_KEY)return reply({ok:false,error:'missing-secret'},503);
 let input;try{const raw=await request.text();if(raw.length>8192)return reply({ok:false,error:'request-too-large'},413);input=JSON.parse(raw);}catch{return reply({ok:false,error:'invalid-json'},400);}
 const tools=new Set(['list_teams','search_players','get_standings','get_team_stats','get_player','get_events','get_shot_map','get_scoring_projections']);
 if(!tools.has(input?.tool)||!input.params||typeof input.params!=='object'||Array.isArray(input.params))return reply({ok:false,error:'unsupported-request'},400);
 const params={...input.params};
 if(input.tool==='get_shot_map')params.include_shots=false;
 try{
 const upstream=await outboundFetch('https://mcp.strikerapi.com/v1/'+input.tool,{method:'POST',headers:{'x-api-key':env.STRIKERAPI_API_KEY,'content-type':'application/json',accept:'application/json'},body:JSON.stringify(params),redirect:'error',signal:AbortSignal.timeout(16000)});
 const credits={used:upstream.headers.get('x-credits-used'),remaining:upstream.headers.get('x-credits-remaining')};
 if(!upstream.ok)return reply({ok:false,provider:'striker',upstreamStatus:upstream.status,credits},502);
 const body=await upstream.json();
 if(!Object.hasOwn(body,'data'))return reply({ok:false,error:'invalid-provider-response',credits},502);
 return reply({ok:true,provider:'striker',credits,data:body.data});
 }catch{return reply({ok:false,error:'provider-unavailable'},502);}
}
