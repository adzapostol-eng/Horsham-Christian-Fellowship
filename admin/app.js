{
const $=s=>document.querySelector(s);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const uid=p=>p+'-'+Date.now().toString(36)+Math.random().toString(36).slice(2,7);
const pad=n=>String(n).padStart(2,'0');
const iso=d=>`${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
const parse=s=>{const[y,m,d]=String(s).split('-').map(Number);return new Date(y,(m||1)-1,d||1)};
const addDays=(s,n)=>{const d=parse(s);d.setDate(d.getDate()+n);return iso(d)};
const today=()=>iso(new Date());
const weekStart=s=>{const d=parse(s);d.setDate(d.getDate()-d.getDay());return iso(d)};
const fmtDay=(s,o={weekday:'short',month:'short',day:'numeric'})=>parse(s).toLocaleDateString(undefined,o);
const fmtTime=t=>{if(!t)return'';const[h,m]=t.split(':').map(Number);return new Date(2000,0,1,h,m).toLocaleTimeString([], {hour:'numeric',minute:'2-digit'})};
const byName=(a,b)=>String(a.name).localeCompare(String(b.name));
const COLORS=['#c2412d','#2f6fd6','#7a3db8','#d18a00','#1f8a70','#b0306a','#3b6e8f','#8a5a2b'];
const SCHED=['units','people','slots'];
const COLS=[...SCHED,'members','families','groups','events','attendance'];
const S=Object.fromEntries(COLS.map(c=>[c,new Map]));
let mode='loading',SITE={},ME=null,PERMS={role:'admin',label:'Administrator',caps:['schedule','people','giving','analytics','settings','team','desk']},ROLES={};
const can=(...c)=>c.some(x=>PERMS.caps.includes(x));
const VIEWCAP={today:['schedule','desk','people'],schedule:['schedule'],ministries:['schedule'],volunteers:['schedule'],checkin:['schedule','desk'],badges:['schedule','desk','people'],members:['people','desk'],attendance:['people','desk'],groups:['people'],events:['people'],team:['people'],website:['settings'],messages:['people'],giving:['giving'],analytics:['analytics'],settings:['schedule','people','giving','analytics','settings','desk','team']};
const canView=v=>can(...(VIEWCAP[v]||['team']));
const st={view:'today',week:weekStart(today()),filter:'',openOnly:false,unit:null,collapsed:new Set,q:'',vf:''};
const CLIENT=uid('c');

/* ---------- storage: the server's REST API, with live updates over Server-Sent Events ---------- */
const H={'Content-Type':'application/json','X-Requested-With':'flock'};
async function api(path,opts={}){const r=await fetch(path,{credentials:'same-origin',...opts,headers:{...H,...(opts.headers||{})}});if(r.status===401){location.href='/admin/login';throw new Error('Signed out')}const d=await r.json().catch(()=>({}));if(!r.ok)throw new Error(d.error||('Error '+r.status));return d}
let pending=[],flushT=0,flushing=Promise.resolve();
function queueOp(col,id,data){pending.push({col,id,data});clearTimeout(flushT);flushT=setTimeout(()=>{flushing=flushing.then(flush)},0)}
async function flush(){const ops=pending;pending=[];if(!ops.length)return;try{await api('/api/admin/bulk',{method:'POST',body:JSON.stringify({ops,client:CLIENT})})}catch(e){toast('Could not save: '+e.message+'. Reloading the latest data.');reloadAll()}}
function put(c,o){o=JSON.parse(JSON.stringify(o));S[c].set(o.id,o);paint();queueOp(c,o.id,o)}
function del(c,id){S[c].delete(id);paint();queueOp(c,id,null)}
function snapshotAll(){return Object.fromEntries(COLS.map(c=>[c,new Map([...S[c]].map(([k,v])=>[k,JSON.parse(JSON.stringify(v))]))]))}
function restore(snap){for(const c of COLS){for(const id of [...S[c].keys()])if(!snap[c].has(id))del(c,id);for(const [id,o] of snap[c]){if(JSON.stringify(S[c].get(id))!==JSON.stringify(o))put(c,o)}}}
function undoable(msg,fn){const snap=snapshotAll();fn();toast(msg,()=>restore(snap))}

/* ---------- helpers ---------- */
const units=()=>[...S.units.values()];
const kids=id=>units().filter(u=>(u.parentId||null)===(id||null)&&(id||!u.parentId||!S.units.has(u.parentId))).sort(byName);
const roots=()=>units().filter(u=>!u.parentId||!S.units.has(u.parentId)).sort(byName);
const children=id=>units().filter(u=>u.parentId===id).sort(byName);
function descIds(id,seen=new Set){if(seen.has(id))return[];seen.add(id);const out=[id];for(const k of children(id))out.push(...descIds(k.id,seen));return out}
function chain(id){const a=[];let u=S.units.get(id),g=0;while(u&&g++<30){a.unshift(u);u=S.units.get(u.parentId)}return a}
const color=id=>{const c=chain(id);for(let i=c.length-1;i>=0;i--)if(c[i].color)return c[i].color;return '#7a4a5a'};
const uname=id=>S.units.get(id)?.name||'Unassigned';
const pname=id=>S.people.get(id)?.name||'Removed person';
const initials=n=>String(n||'?').split(/\s+/).map(w=>w[0]).slice(0,2).join('').toUpperCase();
const pcolor=id=>{let h=0;for(const ch of String(id))h=(h*31+ch.charCodeAt(0))>>>0;return COLORS[h%COLORS.length]};
const members=id=>{const ids=new Set(descIds(id));return [...S.people.values()].filter(p=>(p.unitIds||[]).some(u=>ids.has(u))).sort(byName)};
const direct=id=>[...S.people.values()].filter(p=>(p.unitIds||[]).includes(id)).sort(byName);
const sortSlots=a=>a.sort((x,y)=>(x.date+x.start+x.title).localeCompare(y.date+y.start+y.title)||uname(x.unitId).localeCompare(uname(y.unitId))||String(x.role).localeCompare(String(y.role)));
const slotsIn=(a,b,unitSet)=>sortSlots([...S.slots.values()].filter(s=>s.date>=a&&s.date<=b&&(!unitSet||unitSet.has(s.unitId))));
const live=s=>(s.assigned||[]).filter(a=>a.st!=='declined');
const openOf=s=>Math.max(0,(+s.needed||0)-live(s).length);
const overlap=(a,b)=>a.date===b.date&&a.start<(b.end||'23:59')&&b.start<(a.end||'23:59');
function conflicts(p,s){
  const f=[];
  if((p.blackouts||[]).includes(s.date))f.push(['bad','Unavailable']);
  for(const o of S.slots.values())if(o.id!==s.id&&overlap(o,s)&&live(o).some(a=>a.p===p.id)){f.push(['bad','Busy: '+(o.role||uname(o.unitId))]);break}
  return f}
function load30(pid,date){const a=addDays(date,-28),b=addDays(date,28);let n=0;for(const s of S.slots.values())if(s.date>=a&&s.date<=b&&live(s).some(x=>x.p===pid))n++;return n}
function nextServe(pid){const t=today();return sortSlots([...S.slots.values()].filter(s=>s.date>=t&&live(s).some(a=>a.p===pid)))[0]}
const unitOptions=(sel,exclude=new Set,blank)=>{let h=blank?`<option value="">${esc(blank)}</option>`:'';const walk=(list,d)=>{for(const u of list){if(exclude.has(u.id))continue;h+=`<option value="${esc(u.id)}" ${u.id===sel?'selected':''}>${'\u00a0\u00a0\u00a0'.repeat(d)}${esc(u.name)}${u.kind==='group'?' (group)':''}</option>`;walk(children(u.id),d+1)}};walk(roots(),0);return h};

/* ---------- toast ---------- */
let tt;
function toast(msg,undo){const t=$('#toast');$('#toastMsg').textContent=msg;const b=$('#toastBtn');b.hidden=!undo;b.onclick=()=>{undo&&undo();t.classList.remove('show')};t.classList.add('show');clearTimeout(tt);tt=setTimeout(()=>t.classList.remove('show'),undo?7000:4000)}

/* ---------- dialog ---------- */
const dlg=$('#dlg'),dlgf=$('#dlgf');
let dlgSubmit=null,dlgRefresh=null;
function openDlg(title,body,{ok='Save',onOk,left='',refresh}={}){
  dlgSubmit=onOk;dlgRefresh=refresh||null;
  dlgf.innerHTML=`<div class="dh"><h2>${esc(title)}</h2><button type="button" class="btn g i" data-close aria-label="Close">✕</button></div><div class="db">${body}</div><div class="df">${left}<button type="button" class="btn" data-close>${onOk?'Cancel':'Done'}</button>${onOk?`<button type="submit" class="btn p">${esc(ok)}</button>`:''}</div>`;
  if(!dlg.open)dlg.showModal();
  dlgf.querySelector('.db input:not([type=checkbox]):not([type=radio]),.db select')?.focus()}
function closeDlg(){dlgRefresh=null;dlg.close()}
dlgf.addEventListener('click',e=>{if(e.target.closest('[data-close]')){e.preventDefault();closeDlg()}});
dlgf.addEventListener('submit',e=>{e.preventDefault();if(!dlgSubmit)return closeDlg();const fd=new FormData(dlgf);if(dlgSubmit(fd,dlgf)!==false)closeDlg()});
dlg.addEventListener('close',()=>{dlgRefresh=null});
function confirmDlg(title,text,ok,fn){openDlg(title,`<p style="margin:0">${esc(text)}</p>`,{ok,onOk:()=>{fn()}})}

/* ---------- forms ---------- */
function shiftForm(s,preset={}){
  const isNew=!s;s=s||{id:uid('s'),date:preset.date||today(),start:'09:00',end:'10:30',title:'',unitId:preset.unitId||roots()[0]?.id||'',role:'',needed:2,notes:'',assigned:[]};
  openDlg(isNew?'New shift':'Edit shift',`
   <label>Event<input name="title" id="f-title" required value="${esc(s.title)}" placeholder="Sunday 9:00 service" list="titles"></label>
   <datalist id="titles">${[...new Set([...S.slots.values()].map(x=>x.title))].slice(0,40).map(t=>`<option value="${esc(t)}">`).join('')}</datalist>
   <div class="three"><label>Date<input type="date" name="date" id="f-date" required value="${esc(s.date)}"></label><label>Starts<input type="time" name="start" id="f-start" required value="${esc(s.start)}"></label><label>Ends<input type="time" name="end" id="f-end" value="${esc(s.end)}"></label></div>
   <label>Ministry or group<select name="unitId" id="f-unit" required>${unitOptions(s.unitId)}</select></label>
   <div class="two"><label>Role<input name="role" id="f-role" required value="${esc(s.role)}" placeholder="Greeter"></label><label>Volunteers needed<input type="number" min="1" max="99" name="needed" id="f-needed" required value="${esc(s.needed)}"></label></div>
   <label>Notes<textarea name="notes" id="f-notes" placeholder="Arrive 30 minutes early">${esc(s.notes)}</textarea></label>
   ${isNew?`<div class="two"><label>Repeat<select name="rep" id="f-rep"><option value="0">Does not repeat</option><option value="7">Every week</option><option value="14">Every 2 weeks</option></select></label><label>For how many weeks<input type="number" name="n" id="f-n" min="1" max="52" value="8"></label></div>`:''}`,
   {ok:isNew?'Create shift':'Save',left:isNew?'':`<button type="button" class="btn d left" id="delShift">Delete</button>`,onOk:fd=>{
     const o={...s,title:fd.get('title').trim(),date:fd.get('date'),start:fd.get('start'),end:fd.get('end')||'',unitId:fd.get('unitId'),role:fd.get('role').trim(),needed:Math.max(1,+fd.get('needed')||1),notes:fd.get('notes').trim()};
     if(o.end&&o.end<=o.start){toast('End time must be after the start.');return false}
     const rep=+fd.get('rep')||0,n=Math.min(52,Math.max(1,+fd.get('n')||1));
     if(isNew&&rep){const series=uid('series');const cnt=rep===14?Math.ceil(n/2):n;for(let i=0;i<cnt;i++)put('slots',{...o,id:uid('s'),series,date:addDays(o.date,i*rep),assigned:[]});toast(`Created ${cnt} shifts.`)}
     else{put('slots',o);toast(isNew?'Shift created.':'Shift saved.')}
   }});
  if(!isNew)$('#delShift').onclick=()=>{closeDlg();undoable('Shift deleted.',()=>del('slots',s.id))}}

function assignDlg(id){
  let showAll=false,q='';
  const draw=()=>{
    const s=S.slots.get(id);if(!s)return closeDlg();
    const pool=showAll?[...S.people.values()].sort(byName):members(s.unitId);
    const list=pool.filter(p=>!q||p.name.toLowerCase().includes(q));
    const asg=new Map((s.assigned||[]).map(a=>[a.p,a]));
    const body=`<div><b>${esc(s.role)}</b> · ${esc(uname(s.unitId))}<div class="muted" style="font-size:14px">${esc(s.title)} — ${esc(fmtDay(s.date))}, ${esc(fmtTime(s.start))}${s.end?'–'+esc(fmtTime(s.end)):''}</div></div>
     <div class="sh" style="margin:0"><span class="fill ${openOf(s)?'short':'full'}">${live(s).length} of ${esc(s.needed)} filled</span><button type="button" class="btn s" id="aAuto" ${openOf(s)?'':'disabled'}>Auto-fill open spots</button></div>
     <div class="two"><input type="search" id="aQ" placeholder="Search people" value="${esc(q)}" aria-label="Search people"><label class="chk"><input type="checkbox" id="aAll" ${showAll?'checked':''}>Show everyone</label></div>
     <div class="picks" id="aList">${list.length?list.map(p=>{const a=asg.get(p.id),f=conflicts(p,s),n=load30(p.id,s.date);
       return `<button type="button" class="pick ${a&&a.st!=='declined'?'on':''}" data-p="${esc(p.id)}"><span class="av" style="--c:${pcolor(p.id)}">${esc(initials(p.name))}</span><div>${esc(p.name)}<small>${n} shift${n===1?'':'s'} within 4 weeks${showAll&&!members(s.unitId).includes(p)?' · not on this team':''}</small></div>${a?`<span class="flag ${a.st==='declined'?'bad':a.st==='pending'?'warn':'ok'}">${esc(a.st)}</span>`:f.map(x=>`<span class="flag ${x[0]}">${esc(x[1])}</span>`).join('')}</button>`}).join(''):`<div class="empty">No one on this team yet. Tick “Show everyone” or add members on the Ministries page.</div>`}</div>
     <p class="note" style="margin:0">Tap a name to add or remove them. New assignments start as pending until confirmed.</p>`;
    const db_=dlgf.querySelector('.db');
    if(dlg.open&&db_&&dlgRefresh){const y=$('#aList')?.scrollTop||0;db_.innerHTML=body;$('#aList').scrollTop=y}else openDlg('Assign volunteers',body,{refresh:draw});
    $('#aQ').oninput=e=>{q=e.target.value.toLowerCase();const pos=e.target.selectionStart;draw();const i=$('#aQ');i.focus();i.setSelectionRange(pos,pos)};
    $('#aAll').onchange=e=>{showAll=e.target.checked;draw()};
    $('#aAuto').onclick=()=>{autoFill(id);draw()};
    $('#aList').onclick=e=>{const b=e.target.closest('[data-p]');if(!b)return;const s2={...S.slots.get(id)};const pid=b.dataset.p;const ex=(s2.assigned||[]).find(a=>a.p===pid);
      s2.assigned=ex?s2.assigned.filter(a=>a.p!==pid):[...(s2.assigned||[]),{p:pid,st:'pending'}];put('slots',s2);draw()};
  };
  draw()}
function autoFill(id){
  const s={...S.slots.get(id)};let open=openOf(s);if(!open)return;
  const taken=new Set((s.assigned||[]).map(a=>a.p));
  const cand=members(s.unitId).filter(p=>!taken.has(p.id)&&!conflicts(p,s).length).map(p=>({p,n:load30(p.id,s.date),r:Math.random()})).sort((a,b)=>a.n-b.n||a.r-b.r);
  const add=cand.slice(0,open).map(c=>({p:c.p.id,st:'pending'}));
  if(!add.length){toast('No available team members left for this shift.');return}
  s.assigned=[...(s.assigned||[]),...add];put('slots',s);toast(`Added ${add.map(a=>pname(a.p)).join(', ')}.`)}
function cycle(id,pid){const s={...S.slots.get(id)};s.assigned=(s.assigned||[]).map(a=>a.p===pid?{...a,st:{pending:'confirmed',confirmed:'declined',declined:'pending'}[a.st]||'pending'}:a);put('slots',s)}
function unassign(id,pid){const s={...S.slots.get(id)};s.assigned=(s.assigned||[]).filter(a=>a.p!==pid);undoable(pname(pid)+' removed from shift.',()=>put('slots',s))}

function unitForm(u,preset={}){
  const isNew=!u;u=u||{id:uid('u'),name:'',kind:preset.kind||'ministry',parentId:preset.parentId||null,leaderId:null,description:'',color:null};
  const ex=new Set(isNew?[]:descIds(u.id));
  const def=isNew?COLORS[roots().length%COLORS.length]:u.color||COLORS[0];
  const ppl=[...S.people.values()].sort(byName);
  let pic=u.image||'';
  openDlg(isNew?(preset.parentId?(u.kind==='group'?'New group':'New sub-ministry'):'New ministry'):'Edit '+(u.kind==='group'?'group':'ministry'),`
   <label>Name<input name="name" id="u-name" required value="${esc(u.name)}" placeholder="${u.kind==='group'?'Greeters':'Hospitality'}"></label>
   <div><div style="font-weight:600;font-size:14px;margin-bottom:6px">Type</div><div class="seg"><label><input type="radio" name="kind" value="ministry" ${u.kind!=='group'?'checked':''}>Ministry</label><label><input type="radio" name="kind" value="group" ${u.kind==='group'?'checked':''}>Group or team</label></div></div>
   <label>Belongs to<select name="parentId" id="u-parent">${unitOptions(u.parentId,ex,'Nothing — top-level ministry')}</select></label>
   <label>Leader<select name="leaderId" id="u-lead"><option value="">No leader yet</option>${ppl.map(p=>`<option value="${esc(p.id)}" ${p.id===u.leaderId?'selected':''}>${esc(p.name)}</option>`).join('')}</select></label>
   <div><div style="font-weight:600;font-size:14px;margin-bottom:6px">Banner or logo <span class="muted" style="font-weight:500">shown at the top of its page on the website</span></div><div style="display:flex;gap:12px;align-items:center;flex-wrap:wrap"><div id="uPicBox" style="width:160px;height:72px;border-radius:10px;background:#f3eee9;display:grid;place-items:center;overflow:hidden">${pic?`<img src="${esc(pic)}" alt="" style="width:100%;height:100%;object-fit:cover">`:'<span class="muted" style="font-size:13px">No picture</span>'}</div><label class="btn s" style="cursor:pointer;margin:0">Upload<input type="file" accept="image/png,image/jpeg,image/webp" id="uPic" hidden></label><button type="button" class="btn s g" id="uPicX" ${pic?'':'hidden'}>Remove</button></div></div>
   <fieldset style="border:1px solid #e5e0da;border-radius:12px;padding:12px;margin:0"><legend style="font-weight:600;font-size:14px;padding:0 6px">Public contact <span class="muted" style="font-weight:500">shown on the website so people can email the leader</span></legend><div class="form"><label>Contact name<input name="contactName" maxlength="80" value="${esc(u.contactName||'')}" placeholder="e.g. Sarah Jones, Youth leader"></label><div class="two"><label>Email<input type="email" name="contactEmail" maxlength="120" value="${esc(u.contactEmail||'')}"></label><label>Phone <span class="muted" style="font-weight:500">optional</span><input type="tel" name="contactPhone" maxlength="40" value="${esc(u.contactPhone||'')}"></label></div></div></fieldset>
   <label>Description<textarea name="description" id="u-desc">${esc(u.description)}</textarea></label>
   <div><div style="font-weight:600;font-size:14px;margin-bottom:6px">Colour <span class="muted" style="font-weight:500">(sub-ministries and groups inherit it unless set)</span></div><div class="sw">${COLORS.map((c,i)=>`<label><input type="radio" name="color" value="${c}" ${(u.color?c===u.color:!u.parentId&&c===def)?'checked':''} aria-label="Colour ${i+1}"><span style="--c:${c}"></span></label>`).join('')}<label><input type="radio" name="color" value="" ${!u.color&&(u.parentId)?'checked':''} aria-label="Inherit colour"><span style="--c:var(--panel);border-color:var(--line)"></span></label></div></div>`,
   {ok:isNew?'Create':'Save',left:isNew?'':`<button type="button" class="btn d left" id="delUnit">Delete</button>`,onOk:fd=>{
     const o={...u,image:pic,name:fd.get('name').trim(),kind:fd.get('kind')||'ministry',parentId:fd.get('parentId')||null,leaderId:fd.get('leaderId')||null,contactName:fd.get('contactName').trim(),contactEmail:fd.get('contactEmail').trim(),contactPhone:fd.get('contactPhone').trim(),description:fd.get('description').trim(),color:fd.get('color')||null};
     if(!o.name)return false;
     put('units',o);st.unit=o.id;if(o.parentId)st.collapsed.delete(o.parentId);toast(isNew?o.name+' created.':'Saved.');if(st.view!=='ministries')location.hash='ministries'
   }});
  const pb=()=>{$('#uPicBox').innerHTML=pic?`<img src="${esc(pic)}" alt="" style="width:100%;height:100%;object-fit:cover">`:'<span class="muted" style="font-size:13px">No picture</span>';$('#uPicX').hidden=!pic};
  $('#uPic').onchange=e=>{const f=e.target.files[0];if(!f)return;const fr=new FileReader();fr.onload=()=>{const im=new Image();im.onerror=()=>toast('That file is not a picture we can read.');im.onload=()=>{
    const sc=Math.min(1,1200/Math.max(im.naturalWidth,im.naturalHeight)),c=document.createElement('canvas');c.width=Math.max(1,Math.round(im.naturalWidth*sc));c.height=Math.max(1,Math.round(im.naturalHeight*sc));
    const g=c.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,c.width,c.height);g.drawImage(im,0,0,c.width,c.height);
    let out=c.toDataURL('image/jpeg',0.82);for(let q=0.7;out.length>240000&&q>0.3;q-=0.1)out=c.toDataURL('image/jpeg',q);
    if(out.length>260000)return toast('That picture is too large. Try a smaller one.');pic=out;pb()};im.src=fr.result};fr.readAsDataURL(f)};
  $('#uPicX').onclick=()=>{pic='';pb()};
  if(!isNew)$('#delUnit').onclick=()=>{closeDlg();removeUnit(u.id)}}
function removeUnit(id){
  const u=S.units.get(id);if(!u)return;const ks=children(id),up=u.parentId&&S.units.has(u.parentId)?u.parentId:null;
  confirmDlg('Delete '+u.name+'?',`${ks.length?`Its ${ks.length} sub-ministr${ks.length===1?'y and group':'ies and groups'} will move up to ${up?uname(up):'the top level'}. `:''}${slotsIn('0000','9999',new Set([id])).length?`Its shifts will move to ${up?uname(up):'no ministry'}. `:''}Members stay in the directory.`,'Delete',()=>{
    undoable(u.name+' deleted.',()=>{
      for(const k of ks)put('units',{...k,parentId:up,color:k.color||(!up?u.color:null)});
      for(const s of S.slots.values())if(s.unitId===id){if(up)put('slots',{...s,unitId:up});else del('slots',s.id)}
      for(const p of S.people.values())if((p.unitIds||[]).includes(id))put('people',{...p,unitIds:p.unitIds.filter(x=>x!==id)});
      del('units',id);st.unit=up||roots().find(r=>r.id!==id)?.id||null})})}
function membersDlg(id){
  let q='';
  const draw=()=>{
    const list=[...S.people.values()].sort(byName).filter(p=>!q||p.name.toLowerCase().includes(q));
    const body=`<input type="search" id="mQ" placeholder="Search people" value="${esc(q)}" aria-label="Search people"><div class="picks" id="mList">${list.map(p=>{const on=(p.unitIds||[]).includes(id);return `<button type="button" class="pick ${on?'on':''}" data-p="${esc(p.id)}"><span class="av" style="--c:${pcolor(p.id)}">${esc(initials(p.name))}</span><div>${esc(p.name)}<small>${esc((p.unitIds||[]).map(uname).join(', ')||'No teams yet')}</small></div>${on?'<span class="flag ok">Member</span>':''}</button>`}).join('')||'<div class="empty">No volunteers yet.</div>'}</div><button type="button" class="btn s" id="mNew">Add a new volunteer</button>`;
    if(dlg.open&&dlgRefresh){const y=$('#mList')?.scrollTop||0;dlgf.querySelector('.db').innerHTML=body;$('#mList').scrollTop=y}else openDlg('Members of '+uname(id),body,{refresh:draw});
    $('#mQ').oninput=e=>{q=e.target.value.toLowerCase();const pos=e.target.selectionStart;draw();const i=$('#mQ');i.focus();i.setSelectionRange(pos,pos)};
    $('#mList').onclick=e=>{const b=e.target.closest('[data-p]');if(!b)return;const p={...S.people.get(b.dataset.p)};const has=(p.unitIds||[]).includes(id);p.unitIds=has?p.unitIds.filter(x=>x!==id):[...(p.unitIds||[]),id];put('people',p);draw()};
    $('#mNew').onclick=()=>personForm(null,{unitIds:[id]});
  };draw()}
function personForm(p,preset={}){
  const isNew=!p;p=p||{id:uid('p'),name:'',email:'',phone:'',unitIds:preset.unitIds||[],blackouts:[]};
  let bl=[...(p.blackouts||[])].sort();
  const t=today();
  const up=sortSlots([...S.slots.values()].filter(s=>s.date>=t&&(s.assigned||[]).some(a=>a.p===p.id))).slice(0,8);
  const tree=()=>{let h='';const walk=(l,d)=>{for(const u of l){h+=`<label style="padding-left:${d*22}px"><input type="checkbox" name="u" value="${esc(u.id)}" ${(p.unitIds||[]).includes(u.id)?'checked':''}>${esc(u.name)}${u.kind==='group'?' <span class="kind group">group</span>':''}</label>`;walk(children(u.id),d+1)}};walk(roots(),0);return h||'<span class="muted">Create a ministry first.</span>'};
  openDlg(isNew?'New volunteer':p.name,`
   <label>Full name<input name="name" id="p-name" required value="${esc(p.name)}" autocomplete="off"></label>
   <div class="two"><label>Email<input type="email" name="email" id="p-email" value="${esc(p.email)}"></label><label>Phone<input type="tel" name="phone" id="p-phone" value="${esc(p.phone)}"></label></div>
   <div><div style="font-weight:600;font-size:14px;margin-bottom:6px">Serves in</div><div class="tl">${tree()}</div></div>
   ${(p.interest||[]).length?`<div><div style="font-weight:600;font-size:14px;margin-bottom:6px">From the website</div><div class="list">${p.interest.slice().reverse().map(x=>`<div class="need" style="grid-template-columns:1fr"><div><small>${esc(new Date(x.at).toLocaleDateString())} · interested in ${esc((x.unitIds||[]).map(uname).join(', ')||'anything')}</small>${x.message?`<div>${esc(x.message)}</div>`:''}</div></div>`).join('')}</div></div>`:''}<div><div style="font-weight:600;font-size:14px;margin-bottom:6px">Unavailable dates</div><div class="bar"><input type="date" id="p-bd" style="width:auto;flex:1" aria-label="Unavailable date"><button type="button" class="btn s" id="p-badd">Add date</button></div><div class="chips" id="p-bl" style="margin-top:8px"></div></div>
   ${isNew?'':`<div><div style="font-weight:600;font-size:14px;margin-bottom:6px">Upcoming shifts</div>${up.length?`<div class="list">${up.map(s=>{const a=s.assigned.find(a=>a.p===p.id);return `<div class="need"><div><b>${esc(s.role)}</b> · ${esc(uname(s.unitId))}<br><small>${esc(fmtDay(s.date))}, ${esc(fmtTime(s.start))} — ${esc(s.title)}</small></div><span class="flag ${a.st==='declined'?'bad':a.st==='pending'?'warn':'ok'}">${esc(a.st)}</span></div>`}).join('')}</div>`:'<span class="muted">Nothing scheduled.</span>'}</div>`}`,
   {ok:isNew?'Add volunteer':'Save',left:isNew?'':`<button type="button" class="btn d left" id="delP">Delete</button>`,onOk:fd=>{
     const o={...p,webNew:false,name:fd.get('name').trim(),email:fd.get('email').trim(),phone:fd.get('phone').trim(),unitIds:fd.getAll('u'),blackouts:bl};
     if(!o.name)return false;put('people',o);toast(isNew?o.name+' added.':'Saved.')}});
  const drawBl=()=>{$('#p-bl').innerHTML=bl.length?bl.map(d=>`<span class="chip">${esc(fmtDay(d))}<button type="button" class="btn g" style="min-height:24px;padding:0 4px" data-d="${esc(d)}" aria-label="Remove date">✕</button></span>`).join(''):'<span class="muted" style="font-size:14px">Available every date.</span>'};
  drawBl();
  $('#p-badd').onclick=()=>{const v=$('#p-bd').value;if(v&&!bl.includes(v)){bl=[...bl,v].sort();drawBl()}};
  $('#p-bl').onclick=e=>{const b=e.target.closest('[data-d]');if(b){bl=bl.filter(x=>x!==b.dataset.d);drawBl()}};
  if(!isNew)$('#delP').onclick=()=>{closeDlg();confirmDlg('Delete '+p.name+'?','They will be removed from every team and shift.','Delete',()=>undoable(p.name+' deleted.',()=>{for(const s of S.slots.values())if((s.assigned||[]).some(a=>a.p===p.id))put('slots',{...s,assigned:s.assigned.filter(a=>a.p!==p.id)});for(const u of S.units.values())if(u.leaderId===p.id)put('units',{...u,leaderId:null});del('people',p.id)}))}}

/* ---------- shared renderers ---------- */
const av=id=>`<span class="av" style="--c:${pcolor(id)}">${esc(initials(pname(id)))}</span>`;
function slotRow(s,{compact}={}){
  const o=openOf(s);
  return `<div class="row" data-s="${esc(s.id)}">
   <div class="role"><b>${esc(s.role)}</b><span class="tag"><span class="dot" style="--c:${color(s.unitId)}"></span>${esc(chain(s.unitId).map(u=>u.name).slice(-2).join(' › ')||'Unassigned')}</span></div>
   <div class="who">${(s.assigned||[]).map(a=>`<span class="pp ${esc(a.st)}"><span class="nm">${esc(pname(a.p))}</span><button type="button" class="st ${esc(a.st)}" data-cy="${esc(a.p)}" title="Change status">${esc(a.st)}</button>${compact?'':`<button type="button" data-rm="${esc(a.p)}" aria-label="Remove ${esc(pname(a.p))}">✕</button>`}</span>`).join('')}${o?`<span class="open">${o} open</span>`:''}</div>
   <div class="acts"><span class="fill ${o?'short':'full'}" style="align-self:center;margin-right:6px">${live(s).length}/${esc(s.needed)}</span><button type="button" class="btn s" data-as>Assign</button>${compact?'':`<button type="button" class="btn s g" data-ed aria-label="Edit shift">Edit</button>`}</div></div>`}
function services(list,opts){
  const g=new Map();for(const s of list){const k=s.date+'|'+s.start+'|'+s.title;if(!g.has(k))g.set(k,[]);g.get(k).push(s)}
  return [...g.values()].map(a=>{const s=a[0],need=a.reduce((n,x)=>n+(+x.needed||0),0),fill=a.reduce((n,x)=>n+Math.min(live(x).length,+x.needed||0),0);
    return `<div class="card"><div class="svc"><div><h3>${esc(s.title)}</h3><small>${esc(fmtTime(s.start))}${s.end?' – '+esc(fmtTime(s.end)):''}${opts?.date?' · '+esc(fmtDay(s.date)):''}</small></div><span class="fill ${fill<need?'short':'full'}">${fill} of ${need} spots filled</span></div>${a.map(x=>slotRow(x,opts)).join('')}</div>`}).join('')}
function slotClicks(root){
  root.addEventListener('click',e=>{const r=e.target.closest('[data-s]');if(!r)return;const id=r.dataset.s;
    const cy=e.target.closest('[data-cy]'),rm=e.target.closest('[data-rm]');
    if(cy)cycle(id,cy.dataset.cy);else if(rm)unassign(id,rm.dataset.rm);else if(e.target.closest('[data-as]'))assignDlg(id);else if(e.target.closest('[data-ed]'))shiftForm(S.slots.get(id))})}

/* ---------- views ---------- */
const main=$('#main');
const V={};
function webNew(){const a=[...S.people.values()].filter(p=>p.webNew).sort(byName);return a.length?`<section><div class="sh"><h2>New from the website</h2></div><div class="list">${a.map(p=>`<div class="need" data-pp="${esc(p.id)}" style="cursor:pointer"><div><b>${esc(p.name)}</b><br><small>${esc((p.unitIds||[]).map(uname).join(', ')||'No ministry chosen')}</small></div><button type="button" class="btn s">Review</button></div>`).join('')}</div></section>`:''}
V.today={shell(){return `<div class="top"><div><h1 id="tH"></h1><p id="tP"></p></div><div class="bar"><button type="button" class="btn" id="tNewP">Add volunteer</button><button type="button" class="btn p" id="tNew">New shift</button></div></div><div id="body"></div>`},
 bind(){$('#tNew').onclick=()=>shiftForm(null);$('#body').addEventListener('click',e=>{const r=e.target.closest('[data-pp]');if(r&&S.people.get(r.dataset.pp))personForm(S.people.get(r.dataset.pp))});$('#tNewP').onclick=()=>personForm(null);slotClicks($('#body'));$('#body').addEventListener('click',e=>{const b=e.target.closest('[data-go]');if(b){st.week=weekStart(b.dataset.go);location.hash='schedule'}})},
 body(){
  const t=today(),wk=addDays(t,6);
  $('#tH').textContent=fmtDay(t,{weekday:'long',month:'long',day:'numeric'});
  const h=new Date().getHours();$('#tP').textContent=(h<12?'Good morning':h<18?'Good afternoon':'Good evening')+'. Here is who is serving and where help is still needed.';
  if(!S.units.size&&!S.people.size&&!S.slots.size)return `<div class="empty" style="padding:48px 24px"><h2 style="margin-bottom:8px;color:var(--ink)">Start your church's serving schedule</h2><p>Add your ministries, their sub-ministries and groups, then your volunteers and shifts. Or load a sample church to look around.</p><div class="bar" style="justify-content:center;margin-top:16px"><a class="btn" href="#ministries" style="text-decoration:none">Add a ministry</a><button type="button" class="btn p" id="loadSample">Load sample church</button></div></div>`;
  const tl=slotsIn(t,t),w=slotsIn(t,wk);
  const serving=new Set(tl.flatMap(s=>live(s).map(a=>a.p))).size;
  const open=w.reduce((n,s)=>n+openOf(s),0),pend=w.reduce((n,s)=>n+(s.assigned||[]).filter(a=>a.st==='pending').length,0);
  let lineup=tl,label="Today's lineup";
  if(!tl.length){const nx=sortSlots([...S.slots.values()].filter(s=>s.date>t))[0];if(nx){lineup=slotsIn(nx.date,nx.date);label='Next up: '+fmtDay(nx.date,{weekday:'long',month:'short',day:'numeric'})}}
  const needs=slotsIn(t,addDays(t,13)).filter(openOf).sort((a,b)=>(a.date+a.start).localeCompare(b.date+b.start)).slice(0,8);
  const days=[...Array(7)].map((_,i)=>addDays(t,i)).map(d=>{const a=slotsIn(d,d),n=a.reduce((x,s)=>x+(+s.needed||0),0),c=a.reduce((x,s)=>x+Math.min((s.assigned||[]).filter(z=>z.st==='confirmed').length,+s.needed||0),0),p=a.reduce((x,s)=>x+Math.min(live(s).length,+s.needed||0),0)-c;return{d,n,c,p}});
  const sample=[...S.units.values()].some(u=>u.sample);
  return `<div class="stats"><div class="stat"><b>${serving}</b><span>serving today</span></div><div class="stat ${open?'hot':''}"><b>${open}</b><span>open spots this week</span></div><div class="stat"><b>${pend}</b><span>awaiting confirmation</span></div><div class="stat"><b>${S.people.size}</b><span>volunteers in ${S.units.size} ministries and groups</span></div></div>
   <div class="cols"><section><div class="sh"><h2>${esc(label)}</h2>${lineup.length?`<button type="button" class="btn s" data-go="${esc(lineup[0].date)}">Open in schedule</button>`:''}</div>${lineup.length?services(lineup,{compact:true}):'<div class="empty">Nothing scheduled yet. Create a shift to get started.</div>'}</section>
   <div>${webNew()}<section><div class="sh"><h2>Needs volunteers</h2><span class="muted" style="font-size:14px">next 2 weeks</span></div>${needs.length?`<div class="list">${needs.map(s=>`<div class="need" data-s="${esc(s.id)}"><div><b>${esc(s.role)}</b> · ${esc(uname(s.unitId))}<br><small>${esc(fmtDay(s.date))}, ${esc(fmtTime(s.start))} · ${openOf(s)} of ${esc(s.needed)} open</small></div><button type="button" class="btn s p" data-as>Fill</button></div>`).join('')}</div>`:'<div class="empty">Every shift in the next two weeks is covered.</div>'}</section>
   <section><div class="sh"><h2>Coverage this week</h2></div><div class="week">${days.map(x=>`<div class="wk"><span>${esc(fmtDay(x.d,{weekday:'short',day:'numeric'}))}</span>${x.n?`<div class="track" title="${x.c} confirmed, ${x.p} pending of ${x.n}"><i style="width:${x.c/x.n*100}%"></i><i class="p" style="width:${x.p/x.n*100}%"></i></div><span class="muted">${x.c+x.p}/${x.n}</span>`:'<span class="muted" style="grid-column:span 2">No shifts</span>'}</div>`).join('')}</div><p class="note">Green is confirmed, amber is pending.</p></section></div></div>
   ${sample?'<p class="note">Names, ministries and schedules shown are sample data. You can clear it in Settings.</p>':''}`}};
