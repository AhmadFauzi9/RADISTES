import test from 'node:test';
import assert from 'node:assert/strict';
import {createMutationLifecycle} from '../src/lib/mutationLifecycle.mjs';

test('pagehide membatalkan permintaan aktif dan menolak kiriman berikutnya',async()=>{
 const events=new EventTarget(),scope=createMutationLifecycle(events);
 let firstSignal,secondSignal;
 const wait=assign=>scope.run(undefined,signal=>new Promise((resolve,reject)=>{assign(signal);signal.addEventListener('abort',()=>reject(signal.reason),{once:true});}));
 const first=wait(signal=>{firstSignal=signal}),second=wait(signal=>{secondSignal=signal});
 const rejected=Promise.all([assert.rejects(first,{name:'AbortError'}),assert.rejects(second,{name:'AbortError'})]);
 events.dispatchEvent(new Event('pagehide'));await rejected;
 assert.equal(firstSignal.aborted,true);assert.equal(secondSignal.aborted,true);
 let called=false;await assert.rejects(scope.run(undefined,()=>{called=true}),{name:'AbortError'});assert.equal(called,false);scope.dispose();
});
test('pembatalan pemanggil tetap diteruskan dan pageshow membuka dokumen yang dipulihkan',async()=>{
 const events=new EventTarget(),scope=createMutationLifecycle(events),caller=new AbortController();
 const action=scope.run(caller.signal,signal=>new Promise((resolve,reject)=>signal.addEventListener('abort',()=>reject(signal.reason),{once:true})));
 const rejected=assert.rejects(action,{name:'AbortError'});caller.abort();await rejected;
 events.dispatchEvent(new Event('pagehide'));events.dispatchEvent(new Event('pageshow'));
 assert.equal(await scope.run(undefined,async()=>7),7);scope.dispose();
});
test('pagehide tetap dapat membatalkan saat isi respons sedang diproses',async()=>{
 const events=new EventTarget(),scope=createMutationLifecycle(events);let finish,signal;
 const action=scope.run(undefined,async value=>{signal=value;await new Promise(r=>{finish=r});return 'respons diterima'});
 events.dispatchEvent(new Event('pagehide'));assert.equal(signal.aborted,true);finish();await action;
 // A response already received is not relabeled as a rolled-back transaction.
 await assert.rejects(scope.run(undefined,async()=>true),{name:'AbortError'});scope.dispose();
});
