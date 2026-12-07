const fs = require('fs'), path = require('path'), http = require('http'), os = require('os'), { spawn } = require('child_process')
const assert = require('assert/strict')
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))
const user = { id: 1, name: 'Test Admin', username: 'admin', role: { id: 1, name: 'System Admin' } }
const holiday = { id: 1, title: 'Test Holiday', holiday_date: '2026-10-12', type: 'public' }
let mutations = 0
let browser, server, socket
const errors = []
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'mts-ui-smoke-'))
const fixtures = { '/auth/me': user, '/holidays': [holiday], '/roles': [user.role], '/users': [user], '/classes': [], '/batch-modules': [], '/batch-representatives': [], '/staff': [] }
fixtures['/holidays'] = Array.from({length:31},(_,i)=>({id:i+1,title:`Holiday ${i+1}`,holiday_date:`${i<20?'2026':'2025'}-01-${String(i%20+1).padStart(2,'0')}`,type:i%2?'faculty':'public'}))
fixtures['/classes'] = [1,2,3].map(id=>({id,topic:`Class ${id}`,status:id===3?'published':id===2?'scheduled':'draft',class_date:'2026-10-12',start_time:'08:00',end_time:'09:00',activity_type_id:1,activity_type:{id:1,name:'Lecture'},staff:[],batch_module:{batch_id:id,module_id:id,batch:{id,batch_number:id},module:{id,code:`MOD${id}`,name:`Module ${id}`}}}))
async function run() {
 server = http.createServer((req,res) => {
  const route = req.url.split('?')[0]; const file = path.join(path.resolve(__dirname, '../../..'),'dist', route === '/' || !path.extname(route) ? 'index.html' : route)
  if(!fs.existsSync(file)){res.writeHead(404);res.end();return}
  res.setHeader('Content-Type',file.endsWith('.js')?'application/javascript':file.endsWith('.css')?'text/css':file.endsWith('.png')?'image/png':'text/html');res.end(fs.readFileSync(file))
 }).listen(4179,'127.0.0.1')
 browser=spawn('C:/Program Files/Google/Chrome/Application/chrome.exe',['--headless=new','--disable-gpu','--no-first-run','--no-default-browser-check','--remote-debugging-port=9228',`--user-data-dir=${profile}`,'about:blank'],{windowsHide:true,stdio:'ignore'})
 let targets
 for(let i=0;i<40;i++){try{targets=await (await fetch('http://127.0.0.1:9228/json',{signal:AbortSignal.timeout(500)})).json();break}catch{await sleep(100)}}
 assert(targets,'Chrome did not start')
 socket=new WebSocket(targets.find(t=>t.type==='page').webSocketDebuggerUrl)
 await new Promise(resolve=>socket.addEventListener('open',resolve,{once:true}))
 let id=0; const pending=new Map()
 function send(method,params={}){return new Promise((resolve,reject)=>{const key=++id;pending.set(key,{resolve,reject});socket.send(JSON.stringify({id:key,method,params}))})}
 socket.addEventListener('message',async event=>{
  const data=JSON.parse(event.data)
  if(data.id){const item=pending.get(data.id);pending.delete(data.id);if(data.error) item?.reject(data.error); else item?.resolve(data.result);return}
  if(data.method==='Runtime.exceptionThrown')errors.push(data.params.exceptionDetails.exception?.description || data.params.exceptionDetails.text)
  if(data.method==='Fetch.requestPaused'){
   const req=data.params.request;const route=new URL(req.url).pathname.replace('/api','')
   if(req.method==='OPTIONS'){await send('Fetch.fulfillRequest',{requestId:data.params.requestId,responseCode:204,responseHeaders:[{name:'Access-Control-Allow-Origin',value:'*'},{name:'Access-Control-Allow-Headers',value:'*'},{name:'Access-Control-Allow-Methods',value:'*'}]});return}
   if(req.method!=='GET')mutations++
   const body={success:true,data:fixtures[route] || [],message:req.method==='GET'?undefined:'Changes saved successfully.'}
   await send('Fetch.fulfillRequest',{requestId:data.params.requestId,responseCode:200,responseHeaders:[{name:'Content-Type',value:'application/json'},{name:'Access-Control-Allow-Origin',value:'*'}],body:Buffer.from(JSON.stringify(body)).toString('base64')})
  }
 })
 await send('Runtime.enable');await send('Page.enable');await send('Fetch.enable',{patterns:[{urlPattern:'http://127.0.0.1:8000/*'}]})
 await send('Page.addScriptToEvaluateOnNewDocument',{source:`localStorage.setItem('token','ui-test'); localStorage.setItem('user',${JSON.stringify(JSON.stringify(user))}); window.confirm=()=>{throw new Error('Native confirm used')}; window.alert=()=>{throw new Error('Native alert used')};`})
 const evaluate=async expression=>{const result=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(result.exceptionDetails)throw new Error(result.exceptionDetails.text);return result.result.value}
 const _clickText=async text=>evaluate(`(()=>{const b=[...document.querySelectorAll('button')].find(b=>b.textContent.trim()===${JSON.stringify(text)} || b.title.startsWith(${JSON.stringify(text+' ')}));if(!b)throw new Error('Missing button ${text}');b.click();return true})()`)
 const _selectFilter=async(label,value)=>{await evaluate(`(()=>{const select=[...document.querySelectorAll('.ui-filter-select')].find(label=>label.querySelector('span').textContent===${JSON.stringify(label)}).querySelector('select');select.value=${JSON.stringify(value)};select.dispatchEvent(new Event('change',{bubbles:true}))})()`);await sleep(80)}
 fixtures['/batch-modules'] = [{id:1,batch:{batch_number:250},module:{code:'MED101',name:'Clinical Medicine'}}];
 fixtures['/activity-types'] = [{id:1,name:'Lecture'},{id:2,name:'Practical'}];
 fixtures['/staff'] = [{id:1,title:'Dr.',first_name:'Amal',last_name:'Perera',department:{name:'Anatomy'}},{id:2,title:'Prof.',first_name:'Nimali',last_name:'Silva',department:{name:'Physiology'}}];
 for(const width of [1440,390]) {
  await send('Emulation.setDeviceMetricsOverride',{width,height:1000,deviceScaleFactor:1,mobile:width<640});
  await send('Page.navigate',{url:'http://127.0.0.1:4179/classes/create?type=group'});await sleep(700);
  assert(await evaluate('document.documentElement.scrollWidth <= innerWidth + 1'),'Page overflow');
  assert.equal(await evaluate('document.querySelectorAll("tbody tr").length'),1);
  const before=await evaluate('document.querySelector("tbody tr").getBoundingClientRect().height');
  await evaluate('document.querySelector("tbody button[role=combobox]").click()');await sleep(80);
  assert.equal(await evaluate('document.querySelector("tbody tr").getBoundingClientRect().height'),before,'Dropdown shifted row');
  assert.equal(await evaluate('document.querySelector(".shared-select-popup").parentElement === document.body'),true);
  assert.deepEqual(await evaluate('[...document.querySelectorAll(".shared-select-group")].map(item=>item.textContent)'), ['Anatomy','Physiology'], 'Lecturers must group by sorted department');
  await evaluate(`(()=>{const i=document.querySelector('.shared-select-search input');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(i,'nimali');i.dispatchEvent(new Event('input',{bubbles:true}))})()`);await sleep(80);
  assert.equal(await evaluate('document.querySelectorAll(".shared-select-options [role=option]").length'),1,'Search filtering');
  await evaluate(`document.querySelector('.shared-select-search input').dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}))`);await sleep(80);
  assert(await evaluate('document.querySelector("tbody button[role=combobox]").textContent.includes("Nimali")'),'Selection label');
  assert.equal(await evaluate('document.querySelector("tbody select").value'),'2');
  await evaluate('document.querySelector("#class-batch-module").click()');await sleep(80);
  await evaluate(`document.querySelector('.shared-select-search input').dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true}))`);
  await evaluate(`document.querySelector('.shared-select-search input').dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}))`);await sleep(80);
  assert.equal(await evaluate('document.querySelector("#class-batch-module-native").value'),'1','Native change must update form');
  await evaluate('document.querySelector("#class-activity").click()');await sleep(80);
  await evaluate(`document.querySelector('.shared-select-search input').dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))`);await sleep(80);
  assert.equal(await evaluate('document.querySelector(".shared-select-popup")'),null,'Escape closes popup');
  await evaluate('document.querySelector("button[type=submit]").click()');await sleep(80);
  assert(await evaluate('document.querySelector("#class-activity").getAttribute("aria-expanded") === "true"'),'Required field opens dropdown');
  assert.equal(mutations,0,'Invalid form must not submit');
  await evaluate(`document.querySelector('.shared-select-search input').dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))`);
  const shot=await send('Page.captureScreenshot',{format:'png'});
  fs.writeFileSync(path.join(path.resolve(__dirname, '../../..'),`dropdown-review-${width}.png`),Buffer.from(shot.data,'base64'));
 }
 assert.deepEqual(errors,[]);
 console.log('PASS: shared dropdown filtering, keyboard selection, selected labels, required validation, floating row stability, desktop/mobile overflow.');
}
run().catch(err=>{console.error(err);process.exitCode=1}).finally(()=>{socket?.close();browser?.kill();server?.close()})
