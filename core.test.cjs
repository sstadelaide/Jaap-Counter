'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),J=require('./core.js');
const msg=(day,time,name,body)=>'11/'+day+'/26, '+time+' PM - '+name+': '+body;
const sample=[msg(22,'9:00','Older','500 - Adelaide'),msg(23,'9:00','A','1,500 - Adelaide'),msg(24,'9:00','A','890 - Adelaide'),msg(24,'9:01','B','108 - Sydney')].join('\n');
test('daily counts are added, even when the next day is lower; older period excluded',()=>{const r=J.importChat(J.fresh(),sample,'chat.txt');assert.equal(r.result.added,3);assert.equal(r.result.beforeStart,1);assert.equal(J.summary(r.state,'2026-11-21').weekly,2498);});
test('same export does not duplicate counts or overwrite review decisions',()=>{let s=J.importChat(J.fresh(),sample).state;s.rows[0].status='excluded';s.rows[0].reviewed=true;const second=J.importChat(s,sample);assert.equal(second.result.added,0);assert.equal(second.result.duplicate,3);assert.equal(second.state.rows.length,3);assert.equal(second.state.rows[0].status,'excluded');});
test('message edits reopen unreviewed drafts while finalised rows are protected',()=>{
 const state=J.importChat(J.fresh(),sample).state;
 const edited=sample.replace('1,500','1,600');
 const draft=J.importChat(state,edited);
 assert.equal(draft.result.updated,1);
 assert.equal(draft.state.rows[0].status,'pending');
 J.finalise(state,'2026-11-21');
 const published=J.importChat(state,edited);
 assert.equal(published.result.updated,0);
 assert.equal(published.result.protectedMessages,1);
 assert.deepEqual(published.state.rows,state.rows);
 assert.deepEqual(published.state.weeks,state.weeks);
 const withLateEntry=J.importChat(state,sample+'\n'+msg(23,'9:10','Another participant','215 Adelaide'));
 assert.equal(withLateEntry.result.added,0);
 assert.deepEqual(withLateEntry.state.rows,state.rows);
 assert.deepEqual(withLateEntry.state.weeks,state.weeks);
});
test('deleted imported message is removed from included totals pending review',()=>{const s=J.importChat(J.fresh(),sample).state;const r=J.importChat(s,sample.replace('1,500 - Adelaide','This message was deleted'));assert.equal(r.state.rows[0].status,'pending');assert.equal(J.sum(r.state.rows),998);});
test('separate same-day messages count once each even with identical content and minute',()=>{
 const input=[msg(23,'9:00','Example Organizer','100 Adelaide'),msg(23,'9:00','Example Organizer','100 Adelaide'),
  msg(23,'9:30','Example Organizer','200 Adelaide')].join('\n');
 const first=J.importChat(J.fresh(),input).state;
 assert.equal(first.rows.length,3);
 assert(first.rows.every(row=>row.status==='included'));
 assert.equal(J.sum(first.rows),400);
 const again=J.importChat(first,input);
 assert.equal(again.result.duplicate,3);
 assert.equal(J.sum(again.state.rows),400);
});
test('loading older entries clears same-day-only flags and preserves other review decisions',()=>{
 const input=[
  msg(23,'9:00','Example Organizer','180 Adelaide'),
  msg(23,'9:10','Example Organizer','220 Adelaide'),
  msg(23,'9:20','Example Organizer','300 Adelaide (correction)'),
  msg(23,'9:30','Example Organizer','400 Adelaide'),
  msg(23,'9:40','You','700 Adelaide'),
  msg(23,'9:50','Example Organizer','9 malas')
 ].join('\n');
 const state=J.importChat(J.fresh(),input).state;
 const warnings=['Several submissions from this sender on the same day.','Several submissions for this participant on the same day.'];
 state.rows.slice(0,2).forEach((row,index)=>{row.status='pending';row.warnings.push(warnings[index]);});
 state.rows.slice(2).forEach(row=>row.warnings.push(warnings[1]));
 state.rows[3].status='excluded';
 state.rows[3].reviewed=true;
 for(const refreshed of [J.validateBackup(state),J.importChat(state,input).state]){
  assert.deepEqual(refreshed.rows.map(row=>row.status),['included','included','pending','excluded','pending','pending']);
  assert.equal(J.sum(refreshed.rows),400);
  assert(refreshed.rows.every(row=>row.warnings.every(warning=>!warnings.includes(warning))));
  assert(refreshed.rows[2].warnings.length>0);
 }
 assert.equal(state.rows[0].status,'pending');
});
test('later city clarification resolves missing location without creating a count',()=>{const r=J.importChat(J.fresh(),msg(26,'9:00','A','580')+'\n'+msg(26,'9:10','A','Shanghai'));assert.equal(r.state.rows.length,1);assert.equal(r.state.rows[0].location,'Shanghai');assert.equal(J.sum(r.state.rows),580);});
test('city is attached to the submission, not inherited from an earlier day',()=>{const r=J.importChat(J.fresh(),msg(26,'9:00','A','580 - Shanghai')+'\n'+msg(28,'9:10','A','540 - Maitland'));assert.deepEqual(r.state.rows.map(x=>x.location),['Shanghai','Maitland']);});
test('malas and future daily pledges are never automatically added',()=>{const r=J.importChat(J.fresh(),msg(23,'9:00','A','5 mala')+'\n'+msg(23,'9:10','B','Now every day 5 extra mala'));assert.equal(r.state.rows.length,1);assert.equal(r.state.rows[0].unit,'mala');assert.equal(r.state.rows[0].status,'pending');assert.equal(J.sum(r.state.rows),0);});
test('a single export message creates separate contributions with equal counts',()=>{
 const input=msg(23,'9:00','Sender','Jay Swaminarayan 🙏\n660 - Adelaide\nSample Child-660 - Adelaide');
 const first=J.importChat(J.fresh(),input).state;
 assert.deepEqual(first.rows.map(r=>[r.person,r.sender,r.count,r.location]),[
  ['Sender','Sender',660,'Adelaide'],['Sample Child','Sender',660,'Adelaide']
 ]);
 assert.equal(J.sum(first.rows),1320);
 assert.equal(J.importChat(first,input).result.duplicate,2);
});
test('relationship labels and explicit or shared locations apply to the right person',()=>{
 const source=[
  msg(23,'9:00','Sender','Jay Shree Swaminarayan 3410 Adelaide\nFather - 116\nMother-1270 ( India )'),
  msg(23,'8:00','Another sender','Jay Swaminarayan\nTest Child 1240\nSample Relative 1357\nAdelaide'),
  msg(23,'7:00','Third sender','Nairobi 10,798 (mother)')
 ].join('\n');
 const state=J.importChat(J.fresh(),source).state;
 assert.deepEqual(state.rows.map(r=>[r.person,r.count,r.location]),[
  ['Sender',3410,'Adelaide'],['Father',116,''],['Mother',1270,'India'],
  ['Test Child',1240,'Adelaide'],['Sample Relative',1357,'Adelaide'],['Mother',10798,'Nairobi']
 ]);
 assert.equal(J.sum(state.rows),18191);
 assert.equal(require('./map.js').buildData(state,'2026-11-21').unassigned,116);
 assert.doesNotThrow(()=>J.finalise(state,'2026-11-21'));
});
test('reviewed family alias and location are reused only for its submitter',()=>{
 const existing=J.importChat(J.fresh(),msg(23,'9:00','A','Test Relative 540 - Adelaide')).state;
 existing.rows[0].person='Test Relative Full Name';
 J.rememberFamily(existing.settings,existing.rows[0]);
 const restored=J.validateBackup(existing);
 const input=[msg(24,'9:00','A','Test Relative 200'),msg(24,'9:01','B','Test Relative 300'),msg(25,'9:00','A','Test Relative 500 - Perth')].join('\n');
 const next=J.importChat(restored,input).state;
 assert.deepEqual(next.rows.slice(1).map(r=>[r.person,r.location]),[['Test Relative Full Name','Adelaide'],['Test Relative',''],['Test Relative Full Name','Perth']]);
});
test('family entries accept repeated contributions from the same participant',()=>{
 const input=[
  msg(23,'9:00','A','108 Adelaide\nFather 108 Adelaide'),
  msg(23,'9:01','A','Father 250 Adelaide'),
  msg(23,'9:02','B','Father 250 Adelaide')
 ].join('\n');
 const {state}=J.importChat(J.fresh(),input);
 assert.deepEqual(state.rows.map(r=>r.status),['included','included','included','included']);
 assert.equal(J.sum(state.rows),716);
});
test('reimporting an existing reviewed multi-count message preserves the legacy record',()=>{
 const input=msg(23,'9:00','A','108 Adelaide\nFather 108 Adelaide');
 const base=J.extractRow(J.parseChat(input).messages[0]);
 const state=J.fresh();
 state.rows=[{...base,status:'included',count:216,reviewed:true}];
 J.finalise(state,'2026-11-21');
 const updated=J.importChat(state,input).state;
 assert.deepEqual(updated.rows,state.rows);
 assert.equal(updated.weeks['2026-11-21'].stale,false);
});
test('reset clears test totals and sets the go-live date while preserving settings',()=>{
 const state=J.importChat(J.fresh(),sample).state;
 state.settings.openingBalance=1234;
 J.finalise(state,'2026-11-21');
 const reset=J.resetCounts(state,'2026-11-26');
 assert.equal(reset.settings.openingBalance,0);
 assert.equal(reset.settings.startDate,'2026-11-26');
 assert.equal(reset.settings.goal,5000000);
 assert.deepEqual(reset.settings.branding,state.settings.branding);
 assert.deepEqual(reset.weeks,{});
 assert.equal(reset.imports.length,0);
 assert.equal(J.summary(reset,'2026-11-21').overall,0);
 assert.equal(J.importChat(reset,sample).state.rows.length,0);
 assert.equal(state.rows.length,3);
});

