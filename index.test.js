import { test } from 'node:test';
import assert from 'node:assert/strict';
import { retry429, retryAfterMs } from './index.js';

const busy = value => new Response('busy', {status:429, headers:value===undefined?{}:{'Retry-After':value}});
const policy = {safeToReplay:true, isTransient:() => true};
test('seconds, absolute date, malformed input',()=>{
  assert.equal(retryAfterMs('60'),60000);
  assert.equal(retryAfterMs('Thu, 01 Jan 1970 00:00:01 GMT',0),1000);
  for (const raw of ['1.5','-1','1s','','tomorrow',null]) assert.equal(retryAfterMs(raw),null);
});
test('requires safe replay AND transient classification',async()=>{
  for (const options of [{},{safeToReplay:true},{isTransient:()=>true}]){
    let count=0;
    const res=await retry429(()=>{count++;return busy();},options);
    assert.equal(await res.text(),'busy');
    assert.equal(count,1);
  }
});
test('does not shorten a server wait or retry a malformed hint',async()=>{
  for(const header of ['3600','invalid']){
    let count=0;
    await retry429(()=>{count++;return busy(header);},policy);
    assert.equal(count,1);
  }
});
test('stops at attempt limit',async()=>{
  let count=0;
  const res=await retry429(()=>{count++;return busy();},{...policy,maxAttempts:2});
  assert.equal(count,2);
  assert.equal(await res.text(),'busy');
});
test('success and non-429 responses are returned verbatim',async()=>{
  for(const status of [200,400,503]){
    const res = new Response('',{status});
    assert.equal(await retry429(()=>res,policy),res);
  }
});
test('stops on abort, invalid options and network failure',async()=>{
  await assert.rejects(retry429(()=>busy(),{...policy,signal:AbortSignal.abort()}),{name:'AbortError'});
  await assert.rejects(retry429(()=>busy(),{maxAttempts:0}),RangeError);
  await assert.rejects(retry429(()=>{throw Error('offline')},policy),/offline/);
});
