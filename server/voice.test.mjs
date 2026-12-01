import test from 'node:test';
import assert from 'node:assert/strict';
import {createAssignmentAuthorizer} from './assignment-authorizer.mjs';
import {createRelayHandler} from './relay-handler.mjs';
for(const [participant,status,expected] of [[true,'assigned',true],[false,'assigned',false],[true,'completed',false]]){
 test('assignment authorization '+participant+' '+status,async()=>{
 const authorize=createAssignmentAuthorizer({baseUrl:'https://example.invalid',publishableKey:'test',fetcher:async u=>({ok:true,json:async()=>u.pathname.includes('/auth/')?{id:'u'}:u.pathname.endsWith('assignments')?[{customer_id:participant?'u':'other',worker_id:'w'}]:[{status}]})});
 assert.equal(Boolean(await authorize('test','job')),expected);
 });
}
test('relay rejects unauthorized caller',async()=>{
 const handler=createRelayHandler({authorize:async()=>null,secret:'x'.repeat(32),urls:['turns:example.invalid']});
 const res={setHeader(){},end(body){this.body=JSON.parse(body)}};
 await handler({method:'POST',headers:{authorization:'Bearer test'},body:{jobId:'12345678-1234-1234-1234-123456789012'}},res);
 assert.equal(res.statusCode,403);
 assert.equal(res.body.iceServers,undefined);
});
