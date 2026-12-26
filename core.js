(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory();else root.Jaap=factory();})(globalThis,function(){
'use strict';
const START='2026-11-23';
const clean=v=>String(v??'').replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g,'').trim();
const canonical=v=>clean(v).replace(/<This message was edited>/gi,'').replace(/\s+/g,' ').trim();
const fingerprint=s=>{let n=2166136261;for(let i=0;i<s.length;i++)n=Math.imul(n^s.charCodeAt(i),16777619);return(n>>>0).toString(36);};
function validDate(s){if(!/^\d{4}-\d{2}-\d{2}$/.test(s))return false;const d=new Date(s+'T12:00:00Z');return !isNaN(d)&&d.toISOString().slice(0,10)===s;}
function shift(s,n){const d=new Date(s+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10);}
function utcDay(date){return new Date(date+'T12:00:00Z').getUTCDay();}
function weekOf(date){return shift(date,-((utcDay(date)+1)%7));}
function weekEnd(week){return shift(week,6);}
function legacyWeekEnd(start,saved){return saved.end||shift(start,6);}
function lockedDate(state,date){
 const saved=state.weeks[weekOf(date)];
 return (!!saved&&!saved.stale)||Object.entries(state.legacyWeeks||{}).some(
  ([start,record])=>!record.stale&&date>=start&&date<=legacyWeekEnd(start,record));
}
function weekRange(week,state) {
 const end=weekEnd(week,state);
 const first=dateLabel(week,true);
 return (week.slice(0,4)===end.slice(0,4)?first.replace(/ \d{4}$/,''):first)+' – '+dateLabel(end,true);
}
function dateLabel(s,weekday=false){return new Intl.DateTimeFormat('en-AU',{...(weekday?{weekday:'short'}:{}),day:'numeric',month:'short',year:'numeric',timeZone:'UTC'}).format(new Date(s+'T12:00:00Z'));}
const adelaideName=/\b(?:adelaide|adelside|adel|ade|adl)\b/i;
function canonicalLocation(value) {
 const name=clean(value),match=name.match(adelaideName);
 return match?.[0]===name ? 'Adelaide' : name;
}
function locationOf(body){const list=[['Adelaide',adelaideName],['Shanghai',/\bshanghai\b/i],['Guangzhou',/\bguangzhou\b/i],['Maitland',/\bmaitland\b/i],['Sydney',/\bsydney\b/i]];for(const[n,re]of list)if(re.test(body))return n;const m=body.match(/\d[\d,]*\s*[-–—]\s*([A-Za-z][A-Za-z .']{1,35})\s*$/)||body.match(/^([A-Za-z][A-Za-z .']{1,35}):\s*\d/);return m?canonicalLocation(m[1]):'';}
function parseChat(input,format='auto'){
 const lines=String(input).replace(/\r\n?/g,'\n').split('\n'),headers=[];let current;
 const re=/^(?:\[)?(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2,4}),?\s+(\d{1,2}:\d{2}(?::\d{2})?(?:\s*[ap]m)?)(?:\]\s*|\s+-\s+)(.*)$/i;
 for(let i=0;i<lines.length;i++){const line=clean(lines[i]),m=line.match(re);if(m){current={a:+m[1],b:+m[2],year:+m[3],time:m[4].replace(/\s+/g,' ').toUpperCase(),body:m[5],line:i+1};headers.push(current);}else if(current)current.body+='\n'+line;}
 if(!headers.length)throw Error('No WhatsApp message dates found. Import an exported .txt chat file.');
 let inferred=format;if(format==='auto'){const dmy=headers.some(x=>x.a>12),mdy=headers.some(x=>x.b>12);if(dmy&&mdy)throw Error('Mixed date formats. Import one unmodified WhatsApp export at a time.');inferred=dmy?'dmy':mdy?'mdy':'ambiguous';if(inferred==='ambiguous')throw Error('Dates could be day/month or month/day. Choose the export date format in Settings, then import again.');}
 const slots=new Map(),messages=[];
 for(const h of headers){const year=h.year<100?2000+h.year:h.year,month=inferred==='dmy'?h.b:h.a,day=inferred==='dmy'?h.a:h.b,date=year+'-'+String(month).padStart(2,'0')+'-'+String(day).padStart(2,'0');if(!validDate(date))throw Error('Invalid date near line '+h.line+'. Check the date format in Settings.');const m=h.body.match(/^(.+?):\s([\s\S]*)$/);if(!m)continue;const sender=clean(m[1]),body=clean(m[2]),source=[date,h.time,sender].join('|'),ordinal=slots.get(source)||0;slots.set(source,ordinal+1);messages.push({id:source+'|'+ordinal,date,time:h.time,sender,body,line:h.line,fingerprint:fingerprint(canonical(body))});}
 return{messages,format:inferred,blocks:headers.length};
}
function extractRow(m){const body=canonical(m.body);if(!body||/<media omitted>|this message was deleted|image omitted|video omitted|audio omitted|sticker omitted/i.test(body))return null;if(/\b(?:every day|each day|daily target|pledge|will do|will chant|extra mala|from tomorrow)\b/i.test(body))return null;const nums=[...body.matchAll(/(?<![\d/])\d+(?:,\d{3})*(?![\d/])/g)];if(!nums.length)return null;const warnings=[],unit=/\bmala[s]?\b|માળા|માલા/i.test(body)?'mala':'count';if(unit==='mala')warnings.push('Reported in malas. Confirm conversion before including.');if(nums.length>1)warnings.push('Several numbers or dates. Enter the confirmed count manually.');if(/\byesterday|\btomorrow|\btill today|\btotal so far|\blast week|\bfrom onward|\bbhai\b|\bcorrect|\bcorrection|\bcorrected|\breplace\b|\bupdated\b/i.test(body))warnings.push('Check the reporting day, person, or correction.');const location=locationOf(body);if(!location)warnings.push('Location is missing.');const count=nums.length===1?Number(nums[0][0].replace(/,/g,'')):null;if(count!==null&&(!Number.isSafeInteger(count)||count<=0))warnings.push('Enter a positive whole-number count.');return{...m,person:m.sender,location,count,unit,status:warnings.length?'pending':'included',warnings,reviewed:false,note:''};}
const personKey = name => canonical(name).toLowerCase();
const groupLabels = {original:'Original group',ladies:'Ladies group'};
const groupLabel = group => groupLabels[group === 'ladies' ? 'ladies' : 'original'];
const isExporterPlaceholder = name => personKey(name)==='you';
const exporterWarning = 'Enter the name of the person who exported this chat.';
const validExporterName = name => !!canonical(name) && canonical(name).length <= 120 && !isExporterPlaceholder(name);
function familyKey(sender,alias,group) {
 const parts = [personKey(sender),personKey(alias)];
 return JSON.stringify(group === 'ladies' ? [group,...parts] : parts);
}
function attributeExporter(row, exporter, sourceId, selfSourceId) {
 if (isExporterPlaceholder(row.person)) row.person=exporter;
 if (row.alias==='Family' && row.person===row.sender+' Family') row.person=exporter+' Family';
 row.sender=exporter;
 row.sourceId=sourceId;
 row.selfSourceId=selfSourceId;
 const neededName=row.warnings.includes(exporterWarning);
 row.warnings=row.warnings.filter(warning=>warning!==exporterWarning);
 if (neededName && !row.reviewed && row.status==='pending' &&
     !row.warnings.some(warning=>warning!=='Location is missing.' || !row.alias)) row.status='included';
}
function nameReviewedExporter(state,row,exporter) {
 if (!isExporterPlaceholder(row.sender) || !validExporterName(exporter)) return;
 const rawSource=row.selfSourceId || row.sourceId || row.id;
 const sourceId=rawSource.replace(/\|you\|(?=\d+$)/i,()=> '|'+exporter+'|');
 const currentSource=row.sourceId || row.id;
 const siblings=state.rows.filter(candidate=>(candidate.sourceId || candidate.id)===currentSource);
 if (state.rows.some(candidate=>!siblings.includes(candidate) && personKey(candidate.sourceId || candidate.id)===personKey(sourceId))) {
  throw Error('A submission from this exporter already exists at that time. Check it before including this entry.');
 }
 for (const candidate of siblings) attributeExporter(candidate,exporter,sourceId,rawSource);
}
function prepareMessages(messages,group,exporter) {
 const slots=new Map();
 return messages.map(message=>{
  const self=isExporterPlaceholder(message.sender);
  const sender=self && exporter ? exporter : message.sender;
  const prefix=group==='ladies' ? 'ladies|' : '';
  const source=prefix+[message.date,message.time,sender].join('|');
  const slot=personKey(source);
  const ordinal=slots.get(slot) || 0;
  slots.set(slot,ordinal+1);
  const id=source+'|'+ordinal+(self && !exporter ? '|unresolved|'+message.fingerprint : '');
  return {...message,id,sender,group,
   ...(self ? {selfSourceId:prefix+message.id} : {})};
 });
}
const places = [
 ['Adelaide', adelaideName],
 ['Gandhinagar', /\b(?:gandhinagar|ghandinagar)\b/i],
 ...['Shanghai','Guangzhou','Maitland','Sydney','Nairobi','Amreli','India','Perth',
     'Melbourne','Brisbane','Ahmedabad','Bhuj','Baladia','Singapore','Kenya',
     'London','Auckland','Wellington','Toronto','Dubai'].map(name => [name, new RegExp('\\b'+name+'\\b','i')])
];
function placeMatch(value, settings) {
 for (const [name,re] of places) {
  const match = re.exec(value);
  if (match) return {name, match};
 }
 for (const name of Object.keys(settings.locations || {})) {
  const index = value.toLowerCase().indexOf(name.toLowerCase());
  if (index >= 0 && !/[\p{L}\p{N}]/u.test(value[index-1] || '') &&
      !/[\p{L}\p{N}]/u.test(value[index+name.length] || '')) return {name, match:{index,0:value.slice(index,index+name.length)}};
 }
 return null;
}
const trimField = value => value.replace(/^[\s,.:;|()\-–—]+|[\s,.:;|()\-–—]+$/g, '');
const withoutGreeting = value => value.replace(/^(?:(?:jay|jai|jayshree)\s+(?:(?:shree|shri|three)\s+)?swaminarayan|swaminarayan)[\s,.!🙏\uFE0F]*/i, '').trim();
const countPattern = /(?<![\d/.+])(?:\d{1,3}(?:,\d{3})+|\d+)(?![\d/.])/g;
const negativeOrDecimal = /^-\d|\(-\d|\d\.\d|\d,\d{1,2}(?!\d)/;
const splitWarning='This total covers several people. Enter one confirmed count per person.';
const multipleNames=/\p{L}\s+(?:and|&|\/|\+)\s+\p{L}/iu;
const summaryPrefix=/^(?:(?:grand|family|combined)\s+)?(?:total|subtotal)(?:\s+(?:count|jaap(?:\s+count)?|chants?|repetitions?))?\b/i;
function familySubtotal(line,settings) {
 const suffixTotal=line.match(/^(\d[\d,]*)\s+(?:[-=–—]\s*)?(?:total|subtotal)$/i);
 const details=summaryPrefix.test(line) ? line.replace(summaryPrefix,'') : suffixTotal?.[1];
 if(!details || /^\s*[:=]\s*-\d/.test(details))return null;
 const rest=trimField(details);
 if(negativeOrDecimal.test(rest))return null;
 const amount=[...rest.matchAll(countPattern)];
 if(amount.length!==1 || amount[0].index!==0)return null;
 const count=Number(amount[0][0].replace(/,/g,''));
 if(!Number.isSafeInteger(count)||count<1)return null;
 const suffix=trimField(rest.slice(amount[0][0].length));
 const unit=/^(?:malas?|માળા|માલા)$/i.test(suffix) ? 'mala' : 'count';
 let location='';
 if(suffix&&unit==='count'&&!/^(?:jaap|chants?|repetitions?)$/i.test(suffix)){
  const place=placeMatch(suffix,settings);
  if(place?.match[0].toLowerCase()!==suffix.toLowerCase())return null;
  location=place.name;
 }
 return {count,unit,location};
}
function senderLocation(sender) {
 const phone=canonical(sender).match(/(?:^|[\s(])\+91[\s().-]*((?:\d[\s().-]*){10})$/);
 return phone ? 'India' : '';
}
const relationshipWords='mother|father|mum|mom|dad|son|daughter|child|wife|husband|grandmother|grandfather';
const inlineRelationship=new RegExp('\\s+(?=(?:my\\s+)?(?:'+relationshipWords+')\\b)','i');
function submissionLines(body){
 const lines=body.split(/[\n;]+/).map(line=>withoutGreeting(canonical(line))).filter(Boolean);
 return lines.flatMap(line=>{
  const amounts=[...line.matchAll(countPattern)];
  if(amounts.length<2)return [line];
  const firstEnd=amounts[0].index+amounts[0][0].length;
  const between=line.slice(firstEnd,amounts[1].index);
  const boundary=between.search(new RegExp('[,–—-]?'+inlineRelationship.source,'i'));
  if(boundary<0 || !/^\d[\d,]*(?:\s+(?:jaap|chants?|repetitions?))?$/i.test(line.slice(0,firstEnd+boundary)))return [line];
  const end=firstEnd+boundary;
  return [line.slice(0,end),...line.slice(end).trim().split(new RegExp('(?<=\\d)[,–—-]?'+inlineRelationship.source,'i'))];
 });
}
function familyParts(line, settings, sender, group) {
 if (negativeOrDecimal.test(line)) return null;
 const numbers = [...line.matchAll(countPattern)];
 if (numbers.length !== 1) return null;
 const number = numbers[0];
 const count = Number(number[0].replace(/,/g,''));
 if (!Number.isSafeInteger(count) || count < 1) return null;
 let before = trimField(line.slice(0, number.index));
 let after = trimField(line.slice(number.index + number[0].length));
 const flags = /<|>|\b(?:total|target|grand|extra|as of|through|between|until|after|till|yesterday|today|tomorrow|week|from onward|correct|correction|corrected|replace|updated|message)\b/i;
 if (flags.test(before) || flags.test(after)) return null;
 const unit = /\bmalas?\b|માળા|માલા/i.test(line) ? 'mala' : 'count';
 after = trimField(after.replace(/\b(?:malas?|jaap|chants?|repetitions?)\b|માળા|માલા/gi, ''));
 let placeBefore = placeMatch(before, settings);
 const placeAfter = placeMatch(after, settings);
 if (placeAfter && placeAfter.name !== 'Adelaide' && /^(?:ade|adl)$/i.test(before)) placeBefore = null;
 if (placeBefore && placeAfter && placeBefore.name !== placeAfter.name) return null;
 const place = placeBefore || placeAfter;
 if (placeBefore) before = trimField(before.replace(placeBefore.match[0], ''));
 if (placeAfter) after = trimField(after.replace(placeAfter.match[0], ''));
 if (place?.name === 'Baladia') after = trimField(after.replace(/\bBharat\b/i, ''));
 let location = place?.name || '';
 const rawBefore = line.slice(0, number.index);
 const rawAfter = line.slice(number.index + number[0].length);
 if (!place && before && after && /^\s*[-–—]/.test(rawAfter) && /^[\p{L}][\p{L}\p{M}'’ .-]{0,49}$/u.test(after)) {
  location = after;
  after = '';
 }
 if (before && after) return null;
 if (!place && !location && before && rawBefore.trimEnd().endsWith(':')) return null;
 // An unknown dash-delimited suffix is normally a place. Preserve the existing place parser.
 const relationship = /^(?:mother|father|mum|mom|dad|son|daughter|child|wife|husband|grandmother|grandfather)$/i;
 if (after && !place && !/\(/.test(rawAfter) &&
     !relationship.test(after) && !settings.family?.[familyKey(sender,after,group)]) return null;
 const label = trimField((before || after).replace(/^(?:on behalf of|for|my)\s+/i, ''));
 if (label && !/^[\p{L}][\p{L}\p{M}'’ .-]{0,49}$/u.test(label)) return null;
 if (after && /\b(?:bhai|please|thanks|good|done)\b/i.test(label)) return null;
 return {count, unit, label, location};
}
function extractRows(message, settings) {
 const base = extractRow(message);
 if (!base) return [];
 const lines = submissionLines(message.body);
 let sharedLocation = '';
 if (lines.some(line => /^\d{1,2}[\/.-]\d{1,2}(?:[\/.-]\d{2,4})?$/.test(line))) {
  base.status = 'pending';
  base.warnings.push('A date was written in this message. Confirm the reporting day.');
  return [base];
 }
 const last = lines.at(-1);
 if (lines.length > 1 && last && !/\d/.test(last)) {
  const place = placeMatch(last, settings);
  if (place && place.match[0].toLowerCase() === last.toLowerCase()) {
   sharedLocation = place.name;
   lines.pop();
  }
 }
 if (lines.some(line => negativeOrDecimal.test(line))) {
  base.count = null;
  base.status = 'pending';
  base.warnings.push('Confirm the positive whole-number count.');
  return [base];
 }
 const suppliedTotal=lines.length>1 ? familySubtotal(lines.at(-1),settings) : null;
 if(suppliedTotal)lines.pop();
 const parts=lines.map(line=>familyParts(line,settings,message.sender,message.group));
 const unclear=!parts.length||parts.some(part=>!part);
 const sharedLabel=/^(?:parents|children|kids|family|both(?: of them)?)$/i;
 const defaultLocation=senderLocation(message.sender);
 const only=parts.length===1&&!suppliedTotal ? parts[0] : null;
 if(only?.unit==='count' && /^family$/i.test(only.label) &&
    (only.location||sharedLocation||defaultLocation) &&
    base.warnings.every(warning=>warning==='Location is missing.')){
  return [{...base,sourceId:message.id,alias:'Family',person:message.sender+' Family',
   count:only.count,location:only.location||sharedLocation||defaultLocation,
   status:'included',warnings:[]}];
 }
 const combinedLine=parts.some(part=>part&&(multipleNames.test(part.label)||sharedLabel.test(part.label))) || lines.some(line=>{
  const count=line.match(countPattern);
  const prefix=count ? line.slice(0,line.indexOf(count[0])) : line;
  const comments=count ? line.slice(line.indexOf(count[0])+count[0].length).matchAll(/\(([^)]+)\)/g) : [];
  return multipleNames.test(prefix) || Array.from(comments,match=>match[1]).some(name=>multipleNames.test(name));
 });
 const statedCombined=/^(?:(?:grand|family|combined)\s+)?(?:total|subtotal)\s+(?:for|of)\b/i;
 if(combinedLine || (unclear && suppliedTotal) || lines.some(line=>statedCombined.test(line))){
  const count=suppliedTotal?.count ?? base.count;
  return [{...base,count,status:'pending',splitRequired:true,warnings:[...base.warnings,splitWarning]}];
 }
 if(unclear)return [base];
 if(!sharedLocation && suppliedTotal?.location && parts.every(part=>!part.location||part.location===suppliedTotal.location)){
  sharedLocation=suppliedTotal.location;
 }
 const hasNames=parts.some(part=>part.label);
 const listedCount=parts.reduce((sum,part)=>sum+part.count,0);
 const totalWarning=suppliedTotal && (suppliedTotal.count!==listedCount||parts.some(part=>part.unit!==suppliedTotal.unit)) ?
  'The listed counts do not match the stated total. Confirm each person’s count.' : '';
 if (parts.length > 1 && !hasNames && parts.filter(part => !part.label).length > 1) return [base];
 if (parts.length === 1 && !hasNames && !parts[0].location && !sharedLocation && !defaultLocation) return [base];
 const occurrences = new Map();
 return parts.map(part => {
  const alias = /^(?:me|mine|myself|self)$/i.test(part.label) ? '' : part.label;
  const profile = alias ? settings.family?.[familyKey(message.sender,alias,message.group)] : null;
  const label = alias ? alias[0].toUpperCase() + alias.slice(1) : '';
  const person = profile?.person || label || message.sender;
  const location = canonicalLocation(part.location || sharedLocation || profile?.location || defaultLocation);
  const aliasKey = personKey(alias);
  const ordinal = occurrences.get(aliasKey) || 0;
  occurrences.set(aliasKey, ordinal + 1);
  const id = !alias && !ordinal ? message.id : message.id+'|family|'+aliasKey+'|'+ordinal;
  const warnings = [];
  if (part.unit === 'mala') warnings.push('Reported in malas. Confirm conversion before including.');
  if (totalWarning) warnings.push(totalWarning);
  if (base.warnings.includes('Check the reporting day, person, or correction.')) warnings.push('Check the reporting day, person, or correction.');
  const needsCountReview = !!warnings.length || (!location && !hasNames);
  if (!location) warnings.push('Location is missing.');
  return {...message,id,sourceId:message.id,alias,person,location,count:part.count,
   unit:part.unit,status:needsCountReview?'pending':'included',warnings,reviewed:false,note:''};
 });
}
function canSplitFamily(state,row) {
 const sourceId=row.sourceId||row.id;
 return state.rows.includes(row) && !state.rows.some(candidate=>candidate!==row&&(candidate.sourceId||candidate.id)===sourceId);
}
function splitFamilyEntry(state,row,details,exporter='') {
 if(!canSplitFamily(state,row))throw Error('This message already has separate records.');
 if(isExporterPlaceholder(row.sender) && !validExporterName(exporter))throw Error('Enter the exporter’s name before splitting this entry.');
 const sender=isExporterPlaceholder(row.sender) ? canonical(exporter) : row.sender;
 const lines=details.split(/\r?\n/).map(canonical).filter(Boolean);
 if(lines.length<2)throw Error('Enter at least two people on separate lines.');
 const parts=lines.map(line=>familyParts(line,state.settings,sender,row.group));
 if(parts.some((part,index)=>!part||!part.label||!part.location||part.unit!=='count'||multipleNames.test(part.label)||summaryPrefix.test(lines[index]))){
  throw Error('Enter one person’s name, count and location per line.');
 }
 const total=parts.reduce((sum,part)=>sum+part.count,0);
 if(!Number.isSafeInteger(total))throw Error('The combined count is too large.');
 if(row.unit==='mala')throw Error('Confirm the chant counts from the malas before recording a family split.');
 if(row.count!==null && row.count!==total)throw Error('The individual counts must add up to the recorded amount. Correct that amount first if needed.');
 if(isExporterPlaceholder(row.sender))nameReviewedExporter(state,row,sender);
 const messageId=row.sourceId||row.id,occurrences=new Map();
 const entries=parts.map(part=>{
  const name=part.label[0].toUpperCase()+part.label.slice(1);
  const key=personKey(name),ordinal=occurrences.get(key)||0;
  occurrences.set(key,ordinal+1);
  return {...row,id:messageId+'|family|'+key+'|'+ordinal,sourceId:messageId,person:name,alias:part.label,
   location:canonicalLocation(part.location),count:part.count,unit:'count',status:'included',
   warnings:[],reviewed:true,splitRequired:false};
 });
 const position=state.rows.indexOf(row);
 if(position<0)throw Error('This record is no longer available.');
 state.rows.splice(position,1,...entries);
 for(const entry of entries)rememberFamily(state.settings,entry);
 invalidateWeeks(state);
}
function rememberFamily(settings, row) {
 if (!row.alias || !row.person || !row.location || isExporterPlaceholder(row.sender) || row.status!=='included') return;
 settings.family = {...settings.family,[familyKey(row.sender,row.alias,row.group)]:{person:row.person,location:row.location}};
}
const oldSameDayWarnings=new Set([
 'Several submissions from this sender on the same day.',
 'Several submissions for this participant on the same day.'
]);
function clearSameDayReview(row) {
 if(!row.warnings.some(warning=>oldSameDayWarnings.has(warning)))return;
 row.warnings=row.warnings.filter(warning=>!oldSameDayWarnings.has(warning));
 if(row.status!=='pending'||row.reviewed||row.warnings.length)return;
 if(isExporterPlaceholder(row.sender)){
  row.warnings.push(exporterWarning);
  return;
 }
 if(row.unit==='count'&&Number.isSafeInteger(row.count)&&row.count>0)row.status='included';
}
function resolveClearPendingSubmissions(state){
 const bySource=new Map();
 for(const row of state.rows){
  const key=personKey(row.sourceId||row.id);
  if(!bySource.has(key))bySource.set(key,[]);
  bySource.get(key).push(row);
 }
 const warningsEligible=new Set([splitWarning,'Location is missing.',
  'Several numbers or dates. Enter the confirmed count manually.']);
 const reservedIds=new Set(state.rows.map(row=>row.id));
 state.rows=state.rows.flatMap(row=>{
  if(row.status!=='pending'||row.reviewed||row.note||isExporterPlaceholder(row.sender)||
     lockedDate(state,row.date)||row.date<state.settings.startDate||!row.warnings.length||
     row.warnings.some(warning=>!warningsEligible.has(warning)))return [row];
  const sourceId=row.sourceId||row.id;
  if(bySource.get(personKey(sourceId)).length!==1)return [row];
  const message={id:sourceId,date:row.date,time:row.time,sender:row.sender,body:row.body,
   line:row.line,fingerprint:row.fingerprint,...(row.group?{group:row.group}:{}),...(row.selfSourceId?{selfSourceId:row.selfSourceId}:{})};
  const parsed=extractRows(message,state.settings);
  const safe=parsed.length>1 || parsed[0]?.alias==='Family' ||
   (senderLocation(row.sender)&&parsed[0]?.count===row.count&&parsed[0]?.location);
  if(!safe||parsed.some(entry=>entry.status!=='included'||(entry.id!==row.id&&reservedIds.has(entry.id))))return [row];
  for(const entry of parsed)reservedIds.add(entry.id);
  return parsed;
 });
}
function importChat(state,input,fileName,options={}) {
 const group=options.group ?? 'original';
 if (group!=='original' && group!=='ladies') throw Error('Choose which WhatsApp group this export came from.');
 const exporter=canonical(options.exporter);
 if (exporter && !validExporterName(exporter)) throw Error('Enter the exporter’s name or leave it blank for review.');
 const fileHash=options.fileHash;
 if(fileHash!==undefined&&!/^[a-f0-9]{64}$/.test(fileHash))throw Error('Invalid chat file fingerprint.');
 const importedFile=fileHash?state.importFiles?.[fileHash]:null;
 const namingPreviousImport=!!importedFile && importedFile.group===group && !!exporter && !importedFile.named;
 if(importedFile&&!namingPreviousImport)return {state,result:{alreadyImported:true}};
 const parsed=parseChat(input,state.settings.dateFormat);
 const messages=prepareMessages(parsed.messages,group,exporter);
 const map=new Map(state.rows.map(r=>[r.id,JSON.parse(JSON.stringify(r))]));
 const byMessage=new Map(), bySelfSource=new Map();
 const isLocked=date=>lockedDate(state,date);
 for (const row of map.values()) {
  if(!isLocked(row.date))clearSameDayReview(row);
  const id=personKey(row.sourceId || row.id);
  if (!byMessage.has(id)) byMessage.set(id,[]);
  byMessage.get(id).push(row);
  if (row.selfSourceId) {
   const selfId=personKey(row.selfSourceId);
   if (!bySelfSource.has(selfId)) bySelfSource.set(selfId,new Set());
   bySelfSource.get(selfId).add(id);
  }
 }
 let added=0,updated=0,duplicate=0,beforeStart=0,ignored=0,protectedMessages=0;
 const latest = new Map();
 for (const message of messages) {
  if (message.date < state.settings.startDate) { beforeStart++; continue; }
  const sourceKey=personKey(message.id);
  const selfKey=personKey(message.selfSourceId);
  const senderDay=JSON.stringify([group,message.date,personKey(message.sender)]);
  let previous=byMessage.get(sourceKey) || [];
  const identical=rows=>rows.length>0&&rows.every(row=>row.fingerprint===message.fingerprint);
  if(isLocked(message.date)||previous.some(row=>isLocked(row.date))){
   if(identical(previous))duplicate+=previous.length;
   else protectedMessages++;
   continue;
  }
  if(previous.some(row=>row.reviewed||row.status==='excluded')&&!identical(previous)){
   protectedMessages++;
   continue;
  }
  let resolveExisting=false;
  if (message.selfSourceId) {
   const possibleSources=new Set([selfKey,...(bySelfSource.get(selfKey) || [])]);
   const matches=Array.from(possibleSources, id=>byMessage.get(id))
    .filter(rows=>rows?.length && rows.every(row=>row.fingerprint===message.fingerprint));
   const provisional=matches.filter(rows=>rows.every(row=>isExporterPlaceholder(row.sender)&&!isLocked(row.date)));
   if (exporter && provisional.length===1) {
    const unresolved=provisional[0];
    if (!previous.length) {
     previous=unresolved;
     resolveExisting=true;
    } else if (previous.every(row=>row.fingerprint===message.fingerprint) &&
               unresolved.every(row=>row.status==='pending' && !row.reviewed && row.warnings.includes(exporterWarning))) {
     for (const row of unresolved) map.delete(row.id);
     byMessage.delete(personKey(unresolved[0].sourceId || unresolved[0].id));
    }
   }
   if (!exporter && !previous.length && matches.length===1) previous=matches[0];
   if(previous.some(row=>isLocked(row.date))){duplicate+=previous.length;continue;}
  }
  if (previous.length && previous.every(row=>row.fingerprint===message.fingerprint)) {
   const legacy=previous.length===1 ? previous[0] : null;
   if(!resolveExisting && legacy?.status==='pending' && !legacy.reviewed && !legacy.note &&
      !isExporterPlaceholder(message.sender) &&
      legacy.warnings.includes('Several numbers or dates. Enter the confirmed count manually.') &&
      legacy.warnings.every(warning=>warning==='Several numbers or dates. Enter the confirmed count manually.'||warning==='Location is missing.') &&
      message.body.split('\n').some(line=>familySubtotal(canonical(line),state.settings))){
    const refreshed=extractRows(message,state.settings);
    if(refreshed.length>1 && refreshed.every(row=>row.status==='included')){
     map.delete(legacy.id);
     for(const row of refreshed)map.set(row.id,row);
     latest.set(senderDay,refreshed);
     updated++;
     added+=refreshed.length-1;
     continue;
    }
   }
   if (resolveExisting) {
    for (const row of previous) {
     attributeExporter(row,exporter,message.id,message.selfSourceId);
     updated++;
    }
   } else {
    duplicate+=previous.length;
    if (exporter && message.selfSourceId) for (const row of previous) row.selfSourceId ||= message.selfSourceId;
   }
   latest.set(senderDay,previous);
   continue;
  }
  if(namingPreviousImport)continue;
  const rows=extractRows(message,state.settings);
  if (isExporterPlaceholder(message.sender)) for (const row of rows) {
   row.sourceId=message.id;
   row.status='pending';
   row.warnings.push(exporterWarning);
  }
  if (!rows.length) {
   ignored++;
   const body = withoutGreeting(canonical(message.body));
   const place = placeMatch(body,state.settings);
   const prior = latest.get(senderDay);
   const row = prior?.length === 1 ? prior[0] : null;
   if (place && place.match[0].toLowerCase()===body.toLowerCase() && row && !isLocked(row.date) && !row.location && !row.reviewed && row.status!=='excluded') {
    row.location=place.name;
    row.warnings=row.warnings.filter(w=>w!=='Location is missing.');
    row.status=row.warnings.length?'pending':'included';
    row.note='Location supplied in a later message on the same day.';
   }
  }
  const changed = previous.length > 0;
  const oldIds=new Map(previous.map(row=>{
   const suffix=row.id.match(/\|family\|[^|]*\|\d+$/)?.[0] || '';
   return [personKey(suffix),row.id];
  }));
  for (const row of rows) {
   const suffix=personKey(row.id.slice(message.id.length));
   if (oldIds.has(suffix)) {
    row.id=oldIds.get(suffix);
    row.sourceId=message.id;
   }
  }
  const nextIds = new Set(rows.map(r=>r.id));
  for (const row of previous) {
   if (nextIds.has(row.id)) continue;
   map.set(row.id,{...row,body:message.body,fingerprint:message.fingerprint,status:'pending',reviewed:false,
    warnings:['Previously imported count was deleted or changed. Exclude it or enter a verified count.']});
   updated++;
  }
  for (const row of rows) {
   if (changed) {
    row.status='pending';
    row.warnings.push('Message changed since the last import.');
   }
   if (map.has(row.id)) updated++;
   else added++;
   map.set(row.id,row);
  }
  if (rows.length) latest.set(senderDay,rows);
  else if (changed) latest.delete(senderDay);
 }
 const rows=[...map.values()].sort((a,b)=>a.date.localeCompare(b.date)||a.line-b.line);
 const result={added,updated,duplicate,beforeStart,ignored,protectedMessages,group,format:parsed.format,name:fileName||'Chat export',at:new Date().toISOString()};
 const next={...state,rows,weeks:JSON.parse(JSON.stringify(state.weeks)),imports:[...state.imports,result].slice(-30)};
 if(fileHash)next.importFiles={...state.importFiles,[fileHash]:{group,named:!!exporter}};
 invalidateWeeks(next);
 return {state:next,result};
}
function resetCounts(state, startDate) {
 if (!validDate(startDate)) throw Error('Choose a valid go-live date.');
 const reset={...state,settings:{...state.settings,startDate,openingBalance:0},rows:[],weeks:{},imports:[],importFiles:{}};
 delete reset.legacyWeeks;
 return reset;
}
const included=rows=>rows.filter(r=>r.status==='included'&&r.unit==='count'&&Number.isSafeInteger(r.count)&&r.count>0);
const rowsForWeek=(s,w)=>s.rows.filter(r=>r.date>=s.settings.startDate&&weekOf(r.date,s)===w);
const sum=rows=>included(rows).reduce((a,r)=>a+r.count,0);
const signature=rows=>JSON.stringify(rows.map(r=>[r.id,r.date,r.person,r.location,r.status,r.unit,r.count,r.fingerprint]).sort((a,b)=>a[0].localeCompare(b[0])));
function regroupLegacyWeeks(state){
 const legacy=Object.entries(state.weeks).filter(([start])=>utcDay(start)===1);
 if(!legacy.length)return false;
 const active=state.rows.filter(row=>row.date>=state.settings.startDate);
 const covered=new Map();
 state.legacyWeeks={...state.legacyWeeks};
 for(const [start,saved] of legacy){
  const end=legacyWeekEnd(start,saved);
  const rows=active.filter(row=>row.date>=start&&row.date<=end);
  const stale=!!saved.stale||saved.signature!==signature(rows)||saved.total!==sum(rows);
  state.legacyWeeks[start]={...saved,stale};
  delete state.weeks[start];
  if(stale)continue;
  for(let date=start;date<=end;date=shift(date,1))covered.set(date,saved);
 }
 for(const week of new Set(active.map(row=>weekOf(row.date)))){
  if(state.weeks[week])continue;
  const end=weekEnd(week),first=week<state.settings.startDate?state.settings.startDate:week;
  const sources=[];
  for(let date=first;date<=end;date=shift(date,1))sources.push(covered.get(date));
  if(sources.some(source=>!source))continue;
  const rows=rowsForWeek(state,week);
  if(rows.some(row=>row.status==='pending'))continue;
  const finalisedAt=sources.map(source=>source.finalisedAt).filter(Boolean).sort().pop();
  state.weeks[week]={end,total:sum(rows),signature:signature(rows),finalisedAt,stale:false};
 }
 return true;
}
function invalidateWeeks(s){for(const[w,saved]of Object.entries(s.weeks))if(saved.signature!==signature(rowsForWeek(s,w))||saved.total!==sum(rowsForWeek(s,w)))saved.stale=true;}
function finalise(s,w){const rows=rowsForWeek(s,w);if(!rows.length)throw Error('Import counts for this week first.');if(rows.some(r=>r.status==='pending'))throw Error('Review every flagged entry for this week before finalising.');if(summary(s,w).unfinished)throw Error('Finalise earlier reporting weeks first.');s.weeks[w]={end:weekEnd(w,s),total:sum(rows),signature:signature(rows),finalisedAt:new Date().toISOString(),stale:false};}
function summary(s,w){
 const rows=rowsForWeek(s,w),weekly=sum(rows);
 const earlier=s.rows.filter(row=>row.date>=s.settings.startDate&&row.date<w);
 const earlierWeeks=new Set(earlier.map(row=>weekOf(row.date)));
 const unfinished=[...earlierWeeks].filter(key=>!s.weeks[key]||s.weeks[key].stale).length;
 const previous=s.settings.openingBalance+sum(earlier);
 const saved=s.weeks[w],final=!!saved&&!saved.stale,locations=Object.create(null);
 for(const r of included(rows)){
  const city=canonicalLocation(r.location)||'Unspecified';
  locations[city]=(locations[city]||0)+r.count;
 }
 const confirmed=s.settings.openingBalance+Object.entries(s.weeks).filter(([key,v])=>key<=w&&!v.stale&&rowsForWeek(s,key).length).reduce((n,[,v])=>n+v.total,0);
 return{rows,weekly,previous,overall:previous+weekly,confirmed,pending:rows.filter(r=>r.status==='pending').length,included:included(rows).length,locations,final,stale:!!saved?.stale,unfinished};
}
function defaultBranding(){return{header:[{id:'event',asset:'builtin:header',name:'Mahamantra Shibir',width:322,theme:'all',enabled:true}],footer:[{id:'temple-dark',asset:'builtin:footer-dark',name:'Adelaide · white lettering',width:190,theme:'night',enabled:true},{id:'temple-light',asset:'builtin:footer-light',name:'Adelaide · blue lettering',width:190,theme:'saffron',enabled:true}]};}
function validateBranding(b){
 if(!b||typeof b!=='object'||!Array.isArray(b.header)||!Array.isArray(b.footer)||b.header.length>4||b.footer.length>4)throw Error('Logo settings must contain up to four header and four footer logos.');
 const ids=new Set();
 for(const item of [...b.header,...b.footer]){
  if(!item||typeof item.id!=='string'||!item.id||item.id.length>90||ids.has(item.id)||typeof item.name!=='string'||!item.name.trim()||item.name.length>120||typeof item.asset!=='string'||!(/^(builtin:(header|footer-dark|footer-light)|asset-[a-zA-Z0-9-]+)$/.test(item.asset))||!Number.isFinite(item.width)||item.width<40||item.width>600||!['all','night','saffron'].includes(item.theme)||typeof item.enabled!=='boolean')throw Error('The backup contains invalid logo settings.');
  ids.add(item.id);
 }
 return b;
}
function layoutLogos(items,area,gap=16,align='center'){
 if(!items.length)return[];
 const dimensions=items.map(item=>{const b=item.bounds||{x:0,y:0,width:item.image.naturalWidth,height:item.image.naturalHeight};return{...item,bounds:b,w:item.width,h:item.width*b.height/b.width};});
 const total=dimensions.reduce((n,i)=>n+i.w,0)+gap*(dimensions.length-1),maxHeight=Math.max(...dimensions.map(i=>i.h)),scale=Math.min(1,area.width/total,area.height/maxHeight),drawWidth=total*scale;
 let x=area.x+(align==='right'?area.width-drawWidth:align==='left'?0:(area.width-drawWidth)/2);
 return dimensions.map(i=>{const r={...i,x,y:area.y+(area.height-i.h*scale)/2,width:i.w*scale,height:i.h*scale};x+=i.w*scale+gap*scale;return r;});
}

function fresh(){return{version:1,settings:{startDate:START,dateFormat:'auto',openingBalance:0,title:'Samuh Mantra Jaap',subtitle:'Celebrating 20 Years of Adelaide Satsang',occasion:'Swaminarayan Mahamantra Shibir',footer:'Jay Swaminarayan',theme:'anniversary',designVersion:1,backgroundEnabled:true,backgroundOpacity:.18,watermarkSource:'pattern',mapBasis:'overall',posterMapLayout:'callouts',showLocationNames:true,glowTarget:100000,locations:{},posterLabels:{},goal:5000000,exportWidth:7680,branding:defaultBranding()},rows:[],weeks:{},imports:[]};}
function validateSavedWeek(start,saved,legacyOnly=false){
 if(!validDate(start)||!saved||!Number.isSafeInteger(saved.total)||saved.total<0||typeof saved.signature!=='string')throw Error('The backup contains an invalid weekly record.');
 const first=utcDay(start),end=saved.end;
 const legacy=first===1&&(end===undefined||end===shift(start,4)||end===shift(start,6));
 const saturday=first===6&&(end===undefined||end===weekEnd(start));
 if(!legacy&&(!saturday||legacyOnly))throw Error('The backup contains an invalid weekly record.');
}
function validateBackup(d){if(d?.settings?.theme!==undefined&&!['anniversary','night','saffron'].includes(d.settings.theme))throw Error('Unknown poster theme.');if(d?.settings?.backgroundEnabled!==undefined&&typeof d.settings.backgroundEnabled!=='boolean')throw Error('Invalid background visibility.');if(d?.settings?.backgroundOpacity!==undefined&&(!Number.isFinite(d.settings.backgroundOpacity)||d.settings.backgroundOpacity<0||d.settings.backgroundOpacity>.4))throw Error('Invalid background strength.');if(d?.settings?.watermarkSource!==undefined&&!['pattern','mahamantra'].includes(d.settings.watermarkSource))throw Error('Invalid map watermark artwork.');if(d?.settings?.exportWidth!==undefined&&![3840,5760,7680].includes(d.settings.exportWidth))throw Error('Invalid poster export resolution.');if(d?.settings?.branding!==undefined)validateBranding(d.settings.branding);if(!d||d.version!==1||!Array.isArray(d.rows)||!d.settings||!validDate(d.settings.startDate)||!['auto','mdy','dmy'].includes(d.settings.dateFormat)||!Number.isSafeInteger(d.settings.openingBalance)||d.settings.openingBalance<0||!d.weeks||typeof d.weeks!=='object'||Array.isArray(d.weeks)||!Array.isArray(d.imports))throw Error('This is not a valid Samuh Jaap backup.');if(d.settings.posterMapLayout!==undefined&&!['callouts','list-left','list-right'].includes(d.settings.posterMapLayout))throw Error('Invalid poster map layout.');if(d.settings.showLocationNames!==undefined&&typeof d.settings.showLocationNames!=='boolean')throw Error('Invalid location name visibility.');if(d.settings.posterLabels!==undefined){
 const positions=d.settings.posterLabels;
 if(!positions||typeof positions!=='object'||Array.isArray(positions)||Object.values(positions).some(p=>!p||!Number.isFinite(p.x)||p.x<0||p.x>1920||!Number.isFinite(p.y)||p.y<0||p.y>1080))throw Error('Invalid poster label positions.');
}
if(d.importFiles!==undefined&&(!d.importFiles||typeof d.importFiles!=='object'||Array.isArray(d.importFiles)||
 Object.entries(d.importFiles).some(([hash,item])=>!/^[a-f0-9]{64}$/.test(hash)||!item||!['original','ladies'].includes(item.group)||typeof item.named!=='boolean'))){
 throw Error('Invalid WhatsApp import history.');
}
if(d.settings.family!==undefined){
 const family=d.settings.family;
 if(!family||typeof family!=='object'||Array.isArray(family)||Object.values(family).some(entry=>!entry||typeof entry.person!=='string'||!entry.person||typeof entry.location!=='string'||!entry.location))throw Error('Invalid saved family details.');
}
const ids=new Set();for(const r of d.rows){if(!r||typeof r.id!=='string'||ids.has(r.id)||(r.splitRequired!==undefined&&typeof r.splitRequired!=='boolean')||(r.group!==undefined&&r.group!=='original'&&r.group!=='ladies')||(r.selfSourceId!==undefined&&typeof r.selfSourceId!=='string')||(r.sourceId!==undefined&&typeof r.sourceId!=='string')||(r.alias!==undefined&&typeof r.alias!=='string')||!validDate(r.date)||typeof r.sender!=='string'||typeof r.person!=='string'||typeof r.location!=='string'||typeof r.body!=='string'||typeof r.fingerprint!=='string'||!Array.isArray(r.warnings)||!r.warnings.every(w=>typeof w==='string')||!['pending','included','excluded'].includes(r.status)||!['count','mala'].includes(r.unit)||(r.count!==null&&(!Number.isSafeInteger(r.count)||r.count<0))||(r.status==='included'&&(r.unit!=='count'||!r.count)))throw Error('The backup contains an invalid count record.');ids.add(r.id);}for(const [k,w] of Object.entries(d.weeks))validateSavedWeek(k,w);
if(d.legacyWeeks!==undefined){
 if(!d.legacyWeeks||typeof d.legacyWeeks!=='object'||Array.isArray(d.legacyWeeks))throw Error('Invalid previous reporting weeks.');
 for(const [k,w] of Object.entries(d.legacyWeeks))validateSavedWeek(k,w,true);
}
if(d.settings.goal!==undefined&&(!Number.isSafeInteger(d.settings.goal)||d.settings.goal<1))throw Error('Invalid shared Jaap target.');if(d.settings.glowTarget!==undefined&&(!Number.isSafeInteger(d.settings.glowTarget)||d.settings.glowTarget<1))throw Error('Invalid map brightness target.');if(d.settings.mapBasis!==undefined&&!['weekly','overall','to-date'].includes(d.settings.mapBasis))throw Error('Invalid map count basis.');if(d.settings.locations!==undefined){if(!d.settings.locations||typeof d.settings.locations!=='object'||Array.isArray(d.settings.locations))throw Error('Invalid map locations.');for(const v of Object.values(d.settings.locations))if(!v||!Number.isFinite(v.lat)||v.lat<-90||v.lat>90||!Number.isFinite(v.lon)||v.lon<-180||v.lon>180||!Number.isFinite(v.hue)||v.hue<0||v.hue>=360)throw Error('Invalid map coordinates or colour.');}const recordState={...d};delete recordState.logoAssets;const out=JSON.parse(JSON.stringify(recordState));out.settings={...fresh().settings,...out.settings};if(d.settings.designVersion===undefined){out.settings.theme='anniversary';out.settings.designVersion=1;}const regrouped=regroupLegacyWeeks(out);if(!regrouped)for(const row of out.rows){if(!lockedDate(out,row.date))clearSameDayReview(row);}resolveClearPendingSubmissions(out);invalidateWeeks(out);return out;}
function csv(rows){const q=v=>{let s=String(v??'');if(/^[=+@\-\t\r]/.test(s))s="'"+s;return'"'+s.replace(/"/g,'""')+'"';};return'\ufeff'+[['Date','Member','Submitted by','WhatsApp group','Location','Count','Unit','Status','Notes','Original message'],...rows.map(r=>[r.date,r.person,r.sender,groupLabel(r.group),canonicalLocation(r.location),r.count,r.unit,r.status,r.note,r.body])].map(r=>r.map(q).join(',')).join('\r\n');}
return{defaultBranding,validateBranding,layoutLogos,START,clean,canonical,canonicalLocation,validDate,shift,weekOf,weekEnd,weekRange,dateLabel,parseChat,importChat,extractRow,rememberFamily,resetCounts,groupLabel,canSplitFamily,splitFamilyEntry,isExporterPlaceholder,validExporterName,nameReviewedExporter,included,sum,rowsForWeek,finalise,summary,invalidateWeeks,fresh,validateBackup,csv};
});
