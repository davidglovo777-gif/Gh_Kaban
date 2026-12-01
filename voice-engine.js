/* Experimental WebRTC audio engine. Requires authenticated signaling and TURN configuration. */
class FixAmVoiceEngine {
 constructor({send,onState,onAudio,iceServers}){
 if(!Array.isArray(iceServers)||!iceServers.some(s=>[s.urls].flat().some(u=>typeof u==='string'&&/^turns?:/i.test(u))&&s.username&&s.credential))throw Error('Authenticated TURN relay configuration required');
 this.send=send;this.onState=onState;this.onAudio=onAudio;this.iceServers=iceServers;this.pending=[];this.closed=false;this.timeout=null;
 }
 async open(){
 if(this.closed||this.pc)throw Error('Call already initialized or closed');
 const stream=await navigator.mediaDevices.getUserMedia({audio:true,video:false});
 if(this.closed){stream.getTracks().forEach(t=>t.stop());throw Error('Call closed')}
 this.stream=stream;
 try{
 this.timeout=setTimeout(()=>this.close('connection timeout'),45000);
 const pc=this.pc=new RTCPeerConnection({iceServers:this.iceServers,iceTransportPolicy:'relay'});
 stream.getTracks().forEach(t=>pc.addTrack(t,stream));
 pc.ontrack=e=>{if(!this.closed)this.onAudio(e.streams[0]||new MediaStream([e.track]))};
 pc.onicecandidate=e=>{if(e.candidate&&!this.closed)Promise.resolve(this.send('ice',e.candidate.toJSON())).catch(()=>this.close('signaling failed'))};
 pc.onconnectionstatechange=()=>{if(!this.closed){if(pc.connectionState==='connected')clearTimeout(this.timeout);this.onState(pc.connectionState);if(pc.connectionState==='failed')this.close('connection failed')}};
 }catch(e){this.close('initialization failed');throw e}
 }
 async offer(){const pc=this.pc;await pc.setLocalDescription(await pc.createOffer());await this.send('offer',pc.localDescription.toJSON())}
 async receive(kind,data){
 const pc=this.pc;if(this.closed||!pc)return;
 if(kind==='ice'){if(!pc.remoteDescription){if(this.pending.length>=128)throw Error('Too many pending ICE candidates');this.pending.push(data)}else await pc.addIceCandidate(data);return}
 if(kind==='end'){this.close('ended');return}
 if(!['offer','answer'].includes(kind)||data.type!==kind)throw Error('Invalid signal');
 await pc.setRemoteDescription(data);
 for(const candidate of this.pending.splice(0))await pc.addIceCandidate(candidate);
 if(kind==='offer'){await pc.setLocalDescription(await pc.createAnswer());await this.send('answer',pc.localDescription.toJSON())}
 }
 mute(value){this.stream?.getAudioTracks().forEach(t=>t.enabled=!value)}
 close(reason='ended'){if(this.closed)return;this.closed=true;clearTimeout(this.timeout);this.stream?.getTracks().forEach(t=>t.stop());this.pc?.close();this.pending=[];this.onState(reason)}
 async hangup(){this.close();await this.send('end',{})}
}
