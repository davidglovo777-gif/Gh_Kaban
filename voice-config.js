/* Experimental client adapter. The credential endpoint must authenticate the
 caller, verify active job assignment, and issue short-lived TURN credentials.
 No permanent TURN secrets belong in this file. */
async function fetchFixAmRelay(endpoint, accessToken, jobId, signal) {
 if(!accessToken||!jobId)throw Error('Authenticated job required');
 const url=new URL(endpoint,location.origin);
 if(url.protocol!=='https:'||url.origin!==location.origin)throw Error('Same-origin HTTPS relay endpoint required');
 const response=await fetch(url,{method:'POST',headers:{Authorization:'Bearer '+accessToken,'Content-Type':'application/json'},body:JSON.stringify({jobId}),cache:'no-store',redirect:'error',signal});
 if(!response.ok)throw Error('Voice relay unavailable');
 const config=await response.json();
 if(!Number.isFinite(config.expiresAt)||config.expiresAt<=Date.now()+60000||config.expiresAt>Date.now()+3600000)throw Error('Invalid relay credential lifetime');
 if(!Array.isArray(config.iceServers)||!config.iceServers.length||!config.iceServers.every(s=>s.username&&s.credential&&[s.urls].flat().every(u=>typeof u==='string'&&/^turns?:/i.test(u))))throw Error('Invalid relay configuration');
 return config.iceServers;
}
