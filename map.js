(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory(require('./core.js'),require('./world-map.js'));else root.JaapMap=factory(root.Jaap,root.WorldMapData);})(globalThis,function(J,world){
'use strict';
const known={
 india:{lat:22,lon:79,hue:20},gandhinagar:{lat:23.215,lon:72.66,hue:260},amreli:{lat:21.6,lon:71.22,hue:90},
 adelaide:{lat:-34.9285,lon:138.6007,hue:151,label:[1325,797]},shanghai:{lat:31.2304,lon:121.4737,hue:43,label:[1580,394]},guangzhou:{lat:23.1291,lon:113.2644,hue:190,label:[1225,510]},maitland:{lat:-32.7333,lon:151.55,hue:275,label:[1625,632]},sydney:{lat:-33.8688,lon:151.2093,hue:12,label:[1610,824]},
 melbourne:{lat:-37.8136,lon:144.9631,hue:325},perth:{lat:-31.9523,lon:115.8613,hue:210},brisbane:{lat:-27.4698,lon:153.0251,hue:80},canberra:{lat:-35.2809,lon:149.13,hue:235},darwin:{lat:-12.4634,lon:130.8456,hue:50},hobart:{lat:-42.8821,lon:147.3272,hue:170},london:{lat:51.5074,lon:-.1278,hue:320},newyork:{lat:40.7128,lon:-74.006,hue:26},toronto:{lat:43.6532,lon:-79.3832,hue:130},auckland:{lat:-36.8509,lon:174.7645,hue:210},wellington:{lat:-41.2866,lon:174.7756,hue:310},singapore:{lat:1.3521,lon:103.8198,hue:110},hongkong:{lat:22.3193,lon:114.1694,hue:220},dubai:{lat:25.2048,lon:55.2708,hue:20},mumbai:{lat:19.076,lon:72.8777,hue:330},ahmedabad:{lat:23.0225,lon:72.5714,hue:65},bhuj:{lat:23.242,lon:69.6669,hue:180},surat:{lat:21.1702,lon:72.8311,hue:250},delhi:{lat:28.6139,lon:77.209,hue:290},nairobi:{lat:-1.2921,lon:36.8219,hue:85},paris:{lat:48.8566,lon:2.3522,hue:195}
};
const key=s=>String(s).toLowerCase().replace(/[^a-z0-9]/g,'').replace(/^ghandinagar$/,'gandhinagar');
const generatedHue=s=>{let n=0;for(const c of String(s))n=(n*31+c.charCodeAt(0))>>>0;return n%360;};
function resolve(name,settings={}){const city=J.canonicalLocation(name),override=settings.locations?.[city],base=known[key(city)]||{hue:generatedHue(city)};return{...base,...override};}
function intensity(count,target=100000){return Math.sqrt(Math.max(0,Math.min(1,count/Math.max(1,target))));}
function project(lon,lat){return{x:95+(lon+180)/360*1730,y:270+(84-lat)/144*600};}
function buildData(state,week){
 const basis=state.settings.mapBasis||'overall',lastDay=J.shift(week,6);
 const rows=basis==='to-date' ?
  state.rows.filter(row=>row.date>=state.settings.startDate && row.date<=lastDay) : J.rowsForWeek(state,week);
 if(basis==='overall')for(const [earlier,saved] of Object.entries(state.weeks)){
  if(earlier<week&&!saved.stale)rows.push(...J.rowsForWeek(state,earlier));
 }
 const totals=new Map();
 let unassigned=0,count=0,latest=null;
 for(const row of J.included(rows)){
  count+=row.count;
  if(!latest || row.date>latest) latest=row.date;
  const city=J.canonicalLocation(row.location);
  if(!city){unassigned+=row.count;continue;}
  totals.set(city,(totals.get(city)||0)+row.count);
 }
 const locations=[...totals].map(([name,total])=>({name,count:total,...resolve(name,state.settings)})).sort((a,b)=>b.count-a.count);
 return {basis,count,latest,unassigned,layout:state.settings.posterMapLayout||'callouts',showLocationNames:state.settings.showLocationNames!==false,
  locations:locations.filter(l=>Number.isFinite(l.lat)&&Number.isFinite(l.lon)),
  unmapped:locations.filter(l=>!Number.isFinite(l.lat)||!Number.isFinite(l.lon)),
  opening:basis==='weekly'?0:state.settings.openingBalance};
}
const mapPanel = {x:64,y:258,w:1792,h:651};
const keyPanel = {x:1096,y:274,w:744,h:619};
const calloutSize = {w:225,h:76};
const keyMapScale = .56;

const clamp = (value,min,max) => Math.min(max,Math.max(min,value));

function overlaps(a,b,gap=0) {
 return a.x<b.x+b.w+gap && a.x+a.w+gap>b.x && a.y<b.y+b.h+gap && a.y+a.h+gap>b.y;
}
function gridPoints(left,top,right,bottom,stepX,stepY) {
 const points=[];
 for(let y=top;y<=bottom;y+=stepY) for(let x=left;x<=right;x+=stepX) points.push({x,y});
 return points;
}
function nearest(points,target,available) {
 let best=null, distance=Infinity;
 for(const point of points) {
  const d=(point.x-target.x)**2+(point.y-target.y)**2;
  if(d<distance && available(point)) {
   best=point;
   distance=d;
  }
 }
 return best;
}
const calloutEdges = {left:78,top:274,right:1842,bottom:893};
function labelRectangle(point,size){
 const {left,top,right,bottom}=calloutEdges;
 return {x:clamp(point.x,left,right-size.w),y:clamp(point.y,top,bottom-size.h),...size};
}
function calloutLayout(plotted,size,positions){
 const {w,h}=size,{left,top,right,bottom}=calloutEdges;
 const offsets=[[35,-h-24],[-w-35,-h-24],[35,30],[-w-35,30],[60,-2*h-38],[-w-55,-2*h-38],[60,h+39],[-w-55,h+39],[15,-3*h-47],[-w-15,-3*h-47]];
 const occupied=plotted.filter(item=>item.p).map(({p})=>({x:p.x-17,y:p.y-17,w:34,h:34}));
 const slots=gridPoints(left,top,right-w,bottom-h,w+12,h+12);
 const reserved=new Map();
 const free=rect=>!occupied.some(other=>overlaps(rect,other,8));
 for(const {l} of plotted){
  const point=Object.hasOwn(positions,l.name) ? positions[l.name] : null;
  if(!point) continue;
  const r=labelRectangle(point,size);
  if(!free(r)) continue;
  occupied.push(r);
  reserved.set(l.name,r);
 }
 const labels=[];
 for(const item of plotted){
  const {p,l}=item;
  if(reserved.has(l.name)){
   labels.push({...item,r:reserved.get(l.name),manual:true});
   continue;
  }
  const nearby=p ? offsets.map(([dx,dy])=>({x:p.x+dx,y:p.y+dy})) : [];
  if(p && l.label) nearby.unshift({x:l.label[0],y:l.label[1]});
  const anchor=p ? {x:p.x-w/2,y:p.y-h/2} : {x:left,y:bottom-h};
  const candidate=nearby.map(point=>labelRectangle(point,size)).find(free) ||
   nearest(slots,anchor,point=>free({...point,w,h}));
  if(!candidate) return null;
  const r={...candidate,w,h};
  occupied.push(r);
  labels.push({...item,r,manual:false});
 }
 return labels;
}

function layoutCities(data,positions={}){
 const plotted=data.locations.map(l=>{
  const p=project(l.lon,l.lat);
  return {l,p:{x:p.x,y:clamp(p.y,275,892)}};
 });
 const cities=[...plotted,...data.unmapped.map(l=>({l,p:null}))];
 if(data.layout==='list-left'||data.layout==='list-right'){
  return cityKey(cities,data.layout==='list-left'?'left':'right');
 }
 const showNames=data.showLocationNames!==false;
 const sizes=showNames?[calloutSize,{w:174,h:59},{w:138,h:48}]:[{w:107,h:42},{w:92,h:36},{w:76,h:31}];
 for(const size of sizes){
  const capacity=Math.floor((calloutEdges.right-calloutEdges.left+12)/(size.w+12))*
   Math.floor((calloutEdges.bottom-calloutEdges.top+12)/(size.h+12));
  if(cities.length>capacity) continue;
  const labels=calloutLayout(cities,size,positions);
  if(labels) return {labels,key:null};
 }
 return cityKey(cities);
}
function cityKey(cities,side){
 const ranked=!!side;
 const n=cities.length;
 const columns=Math.max(1,n<=22?1:Math.ceil(Math.sqrt(n/7)));
 const rows=Math.max(1,Math.ceil(n/columns));
 const rowHeight=Math.min(ranked?31:34,(keyPanel.h-53)/rows);
 let panel=keyPanel;
 if(ranked){
  const formatter=new Intl.NumberFormat('en-AU');
  const contentWidth=cities.reduce((width,{l})=>Math.max(width,
   Array.from(l.name).length*9 + formatter.format(l.count).length*10 + 40),0);
  const w=Math.min(660,columns*clamp(contentWidth,208,340)+28);
  const h=Math.max(96,Math.ceil(rows*rowHeight+53));
  panel={x:side==='left'?80:1840-w,y:Math.floor(mapPanel.y+(mapPanel.h-h)/2),w,h};
 }
 const scale=ranked?(mapPanel.w-panel.w-36)/mapPanel.w:keyMapScale;
 const mapLeft=ranked?(side==='left'?panel.x+panel.w+12:76):73;
 const offset={x:mapLeft-mapPanel.x*scale,y:mapPanel.y+(mapPanel.h*(1-scale))/2-mapPanel.y*scale};
 const columnWidth=(panel.w-28)/columns;
 const mapped=cities.filter(item=>item.p).length;
 const badgeSize=Math.min(23,Math.max(5,Math.floor(Math.sqrt(925*541/(Math.max(1,mapped)*4)))));
 const spacing=badgeSize+4;
 const spots=ranked?[]:gridPoints(91,293,1059,879,spacing,spacing);
 const used=new Set();
 const ordered=ranked?[...cities].sort((a,b)=>b.l.count-a.l.count||a.l.name.localeCompare(b.l.name)):cities;
 const entries=ordered.map((item,index)=>{
  const p=item.p && {x:offset.x+item.p.x*scale,y:offset.y+item.p.y*scale};
  const marker=p && !ranked ? nearest(spots,p,point=>!used.has(point)) : null;
  if(marker)used.add(marker);
  return {l:item.l,p,marker,number:p?index+1:null,
   x:panel.x+14+Math.floor(index/rows)*columnWidth,
   y:panel.y+43+(index%rows)*rowHeight};
 });
 return {labels:[],key:{entries,rowHeight,columnWidth,badgeSize,panel,scale,offset,ranked}};
}
function draw(canvas,state,week,watermark,positions=state.settings.posterLabels || {}){
 const x=canvas.getContext('2d'),s=J.summary(state,week),data=buildData(state,week),anniversary=state.settings.theme==='anniversary',night=state.settings.theme==='night',target=state.settings.glowTarget||100000,final=s.final&&!s.unfinished&&!data.unmapped.length,fmt=n=>new Intl.NumberFormat('en-AU').format(n);
 const bg=anniversary?'#fff2e3':night?'#101b2a':'#fff6e9',fg=anniversary?'#5d0010':night?'#f7ead3':'#632f25',muted=anniversary?'#8b5c53':night?'#a5b6c8':'#8b6d56',gold=anniversary?'#996a32':'#d8ab62',mapBg=anniversary?'#f7e5d0':night?'#122235':'#eee9dd',land=anniversary?'#d1b397':night?'#293e50':'#d4d6c6',border=anniversary?'#9c6d5266':night?'#526b7955':'#a1ac9b80';
 const cityLayout=layoutCities(data,positions);
 const overall=data.basis==='to-date' ? data.count+data.opening : s.overall;
 const overallLabel=data.basis==='to-date' ? (final?'TOTAL TO DATE':'TOTAL TO DATE · DRAFT') :
  (final?'OVERALL TOTAL':'OVERALL · DRAFT');
 const pixelScale=canvas.width/1920;x.setTransform(pixelScale,0,0,canvas.height/1080,0,0);x.imageSmoothingEnabled=true;x.imageSmoothingQuality='high';x.clearRect(0,0,1920,1080);x.fillStyle=bg;x.fillRect(0,0,1920,1080);
 function text(t,px,py,size=24,color=fg,align='left',font='Segoe UI',max=1700,weight='400'){x.textAlign=align;x.fillStyle=color;do{x.font=weight+' '+size+'px '+font;if(x.measureText(t).width<=max||size<=10)break;size--;}while(true);x.fillText(t,px,py);}
 function fitLine(t,px,py,size,color,max,align='left',weight='500'){
  x.font=weight+' '+size+'px Segoe UI';
  const width=x.measureText(t).width;
  if(width>max) x.font=weight+' '+Math.max(Math.min(11,size),size*max/width)+'px Segoe UI';
  x.textAlign=align;x.fillStyle=color;x.fillText(t,px,py,max);
 }
 function box(px,py,w,h,fill,r=12){x.fillStyle=fill;x.beginPath();x.roundRect(px,py,w,h,r);x.fill();}
 const hasHeader=(state.settings.branding||J.defaultBranding()).header.some(i=>i.enabled&&(i.theme==='all'||i.theme===(anniversary?'saffron':state.settings.theme))),hx=hasHeader?466:85,hm=hasHeader?730:1100;text(state.settings.subtitle.toUpperCase(),hx,68,19,gold,'left','Segoe UI',hm,'600');text(state.settings.title,hx,136,hasHeader?56:69,fg,'left','Georgia',hm);text(state.settings.occasion,hx,182,23,muted,'left','Segoe UI',hm);
 const range=J.dateLabel(week).replace(/ \d{4}$/,'')+' – '+J.dateLabel(J.shift(week,6));text(range.toUpperCase(),hx,226,18,gold,'left','Segoe UI',hm,'600');
 box(1240,57,275,156,anniversary?'#f0ddc2':night?'#1c2c3e':'#eddfc8');box(1532,57,303,156,anniversary?'#5d0010':night?'#30413e':'#713429');
 text('THIS WEEK',1262,96,17,night?'#a6bccb':'#8b6952','left','Segoe UI',240,'600');text(fmt(s.weekly),1262,170,55,fg,'left','Segoe UI',240,'600');
 text(overallLabel,1555,96,17,night?'#bdd0b8':'#efce9d','left','Segoe UI',255,'600');text(fmt(overall),1555,170,55,night?'#ecf6d7':'#fff2dc','left','Segoe UI',255,'600');
 const goal=state.settings.goal||5000000,pct=overall/goal*100;box(1240,224,595,5,night?'#2d4050':'#dfd1bd',3);if(pct>0)box(1240,224,595*Math.min(1,pct/100),5,gold,3);text('TARGET '+fmt(goal)+' CHANTS · '+new Intl.NumberFormat('en-AU',{maximumFractionDigits:2}).format(pct)+'%',1240,248,15,gold,'left','Segoe UI',595,'600');box(64,258,1792,651,mapBg,18);x.save();x.beginPath();x.roundRect(64,258,1792,651,18);x.clip();
 x.save();
 const mapKey=cityLayout.key;
 if(mapKey){x.translate(mapKey.offset.x,mapKey.offset.y);x.scale(mapKey.scale,mapKey.scale);}
 // An equirectangular base map. Country geometry is local public-domain Natural Earth data.
 x.strokeStyle=anniversary?'#9c6d5228':night?'#46627a33':'#7e9b8f25';x.lineWidth=1;for(let lon=-180;lon<=180;lon+=30){const p=project(lon,0);x.beginPath();x.moveTo(p.x,270);x.lineTo(p.x,870);x.stroke();}for(let lat=-60;lat<=80;lat+=20){const p=project(0,lat);x.beginPath();x.moveTo(95,p.y);x.lineTo(1825,p.y);x.stroke();}
 for(const polygon of world){x.beginPath();for(const ring of polygon){let last=null;for(const[lon,lat]of ring){const p=project(lon,lat);if(!last||Math.abs(p.x-last.x)>1300)x.moveTo(p.x,p.y);else x.lineTo(p.x,p.y);last=p;}x.closePath();}x.fillStyle=land;x.fill('evenodd');x.strokeStyle=border;x.lineWidth=.8;x.stroke();}
 if(watermark?.image&&state.settings.backgroundEnabled!==false){const image=watermark.image,opacity=state.settings.backgroundOpacity??.18;x.save();x.globalAlpha=opacity;x.globalCompositeOperation=night?'soft-light':'source-over';if(watermark.source==='mahamantra'){const b=watermark.bounds||{x:0,y:0,width:image.naturalWidth,height:image.naturalHeight},scale=Math.min(1712/b.width,571/b.height),w=b.width*scale,h=b.height*scale;x.drawImage(image,b.x,b.y,b.width,b.height,960-w/2,583.5-h/2,w,h);}else{const scale=Math.max(1792/image.naturalWidth,651/image.naturalHeight),w=image.naturalWidth*scale,h=image.naturalHeight*scale;x.drawImage(image,960-w/2,583.5-h/2,w,h);}x.restore();}
 for(const[t,lon,lat]of[['NORTH AMERICA',-112,43],['SOUTH AMERICA',-62,-16],['EUROPE',19,54],['AFRICA',17,5],['ASIA',90,57],['OCEANIA',139,-22]]){const p=project(lon,lat);text(t,p.x,p.y,14,anniversary?'#8c5f5366':night?'#7893a16b':'#6f80767a','center','Segoe UI',270,'600');}
 x.restore();
 const markers=(cityLayout.key?.entries || cityLayout.labels).filter(item=>item.p);
 const cityColour=(location,t)=>'hsl('+location.hue+',82%,'+(mapKey?.ranked?29+40*t:night?46+25*t:36+20*t)+'%)';
 for(const {l,p} of markers) {
  const t=intensity(l.count,target),radius=mapKey?.ranked?10+40*t:(25+40*t)*(mapKey ? .64 : 1);
  const glow=x.createRadialGradient(p.x,p.y,0,p.x,p.y,radius);
  const light=mapKey?.ranked?36+38*t:65;
  glow.addColorStop(0,'hsla('+l.hue+',90%,'+light+'%,'+(.4+.5*t)+')');
  glow.addColorStop(.4,'hsla('+l.hue+',85%,'+(light-10)+'%,'+(.12+.35*t)+')');
  glow.addColorStop(1,'hsla('+l.hue+',80%,50%,0)');
  x.fillStyle=glow;
  x.fillRect(p.x-radius,p.y-radius,radius*2,radius*2);
 }
 for(const {l,p,r,marker} of markers) {
  const strength=intensity(l.count,target),color=cityColour(l,strength);
  if(r || marker) {
   const anchor=marker || {x:clamp(p.x,r.x,r.x+r.w),y:clamp(p.y,r.y,r.y+r.h)};
   x.strokeStyle=color;x.lineWidth=1.3+strength;x.beginPath();x.moveTo(p.x,p.y);
   if(r) x.lineTo((p.x+anchor.x)/2,p.y);
   x.lineTo(anchor.x,anchor.y);x.stroke();
  }
  const size=mapKey?.ranked ? 4+4*strength : mapKey ? 3+2*strength : 4+4*strength;
  x.strokeStyle=color;x.lineWidth=1.5;x.beginPath();x.arc(p.x,p.y,size*2,0,Math.PI*2);x.stroke();
  x.fillStyle=color;x.beginPath();x.arc(p.x,p.y,size,0,Math.PI*2);x.fill();
  x.strokeStyle=night?'#ecf6ff':'#fff';x.lineWidth=1.5;x.stroke();
 }
 if(cityLayout.key) {
  const {entries,rowHeight,columnWidth,badgeSize,panel,ranked}=mapKey;
  const showNames=ranked||data.showLocationNames;
  const card=ranked?(anniversary?'#f1d9d4':night?'#24374c':'#f3dfb8'):(night?'#142334':'#fffaf0');
  box(panel.x,panel.y,panel.w,panel.h,card,12);
  if(ranked){
   x.strokeStyle=anniversary?'#bd8e82':night?'#607a98':'#bd9b62';
   x.lineWidth=1;
   x.stroke();
  }
  text(showNames?'COUNTS BY CITY':'COUNTS BY PIN',panel.x+15,panel.y+29,17,ranked?fg:gold,'left','Segoe UI',panel.w-30,'600');
  if(!entries.length)text('No city counts for this period',panel.x+15,panel.y+63,18,muted,'left','Segoe UI',panel.w-30);
  for(const {l,p,marker,number,x:px,y:py} of entries) {
   const color=ranked?cityColour(l,intensity(l.count,target)):'hsl('+l.hue+',65%,'+(night?67:32)+'%)';
   if(marker) {
    box(marker.x-badgeSize/2,marker.y-badgeSize/2,badgeSize,badgeSize,color,badgeSize*.32);
    fitLine(String(number),marker.x,marker.y+badgeSize*.22,badgeSize*.65,night?'#101b2a':'#fff',badgeSize-2,'center','700');
   }
   const size=Math.min(18,rowHeight*.58),markWidth=Math.min(ranked?18:26,columnWidth*.16);
   const total=fmt(l.count);
   const countWidth=ranked?Math.min(columnWidth*.45,Math.max(28,total.length*size*.61)):columnWidth*.26;
   const valueY=py+rowHeight*.68;
   const left=px+markWidth+2,right=px+columnWidth-4;
   if(ranked&&p){
    const radius=Math.min(7,markWidth*.32,rowHeight*.26);
    x.fillStyle=color;x.beginPath();x.arc(px+markWidth/2,py+rowHeight*.48,radius,0,Math.PI*2);x.fill();
   }else{
    fitLine(number===null?'–':String(number),px,valueY,size,color,markWidth,'left','700');
   }
   if(showNames)fitLine(l.name,left,valueY,size,fg,Math.max(1,right-left-countWidth-8));
   fitLine(total,right,valueY,size,fg,showNames?countWidth:right-left,'right','600');
  }
 }else for(const {l,r,p} of cityLayout.labels) {
  const strength=intensity(l.count,target),color=p?cityColour(l,strength):muted;
  const scale=r.h/(data.showLocationNames?calloutSize.h:42),padding=Math.round((data.showLocationNames?16:11)*scale);
  x.shadowColor=color;x.shadowBlur=(4+16*strength)*pixelScale*scale;
  box(r.x,r.y,r.w,r.h,night?'#142334f0':'#fffaf0f5',9*scale);
  x.shadowBlur=0;x.strokeStyle=color;x.lineWidth=1.1;
  if(!p) x.setLineDash([4,3]);
  x.beginPath();x.roundRect(r.x,r.y,r.w,r.h,9*scale);x.stroke();x.setLineDash([]);
  box(r.x,r.y+12*scale,4*scale,r.h-24*scale,color,2);
  const valueColour=p&&anniversary?'hsl('+l.hue+',72%,27%)':color;
  if(data.showLocationNames){
   fitLine(l.name,r.x+padding,r.y+27*scale,20*scale,fg,r.w-padding*2);
   fitLine(fmt(l.count),r.x+padding,r.y+62*scale,32*scale,valueColour,r.w-padding*2,'left','600');
  }else{
   fitLine(fmt(l.count),r.x+r.w/2,r.y+29*scale,24*scale,valueColour,r.w-padding*2,'center','700');
  }
 }
 x.restore();text(data.basis==='weekly'?'THIS WEEK’S COUNTS BY LOCATION':data.basis==='to-date'?'ALL WEEKS BY LOCATION':'OVERALL COUNTS BY LOCATION',85,946,17,gold,'left','Segoe UI',650,'600');
 const grad=x.createLinearGradient(900,930,1060,930);grad.addColorStop(0,'hsl(151,75%,30%)');grad.addColorStop(1,'hsl(151,85%,73%)');box(900,931,160,9,grad,4);text('Full glow at '+fmt(target),1080,946,17,muted,'left','Segoe UI',220);
 if(!final){
  const notes=['DRAFT'];
  if(s.pending)notes.push(s.pending+' entries to review');
  if(s.unfinished)notes.push('Earlier weeks incomplete');
  const latest=data.basis==='to-date'?data.latest:s.rows.reduce((a,r)=>!a||r.date>a?r.date:a,null);
  if(latest)notes.push('Received through '+J.dateLabel(latest));
  if(data.unmapped.length)notes.push(data.unmapped.length+' awaiting map '+(data.unmapped.length===1?'pin':'pins'));
  if(data.unassigned)notes.push(fmt(data.unassigned)+' without a location');
  if(data.opening)notes.push('Opening balance '+fmt(data.opening)+' has no location allocation');
  text(notes.join(' · '),740,986,17,muted,'center','Segoe UI',1100);
 }
 text(state.settings.footer,740,1037,29,fg,'center','Georgia',1100);
 return {...data,cityLayout};
}
function hueToHex(h){const s=.75,l=.55,a=s*Math.min(l,1-l),f=n=>{const k=(n+h/30)%12;return Math.round(255*(l-a*Math.max(-1,Math.min(k-3,9-k,1)))).toString(16).padStart(2,'0');};return'#'+f(0)+f(8)+f(4);}
function hexToHue(hex){const rgb=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255),max=Math.max(...rgb),min=Math.min(...rgb),d=max-min;if(!d)return 0;let h=max===rgb[0]?(rgb[1]-rgb[2])/d:max===rgb[1]?2+(rgb[2]-rgb[0])/d:4+(rgb[0]-rgb[1])/d;return(h*60+360)%360;}
return{known,resolve,intensity,project,buildData,layoutCities,draw,hueToHex,hexToHue};
});
