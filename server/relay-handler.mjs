// Experimental Node server handler; not deployed. Inject authenticated assignment check and server-only TURN secret.
import {createHmac} from 'node:crypto';
export function createRelayHandler({authorize,secret,urls,ttl=600}){
 if(typeof authorize!=='function'||typeof secret!=='string'||secret.length<32||!Array.isArray(urls)||!urls.length||!urls.every(u=>typeof u==='string'&&/^turns?:/i.test(u))||!Number.isInteger(ttl)||ttl<120||ttl>3600)throw Error('Invalid relay server configuration');
 return async function relay(req,res){
 res.setHeader('Cache-Control','no-store');
 res.setHeader('Content-Type','application/json');
 const reply=(status,body)=>{res.statusCode=status;res.end(JSON.stringify(body))};
 if(req.method!=='POST')return reply(405,{error:'Method not allowed'});
 try{
 const token=/^Bearer ([^\s]+)$/.exec(req.headers.authorization||'')?.[1];
 const jobId=req.body?.jobId;
 if(!token||typeof jobId!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(jobId))return reply(400,{error:'Invalid request'});
 const user=await authorize(token,jobId);
 if(!user||typeof user.id!=='string'||!/^[0-9a-f-]{36}$/i.test(user.id))return reply(403,{error:'Not authorized'});
 const expires=Math.floor(Date.now()/1000)+ttl;
 const username=expires+':'+user.id;
 const credential=createHmac('sha1',secret).update(username).digest('base64');
 return reply(200,{expiresAt:expires*1000,iceServers:[{urls,username,credential}]});
 }catch{return reply(503,{error:'Relay unavailable'})}
 };
}
