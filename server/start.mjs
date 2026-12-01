import {createServer} from 'node:http';
import {buildVoiceEndpoint} from './voice-endpoint.mjs';
const endpoint=buildVoiceEndpoint();
const port=Number(process.env.PORT||10000);
const server=createServer(async(req,res)=>{
 res.setHeader('X-Content-Type-Options','nosniff');
 if(req.url==='/health'&&req.method==='GET'){res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});return res.end('{"status":"ok"}')}
 if(req.url!=='/api/voice/relay'){res.writeHead(404);return res.end()}
 try{await endpoint(req,res)}catch{if(!res.headersSent)res.writeHead(500);res.end()}
});
server.requestTimeout=15000;
server.headersTimeout=10000;
server.listen(port,'0.0.0.0');