V.schedule={shell(){return `<div class="top"><div><h1>Schedule</h1><p id="wkL"></p></div><div class="bar"><button type="button" class="btn p" id="sNew">New shift</button></div></div>
 <div class="bar" style="margin-bottom:20px"><button type="button" class="btn i" id="wPrev" aria-label="Previous week">‹</button><button type="button" class="btn" id="wNow">This week</button><button type="button" class="btn i" id="wNext" aria-label="Next week">›</button>
 <select id="sF" style="width:auto;flex:1 1 200px;max-width:320px" aria-label="Filter by ministry"></select><label class="chk"><input type="checkbox" id="sOpen">Open spots only</label></div><div id="body"></div>`},
 bind(){$('#sNew').onclick=()=>shiftForm(null,{date:st.week<=today()&&today()<=addDays(st.week,6)?today():st.week,unitId:st.filter||undefined});
  $('#wPrev').onclick=()=>{st.week=addDays(st.week,-7);paint()};$('#wNext').onclick=()=>{st.week=addDays(st.week,7);paint()};$('#wNow').onclick=()=>{st.week=weekStart(today());paint()};
  $('#sF').onchange=e=>{st.filter=e.target.value;paint()};$('#sOpen').checked=st.openOnly;$('#sOpen').onchange=e=>{st.openOnly=e.target.checked;paint()};
  slotClicks($('#body'));$('#body').addEventListener('click',e=>{const b=e.target.closest('[data-nd]');if(b)shiftForm(null,{date:b.dataset.nd,unitId:st.filter||undefined})})},
 body(){
  const f=$('#sF');if(document.activeElement!==f)f.innerHTML=unitOptions(st.filter,new Set,'All ministries');
  if(st.filter&&!S.units.has(st.filter))st.filter='';
  const e=addDays(st.week,6),t=today();
  $('#wkL').textContent=`${fmtDay(st.week,{month:'long',day:'numeric'})} – ${fmtDay(e,{month:'long',day:'numeric',year:'numeric'})}`;
  const set=st.filter?new Set(descIds(st.filter)):null;
  let all=slotsIn(st.week,e,set);if(st.openOnly)all=all.filter(openOf);
  const need=all.reduce((n,s)=>n+(+s.needed||0),0),open=all.reduce((n,s)=>n+openOf(s),0);
  return `<p class="muted" style="margin:-8px 0 18px;font-weight:600">${all.length} shift${all.length===1?'':'s'} · ${need-open} of ${need} spots filled${open?` · <span style="color:var(--acc)">${open} open</span>`:''}</p>`+
   [...Array(7)].map((_,i)=>addDays(st.week,i)).map(d=>{const a=all.filter(s=>s.date===d);
    return `<div class="day"><div class="dayh ${d===t?'today':''}"><h2>${esc(fmtDay(d,{weekday:'long',month:'short',day:'numeric'}))}</h2>${d===t?'<span class="kind">Today</span>':''}<button type="button" class="btn s g" style="margin-left:auto" data-nd="${esc(d)}">+ Shift</button></div>${a.length?services(a):'<p class="daynone">No shifts.</p>'}</div>`}).join('')}};
