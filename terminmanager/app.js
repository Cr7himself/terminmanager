(() => {
const $=s=>document.querySelector(s),fmt=(v,o={})=>new Intl.DateTimeFormat('de-DE',o).format(new Date(v));
const cfg=window.TM_CONFIG||{}, configured=!!(cfg.SUPABASE_URL?.startsWith('https://')&&!cfg.SUPABASE_URL.includes('DEIN-')&&cfg.SUPABASE_ANON_KEY&&!cfg.SUPABASE_ANON_KEY.includes('DEIN_'));
let page='home',editing=null,items=[],session=localStorage.getItem('tm-session')||'',accountKey=localStorage.getItem('tm-account-key')||'',remember=localStorage.getItem('tm-remember')==='1',theme=localStorage.getItem('tm-theme')||'dark',pushSub=null;

if(theme==='light')document.body.classList.add('light');

const api=async(action,data={})=>{
if(!configured)throw Error('Bitte zuerst config.js mit deinen Supabase-Daten einrichten.');
const r=await fetch(cfg.SUPABASE_URL+'/functions/v1/terminmanager',{
method:'POST',
headers:{
'Content-Type':'application/json',
'apikey':cfg.SUPABASE_ANON_KEY,
'Authorization':'Bearer '+(session||cfg.SUPABASE_ANON_KEY)
},
body:JSON.stringify({action,...data})
});
const j=await r.json().catch(()=>({error:'Serverantwort konnte nicht gelesen werden.'}));
if(!r.ok)throw Error(j.error||'Anfrage fehlgeschlagen.');
return j
};

function toast(t){
$('#toast').textContent=t;
$('#toast').style.display='block';
setTimeout(()=>$('#toast').style.display='none',3200)
}

function esc(s=''){
return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
}

const future=()=>items.filter(x=>!x.done&&new Date(x.starts_at)>=new Date()).sort((a,b)=>a.starts_at.localeCompare(b.starts_at));
const past=()=>items.filter(x=>x.done||new Date(x.starts_at)<new Date()).sort((a,b)=>b.starts_at.localeCompare(a.starts_at));

async function refresh(){
const r=await api('appointments-list');
items=r.appointments||[];
render()
}

function row(x){
let d=new Date(x.starts_at);
return `<article class="row ${x.done?'done':''}">
<div class="date"><b>${fmt(d,{day:'2-digit'})}</b><span>${fmt(d,{month:'short'})}</span></div>
<div class="rowmain">
<h3>${esc(x.title)}${x.done?'<span class="tag">ERLEDIGT</span>':''}</h3>
<div class="rowmeta">
<span>◷ ${fmt(d,{weekday:'short',hour:'2-digit',minute:'2-digit'})} Uhr</span>
${x.location?`<span>⌖ ${esc(x.location)}</span>`:''}
<span>${esc(x.category||'Privat')}</span>
</div>
</div>
<div class="actions">
<button title="Erledigt / offen" onclick="toggleDone('${x.id}')">✓</button>
<button title="Bearbeiten" onclick="editItem('${x.id}')">✎</button>
<button title="Duplizieren" onclick="duplicateItem('${x.id}')">▢</button>
<button title="Löschen" onclick="deleteItem('${x.id}')">×</button>
</div>
</article>`
}

function countdown(d){
let s=Math.max(0,Math.floor((new Date(d)-Date.now())/1000)),
days=Math.floor(s/86400),
h=Math.floor(s%86400/3600),
m=Math.floor(s%3600/60);
return `<div class="count"><b>${days}</b><span>Tage</span><b>${String(h).padStart(2,'0')}</b><span>Std.</span><b>${String(m).padStart(2,'0')}</b><span>Min.</span></div>`
}

function render(){
document.querySelectorAll('[data-page]').forEach(b=>b.classList.toggle('active',b.dataset.page===page));
let f=future(),p=past();

if(page==='home'){
let week=f.filter(x=>new Date(x.starts_at).getTime()<=Date.now()+7*86400000).slice(0,3),n=week[0];
$('#app').innerHTML=n?
`<section class="hero">
<div class="eyebrow">ALS NÄCHSTES</div>
<h2>Dein nächster Termin</h2>
<h3>${esc(n.title)}</h3>
<div class="meta">
<span>▦ ${fmt(n.starts_at,{weekday:'long',day:'numeric',month:'long',year:'numeric'})}</span>
<span>◷ ${fmt(n.starts_at,{hour:'2-digit',minute:'2-digit'})} Uhr</span>
${n.location?`<span>⌖ ${esc(n.location)}</span>`:''}
${n.address?`<span>⌖ ${esc(n.address)}</span>`:''}
</div>
${countdown(n.starts_at)}
${n.description?`<p class="meta">${esc(n.description)}</p>`:''}
</section>
${week.length>1?`<div class="section"><h2>Weitere Termine</h2></div><div class="list">${week.slice(1).map(row).join('')}</div>`:''}`
:
`<section class="hero"><div class="empty">Keine Termine</div></section>`
}

else if(page==='appointments'){
$('#app').innerHTML=`
<div class="pagehead">
<div>
<div class="eyebrow">DEINE PLANUNG</div>
<h1>Alle deine Termine</h1>
<p class="sub">Deine Termine chronologisch sortiert.</p>
</div>
<button class="btn" onclick="openModal()">＋ Neuer Termin</button>
</div>
<input class="search" id="search" placeholder="Termine durchsuchen …">
<div id="results"></div>`;
drawResults()
}

else{
$('#app').innerHTML=`
<div class="pagehead">
<div>
<div class="eyebrow">PERSÖNLICH ANPASSEN</div>
<h1>Einstellungen</h1>
<p class="sub">Passe deinen Terminmanager an.</p>
</div>
</div>
<div class="settings">
<section class="card">
<h3>Darstellung</h3>
<p>Wechsle zwischen dunklem und hellem Design.</p>
<button class="btn secondary" onclick="toggleTheme()">Darstellung wechseln</button>
</section>
<section class="card">
<h3>Push-Benachrichtigungen</h3>
<p>Status: <b>${esc(pushStatus())}</b>. Aktiviere echte Push-Erinnerungen. Der Versand läuft über Supabase – auch wenn die Website geschlossen ist.</p>
<button class="btn secondary" onclick="enablePush()">Push aktivieren</button>
<button class="btn secondary" onclick="testPush()">Test senden</button>
<button class="btn secondary" onclick="disablePush()">Dieses Gerät entkoppeln</button>
</section>
<section class="card">
<h3>Apple Watch</h3>
<p>Die Website koppelt keine Apple Watch direkt. Wenn Web-Mitteilungen auf deinem iPhone funktionieren, kannst du sie in den iPhone-Mitteilungseinstellungen auf die gekoppelte Watch spiegeln.</p>
<p>iPhone: Einstellungen → Mitteilungen → Terminmanager/Home-Bildschirm-Web-App → Mitteilungen erlauben. Auf der Watch: Mitteilungen → iPhone-Hinweise spiegeln.</p>
</section>
<section class="card">
<h3>Deine Daten</h3>
<p>Termine sind mit deinem Konto synchronisiert. Exportiere eine JSON-Sicherung oder lösche alle Termine.</p>
<button class="btn secondary" onclick="exportData()">Termine exportieren (JSON)</button>
<button class="btn secondary" onclick="clearAll()">Alle Termine löschen</button>
</section>
<section class="card">
<h3>Konto & Zugang</h3>
<p>Dein Zugangscode kann nicht zurückgesetzt werden. Bewahre deinen Kontoschlüssel sicher auf.</p>
<button class="btn secondary" onclick="showAccountKey()">Kontoschlüssel anzeigen</button>
<button class="btn secondary" onclick="changePin()">PIN ändern</button>
<button class="btn secondary" onclick="logout()">Abmelden</button>
</section>
<section class="card">
<h3>Geräte</h3>
<p>Push-Abonnements für dieses Konto verwalten.</p>
<button class="btn secondary" onclick="listDevices()">Aktive Geräte anzeigen</button>
</section>
</div>`
}
}

function drawResults(){
let q=($('#search')?.value||'').toLowerCase(),
f=future().filter(x=>(x.title+' '+x.location+' '+x.address).toLowerCase().includes(q)),
p=past().filter(x=>(x.title+' '+x.location).toLowerCase().includes(q));

$('#results').innerHTML=`
<h2 class="sectionlabel">Bevorstehend · ${f.length}</h2>
<div class="list">${f.map(row).join('')||'<div class="emptybox">Keine bevorstehenden Termine gefunden.</div>'}</div>
<h2 class="sectionlabel" style="margin-top:35px">Vergangene Termine · ${p.length}</h2>
<div class="list">${p.map(row).join('')||'<div class="emptybox">Noch keine vergangenen Termine.</div>'}</div>`;

$('#search').oninput=drawResults
}

function go(p){page=p;render()}
document.querySelectorAll('[data-page]').forEach(b=>b.onclick=()=>go(b.dataset.page));
$('#theme').onclick=toggleTheme;
$('#topAdd').onclick=()=>openModal();
$('#mobileAdd').onclick=()=>openModal();

function toggleTheme(){
document.body.classList.toggle('light');
theme=document.body.classList.contains('light')?'light':'dark';
localStorage.setItem('tm-theme',theme)
}

function openModal(x=null){
editing=x;
$('#modalTitle').textContent=x?'Termin bearbeiten':'Neuer Termin';
$('#title').value=x?.title||'';
$('#location').value=x?.location||'';
$('#address').value=x?.address||'';
$('#description').value=x?.description||'';
$('#category').value=x?.category||'Privat';
let d=x?new Date(x.starts_at):new Date(Date.now()+3600000);
$('#date').value=`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
$('#time').value=d.toTimeString().slice(0,5);
let chosen=x?.reminders||[10080,1440,0];
document.querySelectorAll('.checks input').forEach(c=>c.checked=chosen.includes(Number(c.value)));
$('#modalbg').classList.add('show')
}

function closeModal(){$('#modalbg').classList.remove('show')}
$('#close').onclick=$('#cancel').onclick=closeModal;
$('#modalbg').onclick=e=>{if(e.target.id==='modalbg')closeModal()};

$('#form').onsubmit=async e=>{
e.preventDefault();
let local=new Date($('#date').value+'T'+$('#time').value);
if(!$('#title').value.trim())return;
if(local<new Date()){toast('Bitte wähle einen zukünftigen Zeitpunkt.');return}

let obj={
...(editing?{id:editing.id}:{}),
title:$('#title').value.trim(),
location:$('#location').value.trim(),
address:$('#address').value.trim(),
description:$('#description').value.trim(),
category:$('#category').value,
starts_at:local.toISOString(),
done:editing?.done||false,
reminders:[...document.querySelectorAll('.checks input:checked')].map(c=>Number(c.value))
};

try{
await api('appointment-save',{appointment:obj});
await refresh();
closeModal();
toast('Termin gespeichert. Erinnerungen wurden eingeplant.');
}catch(e){toast(e.message)}
};

window.toggleDone=async id=>{
let x=items.find(a=>a.id===id);
try{
await api('appointment-save',{appointment:{...x,done:!x.done}});
await refresh()
}catch(e){toast(e.message)}
};

window.editItem=id=>openModal(items.find(x=>x.id===id));

window.duplicateItem=id=>{
let x=items.find(x=>x.id===id);
openModal({...x,id:null,title:x.title+' (Kopie)',done:false})
};

window.deleteItem=async id=>{
if(confirm('Diesen Termin wirklich löschen?'))
try{
await api('appointment-delete',{id});
await refresh();
toast('Termin gelöscht.')
}catch(e){toast(e.message)}
};

window.exportData=()=>{
let a=document.createElement('a'),
u=URL.createObjectURL(new Blob([JSON.stringify(items,null,2)],{type:'application/json'}));
a.href=u;
a.download='terminmanager-export.json';
a.click();
URL.revokeObjectURL(u)
};

window.clearAll=async()=>{
if(confirm('Wirklich alle Termine unwiderruflich löschen?'))
try{
await api('appointments-clear');
await refresh();
toast('Alle Termine wurden gelöscht.')
}catch(e){toast(e.message)}
};

function pushStatus(){
return !('serviceWorker'in navigator)?'Nicht unterstützt':Notification.permission==='granted'?'Berechtigung erteilt':Notification.permission==='denied'?'Blockiert':'Noch nicht aktiviert'
}

function b64(s){
let p='='.repeat((4-s.length%4)%4);
return Uint8Array.from(atob((s+p).replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0))
}

window.enablePush=async()=>{
try{
if(!cfg.VAPID_PUBLIC_KEY||cfg.VAPID_PUBLIC_KEY.includes('DEIN_'))throw Error('Bitte zuerst den VAPID Public Key in config.js eintragen.');
if(!('serviceWorker'in navigator)||!('PushManager'in window))throw Error('Push wird von diesem Browser nicht unterstützt.');
let permission=await Notification.requestPermission();
if(permission!=='granted')throw Error('Benachrichtigungen wurden nicht erlaubt.');
let reg=await navigator.serviceWorker.register('./sw.js');
let sub=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:b64(cfg.VAPID_PUBLIC_KEY)});
await api('push-subscribe',{subscription:sub.toJSON(),device:navigator.userAgent.slice(0,160)});
pushSub=sub;
toast('Push-Erinnerungen sind aktiviert.')
}catch(e){toast(e.message)}
};

window.testPush=async()=>{
try{
await api('push-test');
toast('Testbenachrichtigung wurde gesendet.')
}catch(e){toast(e.message)}
};

window.disablePush=async()=>{
try{
let reg=await navigator.serviceWorker.getRegistration('./');
let sub=await reg?.pushManager.getSubscription();
if(sub){
await api('push-unsubscribe',{endpoint:sub.endpoint});
await sub.unsubscribe()
}
toast('Dieses Gerät wurde entkoppelt.')
}catch(e){toast(e.message)}
};

window.listDevices=async()=>{
try{
let r=await api('push-devices');
alert(r.devices?.length?r.devices.map((d,i)=>`${i+1}. ${d.device||'Gerät'} · hinzugefügt ${new Date(d.created_at).toLocaleString('de-DE')}`).join('\n'):'Keine Geräte verbunden.')
}catch(e){toast(e.message)}
};

window.showAccountKey=()=>alert('Dein Kontoschlüssel:\n\n'+accountKey+'\n\nBewahre ihn sicher auf. Zusammen mit deiner PIN brauchst du ihn auf einem neuen Gerät.');

window.changePin=async()=>{
let oldPin=prompt('Aktuelle vierstellige PIN eingeben:');
if(oldPin===null)return;
let newPin=prompt('Neue vierstellige PIN eingeben:');
if(newPin===null)return;
if(!/^\d{4}$/.test(oldPin)||!/^\d{4}$/.test(newPin)){
toast('Bitte genau vier Ziffern eingeben.');
return
}
try{
await api('pin-change',{old_pin:oldPin,new_pin:newPin});
toast('PIN wurde geändert.')
}catch(e){toast(e.message)}
};

window.logout=async()=>{
try{await api('logout')}catch{}
session='';
localStorage.removeItem('tm-session');
sessionStorage.removeItem('tm-session');
showLogin('login')
};

function showLogin(mode='login',key=''){
let box=$('#loginbox');
$('#loginbg').classList.add('show');
let isCreate=mode==='create';

box.innerHTML=isCreate?
`<div class="eyebrow">DEIN PERSÖNLICHER BEREICH</div>
<h1>Willkommen beim Terminmanager</h1>
<p>Erstelle deinen persönlichen vierstelligen Zugangscode.</p>
<form id="authform">
<label>Dein neuer Zugangscode<input id="pin" inputmode="numeric" maxlength="4" pattern="[0-9]{4}" required placeholder="••••"></label>
<label>Code wiederholen<input id="pin2" inputmode="numeric" maxlength="4" pattern="[0-9]{4}" required placeholder="••••"></label>
<div class="notice">Wichtig: Ein vierstelliger Code ist relativ unsicher. Dein Code kann nicht zurückgesetzt werden. Zusätzlich erhältst du einen Kontoschlüssel, den du für die Anmeldung auf anderen Geräten brauchst. Bewahre ihn sicher auf.</div>
<button class="btn">Konto erstellen</button>
</form>
<div class="loginlinks"><button id="switchlogin">Ich habe bereits ein Konto</button></div>`
:
`<div class="eyebrow">SICHERER ZUGANG</div>
<h1>Schön, dass du da bist.</h1>
<p>Melde dich mit deinem Kontoschlüssel und deinem vierstelligen Zugangscode an.</p>
<form id="authform">
<label>Kontoschlüssel<input id="accountkey" autocomplete="off" required placeholder="Dein Kontoschlüssel" value="${esc(key||accountKey)}" style="letter-spacing:0"></label>
<label>Vierstelliger Zugangscode<input id="pin" inputmode="numeric" maxlength="4" pattern="[0-9]{4}" required placeholder="••••"></label>
<label style="display:flex;align-items:center;gap:8px"><input type="checkbox" id="remember" ${remember?'checked':''} style="width:auto"> Auf diesem Gerät angemeldet bleiben</label>
<button class="btn">Anmelden</button>
</form>
<div class="loginlinks">
<button id="switchcreate">Neues Konto erstellen</button>
<button id="helpkey">Warum brauche ich den Schlüssel?</button>
</div>`;

$('#authform').onsubmit=async e=>{
e.preventDefault();
let pin=$('#pin').value;
if(!/^\d{4}$/.test(pin)){toast('Bitte gib genau vier Ziffern ein.');return}

try{
let r;
if(isCreate){
if(pin!==$('#pin2').value)throw Error('Die Zugangscodes stimmen nicht überein.');
r=await api('account-create',{pin});
accountKey=r.account_key;
alert('Dein persönlicher Kontoschlüssel (einmalig anzeigen):\n\n'+accountKey+'\n\nBitte kopiere und sichere ihn. Ohne diesen Schlüssel kannst du dich auf anderen Geräten nicht anmelden.');
remember=confirm('Möchtest du auf diesem Gerät angemeldet bleiben und deinen Zugang lokal speichern?');
}else{
accountKey=$('#accountkey').value.trim();
r=await api('account-login',{pin,account_key:accountKey});
remember=$('#remember')?.checked;
}

session=r.session_token;
localStorage.setItem('tm-session',session);

if(remember){
localStorage.setItem('tm-account-key',accountKey);
localStorage.setItem('tm-remember','1')
}else{
localStorage.removeItem('tm-session');
session=r.session_token;
sessionStorage.setItem('tm-session',session);
localStorage.removeItem('tm-account-key');
localStorage.removeItem('tm-remember')
}

$('#loginbg').classList.remove('show');
await refresh()
}catch(err){toast(err.message)}
};

if($('#switchlogin'))$('#switchlogin').onclick=()=>showLogin('login');
if($('#switchcreate'))$('#switchcreate').onclick=()=>showLogin('create');
if($('#helpkey'))$('#helpkey').onclick=()=>alert('Der Kontoschlüssel identifiziert dein Konto eindeutig. Eine vierstellige PIN allein kann kein Konto sicher und eindeutig finden. Kontoschlüssel + PIN sind für die Anmeldung auf einem neuen Gerät erforderlich.');
}

async function start(){
if('serviceWorker' in navigator){
navigator.serviceWorker.register('./sw.js').catch(()=>{})
}

if(!configured){
$('#loginbg').classList.remove('show');
$('#app').innerHTML='<section class="hero"><div class="eyebrow">EINRICHTUNG ERFORDERLICH</div><h2>Supabase verbinden</h2><p class="empty">Öffne die Datei <b>config.js</b> und trage dort deine Supabase Project URL und den anon/public Key ein. Die Schritt-für-Schritt-Anleitung steht in README.md.</p></section>';
return
}

if(!session&&sessionStorage.getItem('tm-session'))session=sessionStorage.getItem('tm-session');

if(!session){
showLogin(accountKey?'login':'create');
return
}

try{
$('#loginbg').classList.remove('show');
await refresh();
}catch(e){
session='';
localStorage.removeItem('tm-session');
sessionStorage.removeItem('tm-session');
showLogin('login');
toast('Bitte melde dich erneut an.')
}
}

setInterval(()=>{
if(page==='home'&&!$('#loginbg').classList.contains('show'))render()
},30000);

start();
})();
