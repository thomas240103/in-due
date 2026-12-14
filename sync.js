const syncBox=$('#syncState'),pairKey='indue.pair',say=t=>syncBox.textContent=t
let pair,peer,wire,aes,room,timeout,sendTimer,acked=0,dirty=false,seq=0
const encode=new TextEncoder(),hex=bytes=>Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('')
const rand=()=>hex(crypto.getRandomValues(new Uint8Array(24)))
try{pair=JSON.parse(localStorage.getItem(pairKey))}catch{}
const invite=location.hash.match(/^#due=([a-f0-9]{48})$/)
if(invite){
 history.replaceState(null,'',location.pathname)
 if(pair?.seed!==invite[1]&&confirm('Collegare questo telefono e condividere i due diari e la spesa con chi ha inviato il link?')){
 pair={seed:invite[1],host:false};localStorage.setItem(pairKey,JSON.stringify(pair))
 data.person=1;who.selectedIndex=1;save();render()
 }
}
data.stamps??={}
for(const group of ['shop','logs'])for(const k in data[group])data.stamps[group+':'+k]??='1-'+rand()
function changed(k){
 data.stamps[k]=Date.now()+'-'+rand();save()
 if(pair){say('Salvato qui · in attesa');clearTimeout(sendTimer);sendTimer=setTimeout(push,450)}
}
async function packet(payload,c=wire){
 if(!c?.open||!aes)return
 let iv=crypto.getRandomValues(new Uint8Array(12))
 let buf=await crypto.subtle.encrypt({name:'AES-GCM',iv},aes,encode.encode(JSON.stringify(payload)))
 if(c.open)c.send({iv:Array.from(iv),body:Array.from(new Uint8Array(buf))})
}
function push(){if(wire?.open)packet({seq:++seq,shop:data.shop,logs:data.logs,stamps:data.stamps})}
function refresh(){
 if(document.activeElement.matches('input')){dirty=true;return}
 dirty=false;render();prices.forEach((e,i)=>{if(data.shop[i]){e.value=data.shop[i][0];e.closest('tr').querySelector('input').checked=data.shop[i][1]}});total()
}
document.addEventListener('focusout',()=>setTimeout(()=>{if(dirty)refresh()},0))
async function receive(m,c){
 try{
 const raw=await crypto.subtle.decrypt({name:'AES-GCM',iv:new Uint8Array(m.iv)},aes,new Uint8Array(m.body))
 if(c!==wire)return
 const obj=JSON.parse(new TextDecoder().decode(raw))
 if(obj.ack){if(obj.ack===seq){acked=seq;say('Sincronizzato · '+new Date().toLocaleTimeString('it-IT'))}return}
 let modified=false
 for(const [key,stamp] of Object.entries(obj.stamps)){
 if(!/^(shop:\d{1,2}|logs:[01]\|[012]\|[0-4]\|\d{4}-\d\d-\d\d)$/.test(key)||typeof stamp!=='string'||stamp<=(data.stamps[key]||''))continue
 const [group,id]=key.split(':'),v=obj[group][id]
 if(group==='logs'&&v!==undefined&&(!Array.isArray(v)||!v.every(r=>Array.isArray(r)&&r.length===3&&r.every(x=>typeof x==='string'&&x.length<24))))continue
 if(group==='shop'&&(!Array.isArray(v)||typeof v[1]!=='boolean'||!Number.isFinite(+v[0])))continue
 if(v===undefined)delete data[group][id];else data[group][id]=v
 data.stamps[key]=stamp;modified=true
 }
 if(modified){save();refresh()}
 await packet({ack:obj.seq},c)
 }catch{say('Scambio non riuscito')}
}
function attach(c){
 if(wire?.open){c.close();return}
 wire=c;c.on('data',m=>receive(m,c));c.on('open',()=>{say('Scambio in corso…');push()})
 const lost=()=>{if(wire===c){wire=null;say('In attesa del secondo telefono')}}
 c.on('close',lost);c.on('error',lost)
 setTimeout(()=>{if(!c.open&&wire===c){lost();c.close()}},12000)
}
function connect(){
 if(!pair||!room||document.hidden||!navigator.onLine)return
 if(peer&&!peer.destroyed){
 if(peer.disconnected){try{peer.reconnect()}catch{};return}
 if(peer.open&&!pair.host&&!wire)attach(peer.connect(room,{reliable:true,serialization:'json'}))
 return
 }
 say('Connessione…')
 peer=new Peer(pair.host?room:undefined,{debug:0})
 peer.on('open',()=>{say('In attesa del secondo telefono');connect()})
 peer.on('connection',c=>pair.host?attach(c):c.close())
 peer.on('error',e=>{say(e.type==='peer-unavailable'?'Apri il sito sul primo telefono':'Connessione assente · riprovo');if(e.type==='peer-unavailable')wire=null})
}
async function startPair(){
 $('#unlink').hidden=false
 aes=await crypto.subtle.importKey('raw',await crypto.subtle.digest('SHA-256',encode.encode('key'+pair.seed)),{name:'AES-GCM'},false,['encrypt','decrypt'])
 room='indue-'+hex(new Uint8Array(await crypto.subtle.digest('SHA-256',encode.encode('room'+pair.seed))))
 connect()
}
$('#share').onclick=async()=>{
 if(!pair){pair={host:true,seed:rand()};localStorage.setItem(pairKey,JSON.stringify(pair));startPair()}
 if(!pair.host){say('Condividi dal primo telefono');return}
 let url=location.origin+location.pathname+'#due='+pair.seed
 try{if(navigator.share)await navigator.share({title:'In due',url});else{await navigator.clipboard.writeText(url);$('#hint').textContent='Link copiato. Invialo al secondo telefono.'}}
 catch(e){if(e.name!=='AbortError')prompt('Copia il link privato',url)}
}
$('#unlink').onclick=()=>{if(confirm('Scollegare questo dispositivo? I dati locali restano qui.')){localStorage.removeItem(pairKey);location.reload()}}
if(pair)startPair()
setInterval(()=>{if(!document.hidden){connect();if(wire?.open)push()}},15000)
document.addEventListener('visibilitychange',()=>{if(!document.hidden){connect();push()}})
window.addEventListener('online',connect)
