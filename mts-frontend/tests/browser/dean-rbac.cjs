const assert = require('node:assert/strict')
const { createBrowser } = require('./support/browser.cjs')
const names = { 1:'Super Admin', 2:'System Admin', 3:'Role Manager', 6:'Lecturer' }
const permissions = ['users.view','users.create','staff.manage','dean.manage','notifications.manage','lecturer-hours.view-all','lecturer-hours.export','batches.manage']
const userFor = (id) => { const role = { id:40 + id, canonical_id:id, name:names[id] }; return { id, name:names[id], username:'regression', user_auth:'m', roles:[role], role, active_role:role, permissions } }
const options = { lecturers:[{id:21,name:'Dr A Lecturer'}], departments:[{id:5,name:'Anatomy'}], batches:[{id:35,batch_number:35}], modules:[{id:7,name:'Anatomy'}], phases:[], strands:[], academic_years:['2026'], programmes:['MBBS'] }
const report = { from:'2026-11-01', to:'2026-11-30', faculty_name:'Faculty of Medicine', summary:{ held_minutes:90,held_classes:1 }, total_lecturers:1, completed_classes:1, selected_period_minutes:90, lecturers:[{id:21,name:'Dr A Lecturer',department:'Anatomy',held_minutes:90,held_classes:1}], sessions:[{id:11,lecturer_id:21,date:'2026-11-03',start_time:'09:00',end_time:'10:30',topic:'Completed Anatomy',module:'Anatomy',department:'Anatomy',batch:35,minutes:90,state:'held'}], session_count:1, pagination:{total:1,current_page:1,per_page:20}, months:[] }
async function run() {
 const browser=await createBrowser({port:4232,debugPort:9292});const {socket,send,evaluate,until}=browser
 let activeRole=2;const requests=[];const errors=[];const manualWrites=[];const externalWrites=[];let manualRecords=[];let failOptions=false;let failManualList=true
 socket.addEventListener('message',async({data})=>{
  const event=JSON.parse(data)
  if(event.method==='Runtime.exceptionThrown') errors.push(event.params.exceptionDetails.exception?.description || event.params.exceptionDetails.text)
  if(event.method!=='Fetch.requestPaused') return
  const {request,requestId}=event.params;const url=new URL(request.url);const route=url.pathname.replace('/api','');requests.push({route,method:request.method,params:Object.fromEntries(url.searchParams)})
  let payload={success:true,data:[]},responseCode=request.method==='OPTIONS'?204:200
  if(route==='/auth/me') payload.data=userFor(activeRole)
  else if(route==='/users') payload.data=[userFor(1)]
  else if(route==='/roles') payload.data=[1,3,6].map(id=>({id:40+id,canonical_id:id,name:names[id]}))
  else if(route==='/staff') {payload.data=[{id:72,title:'Dr',first_name:'External',last_name:'Candidate',email:'candidate@example.test',is_active:true,directory_source_id:72}];payload.has_more=false}
  else if(route==='/users/assign-staff' && request.method==='POST') {
   const values=JSON.parse(request.postData);externalWrites.push(values)
   responseCode=201;const role={id:43,canonical_id:3,name:'Role Manager'}
   payload.data={id:72,name:'Dr External Candidate',username:values.username,email:values.email,user_auth:values.user_auth,is_active:true,role,roles:[role],staff_id:72,staff:{id:72,title:'Dr',first_name:'External',last_name:'Candidate'}}
  }
  else if(route==='/lecturer-hours/options') {if(failOptions){responseCode=503;payload={message:'Reporting filters temporarily unavailable.'}}else payload.data=options}
  else if(route==='/lecturer-hours') payload.data=report
  else if(route==='/staff-options') payload.data=[{id:21,title:'Dr',first_name:'A',last_name:'Lecturer',eligible_roles:[4,5,6],department:{id:5,name:'Anatomy'}}]
  else if(route==='/batches') payload.data=options.batches
  else if(route==='/modules') payload.data=options.modules
  else if(route==='/manual-teaching-hours') {
   if(request.method==='POST') {
    const values=JSON.parse(request.postData);manualWrites.push(values)
    if(manualWrites.length===1) {responseCode=422;payload={message:'Validation failed',errors:{start_time:['A recorded session overlaps this time.']}}}
    else {const record={...values,id:101,minutes:90,staff:{title:'Dr',first_name:'A',last_name:'Lecturer'}};manualRecords=[record];options.programmes.push('DDES');responseCode=201;payload={data:record}}
   } else if(request.method==='GET'&&failManualList) {failManualList=false;responseCode=503;payload={message:'Manual records temporarily unavailable.'}}
   else payload={data:manualRecords,current_page:1,last_page:1,total:manualRecords.length}
  }
  else if(route==='/dean') payload.data={id:3,name:'Existing Dean',username:'current',is_active:false,staff_id:101}
  else if(route==='/reschedule-request-notifications') payload.data={count:0,requests:[]}
  else if(route==='/notifications/admin/dashboard') payload.data={}
  else if(route==='/public/home') payload.data={batches:[],batch_modules:[],upcoming_classes:[]}
  if(request.method==='OPTIONS') responseCode=204
  await send('Fetch.fulfillRequest',{requestId,responseCode,responseHeaders:[{name:'Content-Type',value:'application/json'},{name:'Access-Control-Allow-Origin',value:'*'},{name:'Access-Control-Allow-Headers',value:'*'},{name:'Access-Control-Allow-Methods',value:'*'}],body:responseCode===204?undefined:Buffer.from(JSON.stringify(payload)).toString('base64')})
 })
 const navigate=path=>send('Page.navigate',{url:'http://127.0.0.1:4232'+path})
 const choose=async(label,text)=>{await evaluate('document.querySelector(\'button[role="combobox"][aria-label="'+label+'"]\').click()');await until('Array.from(document.querySelectorAll(\'[role="option"]\')).some(el=>el.textContent.includes('+JSON.stringify(text)+'))');await evaluate('Array.from(document.querySelectorAll(\'[role="option"]\')).find(el=>el.textContent.includes('+JSON.stringify(text)+')).click()')}
 try {
  await send('Runtime.enable');await send('Page.enable');await send('Fetch.enable',{patterns:[{urlPattern:'http://127.0.0.1:8000/*'}]});await send('Page.addScriptToEvaluateOnNewDocument',{source:'localStorage.setItem("token","rbac-browser-mock")'})
  await send('Emulation.setDeviceMetricsOverride',{width:1440,height:1000,deviceScaleFactor:1,mobile:false})
  for(const role of [2,3]) {
   activeRole=role
   for(const path of ['/users','/staff','/staff/create','/dean','/notifications']) {
    const start=requests.length;await navigate(path);await until('location.pathname === "/dashboard" && Boolean(document.querySelector(".ui-sidebar"))')
    assert.equal(await evaluate('Boolean(document.querySelector(\'.ui-sidebar a[href="/users"],.ui-sidebar a[href="/staff"],.ui-sidebar a[href="/dean"],.ui-sidebar a[href="/notifications"]\'))'),false)
    assert.equal(requests.slice(start).some(r=>['/users','/staff','/dean'].includes(r.route)),false,'Restricted page does not fetch private data: '+role+' '+path)
   }
   console.log('PASS direct URLs and sensitive navigation denied for '+names[role])
  }
  activeRole=3;failOptions=true;await navigate('/lecture-hours');await until('Boolean(document.querySelector(".faculty-hours-table tbody .faculty-hours-person"))')
  await until('document.querySelector(".faculty-hours [role=alert]")?.textContent.includes("Reporting filters temporarily unavailable")')
  failOptions=false
  await evaluate('document.querySelector(".faculty-hours [role=alert] button").click()')
  await until('!document.querySelector(".faculty-hours [role=alert]")')
  assert.equal(await evaluate('Boolean(document.querySelector(".manual-hours"))'),false)
  assert.equal(await evaluate('Boolean(document.querySelector(\'.ui-sidebar a[href="/batches"],.ui-sidebar a[href="/phases"]\'))'),true)
  await choose('Department','Anatomy');await until('Boolean(document.querySelector(".faculty-hours-table tbody .faculty-hours-person"))')
  assert.equal(requests.findLast(r=>r.route==='/lecturer-hours').params.department_id,'5')
  await evaluate('document.querySelector(".faculty-hours-person").click()');await until('document.body.innerText.includes("Individual lecturer details") && document.body.innerText.includes("Completed Anatomy")')
  assert.equal(requests.findLast(r=>r.route==='/lecturer-hours').params.lecturer_id,'21')
  await evaluate('document.querySelector(".faculty-hours-table th button").click()');await until('Boolean(document.querySelector(".faculty-hours-table tbody .faculty-hours-person"))')
  assert.equal(requests.findLast(r=>r.route==='/lecturer-hours').params.direction,'desc')
  await send('Browser.setDownloadBehavior',{behavior:'deny'})
  for (const [index,format,reportType] of [[0,'pdf','summary'],[3,'xlsx','individual']]) {
   await evaluate(`document.querySelectorAll('.faculty-hours-exports button')[${index}].click()`)
   await until(`!document.querySelectorAll('.faculty-hours-exports button')[${index}].disabled`)
   const exported=requests.findLast(r=>r.route==='/lecturer-hours/export').params
   assert.equal(exported.department_id,'5');assert.equal(exported.lecturer_id,'21');assert.equal(exported.format,format);assert.equal(exported.report,reportType)
  }
  console.log('PASS Dean report filters, sorting and lecturer details')
  await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true})
  await navigate('/lecture-hours');await until('Boolean(document.querySelector(".faculty-hours-table tbody .faculty-hours-person"))')
  assert.equal(await evaluate('document.documentElement.scrollWidth <= innerWidth + 1'),true,'Dean report fits the mobile viewport')
  await send('Emulation.setDeviceMetricsOverride',{width:1440,height:1000,deviceScaleFactor:1,mobile:false})
  const startAcademic=requests.length;await navigate('/batch-modules/create');await until(`Boolean(document.querySelector('select[name="chair_id"] option[value="21"]'))`)
  assert.equal(await evaluate('document.body.innerText.includes("Module Convener")'),true)
  assert.equal(await evaluate('document.body.innerText.includes("Batch representatives")'),false)
  assert.equal(requests.slice(startAcademic).some(r=>r.route==='/staff'),false)
  console.log('PASS Dean reuses module assignment and scoped staff selector')
  activeRole=1;await navigate('/lecture-hours');await until('Boolean(document.querySelector(".manual-hours form"))')
  assert.equal(await evaluate('Boolean(document.querySelector(\'.ui-sidebar a[href="/users"]\'))'),true)
  assert.equal(await evaluate('Boolean(document.querySelector(\'.ui-sidebar a[href="/dean"]\'))'),true)
  await until('document.querySelector(".manual-hours [role=alert]")?.textContent.includes("Manual records temporarily unavailable")')
  assert.equal(await evaluate('document.querySelector(".manual-hours").textContent.includes("No manual teaching records have been entered")'),false,'Failed requests cannot appear as an empty database')
  await evaluate('document.querySelector(".manual-hours [role=alert] button").click()')
  await until('document.querySelector(".manual-hours").textContent.includes("No manual teaching records have been entered")')
  assert.equal(await evaluate('document.querySelector(".manual-hours button[type=submit]").disabled'),true,'Manual entry requires explicit completion confirmation')
  await evaluate('document.querySelector(".manual-hours select").parentElement.querySelector("button").click()')
  await until('Boolean(document.querySelector(\'[role="option"]\'))')
  await evaluate('Array.from(document.querySelectorAll(\'[role="option"]\')).find(el=>el.textContent.includes("Dr A Lecturer")).click()')
  await evaluate(`(() => {
   const fields=[['.manual-hours-topic input','Manual completed anatomy'],['.manual-hours input[type=date]','2026-11-03']]
   for(const [selector,value] of fields) {const input=document.querySelector(selector);Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,value);input.dispatchEvent(new Event('input',{bubbles:true}))}
   for(const [index,value] of [[0,'09:00'],[1,'10:30']]) {const input=document.querySelectorAll('.manual-hours input[type=time]')[index];Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,value);input.dispatchEvent(new Event('input',{bubbles:true}))}
   document.querySelector('.manual-hours input[type=checkbox]').click()
  })()`)
  await evaluate('document.querySelector(".manual-hours button[type=submit]").click()')
  await until('document.querySelector(".manual-hours [role=alert]")?.textContent.includes("overlaps")')
  assert.equal(await evaluate('document.querySelector(".manual-hours-topic input").value'),'Manual completed anatomy','Validation failure preserves entered fields')
  await evaluate('document.querySelector(".manual-hours button[type=submit]").click()')
  await until('document.querySelector(".manual-hours [role=status]")?.textContent.includes("saved") && document.querySelector(".manual-hours tbody")?.textContent.includes("Manual completed anatomy")')
  assert.equal(manualWrites.length,2);assert.equal(manualWrites[1].confirmed,true);assert.equal(manualWrites[1].programme,'DDES');assert.equal(manualWrites[1].staff_id,'21')
  await until(`Boolean(document.querySelector('.faculty-hours select[aria-label="Programme"] option[value="DDES"]'))`)
  assert.equal(await evaluate('document.querySelector(".manual-hours button[type=submit]").disabled'),true,'Success resets confirmation for the next session')
  console.log('PASS Super manual entry confirmation, backend validation message, preserved values and successful retry')
  await navigate('/dean');await until('document.body.innerText.includes("Existing Dean")')
  assert.equal(await evaluate('document.body.innerText.includes("Account disabled")'),true)
  console.log('PASS Super Admin management navigation, manual entry and disabled Dean visibility')
  await navigate('/users');await until('Array.from(document.querySelectorAll("main button")).some(button=>button.textContent.includes("Add external user / assign roles") && !button.disabled)')
  await evaluate('Array.from(document.querySelectorAll("main button")).find(button=>button.textContent.includes("Add external user / assign roles")).click()')
  await until('Boolean(document.querySelector("[role=dialog] #account-role"))')
  await choose('Add an account role','Dean')
  await until(`Boolean(document.querySelector('[role=dialog] button[aria-label="Remove Dean role"]'))`)
  assert.equal(await evaluate(`document.querySelector('[role=dialog] button[aria-label="Remove Dean role"]').disabled`),false)
  await choose('Staff member','External Candidate')
  await evaluate(`(() => {
   for(const [name,value] of [['username','external.dean'],['email','candidate@example.test']]) {
    const input=document.querySelector('[role=dialog] input[name="'+name+'"]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,value);input.dispatchEvent(new Event('input',{bubbles:true}))
   }
  })()`)
  assert.equal(await evaluate('Boolean(document.querySelector("[role=dialog] input[name=password]"))'),false,'External accounts never collect directory passwords')
  await evaluate('document.querySelector("[role=dialog] button[type=submit]").click()')
  await until('!document.querySelector("[role=dialog]") && document.querySelector("main table tbody")?.textContent.includes("external.dean")')
  assert.equal(externalWrites.length,1);assert.equal(externalWrites[0].user_auth,'l');assert.deepEqual(externalWrites[0].role_ids.map(Number),[43]);assert.equal(externalWrites[0].staff_id,72);assert.equal(externalWrites[0].password,undefined)
  console.log('PASS external staff user can receive Dean directly through User Management roles')
  for (const width of [1440,390]) {
   await send('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:width<640})
   await navigate('/users');await until('Array.from(document.querySelectorAll("main button")).some(button=>button.textContent.includes("Add user (local login)") && !button.disabled)')
   await evaluate('Array.from(document.querySelectorAll("main button")).find(button=>button.textContent.includes("Add user (local login)")).click()')
   await until('Boolean(document.querySelector("[role=dialog] #local-staff-title"))')
   assert.equal(await evaluate('document.querySelector("[role=dialog] #local-staff-title").getBoundingClientRect().height > 0'),true,'Title is visible before selecting any role')
   assert.deepEqual(await evaluate('Array.from(document.querySelectorAll("[role=dialog] select[name=title] option")).map(option=>option.value)'),['','Prof.','Dr.','Mr.','Mrs.','Ms.'])
   await evaluate('document.querySelector("[role=dialog] #local-staff-title").click()')
   await until(`Array.from(document.querySelectorAll('[role=option]')).some(option=>option.textContent==='Prof.')`)
   await evaluate(`Array.from(document.querySelectorAll('[role=option]')).find(option=>option.textContent==='Prof.').click()`)
   await choose('Add an account role','Lecturer')
   await until('Boolean(document.querySelector("[role=dialog] input[name=first_name]"))')
   assert.equal(await evaluate('document.querySelector("[role=dialog] select[name=title]").value'),'Prof.','Title survives selection of a staff role')
   assert.equal(await evaluate('document.querySelectorAll("[role=dialog] select[name=title]").length'),1)
   console.log('PASS local user Title visible immediately and retained after role selection at '+width+'px')
  }
  assert.deepEqual(errors,[])
 } finally {await browser.close()}
}
run().catch(error=>{console.error(error);process.exitCode=1})
