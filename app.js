/* National Drowning Risk Mapping Dashboard. Static client. The public feed is read-only. */
(() => {
  'use strict';
  const cfg=window.DASHBOARD_CONFIG, districts=window.SRI_LANKA_DISTRICTS, R=window.Risk, L=window.L;
  const $=id=>document.getElementById(id);
  const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const icon=name=>`<svg class="icon" aria-hidden="true"><use href="#ic-${name}"/></svg>`;
  const types=['river','tank','sea','falls','canal','quarry','lagoon','well','dam','pond','other'];
  const levels=['high','low','unknown'], accuracy=['verified','approx','review'];
  const s={lang:0,rows:[],aliases:{},names:{},words:new Map(),towns:[],areas:[],loaded:false,error:false,loading:false,
    pane:'',previous:'',selected:null,coincident:[],base:'satellite',cluster:false,coverage:false,croc:true,
    district:'',query:'',type:'',risks:new Set(['high']),quality:'',limit:50,near:null,radius:5,view:null,
    map:null,focus:false,report:null,picking:false,geoRequest:0,visible:[],land:[]};
  const mobile=()=>matchMedia('(max-width:760px)').matches;
  const t=key=>window.WATER_TEXT[key]?.[s.lang]||key;
  const loc=name=>s.lang&&s.names[name]?.[s.lang-1]||name;
  const btn=(a,label,cl='outline',ic='',v='')=>`<button type="button" data-action="${a}" data-value="${esc(v)}" class="${cl}">${ic?icon(ic):''}${esc(label)}</button>`;
  const external=(url,label)=>`<a class="external" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(label)} ↗</a>`;
  const opt=(v,k,v0)=>`<option value="${esc(v)}" ${v===v0?'selected':''}>${esc(k)}</option>`;
  const districtOpts=(selected,all=t('all'))=>opt('',all,selected)+districts.map(d=>opt(d.name,loc(d.name),selected)).join('');
  const typeOpts=()=>opt('',t('any'),s.type)+types.map(k=>opt(k,t(k),s.type)).join('');
  const badge=(k,label=t(k))=>`<span class="badge ${k}"><i></i>${esc(label)}</span>`;
  const note=(k,cls='')=>`<p class="note ${cls}">${esc(t(k))}</p>`;
  const sum=(rows,f)=>rows.filter(f).length;
  const countBy=(rows,prop,k)=>sum(rows,r=>r[prop]===k);
  let timer;
  function toast(msg) {
    clearTimeout(timer);$('toast').textContent=msg;$('toast').hidden=false;
    timer=setTimeout(()=>$('toast').hidden=true,4300);
  }
  const statusText=()=>s.error?(s.loaded?'stale':'failed'):!s.loaded?'loading':!s.checked?'reduced':'';
  function status() {
    const k=statusText();
    $('status').hidden=!k;
    $('status').innerHTML=k?t(k)+(k!=='loading'?btn('retry',t('retry'),'link'):''):'';
    $('stamp').textContent=s.updated?t('updated')+' · '+s.updated:s.loaded?t('noDate'):'';
  }
  function translate() {
    const code=['en','si','ta'][s.lang];
    document.documentElement.lang=code;
    document.title=t('title')+' | Sri Lanka';
    $('lang').value=code;
    document.querySelectorAll('[data-t]').forEach(el=>el.textContent=t(el.dataset.t));
    document.querySelectorAll('[data-label]').forEach(el=>{
      const label=t(el.dataset.label); el.title=label;el.setAttribute('aria-label',label);
    });
    $('query').placeholder=t('searchHint');
    $('rdistrict').innerHTML=districtOpts($('rdistrict').value,'—');
    $('rwater').innerHTML=opt('',t('other'),'')+Object.entries({
      River:'river','Reservoir / Tank':'tank','Beach / Sea':'sea',Canal:'canal',Lake:'tank',Well:'well',Other:'other'
    }).map(([v,k])=>opt(v,v==='Lake'?['Lake','විල','ஏரி'][s.lang]:t(k),$('rwater').value)).join('');
    status();update();
    if(s.map) drawBoundaries();
  }
  async function request(url,csv=false) {
    const ac=new AbortController(),handle=setTimeout(()=>ac.abort(),25000);
    try {
      const res=await fetch(url,{cache:csv?'no-store':'default',signal:ac.signal});
      if(!res.ok)throw Error('HTTP '+res.status);
      if(!csv)return await res.json();
      const body=await res.text();
      if(/^\s*</.test(body))throw Error('Expected CSV');
      return R.parseCSV(body);
    } finally {clearTimeout(handle)}
  }
  async function assets() {
    const local=path=>request('./data/'+path).catch(()=>null);
    const [geo,aliases,names,places]=await Promise.all(['districts.geojson','search.json','translations.json','sri-lanka-place-labels.json'].map(local));
    s.names=names||{};s.aliases=aliases||{};s.words=R.dictionary(s.names);
    s.towns=(places||[]).map(([name,lat,lng])=>({name,lat,lng,hay:R.sound(name)}));
    s.checked=!!(geo?.features?.length===25&&aliases&&Object.keys(aliases).length);
    s.areas=s.checked?R.polygons(geo):[];
    s.geo=geo;translate();
  }
  function indexRow(r) {
    const content=[r.id,r.title,r.en,r.area,r.district,r.moh,r.ds,r.gn,r.water,...r.extra,...r.types.flatMap(v=>window.WATER_TEXT[v])];
    r.hay=content.filter(Boolean).map(R.sound).join(' ');
    r.nameHay=[r.title,r.en,...r.extra].map(R.sound).join(' ');
  }
  async function load(reload=false) {
    if(s.loading)return;
    s.loading=true;
    try {
      const csv=cfg.dataMode==='googleSheetsCsv';
      const [raw]=await Promise.all([request(csv?cfg.googleSheetCsvUrl:'./data/risk-locations.json',csv),reload?assets():null]);
      const rows=R.prepare(raw,s.aliases,s.areas);
      if(!rows.length||!rows.some(r=>districts.some(d=>d.name===r.district)))throw Error('Missing records');
      rows.forEach(indexRow);
      s.rows=rows;s.loaded=true;s.error=false;
      s.updated=rows.map(r=>r.update).filter(Boolean).sort().pop()||'';
      if(s.selected){
        const current=rows.find(r=>r.slug&&r.slug===s.selected.slug);
        if(!current&&s.pane==='detail')close();
        s.selected=current||null;
      }
      if(s.pane==='same')close();
      s.coincident=[];
      drawBoundaries();
    } catch(e){s.error=true;console.warn('Report refresh failed',e.message)}
    s.loading=false;status();update(true);
    if(!s.opened&&s.loaded){s.opened=true;followLink()}
  }

  function activeRows() {
    const match=R.terms(s.query,s.words);
    const rows=s.rows.filter(r=>{
      if(s.district&&r.district!==s.district||!s.risks.has(r.risk)||s.type&&!r.types.includes(s.type)||s.quality&&s.quality!==r.quality)return false;
      if(s.view&&(!r.key||!s.view.contains([r.lat,r.lng])))return false;
      if(s.near) {
        if(!r.key)return false;
        r.km=R.distance(r,s.near);
        if(r.km>s.radius)return false;
      }
      return match(r.hay);
    });
    return rows.sort((a,b)=>s.near?a.km-b.km:(s.query?+match(b.nameHay)- +match(a.nameHay):0)||levels.indexOf(a.risk)-levels.indexOf(b.risk));
  }
  const mapBackgrounds = {
    satellite: {
      url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
      options: {
        maxZoom: 19,
        attribution: 'Imagery &copy; Esri, Vantor, Earthstar Geographics and the GIS User Community'
      }
    },
    terrain: {
      url: 'https://tile.openmaps.fr/opentopomap/{z}/{x}/{y}.png',
      options: {
        maxZoom: 19, maxNativeZoom: 17,
        attribution: '<a href="https://github.com/sletuffe/OpenTopoMap">&copy; OpenTopoMap-R</a> <a href="https://openmaps.fr/donate">♥ Donation</a> <a href="https://www.openstreetmap.org/copyright">&copy; OpenStreetMap</a>'
      }
    },
    road: {
      url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
      options: {
        maxZoom: 19,
        attribution: cfg.tileAttribution || '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
      }
    }
  };

  const prominentTownNames = new Set([
    'Colombo','Kandy','Galle','Jaffna','Gampaha','Negombo','Dehiwala',
    'Moratuwa','Kalutara','Ratnapura','Matara','Hambantota','Trincomalee',
    'Batticaloa','Ampara','Anuradhapura','Polonnaruwa','Kurunegala','Puttalam',
    'Badulla','Nuwara Eliya','Matale','Kegalle','Monaragala','Mannar',
    'Vavuniya','Kilinochchi','Mullaitivu','Panadura','Beruwala',
    'Piliyandala','Maharagama','Homagama','Kadawatha','Ja-Ela','Wattala',
    'Katunayake','Avissawella','Gampola','Nawalapitiya','Peradeniya',
    'Hatton','Talawakele','Haputale','Bandarawela','Ella','Tangalle',
    'Ambalangoda','Hikkaduwa','Weligama','Dambulla','Sigiriya',
    'Chilaw','Kuliyapitiya','Nikaweratiya','Kataragama','Tissamaharama',
    'Kalmunai','Akkaraipattu','Kattankudy','Eravur','Point Pedro'
  ]);
  function changeBase(k) {
    if(!s.map)return;
    if(s.tiles)s.map.removeLayer(s.tiles);
    const b=mapBackgrounds[k];
    s.base=k;
    s.tiles=L.tileLayer(b.url,b.options).addTo(s.map);
    $('pick-style').textContent=t(k==='road'?'satellite':'road');
    draw();
  }
  function fit(bounds,maxZoom=14) {
    if(!s.map)return;
    const side=s.pane&&!mobile()?Math.min(430,innerWidth*.41):0;
    const top=s.focus?24:mobile()&&!(innerWidth>=520&&innerHeight<=440)?115:80;
    s.map.fitBounds(bounds,{animate:false,paddingTopLeft:[side+20,top],paddingBottomRight:[45,s.focus?30:70],maxZoom});
  }
  function nationalView(){fit([[5.89,79.52],[9.89,81.89]],10);s.national=true}
  function initMap() {
    if(!L){$('risk-map').textContent=t('mapFail');return}
    s.map=L.map('risk-map',{zoomControl:false,zoomSnap:.25,minZoom:5,maxZoom:18,preferCanvas:true,
      attributionControl:true,zoomAnimation:false,markerZoomAnimation:false}).setView([7.87,80.7],7);
    s.pins=L.layerGroup().addTo(s.map);
    s.labels=L.layerGroup().addTo(s.map);
    s.map.createPane('labels').style.zIndex=450;
    s.map.getPane('labels').style.pointerEvents='none';
    s.landLayer=L.layerGroup().addTo(s.map);
    s.map.createPane('landmarks').style.zIndex=500;
    s.map.attributionControl.setPrefix('<a href="https://leafletjs.com">Leaflet</a>');
    changeBase('satellite');nationalView();
    s.map.on('movestart',()=>{s.national=false});
    s.map.on('moveend',()=>{
      if(s.map.getZoom()>=9&&!s.near&&!s.picking&&s.pane!=='detail')$('here').hidden=false;
      else $('here').hidden=true;
      draw();
    });
    s.map.on('click',e=>{
      if(s.picking){finishPick(e.latlng);}
      else if(s.pane&&mobile())close();
    });
    s.map.on('zoomstart',()=>s.labels.clearLayers());
  }
  function drawBoundaries(){
    if(!s.map||!s.geo)return;
    if(s.lines)s.map.removeLayer(s.lines);
    const counts=new Map(districts.map(d=>[d.name,countBy(s.rows,'district',d.name)]));
    s.lines=L.geoJSON(s.geo,{
      style:f=>{
        const name=f.properties.name, on=s.district===name;
        const has=counts.get(name);
        return {weight:on?2.6:s.coverage?1.5:.9,color:on?'#ffd879':'#b2ccff',opacity:on?1:.63,
          fillColor:s.coverage&&s.loaded?(has?'#2375df':'#c3cbd5'):'#426aba',fillOpacity:s.coverage?.46:on?.2:.018};
      },
      onEachFeature:(f,layer)=>{
        const name=f.properties.name;
        layer.on('click',e=>{
          if(s.picking)return;
          if(s.coverage||s.map.getZoom()<9){districtSelect(name);L.DomEvent.stop(e)}
          else if(mobile())close();
        });
        if(s.coverage&&s.loaded)layer.bindTooltip(esc(loc(name))+' · '+(counts.get(name)||t('noData')),{sticky:true});
      }
    }).addTo(s.map);
  }
  function districtSelect(name) {
    clearSpatial();s.district=name;s.query='';s.typing=false;s.limit=50;
    if(mobile()&&s.pane!=='browse')close();
    let layer;
    s.lines?.eachLayer(l=>{if(l.feature.properties.name===name)layer=l});
    if(layer)fit(layer.getBounds(),12);
    else if(!name)nationalView();
    else { const d=districts.find(d=>d.name===name); if(d)s.map?.setView([d.lat,d.lng],10) }
    if(!mobile()&&s.pane!=='browse')panel('browse');
    drawBoundaries();update();
  }
  const latlng=r=>[r.lat,r.lng];
  function draw(){
    if(!s.map)return;
    const map=s.map,z=map.getZoom(),bounds=map.getBounds().pad(.12);
    const symbols=new Map(),rects=[];
    s.pins.clearLayers();s.labels.clearLayers();
    const selected=s.pane==='detail'?s.selected:null;
    const rows=selected&&!selected.key||s.coverage&&!s.district&&!selected?[]:selected?.key&&!s.visible.includes(selected)?s.visible.concat(selected):s.visible;
    for(const r of rows){
      if(!r.key||!bounds.contains(latlng(r)))continue;
      const p=map.latLngToContainerPoint(latlng(r));
      const key=s.cluster&&z<14?`${Math.floor(p.x/46)}-${Math.floor(p.y/46)}`:r.key;
      if(!symbols.has(key))symbols.set(key,[]);
      symbols.get(key).push(r);
    }
    for(const group of symbols.values()){
      const r=group.find(r=>r.risk==='high')||group[0],multi=group.length>1;
      const cluster=multi&&group.some(g=>g.key!==r.key);
      const large=z>=10, size=cluster?36:large?30:z<8.5?12:18;
      const ll=cluster?L.latLngBounds(group.map(latlng)).getCenter():latlng(r);
      const p=map.latLngToContainerPoint(ll);
      rects.push([p.x-size/2,p.y-size/2,p.x+size/2,p.y+size/2]);
      const label=multi?`${group.length} · ${t('list')}`:`${r.title} · ${t(r.quality)}`;
      const warn=s.croc&&group.some(g=>g.croc);
      const cls=cluster?'group':r.quality+(size===12?' small':'');
      const symbol=L.divIcon({className:'map-dot',iconSize:[size,size],html:
        `<span class="dot ${r.risk} ${cls} ${group.includes(selected)?'chosen':''}">${cluster||multi&&large?group.length:''}${warn?'<b>!</b>':''}</span>`});
      const m=L.marker(ll,{icon:symbol,title:label,keyboard:true,zIndexOffset:group.includes(selected)?1000:0})
        .on('click',()=>{
          if(s.picking){toast(t('pick'));return}
          if(cluster)fit(L.latLngBounds(group.map(latlng)),17);
          else if(multi){s.coincident=group;panel('same')}
          else details(r);
        }).addTo(s.pins);
      m.getElement()?.setAttribute('aria-label',label);
      m.bindTooltip(esc(label)+(warn?' · '+t('croc'):''),{direction:'top',offset:[0,-12]});
    }
    if(s.base!=='satellite')return;
    // Keep labels inside the visible map and out from underneath the buttons.
    const view=$('risk-map').getBoundingClientRect();
    for(const el of document.querySelectorAll('.searchbox,.quick,.side,#legend,#report,#scope,#here,.leaflet-control-attribution')){
      const r=el.getBoundingClientRect();
      if(r.width&&r.height)rects.push([r.left-view.left-3,r.top-view.top-3,r.right-view.left+3,r.bottom-view.top+3]);
    }
    const candidates=s.towns.filter(p=>bounds.contains(latlng(p))&&(z>=9||prominentTownNames.has(p.name)))
      .sort((a,b)=>+prominentTownNames.has(b.name)- +prominentTownNames.has(a.name));
    let n=0;
    for(const p of candidates){
      const major=prominentTownNames.has(p.name),xy=map.latLngToContainerPoint(latlng(p));
      const name=loc(p.name),width=Math.max(32,name.length*(s.lang?5.3:4.1)+5);
      let spot;
      for(const [dx,dy] of [[0,0],[0,-24],[0,24],[width+15,0],[-width-15,0]].slice(0,major?5:1)){
        const x=xy.x+dx,y=xy.y+dy;
        const b=[x-width,y-11,x+width,y+11];
        if(b[0]<2||b[1]<2||b[2]>view.width-2||b[3]>view.height-2)continue;
        if(rects.some(a=>a[0]<b[2]&&a[2]>b[0]&&a[1]<b[3]&&a[3]>b[1]))continue;
        spot=[dx,dy];rects.push(b);break;
      }
      if(!spot)continue;
      const tag=L.divIcon({className:'place',iconSize:[0,0],iconAnchor:spot.map(v=>-v),
        html:`<span class="${major?'major':''}">${esc(name)}</span>`});
      L.marker(latlng(p),{icon:tag,pane:'labels',interactive:false,keyboard:false}).addTo(s.labels);
      if(++n>=100)break;
    }
  }
  function clearSpatial(){
    s.geoRequest++;s.near=null;s.view=null;s.gps?.remove();s.radiusRing?.remove();
  }
  function clearFilters(all=false) {
    clearSpatial();s.district='';s.query='';s.typing=false;s.type='';s.quality='';s.limit=50;
    s.risks=new Set(all?levels:['high']);s.coverage=false;drawBoundaries();
  }
  function locate(forReport=false) {
    const req=++s.geoRequest;
    const say=k=>forReport?$('formStatus').textContent=t(k):toast(t(k));
    const failure=()=>{if(req===s.geoRequest)say('locationFail')};
    if(!navigator.geolocation||!s.map){failure();return}
    say('locating');
    navigator.geolocation.getCurrentPosition(({coords})=>{
      if(req!==s.geoRequest)return;
      const p={lat:coords.latitude,lng:coords.longitude};
      if(!R.inSriLanka(p.lat,p.lng)){failure();return}
      if(forReport){setPoint(p);$('formStatus').textContent='';return}
      clearFilters(true);s.near=p;$('here').hidden=true;$('toast').hidden=true;
      s.gps=L.circleMarker(latlng(p),{radius:8,color:'#fff',fillColor:'#0868de',fillOpacity:1,interactive:false}).addTo(s.map);
      panel('browse');radius(s.radius);
    },failure,{timeout:12000,enableHighAccuracy:forReport,maximumAge:forReport?0:30000});
  }
  function radius(n){
    s.radius=n;s.limit=50;s.radiusRing?.remove();
    s.radiusRing=L.circle(latlng(s.near),{radius:n*1000,color:'#90c0ff',weight:2,dashArray:'6 5',fillOpacity:.09,interactive:false}).addTo(s.map);
    fit(s.radiusRing.getBounds(),16);update();
  }
  function inView(){
    if(!s.map)return;
    s.coverage=false;
    clearSpatial();s.district='';s.query='';s.typing=false;s.limit=50;
    s.view=s.map.getBounds();$('here').hidden=true;
    drawBoundaries();panel('browse');update();
  }
  function panel(p,keep=false){
    if(!keep){$('drawer').style.removeProperty('--sheet');$('content').scrollTop=0}
    s.pane=p;$('drawer').hidden=false;$('site').dataset.panel=p;
    $('browse').setAttribute('aria-expanded','true');
    $('back').hidden=!['detail','same'].includes(p)&&!(p==='safety'&&s.previous==='detail');
    $('panelTitle').textContent=t(({same:'list',browse:s.near?'nearTitle':s.view?'inView':'browse',safety:'safeTitle',insights:'national',detail:'detail'})[p]||p);
    const top=keep?$('content').scrollTop:0;
    $('content').innerHTML=({browse,detail,layers,safety,insights,about,same:()=>listing(s.coincident,true)})[p]();
    $('content').scrollTop=top;
    if(p==='detail')$('here').hidden=true;
  }
  function close(){
    const was=s.pane;
    $('drawer').hidden=true;s.pane='';s.previous='';$('site').dataset.panel='';
    $('browse').setAttribute('aria-expanded','false');
    if(was==='detail'||s.selected)draw();
  }
  function update(keep=false){
    s.visible=activeRows();
    if($('query').value!==s.query)$('query').value=s.query;$('clear').hidden=!s.query;
    const scope=[s.district&&loc(s.district),s.type&&t(s.type),s.quality&&t(s.quality),s.near&&t('near')+' · '+s.radius+' km',s.view&&t('inView')].filter(Boolean);
    $('scope').hidden=!scope.length&&!s.coverage;
    $('scope').innerHTML=scope.length?btn('clearAll',scope.join(' · '),'chip','close'):'';
    if(s.coverage&&s.loaded)$('scope').innerHTML+=`<div class="coverage">${badge('active',t('withData'))}${badge('empty',t('noData'))}</div>`;
    $('legend').hidden=s.coverage&&!s.district;
    $('legend').innerHTML=[...s.risks].map(k=>badge(k)).join('')+badge('approx')+icon('chevron');
    if(s.pane)panel(s.pane,keep);
    draw();
  }
  function locationName(r) {
    return r.extra[s.lang]||r.title;
  }
  function listing(rows,full=false){
    return rows.slice(0,full?rows.length:s.limit).map(r=>{
      const title=locationName(r);
      const sub=title===r.title&&r.en!==r.title?r.en:r.title;
      const km=s.near&&r.key?' · ≈ '+R.distance(s.near,r).toFixed(1)+' km':'';
      return `<button class="item" data-action="details" data-value="${r.index}">
        <i class="mini ${r.risk} ${r.quality}"></i>
        <span><strong>${esc(title)}</strong>${sub&&sub!==title?`<span>${sub===r.en?t('alias')+' · ':''}${esc(sub)}</span>`:''}
        <small>${esc(loc(r.district))} · ${t(r.risk)}${km}</small>
        <small>${t(r.quality)}${r.shared?' · '+t('shared'):''}${r.croc?' · '+t('croc'):''}</small></span>${icon('chevron')}</button>`;
    }).join('');
  }
  function riskChecks() {
    return `<div class="checks">${levels.map(k=>`<label><input type="checkbox" data-risk="${k}" ${s.risks.has(k)?'checked':''}>${badge(k)}</label>`).join('')}</div>`;
  }
  function browse(){
    const match=R.terms(s.query,s.words);
    const d=s.query?districts.filter(d=>match(R.sound(d.name))).slice(0,4):[];
    const towns=s.query.length>=2?s.towns.filter(p=>match(p.hay)).sort((a,b)=>a.name.length-b.name.length).slice(0,5):[];
    const base=s.rows.filter(r=>!s.district||r.district===s.district);
    const held=countBy(base,'quality','review');
    const filter=`<div class="pair"><label>${t('district')}<select id="district">${districtOpts(s.district)}</select></label>
      <label>${t('water')}<select id="water">${typeOpts()}</select></label></div>
      ${riskChecks()}<div class="line"><select aria-label="${t('accuracy')}" id="quality">${opt('',t('accuracy'),'')+accuracy.map(k=>opt(k,t(k),s.quality)).join('')}</select>
      ${btn('clearAll',t('resetFilters'),'link')}</div>`;
    return `${s.near?`<div class="segments" aria-label="${t('distance')}">${[1,5,10].map(k=>btn('radius',k+' km',k===s.radius?'on':'','',k)).join('')}</div>` : ''}
      ${s.near||s.view?note(s.near?'nearHint':'inArea'):''}
      ${s.query?`<details><summary>${t('filters')} · ${[...s.risks].map(t).join(', ')}</summary>${filter}</details>`:filter}
      ${s.district&&s.loaded&&!base.length?note('noData','warning'):''}
      ${!s.query&&!s.near&&!s.view&&held?`<div class="reviewline">${t('review')} · ${held} / ${base.length} ${btn('reviewList',t('list'),'link','chevron')}</div>`:''}
      <div class="line"><h3>${t('list')}</h3><strong aria-live="polite">${s.loaded?s.visible.length:'—'}</strong></div>
      ${!s.loaded?note(statusText()):!s.visible.length?note('empty'):listing(s.visible.slice(0,s.query?6:s.limit))}
      ${d.length?`<h3>${t('districts')}</h3>${d.map(d=>btn('select',loc(d.name),'line-btn','layers',d.name)).join('')}`:''}
      ${towns.length?`<h3>${t('places')}</h3>${towns.map(p=>btn('town',loc(p.name)+(s.lang?' · '+p.name:''),'line-btn','pin',s.towns.indexOf(p))).join('')}`:''}
      ${s.query?listing(s.visible.slice(6,s.limit)):''}
      ${s.visible.length>s.limit?btn('more',t('showMore'),'outline wide'):''}`;
  }
  function details(r){
    if(!r)return;
    if(s.picking){toast(t('pick'));return}
    s.selected=r;s.previous=s.pane==='same'?'same':'browse';panel('detail');
    if(!r.key && s.map) {
      // Do not leave a previously selected marker behind a withheld record.
      let districtLayer;
      s.lines?.eachLayer(l=>{if(l.feature.properties.name===r.district)districtLayer=l});
      if(districtLayer)fit(districtLayer.getBounds(),10);
    }
    if(r.key&&s.map) {
      const zoom=Math.max(s.map.getZoom(),r.quality==='verified'?15:12);
      s.map.setView(latlng(r),zoom,{animate:false});
      const shift=mobile()?[0,Math.round($('drawer').offsetHeight/2-42)]:[-Math.min(210,innerWidth*.16),0];
      s.map.panBy(shift,{animate:false});
    }
    draw();
  }
  const item=(k,v)=>v?`<div><dt>${t(k)}</dt><dd>${esc(v)}</dd></div>`:'';
  function detail(){
    const r=s.selected;if(!r)return note('broken');
    const title=locationName(r);
    const other=[...new Set([r.title,r.en,...r.extra.slice(0,3)])].filter(v=>v&&v!==title);
    const msg=r.quality==='review'?(r.reason==='mismatch'?'mismatch':'unmapped'):'approxText';
    return `<div class="badges">${badge(r.risk)}${badge(r.quality)}</div>
      <h2 class="name">${esc(title)}</h2>
      ${other.map(v=>`<p class="sub">${v===r.en?t('alias')+' · ':''}${esc(v)}</p>`).join('')}
      <p class="geo">${icon('pin')}${esc([loc(r.district),r.ds,r.gn].filter(Boolean).join(' · '))}</p>
      ${r.croc?note('crocText','danger'):''}
      ${r.quality!=='verified'?note(msg,'warning'):''}
      ${r.shared?note('same'):''}
      <dl>${item('water',r.water||r.types.map(t).join(', ')+(!r.types.includes('other')?' · '+t('inferred'):''))}
      ${item('hazards',r.hazard||(!r.croc?t('none'):t('croc')))}
      ${item('year',r.year)}${item('last',r.quality==='verified'?r.verifiedOn:t('none'))}
      ${r.quality==='verified'?item('coords',r.lat.toFixed(6)+', '+r.lng.toFixed(6)):''}
      ${item('source',r.source)}${item('ID',r.id)}</dl>
      ${note(r.types.includes('sea')?'seaTip':r.types.includes('river')?'riverTip':r.types.includes('tank')?'tankTip':'generalTip')}
      <div class="actions">${r.key?btn('map',t('map'),'primary','pin'):''}
        ${btn('safety',t('safeTitle'),'outline','buoy')}${btn('correction',t('correction'))}
        ${r.slug?btn('share',t('share'),'outline','share')+btn('copy',t('copy'),'outline','copy')+external('https://wa.me/?text='+encodeURIComponent(shareText(r)),'WhatsApp'):''}
        ${r.quality==='verified'&&r.slug?btn('qr',t('qr')):''}</div>`;
  }
  function layers(){
    const toggle=k=>`<label class="toggle">${t(k)}<input type="checkbox" id="${k}" ${s[k==='group'?'cluster':k]?'checked':''}></label>`;
    return `<h3>${t('background')}</h3><div class="segments">${['satellite','terrain','road'].map(k=>btn('base',t(k),s.base===k?'on':'','',k)).join('')}</div>
      <h3>${t('filters')}</h3>${riskChecks()}
      <label>${t('water')}<select id="water">${typeOpts()}</select></label>
      <h3>${t('mapOptions')}</h3>${['group','coverage','croc'].map(toggle).join('')}
      <h3>${t('accuracy')}</h3><div class="badges">${accuracy.map(k=>badge(k)).join('')}</div>
      ${note('approxText')}${note('unmapped')}
      ${btn('land',t('nearby'),'primary wide','layers')}${note('landNote')}
      ${btn('reference',t('landArea')+' ↗','outline wide')}
      ${s.land.length?btn('clearLand',t('clear')):''}
      ${btn('about',t('about'),'link wide')}`;
  }
  const metric=(v,label)=>`<div><strong>${v}</strong><span>${label}</span></div>`;
  function bars(entries,denom,action=''){
    return entries.map(([key,label,n])=>`<${action?'button':'div'} class="bar" ${action?'data-action="'+action+'" data-value="'+esc(key)+'"':''}>
      <span>${esc(label)}</span><i><b class="${esc(key)}" style="width:${denom?n*100/denom:0}%"></b></i><strong>${n}</strong></${action?'button':'div'}>`).join('');
  }
  function summary(){
    return districts.map(d=>{
      const rows=s.rows.filter(r=>r.district===d.name);
      return {name:d.name,total:rows.length,high:countBy(rows,'risk','high'),low:countBy(rows,'risk','low'),
        unknown:countBy(rows,'risk','unknown'),croc:sum(rows,r=>r.croc),verified:countBy(rows,'quality','verified'),
        approx:countBy(rows,'quality','approx'),review:countBy(rows,'quality','review'),
        flagged:countBy(rows,'reason','mismatch'),shared:sum(rows,r=>r.shared)};
    }).sort((a,b)=>b.total-a.total);
  }
  function insights(){
    if(!s.loaded)return note(statusText());
    const total=s.rows.length,stats=summary(),none=stats.filter(d=>!d.total);
    const byRisk=levels.map(k=>[k,t(k),countBy(s.rows,'risk',k)]);
    const byType=types.map(k=>[k,t(k),sum(s.rows,r=>r.types.includes(k))]).filter(v=>v[2]).sort((a,b)=>b[2]-a[2]);
    const byDistrict=stats.filter(d=>d.total).map(d=>[d.name,loc(d.name),d.total]);
    const crocs=stats.filter(d=>d.croc).map(d=>[d.name,loc(d.name),d.croc]);
    const byQuality=accuracy.map(k=>[k,t(k),countBy(s.rows,'quality',k)]);
    return `<div class="metrics">${metric(total,t('allReports'))}${metric(byDistrict.length+' / 25',t('withData'))}
      ${metric((100*byQuality[0][2]/total).toFixed(1)+'%',t('verified'))}${metric(sum(s.rows,r=>r.croc),t('croc'))}</div>
      ${note('statsNote')}<div class="pair">${btn('download',t('download'))}${btn('showCoverage',t('showCoverage'))}</div>
      <h3>${t('byRisk')}</h3>${bars(byRisk,total)}
      <h3>${t('qa')}</h3>${bars(byQuality,total)}
      <p class="muted">${t('flagged')} · ${countBy(s.rows,'reason','mismatch')}<br>${t('shared')} · ${sum(s.rows,r=>r.shared)}</p>
      <h3>${t('noData')}</h3><p class="muted">${none.map(d=>esc(loc(d.name))).join(', ')||'—'}</p>
      <h3>${t('byWater')}</h3>${bars(byType,byType[0]?.[2],'type')}${note('typeNote')}
      <h3>${t('croc')}</h3>${bars(crocs,Math.max(1,...crocs.map(a=>a[2])),'select')}
      <h3>${t('dists')}</h3>${bars(byDistrict,byDistrict[0]?.[2],'select')}`;
  }
  function download(blob,name){
    const url=URL.createObjectURL(blob),a=document.createElement('a');
    a.href=url;a.download=name;document.body.append(a);a.click();a.remove();
    setTimeout(()=>URL.revokeObjectURL(url),20000);
  }
  function downloadSummary(){
    const keys=['district','allReports','high','low','unknown','croc','verified','approx','review','flagged','shared'];
    const data=[keys.map(t),...summary().map(row=>[loc(row.name),...Object.values(row).slice(1)])];
    const csv=data.map(cells=>cells.map(v=>'"'+String(v).replace(/"/g,'""')+'"').join(',')).join('\r\n');
    download(new Blob(['\ufeff',csv],{type:'text/csv;charset=utf-8'}),'district-reports.csv');
  }
  function safety(){
    return `<div class="emergency">${[['1990','ambulance'],['119','police'],['117','disaster']].map(([num,key])=>
      `<a href="tel:${num}"><strong>${icon('phone')}${num}</strong>${t(key)}</a>`).join('')}</div>
      <h3>${t('sos')}</h3>
      <ol class="steps">${[['phone','call'],['buoy','throw'],['cpr','cpr'],['shield','care']].map(([ic,k],i)=>`<li><span>${icon(ic)}</span><div><b>${i+1}.</b> ${t(k)}</div></li>`).join('')}</ol>
      <h3>${t('alerts')}</h3><div class="sources">
      ${external('https://meteo.gov.lk/warnings',t('weather'))}
      ${external('https://www.dmc.gov.lk/index.php?lang=en&option=com_dmcreports&view=reports',t('flood'))}
      ${external('https://meteo.gov.lk/marine',t('marine'))}</div>
      <h3>${t('prevent')}</h3>${note('generalTip')}
      ${['sea','river','tank'].map(k=>`<h4>${t(k)}</h4><p>${t(k+'Tip')}</p>`).join('')}
      <h3>${t('source')}</h3><div class="sources">${external('https://www.1990.lk/faq/','1990 Suwa Seriya')}${external('https://police.lk/police-emergency/?lang=en','Sri Lanka Police')}
      ${external('https://www.dmc.gov.lk/index.php?id=1&lang=en&option=com_contact&view=contact','DMC')}
      ${external('https://www.resus.org.uk/professional-library/2025-resuscitation-guidelines/first-aid-guidelines','Resuscitation Council UK')}
      ${external('https://cpr.heart.org/en/-/media/CPR-Files/CPR-Guidelines-Files/Highlights/2024_Drowning/Hghlghts_2024GLFU_Drowning_240927.pdf','American Heart Association')}
      ${external('https://www.redcross.org.uk/first-aid/learn-first-aid/drowning','British Red Cross')}
      ${external('https://rnli.org/water-safety/know-the-risks/rip-currents','RNLI')}
      ${external('https://www.redcross.org/get-help/how-to-prepare-for-emergencies/types-of-emergencies/water-safety/lake-river-safety.html','American Red Cross')}</div>`;
  }
  function about(){
    return `<img class="banner" src="./logo.png" alt="${t('ministry')}"><h3>${t('agency')}</h3>${note('mapNotes')}${note('cautionLong','warning')}
      ${note('typeNote')}${note('approxText')}<p>${esc($('stamp').textContent)}</p>
      <div class="sources">${external('https://ncd.health.gov.lk/',t('ministry'))}
      ${external('./data/ATTRIBUTION.txt',t('districts')+' · HDX / Nuwan I. Senaratna')}
      ${external('./data/PLACE_NAMES_LICENSE.txt',t('places')+' · SKIDDOW')}
      ${external('https://www.openstreetmap.org/copyright','OpenStreetMap')}</div>`;
  }
  function reportUrl(r){
    const u=new URL(location.href);u.hash='report='+encodeURIComponent(r.slug);u.search='';return u.href;
  }
  function shareText(r){
    return [t('title'),locationName(r)+' · '+loc(r.district),t(r.risk)+' · '+t(r.quality),t('caution'),reportUrl(r)].join('\n');
  }
  function followLink(){
    if(!location.hash.startsWith('#report='))return;
    const id=new URLSearchParams(location.hash.slice(1)).get('report');
    const r=s.rows.find(x=>x.slug&&x.slug===id);
    if(r){clearFilters();s.risks.add(r.risk);update();details(r)}
    else toast(t('broken'));
  }
  async function copy(text){
    try{await navigator.clipboard.writeText(text);if($('reporting').open)$('formStatus').textContent=t('copied');else toast(t('copied'))}
    catch{window.prompt(t('copy'),text)}
  }
  async function share(r){
    if(!navigator.share)return copy(shareText(r));
    try{await navigator.share({text:shareText(r)})}
    catch(e){if(e.name!=='AbortError')copy(shareText(r))}
  }
  async function qr(r) {
    if(!r?.slug||r.quality!=='verified')return;
    try{
      if(!window.qrcode)await new Promise((resolve,reject)=>{
        const script=document.createElement('script');script.src='./vendor/qrcode.js';script.onload=resolve;script.onerror=reject;
        document.head.appendChild(script);
      });
      const code=window.qrcode(0,'M');code.addData(reportUrl(r));code.make();
      const svg=code.createSvgTag(8,32);
      download(new Blob([svg],{type:'image/svg+xml'}),'risk-'+r.slug.replace(/[^a-zA-Z0-9_-]/g,'')+'.svg');
    }catch{toast(t('error'))}
  }

  // User-initiated, small-area OpenStreetMap references. Never pass a report or GPS identity.
  const credit='© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';
  const cache=new Map();
  let lastRequest=0;
  function clearLand(){
    if(s.land.length)s.map.attributionControl.removeAttribution(credit);
    s.land=[];s.landLayer?.clearLayers();
  }
  function reference(){
    if(!s.map)return;
    const c=s.map.getCenter(),zoom=Math.round(s.map.getZoom());
    window.open('https://www.google.com/maps/@?api=1&map_action=map&center='+c.lat.toFixed(6)+','+c.lng.toFixed(6)+'&zoom='+zoom,'_blank','noopener,noreferrer');
  }
  function roadFallback(){
    clearLand();
    changeBase('road');
    toast(t('landFail'));
  }
  function showLand(elements){
    clearLand();const used=new Set();
    const lang=['en','si','ta'][s.lang];
    for(const e of elements){
      const p=e.center||e,tag=e.tags||{},name=tag['name:'+lang]||tag.name;
      if(!name||!R.inSriLanka(p.lat,p.lon)||used.has(name)||used.size>=85)continue;
      used.add(name);
      const glyph=tag.bridge?'↔':tag.waterway?'≈':tag.highway?'↗':tag.amenity==='hospital'?'✚':
        ['restaurant','cafe','fast_food'].includes(tag.amenity)?'🍴':tag.tourism?'★':'◆';
      const ref=L.divIcon({className:'poi',html:esc(glyph),iconSize:[24,24]});
      const link='https://www.google.com/maps/search/?api=1&query='+p.lat+','+p.lon;
      const m=L.marker([p.lat,p.lon],{icon:ref,pane:'landmarks',title:name})
        .bindPopup(`<b>${esc(name)}</b><p>${t('landmark')}</p>${external(link,'Google Maps')}`)
        .bindTooltip(esc(name)).addTo(s.landLayer);
      if((tag.bridge||tag.highway||tag.waterway)&&s.land.length<9)m.openTooltip();
      s.land.push(m);
    }
    if(s.land.length){s.map.attributionControl.addAttribution(credit);toast(s.land.length+' · '+t('landmark'))}
    else roadFallback();
  }
  async function landmarks(){
    if(!s.map||s.busy)return;
    const map=s.map;
    if(map.getZoom()<15){map.setZoom(15,{animate:false})}
    while(map.getZoom()<18&&map.getBounds().getEast()-map.getBounds().getWest()>.10)map.zoomIn(1,{animate:false});
    const b=map.getBounds(),box=[b.getSouth(),b.getWest(),b.getNorth(),b.getEast()].map(n=>n.toFixed(5)).join(',');
    if(cache.has(box)){close();showLand(cache.get(box));return}
    if(Date.now()-lastRequest<8000){close();roadFallback();return}
    s.busy=true;lastRequest=Date.now();close();toast(t('landWait'));
    const startBase=s.base;
    const active=()=>s.base===startBase&&map.getZoom()>=15&&map.getBounds().intersects(b);
    const query='[out:json][timeout:18];('+
      'way["name"]["highway"~"^(primary|secondary|trunk|tertiary|residential)$"]('+box+');'+
      'nwr["name"]["bridge"]('+box+');nwr["name"]["waterway"]('+box+');'+
      'nwr["name"]["amenity"~"^(restaurant|cafe|fast_food|hospital|pharmacy|school|place_of_worship|fuel|police)$"]('+box+');'+
      'nwr["name"]["tourism"~"^(attraction|viewpoint|museum|hotel|guest_house)$"]('+box+');'+
      'nwr["name"]["shop"~"^(supermarket|convenience|mall)$"]('+box+');nwr["name"]["historic"]('+box+'););out center 250;';
    const ac=new AbortController(),timer=setTimeout(()=>ac.abort(),21500);
    try{
      const res=await fetch('https://overpass-api.de/api/interpreter',{method:'POST',body:new URLSearchParams({data:query}),signal:ac.signal});
      if(!res.ok)throw Error();
      const data=await res.json();
      if(!Array.isArray(data.elements))throw Error();
      const elements=data.elements.sort((a,b)=>+(!!(b.tags?.bridge||b.tags?.waterway))- +(!!(a.tags?.bridge||a.tags?.waterway)));
      if(cache.size>=10)cache.delete(cache.keys().next().value);
      cache.set(box,elements);if(active())showLand(elements);
    }catch{if(active())roadFallback()}finally{s.busy=false;clearTimeout(timer)}
  }
  function report(r=null){
    close();s.geoRequest++;s.report=r;s.point=null;
    $('form').reset();$('rname').value=r?locationName(r).slice(0,180):'';
    $('formTitle').textContent=t(r?'correction':'report');
    $('rdistrict').value=r?.district||s.district;
    $('rtype').value=r?'Correction':'New location';$('rtype').disabled=!!r;
    $('rwater').value=r?.water||'';
    $('rcoords').textContent=t('noPin');$('formStatus').textContent='';
    if(r?.quality==='verified')setPoint(r);
    $('send').disabled=!cfg.publicReporting?.formUrl;
    $('reporting').showModal();
  }
  function setPoint(p){
    s.point={lat:p.lat,lng:p.lng};
    $('rcoords').textContent=p.lat.toFixed(6)+', '+p.lng.toFixed(6);
  }
  function startPick(){
    if(!s.map){$('formStatus').textContent=t('mapFail');return}
    s.geoRequest++;s.picking=true;$('reporting').close();$('site').classList.add('picking');
    $('pickbar').hidden=false;$('here').hidden=true;
    const name=$('rdistrict').value;
    if(name&&!s.point&&R.areaAt(s.map.getCenter(),s.areas)!==name)s.lines?.eachLayer(l=>{if(l.feature.properties.name===name)fit(l.getBounds(),13)});
    if(s.point){
      s.map.setView(latlng(s.point),16);
      s.draft=L.circleMarker(latlng(s.point),{radius:9,color:'white',fillColor:'#224aca',fillOpacity:1,interactive:false}).addTo(s.map);
    }
  }
  function finishPick(point){
    close();
    if(point)setPoint(point);
    s.draft?.remove();s.picking=false;$('site').classList.remove('picking');$('pickbar').hidden=true;
    $('formStatus').textContent='';$('reporting').showModal();
  }
  function fields(){
    return {locationName:$('rname').value.trim(),district:$('rdistrict').value,waterbody:$('rwater').value,
      reportType:$('rtype').value,description:$('rnotes').value.trim(),locationId:s.report?.id||'',
      coordinates:s.point?$('rcoords').textContent:''};
  }
  function send(ev){
    ev.preventDefault();
    const data=fields(),p=s.point,actual=p&&R.areaAt(p,s.areas);
    if(!p||!R.inSriLanka(p.lat,p.lng)||!data.locationName||!data.description||!data.district||(actual&&actual!==data.district)){
      $('formStatus').textContent=t('check');return
    }
    const c=cfg.publicReporting,u=new URL(c.formUrl);
    for(const [k,v] of Object.entries(data))if(v&&c.entryIds[k])u.searchParams.set(c.entryIds[k],v);
    u.searchParams.set('usp','pp_url');window.open(u.href,'_blank','noopener,noreferrer');
    $('formStatus').textContent=t('submitNote');
  }
  function resizeMap(){
    requestAnimationFrame(()=>{
      const refit=s.national&&!s.pane&&!s.picking;
      s.map?.invalidateSize({animate:false});
      if(refit)nationalView();
      draw();
    });
  }
  function focus(active){
    s.focus=active;$('site').classList.toggle('focus',active);
    $('focus').dataset.label=active?'exit':'focus';
    $('focus').title=t($('focus').dataset.label);$('focus').setAttribute('aria-label',$('focus').title);
    if(active&&!document.fullscreenElement)$('site').requestFullscreen?.().catch(()=>{});
    if(!active&&document.fullscreenElement)document.exitFullscreen().catch(()=>{});
    resizeMap();
  }
  function dragHandle(){
    let start;
    const handle=$('handle'),drawer=$('drawer');
    handle.onpointerdown=e=>{
      start={y:e.clientY,h:drawer.clientHeight};
      handle.setPointerCapture(e.pointerId);
    };
    handle.onpointermove=e=>{
      if(!start||!handle.hasPointerCapture(e.pointerId))return;
      const h=start.h+start.y-e.clientY;
      drawer.style.setProperty('--sheet',Math.max(145,h)+'px');
    };
    handle.onpointerup=e=>{
      if(!start)return;
      if(start.h+start.y-e.clientY<120)close();
      else if(Math.abs(start.y-e.clientY)<5)handle.onclick();
      start=null;
    };
    handle.onpointercancel=()=>start=null;
    const toggle=()=>drawer.style.setProperty('--sheet',drawer.clientHeight>innerHeight*.52?'32dvh':'77dvh');
    handle.onclick=e=>{if(!e||!e.detail)toggle()};
  }
  function wire(){
    const on=(k,fn)=>$(k).addEventListener('click',fn);
    const toggle=p=>{if(s.pane===p)close();else {s.previous='';panel(p)}};
    ['about','layers','browse','insights'].forEach(k=>on(k,()=>toggle(k)));
    on('help',()=>{s.previous=s.pane;panel('safety')});
    on('filters',()=>{panel('browse');$('content').querySelector('details')?.setAttribute('open','')});
    on('near',()=>locate());on('here',inView);on('close',close);
    on('legend',()=>toggle('layers'));
    on('reset',()=>{s.geoRequest++;clearFilters();clearLand();close();update();nationalView()});
    on('focus',()=>focus(!s.focus));
    on('zoom',()=>s.map?.zoomIn(1));on('zoomOut',()=>s.map?.zoomOut(1));
    on('report',()=>report());on('cancelReport',()=>$('reporting').close());
    on('rpin',startPick);on('rgps',()=>locate(true));
    on('cancel',()=>finishPick());on('landmarks',landmarks);
    on('pick-style',()=>changeBase(s.base==='road'?'satellite':'road'));
    on('google',reference);
    on('copyDraft',()=>copy(Object.values(fields()).filter(Boolean).join('\n')));
    $('form').onsubmit=send;
    $('reporting').onclose=()=>s.geoRequest++;
    $('lang').onchange=e=>{
      s.lang=e.target.selectedIndex;try{localStorage.setItem('waterLang',e.target.value)}catch{}
      translate();
    };
    $('query').oninput=e=>{
      s.query=e.target.value;s.limit=50;if(s.coverage){s.coverage=false;drawBoundaries()}
      // A typed name searches all classes by default, even if the map opened on high risk.
      if(s.query&&!s.typing) {s.risks=new Set(levels);s.typing=true}
      if(!s.query)s.typing=false;
      s.pane='browse';update();
    };
    $('query').onfocus=()=>{if(!s.pane)panel('browse')};
    $('query').onkeydown=e=>{if(e.key==='Enter'){e.target.blur();panel('browse')}};
    on('clear',()=>{s.query='';s.typing=false;s.limit=50;s.pane='browse';update();$('query').focus()});
    $('content').onchange=e=>{
      const el=e.target;
      if(el.dataset.risk){
        if(el.checked)s.risks.add(el.dataset.risk);else s.risks.delete(el.dataset.risk);
        if(!s.risks.size){s.risks.add(el.dataset.risk);el.checked=true;return}
      }else if(el.id==='district'){districtSelect(el.value);return}
      else if(el.id==='water')s.type=el.value;
      else if(el.id==='quality')s.quality=el.value;
      else if(el.id==='group')s.cluster=el.checked;
      else if(el.id==='coverage'){s.coverage=el.checked;drawBoundaries()}
      else if(el.id==='croc')s.croc=el.checked;
      else return;
      s.limit=50;
      const opened=$('content').querySelector('details')?.open;
      update(true);if(opened)$('content').querySelector('details')?.setAttribute('open','');
    };
    $('site').addEventListener('click',ev=>{
      const el=ev.target.closest('[data-action]');if(!el)return;
      const v=el.dataset.value,r=s.selected;
      switch(el.dataset.action){
        case 'retry': load(true);break;
        case 'back':panel(s.pane==='safety'&&r?'detail':s.pane==='detail'&&s.previous==='same'?'same':'browse');draw();break;
        case 'details':details(s.rows[+v]);break;
        case 'map':close();if(r?.key)s.map?.setView(latlng(r),r.quality==='verified'?16:13);break;
        case 'safety':s.previous=s.pane;panel('safety');break;
        case 'correction':report(r);break;
        case 'share':share(r);break;
        case 'copy':copy(reportUrl(r));break;
        case 'qr':qr(r);break;
        case 'select':if(s.pane==='insights')clearFilters(true);districtSelect(v);if(mobile()&&!s.picking)panel('browse');else if(s.picking)close();break;
        case 'town':{
          const p=s.towns[+v];clearFilters(true);close();update();s.map?.setView(latlng(p),14);toast(t('placeHint'));break;
        }
        case 'type':clearFilters(true);s.type=v;panel('browse');update();nationalView();break;
        case 'reviewList':s.risks=new Set(levels);s.type='';s.quality='review';s.limit=50;update();break;
        case 'clearAll':clearFilters(true);update();break;
        case 'radius':radius(+v);break;
        case 'more':s.limit+=50;panel('browse',true);break;
        case 'showCoverage':clearFilters(true);s.coverage=true;close();drawBoundaries();nationalView();update();break;
        case 'download':downloadSummary();break;
        case 'about':panel('about');break;
        case 'land':landmarks();break;
        case 'reference':reference();break;
        case 'clearLand':clearLand();panel('layers',true);break;
        case 'base':changeBase(v);panel('layers',true);break;
      }
    });
    document.addEventListener('keydown',e=>{
      if($('reporting').open)return;
      if(e.key==='Escape'){
        if(s.picking)finishPick();else if(s.pane)close();else if(s.focus)focus(false);
      }else if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){e.preventDefault();$('query').focus()}
    });
    document.addEventListener('fullscreenchange',()=>{if(!document.fullscreenElement&&s.focus)focus(false);resizeMap()});
    window.addEventListener('resize',resizeMap);
    window.addEventListener('hashchange',followLink);
    dragHandle();
  }
  function init(){
    try{s.lang=Math.max(0,['en','si','ta'].indexOf(localStorage.getItem('waterLang')))}catch{}
    wire();translate();initMap();load(true);
    if(cfg.dataMode==='googleSheetsCsv'&&cfg.refreshIntervalMs>=60000)setInterval(()=>load(!s.checked),cfg.refreshIntervalMs);
  }
  document.addEventListener('DOMContentLoaded',init);
})();
