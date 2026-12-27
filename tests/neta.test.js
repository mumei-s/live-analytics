import test from 'node:test';
import assert from 'node:assert/strict';
import {NETA_PREFIX,netaInbox,netaLog,consumeNeta,netaBreakdown} from '../neta.js';
import {validate} from '../data.js';
const a={id:'neta-'+'a'.repeat(32),at:'2026-12-27T16:01:30.987Z',kind:'初見歓迎',type:'歓迎コール',topic:'挨拶',style:'かわいい',ending:'拍手',duration:'15秒'};
const b={...a,id:'neta-'+'b'.repeat(32),at:'2026-12-27T16:01:32.100Z'};
function storage(){const m=new Map([[NETA_PREFIX+a.id,JSON.stringify(a)],[NETA_PREFIX+b.id,JSON.stringify(b)],['unrelated','untouched'],[NETA_PREFIX+'bad','bad']]);return {m,get length(){return m.size},key:i=>[...m.keys()][i],getItem:k=>m.get(k)??null,removeItem:k=>m.delete(k)}}
test('local inbox keeps independent event IDs and rejects malformed records',()=>{const s=storage();const r=netaInbox([],[],s);assert.equal(r.items.length,2);assert.equal(r.invalid,1);assert.equal(r.items[0].id,a.id)});
test('correct JST elapsed, range check, no invented metrics',()=>{let l=netaLog(a,'2026-12-28T01:00:00','2026-12-28T01:10:00');assert.equal(l.sec,90);assert.equal(l.follows,null);assert.equal(l.gifts,null);assert.equal(netaLog(a,'2026-12-28T01:02:00',''),null);assert.equal(netaLog(a,'2026-12-28T01:00:00','2026-12-28T01:01:00'),null);assert.deepEqual(validate({id:'sample',start:'2026-12-28T01:00:00',end:'2026-12-28T01:10:00',logs:[l]}),[])});
test('deduplicate and remove only committed receipts, leave other keys untouched',()=>{const s=storage(),l=netaLog(a,'2026-12-28T01:00:00','');const row={id:'sample',logs:[l]};assert.equal(netaInbox([], [l],s).items.length,1);assert.equal(netaInbox([row],[],s).items.length,1);assert(s.m.has(NETA_PREFIX+a.id));consumeNeta([row],s);assert(!s.m.has(NETA_PREFIX+a.id));assert(s.m.has(NETA_PREFIX+b.id));assert.equal(s.m.get('unrelated'),'untouched')});
test('breakdown separates missing and measured zero and deduplicates ID',()=>{const l=netaLog(a,'2026-12-28T01:00:00','');const row={id:'sample',logs:[l]};assert(netaBreakdown([row,row]).includes('フォロー増 — (0/1)'));assert(netaBreakdown([{...row,logs:[{...l,follows:0,gifts:3}]}]).includes('フォロー増 0人 (1/1)'))});
