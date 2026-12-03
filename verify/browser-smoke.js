'use strict';
const fs = require('node:fs');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {spawn} = require('node:child_process');
const {setTimeout:wait} = require('node:timers/promises');
const assert = require('node:assert/strict');

async function main() {
  const root = path.resolve(__dirname, '..');
  const profile = fs.mkdtempSync(path.join(root, 'verify', 'edge-profile-'));
  const edge = spawn(process.argv[2] || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    ['--headless', '--disable-gpu', '--disable-extensions', '--no-first-run', '--remote-debugging-port=0',
     '--remote-debugging-address=127.0.0.1', '--user-data-dir='+profile, 'about:blank'],
    {windowsHide:true, stdio:'ignore'});
  const stopped = new Promise(resolve => edge.on('exit', resolve));
  let socket;
  try {
    const portFile = path.join(profile, 'DevToolsActivePort');
    for (let i=0; i<100 && !fs.existsSync(portFile); i++) await wait(100);
    const port = fs.readFileSync(portFile,'utf8').split(/\r?\n/)[0];
    const tabs = await (await fetch('http://127.0.0.1:'+port+'/json/list')).json();
    socket = new WebSocket(tabs.find(t=>t.type==='page').webSocketDebuggerUrl);
    await new Promise((resolve,reject) => {socket.onopen=resolve; socket.onerror=reject});
    const pending = new Map(), errors = [];
    let id=0;
    socket.onmessage = ({data}) => {
      const msg=JSON.parse(data);
      if (msg.method==='Runtime.exceptionThrown') errors.push(msg.params.exceptionDetails);
      if (pending.has(msg.id)) {pending.get(msg.id)(msg); pending.delete(msg.id)}
    };
    async function send(method,params={}) {
      const key=++id;
      const reply=new Promise(resolve=>pending.set(key,resolve));
      socket.send(JSON.stringify({id:key,method,params}));
      const msg=await reply;
      if(msg.error) throw Error(JSON.stringify(msg.error));
      return msg.result;
    }
    async function evaluate(expression) {
      const r=await send('Runtime.evaluate',{expression,returnByValue:true});
      if(r.exceptionDetails) throw Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
      return r.result.value;
    }
    await send('Runtime.enable');
    await send('Page.navigate',{url:pathToFileURL(path.join(root,'index.html')).href});
    for(let i=0;i<100 && !await evaluate("document.querySelector('#uvs-choose') && document.readyState==='complete'");i++) await wait(100);
    assert.equal(await evaluate("document.querySelectorAll('[data-roster]').length"),5);
    await evaluate(`document.querySelector('#uvs-start-settings').click();
      for(const [name,value] of Object.entries({mode:'watch',delay:'400',anim:'off'})){
        const el=document.querySelector('select[name="'+name+'"]'); el.value=value; el.dispatchEvent(new Event('change',{bubbles:true}));
      }
      for(const sel of ['#ovclose','[data-roster="0"]','#uvs-choose','[data-roster="1"]','#uvs-choose','#uvs-match-start'])document.querySelector(sel).click();`);
    for(let i=0;i<300 && !await evaluate("!!document.querySelector('dialog[open]') && !!G.over");i++) await wait(1000);
    assert.deepEqual(errors,[]);
    const result=await evaluate("({over:G.over,turn:G.turn,last:G.log.at(-1)?.s,dialog:!!document.querySelector('dialog[open]')})");
    console.log(result);
    assert.ok(result.over && result.dialog);
    await send('Browser.close');
  } finally {
    socket?.close();
    if(edge.exitCode===null) edge.kill();
    await stopped;
    fs.rmSync(profile,{recursive:true,force:true,maxRetries:10,retryDelay:300});
  }
}
main().catch(e=>{console.error(e);process.exitCode=1});