test('media and system notices are ignored',()=>{const input=msg(23,'9:00','A','<Media omitted>')+'\n11/23/26, 9:01 PM - Someone changed the group name';assert.equal(J.importChat(J.fresh(),input).state.rows.length,0);});
test('iPhone day-first exports and Unicode timestamp spaces parse',()=>{const p=J.parseChat('[23/11/26, 21:30:00] A: 1,080 - Adelaide\n[24/11/26, 9:30\u202fPM] B: 324 - Sydney');assert.equal(p.format,'dmy');assert.equal(p.messages[0].date,'2026-11-23');assert.equal(p.messages[1].sender,'B');});
test('ambiguous dates require explicit selection; invalid dates are rejected',()=>{assert.throws(()=>J.parseChat('1/2/26, 9:00 PM - A: 100'),/date format/);assert.equal(J.parseChat('1/2/26, 9:00 PM - A: 100','dmy').messages[0].date,'2026-02-01');assert.throws(()=>J.parseChat('11/31/26, 9:00 PM - A: 100'),/Invalid date/);});
test('week boundaries include Friday and begin again on Saturday',()=>{assert.equal(J.weekOf('2026-11-27'),'2026-11-21');assert.equal(J.weekOf('2026-11-28'),'2026-11-28');});
test('finalising or redownloading cannot add a week twice; future weeks excluded',()=>{const s=J.importChat(J.fresh(),sample+'\n'+msg(30,'9:00','A','200 - Adelaide')).state;s.settings.openingBalance=100;J.finalise(s,'2026-11-21');J.finalise(s,'2026-11-21');assert.equal(J.summary(s,'2026-11-21').overall,2598);J.finalise(s,'2026-11-28');assert.equal(J.summary(s,'2026-11-28').overall,2798);assert.equal(J.summary(s,'2026-11-21').overall,2598);});
test('pending review blocks finalising and unfinished earlier weeks are visible',()=>{const s=J.importChat(J.fresh(),sample+'\n'+msg(30,'9:00','A','200')).state;assert.throws(()=>J.finalise(s,'2026-11-28'),/flagged/);assert.equal(J.summary(s,'2026-11-28').unfinished,1);});
test('backup roundtrip preserves data; malformed records are rejected',()=>{const s=J.importChat(J.fresh(),sample).state;J.finalise(s,'2026-11-21');assert.deepEqual(J.validateBackup(JSON.parse(JSON.stringify(s))),s);const bad=JSON.parse(JSON.stringify(s));bad.rows[0].count=-1;assert.throws(()=>J.validateBackup(bad),/invalid count/);});
test('CSV quotes text and neutralises spreadsheet formula prefixes',()=>{const row=J.importChat(J.fresh(),sample).state.rows[0];row.person='=1+1';row.body='hello, "there"';const csv=J.csv([row]);assert(csv.includes(String.fromCharCode(39)+'=1+1'));assert(csv.includes('"hello, ""there"""'));});
test('actual chat regression (optional)',{skip:!process.env.JAAP_CHAT_FIXTURE},()=>{const raw=require('node:fs').readFileSync(process.env.JAAP_CHAT_FIXTURE,'utf8'),r=J.importChat(J.fresh(),raw,'chat.txt');assert.equal(r.state.rows.length,28);const numeric=r.state.rows.filter(x=>x.unit==='count');assert.equal(numeric.reduce((n,x)=>n+x.count,0),54973);assert.equal(r.state.rows.filter(x=>x.unit==='mala').length,1);assert.equal(J.importChat(r.state,raw).state.rows.length,28);});

