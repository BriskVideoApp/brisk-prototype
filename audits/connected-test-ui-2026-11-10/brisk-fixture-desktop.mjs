import {call,evaluate,close} from '/tmp/brisk-cdp.mjs';
import fs from 'node:fs/promises';
async function waitText(text){for(let i=0;i<40;i++){if((await evaluate('document.body.innerText')).includes(text))return;await new Promise(r=>setTimeout(r,100));}throw new Error('Missing UI: '+text);}
async function fill(selector,value){await evaluate(`document.querySelector(${JSON.stringify(selector)}).focus()`);await call('Input.insertText',{text:value});}
async function click(text){const rect=await evaluate(`(()=>{const b=[...document.querySelectorAll('button')].find(b=>b.textContent.trim()===${JSON.stringify(text)});if(!b)throw new Error('Missing button');b.scrollIntoView();const r=b.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};})()`);await call('Input.dispatchMouseEvent',{type:'mousePressed',...rect,button:'left',clickCount:1});await call('Input.dispatchMouseEvent',{type:'mouseReleased',...rect,button:'left',clickCount:1});}
async function shot(name){await evaluate('document.fonts.ready.then(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))))');const s=await call('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});await fs.writeFile('/tmp/'+name,Buffer.from(s.data,'base64'));}
try{
await call('Page.navigate',{url:'http://127.0.0.1:3001/'});await waitText('Sign in to the test workspace');
await call('Emulation.setDeviceMetricsOverride',{width:1440,height:1000,deviceScaleFactor:1,mobile:false});
await shot('brisk-fixture-signin.png');
await fill('input[type=email]','admin@example.test');await fill('input[type=password]','synthetic-test-placeholder');await click('Sign in');await waitText('Start a test project');await shot('brisk-fixture-create.png');
await fill('input','Synthetic desktop film');await click('Create project');await waitText('Logline');
await fill('textarea','Synthetic desktop partial Brief');await click('Add version');
await shot('brisk-fixture-brief.png');
await click('Save draft');await waitText('Draft saved. Nothing was sent to the Client.');
const first=await evaluate('document.querySelector("textarea").value');
await click('Sign out');await waitText('Sign in to the test workspace');
await fill('input[type=email]','admin@example.test');await fill('input[type=password]','synthetic-test-placeholder');await click('Sign in');await waitText('Start a test project');
const inputs=await evaluate('[...document.querySelectorAll("input")].map(i=>i.id)');
await fill('input[id="'+inputs[1]+'"]','60000000-0000-0000-0000-000000000001');await click('Reopen project');await waitText('Logline');
const reopened=await evaluate('document.querySelector("textarea").value');if(first!==reopened)throw new Error('Fixture reopen mismatch');
await shot('brisk-fixture-reopened.png');
console.log(JSON.stringify({fixtureOnly:true,hostedAuth:false,desktop:[1440,1000],createSaveSignoutReopen:true,loglineMatches:true,deadlineControls:await evaluate('[...document.querySelectorAll("button,input")].filter(e=>/Choose.*date|Delivery date/i.test(e.getAttribute("aria-label")||"")).length')}));
}finally{await close();}
