const fs = require('fs'), path = require('path'), http = require('http'), os = require('os'), { spawn } = require('child_process')
const assert = require('assert/strict')
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))
const user = { id: 1, name: 'Test Admin', username: 'admin', role: { id: 1, name: 'System Admin' } }
const holiday = { id: 1, title: 'Test Holiday', holiday_date: '2026-10-12', type: 'public' }
let mutations = 0
let delayCalendar = false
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
  if(data.id){const item=pending.get(data.id);pending.delete(data.id);data.error?item?.reject(data.error):item?.resolve(data.result);return}
  if(data.method==='Runtime.exceptionThrown')errors.push(data.params.exceptionDetails.exception?.description || data.params.exceptionDetails.text)
  if(data.method==='Fetch.requestPaused'){
   const req=data.params.request;const route=new URL(req.url).pathname.replace('/api','')
   if(req.method==='OPTIONS'){await send('Fetch.fulfillRequest',{requestId:data.params.requestId,responseCode:204,responseHeaders:[{name:'Access-Control-Allow-Origin',value:'*'},{name:'Access-Control-Allow-Headers',value:'*'},{name:'Access-Control-Allow-Methods',value:'*'}]});return}
   if(req.method!=='GET')mutations++; if(route==='/staff' || route==='/activity-types' || (delayCalendar && ['/classes','/holidays','/batch-modules'].includes(route))) await sleep(1800)
   const body={success:true,data:fixtures[route] || [],message:req.method==='GET'?undefined:'Changes saved successfully.'}
   await send('Fetch.fulfillRequest',{requestId:data.params.requestId,responseCode:200,responseHeaders:[{name:'Content-Type',value:'application/json'},{name:'Access-Control-Allow-Origin',value:'*'}],body:Buffer.from(JSON.stringify(body)).toString('base64')})
  }
 })
 await send('Runtime.enable');await send('Page.enable');await send('Fetch.enable',{patterns:[{urlPattern:'http://127.0.0.1:8000/*'}]})
 await send('Page.addScriptToEvaluateOnNewDocument',{source:`localStorage.setItem('token','ui-test'); localStorage.setItem('user',${JSON.stringify(JSON.stringify(user))}); window.confirm=()=>{throw new Error('Native confirm used')}; window.alert=()=>{throw new Error('Native alert used')};`})
 const evaluate=async expression=>{const result=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(result.exceptionDetails)throw new Error(result.exceptionDetails.text);return result.result.value}
 const clickText=async text=>evaluate(`(()=>{const b=[...document.querySelectorAll('button')].find(b=>b.textContent.trim()===${JSON.stringify(text)} || b.title.startsWith(${JSON.stringify(text+' ')}));if(!b)throw new Error('Missing button ${text}');b.click();return true})()`)
 const selectFilter=async(label,value)=>{await evaluate(`(()=>{const select=[...document.querySelectorAll('.ui-filter-select')].find(label=>label.querySelector('span').textContent===${JSON.stringify(label)}).querySelector('select');select.value=${JSON.stringify(value)};select.dispatchEvent(new Event('change',{bubbles:true}))})()`);await sleep(80)}
 fixtures['/classes'] = [];
 fixtures['/holidays'] = [];
 fixtures['/batch-modules'] = [{id:1,status:'draft',batch:{batch_number:250},module:{code:'MED101',name:'Clinical Medicine'}}];
 fixtures['/activity-types'] = [{id:1,name:'Lecture'}];
 fixtures['/staff'] = [];
 await send('Page.navigate',{url:'http://127.0.0.1:4179/timetable?batch_module_id=1'});await sleep(800);
 await clickText('Add class');await sleep(150);
 assert(await evaluate('document.querySelector("#class-batch-module").textContent.includes("Clinical Medicine")'),'Selected module must appear immediately before slow requests finish');
 assert.equal(await evaluate('document.querySelector("#class-batch-module-native").value'),'1');
 assert.equal(await evaluate('document.querySelector("#class-activity-native").options.length'),1,'Slow activity request should still be pending');
 await sleep(1900);
 assert.equal(await evaluate('document.querySelector("#class-activity-native").options.length'),2,'Other fields must populate later');
 delayCalendar = true;
 await clickText('Cancel');await sleep(150);
 assert(await evaluate('Boolean(document.querySelector(".fc"))'),'Calendar must render before delayed refresh finishes');
 assert.equal(await evaluate('location.pathname'),'/timetable','Cancel must return to calendar');
 assert.equal(await evaluate('new URLSearchParams(location.search).get("batch_module_id")'),'1','Cancel must preserve selected module');
 assert.deepEqual(errors,[]);
 console.log('PASS: immediate form prefill and instant calendar restoration while background requests are delayed.');
}
run().catch(err=>{console.error(err);process.exitCode=1}).finally(()=>{socket?.close();browser?.kill();server?.close()})
