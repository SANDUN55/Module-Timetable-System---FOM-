const fs = require('fs'), path = require('path'), http = require('http'), os = require('os'), { spawn } = require('child_process')
const assert = require('assert/strict')
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))
const roles = [4,5,6].map(id => ({id, canonical_id:id, name:({4:'Module Chair',5:'Timetable Manager',6:'Lecturer'})[id]})); let user = {id:1,name:'Multi Role User',username:'multi',staff:{id:11},roles,role:roles[0],active_role:null,requires_role_selection:true,permissions:[]}
const holiday = { id: 1, title: 'Test Holiday', holiday_date: '2026-10-12', type: 'public' }
let browser, server, socket
const errors = []
const edits = []
const classActions = []
const availabilityChecks = []
const historicalLecturer = {id:20,title:'Dr.',first_name:'Historical',last_name:'Lecturer'}
const debugPort = 10000 + Math.floor(Math.random()*20000)
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'mts-active-role-smoke-'))
const fixtures = { '/auth/me': user, '/holidays': [holiday], '/roles': [user.role], '/users': [user], '/classes': [], '/batch-modules': [], '/batch-representatives': [], '/staff': [] }
fixtures['/holidays'] = Array.from({length:31},(_,i)=>({id:i+1,title:`Holiday ${i+1}`,holiday_date:`${i<20?'2026':'2025'}-01-${String(i%20+1).padStart(2,'0')}`,type:i%2?'faculty':'public'}))
fixtures['/classes'] = [1,2,3,4].map(id=>({id,topic:`Class ${id}`,status:id===3?'published':id===2?'scheduled':'draft',class_date:'2026-10-12',start_time:'08:00',end_time:'09:00',activity_type_id:1,activity_type:{id:1,name:'Lecture'},staff:[],batch_module:{id,batch_id:id,module_id:id,chair_id:id===4?12:11,co_chair_id:id===3||id===4?12:11,second_manager_id:id===3?11:null,status:id===2?'completed':'draft',batch:{id,batch_number:id},module:{id,code:`MOD${id}`,name:`Module ${id}`}}}))
fixtures['/activity-types'] = [{id:1,name:'Lecture'}]
fixtures['/staff'] = [{id:21,title:'Dr.',first_name:'Current',last_name:'Lecturer',department:{id:1,name:'Anatomy'}}, {id:22,title:'Dr.',first_name:'Another',last_name:'Lecturer'}]
fixtures['/laboratories/available'] = [{id:2,name:'Test venue 2',capacity:40,is_active:true},{id:3,name:'Test venue 3',capacity:40,is_active:true}]
async function run() {
 server = http.createServer((req,res) => {
  const route = req.url.split('?')[0]; const file = path.join(path.resolve(__dirname, '../../..'),'dist', route === '/' || !path.extname(route) ? 'index.html' : route)
  if(!fs.existsSync(file)){res.writeHead(404);res.end();return}
  res.setHeader('Content-Type',file.endsWith('.js')?'application/javascript':file.endsWith('.css')?'text/css':file.endsWith('.png')?'image/png':'text/html');res.end(fs.readFileSync(file))
 }).listen(4181,'127.0.0.1')
 browser=spawn(process.env.MTS_BROWSER || 'C:/Program Files/Google/Chrome/Application/chrome.exe',['--headless=new','--disable-gpu','--no-first-run','--no-default-browser-check',`--remote-debugging-port=${debugPort}`,`--user-data-dir=${profile}`,'about:blank'],{windowsHide:true,stdio:['ignore','ignore','pipe']})
 browser.on('error',error=>errors.push(error.message)); browser.stderr.on('data',()=>{})
 let targets
 for(let i=0;i<40;i++){try{targets=await (await fetch(`http://127.0.0.1:${debugPort}/json`,{signal:AbortSignal.timeout(500)})).json();break}catch{await sleep(100)}}
 assert(targets,'Browser did not expose its debugging connection: '+errors.join('; '))
 socket=new WebSocket(targets.find(t=>t.type==='page').webSocketDebuggerUrl)
 await new Promise(resolve=>socket.addEventListener('open',resolve,{once:true}))
 let id=0; const pending=new Map()
 function send(method,params={}){return new Promise((resolve,reject)=>{const key=++id;pending.set(key,{resolve,reject});const timeout=setTimeout(()=>{if(pending.has(key)){pending.delete(key);reject(new Error('CDP timeout: '+method))}},10000);timeout.unref();socket.send(JSON.stringify({id:key,method,params}))})}
 socket.addEventListener('message',async event=>{
  const data=JSON.parse(event.data)
  if(data.id){const item=pending.get(data.id);pending.delete(data.id);data.error?item?.reject(data.error):item?.resolve(data.result);return}
  if(data.method==='Runtime.exceptionThrown')errors.push(data.params.exceptionDetails.exception?.description || data.params.exceptionDetails.text)
  if(data.method==='Fetch.requestPaused'){
   const req=data.params.request;const route=new URL(req.url).pathname.replace('/api','')
   if(req.method==='OPTIONS'){await send('Fetch.fulfillRequest',{requestId:data.params.requestId,responseCode:204,responseHeaders:[{name:'Access-Control-Allow-Origin',value:'*'},{name:'Access-Control-Allow-Headers',value:'*'},{name:'Access-Control-Allow-Methods',value:'*'}]});return}
   if(route==='/auth/active-role') {
    const active = roles.find(role=>role.id===JSON.parse(req.postData).role_id)
    assert(active,'Unassigned role requested')
    user = {...user,active_role:active,requires_role_selection:false}; fixtures['/auth/me']=user
   }
   if(route==='/laboratories/available') availabilityChecks.push(new URL(req.url).searchParams.get('exclude_class_id'))
   let responseData = route==='/auth/active-role'?user:fixtures[route] || []
   if(route==='/classes') responseData=fixtures['/classes'].filter(item=>!item.deleted)
   if(/^\/classes\/\d+\/postpone$/.test(route)) {
    const item=fixtures['/classes'].find(item=>item.id===Number(route.split('/')[2]))
    assert.equal(item.id,3,'Only the assigned action fixture should be postponed')
    assert([4,5].includes(user.active_role.id),'Read-only role postponed a class')
    item.status='postponed';responseData=item;classActions.push({role:user.active_role.id,action:'postpone'})
   }
   if (/^\/classes\/\d+$/.test(route)) {
    responseData = fixtures['/classes'].find(item=>item.id===Number(route.split('/').pop()))
    assert(responseData,'Unknown class requested')
    if (req.method==='PUT') {
     assert.equal(responseData.id,1,'Only the assigned test class should be edited')
     assert([4,5].includes(user.active_role.id),'Read-only role submitted a class edit')
     const payload=JSON.parse(req.postData)
     Object.assign(responseData,payload)
     responseData.staff=[historicalLecturer,...fixtures['/staff']].filter(person=>payload.staff_ids.includes(person.id))
     edits.push({role:user.active_role.id,id:responseData.id,payload})
    }
    if(req.method==='DELETE') {
     assert.equal(responseData.id,3,'Only the assigned action fixture should be deleted')
     assert([4,5].includes(user.active_role.id),'Read-only role deleted a class')
     responseData.deleted=true;classActions.push({role:user.active_role.id,action:'delete'})
    }
   }
   const body={success:true,data:responseData,message:'Success'}
   await send('Fetch.fulfillRequest',{requestId:data.params.requestId,responseCode:200,responseHeaders:[{name:'Content-Type',value:'application/json'},{name:'Access-Control-Allow-Origin',value:'*'}],body:Buffer.from(JSON.stringify(body)).toString('base64')})
  }
 })
 await send('Runtime.enable');await send('Page.enable');await send('Fetch.enable',{patterns:[{urlPattern:'http://127.0.0.1:8000/*'}]})
 await send('Page.addScriptToEvaluateOnNewDocument',{source:`localStorage.setItem('token','ui-test'); localStorage.setItem('user',${JSON.stringify(JSON.stringify(user))}); window.confirm=()=>{throw new Error('Native confirm used')}; window.alert=()=>{throw new Error('Native alert used')};`})
 const evaluate=async expression=>{const result=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(result.exceptionDetails)throw new Error(result.exceptionDetails.text);return result.result.value}
 const clickText=async text=>evaluate(`(()=>{const b=[...document.querySelectorAll('button')].find(b=>b.textContent.trim()===${JSON.stringify(text)} || b.title.startsWith(${JSON.stringify(text+' ')}));if(!b)throw new Error('Missing button ${text}');b.click();return true})()`)

 const waitFor=async (expression,message)=>{for(let i=0;i<50;i++){if(await evaluate(expression))return;await sleep(100)}throw new Error(message+': '+await evaluate('document.body.innerText'))}
 const open=async route=>{await send('Page.navigate',{url:'http://127.0.0.1:4181'+route});await waitFor('Boolean(document.querySelector(".app-shell") || document.body.innerText.includes("Choose your role"))','App did not load')}
 const choose=async name=>{
  await evaluate('document.querySelector("#active-role").click()')
  await waitFor('Boolean(document.querySelector("[role=listbox]"))','Role dropdown did not open')
  await evaluate('(()=>{const option=[...document.querySelectorAll("[role=option]")].find(el=>el.textContent.trim()==='+JSON.stringify(name)+'); if(!option)throw new Error("Role missing");option.click()})()')
  await waitFor('location.pathname==="/dashboard" && document.querySelector("#active-role")?.textContent.includes('+JSON.stringify(name)+')','Switch failed')
 }
 const checkEditing=async name=>{
  Object.assign(fixtures['/classes'][0],{group_name:null,staff:[historicalLecturer],remarks:'Existing remarks',laboratory_id:2,venue:'Test venue 2'})
  await open('/classes')
  await waitFor('document.querySelectorAll("tbody tr").length===4','Classes did not load')
  assert.equal(await evaluate(`document.querySelectorAll('tbody a[title="Edit class"]').length`),2,'Only assigned editable classes should have an Edit action')
  assert.equal(await evaluate(`document.querySelectorAll('tbody button[title="Delete class"]').length`),2,'Delete actions should match eligible assigned classes')
  assert.equal(await evaluate(`document.querySelectorAll('tbody button[title="Postpone class"]').length`),2,'Postpone actions should match eligible assigned classes')
  await evaluate(`document.querySelector('a[href="/classes/1/edit"]').click()`)
  await waitFor('Boolean(document.querySelector("input[name=topic]"))','Edit dialog did not load its dependencies')
  await waitFor('document.querySelector("#edit-laboratory-help")?.textContent.includes("This venue will be reserved")','Existing venue did not finish checking')
  assert.equal(await evaluate('document.querySelectorAll(".app-shell").length'),1,'Background layout should remain mounted once')
  assert(await evaluate(`Boolean(document.querySelector('[role="dialog"][aria-labelledby="edit-class-title"]'))`),'Admin edit dialog is missing')
  assert(await evaluate('!document.querySelector(".class-type-toggle, .class-create-page")'),'Edit dialog uses the Add class UI')
  assert.equal(await evaluate('document.querySelector("textarea[name=remarks]").value'),'Existing remarks','Existing remarks were not loaded')
  assert(await evaluate(`document.querySelector('[role="dialog"]').textContent.includes('Historical Lecturer')`),'Existing unavailable lecturer was not retained')
  assert.equal(await evaluate(`document.querySelector('select[name="laboratory_id"]').value`),'2','Existing venue was not retained')
  const setField=async(selector,value)=>evaluate(`(()=>{const input=document.querySelector(${JSON.stringify(selector)});Object.getOwnPropertyDescriptor(input.tagName==='TEXTAREA'?HTMLTextAreaElement.prototype:HTMLInputElement.prototype,'value').set.call(input,${JSON.stringify(value)});input.dispatchEvent(new Event('input',{bubbles:true}))})()`)
  await setField('input[name=group_name]','Group A updated')
  await setField('textarea[name=remarks]','Updated remarks')
  await setField('#edit-lecturer-search','Current')
  await evaluate(`(()=>{const label=[...document.querySelectorAll('[aria-label="Available lecturers"] label')].find(item=>item.textContent.includes('Dr. Current Lecturer'));if(!label)throw new Error('Eligible lecturer missing');label.querySelector('input[type=checkbox]').click()})()`)
  await waitFor('document.querySelector("#edit-lecturer-picker-title").closest("section").textContent.includes("2 selected")','Lecturer was not added')
  await evaluate(`document.querySelector('button[aria-label="Remove Dr. Historical Lecturer"]').click()`)
  await waitFor(`!document.querySelector('[role="dialog"]').textContent.includes('Historical Lecturer')`,'Lecturer was not removed')
  await evaluate('document.querySelector("#edit-laboratory").click()')
  await waitFor('Boolean(document.querySelector("[role=listbox]"))','Venue selector did not open')
  await evaluate(`(()=>{const option=[...document.querySelectorAll('[role=option]')].find(item=>item.textContent.includes('Test venue 3'));if(!option)throw new Error('Available venue missing');option.click()})()`)
  await waitFor(`document.querySelector('select[name="laboratory_id"]').value==='3'`,'Venue selection did not update')
  const topic=name+' updated'
  await evaluate(`(()=>{const input=document.querySelector('input[name=topic]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,${JSON.stringify(topic)});input.dispatchEvent(new Event('input',{bubbles:true}))})()`)
  await setField('input[name=end_time]','07:00')
  const editCount=edits.length
  await waitFor(`document.querySelector('#edit-laboratory-help').textContent.includes('End time must be after start time')`,'Invalid time range was not rejected')
  assert(await evaluate(`[...document.querySelectorAll('button')].find(item=>item.textContent.trim()==='Update Class').disabled`),'Saving an invalid venue schedule was not blocked')
  assert.equal(edits.length,editCount,'Invalid times were submitted')
  await setField('input[name=end_time]','09:00')
  await waitFor('document.querySelector("#edit-laboratory-help")?.textContent.includes("This venue will be reserved")','Venue did not recheck the valid schedule')
  assert(await evaluate('document.documentElement.scrollWidth <= innerWidth + 1'),'Edit dialog overflows the viewport')
  if(name==='Module Chair'){
   const width=await evaluate('innerWidth')
   await evaluate(`document.querySelector('[role="dialog"] fieldset').scrollTop=0`)
   const screenshot=await send('Page.captureScreenshot',{format:'png'})
   fs.writeFileSync(path.join(path.resolve(__dirname, '../../..'),'../.tmp',`edit-class-${width}.png`),Buffer.from(screenshot.data,'base64'))
  }
  await clickText('Update Class')
  await waitFor('location.pathname==="/classes" && !document.querySelector("input[name=topic]")','Class edit did not save and close')
  assert.equal(fixtures['/classes'][0].topic,topic,'Changed topic was not submitted')
  assert.equal(fixtures['/classes'][0].group_name,'Group A updated','Changed group name was not submitted')
  assert.equal(fixtures['/classes'][0].remarks,'Updated remarks','Changed remarks were not submitted')
  assert.deepEqual(fixtures['/classes'][0].staff_ids,[21],'Lecturer selections were not submitted')
  assert.equal(fixtures['/classes'][0].laboratory_id,3,'Changed venue was not submitted')
  assert.equal(fixtures['/classes'][0].venue,'Test venue 3','Venue name was not retained')
  await open('/published-classes')
  await waitFor(`Boolean(document.querySelector('a[href="/classes/3/edit"]'))`,'Published class edit action missing')
  assert(await evaluate(`Boolean(document.querySelector('button[title="Delete class"]') && document.querySelector('button[title="Postpone class"]'))`),'Published class actions are missing')
  await open('/classes')
  await waitFor('document.querySelectorAll("tbody tr").length===4','Classes did not reload for actions')
  await evaluate(`(()=>{const row=[...document.querySelectorAll('tbody tr')].find(item=>item.textContent.includes('Class 3'));row.querySelector('button[title="Postpone class"]').click()})()`)
  await waitFor('Boolean(document.querySelector("[role=alertdialog]"))','Postpone confirmation did not open')
  await clickText('Confirm')
  await waitFor(`[...document.querySelectorAll('tbody tr')].some(item=>item.textContent.includes('Class 3') && item.textContent.includes('Postponed'))`,'Postpone did not update the class')
  await evaluate(`(()=>{const row=[...document.querySelectorAll('tbody tr')].find(item=>item.textContent.includes('Class 3'));row.querySelector('button[title="Delete class"]').click()})()`)
  await waitFor('Boolean(document.querySelector("[role=alertdialog]"))','Delete confirmation did not open')
  await clickText('Confirm')
  await waitFor(`document.querySelectorAll('tbody tr').length===3 && ![...document.querySelectorAll('tbody tr')].some(item=>item.textContent.includes('Class 3'))`,'Delete did not remove the class')
  assert.equal(fixtures['/classes'][2].deleted,true,'Delete request was not sent')
  Object.assign(fixtures['/classes'][2],{deleted:false,status:'published'})
  await send('Page.navigate',{url:'http://127.0.0.1:4181/classes/1/edit'})
  await waitFor('Boolean(document.querySelector("input[name=topic]"))','Direct edit route denied the assigned role')
  assert.equal(await evaluate('document.querySelector("input[name=group_name]").value'),'Group A updated','Existing group class did not load its saved group name')
  await clickText('Cancel')
  await waitFor('location.pathname==="/classes" && Boolean(document.querySelector(".app-shell"))','Direct edit cancellation failed')
  await send('Page.navigate',{url:'http://127.0.0.1:4181/classes/4/edit'})
  await waitFor('document.body.innerText.includes("outside your assignment")','Unassigned class edit was not blocked')
  assert(await evaluate('!document.querySelector("input[name=topic]")'),'Unassigned class edit form was shown')
  await clickText('Close')
  await waitFor('location.pathname==="/classes" && Boolean(document.querySelector(".app-shell"))','Access error did not close')
 }
 for(const width of [390,1440]){
  user={...user,active_role:null,requires_role_selection:true};fixtures['/auth/me']=user
  await send('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:width<640})
  await open('/users')
  await waitFor('location.pathname==="/select-role"','Unselected user reached a protected page')
  await clickText('Lecturer')
  await waitFor('Boolean(document.querySelector(".app-shell"))','Lecturer dashboard failed')
  assert(await evaluate('document.querySelector("#active-role").textContent.includes("Lecturer")'))
  assert(await evaluate('![...document.querySelectorAll("aside a")].some(a=>a.getAttribute("href")==="/users")'),'Lecturer has admin navigation')
  assert(await evaluate('document.documentElement.scrollWidth <= innerWidth + 1'),'Mobile role header overflows')
  await choose('Timetable Manager')
  await checkEditing('Timetable Manager')
  assert(await evaluate('[...document.querySelectorAll("aside a")].some(a=>a.getAttribute("href")?.startsWith("/classes/create"))'),'Manager cannot create classes')
  await open('/classes/create')
  await waitFor('location.pathname==="/classes/create" && Boolean(document.querySelector("#active-role"))','Manager create route failed')
  await choose('Lecturer')
  await evaluate('history.back()');await sleep(200)
  assert(await evaluate('location.pathname!=="/classes/create"'),'Back navigation bypassed role guard')
  await open('/users');await waitFor('location.pathname==="/dashboard"','Direct admin URL bypassed guard')
  await choose('Module Chair')
  await checkEditing('Module Chair')
  assert(await evaluate('[...document.querySelectorAll("aside a")].some(a=>a.getAttribute("href")==="/timetable-managers")'),'Chair manager navigation missing')
  assert(await evaluate('[...document.querySelectorAll("aside a")].some(a=>a.getAttribute("href")==="/tentative-timetable")'),'Chair tentative classes navigation missing')
  await open('/tentative-timetable')
  await waitFor('location.pathname==="/tentative-timetable" && document.querySelectorAll("tbody tr").length===3','Chair tentative classes route failed')
  assert.equal(await evaluate(`document.querySelectorAll('button[title="Publish class"]').length`),1,'Chair should only publish classes in eligible modules')
  assert(await evaluate(`document.querySelector('input[aria-label="Select Class 2 for batch 2"]').disabled`),'Completed module must not be selectable')
  assert.equal(await evaluate(`document.querySelectorAll('tbody a[title="Edit class"]').length`),1,'Chair should only edit eligible assigned tentative classes')
  assert.equal(await evaluate(`document.querySelectorAll('tbody button[title="Delete class"]').length`),1,'Tentative delete actions should be limited to eligible assigned classes')
  assert.equal(await evaluate(`document.querySelectorAll('tbody button[title="Postpone class"]').length`),1,'Tentative postpone actions should be limited to eligible assigned classes')
  await evaluate('document.querySelector("input[type=checkbox]").click()')
  await waitFor('document.body.innerText.includes("1 selected")','Select all included ineligible classes')
  await open('/dashboard');assert(await evaluate('document.querySelector("#active-role").textContent.includes("Module Chair")'),'Refresh did not restore role')
  user={...user,roles:[roles[2]],active_role:null,requires_role_selection:true};fixtures['/auth/me']=user
  await evaluate('window.dispatchEvent(new Event("mts-role-required"))')
  await waitFor('location.pathname==="/select-role"','Role revocation did not request reselection')
  await clickText('Lecturer');await waitFor('Boolean(document.querySelector(".app-shell"))','Reselection failed')
  await evaluate(`document.querySelector('button[title="Sign out"]').click()`)
  await waitFor('localStorage.getItem("token")===null && localStorage.getItem("user")===null','Logout left authentication state')
  await evaluate('localStorage.setItem("token","ui-test")')
  user={...user,roles,active_role:null,requires_role_selection:true};fixtures['/auth/me']=user
 }
 assert.deepEqual(errors,[])
 assert.equal(edits.length,4,'Both roles should save edits at both viewport sizes')
 assert.equal(classActions.length,8,'Both roles should confirm postpone and delete at both viewport sizes')
 assert(availabilityChecks.includes('1'),'Venue availability did not exclude the current class')
 console.log('Active role browser smoke passed at mobile and desktop widths: admin-style edit dialog, real venue choices and retained reservation, lecturer picker, scoped Edit/Delete/Postpone actions, confirmations, role switching, revocation, and logout.')
}
run().catch(error=>{console.error(error);process.exitCode=1}).finally(async()=>{socket?.close();browser?.kill();server?.close();})