V.ministries={shell(){return `<div class="top"><div><h1>Ministries</h1><p>Ministries hold sub-ministries and groups, nested as deep as you need.</p></div><div class="bar"><button type="button" class="btn p" id="mNewTop">New ministry</button></div></div><div class="mgrid"><div><div class="tree" id="tree"></div></div><div id="body"></div></div>`},
 bind(){$('#mNewTop').onclick=()=>unitForm(null);
  $('#tree').addEventListener('click',e=>{const tg=e.target.closest('[data-tg]'),nm=e.target.closest('[data-u]');if(tg){const id=tg.dataset.tg;st.collapsed.has(id)?st.collapsed.delete(id):st.collapsed.add(id);paint()}else if(nm){st.unit=nm.dataset.u;paint();if(innerWidth<860)$('#body').scrollIntoView({behavior:'smooth'})}});
  const b=$('#body');slotClicks(b);
  b.addEventListener('click',e=>{const x=e.target.closest('[data-go],[data-act],[data-pp]');if(!x)return;
   if(x.dataset.go){st.unit=x.dataset.go;for(const c of chain(x.dataset.go))st.collapsed.delete(c.id);paint();return}
   if(x.dataset.pp){const p=S.people.get(x.dataset.pp);if(p)personForm(p);return}
   const u=S.units.get(st.unit),a=x.dataset.act;
   if(a==='newtop'||!u)return unitForm(null);
   if(a==='edit')unitForm(u);else if(a==='sub')unitForm(null,{parentId:u.id,kind:'ministry'});else if(a==='grp')unitForm(null,{parentId:u.id,kind:'group'});else if(a==='mem')membersDlg(u.id);else if(a==='shift')shiftForm(null,{unitId:u.id});else if(a==='del')removeUnit(u.id)})},
 body(){
  if(!st.unit||!S.units.has(st.unit))st.unit=roots()[0]?.id||null;
  const walk=(l,d)=>l.map(u=>{const c=children(u.id),open=!st.collapsed.has(u.id);return `<div class="tn ${u.id===st.unit?'on':''}" style="padding-left:${d*16}px"><button type="button" class="tg" data-tg="${esc(u.id)}" ${c.length?'':'disabled'} aria-label="${open?'Collapse':'Expand'} ${esc(u.name)}" aria-expanded="${open}">${open?'▾':'▸'}</button><button type="button" class="nm" data-u="${esc(u.id)}"><span class="dot" style="--c:${color(u.id)}"></span>${esc(u.name)}<small>${members(u.id).length}</small></button></div>${open?walk(c,d+1):''}`}).join('');
  $('#tree').innerHTML=roots().length?walk(roots(),0):'<p class="muted" style="padding:12px;margin:0">No ministries yet.</p>';
  if(!st.unit||!S.units.has(st.unit))st.unit=roots()[0]?.id||null;
  const u=S.units.get(st.unit);
  if(!u)return `<div class="empty"><h2 style="color:var(--ink);margin-bottom:6px">Create your first ministry</h2><p>For example Worship, Kids or Hospitality. Then add sub-ministries such as Production, and groups such as Sound or Greeters.</p><button type="button" class="btn p" data-act="newtop">New ministry</button></div>`;
  const c=children(u.id),subs=c.filter(x=>x.kind!=='group'),grps=c.filter(x=>x.kind==='group');
  const mem=members(u.id),dir=direct(u.id),t=today(),up=slotsIn(t,addDays(t,30),new Set(descIds(u.id)));
  const open=up.reduce((n,s)=>n+openOf(s),0);
  const lead=u.leaderId&&S.people.get(u.leaderId);
  const card=x=>{const m=members(x.id).length,k=children(x.id);return `<button type="button" class="sub" data-go="${esc(x.id)}"><span class="tag"><span class="dot" style="--c:${color(x.id)}"></span><span class="kind ${x.kind==='group'?'group':''}">${x.kind==='group'?'Group':'Sub-ministry'}</span></span><b>${esc(x.name)}</b><small>${m} member${m===1?'':'s'}${k.length?` · ${k.length} inside`:''}</small></button>`};
  const firstSun=up.length?up[0]:null;
  return `<div class="crumb">${chain(u.id).slice(0,-1).map(x=>`<button type="button" data-go="${esc(x.id)}">${esc(x.name)}</button><span>›</span>`).join('')}</div>
  <div class="hero" style="--c:${color(u.id)}">${u.image?`<img src="${esc(u.image)}" alt="" style="width:100%;max-height:200px;object-fit:cover;border-radius:12px;margin-bottom:12px">`:''}<span class="kind">${u.kind==='group'?'Group':u.parentId?'Sub-ministry':'Ministry'}</span><h1 style="margin-top:8px">${esc(u.name)}</h1>${u.description?`<p>${esc(u.description)}</p>`:''}
   <div class="nums"><div><b>${mem.length}</b><span>volunteers${c.length?' incl. below':''}</span></div><div><b>${subs.length}</b><span>sub-ministries</span></div><div><b>${grps.length}</b><span>groups</span></div><div><b>${open}</b><span>open spots, 30 days</span></div><div><b style="font-size:18px;padding-top:6px">${lead?esc(lead.name):'—'}</b><span>leader</span></div></div>
   <div class="bar"><button type="button" class="btn s" data-act="edit">Edit</button>${u.kind!=='group'?'<button type="button" class="btn s" data-act="sub">+ Sub-ministry</button>':''}<button type="button" class="btn s" data-act="grp">+ Group</button><button type="button" class="btn s" data-act="mem">Members</button><button type="button" class="btn s" data-act="shift">+ Shift</button><button type="button" class="btn s d" data-act="del">Delete ${u.kind==='group'?'group':'ministry'}</button></div></div>
  ${c.length?`<section><div class="sh"><h2>Inside ${esc(u.name)}</h2></div><div class="subs">${[...subs,...grps].map(card).join('')}</div></section>`:''}
  <section><div class="sh"><h2>Members</h2><button type="button" class="btn s" data-act="mem">Add or remove</button></div>${mem.length?`<div class="people">${mem.map(p=>{const via=(p.unitIds||[]).filter(x=>x!==u.id&&descIds(u.id).includes(x)).map(uname);return `<button type="button" class="person" style="border:0;text-align:left;cursor:pointer" data-pp="${esc(p.id)}">${av(p.id)}<div>${esc(p.name)}${p.id===u.leaderId?' <span class="kind">Leader</span>':''}<small>${dir.includes(p)?'':esc('via '+via.join(', '))}${dir.includes(p)&&via.length?esc('also '+via.join(', ')):''}</small></div></button>`}).join('')}</div>`:'<div class="empty">No members yet.</div>'}</section>
  <section><div class="sh"><h2>Upcoming shifts</h2><span class="muted" style="font-size:14px">next 30 days</span></div>${up.length?services(up.slice(0,30),{date:true}):`<div class="empty">No shifts scheduled.</div>`}${up.length>30?`<p class="note">Showing 30 of ${up.length}. See all on the Schedule page.</p>`:''}</section>`;void firstSun}};
