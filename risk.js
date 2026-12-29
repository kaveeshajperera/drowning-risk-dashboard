/* All spatial checks run locally. A district match alone never verifies a point. */
(function(root) {
  'use strict';
  const str = v => String(v ?? '').trim();
  const clean = s => str(s).normalize('NFC').toLowerCase().replace(/[\u200b-\u200d\ufeff]/g,'');
  const fold = s => clean(s).replace(/[^\p{L}\p{M}\p{N}]+/gu,'');
  const sound = s => fold(s).replace(/ph/g,'p').replace(/th/g,'t').replace(/dh/g,'d')
    .replace(/w/g,'v').replace(/([a-z])\1+/g,'$1').replace(/y/g,'i');
  function fingerprint(value) {
    // Stable disambiguator for legacy reused IDs. No raw descriptions in links.
    let h=2166136261;
    for (const ch of clean(value).replace(/\s/g,'')) h=Math.imul(h ^ ch.codePointAt(0),16777619);
    return (h>>>0).toString(16);
  }
  const districtKey = v => fold(v).replace('district','').replace('moneragala','monaragala')
    .replace('kurunagela','kurunegala').replace('rathnapura','ratnapura').replace('kegalla','kegalle');
  function district(v) {
    return root.SRI_LANKA_DISTRICTS.find(d=>districtKey(d.name)===districtKey(v))?.name || str(v);
  }
  const inSriLanka=(lat,lng)=>Number.isFinite(lat)&&Number.isFinite(lng)&&lat>=5.7&&lat<=10.1&&lng>=79.3&&lng<=82.2;
  const distance=(a,b)=>{
    const rad=Math.PI/180;
    const h=Math.sin((a.lat-b.lat)*rad/2)**2+Math.cos(a.lat*rad)*Math.cos(b.lat*rad)*Math.sin((a.lng-b.lng)*rad/2)**2;
    return 12742*Math.asin(Math.sqrt(Math.min(1,h)));
  };
  function inside(x,y,ring) {
    let hit=false;
    for (let i=0,j=ring.length-1;i<ring.length;j=i++) {
      const [a,b]=ring[i], [c,d]=ring[j];
      if ((b>y)!==(d>y) && x < (c-a)*(y-b)/(d-b)+a) hit=!hit;
    }
    return hit;
  }
  function polygons(geo) {
    return geo.features.flatMap(f=>{
      const g=f.geometry;
      const name=district(f.properties.name);
      return (g.type==='Polygon'?[g.coordinates]:g.coordinates).map(([ring,...holes])=>{
        const xs=ring.map(a=>a[0]),ys=ring.map(a=>a[1]);
        return {name,ring,holes,x1:Math.min(...xs),x2:Math.max(...xs),y1:Math.min(...ys),y2:Math.max(...ys)};
      });
    });
  }
  const contains=({lat:y,lng:x},p)=>x>=p.x1&&x<=p.x2&&y>=p.y1&&y<=p.y2
    && inside(x,y,p.ring)&&!p.holes.some(r=>inside(x,y,r));
  function areaAt(r,areas) {
    return areas.find(p=>contains(r,p))?.name;
  }
  function validDate(s) {
    const m=/^(\d{4})-(\d\d)-(\d\d)(?:T.*)?$/.exec(str(s));
    if (!m) return '';
    const date=m[0].slice(0,10),t=Date.parse(date+'T00:00:00Z');
    return Number.isFinite(t)&&new Date(t).toISOString().startsWith(date)&&t<=Date.now()+19800000?date:'';
  }
  function guess(v) {
    const x=clean(v);
    return Object.entries({
      falls:/water ?fall|ඇල්ල|அருவி/, sea:/beach|sea\b|coast|ocean|මුහුද|වෙරළ|கடல்/,
      river:/river|stream|\boya\b|ganga|ගඟ|ඔය|ஆறு/, tank:/tank|lake|reservoir|wewa|kulam|වැව|ජලාශ|குளம்|ஏரி/,
      canal:/canal|channel|ඇළ|கால்வாய்/,quarry:/quarr|\bpit\b|ගල්වල|கற்குழி/,well:/\bwell\b|ළිඳ|கிணறு/,
      dam:/\bdam\b|anicut|බැම්ම|அணை/,lagoon:/lagoon|කලපු|களப்பு/,pond:/pond|pool|පොකුණ/
    }).filter(([,re])=>re.test(x)).map(([k])=>k);
  }
  function rowFrom(raw,aliases) {
    const n=Object.create(null);
    for (const [k,v] of Object.entries(raw)) n[fold(k)]=str(v);
    const get=(...keys)=>keys.map(k=>n[k]).find(Boolean)||'';
    const id=get('id','locationid'), name=get('locationname','location','placename','risklocation','site');
    const dist=district(get('district'));
    if (!name||!dist) return null;
    const signature=id+'~'+fingerprint(name);
    const [en='',area='',tags=[],flag='',prior='']=aliases[signature]||[];
    const lat=Number(get('latitude','lat')||NaN),lng=Number(get('longitude','lng','lon')||NaN);
    const lev=fold(get('risklevel','risk','riskcategory','riskclassification'));
    const water=get('waterbodytype','waterbody'), detected=guess(water);
    const privateName=flag==='private'||/නිවස|නිවෙස|මහතා|මහත්මිය|පෞද්ගලික|\b(?:residence|private|mr|mrs|ms)\b|வீடு|\d{7,}|@/i.test(name)||name.length>130;
    const title=privateName?(en||area||dist):name.replace(/\s+/g,' ');
    const status=fold(get('verificationstatus','pinstatus','geocodingstatus'));
    const verifiedOn=validDate(get('verifiedon','lastverified','verificationdate'));
    const documented=['verified','verifiedpin','gpsverified','fieldverified','verifiedgps'].includes(status)&&!!verifiedOn;
    return {id,signature,district:dist,title,en,area,lat,lng,
      fingerprint:prior,flag,privateName,status,verifiedOn,documented,
      update:validDate(get('datasetupdated','lastupdated','updatedat')),
      key:inSriLanka(lat,lng)?lat.toFixed(5)+','+lng.toFixed(5):'',
      risk:/^high(risk(area|location)?)?$/.test(lev)?'high':/^(low|lower)(risk(area|location)?)?$/.test(lev)?'low':'unknown',
      moh:get('moharea','moh'),ds:get('dsdivision','ds'),gn:get('gndivision','gn'),
      water,types:water?(detected.length?detected:['other']):tags.length?tags:guess(en+' '+title),
      croc:['yes','true','1','reported','present','y'].includes(fold(get('crocodilehazard','crocodile','crocodilerisk'))),
      source:get('source'),year:get('reportyear','year'),hazard:get('publichazards','publicremarks'),
      extra:[get('nameen','englishname'),get('namesi','sinhalaname'),get('nameta','tamilname'),get('searchaliases')]
    };
  }
  function prepare(raw,aliases,areas) {
    const rows=raw.map(r=>rowFrom(r,aliases)).filter(Boolean);
    const counts=new Map(),ids=new Map(),keys=new Map();
    for(const r of rows) {
      for(const [dict,k] of [[counts,r.key],[ids,r.id],[keys,r.signature]]) if(k) dict.set(k,(dict.get(k)||0)+1);
    }
    const known=new Map(Object.entries(aliases).filter(([,v])=>v[3]==='mismatch').map(([k,v])=>[k.split('~')[0],v[4]]));
    for(const [i,r] of rows.entries()) {
      r.index=i;
      r.slug=r.id&&keys.get(r.signature)===1?(ids.get(r.id)===1?r.id:r.signature):'';
      r.sharedCount=counts.get(r.key)||0;
      r.shared=r.sharedCount>1;
      const oldMismatch=known.has(r.id)&&known.get(r.id)===fingerprint(r.key);
      const found=r.key&&areaAt(r,areas);
      const mismatch=oldMismatch||(found&&found!==r.district);
      // A sea point or a simplified coastline with no containing district cannot establish a site.
      r.reason=!r.key?'missing':mismatch?'mismatch':!found?'boundary':
        (r.privateName&&(!r.en||r.flag==='private'))?'sensitive':
        (r.flag==='hold'&&!r.documented)||/^(hold|rejected|removed|donotmap|unmapped|underreview|invalid|wrongpin|districtmismatch)/.test(r.status)?'pending':'';
      // Large piles of unverified records often resolve to a town or district centre.
      if(!r.reason && r.sharedCount>=5 && !r.documented)r.reason='shared';
      r.quality=r.reason?'review':r.documented&&!r.shared?'verified':'approx';
      if(r.quality==='review') { r.lat=null; r.lng=null; r.key=''; }
      if(!r.types.length) r.types=['other'];
    }
    return rows;
  }
  function parseCSV(csv) {
    const rows = []; let row = []; let field = ''; let quoted = false;
    for (let i = 0; i < csv.length; i++) {
      const c = csv[i];
      if (c === '"') {
        if (quoted && csv[i+1] === '"') { field += '"'; i++; }
        else quoted = !quoted;
      } else if (c === ',' && !quoted) { row.push(field); field = ''; }
      else if ((c === '\r' || c === '\n') && !quoted) {
        if (c === '\r' && csv[i+1] === '\n') i++;
        row.push(field); field = '';
        if (row.some(v => str(v) !== '')) rows.push(row);
        row = [];
      } else field += c;
    }
    if (field !== '' || row.length) {
      row.push(field); if (row.some(v => str(v) !== '')) rows.push(row);
    }
    if (!rows.length) return [];
    const headings = rows.shift().map((v,i) => i === 0 ? v.replace(/^\uFEFF/,'').trim() : v.trim());
    return rows.map(fields => Object.fromEntries(headings.map((h,i) => [h, fields[i] ?? ''])));
  }
  function dictionary(translations) {
    const words=new Map();
    const add=(list)=>{
      const variants=list.filter(Boolean).map(fold);
      for(const v of variants) {
        if(!words.has(v)) words.set(v,new Set());
        for(const other of variants) words.get(v).add(other);
      }
    };
    for(const [en,alt] of Object.entries(translations))add([en,...alt]);
    [['Ratnapura','Rathnapura','ரத்தினபுரி'],['Pinnawala','Pinnawela'],['Hiriketiya','Hiriketiya Beach','Hirikatiya','Hiriketiye','ஹிரிகெட்டியா'],
     ['Dickwella','Dikwella'],['Pihimbiya','Pehembiya'],['Kurunegala','Kurunagela'],['Monaragala','Moneragala'],
     ['Ganga','River','ගඟ','ගංගාව','ஆறு'],['Maha Oya','Ma Oya','Maaoya','මා ඔය','மா ஓயா'],['Bridge','පාලම','பாலம்'],
     ['Kandy','නුවර','மகநுவர'],['Ambepussa','Ambepusa','அம்பேபுஸ்ஸ','අඹේපුස්ස','அம்பேபுசா'],
     ['Wewa','වැව','Tank','குளம்','Kulam'],['Ella','ඇල්ල','அருவி','Waterfall'],['Beach','මුහුදු','වෙරළ','கடற்கரை']].forEach(add);
    return words;
  }
  function terms(q,words) {
    const expand=term=>{
      const group=words.get(fold(term));
      return new Set([sound(term),...[...(group||[])].map(sound)].filter(Boolean));
    };
    const parts=clean(q).split(/[^\p{L}\p{M}\p{N}]+/u).filter(Boolean).slice(0,10);
    const phrase=expand(q);
    const phrases=parts.map(expand);
    return hay=>!parts.length||[...phrase].some(k=>hay.includes(k))||phrases.every(group=>[...group].some(k=>hay.includes(k)));
  }
  root.Risk={parseCSV,prepare,polygons,distance,terms,dictionary,district,areaAt,inSriLanka,fold,sound};
})(typeof window==='undefined'?globalThis:window);
