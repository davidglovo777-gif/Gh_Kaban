// Experimental relay authorization; uses caller JWT and existing row-level security.
export function createAssignmentAuthorizer({baseUrl,publishableKey,fetcher=fetch}){
 const base=new URL(baseUrl);
 if(base.protocol!=='https:'||!publishableKey)throw Error('Invalid authentication configuration');
 return async (token,jobId)=>{
 const headers={apikey:publishableKey,Authorization:'Bearer '+token};
 const get=async(path)=>{const r=await fetcher(new URL(path,base),{headers,redirect:'error',cache:'no-store',signal:AbortSignal.timeout(8000)});if(r.status===401||r.status===403)return null;if(!r.ok)throw Error('Authorization service unavailable');return r.json()};
 const user=await get('/auth/v1/user');
 if(!user?.id)return null;
 const id=encodeURIComponent(jobId);
 const rows=await get('/rest/v1/assignments?select=customer_id,worker_id&job_id=eq.'+id);
 if(!Array.isArray(rows)||!rows.some(r=>r.customer_id===user.id||r.worker_id===user.id))return null;
 const jobs=await get('/rest/v1/jobs?select=status&id=eq.'+id);
 if(!Array.isArray(jobs)||jobs.length!==1||jobs[0].status!=='assigned')return null;
 return {id:user.id};
 };
}