V.volunteers={shell(){return `<div class="top"><div><h1>Volunteers</h1><p id="vP"></p></div><div class="bar"><button type="button" class="btn p" id="vNew">Add volunteer</button></div></div>
 <div class="bar" style="margin-bottom:16px"><input type="search" id="vQ" placeholder="Search by name, email or phone" style="flex:2 1 220px;width:auto" aria-label="Search volunteers"><select id="vF" style="flex:1 1 180px;width:auto" aria-label="Filter by ministry"></select></div><div id="body"></div>`},
 bind(){$('#vNew').onclick=()=>personForm(null,{unitIds:st.vf?[st.vf]:[]});$('#vQ').value=st.q;$('#vQ').oninput=e=>{st.q=e.target.value;paint()};$('#vF').onchange=e=>{st.vf=e.target.value;paint()};
  $('#body').addEventListener('click',e=>{const r=e.target.closest('[data-pp]');if(r)personForm(S.people.get(r.dataset.pp))});
  $('#body').addEventListener('keydown',e=>{if(e.key==='Enter'){const r=e.target.closest('[data-pp]');if(r)personForm(S.people.get(r.dataset.pp))}})},
 body(){
  const f=$('#vF');if(document.activeElement!==f)f.innerHTML=unitOptions(st.vf,new Set,'Every ministry');
  const q=st.q.trim().toLowerCase(),set=st.vf?new Set(descIds(st.vf)):null,t=today();
  const list=[...S.people.values()].sort(byName).filter(p=>(!q||[p.name,p.email,p.phone].join(' ').toLowerCase().includes(q))&&(!set||(p.unitIds||[]).some(x=>set.has(x))));
  $('#vP').textContent=`${S.people.size} people serving across ${S.units.size} ministries and groups.`;
  if(!list.length)return `<div class="empty">${S.people.size?'No one matches.':'No volunteers yet. Add your first one.'}</div>`;
  return `<p class="muted" style="font-weight:600;margin:0 0 8px;font-size:14px">${list.length} shown</p><table class="stack" id="vt"><thead><tr><th>Name</th><th>Serves in</th><th>Next serving</th><th>Next 30 days</th></tr></thead><tbody>${list.map(p=>{const n=nextServe(p.id);const c=[...S.slots.values()].filter(s=>s.date>=t&&s.date<=addDays(t,30)&&live(s).some(a=>a.p===p.id)).length;const off=(p.blackouts||[]).filter(d=>d>=t).length;
   return `<tr data-pp="${esc(p.id)}" tabindex="0"><td><div class="nmcell">${av(p.id)}<div><b>${esc(p.name)}</b>${p.webNew?' <span class="chip web">New from website</span>':''}<small>${esc(p.email||p.phone||'')}</small></div></div></td><td><div class="chips">${(p.unitIds||[]).filter(x=>S.units.has(x)).map(x=>`<span class="chip"><span class="dot" style="--c:${color(x)}"></span>${esc(uname(x))}</span>`).join('')||'<span class="muted">—</span>'}</div></td><td>${n?`${esc(fmtDay(n.date))}<small class="muted" style="display:block;font-size:13px">${esc(n.role)} · ${esc(uname(n.unitId))}</small>`:'<span class="muted">—</span>'}</td><td><b>${c}</b> shift${c===1?'':'s'}${off?` <span class="flag warn">${off} day${off===1?'':'s'} off</span>`:''}</td></tr>`}).join('')}</tbody></table>`}};


