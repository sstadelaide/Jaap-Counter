(function(root){
'use strict';
const MAX_BYTES=20*1024*1024,DB='samuh-jaap-logo-files',STORE='files';
const escape=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const active=(item,theme)=>item.enabled&&(item.theme==='all'||item.theme===(theme==='anniversary'?'saffron':theme));
function blobData(blob){return new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=()=>reject(Error('Could not read the logo image.'));r.readAsDataURL(blob);});}
function imageType(bytes){if(bytes[0]===137&&bytes[1]===80&&bytes[2]===78&&bytes[3]===71&&bytes[4]===13&&bytes[5]===10&&bytes[6]===26&&bytes[7]===10)return'image/png';if(bytes[0]===255&&bytes[1]===216&&bytes[2]===255)return'image/jpeg';if(String.fromCharCode(...bytes.slice(0,4))==='RIFF'&&String.fromCharCode(...bytes.slice(8,12))==='WEBP')return'image/webp';throw Error('Choose a PNG, JPEG or WebP logo. Transparent PNG is recommended.');}
function loadImage(src){return new Promise((resolve,reject)=>{const image=new Image();image.onload=()=>{if(image.naturalWidth>20000||image.naturalHeight>20000||image.naturalWidth*image.naturalHeight>100000000){reject(Error('Choose a logo smaller than 100 megapixels.'));return;}resolve(image);};image.onerror=()=>reject(Error('This image could not be opened. Choose a valid PNG, JPEG or WebP file.'));image.src=src;});}
function visibleBounds(image){const w=image.naturalWidth,h=image.naturalHeight;if(w*h>40000000)return{x:0,y:0,width:w,height:h};const c=document.createElement('canvas');c.width=w;c.height=h;const x=c.getContext('2d',{willReadFrequently:true});x.drawImage(image,0,0);const p=x.getImageData(0,0,w,h).data;let left=w,top=h,right=-1,bottom=-1;for(let y=0;y<h;y++)for(let px=0,at=(y*w)*4+3;px<w;px++,at+=4)if(p[at]){if(px<left)left=px;if(px>right)right=px;if(y<top)top=y;if(y>bottom)bottom=y;}c.width=0;c.height=0;if(right<left)throw Error('The uploaded image is completely transparent. Choose a visible logo.');return{x:left,y:top,width:right-left+1,height:bottom-top+1};}
class Manager{
 constructor(options){this.options=options;this.cache=new Map();this.dbPromise=null;this.errors=new Set();this.uploadTarget=null;this.busy=false;this.memory=new Map();}
 branding(){return this.options.getState().settings.branding||root.Jaap.defaultBranding();}
 builtin(id){const a=root.JaapLogo;if(id==='builtin:map-background')return{src:a.mapBackground.dataUri,width:a.mapBackground.width,height:a.mapBackground.height};if(id==='builtin:header')return{src:a.dataUri,width:a.width,height:a.height,bounds:a.bounds};if(id==='builtin:footer-dark')return{src:a.footer.dataUri,width:a.footer.width,height:a.footer.height};if(id==='builtin:footer-light')return{src:a.footerLight.dataUri,width:a.footerLight.width,height:a.footerLight.height};return null;}
 database(){
  if(!this.dbPromise)this.dbPromise=new Promise((resolve,reject)=>{if(!root.indexedDB){reject(Error('This browser cannot store uploaded logos. Open the local app in a regular browser window.'));return;}const request=indexedDB.open(DB,1);request.onupgradeneeded=()=>{if(!request.result.objectStoreNames.contains(STORE))request.result.createObjectStore(STORE,{keyPath:'id'});};request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(Error('Logo storage is unavailable in this browser. Use a regular browser window and keep a backup.'));request.onblocked=()=>reject(Error('Close other copies of this page and try the logo upload again.'));});
  return this.dbPromise;
 }
 async getRecord(id){if(this.options.volatile)return this.memory.get(id);const db=await this.database();return new Promise((resolve,reject)=>{const tx=db.transaction(STORE,'readonly'),r=tx.objectStore(STORE).get(id);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(Error('The saved logo could not be read.'));});}
 async putRecords(records){if(!records.length)return;if(this.options.volatile){for(const record of records)this.memory.set(record.id,record);return;}const db=await this.database();await new Promise((resolve,reject)=>{const tx=db.transaction(STORE,'readwrite');for(const r of records)tx.objectStore(STORE).put(r);tx.oncomplete=resolve;tx.onerror=()=>reject(Error('The logo could not be saved. Browser storage may be full.'));tx.onabort=()=>reject(Error('The logo upload was not saved.'));});}
 async ensure(id){
  if(this.cache.has(id))return this.cache.get(id).promise;
  const entry={image:null,src:null,bounds:null,error:null,promise:null};this.cache.set(id,entry);
  entry.promise=(async()=>{try{const bundled=this.builtin(id);if(bundled){entry.src=bundled.src;entry.bounds=bundled.bounds;}else{const record=await this.getRecord(id);if(!record)throw Error('A saved logo is missing. Restore a backup or replace that logo in Settings.');entry.src=URL.createObjectURL(record.blob);entry.bounds=record.bounds||null;entry.blobUrl=true;}
   entry.image=await loadImage(entry.src);return entry;
  }catch(e){entry.error=e.message;if(!this.errors.has(id)){this.errors.add(id);this.options.notice(e.message,true);}return entry;}finally{this.options.onReady();}})();
  return entry.promise;
 }
 resolve(zone,theme){
  const entries=this.branding()[zone].filter(item=>active(item,theme)),ready=[];
  for(const item of entries){const cached=this.cache.get(item.asset);if(cached?.image)ready.push({...item,image:cached.image,bounds:cached.bounds});else this.ensure(item.asset);}
  return ready;
 }
 watermark(){const settings=this.options.getState().settings;if(settings.backgroundEnabled===false)return null;const source=settings.watermarkSource||'pattern',id=source==='mahamantra'?'builtin:header':'builtin:map-background',cached=this.cache.get(id);if(cached?.image)return{image:cached.image,bounds:cached.bounds,source};this.ensure(id);return null;}
 ready(theme){const settings=this.options.getState().settings,id=settings.watermarkSource==='mahamantra'?'builtin:header':'builtin:map-background';return['header','footer'].every(zone=>this.branding()[zone].filter(i=>active(i,theme)).every(i=>!!this.cache.get(i.asset)?.image))&&(settings.backgroundEnabled===false||!!this.cache.get(id)?.image);}
 async refresh(){const settings=this.options.getState().settings,backgroundRefs=settings.backgroundEnabled===false?[]:[settings.watermarkSource==='mahamantra'?'builtin:header':'builtin:map-background'];const refs=[...new Set([...this.branding().header,...this.branding().footer].map(i=>i.asset).concat(backgroundRefs))];await Promise.all(refs.map(id=>this.ensure(id)));this.render();this.options.onReady();}
 draw(canvas,theme){
  const x=canvas.getContext('2d');x.save();x.setTransform(canvas.width/1920,0,0,canvas.height/1080,0,0);x.imageSmoothingEnabled=true;x.imageSmoothingQuality='high';
  for(const [zone,area,gap,align]of[['header',{x:76,y:40,width:370,height:192},16,'center'],['footer',{x:1325,y:916,width:520,height:152},18,'right']]){
   for(const item of root.Jaap.layoutLogos(this.resolve(zone,theme),area,gap,align)){const b=item.bounds;x.drawImage(item.image,b.x,b.y,b.width,b.height,item.x,item.y,item.width,item.height);}
  }
  x.restore();
 }
 paintHeader(){
  const host=document.getElementById('header-logos');if(!host)return;
  const theme=this.options.getState().settings.theme,items=this.resolve('header',theme);
  host.innerHTML=root.Jaap.layoutLogos(items.map(i=>({...i,width:i.width/2})),{x:0,y:0,width:280,height:70},9,'left').map((i,index)=>'<svg class="header-logo" style="width:'+i.width+'px;height:'+i.height+'px" viewBox="'+[i.bounds.x,i.bounds.y,i.bounds.width,i.bounds.height].join(' ')+'" role="img" aria-label="'+escape(i.name)+'"><image '+(!index?'id="header-logo-image" ':'')+'href="'+escape(this.cache.get(i.asset).src)+'" width="'+i.image.naturalWidth+'" height="'+i.image.naturalHeight+'"></image></svg>').join('');
 }
 render(){
  for(const zone of['header','footer']){
   const host=document.getElementById('branding-'+zone),items=this.branding()[zone];
   host.innerHTML=items.map((item,index)=>{const entry=this.cache.get(item.asset),src=entry?.src||this.builtin(item.asset)?.src||'';
    return'<article class="logo-card" data-logo-id="'+escape(item.id)+'" data-logo-zone="'+zone+'"><div class="logo-card-top"><div class="logo-thumb">'+(src?'<img src="'+escape(src)+'" alt="'+escape(item.name)+'">':'<span>Loading…</span>')+'</div><div class="logo-fields"><label>Logo name<input data-property="name" maxlength="120" value="'+escape(item.name)+'"></label><div class="logo-options"><label>Width on poster<input data-property="width" type="number" min="40" max="600" step="1" value="'+item.width+'"></label><label>Show on<select data-property="theme"><option value="all"'+(item.theme==='all'?' selected':'')+'>Both themes</option><option value="night"'+(item.theme==='night'?' selected':'')+'>Dark theme</option><option value="saffron"'+(item.theme==='saffron'?' selected':'')+'>Light theme</option></select></label></div></div></div><div class="logo-card-actions"><label class="logo-enabled"><input type="checkbox" data-property="enabled"'+(item.enabled?' checked':'')+'> Show logo</label><div><button type="button" class="button compact secondary" data-logo-action="replace">Replace</button><button type="button" class="button compact secondary" data-logo-action="earlier"'+(!index?' disabled':'')+'>Move earlier</button><button type="button" class="button compact secondary" data-logo-action="later"'+(index===items.length-1?' disabled':'')+'>Move later</button><button type="button" class="button compact secondary" data-logo-action="remove">Remove</button></div></div>'+(entry?.error?'<p class="error">'+escape(entry.error)+'</p>':'')+'</article>';}).join('')||'<p class="muted logo-empty">No '+zone+' logos. Add one whenever you are ready.</p>';
   for(const control of host.querySelectorAll('input,select,button'))control.disabled=control.disabled||this.busy;document.getElementById('add-'+zone+'-logo').disabled=this.busy||items.length>=4;
  }
  this.paintHeader();
 }
 async commit(branding){root.Jaap.validateBranding(branding);if(!this.options.commit(branding))throw Error('Logo settings could not be saved. Download a backup before continuing.');this.render();this.options.onReady();}
 async decodeFile(file){
  if(!file.size||file.size>MAX_BYTES)throw Error('Choose a logo up to 20 MB. The original file is kept unchanged.');
  const bytes=new Uint8Array(await file.arrayBuffer()),type=imageType(bytes),blob=new Blob([bytes],{type}),url=URL.createObjectURL(blob);let image;
  try{image=await loadImage(url);}finally{URL.revokeObjectURL(url);}
  return{id:'asset-'+crypto.randomUUID(),name:file.name.slice(0,120)||'Uploaded logo',type,size:blob.size,width:image.naturalWidth,height:image.naturalHeight,bounds:visibleBounds(image),blob};
 }
 async upload(files,target){
  if(this.busy||!files.length)return;this.busy=true;this.render();
  try{
   const b=JSON.parse(JSON.stringify(this.branding())),available=target.id?1:4-b[target.zone].length;
   if(files.length>available)throw Error('There is room for '+available+' more '+target.zone+' logo(s).');
   const records=[];for(const file of files)records.push(await this.decodeFile(file));await this.putRecords(records);
   if(target.id){const item=b[target.zone].find(i=>i.id===target.id);if(!item)throw Error('The selected logo no longer exists.');item.asset=records[0].id;item.name=records[0].name;}
   else for(const record of records)b[target.zone].push({id:'logo-'+crypto.randomUUID(),asset:record.id,name:record.name,width:target.zone==='header'?170:160,theme:'all',enabled:true});
   await this.commit(b);await this.refresh();this.options.notice(target.id?'Logo replaced.':'Logo added.');
  }catch(e){this.options.notice(e.message,true);}finally{this.busy=false;this.render();}
 }
 bind(){
  const file=document.getElementById('branding-file');
  for(const zone of['header','footer'])document.getElementById('add-'+zone+'-logo').addEventListener('click',()=>{this.uploadTarget={zone};file.multiple=true;file.click();});
  file.addEventListener('change',async()=>{const files=[...file.files],target=this.uploadTarget;file.value='';if(target)await this.upload(files,target);});
  const panel=document.getElementById('branding-panel');
  panel.addEventListener('change',async e=>{const card=e.target.closest('[data-logo-id]'),property=e.target.dataset.property;if(!card||!property)return;const b=JSON.parse(JSON.stringify(this.branding())),item=b[card.dataset.logoZone].find(i=>i.id===card.dataset.logoId);item[property]=property==='enabled'?e.target.checked:property==='width'?Number(e.target.value):e.target.value.trim();try{await this.commit(b);}catch(error){this.options.notice(error.message,true);this.render();}});
  panel.addEventListener('click',async e=>{const button=e.target.closest('[data-logo-action]');if(!button)return;const card=button.closest('[data-logo-id]'),zone=card.dataset.logoZone,id=card.dataset.logoId,action=button.dataset.logoAction;if(action==='replace'){this.uploadTarget={zone,id};file.multiple=false;file.click();return;}const b=JSON.parse(JSON.stringify(this.branding())),index=b[zone].findIndex(i=>i.id===id);if(action==='remove')b[zone].splice(index,1);else{const other=index+(action==='earlier'?-1:1);if(other<0||other>=b[zone].length)return;[b[zone][index],b[zone][other]]=[b[zone][other],b[zone][index]];}try{await this.commit(b);}catch(error){this.options.notice(error.message,true);}});
  document.getElementById('reset-logos').addEventListener('click',async()=>{if(!await this.options.confirm('Restore the supplied logos?','Replace your current header and footer arrangement with the supplied event and temple logos? Your count records will stay as they are.','Restore supplied logos'))return;try{await this.commit(root.Jaap.defaultBranding());await this.refresh();this.options.notice('Supplied logos restored.');}catch(e){this.options.notice(e.message,true);}});
 }
 async exportState(state){
  const result=JSON.parse(JSON.stringify(state));result.logoAssets=[];
  const ids=[...new Set([...this.branding().header,...this.branding().footer].map(i=>i.asset).filter(id=>id.startsWith('asset-')))];
  for(const id of ids){const r=await this.getRecord(id);if(!r)throw Error('A saved logo is missing. Replace it before making a complete backup.');result.logoAssets.push({id:r.id,name:r.name,type:r.type,width:r.width,height:r.height,dataUri:await blobData(r.blob)});}
  return result;
 }
 async prepareRestore(raw,restored){
  const assets=raw.logoAssets??[];if(!Array.isArray(assets)||assets.length>8)throw Error('Invalid logo resources in the backup.');
  const refs=new Set([...restored.settings.branding.header,...restored.settings.branding.footer].map(i=>i.asset).filter(id=>id.startsWith('asset-'))),records=[],ids=new Set();
  for(const a of assets){
   if(!a||typeof a.id!=='string'||!/^asset-[a-zA-Z0-9-]+$/.test(a.id)||ids.has(a.id)||typeof a.name!=='string'||a.name.length>120||typeof a.dataUri!=='string'||a.dataUri.length>Math.ceil(MAX_BYTES*4/3)+100||!/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]*={0,2}$/.test(a.dataUri))throw Error('A logo resource in the backup is invalid.');
   ids.add(a.id);let bytes;try{bytes=Uint8Array.from(atob(a.dataUri.split(',')[1]),c=>c.charCodeAt(0));}catch{throw Error('A logo file in the backup is invalid.');}
   if(!bytes.length||bytes.length>MAX_BYTES)throw Error('A backup logo is larger than 20 MB.');
   const type=imageType(bytes);if(!a.dataUri.startsWith('data:'+type+';base64,'))throw Error('A backup logo has an incorrect file type.');
   const blob=new Blob([bytes],{type}),url=URL.createObjectURL(blob);let image;try{image=await loadImage(url);}finally{URL.revokeObjectURL(url);}
   records.push({id:a.id,name:a.name,type,size:blob.size,width:image.naturalWidth,height:image.naturalHeight,bounds:visibleBounds(image),blob});
  }
  for(const id of refs)if(!ids.has(id))throw Error('This backup is missing an uploaded logo. Use a complete backup created by the app.');
  return records;
 }
 clearUploaded(){this.memory.clear();for(const [id,entry] of this.cache){if(!id.startsWith('asset-'))continue;if(entry.blobUrl)URL.revokeObjectURL(entry.src);this.cache.delete(id);this.errors.delete(id);}}
 async restoreRecords(records){for(const record of records){if(record.bounds)continue;const url=URL.createObjectURL(record.blob);try{record.bounds=visibleBounds(await loadImage(url));}finally{URL.revokeObjectURL(url);}}await this.putRecords(records);for(const r of records){const old=this.cache.get(r.id);if(old?.blobUrl)URL.revokeObjectURL(old.src);this.cache.delete(r.id);this.errors.delete(r.id);}}
}
root.JaapBranding={Manager};
})(globalThis);
