(function(){
'use strict';
const J=window.Jaap,$=id=>document.getElementById(id),KEY='samuh-jaap-records-v1',fmt=n=>new Intl.NumberFormat('en-AU').format(n),esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const today=()=>{const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Australia/Adelaide',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());return['year','month','day'].map(k=>parts.find(p=>p.type===k).value).join('-');};
let state=J.fresh(),week=J.weekOf(today()),page=0,reviewId=null,reviewUnit='count',busy=false,storageError='',exportBusy=false;
let cloud = null;
let cloudDirty = false;
let cloudSaving = false;
let cloudConflict = false;
let cloudError = '';
const hosted = window.JaapCloudConfig?.hosted === true;
function cloudStatus(message) {
  $('saved-state').textContent = message;
  $('cloud-message').textContent = message;
}
function queueCloudSave() {
  if (!cloud || cloud.revision === null) return false;
  cloudDirty = true;
  cloudStatus('Changes pending');
  queueMicrotask(syncCloud);
  return true;
}
async function syncCloud() {
  if (cloudSaving || cloudConflict || cloudError || !cloudDirty || document.body.classList.contains('cloud-loading')) return;
  cloudSaving = true;
  $('cloud-reload').disabled = $('cloud-signout').disabled = true;
  try {
    while (cloudDirty) {
      cloudDirty = false;
      cloudStatus('Saving to Supabase…');
      await cloud.save(JSON.parse(JSON.stringify(state)), id => logos.getRecord(id));
    }
    cloudStatus('Saved to Supabase');
  } catch (error) {
    cloudDirty = true;
    cloudConflict = !!error.conflict;
    cloudError = error.message;
    cloudStatus(cloudConflict ? 'Cloud conflict — your changes have not been saved' : 'Cloud save failed');
    notice(cloudError + (cloudConflict ? '' : ' Use Retry save or Download backup in Settings.'), true);
  } finally {
    cloudSaving = false;
    $('cloud-reload').disabled = $('cloud-signout').disabled = false;
    $('cloud-retry').hidden = !cloudError || cloudConflict;
  }
}
async function openCloud() {
  const {records, images, updatedAt} = await cloud.load();
  // Keep cloud uploads in memory. A fresh browser gets them from Supabase after sign-in.
  await logos.restoreRecords(images);
  state = records;
  week = state.rows.length ? J.weekOf(state.rows[state.rows.length - 1].date,state) : J.weekOf(today(),state);
  page = 0;
  cloudDirty = false;
  cloudConflict = false;
  cloudError = '';
  $('cloud-retry').hidden = true;
  $('notice').hidden = true;
  $('cloud-gate').hidden = true;
  document.body.classList.remove('cloud-locked');
  render();
  showView(location.hash.slice(1) || 'overview');
  await logos.refresh();
  cloudStatus(updatedAt ? 'Saved to Supabase' : 'Cloud register ready');
  if (!updatedAt) notice('This shared register is empty. Use Settings & backup → Restore backup to bring in your local records.');
}
function lockCloud(message = '') {
  document.body.classList.add('cloud-locked');
  $('cloud-gate').hidden = false;
  $('cloud-auth-error').textContent = message;
}
async function startCloud() {
  $('cloud-controls').hidden = false;
  const form = $('cloud-signin');
  try { cloud = new window.JaapCloud.Client(window.JaapCloudConfig); }
  catch (error) { form.hidden = true; lockCloud(error.message); return; }
  function setAuthBusy(busy) {
    $('cloud-enter').disabled=$('cloud-setup-link').disabled=busy;
  }
  async function authenticate(useEmail) {
    $('cloud-auth-error').textContent='';
    $('cloud-auth-status').textContent='';
    setAuthBusy(true);
    try {
      const email=form.elements.email.value.trim();
      if(useEmail) {
        await cloud.emailSignIn(email);
        $('cloud-auth-status').textContent='Open the setup link in this browser. Then go to Settings & backup to set your password.';
      } else {
        await cloud.signInWithPassword(email,form.elements.password.value);
        await openCloud();
      }
    } catch(error) {
      await cloud.signOut().catch(()=>{});
      lockCloud(error.code==='invalid_credentials' ? 'Email or password is incorrect.' : error.message);
    } finally {
      form.elements.password.value='';
      setAuthBusy(false);
    }
  }
  form.addEventListener('submit',event=>{
    event.preventDefault();
    authenticate(false);
  });
  $('cloud-setup-link').addEventListener('click',()=>{
    if(form.elements.email.reportValidity()) authenticate(true);
  });
  const passwordDialog=$('cloud-password-dialog'),passwordForm=$('cloud-password-form');
  function clearPasswordForm() {
    passwordForm.reset();
    $('cloud-password-error').textContent='';
  }
  $('cloud-password').addEventListener('click',()=>{
    clearPasswordForm();
    passwordDialog.showModal();
  });
  $('cloud-password-cancel').addEventListener('click',()=>passwordDialog.close());
  passwordDialog.addEventListener('close',clearPasswordForm);
  passwordForm.addEventListener('submit',async event=>{
    event.preventDefault();
    const errorLabel=$('cloud-password-error'),button=$('cloud-password-save');
    const {newPassword,confirmPassword,currentPassword}=passwordForm.elements;
    errorLabel.textContent='';
    if(newPassword.value!==confirmPassword.value) {
      errorLabel.textContent='The passwords must match.';
      return;
    }
    if(new TextEncoder().encode(newPassword.value).length>72) {
      errorLabel.textContent='Use a shorter password. Supabase accepts up to 72 bytes.';
      return;
    }
    button.disabled=true;
    try {
      await cloud.updatePassword(newPassword.value,currentPassword.value);
      passwordDialog.close();
      notice('Password saved. You can now sign in with your email and password.');
    } catch(error) {
      errorLabel.textContent=error.code==='reauthentication_needed' ?
        'Sign in again before changing your password.' : error.message;
    } finally { button.disabled=false; }
  });
  $('cloud-reload').addEventListener('click', async () => {
    if (cloudSaving) return;
    if (cloudDirty && !await confirmAction('Reload the shared register?',
      'This will discard unsaved changes on this tab. Download a backup first if you need those changes.',
      'Reload cloud version')) return;
    if (cloudSaving) return;
    $('cloud-reload').disabled = $('cloud-signout').disabled = true;
    $('cloud-retry').disabled = true;
    document.body.classList.add('cloud-loading');
    try { await openCloud(); }
    catch (error) { notice(error.message, true); }
    finally { document.body.classList.remove('cloud-loading'); $('cloud-reload').disabled = $('cloud-signout').disabled = $('cloud-retry').disabled = false; }
  });
  $('cloud-retry').addEventListener('click', () => {
    cloudError = '';
    $('cloud-retry').hidden = true;
    syncCloud();
  });
  $('cloud-signout').addEventListener('click', async () => {
    if (cloudSaving) return;
    if (cloudDirty && !await confirmAction('Sign out?',
      'This will discard unsaved changes on this tab. Download a backup first if you need them.',
      'Sign out')) return;
    if (cloudSaving) return;
    lockCloud();
    await cloud.signOut().catch(() => {});
    state = J.fresh();
    logos.clearUploaded();
    cloudDirty = cloudConflict = false;
    cloudError = '';
    render();
  });
  window.addEventListener('beforeunload', event => {
    if (cloudDirty || cloudSaving) { event.preventDefault(); event.returnValue = ''; }
  });
  lockCloud();
  setAuthBusy(true);
  try { if (await cloud.resume()) await openCloud(); }
  catch (error) { await cloud.signOut().catch(() => {}); lockCloud(error.message); }
  finally { setAuthBusy(false); }
}

try{const saved=hosted?null:localStorage.getItem(KEY);if(saved)state=J.validateBackup(JSON.parse(saved));}catch(e){storageError='Saved records could not be loaded. Restore a backup before importing more files. '+e.message;}
if(state.rows.length)week=J.weekOf(state.rows[state.rows.length-1].date,state);
const logos=new window.JaapBranding.Manager({volatile:hosted,getState:()=>state,commit:branding=>{const previous=state.settings.branding;state.settings.branding=branding;if(!save()){state.settings.branding=previous;return false;}return true;},onReady:()=>{renderPoster();logos.paintHeader();},notice,confirm:confirmAction});
function notice(message,warning=false){$('notice').textContent=message;$('notice').className='notice'+(warning?' warning':'');$('notice').hidden=false;}
function save(){if(hosted)return queueCloudSave();try{localStorage.setItem(KEY,JSON.stringify(state));$('saved-state').textContent='Saved on this browser';return true;}catch(e){$('saved-state').textContent='Not saved — download a backup';notice('Browser storage is unavailable or full. Download a backup now to preserve these records.',true);return false;}}
function weeks(){const values=new Set([J.weekOf(state.settings.startDate,state),J.weekOf(today(),state),week,...state.rows.filter(r=>r.date>=state.settings.startDate).map(r=>J.weekOf(r.date,state))]);return[...values].sort().reverse();}
function weekText(w){return J.weekRange(w,state);}
function renderWeeks(){$('week-select').innerHTML=weeks().map(w=>'<option value="'+w+'">'+esc(weekText(w))+(state.weeks[w]&&!state.weeks[w].stale?' · Final':'')+'</option>').join('');$('week-select').value=week;}
function showView(name){if(!['overview','records','poster','settings'].includes(name))name='overview';document.querySelectorAll('.view').forEach(el=>el.hidden=el.id!=='view-'+name);document.querySelectorAll('.nav').forEach(el=>el.classList.toggle('active',el.dataset.view===name));const copy={overview:['EVERY CHANT COUNTS','Together, one mantra.','A simple home for your daily counts and weekly milestones.'],records:['A RECORD OF EVERY CONTRIBUTION','Every count, accounted for.','Review daily submissions and keep a clear record of the week.'],poster:['A MILESTONE TO SHARE','Our devotion, in a picture.','A weekly update, ready for your WhatsApp group.'],settings:['YOUR LOCAL WORKSPACE','A little setup. A lasting record.','Manage the counting period, poster wording and saved records.']}[name];$('view-eyebrow').textContent=copy[0];$('view-title').textContent=copy[1];$('view-description').textContent=copy[2];if(name==='settings')fillSettings();if(location.hash!=='#'+name)history.replaceState(null,'','#'+name);window.scrollTo(0,0);}
function render(){renderWeeks();const s=J.summary(state,week);renderGoal(s);$('start-label').textContent=J.dateLabel(state.settings.startDate);$('week-range').textContent=weekText(week);$('stat-week').textContent=fmt(s.weekly);$('stat-week-detail').textContent=s.included+' included daily '+(s.included===1?'submission':'submissions');$('stat-overall').textContent=fmt(s.overall);$('overall-label').textContent=s.final&&!s.unfinished?'OVERALL · FINALISED':'OVERALL · DRAFT';$('stat-overall-detail').textContent=s.unfinished?s.unfinished+' earlier week(s) still need finalising':'All included counts through this week';$('stat-review').textContent=fmt(s.pending);$('stat-review-detail').textContent=s.pending?'Flagged entries are outside these totals':'All entries for this week have been reviewed';const pendingAll=state.rows.filter(r=>r.date>=state.settings.startDate&&r.status==='pending').length;$('nav-pending').textContent=pendingAll;$('nav-pending').hidden=!pendingAll;renderDaily(s);renderLocations(s);renderRecords();renderHistory();$('routine-text').textContent=s.pending?'Check '+s.pending+' flagged '+(s.pending===1?'entry':'entries')+', then finalise the week and download your poster.':s.rows.length?'Your records are ready. Open Weekly poster to finalise and share.':'Import a chat export to start your first weekly record.';renderPoster(s);fillSettings();logos.render();}
function renderGoal(s){const goal=state.settings.goal||5000000,pct=s.overall/goal*100;$('goal-target').textContent=fmt(goal);$('goal-earned').textContent=fmt(s.overall)+' counted together'+(s.final&&!s.unfinished?'':' · draft');$('goal-percent').textContent=new Intl.NumberFormat('en-AU',{maximumFractionDigits:2}).format(pct)+'%';$('goal-fill').style.width=Math.min(100,pct)+'%';$('goal-track').setAttribute('aria-valuemax',goal);$('goal-track').setAttribute('aria-valuenow',Math.min(goal,s.overall));$('goal-remaining').textContent=s.overall>=goal?'Our shared target has been reached.':fmt(goal-s.overall)+' to reach our target';}
function renderDaily(s){const days=[],end=J.weekEnd(week,state);for(let date=week;date<=end;date=J.shift(date,1)){const weekday=new Date(date+'T12:00:00Z').getUTCDay();days.push({date,total:J.sum(s.rows.filter(r=>r.date===date)),label:['Sun','Mon','Tue','Wed','Thu','Fri','Sat'][weekday]});}const max=Math.max(1,...days.map(d=>d.total));$('daily-chart').innerHTML=days.map(d=>'<div class="day-column" title="'+esc(J.dateLabel(d.date)+': '+fmt(d.total))+'"><span class="value">'+fmt(d.total)+'</span><div class="bar '+(!d.total?'zero':'')+'" style="height:'+Math.max(4,Math.round(d.total/max*122))+'px"></div><span>'+d.label+'</span></div>').join('');}
function renderLocations(s){const list=Object.entries(s.locations).sort((a,b)=>b[1]-a[1]),max=Math.max(1,...list.map(x=>x[1]));$('location-list').innerHTML=list.length?list.map(([name,n])=>'<div class="location-row"><span>'+esc(name)+'</span><strong>'+fmt(n)+'</strong><div class="location-track"><i style="width:'+(n/max*100).toFixed(1)+'%"></i></div></div>').join(''):'<div class="empty">Your community totals will appear here<br>after counts are imported and reviewed.</div>';}
function filteredRows(){const query=$('search').value.trim().toLowerCase(),status=$('status-filter').value;return J.rowsForWeek(state,week).filter(r=>(status==='all'||r.status===status)&&(!query||[r.person,r.sender,r.location,J.canonicalLocation(r.location),r.body,J.groupLabel(r.group)].join(' ').toLowerCase().includes(query))).sort((a,b)=>a.date.localeCompare(b.date)||a.line-b.line);}
function renderRecords(){const rows=filteredRows(),size=40;page=Math.max(0,Math.min(page,Math.ceil(rows.length/size)-1));$('records-body').innerHTML=rows.slice(page*size,(page+1)*size).map(r=>'<tr><td>'+esc(J.dateLabel(r.date).replace(/ \d{4}$/,''))+'<small>'+esc(r.time)+'</small></td><td>'+esc(r.person)+(r.person!==r.sender?'<small>Submitted by '+esc(r.sender)+'</small>':'')+'<small>'+esc(r.reviewed?r.note||'Reviewed':r.warnings[0]||'Daily submission')+'</small><small>'+esc(J.groupLabel(r.group))+'</small></td><td>'+esc(J.canonicalLocation(r.location)||'Not supplied')+'</td><td class="numeric">'+(r.count===null?'—':fmt(r.count))+(r.unit==='mala'?'<small>malas</small>':'')+'</td><td><span class="status '+r.status+'">'+({included:'Included',pending:'Needs review',excluded:'Excluded'}[r.status])+'</span></td><td><button class="button secondary compact" data-review="'+esc(encodeURIComponent(r.id))+'">'+(r.status==='pending'?'Review':'Edit')+'</button></td></tr>').join('')||'<tr><td colspan="6" class="empty">No entries match this week and filter.</td></tr>';$('record-count').textContent=rows.length?((page*size+1)+'–'+Math.min((page+1)*size,rows.length)+' of '+rows.length+' entries'):'0 entries';$('prev-page').disabled=page===0;$('next-page').disabled=(page+1)*size>=rows.length;$('export-csv').disabled=!rows.length;}
function renderHistory(){$('import-history').innerHTML=state.imports.length?state.imports.slice().reverse().map(r=>'<div class="import-row"><div><strong>'+esc(r.name)+'</strong><small>'+esc(J.groupLabel(r.group))+' · '+esc(new Date(r.at).toLocaleString('en-AU',{timeZone:'Australia/Adelaide'}))+' · '+(r.format==='mdy'?'Month/day':'Day/month')+' dates</small></div><span>'+r.added+' new · '+r.updated+' updated · '+r.duplicate+' already recorded<br>'+r.beforeStart+' before start · '+r.ignored+' non-count messages'+(r.protectedMessages?' · '+r.protectedMessages+' protected':'')+'</span></div>').join(''):'<p class="muted">No files imported yet. Export your group chat without media, then drop the .txt file above.</p>';}
function fillSettings(){const form=$('settings-form');for(const name of ['startDate','dateFormat','openingBalance','goal','title','subtitle','occasion','footer'])form.elements[name].value=state.settings[name];$('poster-theme').value=state.settings.theme;}
function chooseImportOptions(file){
 const dialog=$('import-dialog'),form=$('import-form');
 form.reset();
 dialog.returnValue='';
 $('import-filename').textContent=file.name;
 return new Promise(resolve=>{
  dialog.addEventListener('close',()=>{
   resolve(dialog.returnValue==='import' ? {group:form.elements.group.value,exporter:form.elements.exporter.value} : null);
  },{once:true});
  dialog.showModal();
 });
}
async function importFile(file){
 if(busy)return;
 busy=true;
 try{
  if(!/\.txt$/i.test(file.name))throw Error('Choose the .txt chat export. If WhatsApp gave you a ZIP, extract it first.');
  if(file.size>30*1024*1024)throw Error('Choose a chat text file smaller than 30 MB.');
  const options=await chooseImportOptions(file);
  if(!options)return;
  const bytes=await file.arrayBuffer();
  const hash=globalThis.crypto?.subtle?await crypto.subtle.digest('SHA-256',bytes):null;
  const fileHash=hash?Array.from(new Uint8Array(hash),byte=>byte.toString(16).padStart(2,'0')).join(''):undefined;
  const imported=J.importChat(state,new TextDecoder().decode(bytes),file.name,{...options,fileHash});
  const result=imported.result;
  if(result.alreadyImported){
   notice('This WhatsApp file has already been imported.');
   return;
  }
  state=imported.state;
  const active=state.rows.filter(row=>row.date>=state.settings.startDate);
  if(active.length)week=J.weekOf(active[active.length-1].date,state);
  page=0;
  const stored=save();
  render();
  showView('overview');
  if(stored){
   const skipped=result.protectedMessages?' '+result.protectedMessages+' messages skipped to protect finalised weeks or reviewed records.':'';
   notice('Import complete: '+result.added+' new entries, '+result.updated+' changed entries, '+result.duplicate+' already recorded.'+skipped+' '+J.summary(state,week).pending+' entries in the selected week need review.');
  }
 }catch(error){notice(error.message,true);}
 finally{busy=false;$('chat-file').value='';}
}
function openReview(id){const r=state.rows.find(x=>x.id===id);if(!r)return;reviewId=id;reviewUnit=r.unit;const f=$('review-form');for(const name of ['date','person','location','count','note'])f.elements[name].value=r[name]??'';f.elements.location.value=J.canonicalLocation(r.location);f.elements.status.value=r.status==='pending'&&!r.splitRequired?'included':r.status;
const familySplit=$('family-split-controls');
familySplit.hidden=!J.canSplitFamily(state,r);
familySplit.open=!!r.splitRequired;
$('family-split-lines').value='';
$('family-split-error').textContent='';f.elements.exporter.value='';$('review-exporter-label').hidden=!J.isExporterPlaceholder(r.sender);$('review-original').textContent=r.date+' · '+r.time+' · '+r.sender+' · '+J.groupLabel(r.group)+'\n\n'+r.body;$('review-warnings').innerHTML=r.warnings.map(w=>'<p>'+esc(w)+'</p>').join('');$('review-warnings').hidden=!r.warnings.length;$('mala-conversion').hidden=r.unit!=='mala';$('review-error').textContent='';$('conversion-factor').value='108';$('review-dialog').showModal();}
function confirmAction(title,message,action){return new Promise(resolve=>{const d=$('confirm-dialog');$('confirm-title').textContent=title;$('confirm-text').textContent=message;$('confirm-action').textContent=action;d.returnValue='';d.addEventListener('close',()=>resolve(d.returnValue==='ok'),{once:true});d.showModal();});}
function download(blob,name){const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);}
function renderMapLocations(){
 const data=window.JaapMap.buildData(state,week),all=[...data.locations,...data.unmapped].sort((a,b)=>a.name.localeCompare(b.name));
 $('map-location-fields').innerHTML=all.map((l,i)=>'<div class="map-location-row" data-location="'+esc(encodeURIComponent(l.name))+'"><strong>'+esc(l.name)+(Number.isFinite(l.lat)?'':'<small class="error">Needs a map pin</small>')+'</strong><label>Latitude<input data-coordinate="lat" type="number" min="-90" max="90" step="any" value="'+(l.lat??'')+'" placeholder="e.g. -34.93" required></label><label>Longitude<input data-coordinate="lon" type="number" min="-180" max="180" step="any" value="'+(l.lon??'')+'" placeholder="e.g. 138.60" required></label><label>Colour<input data-coordinate="color" type="color" value="'+window.JaapMap.hueToHex(l.hue)+'"></label></div>').join('')||'<p class="muted">Import and include location counts to manage their pins here.</p>';
}
const posterCanvas=$('poster');
let labelEditing=false,labelDrag=null,posterMap=null;
let pendingLabelFrame=0;
function paintPoster(positions) {
 const theme=state.settings.theme;
 posterMap=window.JaapMap.draw(posterCanvas,state,week,logos.watermark(),positions);
 logos.draw(posterCanvas,theme);
 return posterMap;
}
function labelEditingControls() {
 const available=!!posterMap?.cityLayout.labels.length;
 $('move-poster-labels').disabled=!available;
 $('move-poster-labels').setAttribute('aria-pressed',String(labelEditing&&available));
 $('reset-poster-labels').disabled=!Object.keys(state.settings.posterLabels || {}).length;
 posterCanvas.classList.toggle('moving-labels',labelEditing&&available);
 const ranked=posterMap?.cityLayout.key?.ranked===true;
 $('poster-location-names').disabled=ranked;
 $('poster-label-help').textContent=ranked?'City names and counts are listed beside the glowing pins.':
  posterMap?.cityLayout.key?'The city key is in use for this crowded map.':
  labelEditing&&available ? 'Drag a city label. Its pin stays in place.' :
  'Turn on Move labels, then drag a city label.';
}
function posterCoordinates(event) {
 const rect=posterCanvas.getBoundingClientRect();
 return {x:(event.clientX-rect.left)*1920/rect.width,y:(event.clientY-rect.top)*1080/rect.height};
}
function previewLabelMove(point) {
 if(!labelDrag || labelDrag.originalState!==state || labelDrag.week!==week) return;
 const labelPosition={x:point.x-labelDrag.dx,y:point.y-labelDrag.dy};
 const proposed={...labelDrag.saved,[labelDrag.name]:labelPosition};
 const result=window.JaapMap.layoutCities(labelDrag.data,proposed);
 const moved=result.labels.find(item=>item.l.name===labelDrag.name);
 if(!moved?.manual || labelDrag.manual.some(name=>!result.labels.some(item=>item.l.name===name&&item.manual))) return;
 const position={x:Math.round(moved.r.x),y:Math.round(moved.r.y)};
 labelDrag.preview={...labelDrag.saved,[labelDrag.name]:position};
 paintPoster(labelDrag.preview);
}
function stopLabelDrag(complete) {
 if(!labelDrag)return;
 const drag=labelDrag;
 labelDrag=null;
 cancelAnimationFrame(pendingLabelFrame);
 pendingLabelFrame=0;
 if(posterCanvas.hasPointerCapture(drag.id))posterCanvas.releasePointerCapture(drag.id);
 posterCanvas.classList.remove('dragging-label');
 if(complete && drag.preview && drag.originalState===state && drag.week===week) {
  state.settings.posterLabels=drag.preview;
  if(!save()) state.settings.posterLabels=drag.saved;
 }
 paintPoster();
 labelEditingControls();
}
$('move-poster-labels').addEventListener('click',()=>{
 stopLabelDrag(false);
 labelEditing=!labelEditing;
 labelEditingControls();
});
$('reset-poster-labels').addEventListener('click',()=>{
 stopLabelDrag(false);
 const saved=state.settings.posterLabels;
 state.settings.posterLabels={};
 if(!save())state.settings.posterLabels=saved;
 paintPoster();
 labelEditingControls();
});
posterCanvas.addEventListener('pointerdown',event=>{
 if(!labelEditing||labelDrag||!event.isPrimary||event.button!==0)return;
 const point=posterCoordinates(event);
 const label=posterMap?.cityLayout.labels.find(({r})=>point.x>=r.x&&point.x<=r.x+r.w&&point.y>=r.y&&point.y<=r.y+r.h);
 if(!label)return;
 labelDrag={id:event.pointerId,name:label.l.name,dx:point.x-label.r.x,dy:point.y-label.r.y,origin:point,
  saved:state.settings.posterLabels||{},data:posterMap,originalState:state,week,
  manual:posterMap.cityLayout.labels.filter(item=>item.manual&&item!==label).map(item=>item.l.name)};
 posterCanvas.setPointerCapture(event.pointerId);
 posterCanvas.classList.add('dragging-label');
 event.preventDefault();
});
posterCanvas.addEventListener('pointermove',event=>{
 if(labelDrag?.id!==event.pointerId)return;
 const point=posterCoordinates(event);
 cancelAnimationFrame(pendingLabelFrame);
 pendingLabelFrame=requestAnimationFrame(()=>previewLabelMove(point));
});
posterCanvas.addEventListener('pointerup',event=>{
 if(labelDrag?.id!==event.pointerId)return;
 const point=posterCoordinates(event);
 if(Math.hypot(point.x-labelDrag.origin.x,point.y-labelDrag.origin.y)>3)previewLabelMove(point);
 stopLabelDrag(true);
});
for(const type of ['pointercancel','lostpointercapture']) posterCanvas.addEventListener(type,event=>{
 if(labelDrag?.id===event.pointerId)stopLabelDrag(false);
});
window.addEventListener('keydown',event=>{
 if(event.key==='Escape')stopLabelDrag(false);
});
function renderPoster(s=J.summary(state,week)){
 const theme=state.settings.theme,data=paintPoster(labelDrag?.preview),final=s.final&&!s.unfinished&&!data.unmapped.length;logos.paintHeader();labelEditingControls();
 $('poster-status').textContent=final?'Finalised world map':'Draft world map';
 $('poster-warning').textContent=data.unmapped.length?'Add coordinates under Map locations & colours for: '+data.unmapped.map(l=>l.name).join(', ')+'.':s.pending?s.pending+' flagged entries are excluded from this preview. Review them before finalising.':s.unfinished?(data.basis==='to-date'?'This draft includes all included counts through the selected week. Finalise the earlier weeks before publishing a final poster.':'Finalise the earlier reporting weeks to include them in the overall total.'):data.unassigned?fmt(data.unassigned)+' counts are included in the total while their map locations are unassigned.':final?'Ready to share. Pin colours stay consistent; each glow brightens with its count.':'Finalise the week when all daily counts have been received. Draft downloads are clearly marked.';
 $('finalise-tag').textContent=final?'FINALISED':s.stale?'CHANGES TO REVIEW':'DRAFT';
 $('finalise-description').textContent=data.unmapped.length?'Set the map pins for '+data.unmapped.length+' location(s) first.':s.pending?'Review '+s.pending+' flagged entries before finalising.':s.unfinished?'Finalise '+s.unfinished+' earlier reporting week(s) first.':final?'Saved at '+new Date(state.weeks[week].finalisedAt).toLocaleString('en-AU',{timeZone:'Australia/Adelaide'})+'.':fmt(s.weekly)+' will be saved as this week’s total.';
 $('finalise-week').disabled=!!s.pending||!!s.unfinished||!!data.unmapped.length||!s.rows.length||final;
 $('finalise-week').textContent=final?'Week finalised':'Finalise week';
 $('download-png').disabled=exportBusy||(!s.rows.length&&!data.count)||!logos.ready(theme);$('download-jpeg').disabled=$('download-png').disabled;
 const exportWidth=state.settings.exportWidth||7680;$('export-size').value=exportWidth;$('poster-resolution').textContent='Download: '+fmt(exportWidth)+' × '+fmt(exportWidth*9/16)+' px · 16:9';$('background-enabled').checked=state.settings.backgroundEnabled!==false;$('background-source').value=state.settings.watermarkSource||'pattern';$('background-opacity').value=Math.round((state.settings.backgroundOpacity??.18)*100);$('background-opacity-value').textContent=$('background-opacity').value+'%';$('map-basis').value=state.settings.mapBasis||'overall';$('poster-map-layout').value=state.settings.posterMapLayout||'callouts';$('poster-location-names').checked=state.settings.showLocationNames!==false;$('glow-target').value=state.settings.glowTarget||100000;renderMapLocations();
}

document.querySelectorAll('[data-view]').forEach(b=>b.addEventListener('click',()=>showView(b.dataset.view)));document.querySelectorAll('[data-go]').forEach(b=>b.addEventListener('click',()=>showView(b.dataset.go)));window.addEventListener('hashchange',()=>showView(location.hash.slice(1)));$('week-select').addEventListener('change',()=>{week=$('week-select').value;page=0;render();});$('choose-chat').addEventListener('click',e=>{e.stopPropagation();$('chat-file').click();});$('drop-zone').addEventListener('click',()=>$('chat-file').click());$('drop-zone').addEventListener('keydown',e=>{if(e.target!==$('drop-zone'))return;if(e.key==='Enter'||e.key===' '){e.preventDefault();$('chat-file').click();}});$('chat-file').addEventListener('change',()=>{if($('chat-file').files[0])importFile($('chat-file').files[0]);});['dragenter','dragover'].forEach(type=>$('drop-zone').addEventListener(type,e=>{e.preventDefault();$('drop-zone').classList.add('dragging');}));['dragleave','drop'].forEach(type=>$('drop-zone').addEventListener(type,e=>{e.preventDefault();$('drop-zone').classList.remove('dragging');}));$('drop-zone').addEventListener('drop',e=>{if(e.dataTransfer.files.length!==1){notice('Drop one WhatsApp .txt export at a time.',true);return;}importFile(e.dataTransfer.files[0]);});document.addEventListener('dragover',e=>e.preventDefault());document.addEventListener('drop',e=>e.preventDefault());
$('search').addEventListener('input',()=>{page=0;renderRecords();});$('status-filter').addEventListener('change',()=>{page=0;renderRecords();});$('prev-page').addEventListener('click',()=>{page--;renderRecords();});$('next-page').addEventListener('click',()=>{page++;renderRecords();});$('records-body').addEventListener('click',e=>{const b=e.target.closest('[data-review]');if(b)openReview(decodeURIComponent(b.dataset.review));});['cancel-review','close-review'].forEach(id=>$(id).addEventListener('click',()=>$('review-dialog').close()));
$('convert-mala').addEventListener('click',()=>{const f=$('review-form'),factor=+$('conversion-factor').value,value=+f.elements.count.value;if(!Number.isSafeInteger(factor)||factor<=0||!Number.isSafeInteger(value)||value<=0||!Number.isSafeInteger(value*factor)){$('review-error').textContent='Enter valid whole numbers for the malas and conversion factor.';return;}f.elements.count.value=value*factor;f.elements.note.value=(f.elements.note.value+' Converted '+value+' malas × '+factor+'.').trim();reviewUnit='count';$('mala-conversion').hidden=true;$('review-error').textContent='';});
$('family-split-save').addEventListener('click',()=>{
 const row=state.rows.find(entry=>entry.id===reviewId);
 if(!row)return;
 const form=$('review-form');
 try{
  J.splitFamilyEntry(state,row,$('family-split-lines').value,form.elements.exporter.value);
  save();
  $('review-dialog').close();
  render();
  notice('Family counts saved as separate records.');
 }catch(error){
  $('family-split-error').textContent=error.message;
 }
});
$('review-form').addEventListener('submit',e=>{e.preventDefault();const f=e.currentTarget,r=state.rows.find(row=>row.id===reviewId),count=f.elements.count.value===''?null:+f.elements.count.value,status=f.elements.status.value;if(!r)return;if(r.splitRequired&&status==='included'){$('review-error').textContent='Use Split into individual records to include these counts.';return;}if(!J.validDate(f.elements.date.value)||f.elements.date.value<state.settings.startDate){$('review-error').textContent='Choose a date on or after the Shibir start date.';return;}if(status==='included'&&(!Number.isSafeInteger(count)||count<=0||reviewUnit==='mala')){$('review-error').textContent=reviewUnit==='mala'?'Convert the malas to a confirmed chant count, or exclude this entry.':'Enter a positive whole-number count.';return;}if(count!==null&&(!Number.isSafeInteger(count)||count<0)){$('review-error').textContent='Enter a valid whole-number count.';return;}let person=f.elements.person.value.trim();
if(J.isExporterPlaceholder(r.sender)){
 const typed=f.elements.exporter.value.trim();
 const exporter=typed || (!r.alias && !J.isExporterPlaceholder(person) ? person : '');
 if((typed || status==='included') && !J.validExporterName(exporter)){
  $('review-error').textContent='Enter the name of the person who exported this chat.';
  return;
 }
 if(exporter){
  try{J.nameReviewedExporter(state,r,exporter);}
  catch(error){$('review-error').textContent=error.message;return;}
  if(J.isExporterPlaceholder(person))person=exporter;
 }
}
Object.assign(r,{date:f.elements.date.value,person,location:J.canonicalLocation(f.elements.location.value),count,unit:reviewUnit,status,note:f.elements.note.value.trim(),reviewed:status!=='pending'});J.rememberFamily(state.settings,r);J.invalidateWeeks(state);save();$('review-dialog').close();render();});
$('finalise-week').addEventListener('click',async()=>{const s=J.summary(state,week);let message='Save '+fmt(s.weekly)+' for '+weekText(week)+'? This week will be counted once in the overall total.';if(J.weekEnd(week,state)>=today())message+=' This reporting week has not yet ended; confirm that all intended submissions have been received.';if(!await confirmAction('Finalise this week?',message,'Finalise week'))return;try{J.finalise(state,week);save();render();notice('Week finalised. Your poster is ready to download.');}catch(e){notice(e.message,true);}});
$('poster-theme').addEventListener('change',()=>{state.settings.theme=$('poster-theme').value;save();renderPoster();});
for(const [id,type,ext]of[['download-png','image/png','png'],['download-jpeg','image/jpeg','jpg']])$(id).addEventListener('click',async()=>{
 if(exportBusy)return;
 exportBusy=true;
 const button=$(id),previousText=button.textContent;
 button.textContent='Generating image…';
 renderPoster();
 let output;
 try{
  if(document.fonts?.ready)await document.fonts.ready;
  const exportWeek=week,exportTheme=state.settings.theme,exportWidth=state.settings.exportWidth||7680;
 const scope=state.settings.mapBasis==='to-date'?'-to-date':'';
  if(!logos.ready(exportTheme))throw Error('Wait for the logo images to finish loading, then download again.');
  output=document.createElement('canvas');output.width=exportWidth;output.height=exportWidth*9/16;
  window.JaapMap.draw(output,state,exportWeek,logos.watermark());
  logos.draw(output,exportTheme);
  const s=J.summary(state,exportWeek),draft=!(s.final&&!s.unfinished&&!window.JaapMap.buildData(state,exportWeek).unmapped.length);
  const blob=await new Promise((resolve,reject)=>output.toBlob(value=>value?resolve(value):reject(Error('This resolution could not be generated. Try the 4K option.')),type,type==='image/jpeg'?1:undefined));
  download(blob,'samuh-jaap-week-ending-'+J.weekEnd(exportWeek,state)+scope+(draft?'-draft':'')+'-'+exportWidth+'x'+output.height+'.'+ext);
 }catch(e){notice(e.message||'The image could not be generated. Try the 4K option.',true);}
 finally{if(output){output.width=0;output.height=0;}exportBusy=false;button.textContent=previousText;renderPoster();}
});

$('settings-form').addEventListener('submit',e=>{e.preventDefault();const f=e.currentTarget,balance=+f.elements.openingBalance.value,goal=+f.elements.goal.value;if(!J.validDate(f.elements.startDate.value)||!Number.isSafeInteger(balance)||balance<0||!Number.isSafeInteger(goal)||goal<1){notice('Enter a valid start date, a positive whole-number target and a whole-number opening balance.',true);return;}for(const name of ['startDate','dateFormat','title','subtitle','occasion','footer'])state.settings[name]=f.elements[name].value.trim();state.settings.openingBalance=balance;state.settings.goal=goal;J.invalidateWeeks(state);save();render();notice('Settings saved. If you moved the start date earlier, import the chat again to pick up earlier messages.');});
$('reset-counts-form').elements.startDate.value=today();
$('reset-counts-form').addEventListener('submit',async event=>{
 event.preventDefault();
 if(busy || (hosted && (cloudSaving || cloudDirty || cloudConflict || cloudError))){
  notice('Finish saving or reloading the current register before resetting.',true);
  return;
 }
 const date=event.currentTarget.elements.startDate.value;
 if(!J.validDate(date)){notice('Choose a valid go-live date.',true);return;}
 const original=state;
 if(!await confirmAction('Reset the count register?',
  'Clear '+fmt(original.rows.length)+' count records and all finalised weeks, and start at zero on '+J.dateLabel(date)+'? This also removes the import history for '+(hosted?'the shared workspace.':'this browser.'),
  'Reset counts'))return;
 if(state!==original || busy || (hosted && (cloudSaving || cloudDirty || cloudConflict || cloudError))){
  notice('The register changed. Review the current version before resetting.',true);
  return;
 }
 state=J.resetCounts(original,date);
 if(!save()){state=original;return;}
 week=J.weekOf(date,state);
 page=0;
 render();
 notice(hosted?'Register reset to zero in this tab. Wait for Saved to Supabase to confirm the shared reset.':'Register reset to zero.');
});
$('export-csv').addEventListener('click',()=>download(new Blob([J.csv(filteredRows())],{type:'text/csv;charset=utf-8'}),'samuh-jaap-'+week+'.csv'));$('backup').addEventListener('click',async()=>{try{const backup=await logos.exportState(state);download(new Blob([JSON.stringify(backup,null,2)],{type:'application/json'}),'samuh-jaap-backup-'+today()+'.json');}catch(e){notice(e.message,true);}});$('restore').addEventListener('click',()=>$('backup-file').click());$('backup-file').addEventListener('change',async()=>{const file=$('backup-file').files[0];if(!file)return;try{if(file.size>250*1024*1024)throw Error('Choose a backup smaller than 250 MB.');const raw=JSON.parse(await file.text()),restored=J.validateBackup(raw),preparedLogos=await logos.prepareRestore(raw,restored);if(!await confirmAction('Restore this backup?','Replace this browser’s current records with '+restored.rows.length+' entries from the backup? Download a backup of your current records first if you need to keep them.','Restore backup'))return;if(hosted){for(const record of preparedLogos){const oldId=record.id;record.id='asset-'+crypto.randomUUID();for(const item of [...restored.settings.branding.header,...restored.settings.branding.footer])if(item.asset===oldId)item.asset=record.id;}}await logos.restoreRecords(preparedLogos);state=restored;week=state.rows.length?J.weekOf(state.rows[state.rows.length-1].date,state):J.weekOf(state.settings.startDate,state);save();render();await logos.refresh();notice('Backup restored.');}catch(e){notice(e.message,true);}finally{$('backup-file').value='';}});

$('export-size').addEventListener('change',()=>{const width=Number($('export-size').value);if(![3840,5760,7680].includes(width))return;state.settings.exportWidth=width;save();renderPoster();});
$('background-enabled').addEventListener('change',()=>{state.settings.backgroundEnabled=$('background-enabled').checked;save();renderPoster();});$('background-source').addEventListener('change',()=>{state.settings.watermarkSource=$('background-source').value;save();renderPoster();});$('background-opacity').addEventListener('input',()=>{state.settings.backgroundOpacity=Number($('background-opacity').value)/100;renderPoster();});$('background-opacity').addEventListener('change',()=>{save();renderPoster();});
$('poster-map-layout').addEventListener('change',()=>{
 stopLabelDrag(false);
 state.settings.posterMapLayout=$('poster-map-layout').value;
 save();
 renderPoster();
});
$('map-basis').addEventListener('change',()=>{stopLabelDrag(false);state.settings.mapBasis=$('map-basis').value;save();renderPoster();});
$('poster-location-names').addEventListener('change',()=>{stopLabelDrag(false);state.settings.showLocationNames=$('poster-location-names').checked;save();renderPoster();});
$('glow-target').addEventListener('change',()=>{const value=+$('glow-target').value;if(!Number.isSafeInteger(value)||value<1){notice('Choose a positive whole number for full map brightness.',true);$('glow-target').value=state.settings.glowTarget||100000;return;}state.settings.glowTarget=value;save();renderPoster();});
$('map-locations-form').addEventListener('submit',e=>{e.preventDefault();const overrides={...(state.settings.locations||{})};for(const row of $('map-location-fields').querySelectorAll('[data-location]')){const name=decodeURIComponent(row.dataset.location),lat=+row.querySelector('[data-coordinate=lat]').value,lon=+row.querySelector('[data-coordinate=lon]').value,hue=window.JaapMap.hexToHue(row.querySelector('[data-coordinate=color]').value);if(!Number.isFinite(lat)||lat<-90||lat>90||!Number.isFinite(lon)||lon<-180||lon>180){$('map-location-error').textContent='Latitude must be between −90 and 90; longitude between −180 and 180.';return;}overrides[name]={lat,lon,hue};}state.settings.locations=overrides;save();renderPoster();$('map-location-error').textContent='';notice('Map locations and colours saved.');});

document.querySelector('[data-focus-logos]').addEventListener('click',()=>requestAnimationFrame(()=>$('branding-panel').scrollIntoView({behavior:'smooth',block:'start'})));logos.bind();render();showView(location.hash.slice(1)||'overview');logos.refresh().catch(e=>notice(e.message,true));if(storageError)notice(storageError,true);if(hosted){document.querySelector('.side-bottom p').textContent='Shared records are saved to Supabase.';document.querySelector('.backup-panel:not(#cloud-controls) h2 + p').textContent='Download an independent copy of the shared records, reviews, settings and logos.';document.querySelector('.local-badge').lastChild.textContent=' CLOUD WORKSPACE';$('saved-state').textContent='Sign in to sync';startCloud();}
})();