/* ---------- analytics ---------- */
const AN={tab:'serving',days:30,d:null,err:''};
async function loadAN(){try{AN.d=await api('/api/admin/analytics?days='+AN.days);AN.err=''}catch(e){AN.err=e.message}paint()}
const pctOf=(a,b)=>b?Math.round(a/b*100):0;
const rateCol=p=>p>=85?'var(--ok)':p>=60?'var(--warn)':'var(--acc)';
const stat=(v,l,hot)=>`<div class="stat ${hot?'hot':''}"><b>${esc(v)}</b><span>${esc(l)}</span></div>`;
const hb=(label,w,right,col,sub)=>`<div class="hb"><span>${label}${sub?`<small>${esc(sub)}</small>`:''}</span><span class="t"><i style="width:${Math.max(0,Math.min(100,w))}%;background:${col||'var(--acc)'}"></i></span><span class="r">${right}</span></div>`;
const shortDay=d=>parse(d).toLocaleDateString(undefined,{month:'numeric',day:'numeric'});
function csv(rows){return rows.map(r=>r.map(c=>{c=String(c??'');if(/^[=+\-@\t\r]/.test(c))c="'"+c;return /[",\n]/.test(c)?'"'+c.replace(/"/g,'""')+'"':c}).join(',')).join('\r\n')}
function download(name,text){const a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['\ufeff'+text],{type:'text/csv'}));a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),2000)}
function exportShifts(){download('shifts.csv',csv([['Date','Start','End','Event','Ministry','Role','Needed','Filled','Volunteers']].concat(sortSlots([...S.slots.values()]).map(s=>[s.date,s.start,s.end,s.title,chain(s.unitId).map(u=>u.name).join(' > '),s.role,s.needed,live(s).length,(s.assigned||[]).map(a=>pname(a.p)+' ('+a.st+')').join('; ')]))))}
function exportPeople(){const t=today();download('volunteers.csv',csv([['Name','Email','Phone','Teams','Shifts next 30 days','Unavailable dates']].concat([...S.people.values()].sort(byName).map(p=>[p.name,p.email,p.phone,(p.unitIds||[]).map(uname).join('; '),[...S.slots.values()].filter(s=>s.date>=t&&s.date<=addDays(t,30)&&live(s).some(a=>a.p===p.id)).length,(p.blackouts||[]).join('; ')]))))}

function servingHTML(d){
  const t=d.totals,fr=pctOf(t.pastFilled,t.pastNeeded),mx=Math.max(1,...d.weeks.map(w=>w.needed));
  const stats=`<div class="stats">${stat(t.pastNeeded?fr+'%':'—','of spots filled on past shifts')}${stat(t.upNeeded-t.upFilled,'open spots in the next 4 weeks',t.upNeeded-t.upFilled>0)}${stat(d.vol.active,'active volunteers of '+d.vol.total)}${stat(d.status.total?pctOf(d.status.confirmed,d.status.total)+'%':'—','of assignments confirmed')}${stat(d.status.total?pctOf(d.status.declined,d.status.total)+'%':'—','declined')}${stat(d.vol.avgServed,'shifts per serving volunteer')}</div>`;
  const chart=`<section><div class="sh"><h2>Coverage by week</h2><span class="muted" style="font-size:14px">8 weeks back, 8 ahead</span></div><div class="scroll"><div class="chart">${d.weeks.map(w=>`<div title="Week of ${esc(shortDay(w.start))}: ${w.needed} needed, ${w.confirmed} confirmed, ${w.pending} pending, ${w.open} open"><i class="o" style="height:${w.open/mx*100}%"></i><i class="p" style="height:${w.pending/mx*100}%"></i><i class="c" style="height:${w.confirmed/mx*100}%"></i></div>`).join('')}</div><div class="axis">${d.weeks.map(w=>`<span class="${w.current?'now':''}">${esc(shortDay(w.start))}</span>`).join('')}</div></div><div class="key"><span><b style="background:var(--ok)"></b>Confirmed</span><span><b style="background:var(--warn)"></b>Pending</span><span><b style="background:var(--line)"></b>Still open</span></div></section>`;
  const mins=d.byMinistry.length?d.byMinistry.map(m=>{const useP=m.pastNeeded>0,p=useP?pctOf(m.pastFilled,m.pastNeeded):pctOf(m.upFilled,m.upNeeded);return hb(`<span style="padding-left:${m.depth*14}px">${esc(m.name)}</span>`,p,p+'%',rateCol(p),(m.upNeeded-m.upFilled)+' open next 4 weeks'+(useP?'':' · no past shifts'))}).join(''):'<div class="empty">No shifts in this period.</div>';
  const att=d.attention.length?`<div class="list">${d.attention.map(s=>`<div class="need" data-wk="${esc(s.date)}" style="cursor:pointer"><div><b>${esc(s.role)}</b> · ${esc(s.ministry.join(' › '))}<br><small>${esc(fmtDay(s.date))}, ${esc(fmtTime(s.start))} · ${s.open} of ${s.needed} open</small></div><button type="button" class="btn s p">Fill</button></div>`).join('')}</div>`:'<div class="empty">Every shift in the next 4 weeks is covered.</div>';
  const hard=d.hardToFill.length?d.hardToFill.map(r=>{const p=pctOf(r.filled,r.needed);return hb(esc(r.role),p,p+'%',rateCol(p),r.ministry.join(' › ')+' · '+r.shifts+' shifts')}).join(''):'<div class="empty">No role is regularly short.</div>';
  const top=d.vol.top.length?d.vol.top.map(v=>hb(`<a href="#" data-pp="${esc(v.id)}" style="color:inherit">${esc(v.name)}</a>`,v.served/d.vol.top[0].served*100,v.served+' shifts','var(--ok)')).join(''):'<div class="empty">No shifts served in this period.</div>';
  const idle=d.vol.inactive.length?`<div class="list">${d.vol.inactive.map(v=>`<div class="need" data-pp="${esc(v.id)}" style="cursor:pointer"><div><b>${esc(v.name)}</b><br><small>${v.last?'Last served '+esc(fmtDay(v.last,{month:'short',day:'numeric',year:'numeric'})):'Has not served yet'}</small></div><button type="button" class="btn s">Open</button></div>`).join('')}</div>`:'<div class="empty">Everyone on a team has served recently or is scheduled.</div>';
  return stats+chart+`<div class="two2" style="margin-top:28px"><section><div class="sh"><h2>Fill rate by ministry</h2></div>${mins}</section><section><div class="sh"><h2>Needs attention</h2><span class="muted" style="font-size:14px">next 4 weeks</span></div>${att}<div class="sh" style="margin-top:24px"><h2>Hardest roles to fill</h2></div>${hard}</section></div>
  <div class="two2"><section><div class="sh"><h2>Most active volunteers</h2></div>${top}</section><section><div class="sh"><h2>Haven't served in 60 days</h2></div>${idle}</section></div>
  <section><div class="sh"><h2>From the website</h2></div><div class="stats">${stat(d.web.signups,'shift sign-ups')}${stat(d.web.interest,'ministry interest forms')}${stat(d.web.newPeople,'new volunteers')}</div></section>`}
function webHTML(d){
  const t=d.totals,e=d.events,pg={'/':'Home','/serve':'Serve','/ministries':'Ministries','/give':'Give','/events':'Events','/groups':'Groups'};
  if(!t.pv)return `<div class="empty" style="padding:40px"><h2 style="color:var(--ink);margin-bottom:6px">No visits recorded yet</h2><p>The public website now counts anonymous page views. Visit your site and they will appear here.</p></div>`;
  const mx=Math.max(1,...d.series.map(x=>x.uv)),n=d.series.length,conv=t.serveUv?Math.round(e.signup/t.serveUv*1000)/10:0;
  const stats=`<div class="stats">${stat(t.uv,'visitors (unique per day)')}${stat(t.pv,'page views')}${stat(t.serveUv,'viewed the Serve page')}${stat(e.signup,'shift sign-ups',true)}${stat(e.interest,'interest forms sent')}${stat(conv+'%','of Serve visitors signed up')}</div>`;
  const chart=`<section><div class="sh"><h2>Visitors per day</h2></div><div class="scroll"><div class="chart">${d.series.map(x=>`<div title="${esc(fmtDay(x.day))}: ${x.uv} visitors, ${x.pv} page views"><i class="v" style="height:${x.uv/mx*100}%"></i></div>`).join('')}</div><div class="axis"><span style="text-align:left">${esc(shortDay(d.series[0].day))}</span><span>${esc(shortDay(d.series[Math.floor(n/2)].day))}</span><span style="text-align:right">${esc(shortDay(d.series[n-1].day))}</span></div></div></section>`;
  const funnel=[['Visitors',t.uv],['Viewed the Serve page',t.serveUv],['Opened a sign-up form',e.signupOpen],['Signed up for a shift',e.signup]];
  const pages=d.pages.map(p=>hb(esc(pg[p.path]||p.path),p.pv/d.pages[0].pv*100,p.pv+' views','var(--acc)',p.uv+' visitors')).join('');
  const refs=d.referrers.length?d.referrers.map(r=>hb(esc(r.name),r.n/d.referrers[0].n*100,String(r.n),'var(--acc)')).join(''):'<div class="empty">No data.</div>';
  const dev=d.devices.map(r=>hb(esc(r.name),pctOf(r.n,d.devices.reduce((a,b)=>a+b.n,0)),pctOf(r.n,d.devices.reduce((a,b)=>a+b.n,0))+'%','var(--acc)')).join('');
  return stats+chart+`<div class="two2" style="margin-top:28px"><section><div class="sh"><h2>Sign-up funnel</h2></div>${funnel.map(f=>hb(esc(f[0]),pctOf(f[1],funnel[0][1]),String(f[1]),'var(--ok)')).join('')}<p class="note">Sign-ups are counted when a form is sent successfully. Interest forms: ${e.interestOpen} opened, ${e.interest} sent.</p></section><section><div class="sh"><h2>Top pages</h2></div>${pages}<div class="sh" style="margin-top:24px"><h2>Where visitors come from</h2></div>${refs}<div class="sh" style="margin-top:24px"><h2>Devices</h2></div>${dev}</section></div>
  <p class="note2">Counts are anonymous: no cookies, no IP addresses stored, nothing shared with other companies. A visitor is counted once per day, so a range adds up daily visitors. Browsers that send Do Not Track are not counted. Tag links with <code>?utm_source=newsletter</code> to see them above.</p>`}
V.analytics={shell(){return `<div class="top"><div><h1>Analytics</h1><p>How your ministries are covered and how people use your website.</p></div><div class="bar"><select id="anDays" style="width:auto" aria-label="Date range"><option value="7">Last 7 days</option><option value="30">Last 30 days</option><option value="90">Last 90 days</option><option value="365">Last 12 months</option></select><button type="button" class="btn" id="exShifts">Export shifts</button><button type="button" class="btn" id="exPeople">Export volunteers</button></div></div><div id="body"></div>`},
 bind(){$('#anDays').value=AN.days;$('#anDays').onchange=e=>{AN.days=+e.target.value;AN.d=null;paint();loadAN()};$('#exShifts').onclick=exportShifts;$('#exPeople').onclick=exportPeople;
  $('#body').addEventListener('click',e=>{const t=e.target.closest('[data-tab]');if(t){AN.tab=t.dataset.tab;paint();return}const w=e.target.closest('[data-wk]');if(w){st.week=weekStart(w.dataset.wk);location.hash='schedule';return}const p=e.target.closest('[data-pp]');if(p){e.preventDefault();const x=S.people.get(p.dataset.pp);if(x)personForm(x)}});
  AN.d=null;loadAN()},
 body(){const tabs=`<div class="tabs" role="tablist" style="margin-bottom:22px"><button type="button" role="tab" data-tab="serving" class="${AN.tab==='serving'?'on':''}">Serving</button><button type="button" role="tab" data-tab="web" class="${AN.tab==='web'?'on':''}">Website</button></div>`;
  if(AN.err&&!AN.d)return tabs+`<div class="banner">Could not load analytics: ${esc(AN.err)}</div>`;
  if(!AN.d)return tabs+'<div class="loading" style="min-height:30vh">Crunching the numbers…</div>';
  return tabs+(AN.tab==='serving'?servingHTML(AN.d.serving):webHTML(AN.d.web))}};

/* ---------- giving ---------- */
const METHOD_LABEL={cash:'Cash',cheque:'Cheque',bank:'Bank transfer',other:'Other'};
const GV={days:90,d:null,err:''};
async function loadGV(){try{GV.d=await api('/api/admin/giving?days='+GV.days);GV.err=''}catch(e){GV.err=e.message}paint()}
const money=(minor,cur)=>{const c=(cur||(GV.d&&GV.d.currency)||'usd').toUpperCase();return new Intl.NumberFormat(undefined,{style:'currency',currency:c,maximumFractionDigits:minor%100?2:0}).format(minor/100)};
async function exportGifts(){try{const d=await api('/api/admin/giving?all=1&days='+GV.days);download('gifts.csv',csv([['Date','Donor','Email','Fund','Amount','Currency','Type','Status','Note']].concat(d.gifts.map(g=>[g.day,g.name,g.email,g.fund,(g.amount/100).toFixed(2),g.currency.toUpperCase(),(METHOD_LABEL[g.method]||(g.recurring?'Monthly':'One-time')),g.status,g.note||'']))))}catch(e){toast(e.message)}}
function recordGift(){
  const funds=((GV.d&&GV.d.funds)||['General fund']);
  const t=new Date(),day=`${t.getFullYear()}-${String(t.getMonth()+1).padStart(2,'0')}-${String(t.getDate()).padStart(2,'0')}`;
  openDlg('Record a gift',`
   <div class="two"><label>Amount<input type="number" name="amount" id="g-amt" required min="0.01" step="0.01" inputmode="decimal"></label><label>Date<input type="date" name="day" value="${day}" max="${day}" required></label></div>
   <div class="two"><label>Received as<select name="method"><option value="cash">Cash</option><option value="cheque">Cheque</option><option value="bank">Bank transfer</option><option value="other">Other</option></select></label><label>Fund<select name="fund">${funds.map(f=>`<option>${esc(f)}</option>`).join('')}</select></label></div>
   <label>Donor name <span class="muted" style="font-weight:500">optional, leave blank for the offering plate</span><input name="name" maxlength="120" autocomplete="off"></label>
   <label>Donor email <span class="muted" style="font-weight:500">optional</span><input type="email" name="email" maxlength="120"></label>
   <label>Note <span class="muted" style="font-weight:500">optional, e.g. cheque number</span><input name="note" maxlength="200"></label>`,
   {ok:'Save gift',onOk:fd=>{api('/api/admin/giving/gift',{method:'POST',body:JSON.stringify(Object.fromEntries(fd))}).then(()=>{toast('Gift recorded.');loadGV()}).catch(x=>toast(x.message))}})}
function givingHTML(d){
  const t=d.totals,mx=Math.max(1,...d.months.map(m=>m.sum)),origin=location.origin;
  const setup='';
  const stats=`<div class="stats">${stat(money(t.sum),'given in this period',true)}${stat(t.count,'gifts')}${stat(t.count?money(t.avg):'—','average gift')}${stat(t.donors,'donors with an email')}${stat(money(t.recurringSum),'from monthly gifts ('+t.recurringCount+')')}</div>`;
  const chart=`<section><div class="sh"><h2>Giving by month</h2><span class="muted" style="font-size:14px">last 12 months</span></div><div class="scroll"><div class="chart">${d.months.map(m=>`<div title="${esc(m.month)}: ${esc(money(m.sum))} from ${m.count} gifts"><i class="v" style="height:${m.sum/mx*100}%"></i></div>`).join('')}</div><div class="axis">${d.months.map(m=>`<span>${esc(new Date(+m.month.slice(0,4),+m.month.slice(5)-1,1).toLocaleDateString(undefined,{month:'short'}))}</span>`).join('')}</div></div></section>`;
  const funds=d.byFund.length?d.byFund.map(f=>hb(esc(f.fund),f.sum/d.byFund[0].sum*100,esc(money(f.sum)),'var(--acc)',f.count+' gift'+(f.count===1?'':'s'))).join(''):'<div class="empty">No gifts in this period yet.</div>';
  const rows=d.gifts.map(g=>`<tr><td>${esc(fmtDay(g.day,{month:'short',day:'numeric',year:'numeric'}))}</td><td><b>${esc(g.name||'Anonymous')}</b>${g.email?`<br><small class="muted">${esc(g.email)}</small>`:''}</td><td>${esc(g.fund)}</td><td><b>${esc(money(g.amount,g.currency))}</b></td><td>${esc(METHOD_LABEL[g.method]||(g.recurring?'Monthly':'One-time'))}${g.note?`<br><small class="muted">${esc(g.note)}</small>`:''}</td><td>${g.status==='paid'?'<span class="flag ok">Paid</span>':'<span class="flag bad">Refunded</span>'}</td><td>${`<button type="button" class="btn s d" data-delgift="${esc(g.id)}">Delete</button>`}</td></tr>`).join('');
  return setup+stats+chart+`<div class="two2" style="margin-top:28px"><section><div class="sh"><h2>By fund</h2></div>${funds}${t.otherCurrency?`<p class="note">${t.otherCurrency} gift${t.otherCurrency===1?'':'s'} in another currency are not included in the totals.</p>`:''}${t.refunded?`<p class="note">${t.refunded} refunded gift${t.refunded===1?' is':'s are'} not included.</p>`:''}</section><div></div></div>
  <section><div class="sh"><h2>Recent gifts</h2></div>${rows?`<div class="scroll"><table class="stack"><thead><tr><th>Date</th><th>Donor</th><th>Fund</th><th>Amount</th><th>Type</th><th>Status</th><th></th></tr></thead><tbody style="cursor:default">${rows}</tbody></table></div>`:'<div class="empty">No gifts yet. Use “Record a gift” for cash, cheques and bank transfers.</div>'}</section>`}
V.giving={shell(){return `<div class="top"><div><h1>Giving</h1><p>Gifts, funds and giving settings.</p></div><div class="bar"><select id="gvDays" style="width:auto" aria-label="Date range"><option value="30">Last 30 days</option><option value="90">Last 90 days</option><option value="365">Last 12 months</option></select><button type="button" class="btn p" id="gvAdd">Record a gift</button><button type="button" class="btn" id="gvExport">Export gifts</button><a class="btn" href="/give" target="_blank" rel="noopener" style="text-decoration:none">View Give page</a></div></div><div id="body"></div>
 <form class="panel" id="gvForm" style="margin-top:28px"><h2>Giving page settings</h2><p>What donors see on your Give page.</p><div class="form">
  <label>Funds <span class="muted" style="font-weight:500">one per line</span><textarea name="givingFunds" id="gv-funds" rows="4" maxlength="600"></textarea></label>
  <div class="two"><label>Currency<select name="givingCurrency" id="gv-cur"><option value="usd">US dollar (USD)</option><option value="gbp">British pound (GBP)</option><option value="eur">Euro (EUR)</option><option value="cad">Canadian dollar (CAD)</option><option value="aud">Australian dollar (AUD)</option><option value="nzd">New Zealand dollar (NZD)</option></select></label></div>
  <label>Message under the Give button <span class="muted" style="font-weight:500">optional</span><textarea name="givingNote" id="gv-note" rows="2" maxlength="300"></textarea></label>
  <label>Giving method<select name="givingMethod" id="gv-method"><option value="person">In person</option><option value="bank">By bank</option></select></label>
  <div class="two" data-m="bank"><label>Bank or payment link <span class="muted" style="font-weight:500">optional https:// link shown as a button</span><input type="url" name="givingBankLink" maxlength="500" placeholder="https://"></label><label>Button text<input name="givingBankLabel" maxlength="40" placeholder="Give through my bank"></label></div>
  <label data-m="bank">Bank details <span class="muted" style="font-weight:500">account name, sort code or BSB, account number, reference to use</span><textarea name="givingBankInfo" rows="5" maxlength="2000"></textarea></label>
  <label data-m="person">How to give in person <span class="muted" style="font-weight:500">for example the offering at services, where to hand in a cheque or cash, who to ask</span><textarea name="givingInfo" rows="5" maxlength="2000"></textarea></label>
  <div><button type="submit" class="btn p">Save giving settings</button></div></div></form>`},
 bind(){const f=$('#gvForm');if(!can('settings'))f.hidden=true;f.elements.givingFunds.value=SITE.givingFunds||'General fund\nMissions\nBuilding fund';f.elements.givingCurrency.value=SITE.givingCurrency||'usd';f.elements.givingNote.value=SITE.givingNote||'';f.elements.givingBankInfo.value=SITE.givingBankInfo||'';f.elements.givingMethod.value=SITE.givingMethod==='bank'?'bank':'person';const showM=()=>{const v=f.elements.givingMethod.value;f.querySelectorAll('[data-m]').forEach(x=>{x.style.display=x.dataset.m===v?'':'none'})};f.elements.givingMethod.onchange=showM;showM();f.elements.givingInfo.value=SITE.givingInfo||'';f.elements.givingBankLink.value=SITE.givingBankLink||'';f.elements.givingBankLabel.value=SITE.givingBankLabel||'';
  f.onsubmit=e=>{e.preventDefault();const fd=Object.fromEntries([...new FormData(f)].map(([k,v])=>[k,String(v).trim()]));if(fd.givingBankLink&&!/^https:\/\/\S+$/.test(fd.givingBankLink)){toast('The bank link must start with https://');return}SITE={...SITE,...fd,id:'site',sample:false};queueOp('settings','site',SITE);toast('Giving settings saved.');setTimeout(loadGV,500)};
  $('#gvDays').value=GV.days;$('#gvDays').onchange=e=>{GV.days=+e.target.value;GV.d=null;paint();loadGV()};$('#gvExport').onclick=exportGifts;$('#gvAdd').onclick=recordGift;$('#body').onclick=e=>{const b=e.target.closest('[data-delgift]');if(b)confirmDlg('Delete this gift?','This removes the gift you recorded by hand. It cannot be undone.','Delete',async()=>{try{await api('/api/admin/giving/gift/'+encodeURIComponent(b.dataset.delgift),{method:'DELETE'});toast('Gift deleted.');loadGV()}catch(x){toast(x.message)}})};GV.d=null;loadGV()},
 body(){if(GV.err&&!GV.d)return `<div class="banner">Could not load giving: ${esc(GV.err)}</div>`;if(!GV.d)return '<div class="loading" style="min-height:30vh">Loading…</div>';return givingHTML(GV.d)}};

V.settings={shell(){return `<div class="top"><div><h1>Settings</h1><p>Your public website, admin accounts and data.</p></div><div class="bar"><button type="button" class="btn" id="installApp">Install app</button><button type="button" class="btn" id="arrNav">Arrange menu</button><a class="btn" href="/" target="_blank" rel="noopener" style="text-decoration:none">View website</a></div></div>
 <form class="panel" id="siteForm"><h2>Public website</h2><p>Shown on your church's home page, ministries page and serve page.</p><div class="form">
  <label>Church name<input name="name" id="s-name" required maxlength="80"></label>
  <label>Tagline<input name="tagline" id="s-tag" maxlength="140"></label>
  <label>About us<textarea name="about" id="s-about" rows="4" maxlength="1500"></textarea></label>
  <label>Service times <span class="muted" style="font-weight:500">one per line</span><textarea name="services" id="s-svc" rows="3" maxlength="500"></textarea></label>
  <label>Address<textarea name="address" id="s-addr" rows="2" maxlength="300"></textarea></label>
  <div class="two"><label>Public email<input type="email" name="email" id="s-email" maxlength="120"></label><label>Public phone<input type="tel" name="phone" id="s-phone" maxlength="40"></label></div>
  <div><button type="submit" class="btn p">Save website details</button></div></div></form>
 <section class="panel" id="teamSec"><h2>Team accounts</h2><p>People who can sign in here. Each role decides what they can see and change.</p><div id="roleKey" class="muted" style="font-size:14px;margin-bottom:10px"></div><div class="ulist" id="ulist"><span class="muted">Loading…</span></div>
  <form id="userForm" class="form"><div class="three"><label>Name<input name="name" id="n-name" required maxlength="80"></label><label>Email<input type="email" name="email" id="n-email" required maxlength="120"></label><label>Temporary password<input type="text" name="password" id="n-pw" required minlength="8" autocomplete="new-password"></label></div><label>Role<select name="role" id="n-role"></select></label><div><button type="submit" class="btn">Add team member</button></div></form></section>
 <section class="panel" id="rolesSec" hidden><h2>Edit roles</h2><p>Choose what each role can do, rename them, or make your own. Owner and Administrator always keep full access. Changes apply straight away.</p><div id="rolesBox"><span class="muted">Loading…</span></div></section>
 <form class="panel" id="pwForm"><h2>Your password</h2><p>Changing it signs you out everywhere else.</p><div class="form"><div class="two"><label>Current password<input type="password" name="current" id="pw-cur" required autocomplete="current-password"></label><label>New password<input type="password" name="next" id="pw-new" required minlength="8" autocomplete="new-password"></label></div><div><button type="submit" class="btn">Change password</button></div></div></form>
 <section class="panel" id="dataSec"><h2>Data</h2><p>Load a sample church to try things out, or remove everything to start fresh.</p><div id="body"></div></section>`},
 bind(){
  $('#installApp').onclick=installHelp;$('#arrNav').onclick=arrangeMenu;
  const f=$('#siteForm');for(const [k,v] of Object.entries({name:SITE.name,tagline:SITE.tagline,about:SITE.about,services:SITE.services,address:SITE.address,email:SITE.email,phone:SITE.phone}))f.elements[k].value=v||'';
  f.onsubmit=e=>{e.preventDefault();const fd=new FormData(f);SITE={...SITE,...Object.fromEntries([...fd].map(([k,v])=>[k,String(v).trim()])),id:'site',sample:false};queueOp('settings','site',SITE);toast('Website details saved.')};
  const loadRoles=async()=>{const sec=$('#rolesSec');if(ME.role!=='owner')return;sec.hidden=false;
    try{const d=await api('/api/admin/roles');
      const card=(k,v)=>`<form class="rolecard" data-r="${esc(k)}" style="border:1px solid #e5e0da;border-radius:12px;padding:14px;margin-bottom:12px"><div class="two"><label>Name<input name="label" maxlength="40" required value="${esc(v.label)}" ${v.locked?'disabled':''}></label><label>Description<input name="desc" maxlength="240" value="${esc(v.desc)}" ${v.locked?'disabled':''}></label></div><div style="display:grid;gap:6px;margin:10px 0">${Object.entries(d.caps).map(([c,cv])=>`<label style="display:flex;flex-direction:row;gap:10px;align-items:flex-start;justify-content:flex-start;font-weight:500"><input type="checkbox" name="caps" value="${c}" ${v.caps.includes(c)?'checked':''} ${v.locked?'disabled':''} style="width:20px;height:20px;min-height:0;padding:0;flex:none;margin:2px 0 0"><span style="text-align:left"><b>${esc(cv.label)}</b><br><small class="muted">${esc(cv.desc)}</small></span></label>`).join('')}</div>${v.locked?'<p class="muted" style="margin:0">Always full access.</p>':`<div class="bar"><button type="submit" class="btn p">Save</button>${v.custom?`<button type="button" class="btn d" data-delr="${esc(k)}">Delete role</button>`:'<button type="button" class="btn g" data-resetr="'+esc(k)+'">Reset to default</button>'}<span class="muted" style="align-self:center">${v.users} ${v.users===1?'person':'people'}</span></div>`}</form>`;
      $('#rolesBox').innerHTML=Object.entries(d.roles).map(([k,v])=>card(k,v)).join('')+`<form class="rolecard" data-r="" style="border:1px dashed #b9b2aa;border-radius:12px;padding:14px"><h3 style="margin:0 0 8px;font-size:16px">New role</h3><div class="two"><label>Name<input name="label" maxlength="40" required placeholder="e.g. Youth leader"></label><label>Description<input name="desc" maxlength="240"></label></div><div style="display:grid;gap:6px;margin:10px 0">${Object.entries(d.caps).map(([c,cv])=>`<label style="display:flex;flex-direction:row;gap:10px;align-items:flex-start;justify-content:flex-start;font-weight:500"><input type="checkbox" name="caps" value="${c}" style="width:20px;height:20px;min-height:0;padding:0;flex:none;margin:2px 0 0"><span style="text-align:left"><b>${esc(cv.label)}</b></span></label>`).join('')}</div><button type="submit" class="btn p">Create role</button></form>`}
    catch(e){$('#rolesBox').textContent=e.message}};
  $('#rolesBox').onsubmit=async e=>{e.preventDefault();const f=e.target,fd=new FormData(f);try{await api('/api/admin/roles',{method:'POST',body:JSON.stringify({id:f.dataset.r||undefined,label:fd.get('label'),desc:fd.get('desc'),caps:fd.getAll('caps')})});toast(f.dataset.r?'Role saved.':'Role created.');loadRoles();loadUsers()}catch(er){toast(er.message)}};
  $('#rolesBox').onclick=async e=>{const d=e.target.closest('[data-delr]'),r=e.target.closest('[data-resetr]');try{
    if(d&&confirm('Delete this role?')){await api('/api/admin/roles/'+d.dataset.delr,{method:'DELETE'});toast('Role deleted.');loadRoles();loadUsers()}
    if(r){const f=r.closest('form');await api('/api/admin/roles',{method:'POST',body:JSON.stringify({id:r.dataset.resetr,label:'x',reset:true})});toast('Role reset.');loadRoles();loadUsers()}}catch(er){toast(er.message)}};
  const loadUsers=async()=>{try{const d=await api('/api/admin/users');const rs=d.roles,isOwner=d.me.role==='owner',assignable=Object.entries(rs).filter(([k])=>k!=='owner'&&(k!=='admin'||isOwner));$('#n-role').innerHTML=assignable.map(([k,v])=>`<option value="${k}" ${k==='coordinator'?'selected':''}>${esc(v.label)}</option>`).join('');$('#roleKey').innerHTML=Object.values(rs).map(v=>`<b>${esc(v.label)}:</b> ${esc(v.desc)}`).join('<br>');
    $('#ulist').innerHTML=d.users.map(u=>`<div class="person"><span class="av" style="--c:${pcolor('u'+u.id)}">${esc(initials(u.name))}</span><div>${esc(u.name)}${u.id===d.me.id?' <span class="kind">You</span>':''}<small>${esc(u.email)}</small></div>${u.id===d.me.id||u.role==='owner'||(u.role==='admin'&&!isOwner)?`<span class="muted">${esc(rs[u.role]?.label||u.role)}</span>`:`<select data-ur="${esc(u.id)}" style="width:auto" aria-label="Role for ${esc(u.name)}">${Object.entries(rs).filter(([k])=>isOwner||(k!=='owner'&&k!=='admin')).map(([k,v])=>`<option value="${k}" ${k===u.role?'selected':''}>${k==='owner'?'Make owner (hand over)':esc(v.label)}</option>`).join('')}</select><button type="button" class="btn s d" data-du="${esc(u.id)}">Remove</button>`}</div>`).join('')}catch(e){$('#ulist').textContent=e.message}};
  loadUsers();loadRoles();
  if(!can('settings'))$('#siteForm').hidden=true;if(!can('team')){$('#teamSec').hidden=true;$('#dataSec').hidden=true}
  $('#ulist').onchange=async e=>{const r=e.target.closest('[data-ur]');if(!r)return;if(r.value==='owner'&&!confirm('Hand over ownership? You will become an administrator and cannot undo this yourself.')){loadUsers();return}try{await api('/api/admin/users/'+r.dataset.ur+'/role',{method:'POST',body:JSON.stringify({role:r.value})});if(r.value==='owner'){toast('Ownership handed over. Reloading…');setTimeout(()=>location.reload(),900)}else toast('Role changed. They will need to sign in again.');loadUsers()}catch(err){toast(err.message);loadUsers()}};
  $('#ulist').onclick=e=>{const b=e.target.closest('[data-du]');if(b)confirmDlg('Remove this person?','They will no longer be able to sign in.','Remove',async()=>{try{await api('/api/admin/users/'+b.dataset.du,{method:'DELETE'});toast('Removed.');loadUsers()}catch(err){toast(err.message)}})};
  $('#userForm').onsubmit=async e=>{e.preventDefault();const fd=Object.fromEntries(new FormData(e.target));try{await api('/api/admin/users',{method:'POST',body:JSON.stringify(fd)});e.target.reset();toast(fd.name+' can now sign in. Share the temporary password with them.');loadUsers()}catch(err){toast(err.message)}};
  $('#pwForm').onsubmit=async e=>{e.preventDefault();const fd=Object.fromEntries(new FormData(e.target));try{await api('/api/admin/password',{method:'POST',body:JSON.stringify(fd)});e.target.reset();toast('Password changed.')}catch(err){toast(err.message)}};
  $('#body').addEventListener('click',e=>{if(e.target.closest('#resetBtn'))confirmDlg('Clear all data?','This deletes every ministry, volunteer and shift for everyone. You can undo right after.','Clear everything',()=>undoable('All data cleared.',()=>{for(const c of SCHED)for(const id of [...S[c].keys()])del(c,id)}))})},
 body(){const n=S.units.size+S.people.size+S.slots.size;return `<p style="margin:0 0 12px">${S.units.size} ministries and groups, ${S.people.size} volunteers, ${S.slots.size} shifts.</p><div class="bar"><button type="button" class="btn" id="loadSample">Load sample church</button>${n?'<button type="button" class="btn d" id="resetBtn">Clear all data</button>':''}</div>`}};

/* ---------- check-in ---------- */
const BK={kind:'people'};
const CI={d:null,err:'',stream:null,timer:0,last:'',lastAt:0};
async function loadCI(){try{CI.d=await api('/api/admin/checkin');CI.err=''}catch(e){CI.err=e.message}if(cur==='checkin')paint()}
function stopCam(){clearInterval(CI.timer);CI.timer=0;if(CI.stream){CI.stream.getTracks().forEach(t=>t.stop());CI.stream=null}const v=$('#ciVid');if(v){v.srcObject=null;v.hidden=true}}
const clk=ts=>ts?new Date(ts).toLocaleTimeString([],{hour:'numeric',minute:'2-digit'}):'';
function showRes(ok,text){const r=$('#ciRes');if(!r)return;r.className=ok?'ok':'bad';r.textContent=text;r.hidden=false}
async function doScan(text){text=String(text||'').trim();if(!text)return;if(text===CI.last&&Date.now()-CI.lastAt<4000)return;CI.last=text;CI.lastAt=Date.now();
  try{const d=await api('/api/admin/checkin/scan',{method:'POST',body:JSON.stringify({token:text})});showRes(true,`${d.name} checked ${d.action==='in'?'IN':'OUT'} · ${d.shift.role} · ${fmtTime(d.shift.start)}`);loadCI()}catch(e){showRes(false,e.message)}}
async function startCam(){if(!('BarcodeDetector' in window)){toast('This browser cannot scan with the camera. Use a handheld scanner, or paste the link below.');return}
  try{const det=new BarcodeDetector({formats:['qr_code']});CI.stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:'environment'}});const v=$('#ciVid');v.srcObject=CI.stream;v.hidden=false;await v.play();
    CI.timer=setInterval(async()=>{try{const r=await det.detect(v);if(r[0])doScan(r[0].rawValue)}catch{}},400)}catch(e){stopCam();toast('Could not open the camera. Check the browser permission.')}}
