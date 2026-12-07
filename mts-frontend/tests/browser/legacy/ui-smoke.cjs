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
  if(data.id){const item=pending.get(data.id);pending.delete(data.id);data.error?item?.reject(data.error):item?.resolve(data.result);return}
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
 const clickText=async text=>evaluate(`(()=>{const b=[...document.querySelectorAll('button')].find(b=>b.textContent.trim()===${JSON.stringify(text)} || b.title.startsWith(${JSON.stringify(text+' ')}));if(!b)throw new Error('Missing button ${text}');b.click();return true})()`)
 const selectFilter=async(label,value)=>{await evaluate(`(()=>{const select=[...document.querySelectorAll('.ui-filter-select')].find(label=>label.querySelector('span').textContent===${JSON.stringify(label)}).querySelector('select');select.value=${JSON.stringify(value)};select.dispatchEvent(new Event('change',{bubbles:true}))})()`);await sleep(80)}
 for(const width of [390,1440]){
  await send('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:width<640})
  for(const route of ['/users','/holidays','/modules','/batches','/batch-modules','/representatives','/timetable-managers','/classes','/published-classes','/timetable']){
   await send('Page.navigate',{url:'http://127.0.0.1:4179'+route});await sleep(1000)
   assert(await evaluate('Boolean(document.querySelector(".app-shell"))'),`Page failed ${route}: ${await evaluate("document.body.innerText")} ${errors.join("; ")}`)
   assert(await evaluate('document.documentElement.scrollWidth <= innerWidth + 1'),`Horizontal page overflow ${route} at ${width}`)
   assert(await evaluate('!document.querySelector("aside .ui-control")'),'Sidebar must retain its original controls')
   assert(await evaluate('getComputedStyle(document.querySelector(".ui-page-container")).maxWidth === "1600px"'),'Page width differs from Batch Modules')
   if(route==='/users'){
    const shot=await send('Page.captureScreenshot',{format:'png'})
    fs.writeFileSync(path.join(path.resolve(__dirname, '../../..'),`ui-review-${width}.png`),Buffer.from(shot.data,'base64'))
   }
  }
  await send('Page.navigate',{url:'http://127.0.0.1:4179/holidays'});await sleep(1000)
  assert.equal(await evaluate('document.querySelectorAll("tbody tr").length'),10,'Initial holiday page size')
  await clickText('Next');await sleep(80)
  assert(await evaluate('document.body.innerText.includes("Page 2 of 4")'),'Next page failed')
  await selectFilter('Type','faculty')
  assert(await evaluate('document.body.innerText.includes("Page 1 of 2")'),'Filter must reset pagination')
  assert(await evaluate('[...document.querySelectorAll("tbody tr")].every(row=>row.textContent.includes("faculty"))'),'Type filter failed')
  await selectFilter('Year','2025')
  assert(await evaluate('[...document.querySelectorAll("tbody tr")].every(row=>row.textContent.includes("2025"))'),'Year filter failed')
  await clickText('Clear filters');await sleep(80)
  await clickText('Delete');await sleep(70)
  assert(await evaluate('Boolean(document.querySelector("[role=alertdialog]"))'),'Confirmation did not open')
  await clickText('Cancel');await sleep(70)
  assert.equal(mutations,0,'Cancel made a request')
  assert(await evaluate('Boolean(document.querySelector(".ui-toast-info"))'),'Cancel toast missing')
  await clickText('Delete');await sleep(70);await clickText('Confirm');await sleep(120)
  assert.equal(mutations,1,'Confirm must make exactly one mutation')
  assert(await evaluate('Boolean(document.querySelector(".ui-toast-success"))'),'Success toast missing')
  assert(await evaluate('getComputedStyle(document.querySelector(".ui-toast-stack")).position === "fixed"'),'Toast is not floating')
  mutations=0
  await send('Page.navigate',{url:'http://127.0.0.1:4179/classes'});await sleep(1000)
  await selectFilter('Batch','2')
  assert.equal(await evaluate('document.querySelectorAll("tbody tr").length'),1,'Batch filter failed')
  assert(await evaluate('document.querySelector("tbody").textContent.includes("Class 2")'),'Wrong batch class')
  await selectFilter('Status','draft')
  assert(await evaluate('document.body.innerText.includes("No classes match")'),'Combined filters failed')
  await clickText('Clear filters');await sleep(80)
  assert.equal(await evaluate('document.querySelectorAll("tbody tr").length'),3,'Clear filters failed')
 }
 assert.deepEqual(errors,[])
 console.log('PASS: 10 routes at mobile and desktop widths; no page overflow; confirmation cancellation/acceptance; floating success/cancel notifications; no runtime errors.')
}
run().catch(err=>{console.error(err);process.exitCode=1}).finally(()=>{socket?.close();browser?.kill();server?.close();console.log('Temporary browser profile:',profile)})