const M=require('./map.js');
test('map brightness grows monotonically against a fixed target',()=>{const values=[0,108,540,1000,10000,50000,100000].map(n=>M.intensity(n,100000));assert(values.every((v,i)=>!i||v>values[i-1]));assert.equal(M.intensity(200000,100000),1);assert.equal(M.intensity(540,100000),M.intensity(540,100000));});
test('overall map combines finalised previous weeks with selected daily counts',()=>{const s=J.importChat(J.fresh(),sample+'\n11/30/26, 9:00 PM - C: 324 - Sydney').state;J.finalise(s,'2026-11-21');const data=M.buildData(s,'2026-11-28');assert.equal(data.locations.find(l=>l.name==='Sydney').count,432);assert.equal(data.locations.reduce((n,l)=>n+l.count,0),2822);s.settings.mapBasis='weekly';assert.equal(M.buildData(s,'2026-11-28').locations[0].count,324);});
test('map excludes unfinished earlier weeks and future submissions',()=>{const s=J.importChat(J.fresh(),sample+'\n11/30/26, 9:00 PM - C: 324 - Sydney').state;assert.equal(M.buildData(s,'2026-11-28').locations.reduce((n,l)=>n+l.count,0),324);assert.equal(M.buildData(s,'2026-11-21').locations.reduce((n,l)=>n+l.count,0),2498);});
test('known location colours are stable and Maitland is in NSW',()=>{assert.equal(M.resolve('Maitland').lon,151.55);assert.equal(M.resolve('Sydney').hue,M.resolve('Sydney').hue);assert.notEqual(M.resolve('Sydney').hue,M.resolve('Adelaide').hue);const p=M.project(151.55,-32.7333);assert(p.x>1600&&p.y>700);});
test('unknown locations need explicit coordinates; overrides roundtrip in backup',()=>{const s=J.importChat(J.fresh(),'11/23/26, 9:00 PM - A: 108 - Testtown').state;assert.equal(M.buildData(s,'2026-11-21').unmapped.length,1);s.settings.locations.Testtown={lat:-20,lon:150,hue:75};assert.equal(M.buildData(s,'2026-11-21').unmapped.length,0);assert.equal(J.validateBackup(JSON.parse(JSON.stringify(s))).settings.locations.Testtown.lon,150);s.settings.locations.Testtown.lat=91;assert.throws(()=>J.validateBackup(s),/coordinates/);});
test('map geometry is bundled and colour conversion remains valid',()=>{const world=require('./world-map.js');assert(world.length>100);for(const h of[0,12,43,151,190,275,359]){assert(/^#[0-9a-f]{6}$/.test(M.hueToHex(h)));assert(Number.isFinite(M.hexToHue(M.hueToHex(h))));}});

test('shared goal defaults to five million and older backups gain it safely',()=>{assert.equal(J.fresh().settings.goal,5000000);const s=J.importChat(J.fresh(),sample).state;delete s.settings.goal;assert.equal(J.validateBackup(JSON.parse(JSON.stringify(s))).settings.goal,5000000);s.settings.goal=0;assert.throws(()=>J.validateBackup(s),/target/);});
test('embedded logo matches the supplied bundled artwork exactly',()=>{const logo=require('./logo.js'),png=Buffer.from(logo.dataUri.split(',')[1],'base64');assert.equal(require('node:crypto').createHash('sha256').update(png).digest('hex'),'2a570938ec8e20514fa2b9eaadf0b76ddc545b63d648d80fffa3e61c358afaf2');assert.equal(png.readUInt32BE(16),2000);assert.equal(logo.bounds.width,1787);});

test('older backups receive the existing logo arrangement without touching counts',()=>{const s=J.importChat(J.fresh(),sample).state;delete s.settings.branding;const restored=J.validateBackup(JSON.parse(JSON.stringify(s)));assert.equal(restored.settings.branding.header.length,1);assert.equal(restored.settings.branding.footer.length,2);assert.equal(J.sum(restored.rows),2498);});
test('logo settings validate file references, sizes and slot limits',()=>{const b=J.defaultBranding();assert.equal(J.validateBranding(b),b);b.header[0].asset='https://example.com/logo.png';assert.throws(()=>J.validateBranding(b),/logo settings/);const c=J.defaultBranding();c.header[0].width=0;assert.throws(()=>J.validateBranding(c),/logo settings/);const d=J.defaultBranding();d.header=Array.from({length:5},(_,i)=>({...d.header[0],id:'logo-'+i}));assert.throws(()=>J.validateBranding(d),/four/);});
test('several logos fit the available header area without overlap or distortion',()=>{const image={naturalWidth:200,naturalHeight:100};const items=[{width:320,image},{width:240,image}];const result=J.layoutLogos(items,{x:76,y:40,width:370,height:192},16,'center');assert.equal(result.length,2);for(const i of result){assert(i.x>=76&&i.x+i.width<=446.00001);assert(i.y>=40&&i.y+i.height<=232);assert(Math.abs(i.width/i.height-2)<1e-10);}assert(result[0].x+result[0].width<result[1].x);});
test('footer layout retains whole tall artwork and supports an empty arrangement',()=>{const result=J.layoutLogos([{width:400,image:{naturalWidth:1600,naturalHeight:1283}}],{x:1325,y:916,width:520,height:152},18,'right');assert(result[0].height<=152);assert.equal(result[0].bounds.width,1600);assert.equal(result[0].bounds.height,1283);assert.deepEqual(J.layoutLogos([],{x:0,y:0,width:10,height:10}),[]);});
test('large embedded logo resources are excluded from the local-storage state',()=>{const s=J.fresh();s.logoAssets=[{dataUri:'portable backup resource'}];const restored=J.validateBackup(s);assert(!('logoAssets' in restored));assert.deepEqual(restored.settings.branding,J.defaultBranding());});

test('older records gain 8K export without changing counts and invalid export sizes are rejected',()=>{const s=J.importChat(J.fresh(),sample).state;delete s.settings.exportWidth;const restored=J.validateBackup(s);assert.equal(restored.settings.exportWidth,7680);assert.equal(J.sum(restored.rows),2498);s.settings.exportWidth=100000;assert.throws(()=>J.validateBackup(s),/export resolution/);});

test('anniversary theme migrates older settings once without changing records or logo arrangements',()=>{const s=J.importChat(J.fresh(),sample).state;s.settings.theme='night';delete s.settings.designVersion;const restored=J.validateBackup(s);assert.equal(restored.settings.theme,'anniversary');assert.equal(J.sum(restored.rows),2498);assert.deepEqual(restored.settings.branding,s.settings.branding);restored.settings.theme='night';assert.equal(J.validateBackup(restored).settings.theme,'night');});
test('watermark settings reject invalid opacity and artwork sources',()=>{const s=J.fresh();s.settings.backgroundOpacity=.8;assert.throws(()=>J.validateBackup(s),/background strength/);s.settings.backgroundOpacity=.18;s.settings.watermarkSource='remote';assert.throws(()=>J.validateBackup(s),/watermark artwork/);});

test('exporter name attributes their own and family submissions on import',()=>{
 const input=msg(23,'8:10','You','210 Adelaide\nExample Child 300 Adelaide');
 const {state}=J.importChat(J.fresh(),input,'group-export.txt',{group:'ladies',exporter:'Sample Exporter'});
 assert.deepEqual(state.rows.map(row=>[row.person,row.sender,row.group,row.status]),[
  ['Sample Exporter','Sample Exporter','ladies','included'],
  ['Example Child','Sample Exporter','ladies','included']
 ]);
 assert.equal(J.summary(state,'2026-11-21').weekly,510);
 assert.equal(J.importChat(state,input,'group-export.txt',{group:'ladies',exporter:'Sample Exporter'}).result.duplicate,2);
});
test('unknown exporters remain for review and can be named on reimport or from a review',()=>{
 const input=msg(23,'8:10','you','215 Adelaide');
 const options={group:'ladies'};
 const initial=J.importChat(J.fresh(),input,'group-export.txt',options).state;
 assert.equal(initial.rows[0].status,'pending');
 assert.equal(J.sum(initial.rows),0);
 const named=J.importChat(initial,input,'same.txt',{...options,exporter:'Sample Exporter'}).state;
 assert.equal(named.rows.length,1);
 assert.equal(named.rows[0].id,initial.rows[0].id);
 assert.equal(named.rows[0].person,'Sample Exporter');
 assert.equal(J.sum(named.rows),215);
 const counted=J.importChat(named,input,'same.txt',options).state;
 assert.equal(counted.rows.length,1);
 assert.equal(J.sum(counted.rows),215);
 J.nameReviewedExporter(initial,initial.rows[0],'Reviewed Exporter');
 assert.equal(initial.rows[0].sender,'Reviewed Exporter');
 assert.equal(initial.rows[0].person,'Reviewed Exporter');
 assert.equal(J.sum(initial.rows),215);
 const later=J.importChat(initial,msg(23,'8:10','Reviewed Exporter','215 Adelaide'),'another.txt',options).state;
 assert.equal(later.rows.length,1);
 assert.equal(J.sum(later.rows),215);
});
test('a previously imported You submission can be attributed without adding a second count',()=>{
 const input=msg(23,'8:10','You','215 Adelaide');
 const old=J.fresh();
 old.rows=[J.extractRow(J.parseChat(input).messages[0])];
 old.rows[0].person='Previously Confirmed Name';
 old.rows[0].reviewed=true;
 const state=J.importChat(old,input,'original.txt',{group:'original',exporter:'Sample Exporter'}).state;
 assert.equal(state.rows.length,1);
 assert.equal(state.rows[0].sender,'Sample Exporter');
 assert.equal(state.rows[0].person,'Previously Confirmed Name');
 assert.equal(J.sum(state.rows),215);
});
test('two group exports can contain identical timestamps and names without colliding',()=>{
 const input=msg(23,'8:10','Example Participant','225 Adelaide');
 const state=J.importChat(J.importChat(J.fresh(),input).state,input,'second.txt',{group:'ladies'}).state;
 assert.equal(state.rows.length,2);
 assert.equal(J.sum(state.rows),450);
 assert.deepEqual(state.rows.map(row=>row.group),['original','ladies']);
 assert(J.csv(state.rows).includes('Ladies group'));
 assert.equal(J.importChat(state,input,'second.txt',{group:'ladies'}).result.duplicate,1);
});
test('overlapping unnamed exports preserve separate messages until attribution is known',()=>{
 const first=msg(23,'8:10','You','208 Adelaide');
 const second=msg(23,'8:10','You','301 Adelaide');
 const options={group:'original'};
 const state=J.importChat(J.importChat(J.fresh(),first).state,second,'overlap.txt',options).state;
 assert.equal(state.rows.length,2);
 assert(state.rows.every(row=>row.status==='pending'));
 const named=J.importChat(state,first,'first.txt',{...options,exporter:'Example One'}).state;
 assert.deepEqual(named.rows.map(row=>[row.person,row.count,row.status]),[
  ['Example One',208,'included'],['You',301,'pending']
 ]);
 const corrected=J.importChat(named,msg(23,'8:10','You','208 Adelaide (correction)'),'changed.txt',{...options,exporter:'Example One'}).state;
 assert.equal(corrected.rows.length,2);
 assert.equal(corrected.rows[0].status,'pending');
});
test('binding a provisional You copy to an already recorded name avoids a duplicate',()=>{
 const sender=msg(23,'8:10','Example Exporter','765 Adelaide');
 const own=msg(23,'8:10','You','765 Adelaide');
 const named=J.importChat(J.fresh(),sender).state;
 const provisional=J.importChat(named,own).state;
 assert.equal(provisional.rows.length,2);
 const confirmed=J.importChat(provisional,own,'named.txt',{exporter:'Example Exporter'}).state;
 assert.equal(confirmed.rows.length,1);
 assert.equal(J.sum(confirmed.rows),765);
});

test('city labels avoid other labels and pins on a clustered poster map',()=>{
 const locations=['Adelaide','Melbourne','Sydney','Maitland','Canberra','Brisbane','Hobart'].map(name=>({name,count:500,...M.resolve(name)}));
 const {labels,key}=M.layoutCities({locations,unmapped:[]});
 assert.equal(key,null);
 assert.equal(labels.length,locations.length);
 for(const {r,p} of labels) {
  assert(r.x>=77 && r.y>=274 && r.x+r.w<=1842 && r.y+r.h<=893);
  for(const other of labels) {
   if(other.r!==r) assert(r.x+r.w<=other.r.x || other.r.x+other.r.w<=r.x || r.y+r.h<=other.r.y || other.r.y+other.r.h<=r.y);
   assert(other.p.x+9<r.x || other.p.x-9>r.x+r.w || other.p.y+9<r.y || other.p.y-9>r.y+r.h);
  }
 }
});
test('the crowded city key has a separate slot for every detected location',()=>{
 const locations=Array.from({length:140},(_,i)=>({name:'Sample city '+i,count:100+i,lat:-32,lon:151,hue:i%360}));
 const noPin={name:'Location awaiting coordinates',count:100,hue:220};
 const {labels,key}=M.layoutCities({locations,unmapped:[noPin]});
 assert.equal(labels.length,0);
 assert.equal(key.entries.length,141);
 assert.equal(new Set(key.entries.map(item=>item.x+','+item.y)).size,141);
 assert.equal(new Set(key.entries.filter(item=>item.marker).map(item=>item.marker.x+','+item.marker.y)).size,140);
 assert(key.entries.every(item=>item.x+key.columnWidth<=1840 && item.y+key.rowHeight<=893));
 assert.equal(key.entries.at(-1).l,noPin);
 assert.equal(key.entries.at(-1).number,null);
 assert.equal(key.entries.at(-1).marker,null);
});

test('full-width city labels keep a manually moved card and its geographic pin',()=>{
 const locations=['Sydney','Maitland','Canberra'].map(name=>({name,count:1000,...M.resolve(name)}));
 const unmapped=[{name:'Sample location awaiting coordinates',count:120,hue:212}];
 const original=M.layoutCities({locations,unmapped});
 const sydney=original.labels.find(item=>item.l.name==='Sydney');
 const positions={Sydney:{x:230,y:420}};
 const report=M.layoutCities({locations,unmapped},positions);
 const moved=report.labels.find(item=>item.l.name==='Sydney');
 assert.equal(report.key,null);
 assert.deepEqual(moved.p,sydney.p);
 assert.equal(moved.r.x,230);
 assert.equal(moved.r.y,420);
 assert.equal(moved.manual,true);
 assert.equal(report.labels.find(item=>item.l===unmapped[0]).p,null);
 const settings=J.fresh();
 settings.settings.posterLabels=positions;
 assert.deepEqual(J.validateBackup(settings).settings.posterLabels,positions);
});


test('Adelaide aliases are accepted in WhatsApp text and combined with legacy spellings',()=>{
 const input=[
  msg(23,'8:10','Example One','120 ADE'),
  msg(23,'8:11','Example Two','ADL: 250'),
  msg(23,'8:12','Example Three','430 - Adelaide'),
  msg(23,'8:13','Example Four','Ade 125 Nairobi')
 ].join('\n');
 const state=J.importChat(J.fresh(),input).state;
 assert.deepEqual(state.rows.map(row=>[row.location,row.count,row.status]),[
  ['Adelaide',120,'included'],['Adelaide',250,'included'],['Adelaide',430,'included'],['Nairobi',125,'included']
 ]);
 state.rows[0].location='ADE';
 state.rows[1].location='adl';
 assert.equal(J.summary(state,'2026-11-21').locations.Adelaide,800);
 assert.deepEqual(M.buildData(state,'2026-11-21').locations.map(location=>[location.name,location.count]),[['Adelaide',800],['Nairobi',125]]);
 assert.equal(M.resolve('ADE').lat,M.resolve('Adelaide').lat);
 assert(J.csv([state.rows[0]]).includes('"Adelaide"'));
});
test('all counts through the selected week include past drafts, exclude review and future entries',()=>{
 const raw=[
  msg(22,'8:00','Pre-start','9900 Adelaide'),msg(23,'8:00','Example One','420 Adelaide'),
  msg(29,'8:00','Example Two','9000 Perth'),msg(30,'8:00','Example Three','175 Sydney'),
  '12/07/26, 8:00 PM - Future example: 20000 Adelaide'
 ].join('\n');
 const state=J.importChat(J.fresh(),raw).state;
 state.rows.find(row=>row.location==='Perth').status='pending';
 const before=JSON.stringify(state.weeks);
 const week='2026-11-28';
 assert.equal(M.buildData(state,week).count,175);
 state.settings.mapBasis='to-date';
 state.settings.openingBalance=30;
 const cumulative=M.buildData(state,week);
 assert.equal(cumulative.count,595);
 assert.equal(cumulative.opening,30);
 assert.equal(cumulative.latest,'2026-11-30');
 assert.deepEqual(cumulative.locations.map(location=>[location.name,location.count]),[['Adelaide',420],['Sydney',175]]);
 assert.equal(JSON.stringify(state.weeks),before);
 assert.equal(J.summary(state,week).overall,625);
 assert.equal(M.buildData(state,'2026-11-21').count,420);
 assert.equal(J.validateBackup(state).settings.mapBasis,'to-date');
});
test('counts-only location labels use smaller cards with the same pins',()=>{
 const state=J.importChat(J.fresh(),[msg(23,'8:10','Example One','125 Adelaide'),msg(23,'8:11','Example Two','400 Sydney')].join('\n')).state;
 const normal=M.layoutCities(M.buildData(state,'2026-11-21'));
 state.settings.showLocationNames=false;
 const compact=M.layoutCities(M.buildData(state,'2026-11-21'));
 assert.equal(compact.labels.length,normal.labels.length);
 assert(compact.labels.every((item,i)=>item.r.w<normal.labels[i].r.w && item.r.h<normal.labels[i].r.h));
 assert.deepEqual(compact.labels.map(item=>item.p),normal.labels.map(item=>item.p));
 assert.equal(J.validateBackup(state).settings.showLocationNames,false);
});

test('named family counts import individually when their subtotal matches',()=>{
 const details='132 Adelaide\nSample Parent One - 217 - Nairobi\nSample Parent Two - 322 - Mumbai\nTotal count - 671';
 const input=msg(23,'8:10','Example Sender',details);
 const imported=J.importChat(J.fresh(),input).state;
 assert.deepEqual(imported.rows.map(row=>[row.person,row.location,row.count,row.status]),[
  ['Example Sender','Adelaide',132,'included'],['Sample Parent One','Nairobi',217,'included'],['Sample Parent Two','Mumbai',322,'included']
 ]);
 assert.equal(J.sum(imported.rows),671);
 const state=J.fresh();
 state.rows=[J.extractRow(J.parseChat(input).messages[0])];
 assert.equal(state.rows[0].status,'pending');
 const reimport=J.importChat(state,input);
 assert.equal(reimport.result.updated,1);
 assert.equal(J.sum(reimport.state.rows),671);
 assert.equal(J.importChat(reimport.state,input).result.duplicate,3);
});
test('a conflicting family subtotal flags the individual entries for review',()=>{
 const input=msg(23,'8:10','Example Sender','Sample Parent One - 217 - Nairobi\nSample Parent Two - 322 - Mumbai\n600 total');
 const state=J.importChat(J.fresh(),input).state;
 assert.deepEqual(state.rows.map(row=>[row.count,row.status]),[[217,'pending'],[322,'pending']]);
 assert(state.rows.every(row=>row.warnings.some(warning=>warning.includes('listed counts do not match'))));
 assert.equal(J.sum(state.rows),0);
});
test('one shared family total is held until confirmed individual counts are entered',()=>{
 const bodies=['Example Parent One and Example Parent Two - 517 - Adelaide',
  'Example Parent One\nExample Parent Two\nTotal 517 - Adelaide','517 Adelaide (Mum and Dad)'];
 for(const body of bodies){
  const input=msg(23,'8:10','Example Sender',body);
  const state=J.importChat(J.fresh(),input).state;
  const [row]=state.rows;
  assert.equal(state.rows.length,1);
  assert.equal(row.count,517);
  assert.equal(row.status,'pending');
  assert.equal(row.splitRequired,true);
  assert.throws(()=>J.splitFamilyEntry(state,row,'Example Parent One - 210 - Adelaide\nExample Parent Two - 310 - Nairobi'),/add up/);
  J.splitFamilyEntry(state,row,'Example Parent One - 210 - Adelaide\nExample Parent Two - 307 - Nairobi');
  assert.deepEqual(state.rows.map(entry=>[entry.person,entry.sender,entry.location,entry.count]),[
   ['Example Parent One','Example Sender','Adelaide',210],['Example Parent Two','Example Sender','Nairobi',307]
  ]);
  assert.equal(J.sum(state.rows),517);
  assert.equal(J.importChat(state,input).result.duplicate,2);
 }
});

test('a shared location on a matching family subtotal fills unlabelled locations',()=>{
 const input=msg(23,'8:10','Example Sender','Sample Person One 170\nSample Person Two 340\nTotal 510 - ADL');
 const state=J.importChat(J.fresh(),input).state;
 assert.deepEqual(state.rows.map(row=>[row.count,row.location,row.status]),[[170,'Adelaide','included'],[340,'Adelaide','included']]);
});

test('ranked city lists show all cities in descending order on either side of the map',()=>{
 const state=J.importChat(J.fresh(),[
  msg(23,'8:10','Example One','300 Adelaide'),
  msg(23,'8:11','Example Two','1000 - Exampletown'),
  msg(23,'8:12','Example Three','700 Sydney')
 ].join('\n')).state;
 for(const side of ['left','right']){
  state.settings.posterMapLayout='list-'+side;
  state.settings.showLocationNames=false;
  const {labels,key}=M.layoutCities(M.buildData(state,'2026-11-21'));
  assert.equal(labels.length,0);
  assert.equal(key.ranked,true);
  assert(key.panel.w<400&&key.panel.h<190);
  assert(key.entries.every(item=>item.y>=key.panel.y&&item.y+key.rowHeight<=key.panel.y+key.panel.h));
  assert.deepEqual(key.entries.map(({l})=>[l.name,l.count]),[['Exampletown',1000],['Sydney',700],['Adelaide',300]]);
  assert.equal(key.entries[0].p,null);
  assert(key.entries.every(item=>item.marker===null));
  for(const {p} of key.entries.slice(1)){
   assert(side==='left'?p.x>key.panel.x+key.panel.w:p.x<key.panel.x);
  }
  assert.equal(J.validateBackup(state).settings.posterMapLayout,'list-'+side);
 }
});


test('Saturday reporting regroups original archive dates without modifying submissions',()=>{
 const text=[
  '11/23/26, 9:00 PM - Example: 100 Adelaide',
  '11/28/26, 9:00 PM - Example: 200 Adelaide',
  '12/04/26, 9:00 PM - Example: 300 Adelaide',
  '12/05/26, 9:00 PM - Example: 400 Adelaide',
  '12/06/26, 9:00 PM - Example: 500 Adelaide',
  '12/11/26, 11:58 PM - Example: 600 Adelaide',
  '12/12/26, 12:01 AM - Example: 700 Adelaide'
 ].join('\n');
 const legacy=J.importChat(J.fresh(),text).state;
 function archived(start,end){
  const rows=legacy.rows.filter(row=>row.date>=start&&row.date<=end);
  return {total:J.sum(rows),signature:JSON.stringify(rows.map(r=>[r.id,r.date,r.person,r.location,r.status,r.unit,r.count,r.fingerprint]).sort((a,b)=>a[0].localeCompare(b[0]))),stale:false,finalisedAt:'2026-12-12T00:00:00.000Z'};
 }
 legacy.weeks['2026-11-23']=archived('2026-11-23','2026-11-29');
 legacy.weeks['2026-11-30']=archived('2026-11-30','2026-12-06');
 const state=J.validateBackup(legacy);
 assert.deepEqual(state.rows,legacy.rows);
 assert.deepEqual(state.legacyWeeks,legacy.weeks);
 assert.deepEqual(Object.keys(state.weeks),['2026-11-21','2026-11-28']);
 assert.equal(J.summary(state,'2026-11-21').weekly,100);
 assert.equal(J.summary(state,'2026-11-28').weekly,500);
 assert.equal(J.summary(state,'2026-12-05').weekly,1500);
 assert.equal(J.summary(state,'2026-12-05').final,false);
 assert.equal(J.summary(state,'2026-12-12').overall,2800);
 assert.equal(J.weekEnd('2026-12-05'),'2026-12-11');
 assert.match(J.weekRange('2026-12-05'),/Sat.*5 Dec.*Fri.*11 Dec/);
 const reimport=J.importChat(state,text.replace('500 Adelaide','999 Adelaide')+'\n12/06/26, 9:50 PM - Late: 850 Adelaide');
 assert.equal(reimport.result.protectedMessages,2);
 assert.deepEqual(reimport.state.rows,state.rows);
 J.finalise(state,'2026-12-05');
 assert.equal(J.summary(state,'2026-12-12').overall,2800);
 assert.deepEqual(J.validateBackup(JSON.parse(JSON.stringify(state))),state);
 assert.equal(J.resetCounts(state,'2026-12-12').legacyWeeks,undefined);
});
test('an exact file re-import is a no-op across naming, date settings and groups',()=>{
 const state=J.importChat(J.fresh(),sample,'first.txt',{fileHash:'a'.repeat(64),group:'original'}).state;
 state.settings.dateFormat='dmy';
 const repeat=J.importChat(state,sample,'renamed.txt',{fileHash:'a'.repeat(64),group:'ladies'});
 assert.equal(repeat.result.alreadyImported,true);
 assert.equal(repeat.state,state);
 assert.equal(state.rows.length,3);
 assert.deepEqual(J.resetCounts(state,'2026-12-12').importFiles,{});
});
test('an edited export preserves reviewed records in an open week',()=>{
 const state=J.importChat(J.fresh(),sample).state;
 state.rows[0].reviewed=true;
 const changed=J.importChat(state,sample.replace('1,500','1,600'));
 assert.equal(changed.result.protectedMessages,1);
 assert.deepEqual(changed.state.rows,state.rows);
});
test('an open week can still attribute a You entry on an exact file re-import',()=>{
 const raw=msg(23,'8:00','You','130 Adelaide');
 const fileHash='b'.repeat(64);
 const partial=J.importChat(J.fresh(),raw,'chat.txt',{fileHash}).state;
 const named=J.importChat(partial,raw,'chat.txt',{fileHash,exporter:'Example Person'}).state;
 assert.equal(named.rows.length,1);
 assert.equal(named.rows[0].person,'Example Person');
 assert.equal(named.rows[0].status,'included');
 assert.equal(J.importChat(named,raw,'chat.txt',{fileHash,exporter:'Different Person'}).result.alreadyImported,true);
});

test('family totals and sender-first counts import with an explicit location or India default',()=>{
 const msg=(sender,body)=>'12/25/26, 8:10 PM - '+sender+': '+body;
 const importRows=(sender,body)=>J.importChat(J.fresh(),msg(sender,body)).state.rows;
 const fields=rows=>rows.map(r=>[r.person,r.count,r.location,r.status]);
 const family='Jay shree Swaminarayan\n20,179 Family ADL';
 assert.deepEqual(fields(importRows('Example Sender',family)),[['Example Sender Family',20179,'Adelaide','included']]);
 assert.deepEqual(fields(importRows('Example Sender','1200 jaap\nSon 325\nFather 275\nADL')),[
  ['Example Sender',1200,'Adelaide','included'],['Son',325,'Adelaide','included'],['Father',275,'Adelaide','included']]);
 const phone='+91 98765 43210';
 assert.deepEqual(fields(importRows(phone,'1200 jaap son 325 father 275')),[
  [phone,1200,'India','included'],['Son',325,'India','included'],['Father',275,'India','included']]);
 assert.deepEqual(fields(importRows(phone,'324 ADL')),[[phone,324,'Adelaide','included']]);
 assert.deepEqual(fields(importRows(phone,'324')),[[phone,324,'India','included']]);
 assert.equal(importRows('Example Sender','517 Adelaide (Mum and Dad)')[0].status,'pending');
 assert.equal(importRows(phone,'Please correct 324')[0].status,'pending');
 const old=J.fresh();
 const first=J.extractRow(J.parseChat(msg('Example Sender',family)).messages[0]);
 old.rows=[{...first,status:'pending',splitRequired:true,warnings:['This total covers several people. Enter one confirmed count per person.']}];
 const updated=J.validateBackup(old);
 assert.deepEqual(fields(updated.rows),[['Example Sender Family',20179,'Adelaide','included']]);
 assert.equal(J.sum(J.importChat(updated,msg('Example Sender',family)).state.rows),20179);
 assert.deepEqual(J.validateBackup(JSON.parse(JSON.stringify(updated))),updated);
 old.rows[0].reviewed=true;
 assert.deepEqual(J.validateBackup(old).rows,old.rows);
});
