import {createRelayHandler} from './relay-handler.mjs';
import {createAssignmentAuthorizer} from './assignment-authorizer.mjs';
// Mount behind HTTPS at /api/voice/relay. No listener or deployment is started here.
export function buildVoiceEndpoint(env=process.env){
 const authorize=createAssignmentAuthorizer({baseUrl:env.SUPABASE_URL,publishableKey:env.SUPABASE_PUBLISHABLE_KEY});
 const handler=createRelayHandler({authorize,secret:env.TURN_SHARED_SECRET,urls:(env.TURN_URLS||'').split(',').map(s=>s.trim()).filter(Boolean)});
 return async (req,res)=>{
 if(req.method!=='POST')return handler(req,res);
 res.setHeader('Cache-Control','no-store');
 res.setHeader('Content-Type','application/json');
 const fail=(code)=>{res.statusCode=code;res.end(JSON.stringify({error:'Invalid request'}))};
 if(!/^application\/json(?:;|$)/i.test(req.headers['content-type']||''))return fail(415);
 try{
 let size=0;const chunks=[];
 for await(const chunk of req){size+=chunk.length;if(size>4096)return fail(413);chunks.push(chunk)}
 req.body=JSON.parse(Buffer.concat(chunks).toString('utf8'));
 if(!req.body||typeof req.body!=='object'||Array.isArray(req.body))return fail(400);
 }catch{return fail(400)}
 return handler(req,res);
 };
}
