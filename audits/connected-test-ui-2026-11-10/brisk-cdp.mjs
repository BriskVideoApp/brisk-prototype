import fs from 'node:fs/promises';
const tabs=await (await fetch('http://127.0.0.1:9222/json/list')).json();
const tab=tabs.find(t=>t.type==='page');
const socket=new WebSocket(tab.webSocketDebuggerUrl); await new Promise(r=>socket.addEventListener('open',r,{once:true}));
let id=0;const pending=new Map();
socket.addEventListener('message',e=>{const m=JSON.parse(e.data);const p=pending.get(m.id);if(p){pending.delete(m.id);clearTimeout(p.timer);m.error?p.reject(new Error(JSON.stringify(m.error))):p.resolve(m.result);}});
export function call(method,params={}){return new Promise((resolve,reject)=>{const key=++id;const timer=setTimeout(()=>{pending.delete(key);reject(new Error('CDP timeout: '+method));},20000);pending.set(key,{resolve,reject,timer});socket.send(JSON.stringify({id:key,method,params}));});}
export async function evaluate(expression){return (await call('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true})).result.value;}
export async function close(){socket.close();}
if(process.argv[2]){
 try{await call('Emulation.setDeviceMetricsOverride',{width:1440,height:1000,deviceScaleFactor:1,mobile:false});
 await call('Page.navigate',{url:process.argv[2]});
 for(let i=0;i<30;i++){if(await evaluate('document.readyState')==='complete')break;await new Promise(r=>setTimeout(r,500));}
 console.log((await evaluate('document.body.innerText')).slice(0,3500));
 if(process.argv[3]){const s=await call('Page.captureScreenshot',{format:'png'});await fs.writeFile(process.argv[3],Buffer.from(s.data,'base64'));console.log('Screenshot saved');}
 }finally{socket.close();}
}