async function ciAct(person,slot,action){try{await api('/api/admin/checkin',{method:'POST',body:JSON.stringify({person,slot,action})});loadCI()}catch(e){toast(e.message)}}
async function exportHours(){try{const d=await api('/api/admin/checkin/hours');download('volunteer-hours.csv',csv([['Date','Volunteer','Email','Ministry','Role','Shift','Scheduled start','Scheduled end','Checked in','Checked out','Minutes','Recorded by']].concat(d.rows.map(r=>[r.day,r.name,r.email,r.ministry,r.role,r.shift,r.start,r.end,clk(r.inAt),clk(r.outAt),r.minutes??'',r.by]))))}catch(e){toast(e.message)}}
function ciHTML(d){
  const t=d.totals;
  const chip=p=>p.state==='in'?`<span class="flag ok">In ${esc(clk(p.inAt))}</span>`:p.state==='out'?`<span class="flag">Done ${esc(clk(p.inAt))}–${esc(clk(p.outAt))}</span>`:'<span class="flag warn">Not here yet</span>';
  const btns=(p,s)=>p.state==='none'?`<button type="button" class="btn s" data-ci="in" data-p="${esc(p.id)}" data-s="${esc(s.slot)}">Check in</button>`:p.state==='in'?`<button type="button" class="btn s" data-ci="out" data-p="${esc(p.id)}" data-s="${esc(s.slot)}">Check out</button> <button type="button" class="btn s g" data-ci="undo" data-p="${esc(p.id)}" data-s="${esc(s.slot)}">Undo</button>`:`<button type="button" class="btn s g" data-ci="undo" data-p="${esc(p.id)}" data-s="${esc(s.slot)}">Undo</button>`;
  const list=d.shifts.map(s=>`<section class="panel" style="margin-bottom:14px"><h2 style="margin:0 0 2px">${esc(s.role)}</h2><p class="muted" style="margin:0 0 6px">${esc(s.unit)} · ${esc(s.title)} · ${esc(fmtTime(s.start))}–${esc(fmtTime(s.end))}</p>${s.people.map(p=>`<div class="ciRow"><div><b>${esc(p.name)}</b></div><div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;justify-content:flex-end">${chip(p)}${btns(p,s)}</div></div>`).join('')}</section>`).join('');
  return `<div class="stats">${stat(t.expected,'scheduled today')}${stat(t.here,'here now',true)}${stat(t.done,'checked out')}</div>${list||'<div class="empty">Nobody is scheduled to serve today.</div>'}`}
V.checkin={shell(){return `<div class="top"><div><h1>Check-in</h1><p>Scan volunteers in and out of today's shifts.</p></div><div class="bar"><a class="btn" href="#badges" style="text-decoration:none">Print QR badges</a><button type="button" class="btn" id="ciExport">Export hours</button></div></div>
  <section class="panel" style="margin-bottom:20px"><h2 style="margin:0 0 4px">Scan a volunteer</h2><p class="muted" style="margin:0 0 10px">The first scan checks them in, the next scan checks them out.</p>
  <form id="ciForm" class="bar"><input id="ciCode" placeholder="Handheld scanner or paste a check-in link" autocomplete="off" style="flex:1;min-width:220px"><button type="submit" class="btn p">Check</button><button type="button" class="btn" id="ciCam">Use camera</button></form>
  <video id="ciVid" hidden playsinline muted></video><p id="ciRes" hidden role="status"></p></section><div id="body"></div>`},
 body(){if(CI.err)return `<div class="empty">${esc(CI.err)}</div>`;return CI.d?ciHTML(CI.d):'<div class="empty">Loading…</div>'},
 bind(){stopCam();CI.d=null;$('#ciForm').onsubmit=e=>{e.preventDefault();const i=$('#ciCode');doScan(i.value);i.value='';i.focus()};$('#ciCam').onclick=startCam;$('#ciExport').onclick=exportHours;
  $('#body').onclick=e=>{const b=e.target.closest('[data-ci]');if(b)ciAct(b.dataset.p,b.dataset.s,b.dataset.ci)};$('#ciCode').focus();loadCI()}};
V.badges={shell(){return `<div class="top"><div><h1>QR badges</h1><p>One personal QR code for each volunteer. Print, cut out and hand them out.</p></div><div class="bar no-print"><select id="bgKind" style="width:auto" aria-label="Whose badges"><option value="people">Volunteers</option><option value="members">Everyone in the directory</option></select><a class="btn" href="#checkin" style="text-decoration:none">Back</a><button type="button" class="btn p" id="bgPrint">Print</button></div></div><div id="body"></div>`},
 body(){if(!CI.badges)return '<div class="empty">Loading…</div>';if(!CI.badges.length)return '<div class="empty">Add volunteers first.</div>';
  return `<div class="badges">${CI.badges.map(b=>{const q=qrcode(0,'M');q.addData(location.origin+'/c/'+b.token);q.make();return `<div class="badge"><span data-brand="30" style="display:flex;justify-content:center;margin-bottom:4px"></span><small>${esc(SITE.name||'')}</small><b>${esc(b.name)}</b>${q.createSvgTag({cellSize:4,margin:0,scalable:true})}<small>Scan to check in or out</small><div class="no-print" style="margin-top:8px"><button type="button" class="btn s g" data-reset="${esc(b.id)}">New code</button></div></div>`}).join('')}</div>`},
 bind(){window.applyBrand&&applyBrand();CI.badges=null;$('#bgPrint').onclick=()=>print();$('#bgKind').value=BK.kind;$('#bgKind').onchange=e=>{BK.kind=e.target.value;CI.badges=null;paint();loadBadges()};
  $('#body').onclick=e=>{const b=e.target.closest('[data-reset]');if(b)confirmDlg('Replace this QR code?','The old printed code will stop working.','Replace',async()=>{try{await api('/api/admin/checkin/reset',{method:'POST',body:JSON.stringify({person:b.dataset.reset})});toast('New code made.');CI.badges=(await api('/api/admin/checkin/badges?kind='+BK.kind)).badges;paint()}catch(x){toast(x.message)}})};
  loadBadges()}};
function loadBadges(){api('/api/admin/checkin/badges?kind='+BK.kind).then(d=>{CI.badges=d.badges;paint()}).catch(x=>toast(x.message))}
addEventListener('hashchange',stopCam);
setInterval(()=>{if(cur==='checkin'&&!document.hidden)loadCI()},15000);

let cur=null,raf=0;
function route(){const h=location.hash.slice(1);st.view=V[h]?h:'today';
  if(mode!=='loading'&&!canView(st.view)){const first=['today','members','giving','analytics','website','settings'].find(canView)||'settings';if(location.hash!=='#'+first){location.hash='#'+first;return}st.view=first}
  for(const a of document.querySelectorAll('#nav a'))a.classList.toggle('on',a.dataset.v===st.view);
  if(mode==='loading')return;cur=st.view;main.innerHTML=V[cur].shell();V[cur].bind();draw();scrollTo(0,0)}
function draw(){if(mode==='loading'||!cur)return;const b=$('#body');if(!b)return;const y=scrollY;b.innerHTML=V[cur].body();scrollTo(0,y);$('#loadSample')&&($('#loadSample').onclick=loadSample);if(dlg.open&&dlgRefresh)dlgRefresh()}
function paint(){cancelAnimationFrame(raf);raf=requestAnimationFrame(draw)}
addEventListener('hashchange',route);

function loadSample(){if(!window.flockSample){toast('Sample data is unavailable.');return}const d=window.flockSample(today());for(const c of SCHED)for(const o of d[c])put(c,o);toast('Sample church loaded.')}
$('#logoutBtn').onclick=async()=>{try{await api('/api/auth/logout',{method:'POST'})}catch{}location.href='/admin/login'};

/* ---------- drag to reorder (mouse, touch and pen) ---------- */
function sortable(box,onDrop){
  box.addEventListener('pointerdown',e=>{const h=e.target.closest('[data-grip]');if(!h||!box.contains(h))return;
    const item=h.closest('[data-k]');if(!item)return;const par=item.parentNode;e.preventDefault();
    item.classList.add('dragging');
    const move=ev=>{const sibs=[...par.children].filter(x=>x!==item);let before=null;
      for(const x of sibs){const r=x.getBoundingClientRect();if(ev.clientY<r.top+r.height/2){before=x;break}}
      if(before?before!==item.nextSibling:item!==par.lastElementChild)par.insertBefore(item,before)};
    const up=()=>{removeEventListener('pointermove',move);removeEventListener('pointerup',up);removeEventListener('pointercancel',up);item.classList.remove('dragging');onDrop([...par.children].map(x=>x.dataset.k))};
    addEventListener('pointermove',move);addEventListener('pointerup',up);addEventListener('pointercancel',up)})}
const GRIP='<span data-grip title="Drag to reorder" aria-label="Drag to reorder" role="img" style="cursor:grab;touch-action:none;padding:8px 6px;color:#999;font-size:18px;line-height:1;user-select:none">⠿</span>';

/* ---------- admin menu order (saved on this device) ---------- */
function applyNavOrder(){const nav=$('#nav');let o=[];try{o=JSON.parse(localStorage.getItem('hcf_nav')||'[]')}catch{}
  for(const v of o){const a=nav.querySelector(`a[data-v="${v}"]`);if(a)nav.append(a)}
  const rest=[...nav.querySelectorAll('a')].filter(a=>!o.includes(a.dataset.v));for(const a of rest)nav.append(a)}
function arrangeMenu(){const nav=[...document.querySelectorAll('#nav a[data-v]')].filter(a=>!a.hidden);
  const draw=()=>{const cur=[...document.querySelectorAll('#nav a[data-v]')].filter(a=>!a.hidden);
    $('#navList').innerHTML=cur.map((a,i)=>`<div data-k="${a.dataset.v}" style="display:flex;gap:6px;align-items:center;padding:6px 0;border-bottom:1px solid #eee">${GRIP}<span style="flex:1;font-weight:600">${esc(a.textContent.trim())}</span><button type="button" class="btn s g" data-n="${a.dataset.v}" data-d="-1" ${i?'':'disabled'}>↑</button><button type="button" class="btn s g" data-n="${a.dataset.v}" data-d="1" ${i<cur.length-1?'':'disabled'}>↓</button></div>`).join('')};
  openDlg('Arrange admin menu','<p class="muted" style="margin:0 0 8px">Saved on this device only.</p><div id="navList"></div><button type="button" class="btn s g" id="navReset" style="margin-top:10px">Reset</button>',{ok:'Done'});
  draw();sortable($('#navList'),order=>{const nv=$('#nav');const vis=[...nv.querySelectorAll('a[data-v]')].filter(x=>!x.hidden);const slots=vis.map(x=>x);order.forEach((v,i)=>{const a=nv.querySelector(`a[data-v="${v}"]`);if(a)nv.append(a)});[...nv.querySelectorAll('a[data-v]')].filter(x=>x.hidden).forEach(x=>nv.append(x));localStorage.setItem('hcf_nav',JSON.stringify([...nv.querySelectorAll('a[data-v]')].map(x=>x.dataset.v)));draw()});
  $('#navList').onclick=e=>{const b=e.target.closest('[data-n]');if(!b)return;const cur=[...document.querySelectorAll('#nav a[data-v]')],a=cur.find(x=>x.dataset.v===b.dataset.n),vis=cur.filter(x=>!x.hidden),i=vis.indexOf(a),t=vis[i+ +b.dataset.d];if(!t)return;+b.dataset.d<0?t.before(a):t.after(a);localStorage.setItem('hcf_nav',JSON.stringify([...document.querySelectorAll('#nav a[data-v]')].map(x=>x.dataset.v)));draw()};
  $('#navReset').onclick=()=>{localStorage.removeItem('hcf_nav');location.reload()}}

/* ---------- boot ---------- */
async function reloadAll(){
  try{const d=await api('/api/admin/data');for(const c of COLS)S[c]=new Map((d[c]||[]).map(o=>[o.id,o]));SITE=d.site||{};ME=d.me;if(d.perms){PERMS=d.perms;ROLES=d.roles||{}}
    for(const a of document.querySelectorAll('#nav a[data-v]'))a.hidden=!canView(a.dataset.v);
    applyNavOrder();
    $('#mode').textContent='Signed in as '+ME.name+' · '+PERMS.label;
    if(mode==='loading'){mode='api';route()}else paint()}
  catch(e){if(mode==='loading')main.innerHTML=`<div class="loading">Could not load data: ${esc(e.message)}. Retrying…</div>`;setTimeout(reloadAll,4000)}}
function listen(){
  const es=new EventSource('/api/admin/events');let lost=false;
  es.onmessage=e=>{let m;try{m=JSON.parse(e.data)}catch{return}if(m.origin===CLIENT)return;
    for(const o of m.ops||[]){if(o.col==='settings'){if(o.id==='site'&&o.data)SITE=o.data;continue}if(!S[o.col])continue;o.data?S[o.col].set(o.id,o.data):S[o.col].delete(o.id)}
    paint();if(m.origin==='web')toast('New sign-up from the website.');if(m.origin==='web-event')toast('New event sign-up from the website.');if(m.origin==='web-group')toast('New group request from the website.')};
  es.onerror=()=>{lost=true;$('#mode').textContent='Reconnecting…'};
  es.onopen=()=>{if(lost){lost=false;reloadAll()}}}
let installEvt=null;addEventListener('beforeinstallprompt',e=>{e.preventDefault();installEvt=e;if($('#installBtn'))$('#installBtn').hidden=false});
if('serviceWorker' in navigator)addEventListener('load',()=>navigator.serviceWorker.register('/sw.js').catch(()=>{}));
function installHelp(){const ua=navigator.userAgent,ios=/iPhone|iPad|iPod/.test(ua)||(/Macintosh/.test(ua)&&navigator.maxTouchPoints>1),android=/Android/.test(ua);
  const steps=installEvt?'<p style="margin:0 0 12px">Add the admin to your home screen so it opens like an app.</p><button type="button" class="btn p" id="doInstall">Install app</button>':ios?'<ol style="line-height:1.8;padding-left:20px;margin:0"><li>Open this page in <b>Safari</b>.</li><li>Tap <b>Share</b> (the square with an arrow).</li><li>Choose <b>Add to Home Screen</b>, then <b>Add</b>.</li></ol>':android?'<ol style="line-height:1.8;padding-left:20px;margin:0"><li>Open this page in <b>Chrome</b>.</li><li>Tap the <b>⋮</b> menu.</li><li>Choose <b>Install app</b> or <b>Add to Home screen</b>.</li></ol>':'<p style="margin:0">In Chrome or Edge, click the <b>install</b> icon at the right of the address bar.</p>';
  openDlg('Install the admin app',steps,{});const b=$('#doInstall');if(b)b.onclick=async()=>{installEvt.prompt();await installEvt.userChoice.catch(()=>{});installEvt=null;closeDlg()}}
window.APP={can,unitForm,shiftForm,sortable,GRIP,$,esc,uid,iso,parse,addDays,today,fmtDay,fmtTime,byName,initials,pcolor,S,put,del,api,toast,openDlg,confirmDlg,closeDlg,undoable,stat,csv,download,paint,V,queueOp,units,uname,descIds,BK,getSite:()=>SITE,setSite:o=>{SITE=o;queueOp('settings','site',SITE)}};
route();reloadAll();listen();
}
