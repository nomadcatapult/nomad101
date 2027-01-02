'use strict';

(() => {
  const epsilon = 1e-7;
  const clamp = (n, a, b) => Math.min(b, Math.max(a, n));
  const byPosition = (a,b) => a.x-b.x || a.y-b.y || a.r-b.r;
  const clearance=(x,y,w,h,r)=>Math.hypot(Math.max(0,Math.abs(x)-w),Math.max(0,Math.abs(y)-h))-r;
  function intersects(body,root) {
    const a=(body.angle??0)*Math.PI/180,c=Math.cos(a),s=Math.sin(a);
    const x=root.x-body.x,y=root.y-body.y;
    return clearance(c*x+s*y,c*y-s*x,body.halfX,body.halfY,root.radius)<-epsilon;
  }

  // Calculate the landing only. While held, the item follows the pointer.
  // In the item's local axes each circular obstacle excludes a rounded
  // rectangle of possible centres. The closest exposed boundary is either
  // a projection onto a face or arc, or where two boundaries intersect.
  function resolve(body, roots, previous) {
    const {x,y,halfX:w,halfY:h,angle=0} = body;
    const free = {x,y,adjusted:false};
    if (!roots.length) return free;
    const c = Math.cos(angle*Math.PI/180), s = Math.sin(angle*Math.PI/180);
    const local = (dx,dy,r) => ({x:c*dx+s*dy,y:c*dy-s*dx,r});
    const obstacles = [];
    function gap(a,px,py) {
      return clearance(px-a.x,py-a.y,w,h,a.r);
    }
    let blocked = false;
    for (const root of roots) {
      if (!(root.radius>0)) continue;
      const a = local(root.x-x,root.y-y,root.radius);
      if (gap(a,0,0)<-epsilon) blocked = true;
      obstacles.push(a);
    }
    if (!blocked) return free;

    // Prefer staying on the same side near a tie, never sticking to a
    // previous position. The closest point on that side follows the drag.
    const last = previous?.adjusted && local(previous.x-x,previous.y-y);
    const band = last ? Math.min(4,Math.min(w,h)*.1) : 0;
    const alignment = last && .9*Math.hypot(last.x,last.y);
    let best = Infinity, point, retained = Infinity, nearby;
    function offer(px,py) {
      const d = Math.hypot(px,py);
      if (d>best+band+epsilon) return;
      for (const a of obstacles) if (gap(a,px,py)<-epsilon) return;
      if (d<best-epsilon) {
        best = d;
        point = {x:px,y:py};
      }
      if (last && d<retained && px*last.x+py*last.y>alignment*d) {
        retained = d;
        nearby = {x:px,y:py};
      }
    }

    obstacles.sort(byPosition);
    const corners = [];
    for (const a of obstacles) {
      if (gap(a,0,0)>best+band) continue;
      const dx = Math.max(0,Math.abs(a.x)-w), dy = Math.max(0,Math.abs(a.y)-h);
      if (dx && dy) {
        const k = 1-a.r/Math.hypot(dx,dy);
        offer(Math.sign(a.x)*dx*k,Math.sign(a.y)*dy*k);
      }
      for (const sign of [-1,1]) {
        offer(a.x+sign*(w+a.r),clamp(0,a.y-h,a.y+h));
        offer(clamp(0,a.x-w,a.x+w),a.y+sign*(h+a.r));
        for (const side of [-1,1]) corners.push({x:a.x+sign*w,y:a.y+side*h,r:a.r,owner:a});
      }
    }

    // Straight edges against other edges and corner circles. The inward
    // portions of full circles are rejected by the common gap test.
    const close = obstacles.filter(a=>gap(a,0,0)<=best+band+epsilon);
    for (const a of close) for (const sign of [-1,1]) {
      const X = a.x+sign*(w+a.r), Y = a.y+sign*(h+a.r);
      for (const b of close) {
        if (a===b || Math.abs(X-b.x)>w) continue;
        for (const side of [-1,1]) {
          const py = b.y+side*(h+b.r);
          if (Math.abs(py-a.y)<=h) offer(X,py);
        }
      }
      for (const b of corners) {
        if (a===b.owner) continue;
        const dx = X-b.x, dy = Y-b.y;
        if (Math.abs(dx)<=b.r) {
          const t = Math.sqrt(Math.max(0,b.r*b.r-dx*dx));
          if (Math.abs(b.y+t-a.y)<=h) offer(X,b.y+t);
          if (Math.abs(b.y-t-a.y)<=h) offer(X,b.y-t);
        }
        if (Math.abs(dy)<=b.r) {
          const t = Math.sqrt(Math.max(0,b.r*b.r-dy*dy));
          if (Math.abs(b.x+t-a.x)<=w) offer(b.x+t,Y);
          if (Math.abs(b.x-t-a.x)<=w) offer(b.x-t,Y);
        }
      }
    }
    for (let i=0;i<corners.length;i++) {
      const a = corners[i];
      if (Math.hypot(a.x,a.y)>best+band+a.r+epsilon) continue;
      for (let j=0;j<i;j++) {
        const b = corners[j];
        if (a.owner===b.owner) continue;
        const dx=b.x-a.x, dy=b.y-a.y, d=Math.hypot(dx,dy);
        if (!d || d>a.r+b.r || d<Math.abs(a.r-b.r)) continue;
        const u=(d*d+a.r*a.r-b.r*b.r)/(2*d);
        const v=Math.sqrt(Math.max(0,a.r*a.r-u*u));
        for (const sign of [-1,1]) offer(a.x+(dx*u-sign*dy*v)/d,a.y+(dy*u+sign*dx*v)/d);
      }
    }
    const p = nearby && retained<=best+band ? nearby : point;
    return {x:x+c*p.x-s*p.y,y:y+s*p.x+c*p.y,adjusted:true};
  }

  // Relative to a printed 190 x 304 card. Areal density and drag are
  // independent: heavier paper transfers more momentum but need not slide less.
  const referenceArea=190*304;
  const density=Object.freeze({card:1,sheet:.32,note:.18});
  const drag=Object.freeze({table:1,paper:1,card:1,wood:.91,leather:1.42,sheet:1.09,map:1.24,note:1.05});
  const materials=Object.freeze({
    mass(kind,width=190,height=304) {
      const area=width*height;
      const scale=Number.isFinite(area) && width>0 && height>0 ? area/referenceArea : 1;
      return (Object.hasOwn(density,kind) ? density[kind] : 1)*scale;
    },
    friction(kind) { return Object.hasOwn(drag,kind) ? drag[kind] : 1; },
  });
  Object.assign(globalThis.NomadContactCore ??= {}, {resolve,intersects,materials});
})();

;
'use strict';

(() => {
  // Station rectangles use the unrotated upper-left corner and a yaw in degrees.
  function toLocal(rect, point) {
    const a = (rect.angle ?? 0) * Math.PI / 180;
    const c = Math.cos(a), s = Math.sin(a);
    const dx = point.x - (rect.x + rect.width/2), dy = point.y - (rect.y + rect.height/2);
    return {x:rect.width/2 + dx*c + dy*s, y:rect.height/2 - dx*s + dy*c};
  }

  // A terrain provider can replace the zero plane inside a tile, including
  // below the desk. It returns a ray hit {surfaceId,z,point,local}, or null.
  // Only trusted scene code supplies providers. Saved layouts contain data only.
  function pick(screen, camera, supports, terrain) {
    let best = terrain?.(screen,camera);
    let height = best?.z ?? 0;
    for (const {surfaceId,rect} of supports) {
      if (!rect || !Number.isFinite(rect.elevation) || rect.elevation < height ||
          (best && rect.elevation === height) || !(rect.width > 0 && rect.height > 0)) continue;
      // Under a tilted camera, each support intersects a different world point.
      const point = camera.toWorld(screen,rect.elevation);
      const local = toLocal(rect,point);
      if (local.x >= 0 && local.x <= rect.width && local.y >= 0 && local.y <= rect.height) {
        height = rect.elevation;
        best = {surfaceId,z:height,point,local,rect};
      }
    }
    if (best) return best;
    const point = camera.toWorld(screen,0);
    return {surfaceId:'table',z:0,point,local:point};
  }

  // Records are measured from the stock's upper left. Keep a rider fixed to
  // the same grain when the centre changes during a trim from either side.
  function carry(riders, original, next, rect) {
    const dx = (next.width-original.width)/2 + (original.grainX??0)-(next.grainX??0);
    const dy = (next.height-original.height)/2 + (original.grainY??0)-(next.grainY??0);
    const a = (rect.angle??0)*Math.PI/180, c=Math.cos(a), s=Math.sin(a);
    const poses = new Map(), changes = [];
    for (const {item,local,radius} of riders) {
      const x=local.x+dx, y=local.y+dy;
      if (Math.min(x,y,rect.width-x,rect.height-y)+1e-6<radius) return;
      if (Math.abs(dx)>1e-6 || Math.abs(dy)>1e-6) changes.push({id:item.id,x,y});
      const u=x-rect.width/2, v=y-rect.height/2;
      poses.set(item.id,{...item,x:rect.x+rect.width/2+u*c-v*s,y:rect.y+rect.height/2+u*s+v*c,
        z:rect.elevation,yaw:local.yaw+(rect.angle??0)});
    }
    return {poses,changes};
  }

  window.NomadWorldSupport = Object.freeze({pick,toLocal,carry});
})();

;
'use strict';
window.createTableStorage = function(onUnavailable,prefix='') {
  // Read a private snapshot before the first write, including records the UI
  // loads lazily. A losing tab must never export a mixture of two desks.
  const cache=new Map(), baseline=new Map();
  const pending=[];
  let reason,changed,notify,release,lockRequest,epoch=0;
  function fail(kind){
    if(reason)return;
    reason=kind;
    pending.length=0;
    release?.();
    queueMicrotask(()=>{onUnavailable();notify?.(kind);});
  }
  function read(key){
    if(!cache.has(key) && !reason){
      try{
        const value=window.localStorage.getItem(prefix+key);
        baseline.set(key,value);
        cache.set(key,value);
      }catch{fail('access');}
    }
    return cache.get(key) ?? null;
  }
  function matches(){
    for(const [key,value] of baseline){
      if(window.localStorage.getItem(prefix+key)!==value)return false;
    }
    return true;
  }
  function commit(key,value){
    if(reason)return;
    try{
      if(!matches())return fail('conflict');
      if(value===baseline.get(key))return;
      if(value===null)window.localStorage.removeItem(prefix+key);
      else window.localStorage.setItem(prefix+key,value);
      baseline.set(key,value);
    }catch(e){fail(e.name==='QuotaExceededError'?'quota':'access');}
  }
  function write(key,value){
    read(key);
    cache.set(key,value);
    if(release)commit(key,value);
    else if(!reason)pending.push([key,value]);
    changed?.(key);
  }
  // The synchronous table API can run during startup. Hold writes until
  // ownership is known and replay in order (including station journals).
  function acquire(){
    const ticket=++epoch;
    if(reason)return;
    if(!window.navigator?.locks)return fail('access');
    lockRequest=window.navigator.locks.request('nomad101.desk:'+prefix,{ifAvailable:true},lock=>{
      if(ticket!==epoch || reason)return;
      if(!lock || !matches())return fail('conflict');
      return new Promise(resolve=>{
        release=resolve;
        for(const entry of pending.splice(0))commit(...entry);
      });
    }).catch(()=>{if(ticket===epoch)fail('access');});
  }
  const file=window.NomadDeskFile;
  if(file){
    for(const key of [...file.keys,file.resumeKey])read(key);
    acquire();
  }else{
    // Standalone storage adapter without a workspace.
    release=()=>{};
  }
  window.addEventListener?.('storage',event=>{
    if(event.key===null || (event.key.startsWith(prefix) && baseline.has(event.key.slice(prefix.length)))){
      try{if(!matches())fail('conflict');}catch{fail('access');}
    }
  });
  window.addEventListener?.('pagehide',()=>{
    // Workspace flushes synchronously in its own pagehide listener.
    epoch++;release?.();release=undefined;
  });
  window.addEventListener?.('pageshow',event=>{
    if(!event.persisted || release || !lockRequest)return;
    // A rapid return can race the browser releasing this same document's lock.
    const ticket=epoch;
    lockRequest.then(()=>{if(ticket===epoch && !release)acquire();});
  });
  return {
    storage:{getItem:read,setItem:(key,value)=>write(key,String(value)),removeItem:key=>write(key,null)},
    observe(fn){changed=fn;},
    onFailure(fn){notify=fn;if(reason)fn(reason);},
    get unavailable(){return !!reason;},
    get reason(){return reason;},
    get writable(){return !!release && !reason;},
  };
};


;
'use strict';

(() => {
  const maxBytes = 1024 * 1024;
  const prefix = 'nomad101.table.';
  const keys = Object.freeze([...['positions.v1.placements.v4','positions.v1.book-binding.v1',
    'station-pose.v1.book','station-pose.v1.wood','station-pose.v1.periodic','world-map.pose.v1',
    'plantings.v1','periodic-sheet.v1','salt-site.v1'].map(key => prefix + key),'nomad101.notes.v1',
    'nomad101.terrain.v1','nomad101.saltern.v1','nomad101.landscape.v1','nomad101.personal.v1','nomad101.space.v1']);
  const format = 'nomad101.desk';
  const check = ok => { if (!ok) throw new TypeError('Invalid Nomad101 desk'); };
  const record = v => v !== null && typeof v === 'object' && !Array.isArray(v);
  const one = (...choices) => v => choices.includes(v);
  const optional = test => v => v === undefined || test(v);
  const nullable = test => v => v === null || test(v);
  const number = (min,max) => v => Number.isFinite(v) && v >= min && v <= max;
  const index = v => Number.isInteger(v) && number(0,2047)(v);
  const coord = number(-100000,100000);
  const dimension = number(1,20000);
  const bool = one(true,false);
  const bookId = one('atlas','recipes','diary');
  const token = v => typeof v === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,95}$/.test(v)
    && !Object.hasOwn(Object.prototype,v) && v !== 'prototype';
  const list = (test,max) => v => Array.isArray(v) && v.length <= max && v.every(test);
  const tuple = size => v => list(coord,size)(v) && v.length === size;
  const point = tuple(4);
  const unique = values => new Set(values).size === values.length;
  // Closed schemas bound nesting without traversing arbitrary user trees.
  const shape = fields => v => record(v) && Object.keys(v).every(k => Object.hasOwn(fields,k))
    && Object.entries(fields).every(([k,test]) => test(v[k]));
  const dict = (key,value,max) => v => record(v) && Object.keys(v).length <= max
    && Object.entries(v).every(([k,item]) => key(k) && value(item));
  const xy = {x:coord,y:coord};
  const station = {...xy,yaw:coord};
  const version = one(1);
  const boundedText = max => text => typeof text==='string' && text.length<=max;
  const paragraph = boundedText(1000);
  const localeKey = one('ru','en','es','id');
  const translations = max => optional(dict(localeKey,text=>typeof text==='string' && text.length<=max,4));
  const sectionId = value=>typeof value==='string' && /^s-[a-zA-Z0-9_-]{1,30}$/.test(value);
  const section = shape({
    id:sectionId,title:boundedText(48),titles:translations(48),
    levels:value=>list(paragraph,11)(value) && value.length>0,
  });
  // The root starts at body. A section's first paragraph is its own level zero.
  function withinArticleBudget({body,levels=[],sections=[]}){
    if(!unique(sections.map(item=>item.id)))return false;
    let length=body.length;
    for(const text of levels)length+=text.length;
    for(const item of sections)for(const text of item.levels)length+=text.length;
    return length<=12000;
  }
  // Closed sheets carry no visibility, text or parent links.
  // Keep it separate from journals so closing twenty leaves never consumes
  // the import budget reserved for live 3D objects.
  const readingPose=shape({...xy,elevation:number(0,300),rotation:number(-Math.PI,Math.PI),
    beneath:optional(dict(token,tuple(3),512))});
  const readingSize=id=>{
    const size=shape({id,section:token,locale:one('ru','en','id','es'),
      w:number(230,1080),h:number(124,900),pose:optional(readingPose)});
    return value=>size(value) && (value.section!=='root' || value.h>=178);
  };
  const readingKey=({id,section,locale})=>JSON.stringify([id,section,locale]);
  function readingSizes(){
    const sizes=new Map();
    function put(id,section,locale,size,rect=size?.pose){
      const entry={id,section,locale,w:size?.w,h:size?.h};
      if(rect){
        const pose={x:rect.x,y:rect.y,elevation:rect.elevation,rotation:rect.rotation??0,...(rect.beneath && Object.keys(rect.beneath).length && {beneath:rect.beneath})};
        if(readingPose(pose))entry.pose=pose;
      }
      if(!readingSize(token)(entry) || section==='root' && entry.w<275)return;
      const key=readingKey(entry);
      sizes.delete(key);sizes.set(key,entry);
      if(sizes.size>512)sizes.delete(sizes.keys().next().value);
    }
    return {put,
      get(id,section,locale){
        const item=sizes.get(readingKey({id,section,locale}));
        return item && {w:item.w,h:item.h,...(item.pose && {pose:{...item.pose},rotation:item.pose.rotation,exact:true})};
      },
      list:()=>[...sizes.values()],
      load(items,byId){
        sizes.clear();
        if(Array.isArray(items))for(const row of items.slice(-512)){
          if(row && byId.has(row.id))put(row.id,row.section,row.locale,row);
        }
      }};
  }
  // Keep the importer synchronous even on desks without the experimental renderer.
  const integer = (min,max) => v => Number.isInteger(v) && v>=min && v<=max;
  // Personal sheets belong to their author record, not to the catalogue
  // journal list. The card's own x/y/angle remain its return pose in a pocket.
  const personalSheet=shape({
    section:value=>value==='root'||sectionId(value),
    w:number(230,1080),h:number(124,900),pose:optional(readingPose),
    level:optional(integer(0,10)),open:optional(bool),
  });
  const personalLayout=shape({open:bool,sheets:list(personalSheet,9)});
  function personalTitle(row,language){
    const text=localeKey(language) && row?.titles?.[language];
    return typeof text==='string' && text.trim() ? text : row?.title ?? '';
  }
  function levelLimit(row,id){
    if(id==='root')return row.levels?.length??0;
    const part=row.sections?.find(item=>item.id===id);
    return part ? part.levels.length-1 : -1;
  }
  function validLayout(layout){
    return personalLayout(layout) && unique(layout.sheets.map(s=>s.section)) &&
      layout.sheets.every(s=>s.section!=='root'||(s.w>=275 && s.h>=178));
  }
  const personalStateFields={levels:optional(list(paragraph,10)),sections:optional(list(section,8)),
    titles:translations(90),layout:optional(validLayout),bookId:optional(bookId)};
  function validSheetLinks(row){
    const {layout}=row;
    return (row.bookId===undefined || row.inBook===true) &&
      (layout===undefined || (!(row.inBook && layout.open) &&
      layout.sheets.every(s=>(s.level??0)<=levelLimit(row,s.section))));
  }
  function validPersonalState(row){
    return record(row) && Object.entries(personalStateFields).every(([k,test])=>test(row[k])) &&
      unique((row.sections??[]).map(part=>part.id)) && validSheetLinks(row);
  }
  // Only for local edits. Import rejects invalid links rather than repairing
  // them silently. A snapshot must not share nested pose data with the reader.
  function personalReading(row,layout=row.layout){
    if(!validLayout(layout))return;
    const saved=JSON.parse(JSON.stringify(layout));
    if(row.inBook)saved.open=false;
    saved.sheets=saved.sheets.filter(s=>{
      const last=levelLimit(row,s.section);
      if(last<0)return false;
      if(s.level!==undefined)s.level=Math.min(s.level,last);
      return true;
    });
    return saved;
  }
  const terrain = shape({version,tiles:list(integer(-4,7),61),rock:nullable(integer(0,60))});
  const saltern = shape({version,mask:integer(0,7),gate:bool,supply:bool,wet:bool,crust:optional(bool),bank:list(integer(-1,3),2)});
  function constructionLines(lines){
    let budget=1536,length=0;
    const walls=lines.every(Array.isArray);
    if(lines.length>96)return false;
    for(const entry of lines){
      const line=walls?entry:entry.points;
      if(line.length<4||line.length%2||(budget-=line.length/2)<0)return false;
      for(let k=2;k<line.length;k+=2){
        const d=Math.hypot(line[k]-line[k-2],line[k+1]-line[k-1]);
        if(!d||walls&&(length+=d)>24000)return false;
      }
    }
    return true;
  }
  const buildPoints=list(integer(-320,320),3072);
  // The file reader also runs on ordinary desks without the 3D editor.
  // Keep these bounds in sync with validHouses and validPlants.
  function house(v){
    if(!Array.isArray(v)||![3,6].includes(v.length))return false;
    const [x,y,t,w=32,h=0,r=0]=v;
    return integer(-288,288)(x)&&integer(-288,288)(y)&&integer(0,3)(t)&&
      integer(32,68)(w)&&w%4===0&&integer(0,2)(h)&&integer(0,2)(r)&&Math.abs(t%2?y:x)+w/2+4<=320;
  }
  function separated(houses){
    return houses.every((item,i)=>{
      const [x,y,t,w=32]=item;
      return houses.slice(0,i).every(other=>{
        const [a,b,s,v=32]=other;
        const across=Math.abs(t%2?y-b:x-a),along=Math.abs(t%2?x-a:y-b);
        if((item.length===6||other.length===6)&&t===s&&!along&&across===(w+v)/2+2)return true;
        return Math.hypot(a-x,b-y)>=60+(w+v-64)/2;
      });
    });
  }
  const landscapePlant=p=>Array.isArray(p)&&p.length===3&&integer(-315,315)(p[0])&&integer(-315,315)(p[1])&&integer(0,1)(p[2]);
  const landscape = shape({version,heights:list(integer(8,138),4225),
    paths:list(list(integer(-320,320),2048),128),
    roads:optional(list(shape({width:integer(12,56),points:buildPoints}),96)),
    walls:optional(list(buildPoints,96)),houses:optional(list(house,32)),plants:optional(list(landscapePlant,160)),
    sources:list(pair=>Array.isArray(pair)&&pair.length===2&&integer(0,4224)(pair[0])&&integer(9,139)(pair[1]),32)});
  function validLandscape(v) {
    if(!landscape(v)||v.heights.length!==4225||!unique(v.sources.map(pair=>pair[0])))return false;
    if(!constructionLines(v.walls??[])||!constructionLines(v.roads??[]))return false;
    if(!separated(v.houses??[])||!unique((v.plants??[]).map(([x,y])=>x*1024+y)))return false;
    let points=0;
    for(const path of v.paths){
      if(path.length<4||path.length%2||(points+=path.length/2)>1024)return false;
      for(let k=2;k<path.length;k+=2){
        const d=(path[k]-path[k-2])**2+(path[k+1]-path[k-1])**2;
        if(!d||d>144)return false;
      }
    }
    return true;
  }
  const stations = list(s => typeof s === 'string' && s.length <= 256 && /^[0-9eE+.,-]+$/.test(s)
    && s.split(',').length === 8 && s.split(',').every(n => n && coord(Number(n))),128);

  function validDeck(deck,id) {
    const placement = v => v?.kind === 'desk' ? shape({kind:one('desk'),point})(v)
      : shape({kind:one('pocket'),slot:index,lastPoint:point,userStored:optional(bool)})(v);
    const entry = shape({id,slot:index,point,stations:optional(stations)});
    const pair = v => Array.isArray(v) && v.length === 2 && id(v[0]) && point(v[1]);
    const support = shape({stations,cards:list(pair,512)});
    if (!shape({version:one(4),placements:dict(id,placement,512),slots:list(nullable(id),2048),
      batch:optional(shape({entries:list(entry,512),bookPose:optional(shape(station))})),
      deckOrder:optional(list(id,512)),
      mapReturns:optional(dict(id,shape({point,support:optional(support)}),512))})(deck)) return false;
    const homes = deck.slots.filter(Boolean);
    const batch = deck.batch?.entries;
    return homes.length > 0 && unique(homes) && Object.entries(deck.placements).every(([key,p]) =>
      p.kind === 'desk' ? homes.includes(key) : deck.slots[p.slot] === key) &&
      (!deck.deckOrder || unique(deck.deckOrder) && deck.deckOrder.every(key => deck.placements[key]?.kind === 'pocket')) &&
      (!batch || batch.length > 0 && unique(batch.map(e => e.id)) && batch.every(e => deck.slots[e.slot] === e.id));
  }

  function validScene(scene,id) {
    const beneath = optional(dict(id,tuple(3),512));
    const rect = shape({...xy,width:dimension,height:dimension,elevation:optional(coord),beneath});
    const range = shape({sourceId:token,from:Number.isSafeInteger,to:Number.isSafeInteger});
    const sheetSize=min=>optional(shape({w:number(230,1080),h:number(min,900),exact:optional(bool),rotation:optional(number(-Math.PI,Math.PI))}));
    const leafSize=sheetSize(124),originalSize=sheetSize(178);
    const page = shape({ranges:list(r => range(r) && r.from >= 0 && r.from < r.to && r.to <= 1000000,64),
      flow:one('one','pair','stack'),format:token,extraHeight:optional(number(-2000,2000)),
      habitat:originalSize,leafSize});
    const sheet = shape({...xy,elevation:optional(coord),beneath,format:optional(token),
      parent:optional(token),side:optional(one('top','down','left','right','bottom','up')),docked:bool,
      branchParent:optional(token),sourceParent:optional(token),manual:optional(bool),reserves:optional(list(rect,8)),
      reserveOrigin:optional(shape({sheet:rect,parent:rect}))});
    const growthData = shape({sourceId:optional(token),part:v => v === -1 || index(v),layout:token,
      locale:optional(token),rootHeight:optional(dimension),rootWidth:optional(dimension),
      pages:optional(list(page,128)),sheets:optional(dict(token,sheet,128))});
    function growth(value) {
      if (!growthData(value)) return false;
      const sheets = value.sheets ?? {};
      for (const key of Object.keys(sheets)) {
        for (const field of ['parent','branchParent','sourceParent']) {
          const seen = new Set();
          let current = key;
          while (current && Object.hasOwn(sheets,current)) {
            if (seen.has(current)) return false;
            seen.add(current);
            current = sheets[current][field] ?? (field==='sourceParent' ? 'root' : sheets[current].parent);
          }
        }
      }
      return true;
    }
    const pose = shape({...xy,zoom:number(.1,2.8),zoomTilt:number(0,1),
      manualPitch:number(-67,67),side:number(-Math.PI/6,Math.PI/6),roll:number(-180,180),
      azimuth:optional(number(-Math.PI,Math.PI))});
    const origin = shape({...xy,mapReading:optional(pose),below:optional(bool),sheetPosition:optional(shape(xy)),stockUnit:optional(one(34,38)),
      gridReserve:optional(rect),elevation:optional(coord),beneath,rootSize:originalSize});
    const journal = shape({id,origin,backToSalt:optional(bool),insertOpen:optional(bool),
      lowerOpen:optional(bool),growth:optional(growth),folded:optional(bool)});
    return shape({pose,view:one('desk','free','map','salt','paper','periodic','book'),flatView:bool,
      paperSizes:optional(list(readingSize(id),512)),
      hideZoomForMap:bool,hideZoomForPaper:optional(bool),mappedArticle:optional(id),selected:optional(id),active:optional(id),
      bookActive:bool,bookSelection:optional(nullable(index)),journals:list(journal,64)})(scene)
      && unique(scene.journals.map(item => item.id))
      && scene.journals.every(j=>!j.folded || (j.id!==scene.active && j.origin.sheetPosition && Array.isArray(j.growth?.pages)));
  }

  function decode(text,ids) {
    check(typeof text === 'string' && text.length <= maxBytes && new TextEncoder().encode(text).length <= maxBytes);
    const data = JSON.parse(text);
    check(shape({format:one(format),version,scene:record,entries:record})(data));
    const {scene,entries} = data;
    const catalog = new Set(ids);
    const id = v => token(v) && catalog.has(v);
    check(validScene(scene,id) && Object.hasOwn(entries,keys[0]));
    // Apply a scene-wide budget before any article can be loaded or rendered.
    let sheets=0, ranges=0;
    for(const journal of scene.journals){
      const pages=journal.growth?.pages ?? [];
      const sized=pages.filter(page=>page.habitat);
      if(sized.length)check(journal.id==='butterfly-pea' && sized.length===1 &&
        sized[0].ranges.length===1 && sized[0].ranges[0].sourceId==='habitat');
      sheets+=1+Math.max(pages.length,Object.keys(journal.growth?.sheets ?? {}).length);
      for(const page of pages)ranges+=page.ranges.length;
    }
    // Bound concurrent article restores independently of continuation sheets.
    check(scene.journals.length<=20 && sheets<=48 && ranges<=192);
    const plant = shape({...xy,id:v => token(v) && /^[a-z0-9-]{1,80}$/.test(v),cardId:id,
      surfaceId:one('wood','table'),scale:optional(number(.5,1.8)),yaw:optional(coord)});
    const fixed = shape({version,...station});
    const validators = [
      v => validDeck(v,id),
      shape({open:bool,category:token,page:index,slot:nullable(index),bookId:optional(bookId)}),
      fixed,
      v => fixed(v) || shape({version,...station,width:number(200,3800),height:number(160,2300),
        grainX:optional(coord),grainY:optional(coord),thickness:optional(number(8,248)),
        material:optional(one('walnut','oak','ash','rosewood','black-marble','white-marble',
          'green-marble','slate','granite','sandstone','brass','steel'))})(v),
      fixed,
      shape({version,...station,folded:bool,tools:optional(v=>record(v)&&Object.keys(v).length>0&&
        Object.entries(v).every(([key,p])=>['ruler','compass'].includes(key)&&(tuple(2)(p)||tuple(3)(p)&&Math.abs(p[2])<=180)&&
          Math.hypot(p[0]-2578.5/2,p[1]-1148.85/2)<=(key==='ruler'?3600.001:1750.001)))}),
      v => shape({version,plants:list(plant,256)})(v) && unique(v.plants.map(p => p.id)),
      shape({version,folded:bool,atomicNumber:nullable(n => Number.isInteger(n) && n >= 1 && n <= 118),level:one(1,2,3)}),
      shape({version,mode:one('free','pinned','away'),anchor:shape(xy),selected:nullable(token),
        tokens:optional(value=>window.NomadSaltProcess?.validLayout?.(value) === true)}),
      list(v=>shape({...xy,title:v=>typeof v==='string' && v.length<=90,
        body:v=>typeof v==='string' && v.length<=4000,card:bool,
        width:optional(number(220,1200)),height:optional(number(160,1200)),
        angle:optional(number(-180,180)),cardOrder:optional(coord),
        leaves:optional(list(shape({...xy,slot:index,angle:optional(number(-180,180)),cardOrder:optional(coord)}),8))
      })(v) && (!v.leaves || v.card && unique(v.leaves.map(l=>l.slot)) &&
        v.leaves.every(l=>l.slot<(v.body.match(/^##[ \t]+\S/gm)?.length??0))),64),
      v=>terrain(v) && v.tiles.length===61 && (v.rock===null || v.tiles[v.rock]>=-2),
      v=>saltern(v) && v.bank.length===2 && (!v.gate || Boolean(v.mask&2)) && !(v.wet && v.crust),
      validLandscape,
      v=>list(shape({id:token,kind:one('card','article','recipe'),title:s=>typeof s==='string'&&s.length<=90,
        body:s=>typeof s==='string'&&s.length<=4000,...xy,angle:coord,width:number(190,1200),
        ...personalStateFields,
        articleKind:optional(one('article','recipe')),inBook:optional(bool),
        card:optional(one(true)),pattern:optional(one('leaf','sun','wave')),
        color:optional(s=>typeof s==='string'&&/^#[a-f0-9]{6}$/i.test(s)),
        image:optional(s=>typeof s==='string'&&s.length<=64000&&/^data:image\/jpeg;base64,\/9j\/[a-z0-9+/]+={0,2}$/i.test(s)),
        height:number(160,1200),cardOrder:optional(coord)}),64)(v) && unique(v.map(item=>item.id)) &&
        v.every(withinArticleBudget) && v.every(validSheetLinks) &&
        // Legacy text-only "card" rows have no cover. A personal pocket is
        // carried by the covered row itself, never by a catalog slot.
        v.every(item=>(item.inBook===undefined && item.articleKind===undefined) ||
          (item.kind==='card' && item.card===true && item.width===190 && item.height===304)) &&
        v.every(item=>item.card?!!item.pattern && !!item.color:
          item.width>=220 && !item.pattern && !item.color && !item.image) &&
        v.reduce((sum,item)=>sum+(item.image?.length||0),0)<=450000,
      v=>window.NomadSpace?.valid(v)===true,
    ];
    for (const [key,raw] of Object.entries(entries)) {
      const validate = validators[keys.indexOf(key)];
      check(validate && typeof raw === 'string');
      const value = JSON.parse(raw);
      check(validate(value));
      entries[key] = JSON.stringify(value);
    }
    return {scene,entries};
  }

  // Older file readers reject unknown keys. Keep the layout, reopen it on import.
  function portableScene(scene) {
    const {paperSizes,hideZoomForPaper,...base}=scene;
    return {...base,journals:scene.journals.map(({folded,...journal})=>{
      if(journal.origin?.mapReading || journal.origin?.rootSize || journal.origin?.beneath){
        const {rootSize,beneath,mapReading,...origin}=journal.origin;
        journal.origin=origin;
      }
      if(journal.growth?.pages?.some(page=>page.habitat||page.leafSize)){
        journal.growth={...journal.growth,pages:journal.growth.pages.map(({habitat,leafSize,...page})=>page)};
      }
      return journal;
    })};
  }

  function encode(scene,storage,ids,includeNotes=true) {
    const entries = {};
    for (const key of keys) {
      if(!includeNotes && ['nomad101.notes.v1','nomad101.personal.v1','nomad101.space.v1'].includes(key))continue;
      const value = storage.getItem(key);
      if (value != null) entries[key] = value;
    }
    const text = JSON.stringify({format,version:1,scene,entries});
    decode(text,ids);
    return text;
  }
  // Treat browser history as untrusted input, just like uploaded files.
  function historyPair(old,text,ids) {
    const pair=[];
    for(const candidate of [text,old?.latest,old?.previous]){
      if(!candidate || pair.includes(candidate))continue;
      try { decode(candidate,ids); }
      catch { continue; }
      pair.push(candidate);
      if(pair.length===2)break;
    }
    return {latest:pair[0],previous:pair[1]};
  }
  const resumeKey=prefix+'resume.v1';
  window.NomadDeskFile = Object.freeze({encode,decode,keys,maxBytes,historyPair,resumeKey,portableScene,readingSizes,
    personalTitle,validPersonalState,personalReading});
})();

;
'use strict';

window.NomadFolderStore=(()=>{
  const main='Nomad101.json', format='nomad101.folder';
  const supported=()=>typeof window.showDirectoryPicker==='function' && window.isSecureContext===true;
  const problem=code=>Object.assign(new Error(code),{code});
  function normalize(error){
    if(error?.name==='AbortError'||typeof error?.code==='string')return error;
    if(['NotAllowedError','SecurityError'].includes(error?.name))return problem('permission');
    if(['NoModificationAllowedError','NotFoundError','TypeMismatchError'].includes(error?.name))return problem('conflict');
    return problem('write');
  }
  // Handles are structured-cloneable, but access is checked again on each reload.
  async function binding(id,value){
    let db;
    try{
      db=await new Promise((resolve,reject)=>{
        const request=window.indexedDB.open('nomad101.folders',1);
        request.onupgradeneeded=()=>request.result.createObjectStore('bindings');
        request.onsuccess=()=>resolve(request.result);
        request.onerror=()=>reject(request.error);
      });
      return await new Promise((resolve,reject)=>{
        const tx=db.transaction('bindings',value===undefined?'readonly':'readwrite');
        const store=tx.objectStore('bindings');
        const req=value===undefined?store.get(id):value===null?store.delete(id):store.put(value,id);
        tx.oncomplete=()=>resolve(req.result);
        tx.onabort=()=>reject(tx.error);
      });
    }catch{throw problem('storage');}
    finally{db?.close();}
  }
  function copies(desk){
    const notes=JSON.parse(desk.entries['nomad101.notes.v1']||'[]');
    const cards=JSON.parse(desk.entries['nomad101.personal.v1']||'[]');
    const render=list=>list.map(item=>[item.title,item.body].join('\n')).join('\n\n────────────\n\n')+'\n';
    const result={
      'Cards.txt':render(notes.filter(item=>item.card)),
      'Notes.txt':render(notes.filter(item=>!item.card))
    };
    for(const {id,title,titles,body,card,image,color,pattern,levels=[],sections=[]} of cards){
      // Avoid separators, reserved device names and case collisions on Windows.
      const key=/^[a-z0-9-]+$/.test(id)?id:'_'+Array.from(id,c=>c.charCodeAt(0).toString(16)).join('');
      const escape=text=>text.replace(/([\\<>\[\]])/g,'\\$1');
      const stem='Card-'+key;
      let cover='';
      if(card===true){
        if(image){
          if(!/^data:image\/jpeg;base64,\/9j\/[a-zA-Z0-9+/]*={0,2}$/.test(image))throw problem('invalid');
          result[stem+'.jpg']=image;
          cover='![]('+stem+'.jpg)\n\n';
        }else if(pattern&&color){
          cover='<!-- Nomad101 '+pattern+' '+color+' -->\n\n';
        }
      }
      // Keep legacy mirrors byte-identical. Only the JSON carries section IDs.
      const plain=text=>escape(text).replace(/([*_#~\x60|])/g,'\\$1');
      const parts=['# '+escape(title)];
      function translatedNames(names){
        const lines=[];
        for(const lang of ['ru','en','es','id']){
          const text=names?.[lang];
          if(text?.trim())lines.push('- '+lang.toUpperCase()+' · '+plain(text).replace(/[\r\n]+/g,' '));
        }
        if(lines.length)parts.push(lines.join('\n'));
      }
      translatedNames(titles);
      parts.push(cover+escape(body));
      levels.forEach((text,i)=>parts.push('## L'+(i+1),plain(text)));
      for(const section of sections){
        parts.push('## '+plain(section.title).replace(/[\r\n]+/g,' '));
        translatedNames(section.titles);
        section.levels.forEach((text,i)=>parts.push('### L'+i,plain(text)));
      }
      result[stem+'.md']=parts.join('\n\n')+'\n';
    }
    return result;
  }
  async function read(handle,binary=false){
    const file=await handle.getFile();
    if(file.size>2*window.NomadDeskFile.maxBytes+1024)throw problem('invalid');
    if(!binary||!file.size)return file.text();
    const bytes=new Uint8Array(await file.arrayBuffer());
    let data='';
    for(let i=0;i<bytes.length;i+=8192)data+=String.fromCharCode(...bytes.subarray(i,i+8192));
    return 'data:image/jpeg;base64,'+btoa(data);
  }
  // A browser without exclusive writers still gets an origin-wide lock plus
  // optimistic checks immediately before writing and after closing the stream.
  async function replace(handle,expected,next,binary=false){
    const stream=await handle.createWritable({mode:'exclusive'});
    try{
      if(await read(handle,binary)!==expected)throw problem('conflict');
      await stream.write(binary?Uint8Array.from(atob(next.slice('data:image/jpeg;base64,'.length)),c=>c.charCodeAt(0)):next);
      await stream.close();
    }catch(error){
      try{await stream.abort();}catch{}
      throw error;
    }
    if(await read(handle,binary)!==next)throw problem('conflict');
  }
  function create({ids,capture,onState=()=>{}}){
    let directory,raw,record,deskId,timer,queued,allowed=false,restoring=false,dirtyBinding=false;
    let chain=Promise.resolve();
    const unfinished=new Map();
    const notify=(status,error)=>onState({status,error,name:directory?.name||'',revision:record?.revision||0});
    function validate(text){
      try{window.NomadDeskFile.decode(text,ids);return JSON.parse(text);}
      catch{throw problem('invalid');}
    }
    function parse(text){
      let data;
      try{data=JSON.parse(text);}catch{throw problem('invalid');}
      if(data?.format!==format||data.version!==1||!Number.isSafeInteger(data.revision)||data.revision<1||
        Object.keys(data).some(key=>!['format','version','revision','desk','previous'].includes(key)))throw problem('invalid');
      validate(JSON.stringify(data.desk));
      if(data.previous!==null)validate(JSON.stringify(data.previous));
      return data;
    }
    async function run(action){
      try{return await action();}
      catch(e){
        const error=normalize(e);
        if(error.name!=='AbortError'){
          if(error.code==='permission')allowed=false;
          notify(error.code==='permission'?'permission':'error',error);
        }
        throw error;
      }
    }
    function serial(action){
      const result=chain.then(()=>run(action));
      chain=result.catch(()=>{});
      return result;
    }
    async function bind(id){
      if(!directory||!raw)throw problem('invalid');
      deskId=id;
      dirtyBinding=true;
      await binding(id,{directory,raw});
      dirtyBinding=false;
    }
    async function commit(text,initial=false){
      const desk=validate(text);
      const changed=JSON.stringify(record?.desk)!==JSON.stringify(desk);
      const next=changed?{format,version:1,revision:(record?.revision||0)+1,desk,previous:record?.desk||null}:record;
      const packed=changed?JSON.stringify(next):raw;
      const mirrors=copies(desk),baseline=record?copies(record.desk):{};
      if(initial){
        for await(const entry of directory.keys())throw problem('nonempty');
      }
      const handle=await directory.getFileHandle(main,{create:initial});
      if(await read(handle)!==(raw??''))throw problem('conflict');
      const writes=[];
      for(const [name,content] of Object.entries(mirrors)){
        if(content===baseline[name]&&!unfinished.has(name))continue;
        const added=!Object.hasOwn(baseline,name);
        const file=await directory.getFileHandle(name,{create:added});
        const old=await read(file,name.endsWith('.jpg'));
        if(old===content){unfinished.delete(name);continue;}
        if(old!==(unfinished.get(name)??baseline[name]??''))throw problem('conflict');
        writes.push({name,file,old,content});
      }
      // The single authoritative file is replaced first. It carries its own
      // recovery revision; text views are derived, never used to import data.
      if(changed){
        await replace(handle,raw??'',packed);
        raw=packed;
        record=next;
      }
      for(const {name,old} of writes)unfinished.set(name,old);
      if(deskId!==undefined && (changed||dirtyBinding))await bind(deskId);
      for(const {name,file,old,content} of writes){
        await replace(file,old,content,name.endsWith('.jpg'));
        unfinished.delete(name);
      }
      if(await read(handle)!==packed)throw problem('conflict');
      notify(queued!==undefined?'pending':'saved');
    }
    function save(text,initial){
      const action=()=>commit(text,initial);
      return window.navigator?.locks?.request('nomad101.folder.write',action)??action();
    }
    async function choose(initial){
      if(!supported())throw problem('unsupported');
      if(directory||restoring)throw problem('conflict');
      const selected=await window.showDirectoryPicker({mode:'readwrite',id:'nomad101-table'});
      if(initial){
        const text=capture();
        validate(text);
        directory=selected;
        notify('saving');
        try{await save(text,true);}
        catch(error){if(!record)directory=undefined;throw error;}
      }else{
        let text;
        try{text=await read(await selected.getFileHandle(main));}
        catch(error){throw error.name==='NotFoundError'?problem('invalid'):error;}
        const data=parse(text);
        directory=selected;
        raw=text;
        record=data;
        notify('saved');
      }
      allowed=true;
      return JSON.stringify(record.desk);
    }
    function flush(){
      clearTimeout(timer);
      return serial(async()=>{
        if(!directory)return;
        if(!allowed)throw problem('permission');
        const text=queued;
        queued=undefined;
        notify('saving');
        await save(text??capture());
      });
    }
    function schedule(text){
      if(!directory&&!restoring)return;
      queued=typeof text==='string'?text:null;
      if(!allowed)return;
      notify('pending');
      clearTimeout(timer);
      timer=setTimeout(()=>flush().catch(()=>{}),350);
    }
    async function verify(){
      if(await read(await directory.getFileHandle(main))!==raw)throw problem('conflict');
      allowed=true;
      if(queued!==undefined)schedule(queued);
      else notify('saved');
      return true;
    }
    async function restore(id){
      if(directory||restoring)throw problem('conflict');
      restoring=true;
      try{
        const saved=await binding(id);
        if(!saved){queued=undefined;return false;}
        directory=saved.directory;
        deskId=id;
        raw=saved.raw;
        record=parse(raw);
        if(await directory.queryPermission({mode:'readwrite'})!=='granted'){
          notify('permission',problem('permission'));
          return true;
        }
        return await verify();
      }finally{restoring=false;}
    }
    async function resume(){
      if(!directory||!record)throw problem('invalid');
      if(await directory.requestPermission({mode:'readwrite'})!=='granted')throw problem('permission');
      return verify();
    }
    function disconnect(){
      clearTimeout(timer);
      allowed=false;
      return serial(async()=>{
        if(deskId!==undefined)await binding(deskId,null);
        directory=record=raw=deskId=queued=undefined;
        dirtyBinding=false;
        unfinished.clear();
        notify('idle');
      });
    }
    return {
      get active(){return !!directory||restoring;},
      connect:()=>run(()=>choose(true)),open:()=>run(()=>choose(false)),
      bind:id=>run(()=>bind(id)),restore:id=>run(()=>restore(id)),resume:()=>run(resume),
      schedule,flush,disconnect
    };
  }
  return Object.freeze({supported,create});
})();

;
'use strict';

// Keep the disk binding separate from downloading a one-off JSON snapshot.
window.NomadStorageUI = {
  mount({title,labels,save,load,include,backup,mode,hint,group,connect,open,write,detach,explanation,trigger}){
    const section=(label,...children)=>{
      const details=document.createElement('details');
      const summary=document.createElement('summary');
      summary.textContent=label;
      details.append(summary,...children);
      return details;
    };
    function rename(button,label){
      button.textContent=button.title=label;
      button.setAttribute('aria-label',label);
      button.style.width='100%';
    }
    rename(backup,title('Скачать полную копию (.json)','Download full backup (.json)'));
    rename(load,title('Открыть копию (.json)','Open backup (.json)'));
    rename(save,title('Экспорт для передачи (.json)','Export for sharing (.json)'));
    connect.textContent=title('Выбрать папку','Choose folder');
    open.textContent=title('Открыть стол из папки','Open table from folder');
    const exchange=section(title('Копия в файле JSON','JSON file backup'),backup,load,
      section(title('Экспорт для передачи','Export for sharing'),include,save));
    exchange.className='desk-exchange';
    const info=document.createElement('small');
    info.textContent=title(
      'Можно выбрать папку iCloud Drive или Google Диска на компьютере. Дождись синхронизации файлов перед открытием на другом устройстве. Используй один браузер за раз. Доступ к папке даёт доступ к личным записям.',
      'You can use a local iCloud Drive or Google Drive folder. Let the files sync before opening on another device. Edit in one browser at a time. Anyone with access to that folder can read your notes.');
    const cloud=section(title('Как открыть на другом устройстве','Using another device'),info);
    hint.after(group,cloud,exchange);
    return {render({bound,supported,unavailable,protectedDesk,status,folderName,problem,busy}){
      const available=supported&&!unavailable&&!protectedDesk;
      connect.hidden=open.hidden=bound;
      write.hidden=detach.hidden=!bound;
      connect.disabled=open.disabled=busy||!available;
      write.disabled=busy||!available||status==='saving';
      detach.disabled=busy||status==='saving';
      write.textContent=status==='permission'?title('Дать доступ','Grant access'):title('Сохранить сейчас','Save now');
      const states={
        pending:title('Есть изменения','Unsaved changes'),saving:title('Сохраняем…','Saving…'),
        saved:title('Сохранено','Saved'),permission:title('Подтверди доступ','Grant access'),
        error:title('Запись остановлена','Save paused')
      };
      const errors={
        conflict:title('Файлы изменились. Сохрани копию перед повторным открытием папки.','Files changed. Back up before reopening the folder.'),
        storage:title('Браузер не смог запомнить папку. При следующем запуске выбери её снова.','This browser could not remember the folder. Select it again next time.'),
        nonempty:title('Для нового стола выбери пустую папку. Для существующего нажми «Открыть стол из папки».','Choose an empty folder or use Open table from folder.'),
        invalid:title('Проверь файл Nomad101.json и состав каталога.','Check Nomad101.json and the catalogue.'),
        permission:title('Разреши чтение и запись в выбранной папке.','Allow read and write access to the selected folder.')
      };
      const failure=problem&&(errors[problem]||title('Запись в папку не удалась. Проверь доступ и свободное место.','Could not write to the folder. Check permissions and free space.'));
      const local=title('В этом браузере','In this browser');
      mode.textContent=bound?folderName+' · '+(states[status]||local):
        unavailable?title('В этой вкладке','In this tab'):local;
      hint.textContent=unavailable?title('Изменения хранятся до закрытия вкладки.','Changes last until you close this tab.'):
        bound?title('Браузер запоминает папку. В другом браузере выбери её заново.','This browser remembers the folder. Select it again in another browser.'):
        title('Автосохранение только здесь. Стол не появится автоматически на телефоне или в другом браузере.','Autosave is local. Your table will not sync automatically to another browser or phone.');
      explanation.textContent=failure||(!supported?
        title('Для выбора папки открой стол на компьютере в совместимом браузере по HTTPS или через localhost.','Use a compatible desktop browser over HTTPS or localhost to select a folder.'):
        protectedDesk?title('Для работы с папкой вернись к своему столу.','Return to your own table to use a folder.'):
        unavailable?title('Для работы с папкой нужен доступ к хранилищу браузера.','Folder access requires browser storage.'):
        bound?title('В папке остаются две версии стола. При удалении материала его файлы остаются на диске.','The folder keeps two versions of the table. Deleted materials leave their files on disk.'):
        title('Выбери пустую папку для стола, записей и изображений. Существующий стол откроется отдельно.','Choose an empty folder for the table, notes and images. An existing table opens separately.'));
      trigger?.toggleAttribute('data-desk-alert',!!failure);
      trigger?.toggleAttribute('data-desk-pending',status==='pending'||status==='saving');
      trigger?.setAttribute('aria-label',labels[0]+' · '+mode.textContent);
    }};
  }
};

;
'use strict';

// Local artwork, printed with the official catalogue's paper, type and ribbon.
(() => {
  const patterns=['leaf','sun','wave'];
  const swatchColors=['#35705b','#325d89','#704e83','#a85242','#9a6a36','#4e5560'];
  const words={
    ru:['Моя коллекция','Новая карточка','Листья','Солнце','Волны','Цвет','Фото','Скопировать промпт','Промпт скопирован','Сначала дайте карточке название','Выберите JPEG, PNG или WebP до 12 МБ','Недостаточно места для картинки','Узор','Вернуть узор','Не удалось прочитать изображение','Скопируйте текст вручную'],
    en:['My collection','New card','Leaves','Sun','Waves','Color','Photo','Copy prompt','Prompt copied','Name the card first','Choose JPEG, PNG or WebP up to 12 MB','Not enough space for this image','Pattern','Use pattern','Unable to read the image','Copy this text manually'],
    es:['Mi colección','Nueva ficha','Hojas','Sol','Olas','Color','Foto','Copiar prompt','Texto copiado','Escribe un título','JPEG, PNG o WebP hasta 12 MB','No hay espacio para la imagen','Patrón','Usar patrón','No se pudo leer la imagen','Copia el texto a mano'],
    id:['Koleksi saya','Kartu baru','Daun','Matahari','Ombak','Warna','Foto','Salin prompt','Tersalin','Isi judul dulu','JPEG, PNG atau WebP hingga 12 MB','Ruang tidak cukup','Pola','Pakai pola','Gambar tidak terbaca','Salin teks secara manual']
  };
  const labels=lang=>words[lang]||words.en;
  function init(row){
    Object.assign(row,{card:true,width:190,height:304});
    row.color??='#35705b';row.pattern??='leaf';
  }
  function valid(r){
    if(r.card===undefined)return r.color===undefined&&r.pattern===undefined&&r.image===undefined;
    return r.card===true&&typeof r.color==='string'&&/^#[a-f0-9]{6}$/i.test(r.color)&&patterns.includes(r.pattern)&&
      (r.image===undefined||(typeof r.image==='string'&&r.image.length<=64000&&
      /^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+={0,2}$/.test(r.image)));
  }
  function titleFor(row,language){
    const translation=row.titles?.[language];
    return (typeof translation==='string'&&translation.trim())||row.title.trim();
  }
  function prompt(row,language){
    const title=titleFor(row,language);
    if(language==='ru')return 'Нарисуй иллюстрацию для энциклопедии Nomad101. Главный предмет — «'+title+'». Оригинальное приключенческое аниме, точная форма предмета, живой контур тушью, два-три тона теней и мягкий дневной свет. Один выразительный силуэт, естественная среда на втором плане, приглушённый фон. Вертикальная композиция 9:10. Покажи предмет целиком в центре, оставь поля 10% со всех сторон. Только изображение, без рамки, текста, подписей и логотипов.';
    return 'Illustrate “'+title+'” for the Nomad101 encyclopedia. Original adventure anime, accurate recognizable forms, expressive ink outlines, cel shading and soft daylight. One clear silhouette against a subdued natural setting. Portrait 9:10 composition, centered full subject with 10% margins. Illustration only, no frame, lettering, captions or logos.';
  }
  function surface(w,h){
    const canvas=document.createElement('canvas');
    canvas.width=w;canvas.height=h;return canvas;
  }
  function shade(color,f){
    const base=parseInt(color.slice(1),16);
    const channels=[16,8,0].map((s,i)=>Math.round(((base>>s)&255)*(1-f)+[28,40,39][i]*f));
    return 'rgb('+channels.join(',')+')';
  }
  const ribbonColor=row=>shade(row.color,.4);
  function patternArt(row){
    // Tile at print resolution. The three designs remain legible when zoomed out.
    const canvas=surface(600,664),c=canvas.getContext('2d'),tau=Math.PI*2;
    const gradient=c.createLinearGradient(0,0,215,664);
    gradient.addColorStop(0,row.color);gradient.addColorStop(1,shade(row.color,.62));
    c.fillStyle=gradient;c.fillRect(0,0,600,664);
    c.lineCap='round';c.lineJoin='round';
    const bone='#fff4ce',gold='#eab967',ink=shade(row.color,.85);
    function arc(x,y,r,a,b){c.beginPath();c.arc(x,y,r,a,b);c.stroke();}
    if(row.pattern==='wave'){
      for(let j=0;j<12;j++)for(let i=-1;i<5;i++){
        const x=i*168+(j%2)*84,y=j*65+20;
        c.fillStyle=gradient;c.beginPath();c.arc(x,y,118,Math.PI,tau);c.fill();
        c.strokeStyle=(j+i)%4===0?gold:bone;c.lineWidth=4;
        for(let r=116;r>4;r-=17)arc(x,y,r,Math.PI,tau);
      }
    }else if(row.pattern==='sun'){
      c.translate(300,332);
      for(let i=0;i<48;i++){
        c.rotate(tau/48);c.fillStyle=i%2?bone:gold;
        c.beginPath();c.moveTo(-5,157);c.lineTo(0,i%2?274:427);c.lineTo(5,157);c.fill();
        c.beginPath();c.arc(0,136,3,0,tau);c.fill();
      }
      c.strokeStyle=gold;c.lineWidth=3;arc(0,0,122,0,tau);
      c.fillStyle=bone;c.beginPath();c.arc(0,0,107,0,tau);c.fill();
      c.strokeStyle=ink;c.lineWidth=3;arc(0,0,93,0,tau);
    }else{
      for(let j=-1;j<6;j++)for(let i=-1;i<5;i++){
        c.save();c.translate(i*157+65+(j%2)*78,j*156+85);
        c.rotate((j+i)%2?.62:-.62);
        c.fillStyle=(j*2+i)%5===0?gold:(j+i)%2?bone:'#fff4ce83';
        c.beginPath();c.moveTo(0,-83);
        c.bezierCurveTo(64,-30,62,21,0,64);c.bezierCurveTo(-62,21,-64,-30,0,-83);c.fill();
        c.strokeStyle=ink;c.lineWidth=3;
        c.beginPath();c.moveTo(0,69);c.lineTo(0,-62);
        for(let y=-30;y<50;y+=20)for(const side of [-1,1]){
          c.moveTo(0,y);c.quadraticCurveTo(side*14,y-6,side*(32-Math.abs(y)*.3),y-21);
        }
        c.stroke();c.restore();
      }
    }
    return canvas.toDataURL('image/png');
  }
  const tasks=new WeakMap();
  function dispose(ctx){tasks.get(ctx)?.abort();tasks.delete(ctx);}
  // A description is useful in the pocket list and dock, never as a translated name.
  const serving=/(?:^|[^\p{L}])(?:порци(?:я|и|й|ю|ях|ям|ями)|servings?|porciones|raciones|porsi)(?!\p{L})/iu;
  const heading=/^(?:ингредиенты|состав|приготовление|способ приготовления|шаги|порции|порций|ingredients|directions|method|servings|ingredientes|preparación|porciones|bahan(?:-bahan)?|cara membuat|porsi)\s*:?$/iu;
  function subtitle(row){
    const blocks=[row.body,...(row.levels??[]),...(row.sections??[]).flatMap(section=>section.levels)];
    let first='';
    for(const block of blocks)for(const raw of (block??'').split(/[\r\n]+/u)){
      const line=raw.trim().replace(/^#{1,6}\s+/u,'').replace(/^[-*•]\s+/u,'').trim();
      if(!line||heading.test(line)||line===row.title.trim()||!/[\p{L}\p{N}]/u.test(line))continue;
      if(serving.test(line))return shortLine(line);
      if(!first&&!/^\s*#{1,6}\s/u.test(raw))first=line;
    }
    return shortLine(first);
  }
  function shortLine(line){
    const chars=Array.from(line);
    return chars.length<=54?line:chars.slice(0,53).join('').trimEnd()+'…';
  }
  function identification(row,language){
    const request=typeof language==='function'?language():language;
    const selection=typeof request==='object'&&request||globalThis.NomadLocale?.current?.();
    const primary=typeof request==='string'?request:selection?.primary??'ru';
    const title=titleFor(row,primary)||labels(primary)[1];
    const normalize=text=>text.normalize().replace(/\s+/gu,' ').toLowerCase();
    const seen=new Set([normalize(title)]),nameLines=[];
    for(const code of selection?.secondary??['ru','en','id','es']){
      const value=row.titles?.[code];
      if(code===primary||!Object.hasOwn(words,code)||typeof value!=='string')continue;
      const line=value.trim(),key=normalize(line);
      if(!line||seen.has(key))continue;
      nameLines.push(line);seen.add(key);
      if(nameLines.length===2)break;
    }
    // A primary title alone is not a translation. Keep equal recipes distinguishable.
    let latin='';
    if(row.articleKind==='recipe'&&!nameLines.length){
      const count=subtitle(row);
      if(/^(?:(?:на\s+)?(?:\d{1,3}|одну|две|три|четыре|пять|шесть|семь|восемь|девять|десять)\s+(?:порци[июй]|servings?|porciones|raciones|porsi)|(?:порций|servings|porciones|porsi)\s*:\s*\d{1,3})$/iu.test(count))latin=count;
    }
    return {primary,title,nameLines,latin};
  }
  function printKey(row,language){return JSON.stringify(identification(row,language));}
  const titleGraphemes=typeof Intl.Segmenter==='function'?new Intl.Segmenter(undefined,{granularity:'grapheme'}):null;
  function titleStops(text){
    const chars=titleGraphemes?[...titleGraphemes.segment(text)].map(part=>part.segment):[...text];
    return chars.reduce((offsets,char)=>(offsets.push(offsets.at(-1)+char.length),offsets),[0]);
  }
  function editingTitleInk({ctx,row,labels,fields,active,selection,family,print}){
    const sx=row.width/950,sy=row.height/1520;
    const primary=fields[0],activeField=fields.find(field=>field.lang===active)??primary;
    if(!activeField.text.trim())return;
    const display=text=>[...text.matchAll(/\S+/gu)].map(match=>match[0]).join(' ');
    const normalized=new Map(fields.map(field=>[field.lang,display(field.text)]));
    const offsets=new Map(fields.map(field=>{
      const text=field.text,points=[];
      for(const match of text.matchAll(/\S+/gu)){
        points.push(match.index);
        for(let i=1;i<=match[0].length;i++)points.push(match.index+i);
      }
      if(points.length)points[points.length-1]=text.length;
      return [field.lang,points];
    }));
    ctx.save();
    ctx.resetTransform();
    const runs=print.layoutIdentification(ctx,labels,family),lines=[];
    const meanings=labels.nameLines.map(text=>fields.slice(1).find(field=>field.text.trim()===text)?.lang);
    let titleOffset=0,languageIndex=0;
    for(const run of runs){
      const lang=run.kind==='title'?primary.lang:run.kind==='language'?meanings[languageIndex++]:undefined;
      const start=run.kind==='title'?titleOffset:0;
      if(run.kind==='title')titleOffset+=run.text.length+1;
      if(lang && !normalized.get(lang).startsWith(run.text,start))continue;
      if(!lang)continue;
      lines.push({...run,lang,offsets:titleStops(run.text).map(i=>offsets.get(lang)[start+i])});
    }
    const activeLines=lines.filter(line=>line.lang===activeField.lang);
    const full=activeLines.map(line=>line.text).join(' ')===normalized.get(activeField.lang);
    if(!full){
      // Very long unbroken names and currently unprinted translations use
      // the identification area while being edited. Keep every grapheme.
      lines.length=0;
      ctx.font=`550 48px ${family}`;
      const text=activeField.text,points=titleStops(text);
      for(let start=0;start<points.length-1;){
        let end=start+1;
        while(end<points.length-1 && ctx.measureText(text.slice(points[start],points[end+1])).width<=842)end++;
        let space=end;
        while(space>start && !/\s/u.test(text.slice(points[space-1],points[space])))space--;
        if(end<points.length-1 && space>start)end=space;
        const top=1116+lines.length*54;
        lines.push({lang:activeField.lang,text:text.slice(points[start],points[end]),font:ctx.font,x:50,y:top+43,top,bottom:top+54,offsets:points.slice(start,end+1)});
        start=end;
      }
    }
    const fitY=full?1:Math.min(1,292/(lines.length*54));
    let caret;
    for(const line of lines){
      ctx.font=line.font;
      const stops=titleStops(line.text);
      line.stops=stops.map(i=>(line.x+ctx.measureText(line.text.slice(0,i)).width)*sx);
      line.top=(1116+(line.top-1116)*fitY)*sy;
      line.bottom=(1116+(line.bottom-1116)*fitY)*sy;
    }
    ctx.restore();
    ctx.save();
    ctx.scale(sx,sy);
    if(full)print.drawIdentificationInk(ctx,labels,family);
    else{
      ctx.textAlign='left';
      ctx.textBaseline='alphabetic';
      ctx.fillStyle='#302b25';
      ctx.translate(0,1116);
      ctx.scale(1,fitY);
      for(const line of lines){
        ctx.font=line.font;
        ctx.fillText(line.text,line.x,line.y-1116);
      }
    }
    ctx.restore();
    if(selection?.field==='title'){
      const focus=selection.direction==='backward'?selection.start:selection.end;
      const focusLine=lines.findLast(line=>line.lang===activeField.lang&&line.offsets[0]<=focus)
        ??lines.find(line=>line.lang===activeField.lang);
      for(const line of lines){
        if(line.lang!==activeField.lang)continue;
        const x=offset=>{
          const i=line.offsets.findLastIndex(point=>point<=offset);
          return line.stops[Math.max(0,i)];
        };
        const height=line.bottom-line.top;
        if(line===focusLine)caret={x:x(focus),y:line.top,height};
        if(selection.start<selection.end && selection.start<line.offsets.at(-1) && selection.end>line.offsets[0]){
          ctx.fillStyle='#356a8950';
          ctx.fillRect(x(selection.start),line.top,x(selection.end)-x(selection.start),height);
        }
      }
      if(caret && selection.start===selection.end && selection.visible){
        ctx.fillStyle='#124b40';
        ctx.fillRect(caret.x-.5,caret.y,1,caret.height);
      }
    }
    const lineAt=(x,y)=>x>=3&&x<=row.width-3&&lines.find((line,i)=>
      y>=(i?(lines[i-1].bottom+line.top)/2:line.top-3)&&
      y<(lines[i+1]?(line.bottom+lines[i+1].top)/2:line.bottom+4));
    return {page:0,pages:1,caret,overText:(x,y)=>!!lineAt(x,y),hit(x,y){
      const line=lineAt(x,y);
      if(!line)return null;
      let i=0;
      while(i+1<line.stops.length && 2*x>line.stops[i]+line.stops[i+1])i++;
      return {lang:line.lang,field:'title',offset:line.offsets[i]};
    }};
  }
  function titleLayout({ctx,row,language,codes,selection,active,editing,family}){
    const print=globalThis.NomadCardPrint;
    const names=identification(row,{primary:language,secondary:codes.slice(1)});
    if(!editing&&print?.drawIdentificationInk){
      ctx.save();
      ctx.scale(row.width/950,row.height/1520);
      print.drawIdentificationInk(ctx,names,family);
      ctx.restore();
      return {page:0,pages:1,hit:()=>null,overText:()=>false};
    }
    const fields=codes.map((lang,index)=>({
      lang,text:row.titles?.[lang]??(index===0?row.title:''),
      placeholder:labels(lang)[1]
    }));
    if(editing&&fields.length===1&&print?.layoutIdentification && print.drawIdentificationInk){
      const layout=editingTitleInk({ctx,row,labels:names,fields,active,selection,family,print});
      if(layout)return layout;
    }
    return globalThis.NomadPaperLayout.cardTitles({ctx,labels:fields,selection,active,editing,family,detail:names.latin});
  }
  function face(row,language,printScale=.5,signal,baseOnly){
    const {primary,title,nameLines,latin}=identification(row,language);
    const data={title,nameLines,latin,category:{label:labels(primary)[0],color:ribbonColor(row)},
      printScale,strongPrint:true,quietFrame:true,signal,requireArtwork:true,
      drawNames:baseOnly?((ctx,family)=>baseOnly(family)):undefined};
    const print=illustration=>globalThis.NomadCardPrint.render({...data,illustration});
    const picture=row.image;
    return print(picture||patternArt(row)).catch(error=>{
      if(signal?.aborted||!picture)throw error;
      return print(patternArt(row));
    });
  }
  function paint({ctx,row,language,languages,invalidate,baseOnly=false}){
    dispose(ctx);
    const job=new AbortController();
    tasks.set(ctx,job);
    const width=row.width,height=row.height;
    let family;
    face(row,languages??language,Math.min(1,ctx.canvas.width/950),job.signal,baseOnly?(value=>{family=value;}):null).then(canvas=>{
      if(job.signal.aborted)return;
      ctx.drawImage(canvas,0,0,width,height);
      invalidate(canvas,family);
    }).catch(error=>{if(!job.signal.aborted)console.warn('Personal card print',error);});
  }
  function bindTabHover(viewport,hitAt,enabled,invalidateInk,articleLabel){
    let litTab,hint,label;
    const light=next=>{
      if(next===litTab)return;
      if(litTab)litTab.material[0].emissive.setHex(0);
      if(hint?.textContent===label&&hint)hint.textContent='';
      hint=null;
      litTab=next;
      if(next?.userData.action?.startsWith('strap:')){
        hint=viewport.ownerDocument?.querySelector('.dock-d03-hint');
        label=articleLabel?.();
        if(hint&&label)hint.textContent=label;
      }
      if(litTab)litTab.material[0].emissive.setHex(0x3e341c);
      invalidateInk();
    };
    const clearLight=()=>light(undefined);
    function hoverTab(e){
      if(e.buttons||e.pointerType!=='mouse'||!enabled())return clearLight();
      const obj=hitAt(e.clientX,e.clientY)?.hit.object;
      light(obj?.userData.role==='tab'?obj:undefined);
    }
    const clearEvents=['pointerleave','pointerdown','pointercancel','wheel'];
    viewport.addEventListener('pointermove',hoverTab,{passive:true});
    for(const event of clearEvents)viewport.addEventListener(event,clearLight,{passive:true});
    return ()=>{
      clearLight();
      viewport.removeEventListener('pointermove',hoverTab);
      for(const event of clearEvents)viewport.removeEventListener(event,clearLight);
    };
  }
  function attachTab(mesh,boards,action,width,height,leftSide,glyph,top=false){
    const knob=action==='editor-pattern-knob';
    const tab=boards.makeTab(action,{width,height,leftSide,align:top?'top':knob?'flat':'center',glyph});
    const stock=mesh.userData.tabStockDepth??mesh.scale.z;
    const thickness=globalThis.NomadCardStock?.tabDepth??2.0485;
    tab.geometry=tab.geometry.clone();
    // Only thin sheets need a bevel at the buried end. Card rails stay planar.
    if(stock<thickness){
      const pos=tab.geometry.attributes.position;
      for(let i=0;i<pos.count;i++){
        const along=.5+(top?pos.getY(i)/height:(leftSide?-1:1)*pos.getX(i)/width);
        const t=Math.min(1,Math.max(0,(along-.15)/.36));
        const depth=stock*.48+(thickness-stock*.48)*t;
        pos.setZ(i,(pos.getZ(i)+.5)*depth/thickness-.5);
      }
      tab.geometry.computeVertexNormals();
      tab.geometry.computeBoundingSphere();
      tab.geometry.computeBoundingBox();
    }
    tab.scale.z=thickness/stock;
    tab.position.z=stock<thickness?tab.scale.z*.5-.5:.5-((globalThis.NomadCardStock?.inset??.187)+thickness/2)/stock;
    tab.userData.tabAxis=top?'top':leftSide?'left':'right';
    tab.material=[tab.material[0].clone(),tab.material[1]];
    mesh.add(tab);
    return tab;
  }
  function removeTab(tab){
    if(!tab)return;
    tab.userData.releaseBend?.();
    tab.removeFromParent();
    tab.geometry.dispose();
    tab.material[0].dispose();
  }
  function createPersonalStrap({mesh,row,boards}){
    if(row.kind!=='card'||!boards?.makeTab)return null;
    const width=42,height=32;
    const strap=attachTab(mesh,boards,'article',width,height,false);
    strap.name='personal-strap/'+row.id;
    strap.userData.action='strap:'+row.id;
    strap.position.x=row.width/2-7+width/2;
    strap.position.y=row.height/2-42-height/2;
    return strap;
  }
  const toolPaths={
    pattern:'M-19 12H43 M-19 6v12 M12 6v12 M43 6v12',
    color:'M13 3C7 3 3 7 3 13s5 10 11 10c3 0 4-2 3-4s0-4 3-4c2 0 3-1 3-3 0-5-4-9-10-9z M8 11h.1 M12 7h.1 M17 8h.1 M8 16h.1',
    photo:'M3 4h20v17H3z M3 18l6-6 5 4 4-7 5 9 M9 8h.1',
    done:'M4 12l6 6L22 5',
    edit:'M4 16 17 3l5 5L9 21l-6 1z M14 6l5 5',
    layer:'M2 9l11-6 11 6-11 6zM2 15l11 6 3-2M21 14v9m-4-4h8',
    cancel:'M6 6l14 14M20 6 6 20',
    section:'M13 4v17 M4 12.5h18',
    bold:'M6 4h7a4 4 0 0 1 0 8H6V4zm0 8h8a4 4 0 0 1 0 8H6v-8z',
    italic:'M10 4h9M5 20h9M14.5 4l-5 16',
    heading:'M1 4v16M11 4v16M1 12h10M15 13a4 4 0 0 1 8 0c0 2.5-4 4.5-8 7h8'
  };
  const formatTools=['bold','italic','heading'];
  const formatInset=6;
  const formatSize=compact=>compact?{width:58,height:55,gap:6}:{width:28,height:25,gap:2};
  const formatProjection=compact=>formatSize(compact).height-formatInset;
  const compactPaperTools=()=>window.matchMedia('(max-width: 660px), (any-pointer: coarse) and (max-height: 500px)');
  const toolProjection=36;
  const patternTravel=20;
  function createTools({mesh,row,boards,readOnly=false,strap,invalidate,compactFormat=false}){
    const card=row.kind==='card';
    const editingTools=row.draftTools?['section','layer']:card?['pattern','color','photo','done']:['section'];
    const tools=new Map();
    const format=formatSize(compactFormat);
    let nextY=row.height/2-18;
    function add(action){
      const top=formatTools.includes(action);
      const right=action==='done';
      const compact=action==='align'||action==='edit';
      const width=top?format.width:compact?24:action==='pattern'?72:31,height=top?format.height:23;
      const board=attachTab(mesh,boards,action==='align'?'align':'editor-'+action,width,height,!top&&!right,toolPaths[action],top);
      board.name='personal-tool/'+action;
      board.userData.action='personal-tool:'+action+':'+row.id;
      board.position.x=top?(-row.width/2+16+width/2+(width+format.gap)*formatTools.indexOf(action)):(-row.width/2+6-width/2);
      board.position.y=top?(row.height/2-formatInset+height/2):(nextY-height/2);
      if(right){
        board.position.x=row.width/2-6+width/2;
        board.position.y=-row.height/2+18+height/2;
      }else if(!top)nextY-=height+6;
      board.castShadow=board.receiveShadow=true;
      board.visible=false;
      board.userData.extendedX=board.position.x;
      board.userData.travel=(right?-1:1)*(width-6);
      tools.set(action,board);
      return board;
    }
    if(!readOnly)editingTools.forEach(add);
    if(!readOnly&&!card)formatTools.forEach(add);
    nextY=row.height/2-18;
    add('edit');
    if(card&&!readOnly)add('align');
    const rail=tools.get('pattern');
    const knob=rail&&attachTab(mesh,boards,'editor-pattern-knob',15,15,true,'M8 7v10 M12 4v16 M16 7v10');
    if(knob){
      knob.name='personal-tool/pattern-knob';
      knob.userData.action=rail.userData.action;
      knob.position.y=rail.position.y;
      knob.scale.z=rail.scale.z*.52;
      knob.position.z=rail.position.z+rail.scale.z*.77;
      knob.visible=false;
    }
    let mode,transition,frame,index,showArticle,showTools;
    const strapX=strap?.position?.x;
    function slide(){
      let author=+mode,reader=1-author;
      if(transition){
        const elapsed=performance.now()-transition.start;
        const back=Math.max(0,1-elapsed/110)**2;
        const out=1-Math.min(1,Math.max(0,335-elapsed)/225)**3;
        author=mode?out:back;
        reader=mode?back:out;
        if(elapsed>=335)transition=null;
        else if(!frame)frame=requestAnimationFrame(()=>{frame=0;slide();invalidate();});
      }
      for(const [action,board] of tools){
        const amount=action==='edit'||action==='align'?reader:author;
        board.visible=showTools&&amount>0;
        if(card)board.position.x=board.userData.extendedX+(1-amount)*board.userData.travel;
      }
      if(strap){
        strap.visible=showArticle&&reader>0;
        strap.position.x=strapX-(1-reader)*35;
      }
      if(knob){
        knob.visible=rail.visible;
        knob.position.x=rail.position.x-3+(index-1)*patternTravel;
        // Recess the brass grip as the slider returns under the print.
        knob.position.z=rail.position.z+rail.scale.z*.77*Math.max(0,author*5-4);
      }
    }
    return {
      update(selected,editing,patternPreview,appearance=row,articleClosed=true){
        if(card&&mode!==undefined&&mode!==!!editing&&invalidate&&globalThis.requestAnimationFrame)
          transition={start:performance.now()};
        mode=!!editing;
        showTools=selected;
        showArticle=selected&&articleClosed;
        index=patternPreview??Math.max(0,patterns.indexOf(appearance.pattern));
        const align=tools.get('align');
        if(align)align.userData.action=Math.abs(appearance.angle)>.1?'personal-tool:align:'+row.id:null;
        slide();
      },
      patternAt(localX){
        return rail&&Math.min(2,Math.max(0,Math.round(1+(localX-rail.position.x+3)/patternTravel)));
      },
      dispose(){
        if(frame)cancelAnimationFrame(frame);
        if(strap)strap.position.x=strapX;
        removeTab(knob);
        for(const board of tools.values())removeTab(board);
      }
    };
  }
  async function photo(file){
    const url=URL.createObjectURL(file);
    try{
      const img=new Image();img.src=url;await img.decode();
      const w=img.naturalWidth,h=img.naturalHeight;
      if(!w||!h||w*h>48000000)throw Error('Image size');
      for(const width of [600,480,360,264]){
        const height=Math.round(width*953/862),canvas=surface(width,height);
        const c=canvas.getContext('2d'),s=Math.max(width/w,height/h);
        c.fillStyle='#f6eedf';c.fillRect(0,0,width,height);c.imageSmoothingQuality='high';
        c.drawImage(img,(width-w*s)/2,(height-h*s)/2,w*s,h*s);
        const jpeg=canvas.toDataURL('image/jpeg',width>=480?.84:.74);
        if(jpeg.length<=64000&&jpeg.startsWith('data:image/jpeg;base64,'))return jpeg;
      }
      throw Error('Image budget');
    }finally{URL.revokeObjectURL(url);}
  }
  function patternAppearance(row,index){
    const pattern=patterns[index];
    return pattern&&(row.pattern!==pattern||row.image)?{...row,pattern,image:undefined}:row;
  }
  function mount({bar,language,getRow,getRows,change,preview}){
    const t=labels(language);
    const strip=document.createElement('section');
    strip.className='personal-card-tools';strip.hidden=true;
    bar.querySelector('textarea').after(strip);
    const add=tag=>strip.appendChild(document.createElement(tag));
    const label=(node,text)=>{node.title=text;node.setAttribute('aria-label',text);};
    const btn=(text,run,parent=strip)=>{
      const node=parent.appendChild(document.createElement('button'));
      node.type='button';node.textContent=text;node.onclick=run;return node;
    };
    const pick=add('select');label(pick,t[12]);
    patterns.forEach((p,i)=>pick.add(new Option(t[i+2],p)));
    const paletteToggle=btn(t[5],()=>showPalette(palette.hidden));
    paletteToggle.className='personal-color-toggle';
    const palette=add('div');
    palette.className='personal-color-palette';
    palette.id='personal-color-palette';
    palette.setAttribute('role','group');
    palette.setAttribute('aria-label',t[5]);
    paletteToggle.setAttribute('aria-controls',palette.id);
    const swatches=swatchColors.map(value=>{
      const button=btn('',()=>{
        color.value=value;
        color.onchange();
      },palette);
      button.className='personal-color-swatch';
      button.style.setProperty('--swatch',value);
      label(button,`${t[5]} ${value}`);
      return {button,value};
    });
    const color=palette.appendChild(document.createElement('input'));
    color.className='personal-color-picker';
    color.type='color';label(color,t[5]);
    const file=add('input');file.type='file';file.hidden=true;file.accept='image/jpeg,image/png,image/webp';
    const choose=btn(t[6],()=>file.click());
    const clear=btn('×',()=>{delete getRow().image;update(getRow());change();});label(clear,t[13]);
    const status=add('output');status.setAttribute('aria-live','polite');
    const manual=add('textarea');manual.readOnly=true;manual.hidden=true;label(manual,t[15]);
    // A late decode must not assign an image to another card or undo removal.
    let revision=0,previewed,activeRow;
    function showPalette(open){
      palette.hidden=!open;
      paletteToggle.setAttribute('aria-expanded',String(open));
    }
    showPalette(false);
    function syncSwatches(){
      for(const {button,value} of swatches)button.setAttribute('aria-pressed',String(color.value.toLowerCase()===value));
    }
    function update(r){
      previewed=undefined;
      revision++;strip.hidden=r?.kind!=='card';status.textContent='';manual.hidden=true;manual.value='';
      if(strip.hidden||activeRow!==r)showPalette(false);
      activeRow=r;
      if(strip.hidden)return;
      color.value=r.color;pick.value=r.pattern;pick.hidden=Boolean(r.image);clear.hidden=!r.image;
      syncSwatches();
      choose.disabled=false;
    }
    update.appearance=row=>previewed&&previewed.row===row?{...row,[previewed.field]:previewed.value}:row;
    update.cancelPreview=()=>{
      if(!previewed)return false;
      const {row,control,field}=previewed;
      previewed=undefined;
      control.value=row[field];
      if(field==='color')syncSwatches();
      preview?.();
      return true;
    };
    for(const [control,field] of [[color,'color'],[pick,'pattern']]){
      control.oninput=()=>{
        const row=getRow(),value=control.value;
        if(row?.kind!=='card'||previewed?.field===field&&previewed.value===value)return;
        previewed=value===row[field]?undefined:{row,control,field,value};
        if(field==='color')syncSwatches();
        preview?.();
      };
      control.onchange=()=>{
        const row=getRow();
        if(row?.kind!=='card')return;
        const changed=row[field]!==control.value;
        const hadPreview=Boolean(previewed);
        previewed=undefined;
        if(field==='color')syncSwatches();
        if(changed){row[field]=control.value;change();}
        else if(hadPreview)preview?.();
      };
      control.onpointercancel=update.cancelPreview;
    }
    async function attach(blob){
      const r=getRow(),n=++revision;
      if(!r||r.kind!=='card'||!blob)return;
      if(blob.size>12*1024*1024||!/^image\/(jpeg|png|webp)$/.test(blob.type)){status.textContent=t[10];return;}
      choose.disabled=true;
      try{
        const image=await photo(blob);
        if(n!==revision||getRow()!==r)return;
        const total=getRows().reduce((sum,x)=>sum+(x!==r&&x.image?x.image.length:0),image.length);
        if(total>450000){status.textContent=t[11];return;}
        const prior=r.image;
        r.image=image;
        try{change();update(r);}catch{if(prior)r.image=prior;else delete r.image;status.textContent=t[11];}
      }catch{if(n===revision)status.textContent=t[14];}
      finally{if(n===revision)choose.disabled=false;}
    }
    file.onchange=()=>{const blob=file.files[0];file.value='';if(blob)attach(blob);};
    bar.addEventListener('paste',e=>{
      const blob=e.clipboardData?.files?.[0];
      if(!strip.hidden&&blob){e.preventDefault();attach(blob);}
    });
    update.trigger=(action,index,target=getRow())=>{
      const row=getRow();
      if(strip.hidden||row?.kind!=='card')return;
      if(target!==row)return;
      if(action==='pattern'){
        const next=patternAppearance(row,index??(row.image?patterns.indexOf(row.pattern):(patterns.indexOf(row.pattern)+1)%patterns.length));
        if(next===row)return false;
        row.pattern=next.pattern;
        delete row.image;
        update(row);change();
        return true;
      }else if(action==='color'){
        showPalette(true);
        const selected=swatches.find(({value})=>value===color.value.toLowerCase());
        (selected??swatches[0]).button.focus({preventScroll:true});
        return true;
      }else if(action==='photo'&&!choose.disabled)file.click();
    };
    return update;
  }
  globalThis.NomadPersonalCard={init,valid,paint,face,printKey,titleLayout,subtitle,bindTabHover,createPersonalStrap,removeTab,createTools,toolProjection,formatProjection,compactPaperTools,dispose,mount,prompt,ribbonColor,patternAppearance};
})();

;
'use strict';

// Both tabs live in the app toolbar. Objects and editing handles stay in the scene.
window.NomadDockMenu=(()=>{
  let close=()=>{};
  function mount({space,language,books}){
    const dock=document.getElementById('table-toolbox');
    const nav=document.getElementById('dock-navigation');
    const rail=nav.querySelector('.dock-d03-rail');
    const words=(ru,en)=>language==='ru'?ru:en;
    const element=(parent,tag,cls,label)=>{
      const node=document.createElement(tag);
      if(cls)node.className=cls;
      if(label)node.textContent=label;
      if(tag==='button')node.type='button';
      parent.append(node);
      return node;
    };
    const pane=element(dock,'section');
    pane.id='dock-menu';
    pane.hidden=true;
    nav.before(pane);
    const create=element(pane,'div'), places=element(pane,'div');
    const grid=element(create,'div','dock-choices');
    grid.id='dock-creations';
    const locations=element(places,'div','dock-choices');
    if(books){
      const bookList=element(places,'div','dock-book-choices');
      bookList.setAttribute('role','group');
      bookList.setAttribute('aria-label',words('Книги','Books'));
      for(const book of books.choices){
        const button=element(bookList,'button','',books.title(book));
        button.onclick=()=>{
          if(books.open(book.id))close();
        };
      }
    }
    const source=document.createElement('div');
    space.mount(source,()=>close());
    const [marks,tools]=source.querySelectorAll('details');
    places.append(marks);
    create.append(tools,...source.children);
    const icons={
      create:'M12 5v14M5 12h14M3 3h18v18H3z',
      places:'M19 10c0 5-7 12-7 12S5 15 5 10a7 7 0 0 1 14 0M15 10a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
      card:'M5 2h14v20H5zM8 15h8M8 18h5M5 12l5-6 4 4 2-2 3 4',
      article:'M5 2h10l4 4v16H5zM15 2v5h4M8 11h8M8 15h8M8 19h4',
      home:'M3 11 12 3l9 8M5 10v11h5v-7h4v7h5V10',
      bookmarks:'M6 3h12v18l-6-4-6 4z',
      tools:'M2 18 9 5l5 9 3-5 5 9H2zm4 3h12M6 11l3 1 2-2',
      panel:'M2 7l14-4 6 6-14 5zM2 7v5l6 6 14-5V9M8 14v4M6 8l11-3',
      raise:'M2 20l6-10 6 10H2zM17 15V3m-4 4 4-4 4 4',
      lower:'M2 20l6-10 6 10H2zM17 3v12m-4-4 4 4 4-4',
      flat:'M3 18h18M5 14V9h14v5M9 5h6',
      fill:'M3 16q2-2 4 0t4 0 4 0 5 0M3 20q2-2 4 0t4 0 4 0 5 0M12 11V2M8 6l4-4 4 4',
      drain:'M3 16q2-2 4 0t4 0 4 0 5 0M3 20q2-2 4 0t4 0 4 0 5 0M12 2v9M8 7l4 4 4-4',
      undo:'M9 5 3 11l6 6M3 11h11q7 0 7 8'
    };
    const icon=id=>'<svg width="21" height="21" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><path d="'+icons[id]+'"/></svg>';
    // Reuse the dock's one hover, focus and press hint line.
    function hint(button,name){
      button.dataset.dockHint=name;
      button.setAttribute('aria-label',name);
      button.removeAttribute('title');
    }
    function disclose(row,id,details){
      const b=element(row,'button');
      b.id='dock-'+id;
      b.innerHTML=icon(id);
      const summary=details.querySelector('summary');
      summary.hidden=true;
      hint(b,summary.textContent.split(' · ')[0]);
      details.id=b.id+'-body';
      b.setAttribute('aria-controls',details.id);
      b.setAttribute('aria-expanded','false');
      b.onclick=()=>{
        details.open=!details.open;
        b.setAttribute('aria-expanded',String(details.open));
      };
    }
    let active;
    close=()=>{
      if(!active)return;
      active.setAttribute('aria-expanded','false');
      active=undefined;pane.hidden=true;
    };
    const anchor=rail.querySelector('[data-flight="desk"]');
    function tab(id,name,body){
      const button=element(rail,'button');
      anchor.before(button);
      button.id='dock-'+id;
      button.setAttribute('aria-controls',pane.id);
      button.setAttribute('aria-expanded','false');
      hint(button,name);
      button.innerHTML=icon(id);
      element(button,'span','tool-caption',name);
      button.onclick=()=>{
        const again=active===button;
        close();
        if(again)return;
        active=button;
        active.setAttribute('aria-expanded','true');
        pane.setAttribute('aria-label',name);
        create.hidden=body!==create;
        places.hidden=body!==places;
        pane.hidden=false;
        pane.scrollTop=0;
      };
      button.onkeydown=e=>{
        if(e.key==='ArrowUp'||(e.key==='Tab'&&active===button&&!e.shiftKey)){
          e.preventDefault();
          if(active!==button)button.click();
          body.querySelector('button')?.focus();
        }
      };
    }
    tab('create',words('Создать','Create'),create);
    tab('places',words('Места','Places'),places);
    for(const [kind,label] of [['card',words('Карточка','Card')],['article',({ru:'Лист',es:'Hoja',id:'Lembar'})[language]||'Sheet']]){
      const b=element(grid,'button');
      b.dataset.create=kind;
      b.innerHTML=icon(kind);
      hint(b,label);
      b.onclick=()=>{close();window.NomadPersonal.create(kind);};
    }
    disclose(grid,'tools',tools);
    const terrain=tools.querySelector('div');
    terrain.removeAttribute('style');
    terrain.className='dock-choices';
    terrain.append(tools.querySelector(':scope > button'));
    for(const b of terrain.querySelectorAll('button')){
      hint(b,b.textContent);
      b.style.removeProperty('background-color');
      b.innerHTML=icon(b.dataset.spaceMode||'undo');
    }
    grid.insertBefore(terrain.querySelector('[data-space-mode="panel"]'),grid.querySelector('#dock-tools'));
    // Notes are mounted separately after the workspace.
    const bindNote=()=>{
      const b=grid.querySelector('#notes-add');
      if(!b)return false;
      hint(b,b.querySelector('.tool-caption').textContent);
      grid.querySelector('#dock-tools').before(b);
      return true;
    };
    if(!bindNote()){
      const observer=new MutationObserver(()=>{if(bindNote())observer.disconnect();});
      observer.observe(grid,{childList:true});
    }
    for(const target of ['desk','map','periodic']){
      const node=rail.querySelector('[data-flight="'+target+'"]');
      hint(node,node.querySelector('.tool-caption').textContent.trim());
      node.addEventListener('click',()=>close());
      locations.append(node);
    }
    const home=marks.querySelector('[data-space-home]');
    if(home){
      hint(home,home.textContent);
      home.innerHTML=icon('home');
      locations.prepend(home);
    }
    disclose(locations,'bookmarks',marks);
    const add=marks.querySelector('button');
    hint(add,add.getAttribute('aria-label'));
    document.addEventListener('pointerdown',e=>{
      if(active&&!pane.contains(e.target)&&!e.target.closest('#dock-create,#dock-places'))close();
    },true);
    document.addEventListener('keydown',e=>{
      if(active&&e.key==='Escape'){
        e.preventDefault();e.stopPropagation();active.focus();close();
      }
    },true);
    dock.addEventListener('focusout',e=>{
      if(active&&e.relatedTarget&&!dock.contains(e.relatedTarget))close();
    });
  }
  return {mount,close:()=>close()};
})();

;
'use strict';

// Paper units are independent of the canvas resolution and the camera.
// Offsets, like selectionStart/End, are UTF-16 indices in the unmodified source.
(() => {
  const left=19, first=99, step=24;
  const fonts=['18px Georgia,serif','bold 25px Georgia,serif','bold 17px system-ui','bold italic 16px Georgia,serif'];
  const readerTitleFont='700 33px Georgia,serif',readerTitleSpacing='-1.155px',readerTitleStep=35.64;
  const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
  const segmenter=typeof Intl.Segmenter==='function'?new Intl.Segmenter(undefined,{granularity:'grapheme'}):null;
  const cache=new WeakMap();

  function boundaries(text,start){
    const out=[start];
    if(segmenter){
      for(const {index,segment} of segmenter.segment(text))out.push(start+index+segment.length);
    }else for(const ch of text)out.push(out[out.length-1]+ch.length);
    return out;
  }

  // Find a fitting prefix without shaping an entire 4000-character paragraph
  // for every line. Long unbroken words split only at grapheme boundaries.
  function fit(begin,end,fits){
    let lo=begin,hi=Math.min(begin+12,end);
    while(fits(hi)){
      if(hi===end)return end;
      lo=hi;hi=Math.min(end,begin+2*(hi-begin));
    }
    while(hi-lo>1){
      const mid=(lo+hi)>>1;
      if(fits(mid))lo=mid;else hi=mid;
    }
    return lo;
  }

  function bodyRuns(line,start=0,bold=false,italic=false){
    const matches=[...line.matchAll(/(\*\*)([^*\n]+)\*\*|(_)([^_\n]+)_/gu)];
    if(!matches.length&&!bold&&!italic)return null;
    const runs=[];
    let offset=0;
    for(const match of matches){
      if(match.index>offset)runs.push({start:start+offset,end:start+match.index,bold,italic});
      const marker=match[1]||match[3],text=match[2]||match[4];
      runs.push(...bodyRuns(text,start+match.index+marker.length,bold||marker==='**',italic||marker==='_'));
      offset=match.index+match[0].length;
    }
    if(offset<line.length)runs.push({start:start+offset,end:start+line.length,bold,italic});
    return runs;
  }

  function runFont(font,{bold,italic}){
    const weight=bold?'700 '+font.replace(/^(?:normal|bold|[1-9]00) /,''):font;
    return italic&&!/^(?:(?:bold|[1-9]00) )?italic /.test(weight)?'italic '+weight:weight;
  }
  function runWidth(ctx,body,runs,start,end,font){
    let width=0;
    for(const run of runs){
      const from=Math.max(run.start,start),to=Math.min(run.end,end);
      if(from>=to)continue;
      ctx.font=runFont(font,run);
      width+=ctx.measureText(body.slice(from,to)).width;
    }
    return width;
  }

  function compose(ctx,body,width,titleFont,bodyFont){
    const rows=[];
    let start=0;
    for(const raw of body.split('\n')){
      const line=raw.replace(/\r$/,'');
      const heading=titleFont?null:line.match(/^(#{2,3})[ \t]+(?=\S)/);
      const depth=heading?.[1].length??0;
      const hidden=heading?.[0].length??0;
      const points=boundaries(line.slice(hidden),start+hidden);
      const runs=titleFont?null:bodyRuns(line.slice(hidden),start+hidden);
      const font=titleFont||(depth?fonts[depth]:bodyFont||fonts[0]);
      ctx.font=font;
      let i=0;
      do{
        const limit=points.length-1;
        let j=fit(i,limit,k=>(runs?runWidth(ctx,body,runs,points[i],points[k],font)
          :ctx.measureText(body.slice(points[i],points[k])).width)<=width);
        if(j<limit){
          j=Math.max(i+1,j);
          let cut=j;
          while(cut>i&&!/\s/.test(body[points[cut]-1]))cut--;
          if(cut>i)j=cut;
        }
        rows.push({depth,font,runs,start:i?points[i]:start,points:points.slice(i,j+1),end:points[j],
          text:body.slice(points[i],points[j])});
        i=j;
      }while(i<points.length-1);
      start+=raw.length+1;
    }
    return rows;
  }

  function readerTitleRows(ctx,title,width,lines){
    const style=lines?.ink?.title;
    if(lines?.title===title&&Math.abs((style?.width??lines.width-36)-width)<.5){
      let start=0;
      return [...lines.breaks,title.length].map(end=>{
        const text=title.slice(start,end);
        const row={start,end,text,points:boundaries(text,start)};
        start=end;
        return row;
      });
    }
    ctx.save();
    ctx.letterSpacing=style?.spacing??readerTitleSpacing;
    const rows=compose(ctx,title,width,style?.font??readerTitleFont);
    ctx.restore();
    return rows;
  }
  const readerTitleExtra=(rows,leading=readerTitleStep)=>(rows.length-1)*leading;
  const capacity=(height,extra=0,lineHeight=step,first=108)=>Math.max(1,Math.floor((height-first-extra)/lineHeight));
  const printWidth=(style,lines,width,fallback)=>style?Math.max(1,style.width+width-lines.width):fallback;
  const bodyOrigin=ink=>ink?.body?.top??(ink?.rule?ink.rule.top+ink.rule.bottom+ink.rule.height+9:undefined);
  function pageAt(ctx,row,offset){
    const ink=row.readerStyle&&row.titleLines?.ink;
    const width=printWidth(ink?.body,row.titleLines,row.width,row.width-(row.readerStyle?36:40));
    const lines=compose(ctx,row.body,width,undefined,ink?.body?.font);
    const titleWidth=printWidth(ink?.title,row.titleLines,row.width,width);
    const extra=row.readerStyle?readerTitleExtra(readerTitleRows(ctx,row.title,titleWidth,row.titleLines),
      ink?.title?.leading)-(row.titleLines?.breaks?.length??0)*(ink?.title?.leading??0):0;
    const index=lines.findLastIndex(line=>line.start<=offset);
    return Math.floor(Math.max(0,index)/capacity(row.height,extra,ink?.body?.leading??(row.readerStyle?21.6:step),
      bodyOrigin(ink)));
  }
  function render({ctx,row,page=0,ink,titlePlaceholder='',bodyPlaceholder='',selection=null}){
    const {title,body,width:w,height:h}=row;
    const readerStyle=!!row.readerStyle;
    const print=readerStyle&&row.titleLines?.ink;
    const {title:titleInk,body:bodyInk}=print||{};
    const left=bodyInk?.left??(readerStyle?18:19);
    const width=printWidth(bodyInk,row.titleLines,w,w-(readerStyle?36:40));
    const titleLeft=titleInk?.left??left,titleWidth=printWidth(titleInk,row.titleLines,w,width);
    const titleStep=titleInk?.leading??readerTitleStep;
    const titleBaseline=titleInk?titleInk.top+titleStep/2:readerStyle?76:61;
    const step=bodyInk?.leading??(readerStyle?21.6:24);
    const titleFont=titleInk?.font??(readerStyle?readerTitleFont:fonts[1]);
    let layout=cache.get(ctx);
    if(!layout||layout.body!==body||layout.title!==title||layout.w!==w||layout.h!==h||layout.readerStyle!==readerStyle||layout.print!==print){
      const rows=compose(ctx,body,width,undefined,bodyInk?.font);
      const titleRows=readerStyle?readerTitleRows(ctx,title,titleWidth,row.titleLines):[
        {depth:1,start:0,points:boundaries(title,0),text:title,end:title.length}];
      layout={title,body,w,h,rows,titleRows,readerStyle,print};
      cache.set(ctx,layout);
    }
    const {rows,titleRows}=layout;
    const titleRow=titleRows[0],extra=readerTitleExtra(titleRows,titleStep)-(titleInk?(row.titleLines.breaks.length*titleStep):0);
    const ruleInk=print?.rule;
    const baseTop=bodyOrigin(print)??(readerStyle?95:79);
    const bodyTop=baseTop+extra,first=bodyInk||ruleInk?bodyTop+step/2:(readerStyle?112:99)+extra;
    const count=capacity(h,extra,step,bodyOrigin(print));
    const pages=Math.ceil(rows.length/count);
    const field=selection?.field;
    const focus=selection?.focus??(selection?.direction==='backward'?selection.start:selection?.end)??0;
    const activeTitle=titleRows.findLast(line=>line.start<=focus);
    const a=selection?.start??Math.min(selection?.anchor??focus,focus);
    const b=selection?.end??Math.max(selection?.anchor??focus,focus);

    // At a soft wrap two visual positions share one logical offset. Keep the
    // previous line for clicks at its end, otherwise favour the next line.
    function indexAt(pos){
      if(layout.affinity?.offset===pos)return layout.affinity.index;
      let low=0,high=rows.length;
      while(high-low>1){
        const mid=(low+high)>>1;
        if(rows[mid].start<=pos)low=mid;else high=mid;
      }
      return low;
    }
    if(layout.affinity?.offset!==focus)layout.affinity=null;
    const current=indexAt(focus);
    page=field==='body'?Math.floor(current/count):clamp(page,0,pages-1);

    // Lazy prefix advances preserve kerning, even after a resize. The same
    // advances drive painting, hit-testing and keyboard navigation.
    function xAt(line,pos){
      const offset=clamp(pos-line.points[0],0,line.text.length);
      if(!offset)return 0;
      const advances=line.advances??=new Map();
      if(!advances.has(offset)){
        const isTitle=titleRows.includes(line);
        if(readerStyle&&isTitle)ctx.save();
        ctx.font=isTitle?titleFont:line.font;
        if(readerStyle&&isTitle)ctx.letterSpacing=titleInk?.spacing??readerTitleSpacing;
        advances.set(offset,line.runs?runWidth(ctx,body,line.runs,line.points[0],line.points[0]+offset,line.font):
          ctx.measureText(line.text.slice(0,offset)).width);
        if(readerStyle&&isTitle)ctx.restore();
      }
      return advances.get(offset);
    }
    function nearest(line,x){
      const p=line.points;
      let lo=0,hi=p.length-1;
      while(lo<hi){
        const mid=(lo+hi)>>1;
        if(x*2<xAt(line,p[mid])+xAt(line,p[mid+1]))hi=mid;
        else lo=mid+1;
      }
      return p[lo];
    }
    function choose(index,pos){
      layout.affinity=rows[index+1]?.start===pos?{index,offset:pos}:null;
      return pos;
    }
    function move(pos,key){
      if(field==='title'&&readerStyle){
        const i=Math.max(0,titleRows.findLastIndex(line=>line.start<=pos));
        const line=titleRows[i];
        if(key==='Home')return line.start;
        if(key==='End')return line.end;
        const next=titleRows[i+(key==='ArrowUp'?-1:1)];
        return next?nearest(next,xAt(line,pos)):pos;
      }
      const i=indexAt(pos),line=rows[i];
      if(key==='Home')return choose(i,line.points[0]);
      if(key==='End')return choose(i,line.end);
      if(key!=='ArrowUp'&&key!=='ArrowDown')return pos;
      const j=i+(key==='ArrowUp'?-1:1);
      if(j<0)return choose(0,rows[0].points[0]);
      if(j>=rows.length)return choose(rows.length-1,body.length);
      return choose(j,nearest(rows[j],xAt(line,pos)));
    }

    let caret=null;
    function paint(line,i,y,placeholder,scroll=0,isTitle=false){
      const active=field===(isTitle?'title':'body');
      const style=isTitle?titleInk:bodyInk;
      const height=style?.leading??(isTitle?29:21),top=style?y-height/2:y-height+5;
      const x0=isTitle?titleLeft:left,maxWidth=isTitle?titleWidth:width;
      const at=pos=>x0+clamp(xAt(line,pos)-scroll,0,maxWidth);
      const color=style?.color??(isTitle?'#2d291f':line.depth?ink:'#312b22');
      ctx.font=isTitle?titleFont:line.font;
      if(style){
        ctx.textBaseline='middle';
        ctx.letterSpacing=style.spacing;
      }else if(readerStyle&&isTitle)ctx.letterSpacing=readerTitleSpacing;
      if(active&&a<b&&b>line.start&&a<=line.end){
        const x=at(a),right=at(b);
        const newline=!isTitle&&b>line.end&&body[line.end]==='\n';
        const span=Math.min(x0+maxWidth-x,Math.max(1,right-x+(newline?6:0)));
        ctx.fillStyle='rgba(42,111,135,.24)';
        ctx.fillRect(x,top,span,height);
        if(selection.composing){ctx.fillStyle=ink;ctx.fillRect(x,top+height-1,span,1);}
      }
      ctx.fillStyle=color;
      if(!line.text&&placeholder){
        ctx.fillStyle='rgba(49,43,34,.44)';
        ctx.fillText(placeholder,x0,y,maxWidth);
      }else if(isTitle&&!readerStyle&&!active&&xAt(line,line.end)>width){
        const room=width-ctx.measureText('…').width;
        const n=fit(0,line.points.length-1,k=>xAt(line,line.points[k])<=room);
        ctx.fillText(title.slice(0,line.points[n])+'…',left,y);
      }else if(isTitle&&!readerStyle&&active&&xAt(line,line.end)>width){
        ctx.save();ctx.beginPath();ctx.rect(left,33,width,bodyTop-33);ctx.clip();
        ctx.fillText(title,left-scroll,y);ctx.restore();
      }else if(line.runs){
        for(const run of line.runs){
          const from=Math.max(run.start,line.points[0]),to=Math.min(run.end,line.end);
          if(from>=to)continue;
          const x=xAt(line,from);
          ctx.font=runFont(line.font,run);
          ctx.fillText(body.slice(from,to),x0+x,y);
        }
      }
      else ctx.fillText(line.text,x0,y);
      if(style)ctx.textBaseline='alphabetic';
      if(style||readerStyle&&isTitle)ctx.letterSpacing='0px';
      if(active&&(isTitle?line===activeTitle:current===i)){
        caret={x:at(focus),y:top,height};
        if(a===b&&selection.visible!==false){
          ctx.fillStyle=ink;ctx.fillRect(caret.x-.7,top,1.8,height);
        }
      }
    }

    const scroll=field==='title'&&!readerStyle?Math.max(0,xAt(titleRow,focus)-width+3):0;
    titleRows.forEach((line,i)=>paint(line,-1,titleBaseline+i*titleStep,titlePlaceholder,scroll,true));
    ctx.fillStyle=ink;
    if(print?.rule){
      const rule=print.rule;
      ctx.fillStyle=rule.color;
      ctx.fillRect(rule.left,rule.top+rule.bottom+extra,printWidth(rule,row.titleLines,w,width),rule.height);
    }else if(readerStyle){ctx.globalAlpha=.12;ctx.fillRect(left,89+extra,width,1);ctx.globalAlpha=1;}
    else ctx.fillRect(left,73,width+2,1);
    const firstLine=page*count,lastLine=Math.min(firstLine+count,rows.length)-1;
    for(let i=firstLine;i<=lastLine;i++)paint(rows[i],i,first+(i-firstLine)*step,!body?bodyPlaceholder:'');
    if(pages>1){
      ctx.fillStyle=ink;ctx.font='600 13px system-ui';ctx.textAlign='right';
      ctx.fillText((page+1)+' / '+pages,w-18,h-12);ctx.textAlign='left';
    }
    const titleAt=y=>titleRows[clamp(Math.floor((y-(titleInk?.top??48))/titleStep),0,titleRows.length-1)];
    function hit(x,y){
      if(y<bodyTop)return {field:'title',offset:nearest(titleAt(y),x-titleLeft+scroll)};
      const i=clamp(firstLine+Math.floor((y-bodyTop)/step),firstLine,lastLine);
      const offset=y>first+(lastLine-firstLine)*step+9?rows[i].end:nearest(rows[i],x-left);
      return {field:'body',offset:choose(i,offset)};
    }
    // Dragging on ink selects characters. Blank paper stays a move handle.
    function overText(x,y){
      if(x<left||x>left+width||y<33)return false;
      if(y<bodyTop){const line=titleAt(y);return x>=titleLeft&&x<=titleLeft+xAt(line,line.end)-scroll;}
      const i=firstLine+Math.floor((y-bodyTop)/step);
      return i>=firstLine&&i<=lastLine&&x<=left+xAt(rows[i],rows[i].end);
    }
    return {page,pages,hit,move,caret,overText};
  }
  // Use the same glyph advances and line budget as render(), including
  // headings and hard breaks. Long entries continue on numbered pages.
  function naturalHeight(ctx,body,width){
    const lines=compose(ctx,body,width-40).length;
    return clamp(108+lines*step+8,180,468);
  }
  // Local card coordinates. The printed lines and the ray share these same
  // grapheme advances, including the horizontal scroll of the active line.
  function cardTitles({ctx,labels,active,selection,editing=true,family='Georgia, serif',detail=''}){
    const left=10,right=164,top=221,titleHeight=28,step=20;
    let caret;
    ctx.save();
    ctx.textAlign='left';
    ctx.textBaseline='alphabetic';
    const seen=new Set();
    const lines=labels.map(({lang,text,placeholder},index)=>{
      const y=index?top+titleHeight+(index-1)*step:top;
      const height=index?step:titleHeight,baseline=y+(index?13:17);
      const selected=lang===active&&selection?.field==='title';
      const focus=selected?(selection.direction==='backward'?selection.start:selection.end):0;
      const normalized=text.normalize().replace(/\s+/gu,' ').trim().toLowerCase();
      const shown=editing?text||placeholder:(!normalized||seen.has(normalized))?(index?'':placeholder):text;
      seen.add(normalized);
      if(editing){
        ctx.fillStyle=selected?'#185443ab':'#544b3d80';
        ctx.font='7px system-ui, sans-serif';
        ctx.fillText(lang.toUpperCase(),171,baseline);
      }
      ctx.font=index?'8.6px system-ui, sans-serif':`550 18px ${family}`;
      const points=boundaries(text,0);
      const width=i=>ctx.measureText(text.slice(0,i)).width;
      const scroll=Math.max(0,width(focus)-(right-left)+2);
      const x=i=>left+width(i)-scroll;
      const stops=points.map(x);
      ctx.save();ctx.beginPath();ctx.rect(left-1,y,right-left+2,height);ctx.clip();
      if(selected){
        const ascent=index?8:17;
        caret={x:x(focus),y:baseline-ascent,height:ascent+3};
        if(selection.start!==selection.end){
          ctx.fillStyle='#356a8970';ctx.fillRect(x(selection.start),caret.y,x(selection.end)-x(selection.start),caret.height);
        }else if(selection.visible){ctx.fillStyle='#124b40';ctx.fillRect(caret.x-.5,caret.y,1,caret.height);}
      }
      let printed=shown;
      if(!selected&&ctx.measureText(printed).width>right-left){
        const chars=boundaries(printed,0);
        const end=fit(0,chars.length-1,i=>ctx.measureText(printed.slice(0,chars[i])+'…').width<=right-left);
        printed=printed.slice(0,chars[end])+'…';
      }
      ctx.fillStyle=editing&&!text?'#6f645696':index?'#544b3d':'#302b25';
      ctx.fillText(printed,left-scroll,baseline);
      ctx.restore();
      return {lang,points,stops,y,height};
    });
    if(!editing&&detail){
      ctx.fillStyle='#4b443a';ctx.font='italic 10px Georgia, serif';
      ctx.fillText(detail,left,top+titleHeight+9,right-left);
    }
    ctx.restore();
    const lineAt=(x,y)=>x>=3&&x<=187&&lines.find((line,index)=>
      y>=line.y-(index===0?3:0)&&y<line.y+line.height+(index===lines.length-1?8:0));
    const overText=(x,y)=>editing&&!!lineAt(x,y);
    function hit(x,y){
      const line=editing&&lineAt(x,y);
      if(!line)return null;
      const {lang,points,stops}=line;
      let i=0;
      while(i+1<points.length&&2*x>stops[i]+stops[i+1])i++;
      return {lang,field:'title',offset:points[i]};
    }
    return {page:0,pages:1,hit,caret,overText};
  }
  globalThis.NomadPaperLayout={render,naturalHeight,pageAt,cardTitles,bodyRuns};
})();

;
'use strict';

// The browser owns IME, clipboard, text selection and the undo stack.
// Only the paper texture displays the text and insertion point.
(() => {
  const labels={
    ru:['Заголовок на листе','Текст на листе'],
    en:['Page title','Page text'],
    es:['Título en la hoja','Texto en la hoja'],
    id:['Judul halaman','Teks halaman']
  };
  function mount({bar,language,onChange,onSelection,onDone,onMove,onNext,bodyLimit=()=>4000}){
    const doc=bar.ownerDocument;
    const names=labels[language]||labels.en;
    let fields={},active=null,current=null,composing=false,timer,last;
    function stopBlink(){
      clearTimeout(timer);
      last=null;
    }
    function selection(){
      return {field:active.dataset.field,lang:active.lang,start:active.selectionStart,end:active.selectionEnd,
        direction:active.selectionDirection||'none',visible:true};
    }
    function blink(){
      if(!active||!last)return;
      last={...last,visible:!last.visible};
      onSelection(last);
      if(last)timer=setTimeout(blink,560);
    }
    function refresh(changed=false,force=false){
      if(!active)return;
      const s=selection();
      if(!force&&!changed&&last&&s.start===last.start&&s.end===last.end&&s.direction===last.direction)return;
      stopBlink();
      last=s;
      if(changed)onChange(s.field,active.value,s);
      else onSelection(s);
      if(last&&s.start===s.end&&!composing&&!doc.defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
        timer=setTimeout(blink,560);
    }
    function select(start,end=start){
      if(!active)return;
      const limit=i=>Math.max(0,Math.min(active.value.length,i));
      active.setSelectionRange(limit(Math.min(start,end)),limit(Math.max(start,end)),
        start===end?'none':start>end?'backward':'forward');
      refresh(false,true);
    }
    function keydown(e){
      e.stopPropagation();
      if(composing||e.isComposing||e.keyCode===229||!active)return;
      const {key,shiftKey,ctrlKey,metaKey,altKey}=e;
      if(key==='Escape'||key==='Enter'&&(ctrlKey||metaKey)){
        e.preventDefault();
        blur();
        onDone();
        return;
      }
      if(active.dataset.field==='title'&&(key==='Enter'||key==='Tab'&&!shiftKey)){
        e.preventDefault();
        if(!onNext?.(key))focus(current,'body',0);
        return;
      }
      if(active.dataset.field!=='body'||ctrlKey||metaKey||altKey)return;
      if(key==='Tab'&&shiftKey){
        e.preventDefault();
        focus(current,'title',current.title.length);
        return;
      }
      // The textarea's wrapping is unrelated to the shape of the printed page.
      if(!['ArrowUp','ArrowDown','Home','End'].includes(key))return;
      const {start,end,direction}=selection(),back=direction==='backward';
      const to=onMove?.(back?start:end,key);
      if(!Number.isInteger(to))return;
      e.preventDefault();
      select(shiftKey?(back?end:start):to,to);
    }
    function make(field){
      const title=field==='title';
      const el=doc.createElement(title?'input':'textarea');
      el.className='personal-paper-input';
      el.dataset.field=field;
      el.tabIndex=-1;
      el.autocomplete='off';
      el.maxLength=title?90:4000;
      el.enterKeyHint=title?'next':'enter';
      el.setAttribute('aria-label',names[title?0:1]);
      el.style.cssText='display:block!important;position:fixed!important;top:0;left:0;opacity:0!important;pointer-events:none!important;width:1px!important;height:1px!important;min-width:0!important;min-height:0!important;margin:0!important;padding:0!important;border:0!important;font-size:16px!important;resize:none;overflow:hidden';
      el.onkeydown=keydown;
      el.onkeyup=e=>{e.stopPropagation();refresh();};
      el.onkeypress=e=>e.stopPropagation();
      el.oncompositionstart=()=>{composing=true;refresh(false,true);};
      el.oncompositionend=()=>{
        composing=false;
        if(el.value.length>el.maxLength)el.oninput();
        else refresh(false,true);
      };
      el.oninput=()=>{
        if(active!==el)return;
        // A composition can temporarily exceed maxlength on some engines.
        if(el.value.length>el.maxLength){
          if(composing)return;
          el.value=el.value.slice(0,el.maxLength).replace(/[\uD800-\uDBFF]$/,'');
        }
        refresh(true);
      };
      el.onselect=()=>{if(active===el)refresh();};
      el.onblur=()=>{
        if(active!==el)return;
        stopBlink();
        active=null;
        composing=false;
        onSelection(null);
      };
      bar.append(el);
      return el;
    }
    function blur(){
      active?.blur();
    }
    function reset(){
      blur();
      for(const el of Object.values(fields))el.remove();
      fields={};current=null;
    }
    function focus(row,field,offset,end=offset){
      const lang=field==='title'?(row.lang||language):language;
      const oldFields=row.id!==current?.id?Object.values(fields):[];
      if(oldFields.length)fields={};
      current=row;
      const key=field==='title'?'title/'+lang:field;
      const el=fields[key]??=make(field);
      if(field==='body')el.maxLength=bodyLimit(row);
      if(active!==el){stopBlink();composing=false;}
      el.lang=lang;
      if(el.value!==row[field])el.value=row[field];
      // Transfer focus directly. Blurring the previous control first can
      // dismiss the iOS keyboard before it sees the next focused control.
      active=el;
      el.focus({preventScroll:true});
      for(const previous of oldFields)previous.remove();
      select(offset,end);
    }
    const update=()=>refresh();
    doc.addEventListener('selectionchange',update);
    return {focus,select,blur,destroy(){
      reset();
      doc.removeEventListener('selectionchange',update);
    }};
  }
  globalThis.NomadPaperInput={mount};
})();

;
'use strict';

// A personal reader owns an immutable text snapshot and a private reading
// position store. It never registers a catalogue entry or a journal route.
(() => {
  const labels = {
    ru: ['Статья', 'Рецепт', 'Раздел'], en: ['Article', 'Recipe', 'Section'],
    id: ['Artikel', 'Resep', 'Bagian'], es: ['Artículo', 'Receta', 'Sección'],
  };
  // Keep one measured paragraph per reading, using the same markup as the canvas.
  function printText(node) {
    const lines=node.textContent.split(/\r?\n/u);
    node.style.whiteSpace='pre-line';
    node.style.overflowWrap='anywhere';
    node.replaceChildren();
    for(const [i,line] of lines.entries()){
      if(i)node.append('\n');
      const heading=line.match(/^(#{2,3})[ \t]+(?=\S)/u);
      const text=line.slice(heading?.[0].length??0);
      const runs=globalThis.NomadPaperLayout.bodyRuns(text);
      const target=heading?node.ownerDocument.createElement('strong'):node;
      if(!runs){
        if(heading)target.textContent=text;
        else target.append(text);
      }else for(const {start,end,bold,italic} of runs){
        const value=text.slice(start,end);
        if(!bold&&!italic){target.append(value);continue;}
        const mark=node.ownerDocument.createElement(bold?'strong':'em');
        if(bold&&italic)mark.style.fontStyle='italic';
        mark.textContent=value;
        target.append(mark);
      }
      if(heading){
        const depth=heading[1].length;
        target.setAttribute('role','heading');
        target.setAttribute('aria-level',String(depth));
        target.style.font=depth===2?'bold 17px system-ui':'bold italic 16px Georgia,serif';
        node.append(target);
      }
    }
  }
  function prepare(row, primary, growth) {
    if (row?.kind!=='card' && !row?.levels?.length && !row?.sections?.length) return;
    const locale = Object.hasOwn(labels,primary) ? primary : 'ru';
    const start = row.kind==='article' ? ({ru:'Лист',es:'Hoja',id:'Lembar',en:'Sheet'})[locale] : labels[locale][(row.articleKind ?? row.kind) === 'recipe' ? 1 : 0];
    const localized = item => (window.NomadDeskFile.personalTitle?.(item,locale) ?? item.title).trim();
    const title = localized(row) || start;
    const article = {id:'personal-'+row.id, title, start, summary:row.body,
      translations:{[locale]:{title}}};
    const sections = [
      {id:'overview',kind:'overview',stage:0,directionHint:'root',title,
        paragraphs:[row.body],facts:[...(row.levels ?? [])]},
      ...(row.sections ?? []).map((section,index)=>({
        id:section.id,title:localized(section) || labels[locale][2]+' '+(index+1),
        kind:'personal',stage:index+1,directionHint:'down',
        paragraphs:[...section.levels],startAtMinimum:true,authoredLevels:true,
      })),
    ];
    const edition = {locale,sections,authoredLevels:true};
    const growthModule = {...growth,articleGrowthSections(source,...rest) {
      return source === article ? edition : growth.articleGrowthSections(source,...rest);
    }};
    // A separate instance per session also works with long imported row IDs.
    const sizes = window.NomadDeskFile.readingSizes();
    const memory = {
      readingSize:section=>sizes.get('personal',section,locale),
      rememberSize:(section,size,rect)=>sizes.put('personal',section,locale,size,rect),
    };
    for(const sheet of row.layout?.sheets??[])memory.rememberSize(sheet.section,sheet);
    return {article,growthModule,memory};
  }

  // Save only committed sheets. During a drag, resize or peel the live mesh
  // can have a temporary elevation or curl that must not survive a reload.
  function capture(row,panel,memory,open){
    const prior=new Map(row.layout?.sheets.map(sheet=>[sheet.section,sheet]));
    const sheets=[];
    function remember(section,rect,element){
      if(rect)memory.rememberSize(section,{w:rect.width,h:rect.height},rect);
      const saved=memory.readingSize(section);
      if(!saved)return;
      const mark=element?.querySelector('.habitat-level')?.textContent;
      const level=Number(mark?.match(/\d+/)?.[0]??prior.get(section)?.level??0);
      const {w,h,pose}=saved;
      sheets.push({section,w,h,...(pose && {pose}),level,open:!!rect});
    }
    // The curled face already shows the minimum text, but committedRoot
    // still describes the pre-gesture sheet. Keep both parts of that state.
    remember('root',panel.committedRoot,panel.layout?.().curl ? undefined : panel.element);
    const visible=new Map((panel.growth?.snapshots()??[]).map(sheet=>[sheet.id,sheet]));
    for(const {id} of row.sections??[]){
      const leaf=visible.get('growth/'+panel.id+'/'+id+'-0');
      if(leaf?.dynamic || leaf?.moving || leaf?.curl){
        if(prior.has(id))sheets.push(prior.get(id));
        continue;
      }
      remember(id,leaf && {...leaf.sheetBounds,elevation:leaf.restElevation,rotation:leaf.rotation,beneath:leaf.beneath},leaf?.ink);
    }
    const result={open,sheets};
    return window.NomadDeskFile.personalReading(row,result);
  }

  // Recreate ranges from the *current* text. Do not persist character
  // offsets, translated labels or fragments of the old article.
  function restore(row,growth){
    if(!growth || !row.layout)return;
    const {layout,locale}=growth.position;
    const pages=[],sheets={};
    for(const {section,w,h,pose,open,level} of row.layout.sheets){
      if(section==='root' || !open || !pose)continue;
      const text=row.sections?.find(item=>item.id===section)?.levels.join('\n');
      if(text===undefined)continue;
      pages.push({ranges:[{sourceId:section,from:0,to:text.length}],format:'8x13',flow:'one',
        leafSize:{w,h,level,rotation:pose.rotation}});
      sheets[section+'-0']={...pose,docked:false,manual:true,side:'down',parent:'root'};
    }
    return !pages.length || growth.restore({layout,locale,pages,sheets});
  }
  // Closed leaves have no mesh to translate. Keep their poses relative to
  // their moving owner. The editor commits the row once on release.
  function moveStored(row,dx,dy,memory){
    if(!row.layout || !Number.isFinite(dx) || !Number.isFinite(dy))return;
    for(const sheet of row.layout.sheets){
      if(!sheet.pose || (memory && sheet.open))continue;
      const {x,y,rotation,elevation}=sheet.pose;
      if(Math.max(Math.abs(x+dx),Math.abs(y+dy))>100000)continue;
      sheet.pose={x:x+dx,y:y+dy,rotation,elevation};
      memory?.rememberSize(sheet.section,sheet);
    }
  }
  window.NomadPersonalReader = Object.freeze({prepare,printText,capture,restore,moveStored});
})();

;
'use strict';

// Personal sheets use the same board stock, support solver, picking ray and
// workspace as the atlas. Text, selection and cursor share the face texture.
(() => {
  const key='nomad101.personal.v1';
  const bodyDepth=row=>row.kind==='card'?(globalThis.NomadCardStock?.depth??2.38):.45;
  const supportBody=(row,cardOrder)=>({x:row.x,y:row.y,angle:row.angle,
    halfX:row.width/2,halfY:row.height/2,depth:bodyDepth(row),cardOrder});
  const kinds=['card','article','recipe'];
  const words={
    ru:['Карточка','Лист','Рецепт','Мои материалы','Название','Текст · ## перед заголовком раздела','Готово','Удалить','Удалить?','Ингредиенты','Приготовление','Повернуть','Предыдущая страница','Следующая страница','Новая карточка','На столе уже 64 материала','Не удалось прочитать материалы. Исходные данные сохранены.','Приблизить · переместить стрелками'],
    en:['Card','Sheet','Recipe','My pages','Title','Text · ## before a heading','Done','Delete','Delete?','Ingredients','Method','Rotate','Previous page','Next page','New card','64 pages on the table','Unable to read personal pages. Original data preserved.','Focus · move with arrow keys'],
    es:['Ficha','Hoja','Receta','Mis páginas','Título','Texto · ## antes del título','Listo','Eliminar','¿Eliminar?','Ingredientes','Preparación','Girar','Página anterior','Página siguiente','Nueva ficha','Ya hay 64 páginas','No se pudieron leer las páginas. Se conservan los datos.','Mover con flechas'],
    id:['Kartu','Lembar','Resep','Halaman saya','Judul','Teks · ## sebelum judul','Selesai','Hapus','Hapus?','Bahan','Cara membuat','Putar','Sebelumnya','Berikutnya','Kartu baru','Sudah ada 64 halaman','Halaman tidak terbaca. Data asli disimpan.','Pindahkan dengan panah']
  };
  // Source offsets stay in UTF-16, the same as the native text controls.
  function formatText(value,start,end,action){
    if(action==='heading'){
      const left=start?value.lastIndexOf('\n',start-1)+1:0;
      const prefix=value.slice(left).match(/^#{2,3}[ \t]+/)?.[0]||'';
      const add=prefix?'':'## ';
      const shift=i=>Math.max(left,i+add.length-prefix.length);
      return {value:value.slice(0,left)+add+value.slice(left+prefix.length),start:shift(start),end:shift(end)};
    }
    const marker=action==='italic'?'_':'**';
    const size=marker.length;
    if(start===end){
      const l=value.slice(0,start).match(/[^\s*_]+$/u)?.[0]||'';
      const r=value.slice(end).match(/^[^\s*_]+/u)?.[0]||'';
      start-=l.length;end+=r.length;
    }
    if(start>=size&&value.slice(start-size,start)===marker&&value.slice(end,end+size)===marker){
      return {value:value.slice(0,start-size)+value.slice(start,end)+value.slice(end+size),start:start-size,end:end-size};
    }
    const lineStart=start?value.lastIndexOf('\n',start-1)+1:0;
    const lineBreak=value.indexOf('\n',start);
    const line=value.slice(lineStart,lineBreak<0?value.length:lineBreak);
    const styled=action==='italic'?/_([^_]+)_/gu:/\*\*([^*]+)\*\*/gu;
    for(const match of line.matchAll(styled)){
      const first=lineStart+match.index,last=first+match[0].length;
      if(start<first+size||end>last-size)continue;
      return {value:value.slice(0,first)+match[1]+value.slice(last),start:start-size,end:end-size};
    }
    const portion=value.slice(start,end);
    const lines=portion.split('\n');
    const hasMarkers=line=>line.length>2*size&&line.startsWith(marker)&&line.endsWith(marker)
      &&!line.slice(size,-size).includes(marker);
    const unwrap=lines.every(line=>!line.trim()||hasMarkers(line));
    const formatted=portion?lines.map(line=>!line.trim()?line:unwrap?line.slice(size,-size):marker+line+marker).join('\n'):marker+marker;
    const inset=!portion||(lines.length===1&&portion.trim()&&!unwrap)?size:0;
    return {value:value.slice(0,start)+formatted+value.slice(end),start:start+inset,end:start+formatted.length-inset};
  }
  const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
  const coord=x=>Number.isFinite(x)&&Math.abs(x)<=100000;
  const structured=r=>!!(r?.levels?.length||r?.sections?.length);
  const extraLength=({levels=[],sections=[]})=>sections.reduce((n,s)=>n+s.levels.reduce((a,v)=>a+v.length,0),
    levels.reduce((a,v)=>a+v.length,0));
  function validStructure(r){
    const {levels=[],sections=[]}=r;
    const text=(v,max)=>typeof v==='string'&&v.length<=max;
    const paragraphs=(a,max)=>Array.isArray(a)&&a.length<=max&&a.every(v=>text(v,1000));
    return paragraphs(levels,10)&&Array.isArray(sections)&&sections.length<=8&&
      sections.every(s=>s&&Object.keys(s).every(k=>['id','title','titles','levels'].includes(k))&&typeof s.id==='string'&&/^s-[a-zA-Z0-9_-]{1,30}$/.test(s.id)&&
        text(s.title,48)&&paragraphs(s.levels,11)&&s.levels.length>0)&&
      new Set(sections.map(s=>s.id)).size===sections.length&&r.body.length+extraLength(r)<=12000;
  }
  const bodyLimit=r=>Math.min(4000,12000-extraLength(r));
  const labels={
    ru:['Добавить карточку','Превратить карточку в лист','Превратить карточку в лист и фото?','Открыть статью','Закрыть статью','В книгу','Вынуть и изменить','В книге','Не удалось сохранить изменения.','Шаблон рецепта'],
    en:['Add card','Convert card to sheet','Convert card to sheet and photo?','Open article','Close article','Put in book','Take out and edit','In book','Could not save changes.','Recipe template'],
    es:['Añadir ficha','Convertir ficha en hoja','¿Convertir ficha en hoja y foto?','Abrir artículo','Cerrar artículo','Al libro','Sacar y editar','En el libro','No se pudo guardar.','Plantilla de receta'],
    id:['Tambah kartu','Ubah kartu menjadi lembar','Hapus sampul dan foto?','Buka artikel','Tutup artikel','Ke buku','Ambil dan edit','Di buku','Gagal menyimpan.','Templat resep']
  };
  function decode(raw){
    const rows=JSON.parse(raw??'[]');
    if(!Array.isArray(rows)||rows.length>64||!rows.every(r=>r&&typeof r.id==='string'&&
      /^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,95}$/.test(r.id)&&kinds.includes(r.kind)&&
      typeof r.title==='string'&&r.title.length<=90&&typeof r.body==='string'&&r.body.length<=4000&&
      validStructure(r)&&(globalThis.NomadDeskFile?.validPersonalState?.(r)??true)&&
      coord(r.x)&&coord(r.y)&&coord(r.angle)&&(r.cardOrder===undefined||coord(r.cardOrder))&&
      (globalThis.NomadPersonalCard?.valid(r)??!r.card)&&
      (r.inBook===undefined||typeof r.inBook==='boolean'&&r.kind==='card'&&r.card===true)&&
      (r.articleKind===undefined||['recipe','article'].includes(r.articleKind)&&r.kind==='card'&&r.card===true)&&
      (r.kind==='card'&&r.card===true?r.width===190&&r.height===304:
      coord(r.width)&&r.width>=220&&r.width<=1200&&coord(r.height)&&r.height>=160&&r.height<=1200))||
      new Set(rows.map(r=>r.id)).size!==rows.length)throw TypeError('Invalid personal sheets');
    // In v1 text-only "cards" were short rectangular articles.
    for(const r of rows)if(r.kind==='card'&&r.card!==true)r.kind='article';
    return rows;
  }
  const template=(kind,t)=>kind==='recipe'?'## '+t[9]+'\n\n## '+t[10]+'\n':'';
  function linesFor(text,width,measure){
    const rows=[];
    for(const line of text.split('\n')){
      const heading=line.match(/^(#{2,3})[ \t]+\S/)?.[1].length??0;
      let row='';
      for(const word of line.replace(/^#{2,3}[ \t]+(?=\S)/,'').split(/\s+/)){
        if(row&&measure(row+' '+word,heading)>width){rows.push({row,heading});row='';}
        if(row)row+=' ';
        if(measure(word,heading)<=width)row+=word;
        else for(const letter of word){
          if(row&&measure(row+letter,heading)>width){rows.push({row,heading});row='';}
          row+=letter;
        }
      }
      rows.push({row,heading});
    }
    return rows;
  }

  function boundsOf(r){
    const a=r.angle*Math.PI/180,c=Math.abs(Math.cos(a)),s=Math.abs(Math.sin(a));
    const width=r.width*c+r.height*s,height=r.height*c+r.width*s;
    return {x:r.x-width/2,y:r.y-height/2,width,height};
  }
  // Personal pages store the centre in world coordinates. Rotate the pointer
  // delta into paper coordinates, then translate by half the actual change.
  function resize(r,corner,dx,dy){
    const a=r.angle*Math.PI/180,c=Math.cos(a),s=Math.sin(a);
    const i=corner.endsWith('w')?-1:1,j=corner.startsWith('n')?-1:1;
    const width=clamp(r.width+i*(c*dx+s*dy),r.owner?275:220,r.owner?1080:1200);
    const height=clamp(r.height+j*(c*dy-s*dx),r.owner?178:160,r.owner?900:1200);
    const x=i*(width-r.width)/2,y=j*(height-r.height)/2;
    return {...r,width,height,x:r.x+c*x-s*y,y:r.y+s*x+c*y};
  }
  function rotate(r,start,p){
    const a=Math.atan2(p.y-r.y,p.x-r.x)-Math.atan2(start.y-r.y,start.x-r.x)+r.angle*Math.PI/180;
    const angle=Math.atan2(Math.sin(a),Math.cos(a))*180/Math.PI;
    return {...r,angle:Math.abs(angle)<2.5?0:angle};
  }
  function near(a,b,pad){
    return a.x<b.x+b.width+pad&&a.x+a.width>b.x-pad&&a.y<b.y+b.height+pad&&a.y+a.height>b.y-pad;
  }
  // Article ink is still painted in a separate layer. Until it shares
  // depth, keep a moving sheet off the printed area and exposed tabs.
  function collides(r,papers){
    const box=boundsOf(r);
    return papers.some(p=>near(box,{...p,height:p.height+108},5));
  }
  // Place new stock beside the closest open page. Include clearance for
  // protruding tabs, and use the rotated extents of other private sheets.
  function freeSpot(at,width,height,obstacles,rows){
    const occupied=obstacles.concat(rows.map(boundsOf)).filter(b=>Number.isFinite(b.x+b.y+b.width+b.height));
    const candidates=[at];
    for(const b of occupied){
      const left=b.x-width/2-36,right=b.x+b.width+width/2+36;
      const top=b.y-height/2-44,bottom=b.y+b.height+height/2+118;
      candidates.push({x:left,y:at.y},{x:right,y:at.y},{x:at.x,y:top},{x:at.x,y:bottom},
        {x:left,y:top},{x:right,y:top},{x:left,y:bottom},{x:right,y:bottom});
    }
    const distance=p=>Math.hypot(at.x-p.x,at.y-p.y);
    return candidates.sort((a,b)=>distance(a)-distance(b)).find(p=>coord(p.x)&&coord(p.y)&&
      occupied.every(b=>p.x+width/2<=b.x-34||p.x-width/2>=b.x+b.width+34||
        p.y+height/2<=b.y-42||p.y-height/2>=b.y+b.height+116))??at;
  }
  let editor,renderer,panel,highest=0;
  function menu(container,close,language){
    panel={container,close,language};
    editor?.menu();
  }
  function scene({THREE,scene,view,camera,viewport,boards,invalidate,invalidateInk=invalidate,createToolPicker,makeBoard,loadStudioStock,createLeafHandles,createPersonalStrap}){
    const root=new THREE.Group(),items=new Map();
    root.name='Personal sheets';
    scene.add(root);
    const pick=createToolPicker({THREE,root,view,scene,viewport});
    const handles=createLeafHandles?.(THREE,{camera,scene,view,viewport,invalidate});
    const spread=new THREE.Group(),ink={},entry={spread};
    spread.name='Personal page controls';
    function frame(r,z,drag){
      if(!handles)return;
      if(!r||r.kind==='card'||!items.has(r.id)){
        handles.drop(entry);spread.removeFromParent();return;
      }
      if(!spread.parent)scene.add(spread);
      const a=r.angle*Math.PI/180,c=Math.cos(a),s=Math.sin(a);
      spread.rotation.z=-a;
      spread.position.set(r.x-(r.width*c-r.height*s)/2,-r.y+(r.width*s+r.height*c)/2,z);
      const turn=drag?.action==='rotate',active=turn||drag?.action==='resize';
      entry.width=r.width;entry.height=r.height;
      entry.snapshot={selected:true,localGrips:true,carrying:!!drag&&!active,progress:1,ink,rotating:turn,curl:active?{corner:drag.corner}:null};
      handles.update(entry,entry.snapshot);
      spread.updateMatrixWorld(true);
    }
    const edge=new THREE.MeshStandardMaterial({color:0xd4bfa0,roughness:.97});
    let paper,dead=false,loading=false,region,snapshot;
    function build(r){
      if(!loading){
        loading=true;
        loadStudioStock().then(stock=>{
          if(dead||!stock)return;
          paper=stock;
          for(const item of items.values())item.stale=true;
          editor?.paint();
        }).catch(()=>{});
      }
      const canvas=document.createElement('canvas');
      const scale=r.kind==='card'?3.5:Math.min(1.6,850/Math.max(r.width,r.height));
      canvas.width=Math.ceil(r.width*scale);
      canvas.height=Math.ceil(r.height*scale);
      const ctx=canvas.getContext('2d');
      ctx.scale(scale,scale);
      if(r.kind==='card'){
        ctx.fillStyle='#f4e6cd';ctx.fillRect(0,0,r.width,r.height);
      }
      const map=new THREE.CanvasTexture(canvas);
      map.colorSpace=THREE.SRGBColorSpace;
      map.anisotropy=4;
      const face=new THREE.MeshStandardMaterial({map,roughness:.99});
      const contour=r.kind==='card'?{radius:7.7*r.width/190,irregularity:.52*r.width/190,fineEdge:true}:{radius:7,irregularity:.54};
      const geometry=makeBoard(THREE,{width:r.width,height:r.height,seed:r.id,...contour});
      const mesh=new THREE.Mesh(geometry,[face,edge]);
      mesh.name='personal/'+r.id;
      mesh.userData.action=r.id;
      mesh.scale.z=bodyDepth(r);
      mesh.castShadow=mesh.receiveShadow=true;
      root.add(mesh);
      const strap=r.kind==='card'&&createPersonalStrap?.({THREE,mesh,row:r});
      return {mesh,strap,tools:null,ctx,map,w:r.width,h:r.height,kind:r.kind,stale:true,dispose(){
        globalThis.NomadPersonalCard?.dispose(ctx);
        this.tools?.dispose();
        globalThis.NomadPersonalCard.removeTab(strap);
        mesh.removeFromParent();geometry.dispose();face.dispose();map.dispose();
      }};
    }
    function print(item,r,t,page,selection=null,appearance=r){
      const {ctx,map}=item,{width:w,height:h}=r;
      if(r.kind==='card'){
        const art=globalThis.NomadPersonalCard;
        const draw=()=>{
          const y=220,height=65;
          if(item.stock){
            const sourceScale=item.stock.height/h;
            ctx.drawImage(item.stock,0,y*sourceScale,item.stock.width,height*sourceScale,0,y,w,height);
          }else{
            ctx.fillStyle='#f4e6cd';ctx.fillRect(0,y,w,height);
          }
          item.layout=editor.cardLayout(ctx,r,item.family);
          map.needsUpdate=true;
        };
        const sameArt=(a,b)=>a&&a.image===b.image&&a.color===b.color&&a.pattern===b.pattern;
        if(item.committedStock?.art!==item.renderedArt&&sameArt(item.renderedArt,r)){
          item.committedStock={stock:item.stock,family:item.family,art:item.renderedArt};
        }
        if(!sameArt(item.requestedArt,appearance)){
          const {image,color,pattern}=appearance,requestedArt={image,color,pattern};
          Object.assign(item,{requestedArt,page:0,pages:1,stale:false});
          if(sameArt(item.committedStock?.art,requestedArt)){
            art.dispose(ctx);
            const {stock,family}=item.committedStock;
            ctx.drawImage(stock,0,0,w,h);
            Object.assign(item,{stock,family,renderedArt:requestedArt});
            draw();
          }else{
            art.paint({ctx,row:appearance,language:editor.language,baseOnly:true,invalidate:(stock,family)=>{
              Object.assign(item,{stock,family,renderedArt:requestedArt});draw();invalidateInk();
            }});
          }
        }
        const key=editor.cardKey(r);
        if(item.key!==key){item.key=key;draw();}
        return;
      }
      if(!item.stale&&item.title===r.title&&item.body===r.body&&item.page===page&&item.kind===r.kind&&
        item.image===r.image&&item.color===r.color&&item.pattern===r.pattern&&item.selection===selection&&item.caption===r.caption)return;
      item.caption=r.caption;
      item.selection=selection;
      const kind=kinds.indexOf(r.kind),ink=['#2e6458','#345575','#994a2f'][kind];
      ctx.fillStyle='#fff9e9';ctx.fillRect(0,0,w,h);
      if(paper){ctx.globalAlpha=.43;ctx.drawImage(paper,0,0,w,h);ctx.globalAlpha=1;}
      ctx.fillStyle=r.readerStyle?'#2e6458':ink;
      if(!r.owner&&!r.readerStyle){
        ctx.globalAlpha=.48;ctx.fillRect(13,17,1.25,h-34);ctx.globalAlpha=1;
      }else if(!r.readerStyle)ctx.fillRect(19,18,6,13);
      ctx.font=r.readerStyle?'750 14px system-ui':'bold 12px system-ui';
      const articleLabel=({ru:'Статья',id:'Artikel',es:'Artículo'})[editor?.language]||'Article';
      const label=r.readerStyle||r.owner?articleLabel:r.caption??t[kind];
      const readerInk=r.readerStyle&&r.titleLines?.ink;
      const mark=style=>{
        ctx.save();
        ctx.textBaseline='middle';
        ctx.font=style.font;
        ctx.letterSpacing=style.spacing;
        ctx.fillStyle=style.color;
        ctx.fillText(style.text,style.left,style.top+style.leading/2);
        ctx.restore();
      };
      if(readerInk?.category)mark(readerInk.category);
      else if(!r.sectionLeaf)ctx.fillText(label.toUpperCase(),r.readerStyle?18:r.owner?33:20,r.readerStyle?34:29,w-80);
      if(r.readerStyle&&Number.isInteger(r.readingLevel)){
        if(readerInk?.level)mark({...readerInk.level,left:readerInk.level.left+w-r.titleLines.width});
        else{
          ctx.font='600 10px monospace';ctx.textAlign='right';
          ctx.fillText('lvl '+r.readingLevel,w-18,34);ctx.textAlign='left';
        }
      }
      item.layout=globalThis.NomadPaperLayout.render({ctx,row:r,page,ink,titlePlaceholder:t[4],selection,
        bodyPlaceholder:r.owner&&!selection?'':({ru:'Нажмите, чтобы писать…',es:'Toca para escribir…',id:'Ketuk untuk menulis…'}[editor?.language]||'Tap to write…')});
      map.needsUpdate=true;
      Object.assign(item,{title:r.title,body:r.body,kind:r.kind,page:item.layout.page,pages:item.layout.pages,stale:false});
    }
    function sync(rows,levels,t,pages,selected,drag,appearanceFor){
        for(const [id,item] of items)if(!levels.has(id)){item.dispose();items.delete(id);}
        for(const r of rows){
          // Keep model data and page indices, retire only GPU resources.
          if(region&&!near(region,boundsOf(r),items.has(r.id)?1400:560)){
            items.get(r.id)?.dispose();
            items.delete(r.id);
            continue;
          }
          const old=items.get(r.id);
          if(!old||old.w!==r.width||old.h!==r.height||(old.kind==='card')!==(r.kind==='card')){
            old?.dispose();items.set(r.id,build(r));
          }
          const item=items.get(r.id);
          const appearance=r===selected?appearanceFor(r):r;
          print(item,r,t,pages.get(r.id)??0,r.draftSelection??(r===selected?editor?.selection:null),appearance);
          pages.set(r.id,item.page);
          const {mesh}=item;
          if(r===selected||r.draftTools){
            const compactFormat=r.kind!=='card'&&globalThis.NomadPersonalCard.compactPaperTools().matches;
            if(!item.tools||item.compactFormat!==compactFormat){
              item.tools?.dispose();
              item.tools=globalThis.NomadPersonalCard.createTools({mesh,row:r,boards,strap:item.strap,invalidate:invalidateInk,compactFormat});
              item.compactFormat=compactFormat;
            }
            item.tools.update(true,r.draftTools||editor?.editingSurface===r,drag?.r===r?drag.patternIndex:undefined,appearance,!editor?.isOpen(r.id));
          }else if(item.tools){
            item.tools.dispose();item.tools=null;
          }
          if(item.strap&&!item.tools)item.strap.visible=false;
          // The tint belongs to the existing lit 3D face, including its depth test.
          if(r.kind==='card')mesh.material[0].color.setHex(r===selected?0xfff3dd:0xffffff);
          mesh.position.set(r.x,-r.y,levels.get(r.id)-mesh.scale.z/2);
          if(r.pocketProxy)mesh.scale.set(r.pocketProxy.scale,r.pocketProxy.scale,mesh.scale.z);
          mesh.rotation.z=-r.angle*Math.PI/180;
          mesh.updateMatrixWorld();
        }
        const editable=editor?.editingSurface===selected?selected:null;
        frame(editable,levels.get(editable?.id),drag);
    }
    function frontHit(x,y){
      if(!items.size)return;
      const result=pick(x,y);
      if(!result)return;
      // The common ray ignores the final .01 world units for self-contact.
      // At that seam give the actual overlying paper ink its own event.
      const sheet=document.elementFromPoint?.(x,y)?.closest('.world-growth-page,.table-paper');
      const elevation=parseFloat(sheet?.style.getPropertyValue('--paper-elevation'));
      if(elevation>=result.hit.point?.z-.01)return;
      return result;
    }
    const removeHover=globalThis.NomadPersonalCard.bindTabHover(viewport,frontHit,()=>!!items.size,invalidateInk,()=> (labels[editor?.language]??labels.en)[3]);
    renderer={
      pick:(x,y)=>frontHit(x,y)?.action,
      // Read UVs only after scene-wide occlusion testing. The face uses the
      // same normalized axes as the text, with the canvas y axis inverted.
      target(x,y){
        const result=frontHit(x,y);
        if(!result)return;
        const {hit,action:id}=result,item=items.get(id);
        if(!item&&id?.startsWith('strap:'))return {id:id.slice(6),strap:true};
        if(!item&&id?.startsWith('personal-tool:')){
          const [,tool,...owner]=id.split(':');
          return {id:owner.join(':'),tool,z:hit.point.z};
        }
        if(!item||hit.face?.materialIndex!==0||!hit.uv)return {id};
        const u=hit.uv.x*item.w,v=(1-hit.uv.y)*item.h;
        const header=!!item.strap&&v<=item.h/2-item.strap.position.y;
        if(!item.layout)return {id,header};
        const inside=item.kind==='card'||u>=10&&u<=item.w-10&&v>=33&&v<=item.h-14;
        return {id,header,position:inside?item.layout.hit(u,v):null,overText:inside&&item.layout.overText(u,v)};
      },
      repaint(row,t,pages,selection){
        const item=items.get(row.id);
        if(!item)return;
        print(item,row,t,pages.get(row.id)??0,selection,snapshot?.[6]?.(row)??row);
        pages.set(row.id,item.page);
        invalidateInk();
      },
      handle:(x,y,type)=>ink.pickHabitatHandle?.(x,y,type),
      paint(rows,levels,t,pages,selected,drag,appearanceFor){
        snapshot=[rows,levels,t,pages,selected,drag,appearanceFor];
        if(region)sync(...snapshot);
        invalidate();
      },
      update({world}){
        region=world;
        handles?.refresh();
        if(!snapshot||!snapshot[0].some(r=>{
          const live=items.has(r.id);
          return live!==near(region,boundsOf(r),live?1400:560);
        }))return false;
        sync(...snapshot);
        editor?.controls();
        return true;
      },
      forEachTab:visit=>{for(const item of items.values())if(item.tools)item.mesh.children.forEach(visit);},
      info:id=>items.get(id),
      covers:()=>Array.from(items.values(),({mesh,w,h})=>({
        x:mesh.position.x-w/2,y:-mesh.position.y-h/2,width:w,height:h,
        elevation:mesh.position.z+mesh.scale.z/2,angle:-mesh.rotation.z*180/Math.PI
      })),
      destroy(){
        dead=true;
        removeHover();
        if(renderer===this)renderer=undefined;
        root.removeFromParent();
        handles?.dispose();spread.removeFromParent();
        for(const item of items.values())item.dispose();
        edge.dispose();items.clear();
      }
    };
    editor?.paint();
    return renderer;
  }

  function mount({camera,viewport,storage,language,languages,focusPersonal,noteElevation,outlinePersonal,motion,articleFrame,onChange,onLoadsChanged,editingPage,obstacles=()=>[],paperObstacles=()=>[],bookBounds=()=>null,onBookChange,personalReader,books,flightSolids}){
    const t=words[language]||words.en;
    const [addLabel,removeLabel,confirmLabel,showLabel,closeLabel,storeLabel,takeLabel,bookLabel,errorLabel,recipeLabel]=labels[language]||labels.en;
    let rows=[],broken=false;
    try{rows=decode(storage.getItem(key));}catch{broken=true;}
    const initialOrder=highest;
    const dock=document.getElementById('table-toolbox');
    const fly=focusPersonal??((target,done)=>camera.fly(target,motion.matches?0:260,false,undefined,done));
    const codes=[...new Set([language,...(languages?.().secondary||[])])].filter(code=>Object.hasOwn(words,code));
    const translated=(r,lang)=>r.titles?.[lang]??(lang===language?r.title:'');
    const putTitle=(r,lang,text)=>{
      if(lang===language)r.title=text;
      if(text.trim())(r.titles??={})[lang]=text;
      else if(r.titles){delete r.titles[lang];if(!Object.keys(r.titles).length)delete r.titles;}
    };
    const bar=document.createElement('section');
    bar.id='personal-editor';bar.hidden=true;
    bar.setAttribute('aria-label',t[3]);
    bar.innerHTML='<div><input type="text" maxlength="90" autocomplete="off"><select hidden></select></div><textarea maxlength="4000" rows="3"></textarea><div class="personal-tools"></div>';
    const status=document.getElementById('table-dock-status');
    const context=node=>dock.insertBefore?dock.insertBefore(node,status):dock.append(node);
    context(bar);
    const title=bar.querySelector('input'),body=bar.querySelector('textarea');
    const titleLanguage=bar.querySelector('select');
    titleLanguage.setAttribute('aria-label',({ru:'Язык названия',id:'Bahasa judul',es:'Idioma del título'})[language]||'Title language');
    for(const code of codes){
      const option=document.createElement('option');
      option.value=code;option.textContent=code.toUpperCase();titleLanguage.append(option);
    }
    const tools=bar.lastChild;
    title.placeholder=t[4];body.placeholder=t[5].replace('##','## / ###');
    title.setAttribute('aria-label',t[4]);body.setAttribute('aria-label',body.placeholder);
    function button(parent,label,run,short=label){
      const el=document.createElement('button');
      el.type='button';el.textContent=short;el.title=label;el.setAttribute('aria-label',label);
      el.onclick=run;parent.append(el);return el;
    }
    function symbol(el,path){
      el.dataset.dockHint=el.title;
      el.removeAttribute('title');
      el.innerHTML='<svg aria-hidden="true" width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round"><path d="'+path+'"/></svg>';
    }
    function more(parent,host){
      const label=({ru:'Инструменты',es:'Herramientas',id:'Alat'})[language]||'Tools';
      const el=button(parent,label,()=>set(!host.hasAttribute('data-more')));
      el.id=host===bar?'personal-options':'personal-more';
      el.dataset.moreButton='';
      el.classList?.add?.('personal-tools-toggle');
      function set(value=false){
        el.hidden=viewport.clientWidth>=760;
        host.toggleAttribute('data-more',value||el.hidden);el.setAttribute('aria-expanded',String(value));
      }
      set();return set;
    }
    let current,hold,timer,loads=[],read,armed=false,suppress,selection,bookmark;
    let picked,reader,autoHeight,editOffset,session,builder,visible=[],titleLang=language, pocketProxy;
    const surface=()=>current&&reader?.owner===current?reader:current;
    const cover=()=>surface()?.kind==='card';
    function cardLayout(ctx,r,family){
      const editing=editor.editingCover===r;
      return globalThis.NomadPersonalCard.titleLayout({ctx,row:r,language,codes,
        active:titleLang,selection:editing?selection:null,editing,family});
    }
    function cardKey(r){
      const editing=editor.editingCover===r;
      return JSON.stringify([codes.map(lang=>translated(r,lang)),r.articleKind==='recipe'?r.body:null,
        editing,editing?titleLang:null,editing?selection:null]);
    }
    function focusInput(field,offset,end=offset,lang=language){
      if(field==='title')setTitleLanguage(lang);
      const row=field==='title'?{...current,title:translated(current,lang),lang}:current;
      input.focus(row,field,offset,end);
    }
    function formatField(field,action){
      const result=formatText(field.value,field.selectionStart,field.selectionEnd,action);
      if(field.maxLength>=0&&result.value.length>field.maxLength)return;
      field.focus({preventScroll:true});
      field.value=result.value;
      field.setSelectionRange(result.start,result.end);
      field.dispatchEvent(new Event('input',{bubbles:true}));
    }
    function formatBody(action){
      if(!current||cover())return;
      if(inline()){
        const b=bookmark?.field==='body'?bookmark:null;
        focusInput('body',b?.start??current.body.length,b?.end??current.body.length);
        const field=document.activeElement;
        if(field?.dataset?.field==='body')formatField(field,action);
      }else formatField(body,action);
    }
    function setTitleLanguage(lang){
      titleLang=codes.includes(lang)?lang:language;
      titleLanguage.value=titleLang;
      title.lang=titleLang;
      title.placeholder=words[titleLang][4];
      title.setAttribute('aria-label',title.placeholder+' · '+titleLang.toUpperCase());
      title.value=translated(current,titleLang);
    }
    titleLanguage.onchange=()=>{
      setTitleLanguage(titleLanguage.value);
      bookmark={field:'title',lang:titleLang,start:title.value.length,end:title.value.length,direction:'none'};
    };
    const resumeEdit=new WeakMap();
    const actions=document.createElement('div');
    actions.id='personal-actions';actions.hidden=true;
    context(actions);
    const contentLabel=({ru:'Содержание',es:'Contenido',id:'Isi'})[language]||'Contents';
    const mainArticle=({ru:'Основная статья',es:'Artículo principal',id:'Artikel utama'})[language]||'Main article';
    const contents=button(actions,contentLabel,()=>buildContents());
    contents.id='personal-contents';
    const showPage=button(actions,showLabel,togglePage);
    showPage.id='personal-show-page';
    const readPrev=button(actions,t[12],()=>turnPage(-1),'‹');
    const readNext=button(actions,t[13],()=>turnPage(1),'›');
    const store=button(actions,storeLabel,storeInBook);
    store.id='personal-store';
    store.hidden=!onBookChange;

    
    symbol(store,'M3 4q5-2 9 1 4-3 9-1v15q-5-2-9 1-4-3-9-1zM12 5v15M16 8v6m-2-2 2 2 2-2');
    symbol(contents,'M4 5h1m4 0h11M4 12h1m4 0h11M4 19h1m4 0h11');
    const rail=actions;
    const editLabel=({ru:'Редактировать карточку',es:'Editar ficha',id:'Edit kartu'})[language]||'Edit card';
    const editArticle=({ru:'Редактировать статью',es:'Editar artículo',id:'Edit artikel'})[language]||'Edit article';
    const pencil=button(rail,editLabel,()=>{
      if(!picked||hold)return;
      if(session?.row===picked||structured(picked)&&picked.kind!=='card')buildContents();
      else open(picked,false,null,picked.kind==='card'&&reader?.owner===picked);
    });
    const alignLabel=({ru:'Выровнять карточку',es:'Alinear ficha',id:'Luruskan kartu'})[language]||'Align card';
    const align=button(rail,alignLabel,()=>alignPersonalCard(picked));
    symbol(align,'M14.6 6.4l1.6 .5m1.7 .55 1.6 .5m1.6 1.15-.5 1.55m-.55 1.7-.5 1.55m-.55 1.7-.5 1.55m-.55 1.7-.46 1.46m-1.28 .23-1.55-.5m-1.7-.55-1.55-.5m-1.7-.55-1.55-.5M6 3h8.5v14.5H6z');
    align.hidden=true;
    pencil.id='personal-pencil';
    pencil.hidden=true;
    pencil.setAttribute('aria-controls',bar.id);
    pencil.innerHTML='<span class="tool-icon" aria-hidden="true"><svg viewBox="0 0 24 24" width="24" height="24" stroke="currentColor" stroke-width="2" stroke-linejoin="round" fill="none"><path d="M4 15 16 3l5 5L9 20l-6 1zM13 6l5 5"/></svg></span><span class="tool-caption"></span>';
    pencil.lastChild.textContent=editLabel;
    rail.prepend(pencil);
    function choose(r){
      picked=r;
      if(!current&&!builder)editingPage?.(!!r&&session?.row===r);

      dock.toggleAttribute('data-personal-selected',!!r);
      actions.hidden=!r;
      pencil.hidden=!picked;
      const article=picked&&picked.kind!=='card';
      showPage.hidden=!!article&&!structured(r);
      store.hidden=!!current||!!builder||!onBookChange||!r||!!article;
      if(article)actions.prepend(addCover);
      else if(addCover.parentNode===actions)tools.prepend(addCover);
      if(r){actions.prepend(contents);actions.prepend(pencil);}
      else tools.prepend(contents);
      if(picked){
        
        rail.scrollLeft=0;
      }
      paint();
    }
    function activate(r,position){
      if(r===reader)return open(r.owner,false,position,true);
      if(current===r&&reader?.owner===r){finish(true,true);return;}
      if(current===r)return open(r,false,position);
      if(r.inBook){
        if(takeFromBook(r.id))open(r);
        return;
      }
      if(!renderer&&r.kind!=='card')return open(r,false,position);
      if(current)finish(false);
      choose(r);
      personalReader?.selectOwner?.(r.id);
      pencil.focus({preventScroll:true});
    }
    const input=globalThis.NomadPaperInput.mount({bar,language,onDone:finish,bodyLimit,
      onNext(key){
        const nextLang=codes[codes.indexOf(titleLang)+1];
        if(cover()&&key==='Tab'&&nextLang)focusInput('title',translated(current,nextLang).length,undefined,nextLang);
        else if(cover())editBody();
        else focusInput('body',0);
        return true;
      },
      onChange(field,value,s){
        if(!current||!inline())return;
        disarm();
        if(field==='title')putTitle(current,titleLang,value);else current.body=value;
        if(field==='body')editOffset=s.direction==='backward'?s.start:s.end;
        (field==='title'?title:body).value=value;
        selection=bookmark=s;
        persist(field==='body'&&growPage());redrawMenu();revealCaret();
      },
      onSelection(s){
        if(!current||!inline())return;
        const blink=s&&selection&&s.visible!==selection.visible&&s.field===selection.field&&s.start===selection.start&&s.end===selection.end;
        selection=s;
        if(s)bookmark=s;
        renderer?.repaint(surface(),t,pages,s);
        controls();
        if(s&&!blink)revealCaret();
      },
      onMove:(offset,key)=>renderer?.info(surface().id)?.layout?.move?.(offset,key)
    });
    const inline=()=>bar.hasAttribute('data-inline');
    function revealCaret(){
      if(!current||!selection||hold||camera.flying)return;
      const sheet=surface();
      const caret=renderer?.info(sheet.id)?.layout?.caret;
      if(!caret)return;
      const a=sheet.angle*Math.PI/180,c=Math.cos(a),s=Math.sin(a);
      const dx=caret.x-sheet.width/2,dy=caret.y+caret.height/2-sheet.height/2;
      const x=sheet.x+dx*c-dy*s,y=sheet.y+dx*s+dy*c;
      const frame=articleFrame();
      if(window.visualViewport)frame.height=Math.max(50,Math.min(frame.height,visualViewport.height-frame.y-15));
      const next=camera.reveal({x:x-17,y:y-19,width:34,height:38,elevation:levels.get(sheet.id)},[frame]);
      if(next!==camera.pose)camera.set(next);
    }
    window.visualViewport?.addEventListener('resize',revealCaret);
    const cardTools=globalThis.NomadPersonalCard?.mount({bar,language,getRow:()=>current,getRows:()=>rows,change:()=>persist(),preview:()=>paint()});
    const levels=new Map(),pages=new Map();
    function paint(){
      const selected=builder?null:surface()??picked;
      const drag=hold?.cancelled?null:hold;
      renderer?.paint(visible,levels,t,pages,selected,drag,r=>{
        const appearance=cardTools?.appearance(r)??r;
        return drag?.r===r&&drag.tool==='pattern'
          ?globalThis.NomadPersonalCard.patternAppearance(appearance,drag.patternIndex):appearance;
      });
      controls();
    }
    function controls(){
      align.hidden=picked?.kind!=='card'||!!current||Math.abs(picked.angle)<=.1;
      // Mirror just the field whose caret is on the paper. Keep the
      // browser-owned editor alive for selection, IME and native paste.
      const field=inline()&&current?selection?.field:null;
      bar.toggleAttribute('data-title-active',field==='title');
      bar.toggleAttribute('data-body-active',field==='body');
      const reading=!!picked&&(reader?.owner===picked||session?.row===picked);
      const editName=reading||picked?.kind!=='card'?editArticle:editLabel;
      const name=picked&&translated(picked,language).trim();
      const label=name?editName+' · '+name:editName;
      if(pencil.dataset.dockHint!==label){
        pencil.lastChild.textContent=editName;
        pencil.dataset.dockHint=label;
        pencil.removeAttribute('title');
        pencil.setAttribute('aria-label',label);
      }
      // Restored selections can precede the first render by several frames.
      showPage.toggleAttribute('data-strap-key',picked?.kind==='card'&&!!renderer?.info(picked.id)?.strap);
      const sheet=!session&&renderer?.info(reading?reader.id:picked?.id);
      const text=reading?closeLabel:showLabel;
      if(showPage.dataset.dockHint!==text){
        showPage.title=showPage.textContent=text;
        showPage.setAttribute('aria-label',text);symbol(showPage,reading?'M4 3h16v18H4zM8 9l8 8m0-8-8 8':'M4 3h16v18H4zM8 8h8M8 12h8M8 16h5');
      }
      readPrev.hidden=readNext.hidden=!(sheet?.pages>1);
      readPrev.disabled=!sheet?.page;
      readNext.disabled=!sheet||sheet.page>=sheet.pages-1;
      addCover.hidden=!(current||picked)||(current||picked).kind==='card';
      removeCover.hidden=!cover()||!current?.title?.trim();
      const info=current&&renderer?.info(surface().id);
      forward.hidden=!cover();
      const owner=current||picked;
      contents.hidden=!!cover()||!owner||(!owner.body.trim()&&!structured(owner));
      recipe.hidden=!current||cover()||!!current.body;
      prev.hidden=next.hidden=!(info?.pages>1);
      prev.disabled=!info?.page;
      next.disabled=!info||info.page>=info.pages-1;
    }
    function layout(changed=false){
      clearTimeout(timer);
      // A bare record has one physical sheet. While reading, its temporary
      // paper owns the scene, picking and support, but never the saved pose.
      visible=rows.filter(r=>!r.inBook&&(r.kind==='card'||r!==session?.row&&r!==reader?.owner));
      if(reader)visible.push(reader);
      if(pocketProxy)visible.push(pocketProxy);
      if(builder?.sheets){
        visible=visible.filter(r=>r!==builder.replaced);
        visible.push(...builder.sheets);
      }
      // Legacy rows acquire the same order they used when first opened.
      // Keep it as cards are added during this editing session.
      loads=visible.map(r=>({...supportBody(r,r.cardOrder??(rows.includes(r)?initialOrder:highest)),
        personalId:rows.includes(r)?r.id:undefined, kind:r.kind}));
      const poses=loads.length?noteElevation.stack(loads,read?.()):[];
      levels.clear();
      visible.forEach((r,i)=>levels.set(r.id,poses[i].elevation));
      // A draft replaces the live sheet, including all its physical controls.
      if(reader&&levels.has(reader.id)&&Number.isFinite(reader.readingElevation))levels.set(reader.id,reader.readingElevation);
      if(pocketProxy)levels.set(pocketProxy.id,pocketProxy.pocketProxy.elevation);
      if(builder?.rootSheet&&Number.isFinite(builder.rootElevation)){
        const id=builder.rootSheet.id;
        levels.set(id,Math.max(levels.get(id),builder.rootElevation+.4));
      }
      for(const r of builder?.sheets??[]){
        if(Number.isFinite(r.draftElevation))levels.set(r.id,Math.max(levels.get(r.id),r.draftElevation));
      }
      paint();
      if(changed)onLoadsChanged?.();
    }
    function write(next){
      try{
        if(storage.setItem(key,JSON.stringify(next))!==false)return true;
      }catch{}
      document.getElementById('table-memory').textContent=errorLabel;
      return false;
    }
    function persist(geometry=false){
      write(rows);
      if(geometry)layout(true);else paint();
      onChange?.();
    }
    function closeReader(){
      if(!reader)return;
      pages.delete(reader.id);
      reader=null;
    }
    function closeSession(committed=false,keepView=false){
      if(!session)return;
      const active=session,{row}=active;
      active.committed=committed;
      try{personalReader.close(row.id,{keepView});}
      finally{if(session===active)active.onClose();}
    }
    function buildContents(sectionId='root',row=current||picked){
      if(!row||hold||builder)return;
      const source=surface()??(reader?.owner===row?reader:null);
      const wasReading=session?.row===row;
      const titleLines=wasReading?personalReader?.titleLines?.(row.id):null;
      if(wasReading)closeSession(true,true);
      const priorSheets=new Map(row.layout?.sheets.map(s=>[s.section,s]));
      const readingRoot=priorSheets.get('root');
      input.blur();selection=bookmark=null;
      const copy={
        ru:['Основная статья','Добавить раздел','Название раздела','Удалить раздел','Добавить уровень','Уровень','Первый текст раздела','Проверьте длину текста.','Уберите лишние символы.'],
        en:['Main article','Add section','Section title','Delete section','Add level','Level','First paragraph','Check text length.','Shorten the text.'],
        es:['Artículo principal','Añadir sección','Título de sección','Eliminar sección','Añadir nivel','Nivel','Primer párrafo','Revisa la longitud del texto.','Acorta el texto.'],
        id:['Artikel utama','Tambah bagian','Judul bagian','Hapus bagian','Tambah tingkat','Tingkat','Paragraf pertama','Periksa panjang teks.','Persingkat teks.']
      };
      const [main,newPart,name,drop,more,level,first,missing,shorten]=copy[language]||copy.en;
      const sectionName=({ru:'Раздел',es:'Sección',id:'Bagian'})[language]||'Section';
      const labelFor=s=>s.title.trim()||sectionName+' '+(draft.sections.indexOf(s)+1);
      // Input state is separate from each validated, serializable snapshot.
      const draft={levels:[...(row.levels||[])],sections:(row.sections||[]).map(s=>({...s,levels:[...s.levels]}))};
      let part=draft;
      const panel=builder=document.createElement('section');
      panel.id='personal-builder';
      panel.setAttribute('aria-label',contentLabel);
      context(panel);dock.setAttribute('data-personal-builder','');editingPage?.(true);
      const add=(parent,tag,id)=>{
        const el=document.createElement(tag);
        if(id)el.id='personal-'+id;
        parent.append(el);return el;
      };
      const action=(parent,id,label,fn)=>{
        const el=button(parent,label,fn);
        el.id='personal-'+id;
        return el;
      };
      const writingRoot=source?.kind!=='card'?source:null;
      builder.replaced=writingRoot??(row.kind==='card'?null:row);
      const anchor=boundsOf(row);
      const x=row.kind==='card'?anchor.x+anchor.width+230:row.x;
      const sheet={id:'#draft:'+row.id,kind:'article',title:'',body:'',width:404,height:245,x,y:row.y,angle:0,cardOrder:highest};
      if(readingRoot?.pose&&(wasReading||!writingRoot)){
        const {w,h,pose}=readingRoot;
        Object.assign(sheet,{width:w,height:h,x:pose.x+w/2,y:pose.y+h/2,angle:pose.rotation*180/Math.PI});
        sheet.readerStyle=true;
        sheet.readingLevel=readingRoot.level;
        sheet.titleLines=titleLines??writingRoot?.titleLines;
        builder.rootElevation=pose.elevation;
      }else if(writingRoot||row.kind!=='card'){
        const {width,height,x,y,angle,readerStyle,readingLevel,titleLines}=writingRoot??row;
        Object.assign(sheet,{width,height,x,y,angle,readerStyle,readingLevel,titleLines});
      }else{
        const origin=spot(sheet,{x,y:row.y},visible);
        Object.assign(sheet,origin);
      }
      sheet.width=clamp(sheet.width,275,1080);
      sheet.height=clamp(sheet.height,178,900);
      builder.rootSheet=sheet;
      const leaves=new Map();
      function openLeaf(section){
        if(leaves.has(section.id))return leaves.get(section.id);
        const prior=priorSheets.get(section.id),pose=prior?.pose;
        const leaf={id:sheet.id+'/'+section.id,kind:'article',cardOrder:highest,
          width:prior?.w??404,height:prior?.h??245,angle:(pose?.rotation??0)*180/Math.PI,
          x:sheet.x+sheet.width/2+245,y:sheet.y,draftElevation:pose?.elevation,readerStyle:true,
          sectionLeaf:true,readingLevel:prior?.level??0,title:section.title,body:section.levels[0]};
        Object.assign(leaf,pose?{x:pose.x+leaf.width/2,y:pose.y+leaf.height/2}:
          spot(leaf,leaf,[...visible.filter(r=>r!==builder.replaced),sheet,...leaves.values()]));
        leaves.set(section.id,leaf);
        return leaf;
      }
      for(const section of draft.sections)if(priorSheets.get(section.id)?.open)openLeaf(section);
      const icons={
        plus:'M12 5v14M5 12h14M3 2h18v20H3z',
        layer:'M2 8l10-5 10 5-10 5zM2 13l10 5 4-2M19 14v8m-4-4h8',
        bin:'M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7',
      };
      const nav=add(panel,'div','draft-nav'),fields=add(panel,'div','draft-fields');
      const heading=add(fields,'input','section-title'),text=add(fields,'textarea');
      heading.placeholder=name;heading.maxLength=48;heading.setAttribute('aria-label',name);
      const feedback=add(panel,'output','feedback');feedback.setAttribute('aria-live','polite');
      const commands=add(panel,'div','draft-actions');

      const tool=(id,label,path,fn)=>{
        const el=action(commands,id,label,fn);symbol(el,path);return el;
      };
      let index=0,active=null,focusSheet=sheet,picker,makeTopicPicker,topicSignature;
      const root=()=>part===draft;
      const total=()=>draft.body.length+extraLength(draft);
      draft.body=row.body;
      let draftTitle=translated(row,language);
      const value=()=>root()&&!index?draft.body:part.levels[index-Number(root())];
      const createSection=tool('add-section',newPart,icons.plus,()=>{
        if(draft.sections.length>=8)return;
        const id='s-'+Array.from(crypto.getRandomValues(new Uint8Array(8)),v=>v.toString(16).padStart(2,'0')).join('');
        part={id,title:'',levels:['']};draft.sections.push(part);index=0;draw();activateField(heading);showSection();
      });
      const extend=tool('add-level',more,icons.layer,()=>{
        part.levels.push('');index=part.levels.length-1+Number(root());draw();activateField(text);
      });
      const remove=tool('delete-section',drop,icons.bin,()=>{
        if(index){part.levels.splice(index-Number(root()),1);index--;}
        else if(!root()){draft.sections.splice(draft.sections.indexOf(part),1);part=draft;}
        draw();
      });
      function exit(selectedSection){
        if(!commit())return;
        picker?.dispose();
        panel.remove();builder=null;dock.removeAttribute('data-personal-builder');
        for(const item of panel.sheets)pages.delete(item.id);
        if(current){
          if(reader?.owner===row)closeReader();
          body.value=row.body;finish(true,true);
        }
        layout(true);
        if(row.layout?.open&&!session&&!reader){choose(row);togglePage(true,false,selectedSection);}
        choose(null);
      }
      panel.exit=exit;
      function commit(){
        const next={...row,...draft};
        if(draftTitle!==translated(row,language)){
          if(row.titles)next.titles={...row.titles};
          putTitle(next,language,draftTitle);
        }
        if(total()>12000){feedback.textContent=shorten;return;}
        if(!validStructure(next)){feedback.textContent=missing;return false;}
        if(!next.levels.length)delete next.levels;
        if(!next.sections.length)delete next.sections;
        const snapshot=(section,item,level)=>{
          const {x,y,width:w,height:h,angle}=item;
          const elevation=item.draftElevation??(section==='root'?builder.rootElevation:undefined)??levels.get(item.id)??2.4;
          const old=priorSheets.get(section)?.pose;
          const pose={x:clamp(x-w/2,-100000,100000),y:clamp(y-h/2,-100000,100000),
            elevation:clamp(elevation,0,300),rotation:Math.atan2(Math.sin(angle*Math.PI/180),Math.cos(angle*Math.PI/180))};
          const stationary=old&&['x','y','elevation','rotation'].every(key=>Math.abs(old[key]-pose[key])<.001);
          return {section,w,h,level,open:true,pose:stationary?old:pose};
        };
        const rootLevel=sheet.readingLevel??0;
        const sheets=[snapshot('root',sheet,rootLevel)];
        for(const {id} of draft.sections){
          const leaf=leaves.get(id),prior=priorSheets.get(id);
          if(leaf)sheets.push(snapshot(id,leaf,leaf.readingLevel??0));
          else if(prior)sheets.push(prior);
        }
        const layout=globalThis.NomadDeskFile.personalReading(next,{open:row.kind==='card'||structured(next),sheets});
        if(!layout){feedback.textContent=errorLabel;return false;}
        next.layout=layout;
        const state=({body,title,titles,levels,sections,layout})=>JSON.stringify([body,title,titles,levels,sections,layout]);
        if(state(row)===state(next))return true;
        if(!write(rows.map(r=>r===row?next:r))){feedback.textContent=errorLabel;return false;}
        Object.assign(row,next,JSON.parse(JSON.stringify(draft)));
        if(!draft.levels.length)delete row.levels;
        if(!draft.sections.length)delete row.sections;
        pages.delete(row.id);redrawMenu();onChange?.();
        return true;
      }
      commands.addEventListener('pointerdown',e=>{if(e.target.closest('button'))e.preventDefault();});
      panel.onkeydown=e=>{
        e.stopPropagation();
        if(!e.isComposing&&e.key==='Escape'){e.preventDefault();if(active)activateField(null);else exit();}
      };
      function refresh(){
        if(builder!==panel)return;
        if(root())sheet.readingLevel=index;
        sheet.title=draftTitle;sheet.body=root()?value():draft.body;
        sheet.caption=main;
        sheet.draftSelection=null;
        for(const section of draft.sections){
          const leaf=leaves.get(section.id);
          if(!leaf)continue;
          if(section===part)leaf.readingLevel=index;
          leaf.title=labelFor(section);
          leaf.body=section.levels[Math.min(leaf.readingLevel,section.levels.length-1)];
          leaf.draftSelection=null;
        }
        if(active)focusSheet.draftSelection={field:active===heading?'title':'body',start:active.selectionStart,end:active.selectionEnd,direction:active.selectionDirection,visible:true};
        feedback.textContent=total()>12000?shorten:'';
        text.maxLength=Math.min(root()&&!index?4000:1000,Math.max(0,12000-total()+text.value.length));
        paint();
      }
      function activateField(field,offset){
        active=field;fields.hidden=!field;heading.hidden=field!==heading;text.hidden=field!==text;
        if(field){
          field.focus({preventScroll:true});
          const pos=offset??field.value.length;field.setSelectionRange(pos,pos);
        }else if(fields.contains(document.activeElement))document.activeElement.blur();
        refresh();
      }
      function showSection(){
        const frame=articleFrame();
        // Leave room for the folder at the top left and the formatting tabs.
        const inset=Math.max(0,64-frame.y);
        frame.y+=inset;frame.height=Math.max(100,frame.height-inset);
        const rect={...boundsWithPaperTools(focusSheet,10,true),elevation:levels.get(focusSheet.id)};
        const target=camera.reveal(rect,[frame]);
        if(target!==camera.pose)fly(target);
      }
      heading.oninput=()=>{
        if(root())draftTitle=heading.value;else part.title=heading.value;
        const label=nav.querySelector('[data-active-name]');
        if(label){label.title=heading.value||labelFor(part);label.setAttribute('aria-label',label.title);}
        refresh();commit();
      };
      text.addEventListener('keydown',formatShortcut,true);
      text.oninput=()=>{
        if(root()&&!index)draft.body=text.value;
        else part.levels[index-Number(root())]=text.value;
        refresh();commit();
      };
      for(const el of [heading,text])el.onselect=el.onkeyup=el.onclick=()=>refresh();
      function selectSection(section){
        part=section;index=Math.min(leaves.get(section.id)?.readingLevel??0,section.levels.length-1);
        draw();activateField(heading);showSection();
      }
      function updateTopics(){
        if(!makeTopicPicker)return;
        const subjects=draft.sections.filter(s=>!leaves.has(s.id)).map(s=>({id:s.id,title:labelFor(s)}));
        const signature=JSON.stringify(subjects);
        if(topicSignature===signature)return;
        topicSignature=signature;picker?.dispose();picker=undefined;
        if(!subjects.length)return;
        const sheetBounds={x:sheet.x-sheet.width/2,y:sheet.y-sheet.height/2,width:sheet.width,height:sheet.height};
        const anchor={...sheetBounds,rotation:sheet.angle*Math.PI/180};
        const activate=id=>{
          const section=draft.sections.find(s=>s.id===id);
          if(!section||builder!==panel)return false;
          selectSection(section);return true;
        };
        picker=makeTopicPicker({rootElement:panel,root:anchor,locale:language,subjects,
          available:()=>subjects.map(s=>({sourceId:s.id})),opened:()=>false,
          open({sourceId},_parent,_quiet,gesture){
            if(!gesture)return activate(sourceId);
            gesture.finish=commit=>commit&&activate(sourceId);
            return true;
          },a08:{axis:()=>({x:0,y:1,scale:1}),toWorld(e,z){
            const {left,top}=viewport.getBoundingClientRect();
            return camera.toWorld({x:e.clientX-left,y:e.clientY-top},z);
          },covered:()=>false}});
        picker.draftSheet=()=>({id:sheet.id,sheetBounds,progress:1,rotation:anchor.rotation,elevation:levels.get(sheet.id)});
        const keyboardTabs=panel.querySelector('.paper-file-tabs');
        keyboardTabs.style.opacity='0';keyboardTabs.style.pointerEvents='none';
        for(const {button:tab} of picker.subjects){tab.style.pointerEvents='none';tab.tabIndex=-1;}
        picker.select(true);picker.update(true);
      }
      function draw(){
        focusSheet=root()?sheet:openLeaf(part);
        sheet.draftTools=root();
        const openLeaves=draft.sections.map(s=>leaves.get(s.id)).filter(Boolean);
        for(const leaf of openLeaves)leaf.draftTools=leaf===focusSheet;
        panel.sheets=[sheet,...openLeaves];
        nav.replaceChildren();
        if(!root())button(nav,main,()=>{part=draft;index=0;draw();showSection();},'↖');
        if(draft.sections.length)for(const [i,s] of draft.sections.entries()){
          const el=button(nav,labelFor(s),()=>selectSection(s),String(i+1));
          el.className='draft-name';if(s===part)el.dataset.activeName='';
          el.setAttribute('aria-pressed',String(s===part));
        }
        const n=part.levels.length+Number(root());
        for(let i=0;n>1&&i<n;i++){
          const el=button(nav,level+' '+i,()=>{index=i;draw();activateField(text);},'L'+i);
          el.className='draft-level';
          el.setAttribute('aria-pressed',String(i===index));
        }
        createSection.disabled=draft.sections.length>=8;extend.disabled=n>=11;
        remove.hidden=root()&&!index;
        remove.dataset.dockHint=index?t[7]+' · '+level+' '+index:drop;
        remove.setAttribute('aria-label',remove.dataset.dockHint);
        heading.maxLength=root()?90:48;
        heading.placeholder=root()?t[4]:name;heading.setAttribute('aria-label',heading.placeholder);
        heading.value=root()?draftTitle:part.title||'';text.value=value();text.maxLength=root()&&!index?4000:1000;
        text.id='personal-level-'+index;text.dataset.level=index;text.setAttribute('aria-label',level+' '+index);
        text.placeholder=index?level+' '+index:first;
        active=null;fields.hidden=true;heading.hidden=text.hidden=true;
        layout(true);refresh();updateTopics();commit();
      }
      panel.pick=e=>{
        const hit=renderer?.target(e.clientX,e.clientY);
        const item=panel.sheets.find(r=>r.id===hit?.id);
        if(!item){exit();return;}
        take(e);camera.stop();
        if(hit.tool){
          if(hit.tool==='bold'||hit.tool==='italic'||hit.tool==='heading'){
            if(active!==text)activateField(text);
            formatField(text,hit.tool);return;
          }
          const id={section:'add-section',layer:'add-level'}[hit.tool];
          if(id)panel.querySelector('#personal-'+id)?.click();
          return;
        }
        viewport.setPointerCapture(e.pointerId);
        const z=levels.get(item.id);
        hold={r:item,id:e.pointerId,z,at:point(e),start:camera.toWorld(point(e),z),initial:{...item},draftPanel:panel,position:hit.position};
      };
      panel.release=(item,pos,moved)=>{
        if(moved){
          item.draftElevation=undefined;
          if(item===sheet)builder.rootElevation=undefined;
          topicSignature=undefined;
          layout(true);updateTopics();commit();return;
        }
        if(item!==focusSheet){
          const section=item===sheet?'root':draft.sections.find(s=>leaves.get(s.id)===item)?.id;
          exit(section);return;
        }
        activateField(pos?.field==='title'?heading:text,pos?.offset);
      };
      part=draft.sections.find(s=>s.id===sectionId)??draft;
      index=Math.min((root()?sheet:openLeaf(part)).readingLevel??0,part.levels.length-1+Number(root()));
      draw();
      if(globalThis.NomadPersonalCard.compactPaperTools().matches)showSection();
      if(renderer)import('./growth-split-topics.js?v=192').then(module=>{
        if(builder===panel){makeTopicPicker=module.makeTopicPicker;updateTopics();}
      }).catch(error=>console.warn('Article index unavailable',error));
    }
    function spot(r,at,others,book=bookBounds()){
      const {width,height}=boundsOf(r);
      const blocks=book?[...obstacles(),book]:obstacles();
      return freeSpot(at,width+(r.kind==="card"?106:0),height,blocks,others);
    }
    function focusObject(r){
      const b=r===picked?boundsWithPaperTools(r):boundsOf(r);
      const frame=articleFrame();
      // The scale can still be sliding back in when inline input closes.
      if(r.kind!=='card'&&viewport.clientWidth<600)
        frame.width=Math.max(100,Math.min(frame.width,viewport.clientWidth-84-frame.x));
      // Leave the entire strap to the left of the 44px zoom drawer hit area.
      if(r.kind==='card'&&viewport.clientWidth<600)
        frame.width=Math.max(100,Math.min(frame.width,viewport.clientWidth-116-frame.x));
      const pad=r.kind==='card'?25:14;
      fly(camera.fit({x:b.x-pad,y:b.y-pad,width:b.width+2*pad,height:b.height+2*pad},
        frame,1.25,undefined,levels.get(r.id)));
    }
    function boundsWithPaperTools(sheet,pad=0,formatting=false){
      const a=sheet.angle*Math.PI/180,s=Math.abs(Math.sin(a)),c=Math.abs(Math.cos(a));
      const projection=globalThis.NomadPersonalCard.toolProjection;
      const span=sheet.width+projection;
      const {formatProjection,compactPaperTools}=globalThis.NomadPersonalCard;
      const top=formatting?formatProjection(compactPaperTools().matches):0;
      const depth=sheet.height+top;
      const width=span*c+depth*s+2*pad,height=depth*c+span*s+2*pad;
      const x=sheet.x+(-projection*Math.cos(a)+top*Math.sin(a))/2-width/2;
      const y=sheet.y-(projection*Math.sin(a)+top*Math.cos(a))/2-height/2;
      return {x,y,width,height};
    }
    function pageHeight(r){
      const ctx=renderer?.info(r.id)?.ctx;
      return ctx&&globalThis.NomadPaperLayout?.naturalHeight?.(ctx,r.body,404)||468;
    }
    // Reflow can change the page count. Locate the edit by its text offset
    // only after the final height and the surface to be read are known.
    function resumePage(sheet,offset){
      const ctx=renderer?.info((sheet.owner||sheet).id)?.ctx;
      if(ctx&&Number.isInteger(offset))pages.set(sheet.id,globalThis.NomadPaperLayout.pageAt(ctx,sheet,offset));
    }
    function togglePage(restore=false,fromBuilder=false,pencilSection){
      if(!picked||hold||(builder&&!fromBuilder))return false;
      if(session?.row===picked){closeSession();return true;}
      if(session)closeSession();
      if(structured(picked)||personalReader&&location.protocol!=='file:'&&picked.kind==='card'){
        closeReader();
        const row=picked,active=session={row};
        // Retire the editor mesh before the reader chooses a landing spot.
        layout(true);
        const onClose=active.onClose=()=>{
          if(active!==session)return;
          session=null;
          if(!current&&!builder)editingPage?.(false);
          if(!active.committed&&row.layout?.open){row.layout.open=false;write(rows);}
          layout(true);
        };
        const onLayout=snapshot=>{
          if(active!==session||active.committed)return;
          row.layout=globalThis.NomadDeskFile?.personalReading?.(row,snapshot)??snapshot;
          persist();
        };
        let accepted=false;
        const onSelect=()=>{if(active===session)editingPage?.(true);};
        try{accepted=personalReader?.open(row,{onClose,onLayout,onSelect,onEdit:id=>buildContents(id,row),pencilSection,restore:restore===true});}
        catch(error){console.warn('Personal reader unavailable',error);}
        if(accepted&&session===active)editingPage?.(true);
        if(!accepted){
          onClose();
          document.getElementById('table-memory').textContent=({ru:'Не удалось открыть статью.',id:'Artikel tidak dapat dibuka.',es:'No se pudo abrir el artículo.'})[language]||'Cannot open article.';
        }
        return !!accepted;
      }
      const close=reader?.owner===picked;
      closeReader();
      if(!close)makePage(picked);
      layout(true);
      focusObject(reader||picked);
      return true;
    }
    function makePage(owner,writing=false){
        // A transient second surface reads the original text directly. Only
        // the owner's ID and data belong in the saved list.
        reader={id:'#page:'+owner.id,kind:owner.articleKind||'article',owner,
          width:404,height:writing?Math.max(212,pageHeight(owner)):pageHeight(owner),angle:0,cardOrder:highest};
        Object.defineProperties(reader,{
          title:{get:()=>translated(owner,language)},body:{get:()=>owner.body}
        });
        const root=owner.layout?.sheets.find(s=>s.section==='root');
        if(root){
          reader.width=root.w;reader.height=root.h;
          reader.readerStyle=!!root.pose;
          reader.readingElevation=root.pose?.elevation;
          reader.readingLevel=root.level;
        }
        const b=boundsOf(owner);
        const leftTool=globalThis.NomadPersonalCard.toolProjection;
        const coverTab=43;
        const at={x:b.x+b.width+reader.width/2+leftTool+coverTab+12,y:owner.y};
        const pose=root?.pose;
        Object.assign(reader,pose?{x:pose.x+root.w/2,y:pose.y+root.h/2,angle:pose.rotation*180/Math.PI}:
          spot(reader,at,rows.filter(r=>!r.inBook)));
        if(writing)growPage(owner);
        resumePage(reader,resumeEdit.get(owner));
        resumeEdit.delete(owner);
    }
    function growPage(owner=current){
      if(!reader||reader.owner!==owner)return false;
      const ctx=renderer?.info(reader.id)?.ctx??renderer?.info(owner.id)?.ctx;
      if(!ctx)return false;
      const height=globalThis.NomadPaperLayout.naturalHeight(ctx,reader.body,reader.width);
      if(height<=reader.height)return false;
      // Keep the top edge still, including on a rotated sheet.
      const delta=(height-reader.height)/2,angle=reader.angle*Math.PI/180;
      reader.x-=delta*Math.sin(angle);reader.y+=delta*Math.cos(angle);
      reader.height=height;
      return true;
    }
    function rememberPage(row){
      const sheets=row.layout?.sheets??[],prior=sheets.find(s=>s.section==='root');
      const {x,y,width:w,height:h,angle}=reader;
      const pose={...prior?.pose,x:x-w/2,y:y-h/2,rotation:angle*Math.PI/180,
        elevation:prior?.pose?.elevation??levels.get(reader.id)??0};
      const root={...prior,section:'root',w,h,pose,open:true};
      const snapshot=globalThis.NomadDeskFile?.personalReading?.(row,{open:false,sheets:[root,...sheets.filter(s=>s!==prior)]});
      if(snapshot){row.layout=snapshot;write(rows);}
    }
    function turnPage(step){
      const target=picked?.kind==='card'?reader:picked;
      const item=target&&renderer?.info(target.id);
      if(!item)return;
      pages.set(target.id,clamp(item.page+step,0,item.pages-1));
      paint();
    }
    // Stage changes of ownership before moving either physical surface.
    function replace(r,next){
      if(next.layout){
        const snapshot=globalThis.NomadDeskFile.personalReading(next,next.layout);
        if(snapshot)next.layout={...snapshot,open:false};else delete next.layout;
      }
      if(hold||!rows.includes(r)||!validStructure(next)||!write(rows.map(x=>x===r?next:x)))return false;
      if(session?.row===r)closeSession(true);
      if(reader?.owner===r)closeReader();
      for(const field of Object.keys(r))if(!(field in next))delete r[field];
      Object.assign(r,next);
      pages.delete(r.id);
      layout(true);redrawMenu();onChange?.();
      return true;
    }
    function storeInBook(){
      const r=picked;
      const id=books?.active()??'atlas';
      if(current||builder||!onBookChange||!r||r.inBook||r.kind!=='card'||!replace(r,{...r,inBook:true,bookId:id}))return;
      choose(null);
      viewport.focus({preventScroll:true});
      onBookChange(r.id);
    }
    function takeFromBook(id,pose){
      const r=rows.find(x=>x.id===id&&x.inBook);
      if(!r||hold||builder)return false;
      const next={...r,...(pose&&{x:pose.x,y:pose.y,angle:pose.angle}),cardOrder:highest,inBook:false};
      delete next.bookId;
      if(!replace(r,next))return false;
      if(current)finish(false);
      choose(r);pencil.focus({preventScroll:true});
      onBookChange?.(id);
      if(!pose)focusObject(r);
      return true;
    }
    function pocketPreview(id,pose){
      if(!pose){pocketProxy=null;layout();return true;}
      const row=rows.find(r=>r.id===id&&r.inBook);
      if(!row)return false;
      pocketProxy={...row,id:'#pocket:'+id,x:pose.x,y:pose.y,angle:pose.angle,
        pocketProxy:{scale:pose.scale,elevation:pose.elevation}};
      layout();return true;
    }
    function redrawMenu(){
      if(!panel)return;
      const {container,close}=panel;
      container.replaceChildren();
      container.hidden=!broken&&!rows.length;
      if(container.hidden)return;
      const header=document.createElement('strong');
      header.textContent=t[3];container.append(header);
      if(broken||rows.length>=64){
        const warning=document.createElement('div');
        warning.textContent=t[broken?16:15];container.append(warning);
      }
      const list=document.createElement('div');
      list.className='personal-list';container.append(list);
      rows.slice().reverse().forEach((r,i)=>{
        const name=r.title.trim()||t[kinds.indexOf(r.kind)]+' '+(rows.length-i);
        const owner=books?.choices.find(book=>book.id===(r.bookId??'atlas'));
        const title=owner?books.title(owner):bookLabel;
        button(list,r.inBook?title+' · '+name+' · '+takeLabel:name,()=>{close?.();activate(r);});
        if(r.inBook&&books){
          const label=({ru:'Перенести в книгу',es:'Mover al libro',id:'Pindahkan ke buku'})[language]??'Move to book';
          const select=document.createElement('select');
          select.dataset.moveCard=r.id;
          select.setAttribute('aria-label',label+' · '+name);
          select.add(new Option(label,''));
          for(const book of books.choices){
            if(book!==owner)select.add(new Option(books.title(book),book.id));
          }
          select.addEventListener('change',()=>{
            if(!select.value)return;
            if(hold||builder||!books.canMove()||!replace(r,{...r,bookId:select.value})){
              select.value='';
              return;
            }
            books.changed();
            const replacement=[...container.querySelectorAll('select[data-move-card]')]
              .find(el=>el.dataset.moveCard===r.id);
            replacement?.focus({preventScroll:true});
          });
          list.append(select);
        }
      });
    }
    function setMode(direct){
      bar.toggleAttribute('data-inline',direct);
      mode.hidden=!renderer;
      const hint=direct?
        ({ru:'Редактор внизу',es:'Editor inferior',id:'Editor bawah'}[language]||'Bottom editor'):
        ({ru:'Писать на листе',es:'Escribir en la hoja',id:'Tulis di halaman'}[language]||'Write on paper');
      mode.dataset.dockHint=hint;mode.setAttribute('aria-label',hint);
      const d=direct?'M2 5h20v14H2zM5 9h1m3 0h1m3 0h1m3 0h1M5 12h1m3 0h1m3 0h1m3 0h1M8 15h8':
        'M4 4h9M4 9h6M4 14h3M4 20h16M10 17l1-4L20 4l3 3-9 9zM18 6l3 3';
      mode.innerHTML='<svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="'+d+'"/></svg>';
    }
    function editBody(){
      if(current?.kind!=='card')return;
      if(structured(current)||session?.row===current){finish(true,true);buildContents();}
      else open(current,false,null,true);
    }
    function open(r,fresh=false,position=null,linked=false,editCover=false){
      if(builder)return;
      const editingReading=session?.row===r||reader?.owner===r;
      linked=!editCover&&(linked||editingReading);
      const direct=!!renderer&&!!input.focus;
      if(current===r&&inline()&&bar.hasAttribute('data-cover')===cover()&&linked===(surface()===reader)&&(position||cover())){
        if(position)focusInput(position.field,position.offset,undefined,position.lang);
        return;
      }
      const titleLines=editingReading?personalReader?.titleLines?.(r.id):null;
      if(!editCover||!editingReading)closeSession(false,editingReading);
      if(picked)choose(null);
      input.blur();selection=bookmark=null;
      if(reader&&(!linked||reader.owner!==r)){closeReader();layout(true);}
      if(linked&&!reader){makePage(r,!editingReading);reader.titleLines=titleLines;layout(true);}
      const sheet=linked?reader:r;
      const place=position??(fresh||sheet.kind==='card'?{field:'title',offset:translated(r,language).length}:
        {field:'body',offset:renderer?.info(sheet.id)?.layout?.hit(19,86)?.offset??0});
      editOffset=undefined;
      const hadReader=editingReading;
      current=r;setTitleLanguage(place.lang||language);body.value=r.body;body.maxLength=bodyLimit(r);
      tools.prepend(contents);
      autoHeight=r.kind!=='card'&&r.width===404&&(r.height===468||r.height===pageHeight(r))?r.height:null;
      editingPage?.(direct);
      setMode(direct);
      
      bar.hidden=false;bar.inert=false;dock.setAttribute('data-personal-editor','');
      bar.setAttribute('aria-label',linked?mainArticle:t[3]);
      moreTools(viewport.clientWidth>=760);
      cardTools?.(linked?null:r);
      bar.toggleAttribute('data-cover',cover());
      body.hidden=!!cover();
      titleLanguage.hidden=!cover()||codes.length<2;
      disarm();paint();
      const frame=articleFrame();
      // The zoom rail returns on Done. Leave the projecting strap reachable.
      if(cover()&&viewport.clientWidth<600)
        frame.width=Math.max(100,Math.min(frame.width,viewport.clientWidth-116-frame.x));
      // The common touch guide takes the first corner with 23 CSS pixels
      // of clearance. Keep its left arc away from the zoom rail on the right.
      if(!direct&&r.kind!=='card'&&frame.width<500){
        const inset=Math.min(Math.max(0,55-frame.x),Math.max(0,frame.width-135));
        frame.x+=inset;frame.width-=inset;
      }
      const editingBounds=boundsWithPaperTools(sheet,33,!cover());
      if(!position&&!hadReader&&(fresh||linked||!direct)){
        const z=levels.get(sheet.id);
        let target=camera.fit(editingBounds,frame,cover()?1.72:1.25,undefined,z);
        if(direct&&!cover()&&frame.width<460){
          // Allow screen-space clearance for the left rotation arc and right
          // brackets without forcing the text smaller to fit the zoom rail.
          frame.x+=37;frame.width=Math.max(100,frame.width-43);
          frame.y+=48;frame.height=Math.max(100,frame.height-64);
          target=camera.fit(editingBounds,frame,1.2,undefined,z);
        }
        fly(target,revealCaret);
      }
      if(direct&&(!hadReader||position||fresh||linked))focusInput(place.field,place.offset,undefined,place.lang);
      else if(direct)viewport.focus({preventScroll:true});
      else{
        const field=place.field==='title'?title:body;
        field.focus({preventScroll:true});
        field.setSelectionRange?.(place.offset,place.offset);
      }
    }
    function create(k){
      if(builder||!kinds.includes(k)||broken||rows.length>=64)return false;
      const center=camera.toWorld({x:innerWidth/2,y:innerHeight*.42},0);
      const id='p-'+Array.from(crypto.getRandomValues(new Uint32Array(4)),n=>n.toString(16).padStart(8,'0')).join('');
      const r={id,kind:k==='recipe'?'article':k,title:'',body:template(k,t),x:clamp(center.x,-100000,100000),y:clamp(center.y,-100000,100000),
        angle:0,width:404,height:468,cardOrder:highest};
      if(k==='card')globalThis.NomadPersonalCard.init(r);
      Object.assign(r,spot(r,{x:r.x,y:r.y},visible));
      rows.push(r);
      persist(true);redrawMenu();open(r,true);
      return true;
    }
    function finish(keep=true,keepView=false){
      const previous=current;
      lastTableTap=undefined;
      input.blur();selection=bookmark=null;
      editingPage?.(false);
      current=null;bar.hidden=true;dock.removeAttribute('data-personal-editor');
      cardTools?.(null);
      const saved=keep&&rows.includes(previous)?previous:null;
      if(saved&&saved.kind!=='card'&&reader?.owner!==saved){
        if(saved.width===404&&saved.height===autoHeight&&saved.body){
          const height=pageHeight(saved);
          if(height!==saved.height){saved.height=height;persist(true);}
        }
        resumePage(saved,editOffset);
      }
      const refreshArticle=saved?.kind==='card'&&session?.row===saved;
      if(refreshArticle)closeSession(true,true);
      choose(saved);
      if(refreshArticle)togglePage(true);
      else if(reader&&reader.owner===previous&&personalReader){
        const restore=!!previous.layout?.sheets.some(sheet=>sheet.section==='root'&&sheet.pose);
        if(rows.includes(previous)){
          const ctx=renderer?.info(reader.id)?.ctx;
          if(ctx&&previous.kind==='card'&&Number.isInteger(editOffset)&&reader.height<=Math.max(468,pageHeight(previous))){
            const height=globalThis.NomadPaperLayout.naturalHeight(ctx,reader.body,reader.width);
            if(height<reader.height){
              const delta=(height-reader.height)/2,angle=reader.angle*Math.PI/180;
              reader.x-=delta*Math.sin(angle);reader.y+=delta*Math.cos(angle);
              reader.height=height;
            }
          }
          rememberPage(previous);
        }
        closeReader();layout(true);
        if(saved)togglePage(restore);
      }else if(saved&&reader?.owner===saved){
        // Editing a cover frames the card. Return to the live page and
        // recompute its line budget before exposing page navigation again.
        resumePage(reader,editOffset);
        layout(true);
      }else if(saved?.kind==='card'&&Number.isInteger(editOffset))resumeEdit.set(saved,editOffset);
      if(!keepView&&saved?.kind!=='card'&&!renderer&&saved)focusObject(saved);
      redrawMenu();viewport.focus({preventScroll:true});
    }
    function edit(){
      disarm();
      if(body.value!==current.body)editOffset=body.selectionDirection==='backward'?body.selectionStart:body.selectionEnd;
      if(title.value!==translated(current,titleLang))putTitle(current,titleLang,title.value);
      current.body=body.value;
      persist(growPage());
      redrawMenu();
    }
    title.oninput=body.oninput=edit;
    for(const field of [title,body]){
      field.onpointerdown=()=>{if(current&&inline())setMode(false);};
      field.onfocus=()=>{if(current&&inline())setMode(false);};
    }
    titleLanguage.onpointerdown=()=>{if(current&&inline())setMode(false);};
    const forward=button(tools,({ru:'Далее',es:'Siguiente',id:'Lanjut'})[language]||'Next',editBody);
    forward.id='personal-next';symbol(forward,'M4 3h12v7M4 3v18h12v-4M9 13h12m-4-4 4 4-4 4');
    forward.dataset.dockHint=({ru:'Писать на листе',es:'Escribir en la hoja',id:'Tulis di halaman'})[language]||'Write on paper';
    forward.removeAttribute('title');
    const recipe=button(tools,recipeLabel,()=>{
      if(!current||current.body||template('recipe',t).length>bodyLimit(current))return;
      body.value=template('recipe',t);
      edit();
      const offset=body.value.indexOf('\n')+1;
      if(inline())focusInput('body',offset);
      else{body.focus({preventScroll:true});body.setSelectionRange(offset,offset);}
    });
    recipe.id='personal-recipe';
    const addCover=button(tools,addLabel,()=>{
      const r=current||picked;
      if(!r||r.kind==='card')return;
      const next={...r,articleKind:r.kind,kind:'card'};
      globalThis.NomadPersonalCard.init(next);
      if(replace(r,next))open(r);
    });
    addCover.id='personal-add-cover';
    const warning=document.createElement('span');
    warning.id='personal-cover-warning';
    warning.setAttribute('role','alert');
    warning.textContent=({ru:'Фото будет удалено из записи. Текст останется.',es:'Se borrará la foto de la ficha. Se conservará el texto.',id:'Foto akan dihapus dari kartu. Teks tetap ada.'})[language]||'The photo will be removed from this entry. The text will stay.';
    warning.hidden=true;tools.append(warning);
    const cancelCover=button(tools,({ru:'Отмена',es:'Cancelar',id:'Batal'})[language]||'Cancel',cancelRemoval);
    cancelCover.id='personal-cancel-cover';cancelCover.hidden=true;
    const removeCover=button(tools,removeLabel,()=>{
      if(!cover())return;
      if(cancelCover.hidden||current.image&&warning.hidden){
        disarm();
        cancelCover.hidden=false;
        warning.hidden=!current.image;
        removeCover.textContent=current.image?confirmLabel:removeLabel+'?';
        removeCover.setAttribute('aria-label',removeCover.textContent);
        cancelCover.focus({preventScroll:true});
        return;
      }
      const next={...current,kind:current.articleKind||'article',width:404,height:pageHeight(current)};
      for(const field of ['articleKind','card','color','pattern','image','inBook','bookId'])delete next[field];
      // Test the expanded, rotated sheet before committing the conversion.
      // Its own cover and temporary reading surface disappear together.
      const book=bookBounds();
      if(book&&near(boundsOf(next),book,0)){
        const others=visible.filter(r=>r!==current&&r.owner!==current);
        Object.assign(next,spot(next,{x:next.x,y:next.y},others,book));
        if(near(boundsOf(next),book,0))return;
      }
      if(replace(current,next))open(current);
    });
    removeCover.id='personal-remove-cover';
    cancelRemoval();
    function cancelRemoval(){
      warning.hidden=cancelCover.hidden=true;
      removeCover.title=removeLabel;symbol(removeCover,'M4 3h16v18H4zM8 12h8');
      removeCover.setAttribute('aria-label',removeLabel);
    }
    const remember=e=>{
      const el=e.target;
      bookmark={field:el===title?'title':'body',lang:el.lang,start:el.selectionStart,end:el.selectionEnd,direction:el.selectionDirection};
    };
    for(const el of [title,body])el.addEventListener('blur',remember);
    function formatShortcut(e){
      const key=e.key.toLowerCase();
      if(!e.isComposing&&(e.metaKey||e.ctrlKey)&&(key==='b'||key==='i')&&e.target.tagName==='TEXTAREA'){
        e.preventDefault();e.stopPropagation();formatField(e.target,key==='b'?'bold':'italic');
      }
    }
    bar.addEventListener('keydown',formatShortcut,true);
    bar.onkeydown=e=>{
      e.stopPropagation();
      if(e.isComposing)return;
      if(e.key==='Escape'&&!cancelCover.hidden){e.preventDefault();cancelRemoval();removeCover.focus();return;}
      if(e.key==='Escape'||(e.key==='Enter'&&(e.metaKey||e.ctrlKey))){e.preventDefault();finish();}
    };
    function page(step){
      const info=renderer?.info(surface().id);
      if(!info)return;
      input.blur();
      pages.set(surface().id,clamp(info.page+step,0,info.pages-1));paint();
      bookmark={field:'body',start:info.layout?.hit(19,86).offset??0};
      bookmark.end=bookmark.start;
      editOffset=bookmark.start;
    }
    const mode=button(tools,'',()=>{
      const s=bookmark??{field:'body',start:0,end:0};
      if(inline()){
        input.blur();setMode(false);
        if(s.field==='title')setTitleLanguage(s.lang||titleLang);
        const field=s.field==='title'?title:body;
        field.focus({preventScroll:true});field.setSelectionRange(s.start,s.end,s.direction);
      }else{
        setMode(true);
        focusInput(s.field,s.direction==='backward'?s.end:s.start,s.direction==='backward'?s.start:s.end,s.lang||titleLang);
      }
      paint();
    });
    // Right-click transfers the selection to a native editable field.
    viewport.addEventListener('pointerdown',event=>{
      if(event.button!==2||!current||!inline())return;
      const hit=renderer?.target(event.clientX,event.clientY);
      if(hit?.id!==surface()?.id||!hit.position)return;
      event.stopImmediatePropagation();
      const pos=hit.position;
      if(!bookmark||bookmark.field!==pos.field||pos.lang&&pos.lang!==bookmark.lang||
          pos.offset<bookmark.start||pos.offset>bookmark.end)
        focusInput(pos.field,pos.offset,undefined,pos.lang);
      mode.click();
    },true);
    mode.id='personal-mode';mode.removeAttribute('title');
    const prev=button(tools,t[12],()=>page(-1),'‹'),next=button(tools,t[13],()=>page(1),'›');
    const moreTools=more(tools,bar);
    const move=button(tools,t[17],()=>{focusObject(surface());move.focus({preventScroll:true});},'✥');
    move.title+=language==='ru'?' · Размер: Shift + стрелки':' · Resize: Shift + arrows';
    move.onkeydown=e=>{
      const d={ArrowUp:[0,-1],ArrowDown:[0,1],ArrowLeft:[-1,0],ArrowRight:[1,0]}[e.key];
      if(!d)return;
      e.preventDefault();
      const sheet=surface();
      if(e.shiftKey&&sheet.kind!=='card'){
        const target=resize(sheet,'se',d[0]*10,d[1]*10);
        if(coord(target.x)&&coord(target.y)&&!collides(target,paperObstacles())){applyGrip(sheet,target);persist(true);}
        return;
      }
      const x=clamp(sheet.x+d[0]*10,-100000,100000);
      const y=clamp(sheet.y+d[1]*10,-100000,100000);
      const dx=x-sheet.x,dy=y-sheet.y;
      moveRow(sheet,x,y,true);
      if(sheet.kind==='card')personalReader?.moved?.(sheet,dx,dy);
      persist(true);
    };
    const turn=button(tools,t[11],()=>{
      const sheet=surface(),angle=(sheet.angle+195)%360-180;
      if(collides({...sheet,angle},paperObstacles()))return;
      sheet.angle=angle;persist(true);
    },'↻');
    function alignPersonalCard(row){
      if(row?.kind!=='card'||current||hold||Math.abs(row.angle)<=.1)return;
      row.angle=0;
      persist(true);
      viewport.focus({preventScroll:true});
    }
    function disarm(){
      cancelRemoval();
      armed=false;del.title=t[7];symbol(del,trash);del.setAttribute('aria-label',t[7]);
    }
    const del=button(tools,t[7],()=>{
      cancelRemoval();
      if(!armed){armed=true;del.textContent=t[8];del.setAttribute('aria-label',t[8]);return;}
      const next=rows.filter(r=>r!==current);
      if(hold||!write(next))return;
      if(reader?.owner===current)closeReader();
      rows=next;
      pages.delete(current.id);finish();layout(true);onChange?.();
    });
    del.onblur=disarm;

    const trash='M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7';
    symbol(del,trash);
    for(const item of [del,move,turn,removeCover])item.dataset.secondary='';
    symbol(recipe,'M5 14a4 4 0 0 1 1-8 6 6 0 0 1 12 0 4 4 0 0 1 1 8v7H5zM5 17h14M10 13l-1-3m5 3 1-3');
    symbol(addCover,'M5 2h14v20H5zM12 7v10M8 12h8');
    symbol(turn,'M3 11a9 9 0 1 1 2 7M3 4v7h7');
    symbol(move,'M12 2v20M2 12h20M9 5l3-3 3 3M9 19l3 3 3-3M5 9l-3 3 3 3M19 9l3 3-3 3');
    const point=e=>({x:e.clientX,y:e.clientY});
    function patternAt(event,{r,toolDepth}){
      const {left,top}=viewport.getBoundingClientRect();
      const p=camera.toWorld({x:event.clientX-left,y:event.clientY-top},toolDepth);
      const angle=r.angle*Math.PI/180;
      const localX=(p.x-r.x)*Math.cos(angle)+(p.y-r.y)*Math.sin(angle);
      return renderer?.info(r.id)?.tools?.patternAt(localX);
    }
    function previewPattern(event){
      const index=patternAt(event,hold);
      if(index===undefined||index===hold.patternIndex)return;
      hold.patternIndex=index;
      paint();
    }
    const take=e=>{e.preventDefault();e.stopImmediatePropagation();};
    // Geometry is provisional while the pointer is captured. Cancel only
    // that gesture and keep the editor, text, selection and focus intact.
    function applyGrip(r,{x,y,width,height,angle}){
      Object.assign(r,{x,y,width,height,angle});
    }
    function moveRow(r,x,y,carry=false){
      const dx=x-r.x,dy=y-r.y;
      r.x=x;r.y=y;
      if(carry&&r.kind==='card'&&(dx||dy)){
        if(reader?.owner===r){reader.x+=dx;reader.y+=dy;}
      }
    }
    const CardPress=window.NomadTableDragPose?.CardPress;
    let lastTableTap;
    function tableTap(point,time){
      if(!cover())return;
      const prior=lastTableTap;
      lastTableTap={...point,time,row:current};
      if(prior?.row!==current||time-prior.time>360||Math.hypot(point.x-prior.x,point.y-prior.y)>24)return;
      finish(true,true);
      choose(null);
    }
    function liftCard(grab){
      if(hold!==grab||grab.cancelled||grab.moved)return;
      const {r,z}=grab;
      if(noteElevation(supportBody(r,highest))>z+.1||visible.some(other=>
        other!==r&&levels.get(other.id)>z+.1&&near(boundsOf(r),boundsOf(other),0))){
        grab.covered=true;
        outlinePersonal?.({...r,elevation:z});
        return;
      }
      const start=performance.now();
      const frame=()=>{
        if(hold!==grab||grab.cancelled||grab.moved)return;
        const progress=motion.matches?1:Math.min(1,(performance.now()-start)/142);
        grab.rise=CardPress.rise(progress);
        levels.set(r.id,z+grab.rise);
        paint();
        if(progress<1)requestAnimationFrame(frame);
      };
      frame();
    }
    function raiseDraggedRow(r,z){
      levels.set(r.id,Math.max(z,noteElevation(supportBody(r,highest)))+Math.max(6,hold?.rise??0));
      paint();
    }
    let flightFrame;
    function stopCardFlight(){
      if(flightFrame===undefined)return;
      cancelAnimationFrame(flightFrame);
      flightFrame=undefined;
      persist(true);
    }
    function throwPersonalCard(r,velocity){
      const depth=bodyDepth(r);
      const contact=window.NomadTableContact;
      const bottom=Math.max(contact.floor,levels.get(r.id)-depth);
      const getSolids=()=>[
        ...flightSolids().map(solid=>({...solid,movable:false})),
        ...visible.filter(other=>other!==r&&other.owner!==r).map(other=>({
          ...other,halfX:other.width/2,halfY:other.height/2,kind:'paper',
          bottom:levels.get(other.id)-bodyDepth(other),top:levels.get(other.id),
        })),
      ];
      const shot=contact.create({x:r.x,y:r.y,angle:r.angle,bottom,depth,travelLimit:Infinity,
        halfX:r.width/2,halfY:r.height/2,vx:velocity.x*1000,vy:velocity.y*1000,
        mass:window.NomadContactCore.materials.mass('card'),
        friction:window.NomadTableSettings?.getFriction(),getSolids});
      let previous=performance.now();
      function advance(now){
        if(motion.matches || r.inBook || !rows.includes(r))return stopCardFlight();
        shot.advance(Math.max(0,now-previous)/1000);
        previous=now;
        const {x,y,bottom}=shot.body;
        if(!coord(x)||!coord(y))return stopCardFlight();
        moveRow(r,x,y);
        levels.set(r.id,bottom+depth);
        paint();
        if(shot.moving)flightFrame=requestAnimationFrame(advance);
        else stopCardFlight();
      }
      // Save the release point as well as the eventual landing.
      persist();
      flightFrame=requestAnimationFrame(advance);
    }
    window.addEventListener('keydown',e=>{
      if(builder&&e.key==='Escape'&&!hold&&!e.isComposing&&e.keyCode!==229){take(e);builder.exit();return;}
      if(e.key==='Escape'&&!e.isComposing&&e.keyCode!==229&&cardTools?.cancelPreview()){take(e);return;}
      if(e.key==='Escape'&&!hold&&!e.isComposing&&e.keyCode!==229&&
         (e.target===viewport||e.target===pencil)){
        if(current?.kind==='card'){take(e);finish();return;}
        if(picked){take(e);choose(null);viewport.focus({preventScroll:true});return;}
      }
      if(e.key!=='Escape'||e.isComposing||e.keyCode===229||
         (!(hold?.moved&&hold.r.kind==='card'&&!hold.selecting&&!hold.strap&&!hold.tool)&&
          hold?.action!=='resize'&&hold?.action!=='rotate'&&hold?.tool!=='pattern'))return;
      take(e);
      if(hold.cancelled)return;
      // Keep capture through pointerup so the rest of this drag cannot
      // start a camera gesture or commit a second edit.
      hold.cancelled=true;
      hold.carry?.finish(false);
      if(hold.tool||hold.strap||hold.selecting){paint();return;}
      if(hold.action)applyGrip(hold.r,hold.initial);
      else moveRow(hold.r,hold.initial.x,hold.initial.y,hold.legacyCarry);
      layout();
    },true);
    viewport.addEventListener('click',e=>{
      if(suppress&&e.detail&&performance.now()<suppress.until&&Math.hypot(e.clientX-suppress.x,e.clientY-suppress.y)<10)take(e);
      suppress=undefined;
    },true);
    function cancelCardPress(){
      lastTableTap=undefined;
      if(!hold?.press)return;
      const grab=hold;
      hold=null;
      grab.press.cancel();
      if(grab.covered)outlinePersonal?.(null);
      if(grab.carry)grab.carry.finish(false);
      else if(grab.moved&&!grab.panOrigin)moveRow(grab.r,grab.initial.x,grab.initial.y,grab.legacyCarry);
      layout();
    }
    window.addEventListener('blur',cancelCardPress);
    window.addEventListener('pagehide',cancelCardPress);
    document.addEventListener('visibilitychange',()=>{if(document.hidden)cancelCardPress();});
    // Objects such as the deck can claim a press before viewport handlers.
    window.addEventListener('pointerdown',e=>{
      if(cover()&&!builder||hold||e.button!==0||!e.isPrimary||(!current&&!builder)||!viewport.contains?.(e.target)||
          e.target.closest('#table-toolbox,.glass-panel,dialog')||renderer?.target(e.clientX,e.clientY)||
          renderer?.handle(e.clientX,e.clientY,e.pointerType))return;
      if(builder)builder.exit();
      else finish(true,true);
      choose(null);
    },true);
    document.addEventListener('pointerdown',e=>{
      if(hold||e.button!==0||!e.isPrimary)return;
      if(!cover()&&e.target.closest('.notes-paper,#notes-add')){
        if(builder)builder.exit();
        else if(current)finish(true,true);
        if(picked)choose(null);
      }
    },true);
    viewport.addEventListener('pointerdown',e=>{
      if(builder){
        if(e.button===0&&e.isPrimary&&!hold)builder.pick(e);
        if(builder)return;
      }
      if(e.button!==0||!e.isPrimary||hold||e.altKey||camera.terrainSurface||e.target.closest('.notes-paper'))return;
      const hit=renderer?.target(e.clientX,e.clientY);
      const grip=!hit?.tool&&renderer?.handle(e.clientX,e.clientY,e.pointerType);
      const target=grip?{id:(surface()??picked)?.id}:hit;
      const id=target?.id;
      if(cover()&&!id)return;
      if(id)lastTableTap=undefined;
      if(current&&!cover()&&id!==surface()?.id&&!grip)finish(true,true);
      if(!id){if(picked)choose(null);return;}
      const r=visible.find(row=>row.id===id);
      if(!r)return;
      take(e);camera.stop();viewport.setPointerCapture(e.pointerId);
      stopCardFlight();
      const z=levels.get(id);
      const position=target.position;
      const selecting=target.overText&&r===surface()&&inline()&&e.pointerType==='mouse';
      hold={r,id:e.pointerId,z,at:point(e),start:camera.toWorld(point(e),z),initial:{...r},position,selecting,strap:target.strap,tool:target.tool,toolDepth:target.z,...grip};
      if(hold.tool==='pattern')previewPattern(e);
      if(r.kind==='card'&&!grip&&!selecting&&!hold.strap&&!hold.tool){
        const grab=hold;
        grab.press=new CardPress(e,()=>liftCard(grab));
        hold.readerDrag=target.header&&personalReader?.isOpen?.(r.id);
        hold.legacyCarry=target.header&&reader?.owner===r;
        if(!hold.readerDrag&&!hold.legacyCarry)hold.trail=[{...hold.at,time:e.timeStamp}];
      }
    },true);
    viewport.addEventListener('pointermove',e=>{
      if(hold?.id!==e.pointerId)return;
      take(e);
      if(hold.cancelled)return;
      const {r,at,start,z,initial,action,corner}=hold;
      if(hold.tool==='pattern'){previewPattern(e);return;}
      if(hold.trail)window.NomadTableDragPose.cardSamples(hold.trail,e,point);
      const slop=hold.press||hold.tool?CardPress.threshold(e):6;
      if(!hold.moved&&Math.hypot(e.clientX-at.x,e.clientY-at.y)<slop)return;
      if(!hold.moved){
        hold.press?.cancel();
        if(hold.covered)outlinePersonal?.(null);
      }
      if(!hold.moved && hold.press?.pan(e)){
        hold.panOrigin=camera.toWorld(at);
        hold.moved=true;
      }
      if(hold.panOrigin){
        camera.set(camera.anchored(hold.panOrigin,point(e),camera.pose.zoom));
        return;
      }
      if(hold.readerDrag && !hold.carry){
        hold.carry=personalReader.beginCarry(r,initial,(p,raised)=>{
          if(r.x===p.x&&r.y===p.y)return;
          r.x=p.x;r.y=p.y;
          if(raised)raiseDraggedRow(r,z);
        });
      }
      hold.moved=true;
      if(hold.strap||hold.tool)return;
      if(hold.selecting){
        const target=renderer?.target(e.clientX,e.clientY);
        if(target?.id===r.id&&target.position?.field===hold.position.field&&target.position.lang===hold.position.lang){
          focusInput(hold.position.field,hold.position.offset,target.position.offset,hold.position.lang);
        }
        return;
      }
      const p=camera.toWorld(point(e),z);
      const dx=p.x-start.x,dy=p.y-start.y;
      const target=action==='resize'?resize(initial,corner,dx,dy):action==='rotate'?rotate(initial,start,p):
        {...r,x:clamp(initial.x+dx,-100000,100000),y:clamp(initial.y+dy,-100000,100000)};
      hold.blocked=!coord(target.x)||!coord(target.y)||!!action&&collides(target,paperObstacles());
      if(hold.blocked)return;
      if(hold.readerDrag){hold.carry?.move(target);return;}
      if(action)applyGrip(r,target);
      else moveRow(r,target.x,target.y,hold.legacyCarry);
      raiseDraggedRow(r,z);
    },true);
    for(const event of ['pointerup','pointercancel','lostpointercapture'])viewport.addEventListener(event,e=>{
      if(hold?.id!==e.pointerId)return;
      take(e);
      if(hold.press&&window.NomadTableDragPose.recoverTouch(viewport,e))return;
      const {r,moved,initial,blocked,action,position,selecting,cancelled,strap,tool,toolDepth,patternIndex,trail,z,start,carry,readerDrag,legacyCarry,at}=hold;
      hold.press?.cancel();
      if(hold.covered)outlinePersonal?.(null);
      if(!moved&&hold.rise!==undefined){levels.set(r.id,z);paint();}
      if(hold.panOrigin){
        hold=null;
        suppress={...point(e),until:performance.now()+450};
        return;
      }
      const draftPanel=hold.draftPanel;
      hold=null;
      if(draftPanel){
        if(event!=='pointerup'){Object.assign(r,initial);layout();return;}
        suppress={...point(e),until:performance.now()+450};
        draftPanel.release(r,position,moved);return;
      }
      if(tool){
        if(tool==='pattern'){
          if(event==='pointerup'){
            suppress={...point(e),until:performance.now()+450};
            if(!cancelled){
              const index=patternAt(e,{r,toolDepth})??patternIndex;
              if(index!==undefined&&cardTools?.trigger(tool,index,r))return;
            }
          }
          paint();return;
        }
        if(event!=='pointerup')return;
        suppress={...point(e),until:performance.now()+450};
        if(cancelled||moved||Math.hypot(e.clientX-at.x,e.clientY-at.y)>=CardPress.threshold(e))return;
        const target=renderer?.target(e.clientX,e.clientY);
        if(target?.id!==r.id||target.tool!==tool)return;
        if(tool==='done'&&r===current)finish(true,true);
        else if(tool==='edit'&&r.kind==='card')open(r,false,null,false,true);
        else if(tool==='edit')pencil.click();
        else if(tool==='align')alignPersonalCard(r);
        else if(tool==='bold'||tool==='italic'||tool==='heading')formatBody(tool);
        else if(tool==='section'){
          contents.click();
          document.getElementById('personal-add-section')?.click();
        }else{
          if(tool==='color'){
            if(dock.classList.contains('is-panel-collapsed'))dock.querySelector('.dock-handle')?.click();
            moreTools(true);
          }
          cardTools?.trigger(tool);
        }
        return;
      }
      if(strap){
        if(event==='pointerup'){
          suppress={...point(e),until:performance.now()+450};
          const target=renderer?.target(e.clientX,e.clientY);
          if(!moved&&target?.strap&&target.id===r.id)editor.togglePage(r.id);
        }
        return;
      }
      if(cancelled){
        if(event==='pointerup')suppress={...point(e),until:performance.now()+450};
        return;
      }
      if(carry){
        if(event==='pointerup'){
          suppress={...point(e),until:performance.now()+450};
          const end=camera.toWorld(point(e),z);
          const allowed=carry.move({x:clamp(initial.x+end.x-start.x,-100000,100000),
            y:clamp(initial.y+end.y-start.y,-100000,100000)});
          if(!carry.finish(allowed)){layout();return;}
          r.cardOrder=highest;
          rows.push(...rows.splice(rows.indexOf(r),1));
          persist(true);redrawMenu();
          if(!current)choose(r);
        }else{
          carry.finish(false);
          layout();
        }
        return;
      }
      if(event!=='pointerup'){
        if(action)applyGrip(r,initial);
        else moveRow(r,initial.x,initial.y,legacyCarry);
        layout();return;
      }
      suppress={...point(e),until:performance.now()+450};
      if(!moved){
        if(!action&&(!cover()||r===current))activate(r,position);
        return;
      }
      if(selecting||readerDrag)return;
      if(blocked||action&&collides(r,paperObstacles())){
        if(action)applyGrip(r,initial);
        else moveRow(r,initial.x,initial.y,legacyCarry);
        layout();return;
      }
      r.cardOrder=highest;
      if(r===reader){layout(true);return;}
      rows.push(...rows.splice(rows.indexOf(r),1));
      if(legacyCarry)personalReader?.moved?.(r,r.x-initial.x,r.y-initial.y);
      const velocity=trail && flightSolids && !motion.matches && window.NomadTableSettings?.contactsEnabled()!==false &&
        window.NomadTableDragPose.cardVelocity(trail,point(e),e.timeStamp,p=>camera.toWorld(p,z));
      if(velocity){
        const last=trail.at(-1),p=point(e);
        if(Math.hypot(p.x-last.x,p.y-last.y)>1){
          const end=camera.toWorld(p,z);
          moveRow(r,clamp(initial.x+end.x-start.x,-100000,100000),
            clamp(initial.y+end.y-start.y,-100000,100000));
          raiseDraggedRow(r,z);
        }
        throwPersonalCard(r,velocity);
      }else persist(true);
      redrawMenu();
      if(r.kind==='card'&&!current)choose(r);
    },true);
    editor={tableTap,paint,controls,create,language,takeFromBook,pocketPreview,bookCards:()=>rows.filter(r=>r.inBook),
      cardLayout,cardKey,get editingCover(){return cover()&&input.focus&&inline()?current:null;},
      get editingSurface(){return surface();},
      togglePage:id=>!!picked&&picked.id===id&&togglePage(),
      isOpen:id=>!!id&&(session?.row.id===id||reader?.owner.id===id),
      get selection(){return selection;},menu:redrawMenu,loads:()=>loads,
      order:()=>Math.max(0,...rows.map(row=>row.cardOrder??0)),supports(fn,immediate){
      read=fn;
      if(!rows.length||hold||flightFrame!==undefined)return;
      if(immediate){layout();return;}
      clearTimeout(timer);timer=setTimeout(()=>{if(!hold&&flightFrame===undefined)layout();},65);
    }};
    layout(true);redrawMenu();
    const restored=rows.find(row=>row.layout?.open&&!row.inBook);
    if(restored&&personalReader)queueMicrotask(()=>{
      if(!current&&!picked&&!session){choose(restored);togglePage(true);choose(null);}
    });
  }
  globalThis.NomadPersonal={formatText,scene,mount,menu,decode,linesFor,freeSpot,collides,resize,rotate,bodyDepth,
    ownsPoint:(x,y)=>!!renderer?.target(x,y),
    bookCards:()=>editor?.bookCards()??[],
    takeFromBook:(id,pose)=>editor?.takeFromBook(id,pose)??false,
    pocketPreview:(id,pose)=>editor?.pocketPreview(id,pose)??false,
    togglePage:id=>editor?.togglePage(id)??false,
    isOpen:id=>editor?.isOpen(id)??false,
    tableTap:(p,time)=>editor?.tableTap(p,time),
    create:(k)=>editor?.create(k)??false,
    supports(fn,z,immediate){if(Number.isFinite(z))highest=z;editor?.supports(fn,immediate);},
    loads:()=>editor?.loads()??[],order:()=>editor?.order()??0};
})();


;
'use strict';

(() => {
  const key='nomad101.space.v1';
  const limit={marks:64,panels:32,blocks:12};
  const step=10, tileCells=32, vertexLimit=24000, vertexMax=10000, heightMax=138, waterMax=48;
  const vertexKey=(i,j)=>i+','+j;
  const field=rows=>new Map((rows??[]).map(row=>[vertexKey(row[0],row[1]),row]));
  const vertex=(vertices,i,j,channel=2)=>vertices.get(vertexKey(i,j))?.[channel]??0;
  function heightAt(vertices,x,y,channel=2){
    const i=Math.floor(x/step),j=Math.floor(y/step);
    const dx=x/step-i,dy=y/step-j,a=vertex(vertices,i,j,channel),d=vertex(vertices,i+1,j+1,channel);
    if(dx>=dy)return a+(vertex(vertices,i+1,j,channel)-a)*(dx-dy)+(d-a)*dy;
    return a+(vertex(vertices,i,j+1,channel)-a)*(dy-dx)+(d-a)*dx;
  }
  function terrainSupports(vertices,rect){
    const minX=Math.floor(rect.x/step),minY=Math.floor(rect.y/step);
    const maxX=Math.ceil((rect.x+rect.width)/step),maxY=Math.ceil((rect.y+rect.height)/step);
    const surfaces=[];
    if(!vertices.size)return surfaces;
    function cell(x,y){
      const a=vertex(vertices,x,y),b=vertex(vertices,x+1,y),c=vertex(vertices,x,y+1),d=vertex(vertices,x+1,y+1);
      if(!(a||b||c||d))return;
      const left=x*step,top=y*step,right=left+step,bottom=top+step;
      const nw={x:left,y:top},ne={x:right,y:top},se={x:right,y:bottom},sw={x:left,y:bottom};
      const bounds={left,top,right,bottom};
      function add(points,gx,gy){
        surfaces.push({points,bounds,solid:true,heightAt:p=>a+(gx*(p.x-left)+gy*(p.y-top))/step});
      }
      if(a||b||d)add([nw,ne,se],b-a,d-b);
      if(a||c||d)add([nw,se,sw],d-c,c-a);
    }
    if((maxX-minX)*(maxY-minY)<=vertices.size*4){
      for(let y=minY;y<maxY;y++)for(let x=minX;x<maxX;x++)cell(x,y);
    }else{
      const seen=new Set();
      for(const [i,j,z] of vertices.values()){
        if(!z)continue;
        for(let y=j-1;y<=j;y++)for(let x=i-1;x<=i;x++){
          if(x<minX||x>=maxX||y<minY||y>=maxY)continue;
          const key=vertexKey(x,y);
          if(seen.has(key))continue;
          seen.add(key);cell(x,y);
        }
      }
    }
    return surfaces;
  }
  const fields=(obj,names)=>obj && typeof obj==='object' && !Array.isArray(obj) &&
    Object.keys(obj).length===names.length && names.every(name=>Object.hasOwn(obj,name));
  const between=(v,min,max)=>Number.isFinite(v)&&v>=min&&v<=max;
  const locationOK=p=>between(p.x,-100000,100000)&&between(p.y,-100000,100000);
  const list=(arr,max,check)=>Array.isArray(arr)&&arr.length<=max&&arr.every(check);
  const validMark=m=>fields(m,['name','x','y','zoom','zoomTilt','manualPitch','side','azimuth','roll']) &&
    typeof m.name==='string' && m.name.trim().length>0 && m.name.length<=64 && locationOK(m) &&
    between(m.zoom,.1,2.8)&&between(m.zoomTilt,0,1)&&between(m.manualPitch,-67,67)&&
    between(m.side,-Math.PI/6,Math.PI/6)&&between(m.azimuth,-Math.PI,Math.PI)&&between(m.roll,-180,180);
  const panelKeys=['x','y','width','height','elevation'];
  const panelId=index=>'space-panel-'+index;
  const legacyPanel=p=>fields(p,panelKeys)&&p.width===520&&p.height===360&&p.elevation===24.1;
  function validPanel(p,index){
    if(!p||!locationOK(p))return false;
    if(legacyPanel(p))return true;
    const keys=[...panelKeys,'id','angle','thickness','grainX','grainY'];
    if(Object.hasOwn(p,'material'))keys.push('material');
    return fields(p,keys)&&p.id===panelId(index)&&between(p.angle,-180,180)&&
      p.elevation===p.thickness+.1&&Boolean(globalThis.NomadWoodCargo?.stock(p));
  }
  const panelObject=(p,index)=>({...p,id:panelId(index),spacePanel:true,
    x:p.x+p.width/2,y:p.y+p.height/2,z:p.elevation,yaw:p.angle??0,thickness:p.thickness??24,
    grainX:p.grainX??0,grainY:p.grainY??0});
  function panelRecord(item){
    const {id,width,height,thickness,grainX,grainY,material}=item;
    const angle=((item.yaw+180)%360+360)%360-180;
    return {id,x:item.x-width/2,y:item.y-height/2,width,height,elevation:thickness+.1,
      angle,thickness,grainX,grainY,...(material===undefined?{}:{material})};
  }
  function panelBounds(p){
    if(!p.angle)return p;
    const angle=p.angle*Math.PI/180;
    const c=Math.abs(Math.cos(angle)),s=Math.abs(Math.sin(angle));
    const width=p.width*c+p.height*s,height=p.width*s+p.height*c;
    return {x:p.x+(p.width-width)/2,y:p.y+(p.height-height)/2,width,height};
  }
  const validBlock=b=>fields(b,['x','y','heights','sources'])&&locationOK(b)&&
    list(b.heights,4225,v=>Number.isInteger(v)&&between(v,8,138))&&b.heights.length===4225&&
    list(b.sources,32,p=>Array.isArray(p)&&p.length===2&&p.every(Number.isInteger)&&between(p[0],0,4224)&&between(p[1],9,139))&&
    new Set(b.sources.map(s=>s[0])).size===b.sources.length;
  const blockRect=b=>({x:b.x-480,y:b.y-480,width:960,height:960});
  const overlap=(a,b)=>a.x<b.x+b.width&&b.x<a.x+a.width&&a.y<b.y+b.height&&b.y<a.y+a.height;
  function valid(state){
    const keys=['version','marks','panels','blocks'];
    if(state&&Object.hasOwn(state,'terrain'))keys.push('terrain');
    if(!fields(state,keys)||state.version!==1||
       !list(state.marks,limit.marks,validMark)||!list(state.panels,limit.panels,validPanel)||
       !list(state.blocks,limit.blocks,validBlock))return false;
    if(keys.length===5){
      const coordinate=n=>Number.isInteger(n)&&between(n,-vertexMax,vertexMax);
      const validVertex=row=>Array.isArray(row)&&row.length===4&&row.every(Number.isInteger)&&
        coordinate(row[0])&&coordinate(row[1])&&between(row[2],0,heightMax)&&between(row[3],0,waterMax)&&(row[2]||row[3]);
      if(!list(state.terrain,vertexLimit,validVertex)||field(state.terrain).size!==state.terrain.length)return false;
    }
    const footprints=[...state.panels.map(panelBounds),...state.blocks.map(blockRect)];
    return footprints.every((r,i)=>!footprints.slice(0,i).some(s=>overlap(s,r)));
  }
  function capture(camera,name){
    const {cx,cy}=camera.optics, {x,y}=camera.toWorld({x:cx,y:cy});
    const {zoom,zoomTilt,manualPitch,side,azimuth=0,roll}=camera.pose;
    return {name,x,y,zoom,zoomTilt,manualPitch,side,azimuth,roll};
  }
  function jump(camera,mark){
    const {cx,cy}=camera.optics;
    camera.fly(camera.anchored(mark,{x:cx,y:cy},mark.zoom,mark),0,false);
  }

  function create({camera,viewport,storage,locale,invalidate,getHome,notice=()=>{},obstacles=()=>[],onChange=()=>{},onJump=()=>{}}){
    let data={version:1,marks:[],panels:[],blocks:[]},damaged=false;
    try{
      const raw=storage.getItem(key);
      if(raw!=null){
        const value=JSON.parse(raw);
        if(valid(value))data=value;
        else damaged=true;
      }
    }catch{damaged=true;}
    const ru=locale.current().primary==='ru';
    const words=(r,e)=>ru?r:e;
    const noRoom=words('Нужно свободное место. Отдалите камеру или сдвиньте стол.','Zoom out or pan to a clear area.');
    const failed=words('Не удалось сохранить изменения стола.','Could not save table changes.');
    let render,tool,stroke,dock,refresh=()=>{},undo,owner,radius=72;
    let terrain=field(data.terrain);
    const objects=()=>[...data.panels.map(panelBounds),...data.blocks.map(blockRect),...obstacles()];
    let draft,draftRecord;
    const panelObjects=()=>data.panels.map(panelObject);
    const panelIndex=item=>data.panels.findIndex((_,i)=>panelId(i)===item?.id);
    function checkPanel(item){
      const index=panelIndex(item);
      if(index<0)return;
      const previous=data.panels[index],next=panelRecord(item);
      if(!validPanel(next,index))return;
      const same=panelKeys.every(key=>previous[key]===next[key])&&(previous.angle??0)===next.angle;
      if(!same){
        const from=panelBounds(previous),to=panelBounds(next);
        if(obstacles().some(r=>overlap(from,r)||overlap(to,r))||
          data.panels.some((p,i)=>i!==index&&overlap(to,panelBounds(p)))||
          data.blocks.some(block=>overlap(to,blockRect(block)))||terrainSupports(terrain,to).length)return;
      }
      return {index,next};
    }
    function editPanel(item){
      const candidate=checkPanel(item);
      if(!candidate){notice(noRoom);return;}
      const {index,next}=candidate;
      const panels=data.panels.map((panel,i)=>i===index?next:panel);
      if(commit({...data,panels},{panels:data.panels,blocks:data.blocks,terrain:data.terrain}))return {saved:true};
    }
    function previewPanel(item){
      if(item===draft)return;
      draft=item;
      draftRecord=item?panelRecord(item):undefined;
      invalidate();
    }
    function commit(next,previous){
      if(damaged||!valid(next)){notice(failed);return false;}
      try{storage.setItem(key,JSON.stringify(next));}catch{notice(failed);return false;}
      if(next.terrain!==data.terrain)terrain=field(next.terrain);
      data=next;
      if(previous)undo=previous;
      refresh();invalidate();onChange();
      return true;
    }
    function end(cancel){
      if(!stroke)return;
      const {id,operation}=stroke;
      stroke=null;
      if(viewport.hasPointerCapture(id))viewport.releasePointerCapture(id);
      if(cancel)operation.cancel();
      else {
        const next=operation.result();
        const previous={panels:data.panels,blocks:data.blocks,terrain:data.terrain};
        if(!next||!commit(next,previous))operation.cancel();
        if(operation.limitReached?.())notice(words('Хранилище рельефа заполнено.','Terrain storage is full.'));
      }
      invalidate();
    }
    function stop(){
      end(true);
      if(dock){
        dock.remove();dock=undefined;
        owner.slot.hidden=true;
        delete owner.toolbar.dataset.terrainDock;
      }
      tool=undefined;
      viewport.removeAttribute('data-space-tool');
    }
    function activate(mode,leave){
      stop();
      const toolbar=document.getElementById('table-toolbox');
      const slot=document.getElementById('terrain-dock');
      if(!render||camera.terrainSurface||!toolbar||!slot||!slot.hidden){
        notice(words('Вернитесь на основной 3D-стол.','Return to the main 3D table.'));
        return;
      }
      leave?.();
      camera.stop();
      tool=mode;viewport.dataset.spaceTool=mode;
      owner={toolbar,slot};
      dock=document.createElement('div');
      dock.className='terrain-editor';
      dock.dataset.worldBrush=mode==='panel'?'panel':'terrain';
      function button(text,click){
        const node=document.createElement('button');
        node.type='button';node.textContent=text;node.onclick=click;dock.append(node);
        return node;
      }
      for(const [id,text] of modes){
        if((id==='panel')!==(mode==='panel'))continue;
        const choose=button(text,()=>{
          end(true);tool=id;viewport.dataset.spaceTool=id;
          for(const node of dock.querySelectorAll('[data-space-mode]'))
            node.setAttribute('aria-pressed',String(node.dataset.spaceMode===id));
        });
        choose.dataset.spaceMode=id;
        choose.setAttribute('aria-label',text);
        choose.dataset.dockHint=text;
        const icon=document.querySelector('#dock-menu [data-space-mode="'+id+'"] svg');
        if(icon&&id!=='panel')choose.replaceChildren(icon.cloneNode(true));
        choose.setAttribute('aria-pressed',String(id===mode));
      }
      if(mode!=='panel'){
        const label=document.createElement('label');
        label.textContent=words('Кисть','Brush');
        const size=document.createElement('input');
        size.type='range';size.min=30;size.max=150;size.step=6;size.value=radius;
        size.oninput=()=>{radius=Number(size.value);};
        label.append(size);dock.append(label);
      }
      const back=button(words('Отменить','Undo'),()=>{
        end(true);
        restore();
        back.disabled=!undo;
      });
      back.dataset.spaceUndo='';
      const undoIcon=document.querySelector('#dock-tools-body button:not([data-space-mode]) svg');
      if(undoIcon){
        back.setAttribute('aria-label',back.textContent);
        back.dataset.dockHint=back.textContent;
        back.replaceChildren(undoIcon.cloneNode(true));
      }
      back.disabled=!undo;
      const done=button('✓',stop);
      done.setAttribute('aria-label',words('Готово','Done'));
      done.dataset.spaceDone='';
      slot.append(dock);slot.hidden=false;toolbar.dataset.terrainDock='landscape';
      notice(mode==='panel'?words('Коснитесь свободного места для панели.','Tap a clear spot for the panel.'):
        words('Проведите кистью по свободной поверхности.','Brush over a clear area.'));
    }
    function down(event){
      if(!tool||event.button!==0||event.altKey||!viewport.contains(event.target)||
        event.target.closest('button,input,textarea,a,[contenteditable],.glass-panel,.terrain-editor'))return;
      if(camera.terrainSurface){stop();return;}
      event.preventDefault();event.stopImmediatePropagation();
      if(stroke||!event.isPrimary)return;
      camera.stop();
      const point={x:event.clientX,y:event.clientY};
      const world=camera.toWorld(point);
      if(tool==='panel'){
        const panel=panelRecord({id:panelId(data.panels.length),x:world.x,y:world.y,width:520,height:360,
          thickness:24,grainX:0,grainY:0,yaw:0});
        if(data.panels.length>=limit.panels){notice(words('Максимум 32 панели.','Up to 32 panels.'));return;}
        if(objects().some(r=>overlap(panel,r))||terrainSupports(terrain,panel).length){notice(noRoom);return;}
        if(commit({...data,panels:[...data.panels,panel]},{panels:data.panels,blocks:data.blocks,terrain:data.terrain})){
          stop();
          notice(words('Удерживайте панель, чтобы изменить размер или материал.','Hold the panel to change its size or material.'));
        }
        return;
      }
      const operation=render.begin(point,tool,data,obstacles(),radius);
      if(!operation){
        notice(noRoom);
        return;
      }
      viewport.setPointerCapture(event.pointerId);
      stroke={id:event.pointerId,operation};
    }
    window.addEventListener('pointerdown',down,true);
    for(const type of ['pointermove','pointerup','pointercancel','lostpointercapture']){
      window.addEventListener(type,event=>{
        if(!stroke||stroke.id!==event.pointerId)return;
        event.stopImmediatePropagation();
        if(type==='pointermove')stroke.operation.move({x:event.clientX,y:event.clientY});
        else {
          if(type==='pointerup')stroke.operation.move({x:event.clientX,y:event.clientY});
          end(type!=='pointerup');
        }
      },true);
    }
    window.addEventListener('keydown',event=>{
      if(tool&&event.key==='Escape'){event.stopImmediatePropagation();event.preventDefault();stop();}
    },true);
    window.addEventListener('blur',()=>end(true));
    const modes=[['panel',words('Деревянная панель','Wood panel')],['raise',words('Земля ↑','Raise land')],
      ['lower',words('Земля ↓','Lower land')],['flat',words('Выровнять','Level')],
      ['fill',words('Вода ↑','Water ↑')],['drain',words('Вода ↓','Water ↓')]];
    function restore(){
      if(!undo)return;
      const restored={...data,...undo};
      if(restored.terrain===undefined)delete restored.terrain;
      if(commit(restored)){undo=undefined;refresh();}
    }
    function mount(panel,leave){
      function el(parent,tag,label){
        const node=document.createElement(tag);
        if(label)node.textContent=label;
        parent.append(node);return node;
      }
      function button(parent,label,click){
        const b=el(parent,'button',label);
        b.type='button';b.onclick=click;
        return b;
      }
      const marks=el(panel,'details');
      const title=el(marks,'summary');
      if(getHome)button(marks,words('Личная область','Personal area'),()=>{
        stop();leave?.();camera.fly(getHome(),0,false);onJump();
      }).dataset.spaceHome='';
      const form=el(marks,'div');form.className='desk-list';
      const row=el(form,'div');
      const input=el(row,'input');
      input.className='desk-title';input.maxLength=64;
      input.placeholder=words('Название места','Place name');
      input.setAttribute('aria-label',input.placeholder);
      const add=button(row,'＋',()=>{
        const name=input.value.trim() || words('Место ','Place ')+(data.marks.length+1);
        if(commit({...data,marks:[...data.marks,capture(camera,name)]}))input.value='';
      });
      add.title=words('Запомнить текущий вид','Save current view');add.setAttribute('aria-label',add.title);
      input.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();add.click();}e.stopPropagation();};
      const items=el(marks,'div');items.className='desk-list';
      const tools=el(panel,'details');
      el(tools,'summary',words('Панели и рельеф','Panels and terrain'));
      const grid=el(tools,'div');
      grid.style.cssText='display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:4px';
      for(const [mode,label] of [['panel',words('Деревянная панель','Wood panel')],['raise',words('Земля ↑','Raise land')],['lower',words('Земля ↓','Lower land')],['flat',words('Выровнять','Level')],['fill',words('Вода ↑','Water ↑')],['drain',words('Вода ↓','Water ↓')]]){
        const b=button(grid,label,()=>activate(mode,leave));
        b.dataset.spaceMode=mode;b.style.backgroundColor='#707c4619';
        b.disabled=damaged;
      }
      const back=button(tools,words('Отменить последнее действие с рельефом или панелью','Undo last terrain or panel edit'),()=>{
        if(!undo)return;
        stop();
        restore();
      });
      if(damaged)el(panel,'p',words('Данные пространства повреждены. Запись остановлена.','Invalid space data. Saving stopped.'));
      refresh=()=>{
        title.textContent=words('Закладки','Bookmarks')+' · '+data.marks.length;
        items.replaceChildren();
        add.disabled=damaged||data.marks.length>=limit.marks;
        back.disabled=!undo;
        const activeUndo=dock?.querySelector('[data-space-undo]');
        if(activeUndo)activeUndo.disabled=!undo;
        data.marks.forEach((mark,i)=>{
          const line=el(items,'div');
          const go=button(line,mark.name,()=>{stop();leave?.();jump(camera,mark);onJump();});
          go.className='desk-name';
          const del=button(line,'×',()=>commit({...data,marks:data.marks.filter((_,j)=>i!==j)}));
          del.className='desk-remove';
          del.setAttribute('aria-label',words('Удалить закладку ','Delete bookmark ')+mark.name);
        });
      };
      refresh();
    }
    return {mount,stop,panels:()=>data.panels,panelObjects,checkPanel,editPanel,previewPanel,
      visualPanels:()=>draftRecord?data.panels.map((p,i)=>panelId(i)===draftRecord.id?draftRecord:p):data.panels,
      blocks:()=>data.blocks,terrain:()=>data.terrain,
      terrainHeight:({x,y})=>heightAt(terrain,x,y),terrainSupports:rect=>terrainSupports(terrain,rect),attach(renderer){
      render=renderer;
      return ()=>{if(render===renderer){stop();render=undefined;}};
    }};
  }
  const api=Object.freeze({create,valid,key,capture,jump,blockRect,panelBounds,overlap,limit,field,vertex,vertexKey,heightAt,
    terrainSupports,step,tileCells,vertexLimit,vertexMax,heightMax,waterMax});
  globalThis.NomadSpace=api;
  if(typeof window!=='undefined')window.NomadSpace=api;
})();


;
'use strict';

window.NomadWorkspace = (() => {
  const {resumeKey}=window.NomadDeskFile;
  const prefixFor=id=>'nomad101.copy.'+id+'.';
  const valid=id=>/^[0-9a-f]{24}$/.test(id);
  const words={
    ru:['Мой стол','Первый стол','Экспорт в файл','Открыть файл','Открыть прошлое состояние отдельно','Не удалось прочитать стол. Проверь файл.','Нет места или запись недоступна. Сохрани стол в файл.','Стол','Файл откроется отдельным столом. Текущий стол сохранится.'],
    en:['My table','First table','Export to file','Open file','Open previous state separately','Cannot read the table. Check the file.','Storage unavailable or full. Save to file.','Table','The file opens as a separate table. Your current table is kept.'],
    es:['Mis mesas','Primera mesa','Guardar archivo','Abrir archivo','Abrir el estado anterior aparte','No se pudo leer la mesa. Revisa el archivo.','Sin espacio o acceso. Guarda el archivo.','Mesa','El archivo se abre en otra mesa. Se conserva la mesa actual.'],
    id:['Meja saya','Meja pertama','Simpan ke berkas','Buka berkas','Buka versi sebelumnya secara terpisah','Meja tidak terbaca. Periksa berkas.','Penyimpanan penuh atau tidak tersedia. Simpan ke berkas.','Meja','Berkas dibuka di meja terpisah. Meja saat ini tetap tersimpan.']
  };

  const alerts={
    ru:['Этот стол открыт в другой вкладке. Изменения здесь останутся в памяти. Сохрани их отдельно.','Открыть изменения как отдельный стол','История недоступна. Сохрани стол в файл.','Место закончилось. Изменения только в памяти. Сохрани стол в файл.'],
    en:['Another tab owns this table. Changes here are in memory only. Save them separately.','Open changes as a separate table','History unavailable. Save to file.','Storage full. Changes are in memory only. Save to file.'],
    es:['Otra pestaña usa esta mesa. Los cambios solo están en memoria. Guárdalos aparte.','Abrir cambios como mesa nueva','Historial no disponible. Guarda el archivo.','Sin espacio. Cambios solo en memoria. Guarda el archivo.'],
    id:['Meja ini digunakan di tab lain. Perubahan hanya ada di memori. Simpan secara terpisah.','Buka perubahan sebagai meja baru','Riwayat tidak tersedia. Simpan ke berkas.','Ruang penuh. Perubahan hanya ada di memori. Simpan ke berkas.']
  };
  const lastDesk='nomad101.lastDesk.v1';
  const startKey='nomad101.startDesk.v1';
  const trashed=id=>localStorage.getItem(prefixFor(id)+'trashed')==='1';
  const actions={
    ru:['Открывать при запуске','В корзину','Переместить стол в корзину?','Отмена','Вернуть из корзины','История','Откроется последняя раскладка до изменения. Текущий стол останется на месте.'],
    en:['Open at startup','Move to trash','Move this table to trash?','Cancel','Restore from trash','History','Open the previous layout in a separate table. Your current table is kept.'],
    es:['Abrir al iniciar','A la papelera','¿Mover la mesa a la papelera?','Cancelar','Recuperar de la papelera','Historial','La disposición anterior se abre en otra mesa. Se conserva la mesa actual.'],
    id:['Buka saat memulai','Ke sampah','Pindahkan meja ini ke sampah?','Batal','Pulihkan dari sampah','Riwayat','Tata letak sebelumnya dibuka di meja terpisah. Meja saat ini tetap tersimpan.']
  };
  function current(){
    const url=new URL(location.href);
    try {
      const resume=!['view','scene','card','layout','panel','desk'].some(key=>url.searchParams.has(key));
      const id=resume ? (localStorage.getItem(startKey) ?? localStorage.getItem(lastDesk)) : url.searchParams.get('desk');
      if(id && valid(id) && !trashed(id) && localStorage.getItem(prefixFor(id)+'name')){
        if(resume){
          url.searchParams.set('desk',id);
          history.replaceState(history.state,'',url);
        }
        return {id,prefix:prefixFor(id)};
      }
    } catch {}
    return {id:'',prefix:''};
  }

  // Keep two complete, distinct snapshots. Neither a failed write nor a
  // partial transaction can replace the last good copy.
  function historyStore(id,ids){
    let db;
    function open(){
      return db ??= new Promise((resolve,reject)=>{
        const r=indexedDB.open('nomad101.desks',1);
        r.onupgradeneeded=()=>r.result.createObjectStore('copies');
        r.onerror=()=>reject(r.error);
        r.onsuccess=()=>resolve(r.result);
      });
    }
    return async text=>{
      const client=await open();
      return new Promise((resolve,reject)=>{
        const tx=client.transaction('copies',text?'readwrite':'readonly');
        const store=tx.objectStore('copies');
        const req=store.get(id);
        let previous;
        req.onsuccess=()=>{
          const old=req.result || {};
          const pair=window.NomadDeskFile.historyPair(old,text,ids);
          previous=pair.previous;
          if(text && pair.latest===text && text!==old.latest)store.put(pair,id);
        };
        tx.oncomplete=()=>resolve(previous);
        tx.onabort=()=>reject(tx.error);
      });
    };
  }

  function mount({personal,persistence,space,blank,ids,captureScene,language,books,protectedRestore=()=>false,safeResume}){
    const {storage}=persistence;
    const file=window.NomadDeskFile;
    const labels=words[language]||words.en;
    // Cached HTML may predate the file controls.
    let panel=document.getElementById('desk-files');
    if(!panel){
      panel=document.createElement('fieldset');
      panel.id='desk-files';
      document.getElementById('table-settings').append(panel);
    }
    const add=(tag,text='')=>{
      const node=document.createElement(tag);
      node.textContent=text;
      if(tag==='button')node.type='button';
      panel.append(node);
      return node;
    };
    let editing, closeMenu;
    const host=document.getElementById('desk-switcher');
    const trigger=document.getElementById('desk-trigger');
    const ui=actions[language]||actions.en;
    if(host && trigger){
      host.hidden=false;
      host.setAttribute('aria-label',labels[0]);
      trigger.title=trigger.querySelector('span').textContent=labels[0];
      const toggle=open=>{
        if(!open)editing?.blur();
        panel.hidden=!open;
        trigger.setAttribute('aria-expanded',String(open));
        panel.removeAttribute('data-confirm');
      };
      closeMenu=()=>toggle(false);
      trigger.onclick=()=>{
        const start=panel.hidden && window.NomadLocalJournal?.active ? performance.now() : undefined;
        if(start!==undefined)window.NomadLocalJournal.mark('desks-begin');
        toggle(panel.hidden);
        if(start!==undefined)requestAnimationFrame(()=>requestAnimationFrame(()=>{
          if(window.NomadLocalJournal?.active)
            window.NomadLocalJournal.mark('desks-end',{durationMs:Math.round(performance.now()-start)});
        }));
      };
      document.addEventListener('pointerdown',event=>{
        if(!panel.hidden && !host.contains(event.target))toggle(false);
      },true);
      document.addEventListener('keydown',event=>{
        if(event.key==='Escape' && !panel.hidden){
          event.preventDefault();event.stopPropagation();
          if(editing){editing.value='';editing.blur();return;}
          toggle(false);trigger.focus();
        }
      },true);
    }else add('legend',labels[0]);
    const bin=[];
    const names=new Map([['',({ru:'Стол коллекционера',en:'Collector’s table',es:'Mesa del coleccionista',id:'Meja kolektor'})[language]||labels[1]]]);
    try{
      const firstName=localStorage.getItem('nomad101.firstDesk.name');
      if(firstName)names.set('',firstName);
      for(const key of Object.keys(localStorage).sort()){
        const match=/^nomad101\.copy\.([0-9a-f]{24})\.name$/.exec(key);
        if(!match)continue;
        if(trashed(match[1]))bin.push(match[1]);
        else names.set(match[1],localStorage.getItem(key));
      }
    }catch{}
    const paths={
      save:'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',
      open:'M3 18V5h7l2 3h9v3M3 19l3-8h16l-3 8z',
      pin:'m12 3 2.8 5.8 6.4.9-4.6 4.5 1.1 6.3-5.7-3-5.7 3 1.1-6.3-4.6-4.5 6.4-.9z',
      remove:'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 10v7m4-7v7'
    };
    const heading=add('header');
    const icon=(name,label)=>{
      const button=add('button');
      button.className='desk-'+name;
      button.title=label;
      button.setAttribute('aria-label',label);
      button.innerHTML='<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" fill="none"><path d="'+paths[name]+'"/></svg>';
      return button;
    };
    const save=icon('save',labels[2]),load=icon('open',labels[3]);
    const caption=add('strong',labels[0]);
    heading.append(caption);
    const ru=language==='ru';
    const title=(r,e)=>ru?r:e;
    const mode=add('div');
    mode.className='desk-mode';
    mode.setAttribute('role','status');
    const hint=add('div');
    hint.className='desk-hint';
    const editor=add('div');
    editor.className='desk-personal';
    window.NomadPersonal?.menu(editor,closeMenu,language);
    window.NomadDockMenu.mount({space,language,books});
    const group=add('section');
    group.className='desk-folder';
    const connect=add('button',title('Сохранить в папку','Save to folder'));
    const open=add('button',title('Открыть папку','Open folder'));
    const write=add('button',title('Сохранить сейчас','Save now'));
    const detach=add('button',title('Отключить','Disconnect'));
    const explanation=add('small');
    group.append(connect,open,write,detach,explanation);
    const backup=add('button',title('Скачать полную копию','Download full backup'));
    backup.className='desk-backup';
    const picker=add('div');
    picker.className='desk-list';
    const alert=alerts[language]||alerts.en;
    const fork=add('button',alert[1]);
    fork.hidden=true;
    const restore=add('button',labels[4]);
    restore.hidden=true;
    const upload=add('input');
    upload.type='file';
    upload.accept='.nomad101,.json,application/json';
    upload.hidden=true;
    const message=add('p');
    message.setAttribute('role','status');
    panel.hidden=!!host;
    const include=add('label');
    const notes=add('input');
    notes.type='checkbox';
    include.append(notes,({ru:'Добавить личные записи, закладки и 3D-блоки в экспорт',en:'Include private writing, bookmarks and 3D blocks in export',es:'Incluir notas y fichas personales',id:'Sertakan catatan dan kartu pribadi'})[language]||'Include notes and personal cards');
    const visibility=()=>{include.hidden=!['nomad101.notes.v1','nomad101.personal.v1','nomad101.space.v1']
      .some(k=>{const data=JSON.parse(storage.getItem(k)||'[]');return data?.length||data?.marks?.length||data?.panels?.length||data?.blocks?.length;});};
    try{visibility();}catch{include.hidden=true;}
    trigger?.addEventListener('click',()=>{try{visibility();}catch{}});
    const storageUI=window.NomadStorageUI.mount({title,labels,save,load,include,backup,mode,hint,group,connect,open,write,detach,explanation,trigger});
    const ask=add('div');
    ask.className='desk-ask';
    const question=add('strong');
    const cancel=add('button',ui[3]),confirm=add('button',ui[1]);
    ask.append(question,cancel,confirm);
    let target;
    cancel.onclick=()=>{delete panel.dataset.confirm;target?.focus();};
    function rows(){
      picker.replaceChildren();
      let start;
      try{start=localStorage.getItem(startKey);}catch{}
      for(const [id,original] of names){
        let name=original;
        const row=add('div');
        const choose=add('button',name);
        choose.className='desk-name';
        choose.dataset.desk=id;
        choose.title=name;
        choose.setAttribute('aria-current',String(id===personal.id));
        choose.onclick=()=>{
          if(id!==personal.id){persist();visit(id);return;}
          const field=document.createElement('input');
          field.className='desk-title';
          field.type='text';
          field.maxLength=60;
          field.value=name;
          field.setAttribute('aria-label',name);
          field.enterKeyHint='done';
          field.onkeydown=e=>{
            e.stopPropagation();
            if(e.key==='Enter' && !e.isComposing){e.preventDefault();field.blur();choose.focus();}
          };
          field.onblur=()=>{
            editing=undefined;
            const next=field.value.trim();
            if(next && next!==name){
              try{
                localStorage.setItem(id?prefixFor(id)+'name':'nomad101.firstDesk.name',next);
                names.set(id,next);name=next;
                choose.title=choose.textContent=next;
              }catch{warning();}
            }
            field.replaceWith(choose);
          };
          editing=field;
          choose.replaceWith(field);
          field.focus();
          field.select();
        };
        const pin=icon('pin',ui[0]);
        pin.setAttribute('aria-pressed',String(id===start));
        pin.onclick=()=>{
          try{
            if(localStorage.getItem(startKey)===id)localStorage.removeItem(startKey);
            else localStorage.setItem(startKey,id);
            rows();
          }catch{warning();}
        };
        row.append(choose,pin);
        if(id){
          const remove=icon('remove',ui[1]);
          remove.dataset.id=id;
          remove.onclick=()=>{target=remove;question.textContent=name+' · '+ui[2];panel.dataset.confirm='';cancel.focus();};
          row.append(remove);
        }
        picker.append(row);
      }
      picker.inert=persistence.unavailable;
    }
    rows();
    const history=add('details');
    history.append(add('summary',ui[5]),add('small',ui[6]),restore);
    history.hidden=true;
    const trash=add('details');
    trash.hidden=!bin.length;
    trash.append(add('summary',ui[4]));
    for(const id of bin)addTrashed(id);
    function addTrashed(id){
      trash.hidden=false;
      const entry=add('button',localStorage.getItem(prefixFor(id)+'name'));
      trash.append(entry);
      entry.onclick=()=>{
        try{
          localStorage.removeItem(prefixFor(id)+'trashed');
          names.set(id,entry.textContent);rows();
          entry.remove();
          trash.hidden=!trash.querySelector('button');
        }catch{warning();}
      };
    }
    confirm.onclick=async()=>{
      const id=target?.dataset.id;
      if(!id || !names.has(id) || !persistence.writable)return;
      persist();
      if(!persistence.writable)return;
      const key=prefixFor(id)+'trashed';
      const discard=()=>{
        localStorage.setItem(key,'1');
        if(localStorage.getItem(startKey)===id)localStorage.removeItem(startKey);
        if(id===personal.id){
          if(!visit(''))localStorage.removeItem(key);
        }else{
          names.delete(id);
          delete panel.dataset.confirm;
          rows();
          addTrashed(id);
        }
      };
      try{
        if(id===personal.id)discard();
        else await navigator.locks.request('nomad101.desk:'+prefixFor(id),{ifAvailable:true},lock=>{
          if(lock)discard();else message.textContent=alert[0].split('.')[0]+'.';
        });
      }catch{try{localStorage.removeItem(key);}catch{}warning();}
    };
    const backups=historyStore(personal.id,ids);
    let previous,timer,active=false,latest;
    const update=text=>{previous=text;history.hidden=restore.hidden=!text || persistence.unavailable;};
    const warning=()=>{message.textContent=labels[6];};
    const historyWarning=()=>{if(!persistence.unavailable)message.textContent=alert[2];};
    const guard=event=>{event.preventDefault();event.returnValue=true;};
    persistence.onFailure(reason=>{
      if(reason!=='access')window.addEventListener('beforeunload',guard);
      message.textContent=reason==='conflict'?alert[0]:reason==='quota'?alert[3]:'';
      confirm.disabled=picker.inert=true;
      history.hidden=trash.hidden=true;
      load.disabled=restore.disabled=true;
      load.hidden=restore.hidden=true;
      fork.hidden=reason!=='conflict' && reason!=='quota';
      save.style.gridColumn=fork.style.gridColumn='1/-1';
      if(reason!=='access')document.getElementById('table-memory').textContent=message.textContent;
      queueMicrotask(()=>showFolder());
    });
    backups().then(update,historyWarning);
    const snapshot=(include=true)=>file.encode(captureScene(),storage,ids,include);
    // The original desk has no random id. Never reconnect its directory
    // to a fresh browser profile if localStorage was reset but IndexedDB survived.
    const localFolderKey='nomad101.firstDesk.folder.v1';
    const nextId=()=>Array.from(crypto.getRandomValues(new Uint8Array(12)),x=>x.toString(16).padStart(2,'0')).join('');
    let folderId=personal.id;
    if(!folderId){
      try{
        const value=localStorage.getItem(localFolderKey);
        if(valid(value))folderId='first-'+value;
      }catch{}
    }
    const api=window.NomadFolderStore;
    const supported=api.supported();
    let status='idle',folderName='',problem='',busy=false,lastScheduled;
    const folder=api.create({ids,capture:()=>snapshot(),onState:state=>{
      status=state.status;
      folderName=state.name;
      problem=state.error?.code;
      showFolder();
    }});
    function showFolder(){
      storageUI.render({bound:folder.active,supported,unavailable:persistence.unavailable,
        protectedDesk:protectedRestore(),status,folderName,problem,busy});
    }
    async function run(action){
      if(busy)return;
      busy=true;problem=undefined;showFolder();
      try{await action();}
      catch(error){if(error.name!=='AbortError')problem=error.code||'write';}
      finally{busy=false;showFolder();}
    }
    showFolder();
    connect.onclick=()=>run(async()=>{
      if(!persistence.writable)return warning();
      await folder.connect();
      if(!folderId){
        const token=nextId();
        localStorage.setItem(localFolderKey,token);
        folderId='first-'+token;
      }
      await folder.bind(folderId);
      persist();
    });
    open.onclick=()=>run(async()=>{
      if(!persistence.writable)return warning();
      const incoming=api.create({ids});
      const text=await incoming.open();
      await importCopy(text,false,incoming);
    });
    write.onclick=()=>run(async()=>{
      if(status==='permission')await folder.resume();
      persist();
      await folder.flush();
    });
    detach.onclick=()=>run(async()=>{
      if(status!=='permission'&&status!=='error'&&persistence.writable){
        persist();
        await folder.flush();
      }
      await folder.disconnect();
      lastScheduled=undefined;
    });
    const pendingGuard=event=>{
      if(folder.active && (status==='saving'||status==='pending'||timer))guard(event);
    };
    addEventListener('beforeunload',pendingGuard);
    function persist(){
      clearTimeout(timer);timer=undefined;
      if(!active || protectedRestore())return;
      commitScene(captureScene());
    }
    function commitScene(scene){
      if(!scene.pose || !Number.isFinite(scene.pose.zoom))return;
      const text=JSON.stringify(scene);
      if(text!==latest){
        storage.setItem(resumeKey,text);
        latest=text;
      }
      if(!persistence.writable)return;
      try{
        const data=file.encode(scene,storage,ids);
        backups(data).then(update,historyWarning);
        if(folder.active && data!==lastScheduled){
          lastScheduled=data;
          folder.schedule(data);
        }
      }
      catch {
        message.textContent=labels[5];
        if(folder.active){status='error';problem='invalid';showFolder();}
      }
    }
    function visit(id,branch=false){
      if(!branch && !persistence.writable){return false;}
      try{
        if(id)localStorage.setItem(lastDesk,id);
        else localStorage.removeItem(lastDesk);
      }catch{warning();return false;}
      const url=new URL(location.href);
      url.search='';
      url.hash='';
      if(id)url.searchParams.set('desk',id);
      else if(localStorage.getItem(startKey))url.searchParams.set('desk','first');
      if(branch)window.removeEventListener('beforeunload',guard);
      location.assign(url.href);
      return true;
    }

    function download(full){
      try {
        const blob=new Blob([full?snapshot():file.encode(file.portableScene(captureScene()),storage,ids,notes.checked)],{type:'application/json'});
        const a=document.createElement('a');
        a.href=URL.createObjectURL(blob);
        a.download='Nomad101-'+new Date().toISOString().slice(0,10)+'.nomad101.json';
        a.click();
        setTimeout(()=>URL.revokeObjectURL(a.href),30000);
      } catch {message.textContent=labels[5];}
    };
    save.onclick=()=>download(false);
    backup.onclick=()=>download(true);
    async function importCopy(text,branch=false,incoming){
      persist();
      if(!branch && !persistence.writable)return;
      const {scene,entries}=file.decode(text,ids);
      const id=nextId();
      const prefix=prefixFor(id);
      const added=[];
      try{
        const record={...entries,[resumeKey]:JSON.stringify(scene),name:labels[7]+' · '+new Date().toLocaleString()};
        for(const [key,value] of Object.entries(record)){
          if(localStorage.getItem(prefix+key)!==null)throw Error();
          localStorage.setItem(prefix+key,value);
          added.push(prefix+key);
        }
        if(incoming)await incoming.bind(id);
        if(!visit(id,branch))throw Error();
      } catch {
        if(incoming)await incoming.disconnect().catch(()=>{});
        for(const key of added){try{localStorage.removeItem(key);}catch{}}
        return warning();
      }
    }
    fork.onclick=async()=>{
      try{await importCopy(snapshot(),true);}catch{message.textContent=labels[5];}
    };
    restore.onclick=async()=>{
      try{await importCopy(previous);}catch{message.textContent=labels[5];}
    };
    load.onclick=()=>upload.click();
    upload.onchange=async()=>{
      const item=upload.files[0];
      upload.value='';
      if(!item)return;
      try{
        if(item.size>file.maxBytes)throw Error();
        await importCopy(await item.text());
      }catch{message.textContent=labels[5];}
    };
    let resume=blank;
    try {
      latest=storage.getItem(resumeKey);
      if(latest && latest.length<=file.maxBytes){
        const candidate=JSON.parse(latest);
        if(Array.isArray(candidate.journals) && candidate.journals.length<=ids.length)resume=candidate;
      }
    } catch {}
    // Explicit folds can update the original snapshot without copying temporary camera state.
    function closedJournal(id,folded,paperSizes){
      if(!protectedRestore() || !resume?.journals.some(item=>item.id===id))return;
      resume={...resume,journals:resume.journals.filter(item=>item.id!==id).concat(folded?[folded]:[])};
      if(paperSizes)resume.paperSizes=paperSizes;
      if(resume.active===id){
        delete resume.active;
        if(resume.view==='paper')resume.view='free';
      }
      commitScene(resume);
    }
    const schedule=()=>{
      if(!active || protectedRestore())return;
      clearTimeout(timer);
      timer=setTimeout(persist,550);
    };
    return {resume:protectedRestore()?{...resume,...safeResume}:resume,closedJournal,schedule,start(){
      active=true;
      if(folderId&&supported&&!protectedRestore()&&!persistence.unavailable)run(async()=>{
        if(await folder.restore(folderId))schedule();
      });
      addEventListener('pagehide',persist,true);
      // Station commits and closing a journal can change only storage, not the route.
      const personalEdits=new Map(['nomad101.notes.v1','nomad101.personal.v1','nomad101.space.v1']
        .map(key=>[key,storage.getItem(key)]));
      persistence.observe(key=>{
        if(persistence.reason==='access' && personalEdits.has(key) && storage.getItem(key)!==personalEdits.get(key)){
          window.addEventListener('beforeunload',guard);
          trigger?.toggleAttribute('data-desk-alert',true);
          trigger?.setAttribute('aria-label',labels[0]+' · '+hint.textContent);
        }
        if(file.keys.includes(key))schedule();
      });
      document.addEventListener('visibilitychange',()=>{
        if(!document.hidden)return;
        persist();
        if(folder.active&&status==='pending')folder.flush().catch(()=>{});
      });
      document.getElementById('table-settings').addEventListener('close',schedule);
      schedule();
    }};
  }
  return {mount,current};
})();

;
'use strict';

window.createDeskContacts = function ({
  cards, cardRest, cardDepth, surfacePoint, clamp, motion, packageLabel, mapSurface,
  periodicFootprints, periodicSupports, bookSupports, paperFootprints,
  animateBodies, touchesBookMotion, hasOpenJournal, desk,
}) {
  let restCache;
  let supportRows = [];
  let terrainRevision;
  const terrainPatches=new Map();

  function reliefFor(body) {
    if(!desk.terrainRevision?.length || !desk.terrainSupports)return [];
    if(terrainRevision!==desk.terrainRevision){
      terrainRevision=desk.terrainRevision;terrainPatches.clear();restCache=undefined;
    }
    // The whole rotated footprint stays within these bounds even while a
    // card tilts. Quantize the query to reuse the patch during short moves.
    const radius=Math.hypot(body.halfX??95,body.halfY??152,cardDepth);
    const x=Math.floor((body.x-radius)/40)*40,y=Math.floor((body.y-radius)/40)*40;
    const width=Math.ceil((body.x+radius)/40)*40-x,height=Math.ceil((body.y+radius)/40)*40-y;
    const key=[x,y,width,height].join(',');
    if(!terrainPatches.has(key)){
      if(terrainPatches.size>=128)terrainPatches.delete(terrainPatches.keys().next().value);
      terrainPatches.set(key,desk.terrainSupports({x,y,width,height}));
    }
    return terrainPatches.get(key);
  }

  function tableSurfaces(sheets) {
    return [...(desk.woodRect ? [desk.woodRect] : []), packageLabel, mapSurface(), ...periodicFootprints(), ...bookSupports(), ...(desk.spacePanels??[]), ...sheets];
  }

  function supportsCard(surface, card) {
    if (surface.personalId) return surface.cardOrder < card.z;
    const pose = surface.beneath?.[card.id];
    // Sliding changes the contact patch, only extraction changes layer order.
    return !pose || pose[2] !== card.z;
  }

  function paperSupport(surface) {
    return { ...cardRest.rectangle(surface), beneath:surface.beneath };
  }

  function settleStack(entries, terrain, landing, lowerCards) {
    // Reused support arrays are immutable. A changed prefix creates new
    // arrays even when a card returns to its previous location.
    const notes=desk.noteLoads?.() ?? [];
    const hasPersonal=notes.some(note=>note.personalId);
    const source=hasPersonal ? entries : entries.filter(entry=>entry.bearing || lowerCards.has(entry.card));
    const key = JSON.stringify([terrain, landing, notes, source.map(({ card, bearing, fixedPose, held, tossing }) =>
      [card.x, card.y, card.angle, card.z, bearing, fixedPose, hasPersonal && held, hasPersonal && tossing])]);
    if (restCache?.key !== key || restCache.revision!==desk.terrainRevision || source.some(({card,below},i) =>
        card !== restCache.rows[i].card || below !== restCache.rows[i].below)) {
      const surfaces=terrain.map(paperSupport);
      const loads=[];
      // Conservative bounds keep distant notes out of the iterative balance
      // solver. Use the real projected contact polygon for the final reaction.
      function nearby(body,allowed) {
        const radius=Math.hypot(body.halfX,body.halfY)+Math.hypot(95,152,cardDepth);
        return source.filter(({card,bearing})=>bearing && allowed(card) &&
          (card.x-body.x)**2+(card.y-body.y)**2<=radius*radius).map(entry=>entry.card);
      }
      function addSheet(body, previous, index) {
        const cardsBelow=nearby(body,card=>!previous || !supportsCard({beneath:previous},card));
        if (!cardsBelow.length) return;
        // Only lower terrain can absorb part of this sheet's weight.
        const bases=surfaces.filter((surface,i)=>index===undefined ||
          (!terrain[i].leafBody || terrain[i].elevation<terrain[index].elevation));
        const mass=window.NomadContactCore.materials.mass('sheet',2*body.halfX,2*body.halfY);
        const inclined=desk.woodRect && cardRest.overlapRise(cardRest.underside(body,
          {elevation:body.depth,tiltX:0,tiltY:0},body.depth),surfaces[0])!==undefined;
        loads.push({body,mass,cardsBelow,bases:[...bases,...reliefFor(body)],inclined});
      }
      terrain.forEach((s,index)=>{
        if(s.leafBody && s.beneath)
          addSheet({x:s.x+s.width/2,y:s.y+s.height/2,halfX:s.width/2,halfY:s.height/2,
            angle:0,depth:s.depth},s.beneath,index);
      });
      if(landing) addSheet(landing.body,landing.previous);
      for(const note of notes) {
        if (note.personalId) continue;
        const cardsBelow=nearby(note,card=>card.z<=note.cardOrder);
        if(!cardsBelow.length) continue;
        const mass=window.NomadContactCore.materials.mass('note',2*note.halfX,2*note.halfY);
        loads.push({body:{...note,depth:note.depth??.45},mass,cardsBelow,bases:[...surfaces,...reliefFor(note)]});
      }
      // A personal item sits above the ordinary card whose order it records
      // and below all newer ordinary cards. Array order breaks personal ties.
      const personal=notes.filter(note=>note.personalId)
        .map(card=>({card,depth:card.depth,flat:true,bearing:true,below:[]}));
      const ordered=personal.length ? [...source] : source;
      personal.sort((a,b)=>a.card.cardOrder-b.card.cardOrder);
      for(const item of personal){
        const above=ordered.findIndex(({card})=>card.z>item.card.cardOrder);
        ordered.splice(above<0?ordered.length:above,0,item);
      }
      if (personal.length) {
        const flat={elevation:0,tiltX:0,tiltY:0};
        const faces=new Map(ordered.map(({card})=>[card,cardRest.face(card,flat)]));
        ordered.forEach((entry,i)=>{
          const {card,flat,below}=entry;
          const mixed=ordered.slice(0,i).filter(other=>other.bearing && (flat||other.flat) &&
            cardRest.overlapRise(faces.get(card),faces.get(other.card))!==undefined);
          ordered[i]={...entry,below:[...below,...mixed.map(other=>other.card)]};
        });
      }
      const relief=new Map(source.map(({card})=>[card,reliefFor(card)]));
      restCache = {key, revision:desk.terrainRevision, rows:source,
        ordered,result:cardRest.stack(ordered, surfaces, supportsCard,loads, card=>relief.get(card)??[])};
    }
    return {result:restCache.result,ordered:hasPersonal ? restCache.ordered : entries};
  }

  function restBlend(elapsed) {
    // Keep part of the descent visible even when an expensive frame arrives late.
    return -Math.expm1(-clamp(elapsed, 0, 32) / 53);
  }

  function easeRest(card, rest, supports, depth, now, atTarget) {
    const previous = card.visualRest;
    let { tiltX, tiltY } = rest;
    const blend = restBlend(now - (previous?.now ?? now));
    if (!motion.matches && previous && Math.abs(previous.tiltX - tiltX) + Math.abs(previous.tiltY - tiltY) >= .055) {
      tiltX = previous.tiltX + (tiltX - previous.tiltX) * blend;
      tiltY = previous.tiltY + (tiltY - previous.tiltY) * blend;
      animateBodies();
    }
    // The stack solver already evaluated the minimum for these exact
    // inclinations and supports. Recompute for any animated support.
    const minimum = atTarget && tiltX === rest.tiltX && tiltY === rest.tiltY
      ? rest.elevation : cardRest.minimum(card, supports, depth, tiltX, tiltY);
    const movingBook = desk.collectionBook.snapshot.animating && touchesBookMotion(card)
      || desk.bookSlide?.moves.some(move => move.card === card) || desk.bookDrag?.riders.has(card);
    const settling = !motion.matches && (previous?.settling || movingBook) && previous?.elevation - minimum > .05;
    const elevation = settling ? previous.elevation + (minimum - previous.elevation) * blend : minimum;
    if (settling) animateBodies();
    const pose = { tiltX, tiltY, elevation };
    card.visualRest = { ...pose, now, settling };
    return pose;
  }

  function heldPose(drag) {
    return { elevation: drag.elevation, tiltX: drag.card.tiltX, tiltY: drag.card.tiltY };
  }

  function coveringPull(drag, face) {
    if (drag.raised || (!drag.coverPoses.size && !drag.coverSheets?.length)) return false;
    face ??= cardRest.face(drag.card, heldPose(drag));
    if (drag.coverSheets?.some(sheet => cardRest.overlapRise(sheet, face) !== undefined)) return true;
    for (const [upper, pose] of drag.coverPoses) {
      if (cardRest.overlapRise(cardRest.underside(upper, pose, cardDepth), face) !== undefined) return true;
    }
    return false;
  }

  function coverResponse(card, original, lowerFaces, now, visual) {
    const base = cardRest.underside(card, original, cardDepth);
    const lift = Math.max(0, ...lowerFaces.map(face => cardRest.overlapRise(base, face) ?? 0));
    const minimum = original.elevation + lift;
    const previous = card.visualRest;
    if (!visual || motion.matches || !previous || previous.elevation - minimum <= .05) return { ...original, elevation: minimum };
    const blend = restBlend(now - previous.now);
    animateBodies();
    return { ...original, elevation: previous.elevation + (minimum - previous.elevation) * blend };
  }

  function arrangeBoards(order, now, visual = true, exceptLeaf, restSheets, landing) {
    const beneath = new Map();
    const covered = new Set();
    const lowerCards = new Set();
    // A leaf stores a settled height. Never feed a transient landing back into it.
    const sheets = restSheets ?? paperFootprints().filter(sheet => !exceptLeaf || sheet.growthOwner !== exceptLeaf);
    const terrain = tableSurfaces(sheets);
    const periodicContact = periodicSupports();
    const surfaces = terrain.map(paperSupport);
    const dragging = desk.gesture?.mode === 'card' ? desk.gesture.card : undefined;
    const airborne = desk.gesture?.mode === 'card' && desk.gesture.raised ? desk.gesture.card : undefined;
    const heldFace = dragging && order.includes(dragging) && !desk.gesture.raised && cardRest.face(dragging, heldPose(desk.gesture));
    const shielding = heldFace && coveringPull(desk.gesture, heldFace);
    if (!restSheets) for (const card of order) {
      const caught = desk.gesture?.mode === 'pending' && desk.gesture.card === card && desk.gesture.caughtThrow;
      if (card.landing && card !== dragging && (motion.matches || !caught && now - card.landing.start >= 240)) card.landing = undefined;
    }
    const canBear = card => card !== airborne && card !== desk.throwFlight?.card && (Boolean(restSheets) || !card.landing || card.landing.supporting);
    // Only bearing cards enter the ordered prefix. Moving a raised card
    // cannot change the supports of its stationary neighbours.
    let prefixValid = true;
    const nextRows = [];
    for (const card of order) {
      const bearing = canBear(card);
      const row = supportRows[nextRows.length];
      const reuse = bearing && prefixValid && row?.card === card &&
        row.x === card.x && row.y === card.y && row.angle === card.angle;
      const supporters = reuse ? row.below : nextRows
        .filter(other => window.NomadTablePhysics.overlaps(card, other.card))
        .map(other => other.card);
      beneath.set(card, supporters);
      for (const other of supporters) lowerCards.add(other);
      if (bearing) {
        if (!reuse) prefixValid = false;
        nextRows.push(reuse ? row : {card, x:card.x, y:card.y, angle:card.angle, below:supporters});
        for (const other of supporters) covered.add(other);
      }
    }
    supportRows = nextRows;
    const entries = order.map(card => {
      const held = card === dragging;
      const tossing = desk.throwFlight?.card === card;
      return { card, depth: cardDepth, below: beneath.get(card), held, tossing,
        fixedPose: shielding ? desk.gesture.coverPoses.get(card) : undefined,
        bearing: canBear(card) && (!held || shielding) };
    });
    const {result:targets,ordered}=settleStack(entries, terrain, landing, lowerCards);
    const arrangement = new Map();
    const personal = new Map();
    arrangement.personal = personal;
    const coveredByPersonal = new Set();
    const raisedCovers = [];
    const atRest = new Set();
    for (const {card,below,flat,bearing} of ordered) {
      if (!flat || !bearing) continue;
      for (const base of below) coveredByPersonal.add(base);
    }
    for (const { card, depth, held, tossing, below, fixedPose, flat } of ordered) {
      const target = targets.get(card);
      const settled = target && below.every(other => atRest.has(other));
      const supports = settled ? target.supports : [
        ...surfaces.filter(surface => supportsCard(surface,card)),
        ...(flat ? [] : reliefFor(card)),
        ...below.map(other => (arrangement.get(other)??personal.get(other)).surface),
      ];
      if (flat) {
        const elevation=settled ? target.pose.elevation : cardRest.minimum(card,supports,depth,0,0);
        const surface={...cardRest.face(card,{elevation,tiltX:0,tiltY:0}),cardOrder:card.cardOrder,personalId:card.personalId};
        personal.set(card,{elevation,surface});
        if (settled) atRest.add(card);
        continue;
      }
      const rest = target && (settled || !below.some(base=>base.personalId))
        ? target.pose : cardRest.rest(card, supports, depth);
      const periodicPaper = periodicContact.some(rect => window.NomadTableContact.overlaps(card,rect));
      const nearbySheets = sheets.filter(sheet => window.NomadTablePhysics.overlapsRect(card,sheet));
      // The DOM face has no GPU depth test. Leave covered cards to their meshes.
      const beneathLeaf = coveredByPersonal.has(card) || nearbySheets.some(sheet=>!supportsCard(sheet,card));
      const papers = !beneathLeaf && (periodicPaper || nearbySheets.length>0);
      let pose = rest;
      if (!restSheets && card.landing && !held) {
        const caught = desk.gesture?.mode === 'pending' && desk.gesture.card === card && desk.gesture.caughtThrow;
        const t = caught ? 0 : clamp((now - card.landing.start) / 240, 0, 1);
        const remaining = 1 - t * t;
        const tiltX = rest.tiltX + (card.landing.tiltX - rest.tiltX) * remaining;
        const tiltY = rest.tiltY + (card.landing.tiltY - rest.tiltY) * remaining;
        const elevation = rest.elevation + (card.landing.elevation - rest.elevation) * remaining;
        pose = { tiltX, tiltY, elevation: caught ? elevation : Math.max(elevation, cardRest.minimum(card, supports, depth, tiltX, tiltY)) };
        if (!caught) animateBodies();
      }
      if (tossing) {
        const elevation = desk.throwFlight.simulation.body.bottom + depth;
        const tiltGain = clamp((elevation - rest.elevation) / 21, 0, 1);
        pose = { elevation, tiltX: card.tiltX * tiltGain, tiltY: card.tiltY * tiltGain };
      }
      if (held) pose = heldPose(desk.gesture);
      if (fixedPose) pose = coverResponse(card, fixedPose, [heldFace, ...raisedCovers], now, visual);
      if (visual) {
        if (fixedPose) card.visualRest = { ...pose, now, settling: true };
        else if (!held && !tossing && !card.landing) pose = easeRest(card, rest, supports, depth, now, settled);
        else card.visualRest = { ...pose, now };
      }
      if (target && pose.elevation === rest.elevation &&
          pose.tiltX === rest.tiltX && pose.tiltY === rest.tiltY) atRest.add(card);
      const surface = cardRest.face(card, pose);
      if (fixedPose && pose.elevation > fixedPose.elevation) raisedCovers.push(surface);
      arrangement.set(card, { ...pose, depth, restingTop: rest.elevation, top: pose.elevation,
        surface, onPaper: papers, periodicPaper,
        settling: Boolean(card.visualRest?.settling) || Math.abs(rest.tiltX-pose.tiltX) + Math.abs(rest.tiltY-pose.tiltY) >= .055,
        covered: covered.has(card)||coveredByPersonal.has(card), landing: Boolean(card.landing) });
    }
    const peek = order.find(card => card.id === desk.stack?.current);
    if (peek && desk.gesture?.mode !== 'card') {
      const slot = arrangement.get(peek);
      const upper = order.filter(card => card !== peek && window.NomadTablePhysics.overlaps(peek, card));
      slot.top = Math.max(slot.top, ...upper.map(card => arrangement.get(card).top)) + 6;
    }
    return arrangement;
  }

  function contactSurface(rect, id, kind = 'paper') {
    return { id, kind, x: rect.x + rect.width / 2, y: rect.y + rect.height / 2, halfX: rect.width / 2,
      halfY: rect.height / 2, angle:rect.angle, bottom: rect.bottom ?? .10,
      top: rect.elevation + Math.max(0, (rect.slopeX ?? 0) * rect.width) + Math.max(0, (rect.slopeY ?? 0) * rect.height)
        + (rect.clearance ?? .10) };
  }

  function contactSolids(movingCard, now, exceptLeaf, movingTool) {
    const order = cards.filter(card => card !== movingCard && !card.bookPull && !(desk.gesture?.mode === 'card' && desk.gesture.card === card))
      .sort((a, b) => a.z - b.z);
    const arrangement = arrangeBoards(order, now, false, exceptLeaf);
    const sheets=paperFootprints().filter(sheet=>!exceptLeaf || sheet.growthOwner!==exceptLeaf);
    const solids=sheets.map((sheet,index)=>({
      mass:window.NomadContactCore.materials.mass('sheet',sheet.width,sheet.height),
      material:'sheet', ...contactSurface(sheet,sheet.growthOwner ?? `paper-${index}`),leafBody:sheet.leafBody,beneath:sheet.beneath,
      ...(sheet.leafBody && {face:cardRest.rectangle(sheet), underside:cardRest.rectangle({...sheet,elevation:sheet.bottom,clearance:0})}),
    }));
    for(const [body,{elevation,surface}] of arrangement.personal){
      solids.push({id:body.personalId,x:body.x,y:body.y,angle:body.angle,halfX:body.halfX,halfY:body.halfY,
        bottom:elevation-body.depth,top:surface.heightAt(body),kind:'paper',material:body.kind==='card'?'card':'sheet',
        mass:window.NomadContactCore.materials.mass(body.kind==='card'?'card':'sheet',body.halfX*2,body.halfY*2),
        personalId:body.personalId,cardOrder:body.cardOrder});
    }
    const solidLeaves=solids.filter(solid=>solid.leafBody);
    solids.push(contactSurface(packageLabel, 'nameplate'), {...contactSurface(mapSurface(), 'map'), material:'map', walkable:true}, ...periodicSupports());
    solids.push(...bookSupports().map(surface => ({...contactSurface(surface, `collection-book-${surface.id}`, 'block'),material:'leather'})));
    if (desk.woodRect) solids.push({...contactSurface(desk.woodRect, 'wood', 'block'),material:'wood'});
    for(const [i,rect] of (desk.spacePanels??[]).entries())
      solids.push({...contactSurface(rect,'wood-extra-'+i,'block'),material:'wood'});
    for (const solid of desk.toolSolids ?? []) if (solid.tool!==movingTool) solids.push(solid);
    const cardSolids = [];
    for (const card of order) {
      const { depth, top, tiltX, tiltY, surface } = arrangement.get(card);
      // Flights use a flat collision envelope. The landing pose uses the actual paper faces.
      const bottom = Math.min(...[[-95, -152], [95, -152], [95, 152], [-95, 152]].map(([x, y]) =>
        surfacePoint({ ...card, elevation: top, tiltX, tiltY }, { x, y, z: -depth }).z));
      const solid = { id: card.id, x: card.x, y: card.y, angle: card.angle, bottom,
        material:'card', mass:window.NomadContactCore.materials.mass('card'),
        top: Math.max(...surface.points.map(surface.heightAt)), kind: 'paper',
        ...(solidLeaves.length && {face:surface, underside:cardRest.underside(card,{elevation:top,tiltX,tiltY},depth)}),
      };
      solid.under = solids.filter(support => supportsCard(support,card) && touchesSolid(solid,support));
      solids.push(solid);
      cardSolids.push({card, solid});
    }
    const floor=window.NomadTableContact.floor;
    for(const sheet of solidLeaves){
      sheet.under=solids.filter(solid=>solid!==sheet && touchesSolid(sheet,solid));
      sheet.onFloor=Math.abs(sheet.bottom-floor)<=.12;
    }
    const graph=window.NomadContactCore.support.graph(solids, solid=>solid.under ?? []);
    for (const solid of solids) if (solid.under) solid.under=graph.under.get(solid);
    const unladen=solid=>!graph.above.get(solid).length;
    for(const sheet of solidLeaves){
      sheet.movable=sheet.leafBody.movable && (sheet.onFloor || sheet.under.length>0) && unladen(sheet);
    }
    for (const {card, solid} of cardSolids) {
      // A leaf or map instrument can push cards lying directly on the table.
      solid.onFloor=Boolean((exceptLeaf || movingTool) && Math.abs(solid.bottom-floor)<=.12);
      solid.movable = Boolean(!hasOpenJournal(card.id) && !(card.id === desk.salt?.id && desk.salt.state?.mode === 'pinned')
        && (solid.onFloor || solid.under.length) && unladen(solid));
    }
    return solids;
  }

  function touchesSolid(body,support) {
    if ((body.leafBody || support.leafBody) && body.underside && support.face) {
      const rise=cardRest.overlapRise(body.underside,support.face);
      return rise!==undefined && Math.abs(rise)<=.12;
    }
    return Math.abs(body.bottom-support.top)<=.12 && window.NomadTableContact.overlaps(body,support);
  }

  // Remember the contacts BEFORE a base is pulled out. The new scene alone
  // cannot tell which upper leaves have just lost a support.
  let leafStack;
  function refreshLeafStack() {
    const read = () => paperFootprints().filter(s => s.leafBody);
    let sheets = read();
    const old = leafStack;
    let updated = false;
    if (old) {
      const current = new Map(sheets.map(s => [s.leafBody,s]));
      const changed = new Set(old.order.filter(s => {
        const next = current.get(s.leafBody);
        return !next || s.x!==next.x || s.y!==next.y || s.elevation!==next.elevation ||
          s.width!==next.width || s.height!==next.height ||
          s.slopeX!==next.slopeX || s.slopeY!==next.slopeY;
      }));
      if (!changed.size && sheets.length===old.order.length) return false;
      old.propagate(changed, sheet => {
        const next = current.get(sheet.leafBody);
        // A moved leaf has its own new landing, including on a different stack.
        if (!next || next.x!==sheet.x || next.y!==sheet.y) return false;
        const settled = next.leafBody.refreshSupport(true,false);
        updated ||= settled;
        return settled;
      });
      if (updated) sheets = read();
    }
    leafStack = undefined;
    if (sheets.length<2) return updated;
    const faces = new Map(sheets.map(s=>[s,cardRest.rectangle(s)]));
    leafStack = window.NomadContactCore.support.graph(sheets, sheet => {
      const bottom = cardRest.rectangle({...sheet,elevation:sheet.bottom,clearance:0});
      return sheets.filter(base => base!==sheet && base.elevation<sheet.elevation &&
        Math.abs(cardRest.overlapRise(bottom,faces.get(base)))<=.12);
    });
    return updated;
  }

  function nudgeBody(id,next,solids,pushed) {
    const solid=solids.find(item=>item.id===id);
    if (!solid) return;
    if (solid.tool) {
      solid.tool.nudge(next);
      pushed.add(solid.tool.settle);
    } else if (solid.leafBody) {
      solid.leafBody.nudge(next);
      pushed.add(solid.leafBody.landAfterNudge);
    } else {
      const card=cards.find(item=>item.id===id);
      if (!card) return;
      Object.assign(card,{x:next.x,y:next.y});
    }
    Object.assign(solid,{x:next.x,y:next.y});
  }

  function invalidateRest() { restCache = undefined; }

  return { tableSurfaces, supportsCard, heldPose, coveringPull, arrangeBoards,
    contactSurface, contactSolids, nudgeBody, invalidateRest, refreshLeafStack };
};

;
'use strict';

window.createDeskPrints = function ({
  byId, catalogueRoot, displayTitle, secondaryName, locale, labelFor, printedNames,
  seen, $, nodes, readyMeshes, cards, viewport, drawCards, desk,
}) {
  const flatPrints = new WeakMap();
  // The WebGL queue owns every pending face, even when it is off screen.
  // Generate a DOM print only when that card's renderer actually failed.
  const failedFaces = new Set();
  function printFailed(id) {
    if (readyMeshes.has(id) || !nodes.has(id)) return;
    failedFaces.add(id);
    scheduleFlatPrints();
  }
  const fullArtwork = new Map();
  const requestedArtwork = new Set();
  const retryArtworkAfter = new Map();
  let artworkTimer;
  let artworkInFlight = 0;
  let flatPrintFrame = 0;
  let flatPrintInFlight = 0;
  let flatZoom;
  let flatZoomSettlesAt = 0;
  let flatZoomTimer;

  function flatScale(zoom) {
    return zoom <= .2 ? .125 : zoom <= .4 ? .25 : zoom >= 1.2 ? 1 : .5;
  }

  function thumb(id) { if (byId.get(id)?.thumbnail) return artworkUrl(byId.get(id).thumbnail); return `../../assets/thumbs/${id}.jpg`; }

  const artworkUrls = new Map();
  function artworkUrl(path) {
    if (!artworkUrls.has(path)) artworkUrls.set(path,new URL(path,catalogueRoot).href);
    return artworkUrls.get(path);
  }

  function cardPrintData(id) {
    const article = byId.get(id);
    // The first-step article embeds its full-size URL even in the compact
    // catalogue. Start with the same small print as the dock and promote
    // only after the full JPEG decodes, just like split catalogue entries.
    const preview = article.thumbnail && thumb(id);
    const full = article.images?.[0] && artworkUrl(article.images[0]);
    const illustration = fullArtwork.get(id) || preview || full || thumb(id);
    return {
      title:displayTitle(article), latin:secondaryName(article), category:article.type,
      categoryLabel:article.atomicNumber ? window.NomadArticleLanguage.ui('elementSheet') :
        article.translations?.[locale.current().primary]?.start || article.start || labelFor(article.type),
      nameLines:printedNames.get(id).map(({name}) => name),
      illustration,
      alternateArtwork:preview && full && full !== preview ? (illustration === preview ? full : preview) : undefined,
      level:['learned', 'verified'].includes(seen[id]) ? 1 : 0,
    };
  }

  function presentCardPrint(node, canvas, source) {
    const face = $('.board-card-face', node);
    const previous = face.querySelector('canvas');
    if (previous === (canvas ?? null)) return;
    previous?.remove();
    if (!canvas) {
      delete node.dataset.cardPrint;
      return;
    }
    canvas.setAttribute('aria-hidden', 'true');
    face.append(canvas);
    node.dataset.cardPrint = source;
  }

  function syncMeshPrint(id) {
    failedFaces.delete(id);
    const node = nodes.get(id);
    const canvas = desk.tableRenderer?.cardPrint(id);
    if (!node || !canvas || !readyMeshes.has(id)) return;
    const transferring = node.hasAttribute('data-pocket-transfer');
    if (!transferring || node.dataset.cardPrint !== 'pocket') {
      presentCardPrint(node, !transferring && node.classList.contains('is-on-paper') ? canvas : undefined, 'mesh');
    }
    flatPrints.delete(node);
  }

  function scheduleFlatPrints() {
    if (flatPrintFrame || !window.NomadCardPrint || document.documentElement.dataset.tableStartup === 'pending') return;
    if (desk.tableRenderer && !failedFaces.size) return;
    flatPrintFrame = requestAnimationFrame(refreshFlatPrints);
  }

  function refreshFlatPrints() {
    flatPrintFrame = 0;
    const zoom = desk.camera.pose.zoom;
    const now = performance.now();
    if (flatZoom !== zoom) {
      if (flatZoom !== undefined) flatZoomSettlesAt = now + 220;
      flatZoom = zoom;
    }
    clearTimeout(flatZoomTimer);
    // A 190px card at 20% needs 114 physical pixels at DPR 3.
    const targetScale = flatScale(zoom);
    const settling = now < flatZoomSettlesAt;
    let deferred = false;
    const pending = [];
    for (const {id,bookPull,bookGrow} of cards) {
      if (desk.tableRenderer && (!failedFaces.has(id) || readyMeshes.has(id))) continue;
      const node = nodes.get(id);
      if ((bookPull || bookGrow) && node.dataset.cardPrint === 'pocket') continue;
      const rect = node.getBoundingClientRect();
      const visible = rect.right > 0 && rect.bottom > 0 && rect.left < viewport.clientWidth && rect.top < viewport.clientHeight;
      if (!visible) {
        flatPrints.delete(node);
        presentCardPrint(node, undefined);
        continue;
      }
      const previous = flatPrints.get(node);
      const interimScale = previous?.scale ?? .5;
      const delayUpgrade = settling && targetScale > interimScale;
      deferred ||= delayUpgrade;
      if (delayUpgrade && previous) continue;
      const printScale = delayUpgrade ? interimScale : targetScale;
      const data = cardPrintData(id);
      const key = [data.illustration, data.level, printScale].join('|');
      if (previous?.key !== key) pending.push({id,node,data,key,scale:printScale});
    }
    if (deferred) flatZoomTimer = setTimeout(scheduleFlatPrints, Math.ceil(flatZoomSettlesAt - now));
    pending.sort((a,b) => Number(b.id === desk.selected?.id) - Number(a.id === desk.selected?.id));
    for (const job of pending.slice(0,Math.max(0,2 - flatPrintInFlight))) {
      const {id,node,data,scale:printScale} = job;
      flatPrints.set(node, job);
      flatPrintInFlight++;
      window.NomadCardPrint.render({...data, printScale, strongPrint:true}).then(canvas => {
        if (flatPrints.get(node) !== job) return;
        if (nodes.get(id) === node && !node.hasAttribute('data-pocket-transfer')
          && flatScale(desk.camera.pose.zoom) === targetScale
          && !(desk.tableRenderer && readyMeshes.has(id))) {
          presentCardPrint(node, canvas, 'flat');
        } else {
          flatPrints.delete(node);
        }
      }).catch(() => {
        // The name in the neutral paper frame remains readable if painting fails.
      }).finally(() => {
        flatPrintInFlight--;
        scheduleFlatPrints();
      });
    }
  }

  function scheduleArtwork() {
    clearTimeout(artworkTimer);
    if (desk.camera.pose.zoom < 1 || !window.NomadExpeditionArticle) return;
    artworkTimer = setTimeout(promoteVisibleArtwork, 200);
  }

  function promoteVisibleArtwork() {
    if (desk.camera.pose.zoom < 1 || artworkInFlight >= 2) return;
    const viewportRect = viewport.getBoundingClientRect();
    const centerX = (viewportRect.left + viewportRect.right) / 2;
    const centerY = (viewportRect.top + viewportRect.bottom) / 2;
    const now = performance.now();
    const visible = [];
    for (const {id} of cards) {
      if (requestedArtwork.has(id) || (retryArtworkAfter.get(id) ?? 0) > now) continue;
      const rect = nodes.get(id).getBoundingClientRect();
      if (rect.right <= viewportRect.left || rect.left >= viewportRect.right ||
          rect.bottom <= viewportRect.top || rect.top >= viewportRect.bottom) continue;
      visible.push({id, distance: Math.hypot((rect.left + rect.right) / 2 - centerX, (rect.top + rect.bottom) / 2 - centerY)});
    }
    visible.sort((a, b) => a.distance - b.distance);
    for (const {id} of visible.slice(0, 2 - artworkInFlight)) {
      requestedArtwork.add(id);
      artworkInFlight++;
      window.NomadExpeditionArticle.load(id).then(async article => {
        if (!article.images?.[0]) return;
        const url = new URL(article.images[0], catalogueRoot).href;
        if (url === new URL(thumb(id), location.href).href) return;
        const image = new Image();
        image.src = url;
        await image.decode();
        if (!nodes.has(id)) return;
        fullArtwork.set(id, url);
        drawCards();
      }).catch(() => {
        requestedArtwork.delete(id);
        retryArtworkAfter.set(id, performance.now() + 3000);
      }).finally(() => {
        artworkInFlight--;
        scheduleArtwork();
      });
    }
  }
  return { thumb, cardPrintData, presentCardPrint, syncMeshPrint, scheduleFlatPrints, scheduleArtwork,
    printFailed, resetFailedPrints:()=>failedFaces.clear() };
};

;
'use strict';

window.createDeskCameraControls = function ({
  $, clamp, t, icon, notice, viewport, paperLayer, compactGrid, toolbox, catalog, motion, pointers, setView, desk,
}) {
  const { minZoom, maxZoom, pitchStart, orbitRoll, wrap, tiltLimit } = window.NomadTableCamera;
  const mac = /^Mac/.test(window.navigator?.platform);
  const windows = /^Win/.test(window.navigator?.platform);
  function dragMode(event) {
    if (windows && event.button === 1) return 'mouse-pan';
    if (windows && event.button === 2 && !event.shiftKey) return 'orbit';
    if (event.button === 2) return mac ? (event.shiftKey ? 'mouse-pan' : 'orbit')
      : (event.shiftKey ? 'mouse-roll' : 'mouse-pan');
    return mac && event.button === 0 && event.altKey ? 'mouse-roll' : 'orbit';
  }
  const zoomSpan = Math.log(maxZoom / minZoom);
  const zoomRange = $('#table-zoom');
  const zoomLabel = $('#zoom-percent');
  const zoomMarks = $('.zoom-marks');
  const zoomTrack = $('.zoom-track');
  const zoomIn = $('[data-zoom-step="in"]');
  const zoomOut = $('[data-zoom-step="out"]');
  const zoomRuler = $('.zoom-ruler');
  const zoomHandle = $('.zoom-handle');
  const cameraMode = $('[data-camera-mode]');
  const fullscreenButton = $('[data-fullscreen]');
  let flatView = false;
  let reflectionX = 26;
  let reflectionY = 28;
  let targetReflectionX = reflectionX;
  let targetReflectionY = reflectionY;
  let reflectionFrame = 0;
  let reflectionTime = 0;
  let reflectionIdle = 0;
  let previousZoom;

  function paintZoom(zoom) {
    if (zoom !== previousZoom) {
      previousZoom = zoom;
      const text = `${Math.round(zoom * 100)}%`;
      const fraction = clamp(Math.log(zoom / minZoom) / zoomSpan, 0, 1);
      zoomLabel.value = text;
      zoomRange.value = Math.round(1000 * fraction);
      zoomRange.setAttribute('aria-valuetext', text);
      zoomTrack.style.setProperty('--zoom-thumb', `${(1 - fraction) * 100}%`);
      paperLayer.style.setProperty('--growth-hit',`${clamp(48/zoom,44,compactGrid.enabled?190:160)}px`);
      zoomIn.disabled = fraction >= 1 - 1e-8;
      zoomOut.disabled = fraction <= 1e-8;
    }
  }

  function setupZoomRuler() {
    const tip = t('table.autoPitch', {number: Math.round(pitchStart * 100)});
    $('#zoom-pitch-label').textContent = tip;
    for (const value of [maxZoom, 1.3, pitchStart, .24, minZoom]) {
      const tick = document.createElement('span');
      tick.style.top = `${100 * Math.log(maxZoom / value) / zoomSpan}%`;
      tick.classList.toggle('zoom-pitch-mark', value === pitchStart);
      zoomMarks.append(tick);
    }
  }

  function zoomCentered(zoom) {
    const center = { x: viewport.clientWidth / 2, y: viewport.clientHeight / 2 };
    desk.camera.stop();
    desk.camera.set(desk.camera.anchored(desk.camera.toWorld(center), center, zoom));
    if (!desk.openPaper && desk.view !== 'salt') setView('free');
  }

  function setupFullscreen() {
    const root = document.documentElement;
    const enter = root.requestFullscreen || root.webkitRequestFullscreen;
    const leave = document.exitFullscreen || document.webkitExitFullscreen;
    const supported = Boolean(enter && leave && (document.fullscreenEnabled || document.webkitFullscreenEnabled));
    const active = () => Boolean(document.fullscreenElement || document.webkitFullscreenElement);
    const update = () => {
      const enabled = active();
      const label = t(!supported ? 'table.fullscreenUnavailable' : enabled ? 'table.exitFullscreen' : 'table.fullscreen');
      fullscreenButton.setAttribute('aria-label', label);
      fullscreenButton.setAttribute('aria-pressed', String(enabled));
      fullscreenButton.title = label;
      fullscreenButton.toggleAttribute('data-unavailable', !supported);
      fullscreenButton.firstElementChild.innerHTML = icon(enabled ? 'fullscreen-exit' : 'fullscreen', true);
    };
    fullscreenButton.addEventListener('click', async () => {
      if (!supported) { notice('Этот браузер оставляет свои панели на экране.'); return; }
      try {
        if (active()) await leave.call(document);
        else await enter.call(root);
      } catch { notice('Браузер не разрешил переключить полный экран.'); }
    });
    document.addEventListener('fullscreenchange', update);
    document.addEventListener('webkitfullscreenchange', update);
    update();
  }

  function setCameraMode(flat,fromButton=false) {
    flatView = flat;
    cameraMode.dataset.cameraMode = flat ? 'flat' : 'auto';
    cameraMode.setAttribute('aria-pressed', String(flat));
    cameraMode.title = t(flat ? 'table.perspective' : 'table.topView');
    cameraMode.setAttribute('aria-label', cameraMode.title);
    resetCameraAngle(fromButton);
  }

  function dimGlass() {
    toolbox.classList.remove('is-glass-lit');
    zoomRuler.classList.remove('is-glass-lit');
  }

  function paintGlass(now) {
    reflectionFrame = 0;
    if (motion.matches) {
      reflectionTime = 0;
      dimGlass();
      return;
    }
    const settle = 1 - Math.exp(-(reflectionTime ? now - reflectionTime : 16) / 54);
    reflectionTime = now;
    const dx = targetReflectionX - reflectionX;
    const dy = targetReflectionY - reflectionY;
    reflectionX += Math.abs(dx) < .35 ? dx : dx * settle;
    reflectionY += Math.abs(dy) < .35 ? dy : dy * settle;
    toolbox.style.setProperty('--glass-light-x', `${reflectionX.toFixed(2)}%`);
    zoomRuler.style.setProperty('--glass-light-y', `${reflectionY.toFixed(2)}%`);
    if (Math.abs(dx) >= .35 || Math.abs(dy) >= .35) {
      reflectionFrame = requestAnimationFrame(paintGlass);
    } else {
      reflectionTime = 0;
      reflectionIdle = setTimeout(dimGlass, 430);
    }
  }

  function moveGlassLight(event) {
    if (!event.isPrimary || motion.matches || catalog.open || desk.gesture?.mode === 'card' || (event.pointerType === 'touch' && event.type === 'pointermove')) return;
    targetReflectionX = clamp(event.clientX / viewport.clientWidth * 100, 0, 100);
    targetReflectionY = clamp(event.clientY / viewport.clientHeight * 100, 0, 100);
    if (!reflectionFrame) reflectionFrame = requestAnimationFrame(paintGlass);
    toolbox.classList.add('is-glass-lit');
    zoomRuler.classList.add('is-glass-lit');
    clearTimeout(reflectionIdle);
  }

  function resetCameraAngle(fromButton=false) {
    const center = { x: viewport.clientWidth / 2, y: viewport.clientHeight / 2 };
    desk.camera.stop();
    let next=desk.camera.anchored(desk.camera.toWorld(center), center, desk.camera.pose.zoom,
      { zoomTilt: flatView ? 0 : 1, side: 0, manualPitch: 0, roll: 0 });
    // The explicit top-view button may project the reading sheet off the
    // desk. Keep a fully visible article in view without zooming, moving
    // the paper or altering history restores and deliberate offscreen poses.
    const sheet=fromButton && desk.openPaper?.committedRoot;
    if(sheet && !sheet.rotation && !desk.gesture){
      const frame={x:0,y:0,width:viewport.clientWidth,height:viewport.clientHeight};
      if(desk.camera.reveal(sheet,[frame])===desk.camera.pose){
        const visible=desk.camera.reveal(sheet,[{x:6,y:6,width:frame.width-12,height:frame.height-12}],next);
        if(visible.zoom===next.zoom)next=visible;
      }
    }
    if(fromButton)desk.camera.fly(next,320,false);
    else desk.camera.set(next);
  }

  function pivot(point, elevation = 0) {
    const camera = desk.camera;
    const anchorZ = Math.max(elevation, camera.terrainSurface?.(point, camera)?.z ?? 0);
    return { ...camera.toWorld(point, anchorZ), anchorZ };
  }

  function beginOrbit(id, start, touch = false, elevation = 0) {
    const center = start;
    const origin = pivot(center, elevation);
    return { id, mode: 'orbit', start, center, origin, zoom: desk.camera.pose.zoom,
      side: desk.camera.pose.side, azimuth:desk.camera.pose.azimuth || 0,
      pitch: desk.camera.optics.pitch, roll: desk.camera.pose.roll, moved: false, touch };
  }

  function rollCamera(base, degrees) {
    desk.camera.set(desk.camera.anchored(base.origin, base.center, base.zoom, { roll: wrap(base.roll + degrees, orbitRoll) }));
    if (!desk.openPaper && desk.view !== 'salt') setView('free');
  }

  function orbitAngle(initial, delta, limit, snap) {
    const angle = clamp(initial + delta, -limit, limit);
    return delta && Math.abs(angle) < snap ? 0 : angle;
  }

  function turnOrbit(base, dx, dy) {
    const azimuth = base.azimuth - dx * (base.touch ? .0035 : .006);
    const manualPitch = orbitAngle(base.pitch, -dy * (base.touch ? .13 : .29), tiltLimit(base.side), .75);
    desk.camera.set(desk.camera.anchored(base.origin, base.center, base.zoom, { azimuth, manualPitch, zoomTilt: 0, roll: base.roll }));
    if (!desk.openPaper && desk.view !== 'salt') setView('free');
  }

  // Pixel wheels do not report the hardware. Keep a smooth two-axis burst
  // together even when inertia happens to land on a common wheel detent.
  let scrolling = -Infinity, ctrlAt = -Infinity, native, nativeEnd = -Infinity;
  function navigate(event, point, elevation, invalidate) {
    const camera = desk.camera, now = performance.now();
    const {zoom,side,azimuth=0,roll} = camera.pose;
    let next;
    if (event.type === 'gesturestart') {
      native = { ...beginOrbit(null, point, false, elevation), wheel:now - ctrlAt < 100, at:now };
      return;
    }
    if (event.type === 'gestureend') {
      if (native && !native.wheel) nativeEnd = now;
      native = undefined;
      return;
    }
    if (event.type === 'gesturechange') {
      if (!native) return;
      native.at = now;
      const rotation = (event.rotation || 0) * Math.PI / 90;
      const scale = event.scale > 0 ? event.scale : 1;
      // Safari values are cumulative from gesturestart. When ctrl-wheel led
      // the gesture, it keeps the scale channel and Safari supplies yaw only.
      const target = native.wheel ? zoom : native.zoom * scale ** 1.6;
      next = camera.anchored(native.origin, native.center, target,
        {azimuth:native.azimuth + rotation});
    } else {
      const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? viewport.clientHeight : 1;
      const dx = event.deltaX * unit, dy = event.deltaY * unit;
      if (native && now - native.at > 900) native = undefined;
      if (event.ctrlKey && ((native && !native.wheel) || now - nativeEnd < 100)) return;
      const detent = event.deltaMode || (!dx && now - scrolling > 180 &&
        (Math.abs(dy) % 100 === 0 || Math.abs(dy) % 120 === 0));
      const anchor = native && event.ctrlKey ? native.origin : pivot(point, elevation);
      if (event.ctrlKey || (!event.altKey && detent)) {
        if (event.ctrlKey) ctrlAt = now;
        const rate = event.ctrlKey && !detent ? .016 : .0023;
        next = camera.anchored(anchor, native?.center ?? point, zoom * Math.exp(clamp(-dy * rate, -.69, .69)));
      } else if (event.altKey) {
        next = camera.anchored(anchor, point, zoom, mac ? {
          roll:wrap(roll - (Math.abs(dx) >= Math.abs(dy) ? dx : dy) * .32, orbitRoll),
        } : {
          azimuth:azimuth + dx * .006,
          manualPitch:clamp(camera.optics.pitch + dy * .29, -tiltLimit(side), tiltLimit(side)), zoomTilt:0,
        });
      } else {
        scrolling = now;
        next = camera.anchored(anchor, {x:point.x-dx, y:point.y-dy}, zoom);
      }
    }
    camera.stop();
    camera.setWheel(next, invalidate);
    if (!desk.openPaper && desk.view !== 'salt' && desk.view !== 'free') setView('free');
  }

  function touchPair(contacts = pointers) {
    const [a, b] = contacts.values();
    const dx = b.x - a.x, dy = b.y - a.y;
    return { middle: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, distance: Math.max(1, Math.hypot(dx, dy)), bearing: Math.atan2(dy, dx) };
  }

  // The original midpoint stays fixed on screen. The pair's vertical travel
  // controls pitch; a single finger still pans the desk.
  function beginTouchCamera(id, point, elevation = 0, contacts) {
    const pair = touchPair(contacts);
    const base = beginOrbit(id, contacts ? point : pair.middle, true, elevation);
    return { ...base, mode:'touch-camera', pair,
      anchor:base.origin, bearing:pair.bearing, tooClose:pair.distance<18 };
  }

  function updateTouchCamera(base, current, invalidate) {
    // At finger crossover the bearing is undefined. Restart from the last
    // stable pose instead of spinning the table by half a revolution.
    if (current.distance < 18) { base.tooClose = true; return; }
    if (base.tooClose) {
      const camera = desk.camera;
      Object.assign(base, {pair:current, tooClose:false, moved:false,
        zoom:camera.pose.zoom,
        azimuth:camera.pose.azimuth || 0, roll:camera.pose.roll, pitch:camera.optics.pitch});
      return;
    }
    const start = base.pair;
    const delta = current.bearing - start.bearing;
    if (!base.moved) {
      const travel = Math.hypot(current.middle.y-start.middle.y,
        (current.distance-start.distance)/2, Math.sqrt(current.distance*start.distance)*Math.sin(delta/2));
      if (travel < 3) return;
      base.moved = true;
    }
    const limit = tiltLimit(base.side);
    const desired = base.pitch + (start.middle.y-current.middle.y)*.28;
    const manualPitch = clamp(desired,-limit,limit);
    // Drop travel past a stop so reversing direction works immediately.
    base.pitch += manualPitch-desired;
    const angles = {manualPitch, zoomTilt:0};
    angles.azimuth = base.azimuth + delta;
    const next = desk.camera.anchored(base.anchor, base.center, base.zoom*current.distance/start.distance, angles);
    desk.camera.setWheel(next, invalidate);
    if (!desk.openPaper && desk.view !== 'salt' && desk.view !== 'free') setView('free');
  }

  function queueTouchCamera(base, invalidate) {
    if (desk.gesture !== base || pointers.size !== 2) return;
    // The shared renderer already batches both move events into one draw.
    if (base.moved && invalidate) return updateTouchCamera(base, touchPair(), invalidate);
    if (base.frame) return;
    base.frame = requestAnimationFrame(() => {
      base.frame = 0;
      if (desk.gesture === base && pointers.size === 2) updateTouchCamera(base, touchPair(), invalidate);
    });
  }

  function bindButtons() {
    zoomRange.addEventListener('input', () => zoomCentered(minZoom * Math.exp(Number(zoomRange.value) * zoomSpan / 1000)));
    zoomIn.addEventListener('click', () => zoomCentered(desk.camera.pose.zoom * 1.2));
    zoomOut.addEventListener('click', () => zoomCentered(desk.camera.pose.zoom / 1.2));
    cameraMode.addEventListener('click', () => setCameraMode(!flatView,true));
  }

  function bindGlass() {
    window.addEventListener('pointermove', moveGlassLight, { passive: true });
    window.addEventListener('pointerdown', moveGlassLight, { passive: true });
    window.addEventListener('blur', dimGlass);
  }

  return {
    minZoom, maxZoom, zoomRuler, zoomHandle, paintZoom, setupZoomRuler, setupFullscreen, bindButtons, bindGlass,
    zoomCentered, setCameraMode, resetCameraAngle, beginOrbit, rollCamera, turnOrbit, navigate, dragMode,
    touchPair, beginTouchCamera, updateTouchCamera, queueTouchCamera,
    get flatView() { return flatView; },
  };
};

;
'use strict';

window.showDeskRouteScene = function ({
  framing, byId, persistence, placements, minZoom, maxZoom, cards, restoringJournals,
  map, cameraControls, setCameraMode, camera, journals, t, contactsDemo, packageLabel, introDeck,
  select, getCard, setView, restorePaperFrame, compact, openCollectionBook, activateBook,
  releaseBookFocus, loadGrowth, mountSheet, drawCards, flight, openSalt, prepareMapTravel,
  updateDock, freeElementPosition, notice, addCard, announceStatus, goToCard, requestPaper,
  syncZoomPanel, desk,
}, route, saved, initial = false, preserveBookPose = false, historyTraversal = false) {
  framing.reset();
  const moveCardToMap = !initial && !saved && route.view === 'map' && desk.mapTransferIntent === route.card;
  desk.mapTransferIntent = undefined;
  if (preserveBookPose) return;
  const openingBook = route.view === 'book';
  const loadType = initial && performance.getEntriesByType('navigation')[0]?.type;
  const restoring = initial && (saved || loadType === 'reload' || loadType === 'back_forward');
  const explicitArticle = initial && byId.has(route.card) && new URLSearchParams(location.search).get('article') === '1';
  const allowOpenBook = !historyTraversal && (openingBook || !(restoring && desk.binding.open === false));
  const reopenBook = initial && openingBook && !desk.collectionBook.open;
  if (reopenBook && !persistence.unavailable) saved = undefined;
  if (explicitArticle && !saved?.journals?.some(item => item.id === route.card)) saved = undefined;
  const legacyBook = openingBook && saved && typeof desk.binding.open !== 'boolean';
  if (legacyBook) {
    if (saved.bookCategory) desk.collectionBook.setCategory(saved.bookCategory);
    if (Number.isInteger(saved.bookPage)) desk.collectionBook.setPage(saved.bookPage);
  }
  const bookSlot = legacyBook && Object.hasOwn(saved, 'bookSelection') ? saved.bookSelection
    : openingBook && route.card ? placements.slotFor(route.card) : null;
  if (saved && ['desk', 'free', 'map', 'salt', 'paper', 'periodic', 'book'].includes(saved.view)
    && ['x','y','zoom','zoomTilt','side','manualPitch','roll'].every(key => Number.isFinite(saved.pose?.[key]))
    && saved.pose.zoom >= minZoom && saved.pose.zoom <= maxZoom) {
    if (initial && Array.isArray(saved.journals)) {
      for (const item of saved.journals) {
        if (item?.folded === true || !byId.has(item?.id) || ![item.origin?.x, item.origin?.y].every(Number.isFinite)) continue;
        // With storage blocked only restore sheets that still have their source on the desk.
        if (persistence.unavailable && !cards.some(card => card.id === item.id && card.x === item.origin.x && card.y === item.origin.y)) continue;
        restoringJournals.set(item.id,item);
      }
      desk.restoringActive = saved.active;
    }
    select(byId.has(saved.selected) ? getCard(saved.selected) : undefined);
    if (saved.mappedArticle && (byId.has(saved.mappedArticle) || map.hasEntry(saved.mappedArticle))) {
      desk.mappedArticle = saved.mappedArticle;
      map.select(byId.get(desk.mappedArticle) ?? desk.mappedArticle);
    }
    if (cameraControls.flatView !== Boolean(saved.flatView)) setCameraMode(Boolean(saved.flatView));
    camera.stop();
    camera.set(saved.pose);
    desk.hideZoomForMap = Boolean(saved.hideZoomForMap);
    desk.hideZoomForPaper = saved.view==='paper' && Boolean(saved.hideZoomForPaper);
    syncZoomPanel();
    setView(saved.view === 'book' && !desk.collectionBook.open ? 'free' : saved.view);
    if (saved.view === 'paper' && desk.openPaper) {
      framing.resume('paper:'+desk.openPaper.id,desk.openPaper.bounds);
      restorePaperFrame();
    }
    else if (saved.view === 'free' && desk.selected) framing.resume('card:'+desk.selected.id,desk.selected);
    if (saved.view === 'book' && desk.collectionBook.open) {
      desk.hideZoomForBook = compact();
      syncZoomPanel();
    }
    if (reopenBook) openCollectionBook(bookSlot,false);
    else if (typeof saved.bookActive === 'boolean') {
      if (saved.bookActive && desk.collectionBook.open) {
        activateBook();
        if (desk.collectionBook.pocketRect(saved.bookSelection)) desk.collectionBook.select(saved.bookSelection);
      } else releaseBookFocus();
    } else if (openingBook && (desk.collectionBook.open || allowOpenBook)) openCollectionBook(bookSlot,!initial);
    if (initial && restoringJournals.size) {
      const entries = [...restoringJournals.values()]
        .map(item => window.NomadExpeditionArticle.load(item.id).then(article => ({item, article})).catch(() => null));
      Promise.all([Promise.all(entries),loadGrowth()]).then(([loaded]) => {
          for (const entry of loaded) {
            if (!entry || restoringJournals.get(entry.item.id) !== entry.item || journals.has(entry.item.id)) continue;
            const panel = mountSheet('article', entry.article, {...entry.item.origin, stockUnit:entry.item.origin.stockUnit ?? 38}, entry.item.growth);
            if (!panel) continue;
            panel.setProgress(1);
            panel.setInsertOpen?.(Boolean(entry.item.insertOpen), false);
            if (typeof entry.item.lowerOpen === 'boolean') panel.setLowerOpen?.(entry.item.lowerOpen, false);
            panel.backToSalt = Boolean(entry.item.backToSalt);
            journals.set(panel.id, panel);
            restoringJournals.delete(entry.item.id);
            const oldRoot=entry.item.origin.sheetPosition;
            const newRoot=panel.origin.sheetPosition;
            const offset=oldRoot && newRoot && {x:newRoot.x-oldRoot.x,y:newRoot.y-oldRoot.y};
            if (entry.item.growth) panel.growth?.restore(entry.item.growth,offset);
            if (panel.id===saved.active && panel.id==='butterfly-pea' && compact() &&
                panel.growth?.snapshots().some(s=>s.habitat) && new URLSearchParams(location.search).get('fold')==='1'){
              desk.hideZoomForPaper=true;
              syncZoomPanel();
            }
            if (!desk.openPaper && panel.id === saved.active) desk.openPaper = panel;
          }
          // A transient load or placement failure remains part of the next snapshot.
          drawCards();
          setView(desk.view);
          if (desk.view === 'paper' && desk.openPaper && desk.openPaper.id === saved.active) {
            framing.resume('paper:'+desk.openPaper.id,desk.openPaper.bounds);
            restorePaperFrame();
          }
        });
    }
    return;
  }
  if (openingBook) {
    if (initial) flight('desk', 0);
    if (desk.collectionBook.open || allowOpenBook) openCollectionBook(bookSlot,!initial);
    else setView('free');
  } else if (desk.salt && route.scene === desk.salt.id && byId.has(desk.salt.id)) openSalt(
    initial && !desk.salt.state, initial ? 0 : 460, !initial, !initial, allowOpenBook,
    route.view === 'process' ? 'process' : route.view === 'ponds' || (!initial && !historyTraversal));
  else if (route.view === 'periodic') flight('periodic', initial ? 0 : undefined);
  else if (route.view === 'map') {
    let travel;
    if (byId.has(route.card)) {
      const card = cards.find(item => item.id === route.card);
      if (moveCardToMap) travel = prepareMapTravel(card);
      select(card);
      if (!card) {
        desk.mappedArticle = route.card;
        map.select(byId.get(desk.mappedArticle));
      }
    }
    flight('map', initial ? 0 : undefined, travel);
    updateDock();
  } else if (byId.has(route.card)) {
    if (initial) flight('desk', 0);
    if (explicitArticle && placements.location(route.card)?.kind === 'pocket') {
      const point = freeElementPosition({x:680,y:12}) ?? freeElementPosition({x:-320,y:-780});
      if (!point || !placements.take(route.card,[point.x,point.y,0,desk.highest+1]).ok) {
        notice(t('book.noRoom'));
        return;
      }
      addCard(route.card,point.x,point.y);
      desk.collectionBook.refresh();
      announceStatus();
    }
    goToCard(route.card, initial && document.documentElement.dataset.tableStartup === 'pending' ? 0 : undefined,{queueBook:!initial,allowOpenBook});
    if (explicitArticle) {
      const query=new URLSearchParams(location.search);
      requestPaper('article',query.get('family')==='1',route.card==='butterfly-pea' && query.get('fold')==='1',true);
    }
  } else if (initial && !contactsDemo && !route.view && !route.scene && !route.card) {
    // The intro flight is deferred. It would take the camera back from the pond.
    const params=new URLSearchParams(location.search);
    if(params.get('terrain')==='1' && (params.get('saltworks')==='1'||params.get('landscape')==='1') &&
       !params.has('article') && !document.documentElement.dataset.fallbackReason) {
      flight('desk',0);
      return;
    }
    setView('desk');
    const first=getCard('nomad101');
    framing.intro(packageLabel,first,()=>select(first),introDeck);
  } else flight('desk', initial ? 0 : undefined);
};

;
'use strict';

// Pointer ownership, touch transitions and cancellation stay with the desk.
// Read mutable bindings on demand, including after callbacks and on later frames.
window.createDeskGestures = function ({
  cards, nodes, viewport, camera, physics, motion, cardDepth, cardRest, liftHeight, readyMeshes,
  collectionBook, placements, clamp, scenePoint, bookBlock, coveringPull, heldPose, hasOpenJournal,
  faceOffset, findGrip, applyAngles, displayedPose, releaseBookFocus, drawCards, select, advanceLift,
  parkCard, savePositions, releaseVelocity, dropSalt, moveSaltCard, startThrow, settleAtRoots, seatGrip,
  deckCanReceive, returnDeskCardToDeck, hatchLanding,
  state, sheetCovers, hasRange,
}) {
  // A neighbour on the same plane can be pushed before lift. Keep the
  // original covers with the extraction friction model, even on reversal.
  function slideDrag(drag, target, underStack) {
    const { card, elevation, coverPoses } = drag;
    if (Math.hypot(target.x-card.x, target.y-card.y) <= .005) {
      return underStack ? { x:card.x, y:card.y, elevation } : undefined;
    }
    const movable = [];
    const obstacles = [];
    const supports = [];
    const level = Math.abs(card.tiltX) + Math.abs(card.tiltY) < .05;
    const bottom = elevation - cardDepth;
    for (const surface of state.carrySupports) {
      const { card: other, slot, solid } = surface;
      if (!other) {
        if (surface.overhead) continue;
        supports.push(surface);
        if (solid.top > bottom + .12) obstacles.push(solid);
        continue;
      }
      if (coverPoses.has(other)) continue;
      const samePlane = level && Math.abs(slot.top - elevation) <= .12
        && Math.abs(slot.tiltX) + Math.abs(slot.tiltY) < .05;
      if (samePlane && !slot.covered && !slot.settling && !slot.landing && !other.turn && !other.bookGrow
        && !hasOpenJournal(other.id) && other !== state.throwFlight?.card
        && !(other.id === state.salt?.id && state.salt.state?.mode === 'pinned')) {
        movable.push(other);
      } else {
        if (other.z < card.z || samePlane) supports.push(surface);
        if (slot.top > bottom + .12) obstacles.push(other);
      }
    }
    // An inclined stack changes height slightly during extraction. Bound the
    // travel from the initial plane, never from the preceding pointer sample.
    const inclined = underStack && drag.coverSheets?.length && !level;
    const ceiling = inclined ? drag.floor + cardDepth / 2 : elevation;
    const goal = underStack ? cardRest.slideCovered(card, supports, cardDepth, ceiling, target) : target;
    const follow = point => inclined ? { ...point, elevation: Math.max(drag.floor,
      cardRest.minimum({...card,x:point.x,y:point.y},supports,cardDepth,card.tiltX,card.tiltY)) } : point;
    if (!movable.length) return underStack ? follow(goal) : undefined;
    const limit = bottom > window.NomadTableContact.floor + .12
      ? (other, direction) => cardRest.supportedTravel(other, direction, bottom, supports) : undefined;
    const slide = window.NomadTableContact.slideStation(card, goal, movable, obstacles, limit);
    if (!underStack && !slide.pushed.length) return;
    // Commit the entire swept chain before physics.drag draws or saves it.
    for (const move of slide.pushed) {
      physics.stop(move.card);
      move.card.x += move.x;
      move.card.y += move.y;
    }
    return follow({ x: card.x + slide.x, y: card.y + slide.y, elevation });
  }

  function moveHeld(point, time, heightChanged = false) {
    const { card, grip, elevation } = state.gesture;
    const elapsed = Math.max(1, time - state.gesture.time);
    const world = camera.toWorld(point, elevation);
    const previous = camera.toWorld(state.gesture.lastPull || state.gesture.start, elevation);
    const underStack = state.gesture.startedCovered && !state.gesture.raised;
    const rise = state.gesture.liftRise;
    let poseChanged = false;
    if (!underStack && !motion.matches) {
      const lean = clamp((rise - 6) / (liftHeight - 6), 0, 1);
      const dx=world.x-previous.x, dy=world.y-previous.y;
      const brush=state.tableRenderer?.brushYaw?.(card,elevation,dx,dy,elapsed) ?? 0;
      const pose = state.gesture.swing.step({dx,dy,elapsed,lift:lean,brush});
      const initial = 1 - rise / liftHeight;
      const tiltX = pose.tiltX + state.gesture.grabTilt.x * initial;
      const tiltY = pose.tiltY + state.gesture.grabTilt.y * initial;
      poseChanged = Math.abs(card.angle - pose.heading) + Math.abs(card.tiltX - tiltX) + Math.abs(card.tiltY - tiltY) > .003;
      if (poseChanged) applyAngles(card, { heading: pose.heading, tiltX, tiltY });
    }
    const targetSlot = collectionBook.open && !bookBlock(card) && !coveringPull(state.gesture) ? collectionBook.hit(point) : null;
    const target = targetSlot !== null && placements.canPark(card.id,targetSlot).ok ? collectionBook.pocketRect(targetSlot) : null;
    const lastScale = state.gesture.bookScale ?? 1;
    const desiredScale = target ? target.width / 190 : 1;
    const blend = motion.matches ? 1 : -Math.expm1(-Math.min(48,elapsed)/52);
    const nextScale = lastScale+(desiredScale-lastScale)*blend;
    state.gesture.bookScale = Math.abs(nextScale-desiredScale) < .003 ? desiredScale : nextScale;
    const bend = window.NomadTableDragPose.holdFlex(card, grip, time, state.gesture.dragStarted,
      state.gesture.bookScale, underStack ? state.gesture.coverPoses : null, motion.matches || !readyMeshes.has(card.id));
    poseChanged ||= bend.changed;
    const offset = faceOffset(card, {x:grip.x*state.gesture.bookScale,y:grip.y*state.gesture.bookScale,z:bend.height});
    const anchor = z => {
      const at = camera.toWorld(point, z + offset.z);
      return { x: at.x - offset.x, y: at.y - offset.y };
    };
    const descent = motion.matches ? -Infinity : elevation - Math.min(40, elapsed) * .34;
    const goal = anchor(elevation);
    let slide = state.gesture.raised ? undefined : slideDrag(state.gesture, goal, underStack);
    // A covered card cannot clear a raised lip at its original height, and
    // the cover prevents the normal timed lift. Break contact only when the
    // slide actually stalls, preserving friction for ordinary extraction.
    if (underStack && slide && Math.hypot(goal.x-slide.x, goal.y-slide.y) > .25) {
      state.gesture.coverPoses.clear();
      state.gesture.raised = true;
      state.gesture.liftStarted = time;
      card.z = ++state.highest;
      slide = undefined;
    }
    const placed = slide ?? cardRest.carried(card,state.carrySupports,cardDepth,card.tiltX,card.tiltY,rise,anchor,descent);
    const { x, y } = placed;
    heightChanged ||= Math.abs(placed.elevation - elevation) > .003;
    state.gesture.elevation = placed.elevation;
    if (Math.hypot(x - card.x, y - card.y) > .005) physics.drag(card.id, x, y, Math.max(8, elapsed));
    else if (heightChanged || poseChanged || Math.abs(lastScale-state.gesture.bookScale) > .002) drawCards();
    const cardNode = nodes.get(card.id);
    // Mesh reflections are handled by the shader. Avoid a layout read after
    // moving every DOM proxy just to colour the hidden fallback face.
    if (!state.tableRenderer || !readyMeshes.has(card.id)) {
      cardNode.style.setProperty('--foil-x', `${clamp(point.x * 100 / viewport.clientWidth, 5, 95)}%`);
      cardNode.style.setProperty('--foil-y', `${clamp(point.y * 100 / viewport.clientHeight, 5, 95)}%`);
    }
    state.gesture.lastPull = point;
    state.gesture.time = time;
  }

  function keepEdgeOpen() {
    if (state.edgeFrame) return;
    let previous = performance.now();
    function tick(time) {
      state.edgeFrame = 0;
      if (state.gesture?.mode !== 'card') return;
      if (state.gesture.stationaryHold) {
        const now = performance.now();
        if (advanceLift(now)) {
          // Without finger travel, lift straight off the supporting surface.
          state.gesture.elevation = state.gesture.floor + state.gesture.liftRise;
          drawCards();
        }
        previous = time;
        state.edgeFrame = requestAnimationFrame(tick);
        return;
      }
      const edge = 67;
      const {cx,cy} = camera.optics;
      const width = 2*cx;
      const height = 2*cy;
      const speed = (value, extent) => value < edge ? -(edge - value) / edge : value > extent - edge ? (value - extent + edge) / edge : 0;
      const pocketArea = state.gesture.heldCamera || deckCanReceive?.(state.gesture.card,state.gesture.point)
        || (collectionBook.open && collectionBook.contains(state.gesture.point));
      const x = pocketArea ? 0 : clamp(speed(state.gesture.point.x, width), -1.5, 1.5);
      const y = pocketArea ? 0 : clamp(speed(state.gesture.point.y, height), -1.5, 1.5);
      const dt = Math.min(32, time - previous);
      const moved = state.gesture.movedSinceTick;
      state.gesture.movedSinceTick = false;
      if (x || y) {
        const pose = camera.pose;
        camera.set({ ...pose, x: pose.x - x * dt * .63, y: pose.y - y * dt * .63 });
      }
      // Pointer events have already advanced the pose before this frame.
      // Tick independently during a pause or when the edge scrolls the desk.
      if (!moved || x || y) {
        const now = performance.now();
        moveHeld(state.gesture.point, now, advanceLift(now));
      }
      previous = time;
      state.edgeFrame = requestAnimationFrame(tick);
    }
    state.edgeFrame = requestAnimationFrame(tick);
  }

  function beginCardDrag(current, point) {
    const card = current.card;
    releaseBookFocus();
    clearTimeout(current.catchTimer);
    const pose = displayedPose(card);
    card.landing = undefined;
    card.turn = undefined;
    card.tiltX = pose.tiltX;
    card.tiltY = pose.tiltY;
    current.floor = current.elevation = pose.elevation;
    current.grip = findGrip({ ...card, ...pose }, point, pose.elevation);
    current.mode = 'card';
    // Time spent pressing counts toward the pickup delay.
    current.dragStarted = current.time;
    current.liftRise = 0;
    current.trail = [{ ...point, time: current.inputTime }];
    current.cardStart = {x:card.x, y:card.y, angle:card.angle, z:card.z, tiltX:card.tiltX, tiltY:card.tiltY};
    current.coverPoses = new Map();
    const startingFace = cardRest.face(card, heldPose(current));
    for (const upper of cards) {
      if (upper.z <= card.z) continue;
      const pose = displayedPose(upper);
      if (cardRest.overlapRise(cardRest.underside(upper, pose, cardDepth), startingFace) !== undefined) current.coverPoses.set(upper, pose);
    }
    current.coverSheets = (sheetCovers?.(card) ?? []).filter(sheet =>
      cardRest.overlapRise(sheet, startingFace) !== undefined);
    current.startedCovered = current.coverPoses.size > 0 || current.coverSheets.length > 0;
    physics.begin(card.id, (sample, upper) => {
      const upperPose = current.coverPoses.get(upper);
      if (upperPose) return cardRest.overlapRise(cardRest.underside(upper, upperPose, cardDepth),
        cardRest.face({ ...card, ...sample }, heldPose(current)));
    });
    current.grabTilt = { x: card.tiltX, y: card.tiltY };
    current.swing = window.NomadTableDragPose.create({ grip: current.grip, heading: card.angle });
    // The first input can cross a neighbour before the first animation frame.
    // A selected species still explains the map while the card passes over it.
    if (!current.stationaryHold && state.selected === card && !hasRange(card.id)) select(undefined);
    else drawCards();
    keepEdgeOpen();
  }

  function moveCardDrag(event) {
    window.NomadTableDragPose.cardSamples(state.gesture.trail,event,scenePoint);
    const now = performance.now();
    moveHeld(state.pointer, now, advanceLift(now));
    state.gesture.movedSinceTick = true;
    if (collectionBook.open) {
      const slot = collectionBook.hit(state.pointer);
      const eligible = !bookBlock(state.gesture.card) && !coveringPull(state.gesture);
      collectionBook.showCarry(eligible && slot !== null && placements.canPark(state.gesture.card.id, slot).ok ? slot : null,
        eligible && collectionBook.contains(state.pointer), eligible ? placements.slotFor(state.gesture.card.id) : null);
    }
  }

  // A book drop consumes the release, including cancellation and failed parking.
  function endCardDrag(released, releasePoint, releaseTime) {
    const { card } = state.gesture;
    const now = performance.now();
    if (state.gesture.stationaryHold) {
      const drag = state.gesture;
      card.z = drag.cardStart.z;
      if (drag.liftRise) card.landing = { ...heldPose(drag), start: now, supporting: true };
      physics.end(card.id);
      return false;
    }
    const bookPoint = releasePoint || state.gesture.point;
    // Touch can report another movement on pointerup. Test the actual
    // released footprint against the hatch before choosing its destination.
    const lastPull = state.gesture.lastPull;
    if (released && releasePoint && lastPull &&
        Math.hypot(releasePoint.x-lastPull.x, releasePoint.y-lastPull.y) > 1) {
      moveHeld(releasePoint, now, advanceLift(now));
    }
    const releasedClear = !coveringPull(state.gesture);
    const deckPosition = released && releasedClear && deckCanReceive?.(card,bookPoint);
    let hatchEdge = deckPosition === 'hatch-edge';
    if (deckPosition === 'top' || deckPosition === 'bottom') {
      const drag = state.gesture;
      const {x,y,angle,z} = drag.cardStart;
      const landing=deckPosition==='bottom' ? hatchLanding?.(card,bookPoint) : undefined;
      state.gesture = undefined;
      if (returnDeskCardToDeck(card,[x,y,angle,z],deckPosition,landing)) {
        if (state.edgeFrame) cancelAnimationFrame(state.edgeFrame);
        state.edgeFrame = 0;
        savePositions();
        return true;
      }
      state.gesture = drag;
      hatchEdge = deckPosition === 'bottom';
    }
    if (!hatchEdge && collectionBook.open && bookPoint && collectionBook.contains(bookPoint)) {
      const drag = state.gesture;
      const slot = collectionBook.hit(bookPoint);
      const {x, y, angle, z} = drag.cardStart;
      window.NomadTableDragPose.releaseFlex(card, now);
      physics.end(card.id);
      state.gesture = undefined;
      const parked = released && releasedClear && slot !== null && parkCard(card, slot, 'held-release', [x,y,angle,z],drag.bookScale);
      if (!parked) {
        Object.assign(card, drag.cardStart);
        card.turn = card.landing = undefined;
        savePositions();
      }
      if (state.edgeFrame) cancelAnimationFrame(state.edgeFrame);
      state.edgeFrame = 0;
      return true;
    }
    window.NomadTableDragPose.releaseFlex(card, now);
    const freeRelease = !coveringPull(state.gesture);
    const coast = released && freeRelease && !hatchEdge && !state.gesture.rootPreview?.adjusted
      && window.NomadTableSettings?.contactsEnabled() !== false
      && releaseVelocity(state.gesture, releaseTime, releasePoint);
    if (!state.gesture.raised && freeRelease) card.z = ++state.highest;
    const turn = !hatchEdge && (freeRelease || state.gesture.raised) && !motion.matches ? state.gesture.swing.release() : undefined;
    card.turn = !coast && turn ? { ...turn, start: now } : undefined;
    card.landing = { ...displayedPose(card), start: now, supporting: !freeRelease };
    const restoreJournalCard = !released && state.gesture.journalCard;
    if (restoreJournalCard) {
      Object.assign(card,state.gesture.cardStart);
      card.turn=card.landing=undefined;
    }
    physics.end(card.id);
    if (released && !coast && freeRelease) seatGrip?.(state.gesture, bookPoint, now);
    if (released) dropSalt(card, state.gesture.cardStart);
    else if (card.id === state.salt?.id && state.salt.state?.mode === 'pinned') moveSaltCard(card, state.salt.state.anchor);
    if (!released && !restoreJournalCard && state.gesture.rootPreview?.adjusted) {
      Object.assign(card,state.gesture.cardStart);
      card.turn=card.landing=undefined;
    } else if (released && !coast && freeRelease && !hatchEdge) settleAtRoots?.(card,now,state.gesture.rootPreview);
    if (coast) startThrow(card, coast, Number(nodes.get(card.id).dataset.elevation) - cardDepth, turn, now);
    savePositions();
    return false;
  }

  return { beginCardDrag, moveCardDrag, endCardDrag };
};

;
'use strict';

window.createDeskState = function ({
  storage, placements, cards, byId, seeds, contactsDemo, addCard, drawCards,
  desk, recoverStations, introductionObstacles,
}) {
  function readStore(key) {
    try {
      const item = JSON.parse(storage.getItem(key));
      return item && typeof item === 'object' && !Array.isArray(item) ? item : {};
    } catch { return {}; }
  }

  function writeStore(key, value) {
    try { storage.setItem(key, JSON.stringify(value)); } catch { /* The desk remains usable in this session. */ }
  }

  // Save the committed origin during a drag, never its temporary screen position.
  function committedPoint(card) {
    const tug = desk.journalTug;
    return (tug?.card === card ? tug.start : undefined) ??
      desk.gridPull?.original.get(card.id) ?? desk.woodCargo?.original.get(card.id) ??
      desk.bookDrag?.original.get(card.id) ??
      [card.x, card.y, card.turn?.target.heading ?? card.angle, card.z];
  }

  function savePositions() {
    if (desk.bookBatch) return;
    placements.syncDesk(Object.fromEntries(cards.filter(card => !card.bookPull)
      .map(card => [card.id, committedPoint(card)])),desk.undoFolded);
  }

  function restoreCards() {
    recoverStations();
    const saved = placements.snapshot().desk;
    const loaded = new Set();
    for (const [id, point] of Object.entries(saved)) {
      if (byId.has(id) && Array.isArray(point) && point.length === 4 && point.every(Number.isFinite)) {
        addCard(id, point[0], point[1], point[3]).angle = point[2];
        loaded.add(id);
      }
    }
    for (const seed of seeds) {
      if (!loaded.has(seed[0]) && placements.location(seed[0])?.kind !== 'pocket') addCard(...seed);
    }
    // A stored or moved introduction belongs to the reader.
    if (!contactsDemo && !placements.location('nomad101')) {
      const obstacles = introductionObstacles();
      for (const x of [0, -265, 265, -530, 530]) {
        const y = -835;
        if (obstacles.some(rect => window.NomadTablePhysics.overlapsRect({x,y,angle:0},rect))) continue;
        if (cards.some(card => Math.abs(card.x-x)<310 && Math.abs(card.y-y)<340)) continue;
        addCard('nomad101',x,y);
        break;
      }
    }
    savePositions();
    placements.completeCatalog();
    drawCards();
  }

  return {readStore, writeStore, savePositions, restoreCards};
};

;
'use strict';

window.createDeskStationNavigation = function ({
  camera, mapStation, periodicStation, mapOverviewFrame, framing, navigation, sceneFoldHandles,
  releaseBookFocus, finishPlanting, foldPaper, clearStack, setView, compact, frameMapTravel,
  aim, contactsDemo, contactDesk, phoneDesk, originalDesk,
  syncZoomPanel, desk,
}) {
  function stationCameraPose(destination, berth) {
    let station = destination === 'map' ? mapStation() : periodicStation();
    if (berth) {
      const {x,y} = berth;
      const left = Math.min(station.x,x-182), top = Math.min(station.y,y-182);
      station = {x:left,y:top,width:Math.max(station.x+station.width,x+182)-left,
        height:Math.max(station.y+station.height,y+182)-top};
    }
    return camera.fit(station, mapOverviewFrame(), 1.3, {side:0, manualPitch:0, roll:0});
  }

  function flight(destination, duration, travel) {
    releaseBookFocus();
    finishPlanting();
    desk.returnToSalt = false;
    if (desk.openPaper?.mode === 'tree') foldPaper(false);
    clearStack();
    setView(destination);
    if (destination === 'map' || destination === 'periodic') {
      desk.hideZoomForMap = compact();
      syncZoomPanel();
      if (travel?.clearance > 320) frameMapTravel(travel,1,1);
      camera.stop();
      const berth = travel?.to;
      const origin = destination === 'map' ? mapStation() : periodicStation();
      const remembered = !travel && framing.enter(destination+':'+(destination === 'map' ? desk.mappedArticle || desk.selected?.id || '' : ''),origin);
      const target = remembered || stationCameraPose(destination,berth);
      const trip = desk.stationFlight = {destination,berth,target};
      camera.fly(target, duration,true,(progress,ease,cancelled) => {
        if (travel) frameMapTravel(travel,progress,ease);
        if (cancelled && desk.stationFlight === trip) desk.stationFlight = undefined;
      },() => {
        if (desk.stationFlight !== trip) return;
        desk.stationFlight = undefined;
        navigation.persist();
      });
      if (destination === 'periodic' && duration !== 0) {
        if (desk.periodic.folded) sceneFoldHandles.focus('periodic');
        else desk.periodic.focus();
      }
    } else aim(contactsDemo ? contactDesk : compact() ? phoneDesk : originalDesk, compact() ? .88 : 1.15, duration);
  }

  return { stationCameraPose, flight };
};

;
'use strict';

// The desk owns the live pointer map and gesture. Flush the two-finger camera
// before removing a pointer, then transfer ownership or finish the gesture.
window.installDeskPointerRelease = function ({
  viewport, pointers, timedInput, scenePoint, endMove, camera,
  updateTouchCamera, touchPair, $, tabs, collectionBook, visitCollectionBook, clearStack,
  objectTools, select, activateBook, releaseBookFocus, drawCards, updateDock,
  state,
}) {
  function endPointer(event) {
    if (event.type === 'lostpointercapture' && event.target !== viewport) return;
    if (state.nativePaperPointer?.id === event.pointerId &&
        (event.type !== 'lostpointercapture' || !state.nativePaperPointer.periodic)) {
      const tap = state.nativePaperPointer;
      state.nativePaperPointer = undefined;
      if (event.type === 'pointerup' && tap.periodic && state.recoverPeriodicTap) {
        state.recoverPeriodicTap = false;
        const end = scenePoint(event);
        const hit = document.elementFromPoint(event.clientX, event.clientY);
        if (tap.periodic.contains(hit) && Math.hypot(end.x - tap.start.x, end.y - tap.start.y) <= 10) {
          // Some WebKit input sequences omit click on the first tap after a cancel.
          state.recoveredPeriodicTap = {control:tap.periodic, time:performance.now()};
          tap.periodic.click();
        }
      }
    }
    if (!pointers.has(event.pointerId) || !state.gesture) return;
    const previous = state.gesture;
    if(previous.card && window.NomadTableDragPose?.recoverTouch?.(viewport,event))return;
    // Chrome on Windows releases capture with the context menu event even
    // when the primary button is still down after a chorded rotation.
    if (event.type==='lostpointercapture' && event.pointerType==='mouse' && event.buttons &&
        previous.mode==='object-placement' && previous.chorded) {
      viewport.setPointerCapture(event.pointerId);
      return;
    }
    if (event.type === 'pointercancel' && previous.periodicPinch) state.recoverPeriodicTap = true;
    if (previous.frame) {
      cancelAnimationFrame(previous.frame);
      if (event.type === 'pointerup' && pointers.size===2 &&
          previous.mode==='touch-camera') updateTouchCamera(previous, touchPair());
    }
    pointers.delete(event.pointerId);
    if (event.type === 'pointercancel' && viewport.hasPointerCapture(event.pointerId)) {
      viewport.releasePointerCapture(event.pointerId);
    }
    if (pointers.size && (previous.mode === 'touch-camera' || previous.mode === 'wait-release')) {
      const [[id, point]] = pointers;
      if (event.type !== 'pointerup' || previous.mode === 'wait-release') state.gesture = { mode: 'wait-release' };
      else {
        const anchorZ=previous.anchor?.anchorZ ?? 0;
        const origin=camera.toWorld(point,anchorZ);
        if(anchorZ)origin.anchorZ=anchorZ;
        state.gesture = { id, mode:'pan', start:point, origin, pose:{...camera.pose} };
      }
      return;
    }
    endMove(event.type === 'pointerup' ? event.timeStamp : undefined, scenePoint(event));
    state.gesture = undefined;
    if (pointers.size === 1) {
      const [[id, point]] = pointers;
      state.gesture = { id, mode: 'pan', start: point, origin: camera.toWorld(point), pose: { ...camera.pose } };
      return;
    }
    if (event.type === 'pointerup' && (previous.card || previous.mode !== 'pending')) {
      state.handledPointer = { ...scenePoint(event), time: performance.now(), object:previous.mode.startsWith('object-'), tab: previous.mode === 'tab' || previous.mode==='grid-article' };
    }
    if (previous.mode === 'tab' && event.type === 'pointerup' && !previous.moved) {
      $(`[data-tab="${previous.action}"]`, tabs)?.click();
    }
    if (event.type === 'pointerup') {
      if (previous.mode === 'book-press') {
        if (previous.bookButton.hasAttribute('data-collection-cover')) {
          if (event.pointerType !== 'touch') visitCollectionBook();
        } else collectionBook.tapSlot(previous.slot);
      } else if (previous.mode === 'book-extract' && previous.tapPocket && !previous.card) {
        collectionBook.tapSlot(previous.slot);
      }
    }
    if (previous.mode === 'pending' && event.type === 'pointerup') {
      clearStack();
      objectTools.clearOutside(scenePoint(event));
      if (previous.sceneStage) state.salt?.choose(previous.sceneStage);
      else if (previous.card) select(previous.card, true);
      else if (!previous.inPaper) {
        if (collectionBook.open && collectionBook.contains(scenePoint(event))) activateBook();
        else {
          releaseBookFocus();
          select(undefined);
        }
      }
    }
    drawCards();
    updateDock();
  }

  viewport.addEventListener('pointerup', timedInput(endPointer));
  viewport.addEventListener('click', event => {
    if (event.detail && state.handledPointer?.object && performance.now()-state.handledPointer.time<450 &&
        Math.hypot(event.clientX-state.handledPointer.x,event.clientY-state.handledPointer.y)<14) {
      event.preventDefault();
      event.stopImmediatePropagation();
      state.handledPointer=undefined;
      return;
    }
    if (event.detail && state.recoveredPeriodicTap?.control.contains(event.target) &&
        performance.now() - state.recoveredPeriodicTap.time < 450) {
      state.recoveredPeriodicTap = undefined;
      event.preventDefault();
      event.stopImmediatePropagation();
      return;
    }
    // Empty taps are handled once by the pending pointerup above. A synthetic
    // click can arrive well after a pan or pinch and must not clear selection.
  },{capture:true});

  const nativeReadable = '.table-paper, a, input, select, textarea, [contenteditable]';
  function sceneObjectTouch() {
    return pointers.size === 1 && state.gesture?.protectTouchSelection &&
      ['pending', 'book-press', 'object-held', 'object-placement'].includes(state.gesture.mode);
  }
  function allowsNativeSelection(target) {
    return Boolean((target instanceof Element ? target : target?.parentElement)?.closest(nativeReadable));
  }
  viewport.addEventListener('touchstart', event => {
    // Cancel the native long-press action only after the scene has claimed a real object.
    if (event.touches.length === 1 && (state.gesture?.card || sceneObjectTouch() && !allowsNativeSelection(event.target))
        && event.cancelable!==false) event.preventDefault();
    if (event.touches.length > 1 && state.gesture?.mode === 'touch-camera') event.preventDefault();
  }, {passive:false});
  viewport.addEventListener('contextmenu', event => {
    if (!allowsNativeSelection(event.target) && (sceneObjectTouch() || event.target.closest('[data-collection-cover], [data-scene-fold]')
      || !event.target.closest('button:not(.board-card)'))) event.preventDefault();
  });
  viewport.addEventListener('pointercancel', timedInput(endPointer));
  viewport.addEventListener('lostpointercapture', timedInput(endPointer));
};

;
'use strict';

(() => {
  // Retain the recovery record until both the station and its cards are durable.
  function persistStationMove({storage, placements, positionKey}, key, station, pose, deck) {
    const record = {version:1,pose,deck};
    let written = false;
    try { storage.setItem(key,JSON.stringify(record)); written = true; }
    catch { /* The movable scene remains usable when storage is disabled. */ }
    const result = station.commit(pose);
    placements.syncDesk(deck);
    if (!written || !result?.saved) return false;
    try {
      const saved = JSON.parse(storage.getItem(`${positionKey}.placements.v4`));
      if (!Object.entries(deck).every(([id,point])=>point.every((value,i)=>saved?.placements[id]?.point?.[i]===value))) return false;
      storage.removeItem(key);
      return true;
    } catch { return false; }
  }

  // A true result signals that the pose was replayed, even if the retry could not be saved.
  function recoverStationMove(context, key, station) {
    const {storage, byId} = context;
    if (!station) return false;
    let record;
    try { record = JSON.parse(storage.getItem(key)); }
    catch { return false; }
    if (record?.version!==1 || ![record.pose?.x,record.pose?.y,record.pose?.yaw].every(Number.isFinite) ||
      !record.deck || Object.entries(record.deck).some(([id,point])=>!byId.has(id) || !Array.isArray(point) ||
        point.length!==4 || !point.every(Number.isFinite))) return false;
    persistStationMove(context, key, station, record.pose, record.deck);
    return true;
  }

  window.NomadDeskStationMoves = {persistStationMove, recoverStationMove};
})();

;
'use strict';

(() => {
  const $ = (query, root = document) => root.querySelector(query);
  const all = (query, root = document) => [...root.querySelectorAll(query)];
  const escape = value => String(value ?? '').replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);
  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
  const locale = window.NomadLocale;
  const t = locale.t;
  const compactGrid = window.NomadCompactGrid;
  const copy = () => ({
    ru:['Только в памяти · изменения не сохранятся','Освободить место','Отменить ход','Сначала закрой журнал и дождись остановки предметов','Раскладка изменилась. Обнови страницу.'],
    en:['Memory only · changes will be lost','Clear space','Undo move','Close the journal and wait for motion to stop','Layout changed. Reload the page.'],
    id:['Hanya di memori · perubahan akan hilang','Kosongkan ruang','Urungkan','Tutup jurnal dan tunggu hingga berhenti','Tata letak berubah. Muat ulang halaman.'],
    es:['Solo en memoria · se perderán los cambios','Hacer espacio','Deshacer','Cierra el diario y espera a que todo se detenga','La disposición cambió. Recarga la página.'],
  }[locale.current().primary]);
  let workspace;
  // Preview variants never open a desk or acquire a lock on a user's workspace.
  function previewChoice(mode,search){
    if(mode!=='preview')return '';
    const p=new URLSearchParams(search);
    if(p.get('deck')==='1')return 'deck';
    if(p.get('timeline')==='1')return 'timeline';
    const style=p.get('bookStyle');
    return ['kitchen','diary'].includes(style)?style:'';
  }

  function previewMemory(){
    const values=new Map();
    return {unavailable:false,writable:false,observe(){},onFailure(){},storage:{
      getItem:k=>values.get(k)??null,
      setItem:(k,v)=>values.set(k,String(v)),
      removeItem:k=>values.delete(k)
    }};
  }

  function frameExperiment(name){
    setView('free');
    if(name==='timeline')return focusLecture(camera);
    if(name==='deck')return;
    camera.stop();
    camera.set(camera.fit(bookCover,articleFrame(),1.05,
      {zoomTilt:0,manualPitch:9,side:0,azimuth:0,roll:0},bookCover.elevation*.63));
  }

  function focusLecture(camera){
    const view=document.getElementById('table-viewport'),m=window.NomadMapLayout;
    const small=view.clientWidth<680,side=small?56:101;
    const [x,y,width,height]=small?[-353,54,408,758]:[0,16,1230,905];
    const rect={x:m.x+1559+x-width/2,y:m.y+614+y-height/2,width,height};
    camera.stop();
    camera.set(camera.fit(rect,{x:7,y:12,width:Math.max(1,view.clientWidth-side),
      height:Math.max(1,view.clientHeight-(small?162:185))},2,
      {zoomTilt:0,manualPitch:0,side:0,azimuth:0,roll:0},5));
  }

  function deckContext() {
    return {placements,cards,tableSurfaces,paperFootprints,noteBounds,plantBounds,space,collectionBook,
      cardDepth,cardPrintData,framing,visibleFrame,camera,openingSceneBusy,viewport,scenePoint,
      drawCards,motion,readyMeshes,addCard,select,announceStatus,notice,t,toolbox,locale,
      get woodNotes(){return woodNotes},
      get plantedLayout(){return plantedLayout},
      get tableRenderer(){return tableRenderer},
      get bookBatch(){return bookBatch},
      get highest(){return highest}};
  }

  async function startPreviewDeck(renderer){
    try {
      const {createDeck}=await import('./preview-deck.js?v=168');
      if(renderer!==tableRenderer || deck)return;
      deck=createDeck(deckContext(), {preview:true});
      drawCards();
    } catch(error){console.warn('Deck unavailable',error);}
  }
  const experiment=previewChoice(window.NOMAD_CONTENT?.mode,location.search);
  let deck;
  const personal = experiment ? {id:'',prefix:''} : window.NomadWorkspace.current();
  const persistence=experiment ? previewMemory() : window.createTableStorage(() => {},personal.prefix);
  if(experiment){
    document.documentElement.dataset.deskPreview=experiment;
    $('#desk-trigger').hidden=true;
    $('#table-memory').textContent=copy()[0];
  }
  const {storage}=persistence;
  const categoryKeys = { resource: 'category.plant', bird: 'category.bird', animal:'category.animal',
    technology: 'category.technology', substance: 'category.substances' };
  const labelFor = type => t(categoryKeys[type]);
  const sodiumChloride = 'sodium-chloride';
  const displayTitle = article => locale.name(article)?.name ?? article.title;
  const secondaryName = article => article.formula || article.scientific || '';
  const articles = window.NOMAD_CONTENT.articles;
  const printedNames = new Map(articles.map(article => [article.id, locale.secondaryNames(article)]));
  const catalogueRoot = new URL('../../', document.currentScript.src);
  const byId = new Map(articles.map(article => [article.id, article]));
  const elementArticles = new Map(articles.filter(article => article.atomicNumber).map(article => [article.atomicNumber, article.id]));
  const viewport = $('#table-viewport');
  const world = $('#table-world');
  const art = window.NomadCardPrint?.cardArtBounds;
  if (art) world.style.setProperty('--card-art-inset', [art.y, 1 - art.x - art.width, 1 - art.y - art.height, art.x]
    .map(edge => `${edge * 100}%`).join(' '));
  const light = window.NomadTableLight;
  light.applyPaperDirection(world);
  const ground = $('.board-ground');
  const cardLayer = $('#card-layer');
  const paperLayer = $('#paper-layer');
  const occlusionOutline = $('.card-occlusion-outline');
  const outlineShape = $('polygon', occlusionOutline);
  const outlineCorners = [{x: -95, y: -152}, {x: 95, y: -152}, {x: 95, y: 152}, {x: -95, y: 152}];
  const plantLayer = $('#vegetation-layer');
  const tabs = $('#table-tabs');
  const toolbox = $('#table-toolbox');
  const plantContext = $('[data-plant-context]');
  const catalog = $('#table-catalog');
  const catalogGroup = $('#catalog-group');
  if (articles.some(article => article.type === 'animal')) {
    const option = $('#catalog-filter option[value="animal"]');
    option.hidden = option.disabled = false;
  }
  const collectionGroups = new Map(window.NOMAD_CONTENT.groups.map(group => [group.id, group]));
  const gestureHelp = $('#gesture-details');
  const gestureHelpButton = $('[data-gesture-help]');
  let gesturePaper;
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const mapRect = window.NomadMapLayout;
  const mapPose = window.NomadTableMapPose.create(mapRect,storage);
  const mapId = 'world-map';
  let mapPacked = false;
  let mapChanging = false;
  let mapPreview;
  let mapTransferIntent;
  let mapTravel;
  const getMapPose = () => mapPreview ?? mapPose.pose;
  const mapFoot = (folded = mapPacked) => tableRenderer?.mapSurface(folded) ?? mapRect;
  const mapSurface = (folded = mapPacked, pose = getMapPose()) => mapPose.support(mapFoot(folded), pose);
  function mapStation() {
    const footprint = mapFoot();
    const {x,y,width,height} = mapPose.bounds(footprint,getMapPose());
    return {x, y:y-145, width, height:height+360};
  }
  const periodicBase = {x:1440, y:1290, width:1620, height:920, bottom:.10, elevation:7.10, angle:-3};
  const periodicRect = periodicBase;
  const periodicPose = window.NomadTableStationPose.station('periodic',periodicRect,{storage});
  const periodicId = 'periodic-station';
  const periodicCenter = () => window.NomadTableStationPose.center(periodicRect);
  const periodicFrame = () => ({x:periodicRect.x-56,y:periodicRect.y-60,width:1996,height:1040});
  let periodic;
  let periodicDisplayPose = periodicPose.pose;
  const periodicSurface = () => periodicPose.support(periodicRect,periodicDisplayPose);
  const periodicBounds = () => periodicPose.bounds(periodicRect,periodicDisplayPose);
  const periodicStation = () => periodicPose.bounds(periodicFrame(),periodicDisplayPose);
  const originalDesk = { x: -535, y: -278, width: 1077, height: 544 };
  const phoneDesk = { x: -301, y: -212, width: 545, height: 440 };
  const contactsDemo = new URLSearchParams(location.search).get('layout') === 'contacts';
  // Keep the recovery view transient for this document, including pagehide.
  const protectedRestore = !contactsDemo && document.documentElement.dataset.fallbackReason === 'interrupted-3d';
  const woodBase = contactsDemo ? {x:155,y:70,width:392,height:300,elevation:24.1}
    : {x:205,y:755,width:1900,height:460,elevation:24.1};
  const woodId = 'wood';
  const woodCenter = window.NomadTableStationPose.center(woodBase);
  const woodPose = contactsDemo ? undefined : window.NomadTableStationPose.station('wood',woodCenter,{storage});
  let woodDisplayPose = woodPose?.pose;
  function woodStock(pose) {
    const size=window.NomadWoodCargo.stock(pose) ?? window.NomadWoodCargo.stock(woodBase);
    return {...woodBase,...size,elevation:size.thickness+.1,stockSize:woodBase,x:woodCenter.x-size.width/2,y:woodCenter.y-size.height/2};
  }
  let woodRect = woodPose?.support(woodStock(woodDisplayPose)) ?? woodBase;
  let woodCargo;
  const wood = document.createElement('div');
  const woodBounds = () => woodPose?.bounds(woodStock(woodDisplayPose),woodDisplayPose) ?? woodBase;
  const contactDesk = { x: -545, y: -368, width: 1130, height: 744 };
  const cards = [];
  const nodes = new Map();
  const pointers = new Map();
  let nativePaperPointer;
  let recoverPeriodicTap = false;
  let recoveredPeriodicTap;
  const positionKey = contactsDemo ? 'nomad101.table.positions.contacts.v1' : 'nomad101.table.positions.v1';
  const woodMoveKey = 'nomad101.table.wood-move.v1';
  const bookMoveKey = 'nomad101.table.book-move.v1';
  const bookOrigin = {x: -640, y: 460};
  const bookLayout = window.NomadCollectionBookLayout;
  const bookStationId = 'collection-station';
  const bookPose = window.NomadTableStationPose.station('book',bookOrigin,{storage});
  const bookCover = {...bookLayout.closedBounds(bookOrigin),elevation:33.04*bookLayout.scale};
  const bookCentre = window.NomadTableStationPose.center(bookCover);
  const bookMotionFootprint = bookLayout.motionFootprint(bookOrigin);
  let bookDisplayPose = bookPose.pose;
  let bookDrag;
  const bookMotionBounds = () => bookPose.bounds(bookMotionFootprint,bookDisplayPose);
  const packageLabel = window.NomadBuildLabel.mount(world,$('#table-settings'));
  const bookSlots = window.NomadCollectionBookLayout.slotCount;
  const placements = window.NomadCollectionPlacements.create({
    positionKey, storage, ids:byId.keys(), slotCount:Math.ceil(articles.length / bookSlots) * bookSlots,
    startInDeck:!contactsDemo && !experiment,
  });
  const progressKey = 'nomad101.collection.progress';
  const discoveryKey = 'nomad101.expedition.discovery';
  const liftDelay = 150;
  const liftHeight = window.NomadTableDragPose.CardPress.height;
  const stockScale = .85;
  globalThis.NomadCardStock = Object.freeze({depth:2.8*stockScale,tabDepth:2.41*stockScale,inset:.22*stockScale});
  const cardDepth = globalThis.NomadCardStock.depth;
  const catchDelay = 100;
  const surfacePoint = window.NomadTableSurface.cardSurfacePoint;
  const cardRest = window.NomadCardRest;
  const readyMeshes = new Set();
  const cameraControls = window.createDeskCameraControls({
    $, clamp, t, icon, notice, viewport, paperLayer, compactGrid, toolbox, catalog, motion, pointers, setView,
    desk: {
      get camera() { return camera; },
      get openPaper() { return openPaper; },
      get view() { return view; },
      get gesture() { return gesture; },
      set gesture(value) { gesture = value; },
    },
  });
  const { minZoom, maxZoom, zoomRuler, zoomHandle, zoomCentered, setCameraMode,
    resetCameraAngle, beginOrbit, rollCamera, turnOrbit, touchPair, beginTouchCamera,
    updateTouchCamera, queueTouchCamera } = cameraControls;
  const mobileControls = matchMedia('(max-width: 660px), (any-pointer: coarse) and (max-height: 500px)');
  const seeds = contactsDemo ? [
    ['ornate-sunbird', -403, 26], ['sea-salt', -414, -212], ['palmyra-palm', -8, -181],
    ['coconut', 5, -156], ['foxtail-palm', 12, -138], ['papaya', 451, -169], ['butterfly-pea', -270, 267],
  ] : [
    ['ornate-sunbird', -440, -158], ['palmyra-palm', -237, -152],
    ['coconut', -114, -45], ['foxtail-palm', -21, 52],
    ['sea-salt', 186, -31], ['papaya', 386, -117], ['butterfly-pea', 388, 99],
    [sodiumChloride, 180, 294],
  ];
  const symbols = {
    desk: 'M9 5l8-2 4 15-8 2m-1-15L3 7l3 14 9-2z',
    map: 'M3 5l6-2 6 2 6-2v16l-6 2-6-2-6 2zM9 3v16m6-14v16',
    'map-return': 'M10 6l-6 6 6 6M4 12h11a5 5 0 0 0 0-10',
    periodic: 'M3 17V6h4v5h10V6h4v11zm4-6v6m5-6v6m5-6v6',
    kinship: 'M9 3h6v5H9zM12 8v4M5 16v-4h14v4M2 16h6v5H2zM16 16h6v5h-6z',
    'kinship-visit': 'M3 4h11v16H3zM6 7h5M6 10h4M13 12h9m-4-4 4 4-4 4',
    'kinship-back': 'M10 5l-7 7 7 7M3 12h18',
    search: 'M21 21l-5-5m2-5a7 7 0 1 1-14 0 7 7 0 0 1 14 0z',
    random: 'M4 4h16v16H4zM8 8h.01M12 12h.01M16 16h.01',
    mine: 'M5 3h14v18l-7-4-7 4z',
    article: 'M5 3h14v18H5zM8 8h8m-8 4h8m-8 4h5',
    tree: 'M12 21V10m0 5c-5 0-8-3-8-7 5 0 8 2 8 7m0-4c0-5 3-8 8-8 0 5-3 8-8 8',
    plant: 'M4 20h16M12 19v-8m0 3C6 14 4 10 4 6c5 0 8 3 8 7m0-2c0-5 3-8 8-8 0 5-3 8-8 8',
    align: 'M14.6 6.4l1.6 .5m1.7 .55 1.6 .5m1.6 1.15-.5 1.55m-.55 1.7-.5 1.55m-.55 1.7-.5 1.55m-.55 1.7-.46 1.46m-1.28 .23-1.55-.5m-1.7-.55-1.55-.5m-1.7-.55-1.55-.5M6 3h8.5v14.5H6z',
    'camera-grid': 'M4.5 4.5h15v15h-15zM12 4.5v15M4.5 12h15',
    'zoom-in': 'M15.8 15.8 21 21m-3-10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0Zm-10.5 0h6m-3-3v6',
    'zoom-out': 'M15.8 15.8 21 21m-3-10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0Zm-10.5 0h6',
    'glass-book': 'M12 6.8A9.5 9.5 0 0 0 2.6 5v13a9.5 9.5 0 0 1 9.4 1.8 9.5 9.5 0 0 1 9.4-1.8V5A9.5 9.5 0 0 0 12 6.8Zm0 0v13',
    'glass-branch': 'm6.9 17.1 4-5.8m2.9-3.8 2.6-3.2m-3.2 6 5.5 1.1M7.4 19.1a2.1 2.1 0 1 1-4.2 0 2.1 2.1 0 1 1 4.2 0Zm6.8-9.8a2.1 2.1 0 1 1-4.2 0 2.1 2.1 0 1 1 4.2 0ZM20 3a2 2 0 1 1-4 0 2 2 0 1 1 4 0Zm2 8.9a2 2 0 1 1-4 0 2 2 0 1 1 4 0Z',
    'glass-close': 'm10 7-5 5 5 5m-5-5h14m1-6.5v13',
    salt: 'm3 8 9-4 9 4-9 4-9-4zm0 4 9 4 9-4M3 16l9 4 9-4',
    orbit: 'M3 7h12v10H3zm12 3 6-3v10l-6-3M7 12h4m-2-2v4',
    help: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm-2.6-11a2.6 2.6 0 1 1 4 2.2c-1 .6-1.4 1.1-1.4 2.1m0 3h.01',
    chevron: 'm9 5 7 7-7 7',
    fullscreen: 'M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5',
    'fullscreen-exit': 'M4 9h5V4m6 0v5h5M9 20v-5H4m16 0h-5v5',
  };

  const tabSlotByAction = {
    inspect:{side:'left', row:4},
    article:{side:'right', row:0},
    map:{side:'left', row:1},
    'map-return':{side:'left', row:1},
    kinship:{side:'left', row:2},
    periodic:{side:'left', row:2},
    align:{side:'left', row:0},
    plant:{side:'right', row:2},
  };
  const tabWidth = 42;
  const tabHeight = 32;
  function tabSlot(action, disabled = false, placement=tabSlotByAction[action]) {
    const {side,row}=placement;
    const width = action === 'align' ? 24 : tabWidth;
    const height = action === 'align' ? 23 : tabHeight;
    return {action, side, width, height, disabled,
      x:side === 'right' ? 88 : -88 - width, y:-110 + row * 38 + (tabHeight-height) / 2};
  }

  let selected;
  let kinshipTrip, kinshipSession;
  let openPaper;
  let paperCorrection;
  let gridPull;
  let gridClickSuppressionUntil=0;
  let webglPapers = new Set();
  let inkSheets = [];
  let inkCards = [];
  const inkMask = new WeakMap();
  const journals = new Map();
  // The personal reader is a live spread only. It has no catalogue placement,
  // reading progress, discovery status or URL to store with the journals.
  let personalSession;
  // A route or camera change can persist before article modules finish loading.
  const restoringJournals = new Map();
  let restoringActive;
  let journalTug;
  const foldingPapers = new Set();
  const paperFrames = new Map();
  let poseSaveTimer;
  let view = 'desk';
  let gesture;
  let handledPointer;
  let stack;
  let pointer;
  let edgeFrame;
  let noticeTimer;
  let catalogMode = 'all';
  let highest = 0;
  let tableRenderer;
  let salt;
  let articleRun = 0;
  let pendingArticle;
  let returnToSalt = false;
  let bodyFrame = 0;
  let throwFlight;
  let leafMotion;
  let carrySupports = [];
  const paintedCards = new WeakMap();
  let tabContent = '';
  let tabPose;
  let tabOpen = false;
  let tabTransition;
  let tabBlocked;
  let hideZoomForPaper = false;
  let hideZoomForHelp = false;
  let hideZoomForPersonal = false;
  let hideZoomForMap = false;
  let hideZoomForBook = false;
  let bookCamera;
  let mappedArticle;
  let syncZoomPanel;


  const {readStore, writeStore, savePositions, restoreCards} = window.createDeskState({
    storage, placements, cards, byId, seeds, contactsDemo, addCard, drawCards,
    desk: {
      get bookBatch() { return bookBatch; },
      get journalTug() { return journalTug; },
      undoFolded(id,before,after) {
        const card=cards.find(item=>item.id===id);
        if(card && foldedSpreads.has(card))return familyUndo(id,before,after[0]-before[0],after[1]-before[1]);
      },
      get gridPull() { return gridPull; },
      get woodCargo() { return woodCargo; },
      get bookDrag() { return bookDrag; },
    },
    recoverStations() {
      if (recoverStationMove(woodMoveKey,woodPose)) syncWoodPose();
      if (recoverStationMove(bookMoveKey,bookPose)) syncBookPose();
    },
    introductionObstacles() {
      return [bookMotionBounds(),packageLabel,mapSurface(),...periodicFootprints(),woodRect].filter(Boolean);
    },
  });

  const seen = readStore(progressKey);
  const discovery = readStore(discoveryKey);
  const plantSpecies = window.NOMAD_TABLE_PLANT_MODELS ?? {};
  const {create:createPlantings, storageKey:plantingKey, bounds:plantBounds} = window.NomadTablePlanting;
  const plantings = createPlantings(plantSpecies, readStore(plantingKey), state => {
    try { storage.setItem(plantingKey, JSON.stringify(state)); return true; }
    catch { return false; }
  });
  let plantedLayout = plantings.layout(woodRect);
  let visiblePlantings = plantedLayout;
  let renderedPlantings = [];
  let plantMode;
  let plantPreview = null;
  const { thumb, cardPrintData, presentCardPrint, syncMeshPrint, scheduleFlatPrints, scheduleArtwork, printFailed, resetFailedPrints } =
    window.createDeskPrints({
      byId, catalogueRoot, displayTitle, secondaryName, locale, labelFor, printedNames,
      seen, $, nodes, readyMeshes, cards, viewport, drawCards,
      desk: {
        get camera() { return camera; },
        get selected() { return selected; },
        get tableRenderer() { return tableRenderer; },
      },
    });

  let cardSweep;
  let sweepClick;

  // Keep the actual stack aligned for hit testing and hatch admission. Only
  // the displayed pose travels from the contact point to the moving hand.
  function sweepCardPose(card, now) {
    const target=cardSweep?.poses.get(card);
    if (!target?.origin || now===undefined || motion.matches) return target;
    const from=target.origin;
    const t=clamp((now-from.time)/155,0,1);
    if(t>=1){
      target.origin=undefined;
      return target;
    }
    animateBodies();
    const lift=1-(1-t)**3;
    const travel=t*t*(3-2*t);
    const turn=((target.angle-from.angle)%360+540)%360-180;
    return {
      x:from.x+(target.x-from.x)*travel,
      y:from.y+(target.y-from.y)*travel,
      angle:from.angle+turn*travel,
      elevation:from.elevation+(target.elevation-from.elevation)*lift,
      tiltX:from.tiltX*(1-lift), tiltY:from.tiltY*(1-lift)
    };
  }

  // Clip the pointer segment to the projected top face, including its corners.
  function sweepFaceEntry(from, to, face) {
    const winding = face.reduce((area, a, i) => {
      const b = face[(i + 1) % face.length];
      return area + a.x * b.y - a.y * b.x;
    }, 0);
    if (!Number.isFinite(winding) || Math.abs(winding) < .01) return;
    const sign = Math.sign(winding);
    let entry = 0, exit = 1;
    for (const [i, a] of face.entries()) {
      const b = face[(i + 1) % face.length];
      const side = p => sign * ((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x));
      const start = side(from), end = side(to);
      if (start < 0 && end < 0) return;
      if (start < 0) entry = Math.max(entry, start / (start - end));
      if (end < 0) exit = Math.min(exit, start / (start - end));
      if (entry > exit) return;
    }
    return entry;
  }

  function updateCardSweep(point, now) {
    const sweep = cardSweep;
    if (!sweep.moved && Math.hypot(point.x - sweep.from.x, point.y - sweep.from.y) < 4) return;
    sweep.moved = true;
    const contacts = [];
    for (const card of cards) {
      if (sweep.poses.has(card) || card.bookPull || card.bookGrow || bookBlock(card) ||
          placements.location(card.id)?.kind !== 'desk') continue;
      const pose = displayedPose(card);
      const surface = cardRest.face(card, pose);
      const face = surface.points.map(vertex => camera.toScreen(vertex, surface.heightAt(vertex)));
      const entry = sweepFaceEntry(sweep.from, point, face);
      if (entry !== undefined) contacts.push({card, pose, entry});
    }
    contacts.sort((a, b) => a.entry - b.entry || b.pose.elevation - a.pose.elevation || b.card.z - a.card.z);
    if (!sweep.poses.size && contacts.length) sweep.heading = contacts[0].card.angle;
    for (const {card, pose} of contacts) {
      const offset=landingOffset(card,now,false);
      const origin={...pose,time:now,x:card.x+(offset?.x??0),y:card.y+(offset?.y??0),angle:card.angle};
      sweep.poses.set(card, {origin});
      sweep.floor = Math.max(sweep.floor, pose.elevation);
    }
    const size = sweep.poses.size;
    let index = 0;
    for (const [card, pose] of sweep.poses) {
      const elevation = sweep.floor + (size - index) * cardDepth;
      const at = camera.toWorld(point, elevation);
      Object.assign(pose, {x:at.x + (index % 3 - 1) * 2, y:at.y + (index % 5 - 2) * 2,
        angle:sweep.heading + [0,1.2,-1.6,.5,1.7,-1.3,.9,-.7][index % 8], elevation});
      index++;
    }
    sweep.from = point;
    sweep.trail.push({...point, time:now});
    while (sweep.trail.length > 2 && now - sweep.trail[0].time > 105) sweep.trail.shift();
    if (size) animateBodies();
  }

  function finishCardSweep(point, now, commit) {
    const sweep = cardSweep;
    if (!sweep) return;
    // A short flick can finish during pickup. Continue from the last visible
    // pose with the existing landing animation, keeping throw velocity intact.
    const visible=new Map();
    if(commit)for(const card of sweep.poses.keys())visible.set(card,sweepCardPose(card,now));
    cardSweep = undefined;
    sweepClick = {id:sweep.id,time:now};
    if (viewport.hasPointerCapture(sweep.id)) viewport.releasePointerCapture(sweep.id);
    if (!sweep.poses.size) return;
    animateBodies();
    if (!commit) return;

    const group = [...sweep.poses.keys()].filter(card => cards.includes(card) && !card.bookPull && !bookBlock(card));
    if (!group.length) return;
    const first = sweep.trail[0], last = sweep.trail.at(-1);
    const duration = Math.max(16, last.time - first.time);
    const screenSpeed = Math.hypot(last.x - first.x, last.y - first.y) / duration;
    const at = camera.toWorld(point);
    const start = camera.toWorld(first);
    const end = camera.toWorld(last);
    const fast = screenSpeed > .55 && now - last.time < 95;
    const dx = end.x - start.x, dy = end.y - start.y;
    const distance = Math.hypot(dx, dy) || 1;
    const reach = fast ? Math.min(380, distance / duration * 155) : 0;
    const highestBefore = highest;
    for (const [index, card] of group.entries()) {
      const {x,y,angle,elevation} = sweep.poses.get(card);
      Object.assign(card, {x,y,angle,tiltX:0,tiltY:0,turn:undefined,
        landing:{elevation,tiltX:0,tiltY:0,start:now}, z:highestBefore + group.length - index});
    }
    highest += group.length;
    if (trySweepHatch(group,point)) {
      savePositions();
      return;
    }
    for (const [index, card] of group.entries()) {
      const side = index % 2 ? -1 : 1;
      const spread = fast ? side * (18 + (index % 5) * 21) : (index % 3 - 1) * 3;
      const forward = reach * (.7 + (index % 4) * .16);
      const x = at.x + (dx * forward - dy * spread) / distance + (index % 3 - 1) * 2;
      const y = at.y + (dy * forward + dx * spread) / distance + (index % 5 - 2) * 3;
      if (fast) card.angle += spread / 4;
      const from=visible.get(card);
      if (!motion.matches) {
        card.landing.elevation=from.elevation;
        const turn=((from.angle-card.angle)%360+540)%360-180;
        landingOffsets.set(card, {x:from.x-x,y:from.y-y,angle:turn,start:now,drop:!fast && !sweep.poses.get(card).origin});
      }
      Object.assign(card, {x,y});
      settleAtRoots(card, now);
    }
    savePositions();
  }

  window.addEventListener('pointerdown', event => {
    if (cardSweep && viewport.contains(event.target)) {
      event.preventDefault();
      event.stopImmediatePropagation();
      return;
    }
    sweepClick = undefined;
    const mouse = event.pointerType === 'mouse' && event.ctrlKey && !event.altKey && !event.shiftKey && !event.metaKey;
    const touch = event.pointerType === 'touch' && sweepTouchHeld();
    if (event.button !== 0 || !(mouse || touch) || cardSweep || gesture || pointers.size ||
        camera.terrainSurface || plantMode || !viewport.contains(event.target) ||
        event.target.closest('dialog,.glass-panel,.terrain-editor,[data-board-interactive],a,button:not(.board-card)')) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    camera.stop();
    clearStack();
    const point = scenePoint(event);
    const now = performance.now();
    cardSweep = {id:event.pointerId,from:point,trail:[{...point,time:now}],poses:new Map(),
      floor:liftHeight,heading:0};
    viewport.setPointerCapture(event.pointerId);
  }, {capture:true});

  window.addEventListener('pointermove', event => {
    if (cardSweep?.id !== event.pointerId) return;
    event.stopImmediatePropagation();
    if (!(event.buttons & 1)) finishCardSweep(undefined, performance.now(), false);
    else updateCardSweep(scenePoint(event), performance.now());
  }, {capture:true});

  for (const name of ['pointerup','pointercancel','lostpointercapture']) window.addEventListener(name,event => {
    if (cardSweep?.id !== event.pointerId || name === 'lostpointercapture' && event.target !== viewport) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    const now = performance.now(), point = scenePoint(event);
    const commit = name === 'pointerup' && event.button === 0;
    if (commit) {
      if (point.x !== cardSweep.from.x || point.y !== cardSweep.from.y) updateCardSweep(point,now);
    }
    finishCardSweep(point, now, commit);
  }, {capture:true});

  window.addEventListener('click', event => {
    if (!sweepClick || !event.detail || performance.now() - sweepClick.time > 500 ||
        event.pointerId > 0 && event.pointerId !== sweepClick.id) return;
    sweepClick = undefined;
    event.preventDefault();
    event.stopImmediatePropagation();
  }, {capture:true});
  window.addEventListener('contextmenu', event => {
    if ((cardSweep || sweepClick && performance.now() - sweepClick.time < 500) && event.ctrlKey) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  }, {capture:true});
  window.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || !cardSweep) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    finishCardSweep(undefined, performance.now(), false);
  }, {capture:true});
  // The book is created before the editor. Provide the validated rows for
  // restoreBinding without acquiring a second writable copy of the desk.
  function readInitialPockets() {
    if (contactsDemo || !window.NomadPersonal) return [];
    try {
      return window.NomadPersonal.decode(storage.getItem('nomad101.personal.v1'))
        .filter(row => row.kind==='card' && row.card===true && row.inBook===true);
    } catch {
      // The editor surfaces the existing error and protects the original.
      return [];
    }
  }
  let initialPockets = readInitialPockets();
  const bookChoices = [
    {id:'atlas', title:{ru:'Атлас',en:'Atlas',es:'Atlas',id:'Atlas'}},
    {id:'recipes', title:{ru:'Рецепты',en:'Recipes',es:'Recetas',id:'Resep'}},
    {id:'diary', title:{ru:'Дневник',en:'Diary',es:'Diario',id:'Jurnal'}},
  ];
  const activeBookKey = `${positionKey}.book-binding.v1`;
  const firstBook = contactsDemo || protectedRestore ? undefined : readStore(activeBookKey).bookId;
  let activeBookId = bookChoices.some(book => book.id === firstBook) ? firstBook : 'atlas';
  const bookTitle = (book, language=locale.current().primary) => book.title[language] ?? book.title.en;
  const bookViews = new Map();
  function activeBookBinding(binding=window.NomadBookBinding.current(activeBookId)) {
    const book = bookChoices.find(book => book.id === activeBookId);
    return book.id === 'atlas' ? binding : {...binding,cover:book.id,title:bookTitle(book)};
  }

  const personalBook = contactsDemo ? undefined : {
    get id() { return activeBookId; },
    rows: (id=activeBookId) => (initialPockets ?? window.NomadPersonal?.bookCards?.() ?? [])
      .filter(row => (row.bookId ?? 'atlas') === id),
    take(id, pose) {
      if (bookBatch || bookInsertion || collectionBook.snapshot.animating) return false;
      return window.NomadPersonal?.takeFromBook?.(id,pose) ?? false;
    },
    face(row) {
      const scale = compact() ? .25 : .5;
      return window.NomadPersonalCard.face(row,locale.current().primary,scale);
    },
  };

  function selectBook(id) {
    if (id === activeBookId) return true;
    if (!bookChoices.some(book => book.id === id) || openingSceneBusy() || objectTools.editing ||
        collectionBook.editionChanging) return false;
    const visible = collectionBook.bindingState();
    bookViews.set(activeBookId, visible);
    const next = {...(bookViews.get(id) ?? {category:'all',page:0,slot:null}),open:visible.open,bookId:id,underlay:visible.open ? bookUnderlay : undefined};
    try {
      if (!protectedRestore && storage.setItem(activeBookKey,JSON.stringify(next)) === false) return false;
    } catch { return false; }
    activeBookId = id;
    window.NomadBookBinding.select(id);
    stableBookSupports = undefined;
    collectionBook.changeBook(next,activeBookBinding());
    refreshBookEligibility();
    refreshDeckTrigger();
    syncSceneFoldHandles();
    drawCards();
    navigation.persist();
    return true;
  }

  function personalBookChanged(id) {
    collectionBook.refresh();
    if (personalBook.rows().some(row => row.id === id)) {
      visitCollectionBook(id);
    } else {
      // Leave the open book on the desk, but let the editor own the focus.
      framing.leave();
      releaseBookFocus();
      if (view === 'book') setView('free');
    }
    navigation.persist();
  }

  // Older saves could retain the camera at the previous card or at a different
  // screen size. Repair only an active personal pocket outside the usable frame.
  function restorePersonalPocketFrame() {
    if (view!=='book' || !collectionBook.open || !collectionBook.active || camera.flying ||
        binding.category!=='personal' || !Number.isInteger(collectionBook.selectedSlot)) return;
    const pocket=collectionBook.pocketRect(collectionBook.selectedSlot);
    if (!pocket) return;
    const p=camera.toScreen({x:pocket.x+pocket.width/2,y:pocket.y+pocket.height/2},pocket.cardElevation??pocket.elevation);
    const frame=articleFrame();
    if (p.x>=frame.x && p.x<frame.x+frame.width && p.y>=frame.y && p.y<frame.y+frame.height) return;
    camera.set(bookOverviewPose());
    navigation.persist();
  }
  const camera = window.NomadTableCamera.create(world, ground, viewport, motion, showZoom);
  const personalHome=()=>camera.fit({x:-6700,y:-6300,width:700,height:600},visibleFrame(),1.05,
    {zoomTilt:0,side:0,manualPitch:0,roll:0});
  const noteBounds=n=>{
    const r=Math.hypot(n.halfX,n.halfY);
    return {x:n.x-r,y:n.y-r,width:2*r,height:2*r};
  };
  const deskObstacles=()=>[...paperFootprints(),...cards.map(c=>({x:c.x-180,y:c.y-180,width:360,height:360})),
    ...(woodNotes?.loads?.()??[]).map(noteBounds)];
  const space=window.NomadSpace.create({camera,viewport,storage,locale,notice,getHome:personalHome,
    invalidate:()=>tableRenderer?.invalidate(),
    obstacles:()=>[woodBounds(),mapPose.bounds(mapFoot(),getMapPose()),periodicBounds(),collectionBook.snapshot.bounds,
      packageLabel,...deskObstacles(),...(window.NomadPersonal?.loads?.()??[]).map(noteBounds),
      ...plantedLayout.map(plantBounds),...(deck?.surfaces()??[])].filter(Boolean),
    onChange:()=>{drawCards();navigation.persist();},onJump:()=>{setView('free');navigation.persist();}});
  const sceneFoldHandles = window.NomadSceneFoldHandles.create({world,camera,motion,ids:['map','book','periodic'],
    onClose(id) {
      if (id === 'periodic') return togglePeriodicFold(!periodic.folded);
      if (id === 'map') toggleMapFold();
      if (id === 'book' && !collectionBook.snapshot.animating) {
        if(collectionBook.open)closeCollectionBook();
        else visitCollectionBook();
      }
    },
    onFeedback(id,state) {
      if (id === 'periodic') {
        periodic?.setCrystalProgress(state.progress);
        return;
      }
      if (id === 'book') {
        viewport.toggleAttribute('data-book-strap-highlight',state.highlighted);
        if(!collectionBook.open){collectionBook.previewClasp(state);return;}
      }
      tableRenderer?.setSceneGrip(id,state);
      syncSceneFoldHandles();
    },
  });
  function pickSpacePanel(screen) {
    const {left,top}=viewport.getBoundingClientRect();
    const index=tableRenderer?.pickSpacePanel?.({x:screen.x-left,y:screen.y-top});
    return Number.isInteger(index)?space.panelObjects()[index]:undefined;
  }
  const objectTools = window.NomadWorldObjectTools.create({
    viewport,world,camera,motion,notice,language:() => locale.current().primary,
    onChange() {
      const preview=objectTools.preview;
      space.previewPanel(preview?.spacePanel?preview:undefined);
      if (syncObjectPoses()) drawCards();
      else syncPlanting();
      updateDock();
    },
    adapter: {
      grips:()=>tableRenderer?.objectGrips,
      onSelect(item) {
        if (item.id === bookStationId && collectionBook.open) activateBook();
        else releaseBookFocus();
      },
      objects:() => [
        ...(tableRenderer ? visiblePlantings : []),
        ...(periodic?.folded ? [] : [periodicObject()]),
        ...(canSelectBook() ? [bookObject()] : []),
        ...(tableRenderer && !mapChanging ? [mapObject()] : []),
        ...(woodPose ? [woodObject()] : []),
        ...(tableRenderer ? space.panelObjects() : []),
      ],
      retainedObject(id) {
        return id === mapId && tableRenderer ? mapObject() : undefined;
      },
      title(item) {
        if (item.id === bookStationId) return t('book.title');
        if (item.id === periodicId) return $('[data-periodic-board] h2').textContent;
        if (item.id === mapId) return t('map.world');
        if (item.id === woodId) return woodLabel();
        if (item.spacePanel) return locale.current().primary==='ru'?'Панель':'Panel';
        return displayTitle(byId.get(item.cardId));
      },
      footprint(item) {
        if (item.id === bookStationId) {
          const box = collectionBook.open ? bookLayout.pageBounds(bookOrigin) : bookCover;
          const base = window.NomadTableStationPose.center(box);
          const centre = bookPose.point(base,bookCandidate(item));
          return {...centre,width:box.width,height:box.height,yaw:item.yaw,z:.2};
        }
        if (item.id === periodicId) return {...item,width:periodicRect.width,height:periodicRect.height,
          yaw:item.yaw+periodicRect.angle,z:.2};
        if (item.id === mapId) return {...item,z:.2};
        if (item.id === woodId || item.spacePanel) return item;
        const diameter = Math.max(24,item.height*.58);
        return {...item,width:diameter,height:diameter,round:true,z:item.z+.15};
      },
      contains(item,screen) {
        if(item.spacePanel)return pickSpacePanel(screen)?.id===item.id;
        const shape=this.footprint(item);
        const point=camera.toWorld(screen,item.z);
        if (item.cardId && tableRenderer?.pickPlant(screen)?.id===item.id) return true;
        const a=shape.yaw*Math.PI/180,dx=point.x-shape.x,dy=point.y-shape.y;
        return Math.abs(dx*Math.cos(a)+dy*Math.sin(a))<=shape.width/2 &&
          Math.abs(dy*Math.cos(a)-dx*Math.sin(a))<=shape.height/2;
      },
      pick(screen) {
        const panel=pickSpacePanel(screen);
        if(panel)return panel;
        if (bookAt(screen)) return bookObject();
        const plant = tableRenderer?.pickPlant(screen);
        if (plant && visiblePlantings.some(item=>item.id===plant.id)) return plant;
        if (!periodic?.folded && periodicPose.hit(screen,camera,periodicRect,periodicDisplayPose)) return periodicObject();
        if (woodPose?.hit(screen,camera,woodStock(woodDisplayPose),woodDisplayPose)) return woodObject();
        if (tableRenderer && !mapChanging && mapPose.hit(camera.toWorld(screen,mapFoot().elevation),mapFoot(),getMapPose())) return mapObject();
      },
      blockReason(item,mode) {
        if (item.id === bookStationId) {
          if (bookInsertion || bookBatch || throwFlight || collectionBook.open && !bookClear(bookPose.pose,true)) return 'occupied';
          if (mode === 'rotate' && !bookClear(bookPose.pose,false)) return 'occupied';
        }
        if (item.id === periodicId && !periodicClear(periodicPose.pose)) return 'occupied';
        if (item.id === mapId) {
          if (mapChanging || !mapClear(mapPacked)) return 'occupied';
        }
        if (item.id === woodId && !woodCargo && (throwFlight || bookInsertion || collectionBook.snapshot.animating || mapChanging)) return 'occupied';
      },
      prepare(item,mode) {
        if (item.id === bookStationId && !collectionBook.open && mode === 'move') {
          if (mapChanging) return 'occupied';
          startBookDrag();
        }
        if (item.id !== woodId) return;
        woodCargo = captureWoodCargo();
        if (!woodCargo) return 'occupied';
      },
      trim(item,corner,delta) {
        return window.NomadWoodCargo.resize(item,corner,delta,item.spacePanel?{board:item,cargo:[]}:woodCargo);
      },
      resizeHeight(item,steps) {
        return window.NomadWoodCargo.resizeHeight(item,steps);
      },
      valid(item) {
        if (item.spacePanel) return Boolean(space.checkPanel(item));
        if (item.id === bookStationId) return bookClear(bookCandidate(item),true);
        if (item.id === mapId) return !mapChanging && mapClear(mapPacked,mapCandidate(item));
        if (item.id === woodId) return Boolean(woodCargo && woodTarget(woodCandidate(item)).ok);
        return item.cardId ? plantClear(item) : item.id !== periodicId || periodicClear(periodicCandidate(item));
      },
      site(screen,item,gesture) {
        if (!item.cardId && !viewport.contains(document.elementFromPoint(screen.x,screen.y))) return;
        const z = gesture?.z ?? item.z;
        const point = camera.toWorld(screen,z);
        let target = {...item,x:point.x-(gesture?.offset?.x ?? 0),y:point.y-(gesture?.offset?.y ?? 0)};
        if (gesture?.guides && !item.cardId) {
          const anchors=item.id===woodId && woodCargo?.riders.length
            ? {objects:()=>this.objects().filter(o=>o.surfaceId!=='wood'),footprint:o=>this.footprint(o)}
            : this;
          const snap=window.NomadWorldObjectTools.snapMove(target,anchors,camera,next=>this.valid(next) && next);
          target=snap.pose;
          gesture.guides=snap.guides;
        }
        if (item.id === bookStationId && bookDrag && target.yaw===bookPose.pose.yaw) return moveBookDrag(target);
        if (!item.cardId) return this.valid(target) ? target : undefined;
        const at = camera.toScreen(target,z);
        const {plant} = plantSite(at,item);
        if (!viewport.contains(document.elementFromPoint(screen.x,screen.y))) plant.blocked=true;
        if (gesture?.guides && !plant.blocked) {
          const snap=window.NomadWorldObjectTools.snapMove(plant,this,camera,next=>{
            const result=plantSite(camera.toScreen(next,plant.z),item).plant;
            return !result.blocked && Math.hypot(result.x-next.x,result.y-next.y)<.1 && result;
          });
          gesture.guides=snap.guides;
          return snap.pose;
        }
        return plant;
      },
      commit(item) {
        if (item.spacePanel) return space.editPanel(item);
        if (item.id === bookStationId) {
          const candidate = bookCandidate(item);
          if (bookDrag) return commitBookDrag(candidate);
          return commitBookPose(candidate);
        }
        if (item.id === periodicId) {
          const candidate = periodicCandidate(item);
          return periodicClear(candidate) ? periodicPose.commit(candidate) : undefined;
        }
        if (item.id === mapId) {
          const candidate = mapCandidate(item);
          if (mapChanging || !mapClear(mapPacked,candidate)) return;
          mapPose.update(candidate);
          return {saved:true};
        }
        if (item.id === woodId) return commitWood(woodCandidate(item));
        if (!plantClear(item)) return;
        const point = item.surfaceId === 'wood' ? woodPlantLocal(item) : item;
        const result = plantings.move({...item,...point});
        if (result) plantedLayout = plantings.layout(woodRect);
        return result;
      },
    },
  });
  wood.className = 'table-wood';
  wood.setAttribute('aria-hidden','true');
  paintWood();
  ground.after(wood);
  const mapSheet = $('#map-sheet');
  const map = window.NomadTableMap.mount(mapSheet, {
    onUpdate: () => tableRenderer?.invalidate(),
  });
  const mapObjectActions = $('#map-object-actions');
  const mapWords = {
    unfold:['Разложить карту','Unfold map','Buka peta','Desplegar mapa'],
    blocked:['Освободи место для карты.','Clear a space for the map.','Kosongkan ruang untuk peta.','Despeja espacio para el mapa.'],
    failed:['Не удалось сложить карту.','The map could not be folded.','Peta tidak dapat dilipat.','No se pudo plegar el mapa.'],
    returnCard:['Вернуть на место','Return to original spot','Kembalikan ke tempat semula','Volver a su sitio'],
    returnOccupied:['Исходное место занято. Карточка осталась здесь.','The original spot is occupied. The card stayed here.','Tempat semula terisi. Kartu tetap di sini.','El sitio original está ocupado. La ficha sigue aquí.'],
    transferUnavailable:['Не удалось сохранить перенос карточки.','Could not save the card move.','Pemindahan kartu tidak dapat disimpan.','No se pudo guardar el traslado de la ficha.'],
    moveHint:['Выбери место и отпусти. Клавиши со стрелками двигают карту.','Pick a spot and release. Arrow keys move the map.','Pilih tempat lalu lepas. Gunakan tombol panah untuk menggeser peta.','Elige un lugar y suelta. Las flechas mueven el mapa.'],
    rotateHint:['Проведи вокруг карты. Стрелки поворачивают её.','Trace around the map. Arrow keys turn it.','Geser mengelilingi peta. Gunakan tombol panah untuk memutarnya.','Desliza alrededor del mapa. Las flechas lo giran.'],
  };
  const mapText = key => mapWords[key][['ru','en','id','es'].indexOf(locale.current().primary)] ?? mapWords[key][0];
  const foldHandleCopy = {
    clasp:['Открыть книгу · нажми или потяни застёжку вправо','Open book · tap or pull the clasp right','Buka buku · ketuk atau tarik pengait ke kanan','Abrir libro · pulsa o tira del cierre hacia la derecha'],
    map:['Сложить карту · нажми или потяни уголок внутрь','Fold the map · tap or pull the corner inward','Lipat peta · ketuk atau tarik sudut ke dalam','Plegar el mapa · toca la esquina o tira de ella hacia dentro'],
    book:['Потяни язычок к середине, чтобы закрыть журнал','Pull the tab inward to close the journal','Tarik tab ke tengah untuk menutup jurnal','Tira de la pestaña hacia el centro para cerrar el diario'],
  };
  const periodicFootprints = () => [periodicContactSurface()];
  const periodicSupports = () => [{...contactSurface(periodicContactSurface(), 'periodic'), walkable: true}];
  const { tableSurfaces, supportsCard, heldPose, coveringPull, arrangeBoards,
    contactSurface, contactSolids, nudgeBody, invalidateRest, refreshLeafStack } =
    window.createDeskContacts({
      cards, cardRest, cardDepth, surfacePoint, clamp, motion, packageLabel, mapSurface,
      periodicFootprints, periodicSupports, bookSupports, paperFootprints,
      animateBodies, touchesBookMotion, hasOpenJournal,
      desk: {
        get toolSolids() { return tableRenderer?.toolSolids?.() ?? []; },
        noteLoads: () => [...(woodNotes?.loads?.() ?? []), ...(window.NomadPersonal?.loads?.() ?? [])],
        get terrainRevision(){return space.terrain?.();},
        get terrainSupports(){return space.terrainSupports;},
        get spacePanels(){return deck ? [...space.panels(),...deck.surfaces()] : space.panels();},
        get woodRect() { return woodRect; },
        get collectionBook() { return collectionBook; },
        get bookSlide() { return bookSlide; },
        get bookDrag() { return bookDrag; },
        get gesture() { return gesture; },
        get throwFlight() { return throwFlight; },
        get stack() { return stack; },
        get salt() { return salt; },
      },
    });

  let activeSpecimen;
  let broughtSpecimen;
  const elementSpecimens = window.NomadElementSpecimens.catalog(t);
  let periodicVisible = false;
  const periodicObserver = new IntersectionObserver(([entry]) => {
    if (entry.target !== periodic.element) return;
    periodicVisible = entry.isIntersecting;
    periodic.element.inert = !periodicVisible && view !== 'periodic';
    updateDock();
  }, {root:viewport});

  const framing = window.NomadFraming({camera,toolbox,frame:articleFrame,
    invalidate:()=>tableRenderer?.invalidate(),
    language:() => locale.current().primary, go:(id,back) => back ? navigation.go({card:id}) : showCardOnMap(id)});

  function mountPeriodic() {
    periodicVisible = false;
    periodic = window.NomadPeriodicBoard.create({world, storage, rect:periodicSurface(), t,
      language:() => locale.current().primary, specimens:elementSpecimens,
      canBring:canBringPeriodicCard, onBring:bringPeriodicCard,
      articles:elementArticles, onArticle:id => {
        const article = byId.get(id);
        if (bringPeriodicCard({id, number:article.atomicNumber})) requestPaper('article',false,false,true);
      },
      onCrystal:pose => tableRenderer?.setPeriodicCrystal(pose)});
    light.applyPaperDirection(periodic.element, periodicSurface().angle);
    periodic.element.inert = true;
    periodicObserver.observe(periodic.element);
  }
  mountPeriodic();

  const mapTools = $('#map-tools');
  const physics = window.NomadTablePhysics.create({ cards, fixed: card => hasOpenJournal(card.id) && !(gesture?.mode==='card' && gesture.card===card),
    onChange: drawCards, onSettled: savePositions });
  salt = window.NomadSaltTable?.mount({storage,
    world, viewport, context: $('#salt-context'), camera, motion, mapRect,
    onRender: snapshot => tableRenderer?.setSalt(snapshot),
    onFocus: pin => { if (openPaper?.backToSalt && view === 'paper') foldPaper(false); openSalt(pin); },
    onArticle: () => {
      select(getCard(salt.id));
      returnToSalt = true;
      requestPaper('article',false,false,true);
    },
    onReturn: { carry: () => carrySalt(), attach: attachSalt, pack: () => packSalt() },
  });
  const navigation = window.NomadTableNavigation.create({captureScene, protectedRestore:()=>protectedRestore, resumeScene:()=>workspace?.resume, onPersist:scene=>workspace?.schedule(scene), showScene: showRouteScene, showOverlay: showCatalog});
  world.addEventListener('collection-book-edition', () => queueMicrotask(() => navigation.persist()));
  const bookBindingKey = activeBookKey;
  let bindingReady = false;
  let lastBookProgress = 0;
  let bookUnderlay;
  let bookSlide;
  let bookInsertion;
  let bookBatch;
  window.NomadBookBinding.select(activeBookId);
  const collectionBook = window.NomadCollectionBookController.create({
    world, dock:toolbox, origin:bookOrigin, entries:articles.length, placements, personalBook, station:bookPose,
    initialBinding:activeBookBinding(),
    unproject:(point, z) => camera.toWorld(point, z),
    articleFor:id => byId.get(id), thumb, titleFor:displayTitle,
    printFor:cardPrintData, t,
    onOpen:visitCollectionBook, onClose:closeCollectionBook,
    onBindingChange(binding) {
      if (bindingReady && !protectedRestore) writeStore(bookBindingKey,{...binding,bookId:activeBookId,underlay:binding.open ? bookUnderlay : undefined});
    },
    onPocketPointerDown:beginBookExtract,
    onActivate:activateBook,
    onSelect:activateBook,
    place:slot => selected && parkCard(selected, slot, 'accessible-action'),
    withdraw:id => returnFromBook(id),
    locate:id => goToCard(id),
    paint(snapshot) {
      tableRenderer?.setCollectionBook(snapshot);
      if (snapshot.open !== lastBookProgress) queueMicrotask(() => {
        syncSceneFoldHandles();
        openings.reconsider();
      });
      if (snapshot.open === lastBookProgress) return;
      lastBookProgress = snapshot.open;
      if (throwFlight || cards.some(card => touchesBookMotion(card))) drawCards();
    },
  });
  window.addEventListener('nomad:binding-change',event=>{
    stableBookSupports=undefined;
    collectionBook.setBinding(activeBookBinding(event.detail));
    drawCards();
    syncSceneFoldHandles();
  });
  const openings = window.NomadTableDeferredUnfold.create({
    world, viewport, camera, language:() => locale.current().primary,
    cards:() => [...nodes.values()].map(node => node.getBoundingClientRect()),
    visibleFrame:articleFrame,
    busy:openingSceneBusy,
  });
  function openingSceneBusy(deckDraws) {
    return Boolean(gesture || pointers.size || objectTools.editing || catalog.open || plantMode ||
      mapChanging || mapTravel || bookSlide || bookBatch || bookInsertion || collectionBook.snapshot.animating ||
      (throwFlight && !deckDraws?.has(throwFlight.card)) || leafMotion || paperFrames.size ||
      cards.some(card => card.bookPull || (card.landing && !deckDraws?.has(card))) ||
      visiblePapers().some(panel => panel.growth?.animating));
  }
  const sameAnchor = (a,b) => a.x === b.x && a.y === b.y && a.yaw === b.yaw;
  const worldOverlap = (a,b) => window.NomadTableContact.overlaps(contactSurface(a),contactSurface(b));
  const bookWorldFootprint = () => bookPose.support(collectionBook.open ? bookMotionFootprint : bookCover,bookDisplayPose);

  const bookActions = window.NomadCollectionActions.mount({
    dock:toolbox, run:startBookBatch, cancel:cancelBookBatch, t,
  });
  light.applyPaperDirection($('#collection-book'),bookDisplayPose.yaw);

  function applyLanguage() {
    labelUndo();

    savePositions();
    navigation.persist();
    location.reload();
  }
  document.addEventListener('nomad-languages-apply', applyLanguage);
  window.addEventListener('storage', event => { if (event.key === 'nomad101.locale.v1') applyLanguage(); });

  function icon(name, engraved = false) {
    const path = symbols[name];
    const relief = engraved
      ? `<path d="${path}" transform="translate(0 -.55)" stroke="#443826" stroke-width="2.05" opacity=".72"/><path d="${path}" transform="translate(0 .55)" stroke="#fff8e1" opacity=".48"/>`
      : '';
    return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${relief}<path d="${path}"/></svg>`;
  }

  function showZoom(zoom) {
    cameraControls.paintZoom(zoom);
    map.setZoom(zoom);
    if (!tableRenderer && map.wantsTiles) map.tiles.update(mapFootprint());
    updateMapTools();
    objectTools.paint(!plantMode && !catalog.open);
    syncPeriodicGrip();
    openings.paint();
    openings.reconsider();
    if (selected) updateOcclusionOutline();
    salt?.place();
    tableRenderer?.invalidate();
    if (!tableRenderer) window.NomadSceneFPS?.flat();
    if (inkSheets.length) syncPaperInk();
    scheduleArtwork();
    scheduleFlatPrints();
    workspace?.schedule();
    for(const panel of journals.values())panel.growth?.followCamera?.();
    personalSession?.panel?.growth?.followCamera?.();
    if (workspace || journals.size) {
      clearTimeout(poseSaveTimer);
      poseSaveTimer = setTimeout(() => navigation.persist(), 340);
    }
  }

  function setupMobilePanels() {
    for (const [key, panel, label] of [[ 'zoom', zoomRuler, 'Zoom' ], [ 'dock', toolbox, 'Tools' ]]) {
      const handle = $(`[data-panel-toggle="${key}"]`, panel);
      const controls = handle.getAttribute('aria-controls').split(' ').map(id => document.getElementById(id));
      let collapsed = contactsDemo && key === 'zoom';
      const preference=key==='dock'&&!experiment&&!contactsDemo ? 'nomad101.dock.'+personal.prefix : null;
      if(preference)try{collapsed=sessionStorage.getItem(preference)==='1';}catch{}
      const update = () => {
        const hidden = collapsed || (mobileControls.matches && key === 'zoom' && (hideZoomForPaper || hideZoomForMap || hideZoomForBook || hideZoomForHelp || hideZoomForPersonal || Boolean(kinshipTrip?.foldScale)));
        panel.classList.toggle('is-panel-collapsed', hidden);
        handle.setAttribute('aria-expanded', String(!hidden));
        handle.setAttribute('aria-label', t(`table.${hidden ? 'expand' : 'collapse'}${label}`));
        handle.title = handle.getAttribute('aria-label');
        for (const control of controls) control.inert = hidden;
      };
      // Keep the focused text field from removing its toolbar row between down and click.
      if(key==='dock')handle.addEventListener('pointerdown',event=>{
        if(panel.contains(document.activeElement)&&event.button===0)event.preventDefault();
      });
      handle.addEventListener('click', () => {
        collapsed = handle.getAttribute('aria-expanded') === 'true';
        if(preference)try{sessionStorage.setItem(preference,collapsed?'1':'0');}catch{}
        if (key === 'zoom' && kinshipTrip) kinshipTrip.foldScale=false;
        if (key === 'zoom') hideZoomForPaper = hideZoomForMap = hideZoomForBook = hideZoomForHelp = hideZoomForPersonal = false;
        update();
        requestAnimationFrame(restorePaperFrame);
      });
      if (key === 'zoom') syncZoomPanel = update;
      mobileControls.addEventListener('change', update);
      update();
    }
  }

  function mine(id) {
    return Boolean(discovery[id] || ['seen', 'learned', 'verified'].includes(seen[id]) || placements.location(id)?.userStored);
  }
  function announceStatus() { $('#my-count').textContent = articles.filter(article => mine(article.id)).length; }

  function notice(message) {
    const status = $('#table-dock-status');
    clearTimeout(noticeTimer);
    status.textContent = message;
    noticeTimer = setTimeout(() => { status.textContent = ''; }, 3300);
  }

  function addCard(id, x, y, z = ++highest) {
    const article = byId.get(id);
    if (!article) return undefined;
    const card = { id, x, y, angle: 0, tiltX: 0, tiltY: 0, z, kind: article.type,
      vegetationKind: article.taxonomy?.family === 'Arecaceae' ? 'palm' : undefined };
    cards.push(card);
    highest = Math.max(highest, z);
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'board-card';
    button.dataset.card = id;
    button.dataset.kind = article.type;
    button.setAttribute('aria-pressed', 'false');
    const title = displayTitle(article);
    const scientific = secondaryName(article);
    button.setAttribute('aria-label', [title, scientific].filter(Boolean).join(', '));
    if (mine(id)) button.setAttribute('aria-description', t('table.saved'));
    button.innerHTML = `<span class="board-card-face" aria-hidden="true"><span class="board-card-placeholder">${escape(title)}</span></span>`;
    cardLayer.append(button);
    nodes.set(id, button);
    return card;
  }

  function animateBodies() {
    if (bodyFrame) return;
    bodyFrame = requestAnimationFrame(() => {
      bodyFrame = 0;
      drawCards();
    });
  }

  function settleAngles(now) {
    for (const card of cards) {
      const turn = card.turn;
      if (!turn || gesture?.caughtThrow && gesture.mode === 'pending' && gesture.card === card) continue;
      const elapsed = motion.matches ? turn.duration : Math.min(turn.duration, now - turn.start);
      applyAngles(card, turn.sample(elapsed));
      if (elapsed < turn.duration) animateBodies();
      else card.turn = undefined;
    }
  }

  function applyAngles(card, pose) {
    card.angle = pose.heading;
    card.tiltX = pose.tiltX;
    card.tiltY = pose.tiltY;
  }

  function visiblePapers() {
    const panels = [...journals.values(), personalSession?.panel, openPaper?.mode === 'tree' ? openPaper : undefined, gesturePaper, ...foldingPapers];
    return panels.filter(panel => panel && !panel.element.hidden);
  }

  function paperFootprints(exclude) {
    return visiblePapers().flatMap(panel => {
      if(panel.measuringFamily || panel.familyPreview?.carry || (exclude && exclude===panel)) return [];
      const { sheetBounds, progress, compact, elevation, footprints, feed, carrying } = panel.layout();
      const settled = panel.growth?.footprints() ?? [];
      const beneath=panel.rootBeneath;
      if (footprints) return [...footprints,...settled];
      // A moving sheet passes over cards and cannot simultaneously support them.
      if (carrying || progress <= .001 || !sheetBounds.height) return settled;
      if (feed && tableRenderer && progress<1) {
        const {nx,ny,travel}=feed;
        const width=Math.min(sheetBounds.width,travel*progress/Math.abs(nx));
        const height=Math.min(sheetBounds.height,travel*progress/Math.abs(ny));
        return [{...sheetBounds,beneath,x:sheetBounds.x+(nx<0?sheetBounds.width-width:0),y:sheetBounds.y+(ny<0?sheetBounds.height-height:0),
          width,height,elevation},...settled];
      }
      const width = sheetBounds.width * (compact ? 1 : progress);
      return [{ ...sheetBounds, beneath, width, height: sheetBounds.height * (compact ? progress : 1), elevation },...settled];
    });
  }

  let stableBookSupports;
  let supportsForProgress;
  function touchesBookMotion(card) {
    return window.NomadTablePhysics.overlapsRect(card,bookMotionBounds());
  }

  function bookSupports() {
    const progress = collectionBook.snapshot.open;
    if (stableBookSupports && supportsForProgress === progress) return stableBookSupports;
    supportsForProgress = progress;
    if (!progress && !collectionBook.open) bookUnderlay=undefined;
    // Fabric curvature can cross the simplified collision face by a fraction of a unit.
    stableBookSupports = bookLayout.supportSurfaces(bookOrigin,progress)
      .map(surface => ({...bookPose.support(surface,bookDisplayPose),clearance:.52,beneath:bookUnderlay}));
    return stableBookSupports;
  }

  function canSelectBook() {
    return !collectionBook.snapshot.animating && !bookSlide;
  }

  function bookAt(screen) {
    if (!canSelectBook()) return false;
    if (collectionBook.open) return collectionBook.contains(screen) && collectionBook.hit(screen) === null;
    // Intersect the pick ray with the cover's thickness so the visible
    // spine remains grabbable when viewed from a shallow angle.
    const top = bookPose.local(camera.toWorld(screen,bookCover.elevation),bookDisplayPose);
    const bottom = bookPose.local(camera.toWorld(screen,0),bookDisplayPose);
    let enter = 0, exit = 1;
    for (const [axis,size] of [['x','width'],['y','height']]) {
      const low = bookCover[axis], high = low+bookCover[size];
      const start = top[axis], delta = bottom[axis]-start;
      if (Math.abs(delta)<1e-8) {
        if (start<low || start>high) return false;
        continue;
      }
      const a = (low-start)/delta, b = (high-start)/delta;
      enter = Math.max(enter,Math.min(a,b));
      exit = Math.min(exit,Math.max(a,b));
    }
    return enter<=exit;
  }

  const bookPivot = () => collectionBook.open ? window.NomadTableStationPose.center(bookLayout.pageBounds(bookOrigin)) : bookCentre;

  function bookObject() {
    return {...bookPose.point(bookPivot()),id:bookStationId,z:collectionBook.open ? collectionBook.surface.elevation : bookCover.elevation,
      height:bookCover.height,yaw:bookPose.pose.yaw};
  }

  function bookCandidate(item) {
    return bookPose.around(bookPivot(),item,item.yaw);
  }

  function startBookDrag() {
    physics.cancel();
    const cover = contactSurface(bookPose.support(bookCover,bookDisplayPose));
    const riders = new Set(cards.filter(card => !card.bookPull && window.NomadTableContact.overlaps(cover,card)));
    bookDrag = {original:new Map(),riders};
  }

  function fixedBookCard(card) {
    return hasOpenJournal(card.id) || card.turn || card.landing || card.id === salt?.id && salt.state?.mode === 'pinned';
  }

  function moveBookDrag(target) {
    const current = bookPose.point(bookCentre,bookDisplayPose);
    const cover = contactSurface(bookPose.support(bookCover,bookDisplayPose));
    const desired = {x:cover.x+target.x-current.x,y:cover.y+target.y-current.y};
    const stationary = [mapSurface(),periodicContactSurface(),woodRect,packageLabel,...paperFootprints(),
      ...plantedLayout.map(plantBounds)].filter(Boolean)
      .map(rect => contactSurface(rect));
    const movable = [];
    for (const card of cards) {
      if (card.bookPull) continue;
      if (fixedBookCard(card)) {
        stationary.push(card);
      } else movable.push(card);
    }
    const slide = window.NomadTableContact.slideStation(cover,desired,movable,stationary);
    for (const {card,x,y} of slide.pushed) {
      if (!bookDrag.original.has(card.id)) bookDrag.original.set(card.id,[card.x,card.y,card.angle,card.z]);
      card.x += x;
      card.y += y;
    }
    return {...target,x:current.x+slide.x,y:current.y+slide.y};
  }

  function commitBookDrag(pose) {
    const deck = Object.fromEntries(cards.filter(card => bookDrag.original.has(card.id))
      .map(card => [card.id,[card.x,card.y,card.angle,card.z]]));
    bookDrag = undefined;
    return Object.keys(deck).length ? {saved:persistStationMove(bookMoveKey,bookPose,pose,deck)} : bookPose.commit(pose);
  }

  function mapObject() {
    const footprint = mapFoot();
    return {...mapPose.fromBase(window.NomadTableStationPose.center(footprint)),id:mapId,
      width:footprint.width,height:footprint.height,z:footprint.elevation,yaw:mapPose.pose.yaw};
  }

  function mapCandidate(item) {
    return mapPose.around(window.NomadTableStationPose.center(mapFoot()),item,item.yaw);
  }

  function woodLabel() {
    return {ru:'Деревянная доска',en:'Wood board',id:'Papan kayu',es:'Tabla de madera'}[locale.current().primary];
  }

  function woodObject(pose = woodPose.pose) {
    const stock=woodStock(pose);
    return {...pose,...window.NomadWoodCargo.stock(stock),id:woodId,z:stock.elevation};
  }

  function woodCandidate(item) {
    return {...woodPose.around(woodCenter,item,item.yaw),...window.NomadWoodCargo.stock(item)};
  }

  function paintWood() {
    Object.assign(wood.style,{width:woodRect.width+'px',height:woodRect.height+'px',
      backgroundSize:woodBase.width+'px '+woodBase.height+'px',
      backgroundPosition:((woodRect.width-woodBase.width)/2-(woodRect.grainX??0))+'px '+
        ((woodRect.height-woodBase.height)/2-(woodRect.grainY??0))+'px',left:`${woodRect.x}px`,top:`${woodRect.y}px`,
      transform:`translateZ(${woodRect.elevation}px) rotate(${woodRect.angle ?? 0}deg)`});
  }

  function woodPlantLocal(point) {
    const angle = (woodRect.angle ?? 0) * Math.PI / 180;
    const centre = window.NomadTableStationPose.center(woodRect);
    const x = point.x-centre.x, y = point.y-centre.y;
    return {x:woodRect.width/2+x*Math.cos(angle)+y*Math.sin(angle),
      y:woodRect.height/2-x*Math.sin(angle)+y*Math.cos(angle),
      ...(Number.isFinite(point.yaw) ? {yaw:point.yaw-(woodRect.angle ?? 0)} : {})};
  }

  function onWood(point) {
    if (!point) return false;
    const local = woodPlantLocal(point);
    return local.x>=0 && local.x<=woodRect.width && local.y>=0 && local.y<=woodRect.height;
  }

  let woodNotes;
  function noteSupports(exclude) {
    const supports = tableSurfaces(paperFootprints(exclude)).map(cardRest.rectangle);
    for (const card of cards) if (!card.bookPull && nodes.has(card.id)) {
      const pose = displayedPose(card);
      if (Number.isFinite(pose.elevation)) supports.push({...cardRest.face(card,pose),cardOrder:card.z});
    }
    return supports;
  }
  function noteElevation(body,supports=noteSupports(),riders) {
    return window.NomadContactCore.notes.height(cardRest,body,supports,riders);
  }
  noteElevation.stack=(rows,supports=noteSupports())=>window.NomadContactCore.notes.stack(cardRest,rows,supports);

  // A linked reader rests on its cover. Never let the same reader become a
  // support for the cover on the following frame or both climb indefinitely.
  function personalSupports() {
    return noteSupports(personalSession?.row.kind==='card' ? personalSession.panel : undefined)
      .filter(face=>!throwFlight || face.cardOrder!==throwFlight.card.z)
      .filter(face=>!gesture?.raised || face.cardOrder!==gesture.card.z);
  }
  function personalElevation(body,supports,riders){
    return noteElevation(body,supports,riders);
  }
  personalElevation.stack=(rows,supports=personalSupports())=>noteElevation.stack(rows,supports);

  function captureWoodCargo() {
    if (throwFlight || bookInsertion) return;
    const riders = plantedLayout.filter(p=>p.surfaceId==='wood').map(item=>({
      item,local:woodPlantLocal(item),radius:plantBounds(item).width/2,
    }));
    const board = woodObject();
    const boardTop = cardRest.rectangle(woodRect);
    const order = cards.filter(card=>!card.bookPull).sort((a,b)=>a.z-b.z);
    const arrangement = arrangeBoards(order,performance.now(),false);
    const fixedSurfaces = tableSurfaces(paperFootprints()).filter(rect=>rect!==woodRect)
      .map((rect,i)=>({id:`surface-${i}`,surface:cardRest.rectangle(rect)}));
    const supports = [{id:woodId,surface:boardTop},...fixedSurfaces];
    const entries = [];
    for (const card of order) {
      const pose = arrangement.get(card);
      const underside = cardRest.underside(card,pose,pose.depth);
      const rise = cardRest.overlapRise(underside,boardTop);
      const contacts = supports.filter(({surface})=>{
        const contact = cardRest.overlapRise(underside,surface);
        return contact !== undefined && Math.abs(contact)<=.16;
      });
      entries.push({id:card.id,pose:{x:card.x,y:card.y,angle:card.angle,z:card.z},underside:underside.points,
        tilt:Math.max(Math.abs(pose.tiltX),Math.abs(pose.tiltY)),
        low:Math.min(...underside.points.map(point => underside.heightAt(point))),
        touchesBoard:rise !== undefined && rise >= -.16,
        unstable:Boolean(hasOpenJournal(card.id) || card.turn || card.landing || card.bookGrow || pose.settling ||
          card.id===salt?.id && salt.state?.mode==='pinned'),supportIds:contacts.map(item=>item.id)});
      supports.push({id:card.id,surface:pose.surface});
    }
    const result = window.NomadWoodCargo.capture({board,entries,epsilon:.15});
    if (!result.ok) return;
    const original = new Map(result.cargo.map(item=>{
      const card = cards.find(candidate=>candidate.id===item.id);
      return [item.id,[card.x,card.y,card.angle,card.z]];
    }));
    return {board,riders,cargo:result.cargo,original,passive:result.passive,notes:woodNotes?.capture(board)};
  }

  function woodTarget(pose) {
    const solidRects = [mapSurface(),periodicSurface(),collectionBook.snapshot.bounds,bookMotionBounds(),packageLabel,...paperFootprints(),
      ...plantedLayout.filter(p=>p.surfaceId!=='wood').map(plantBounds)];
    const obstacles = solidRects.filter(Boolean).map((rect,i)=>({id:`station-${i}`,points:cardRest.rectangle(rect).points}));
    for (const card of cards) if (!card.bookPull && !woodCargo.original.has(card.id)) {
      const points = cardRest.underside(card,displayedPose(card),cardDepth).points;
      obstacles.push({id:card.id,points,restingOnEdge:woodCargo.passive.has(card.id)});
    }
    const board=woodObject(pose);
    const result=window.NomadWoodCargo.validate({board,cargo:window.NomadWoodCargo.rebase(board,woodCargo),obstacles,epsilon:.10});
    if (!result.ok || !woodCargo.riders.length) return result;
    const carried=window.NomadWorldSupport.carry(woodCargo.riders,woodCargo.board,board,woodPose.support(woodStock(pose),pose));
    if (!carried) return {ok:false,reason:'root-outside-board'};
    // A passive card may slide across the plank, but not through a trunk.
    for (const card of cards) if (woodCargo.passive.has(card.id)) {
      for (const plant of carried.poses.values()) {
        if (window.NomadTableContact.overlaps(card,contactSurface(plantBounds(plant)))) return {ok:false,reason:'root-blocked'};
      }
    }
    return {...result,carried};
  }

  function applyCardPoses(changes) {
    for (const [id,point] of changes) {
      const card = cards.find(candidate=>candidate.id===id);
      if (!card) continue;
      [card.x,card.y,card.angle,card.z] = point;
      card.visualRest = undefined;
    }
    invalidateRest();
  }

  function woodPoints(entries) {
    return entries.map(({id,pose})=>[id,[pose.x,pose.y,pose.angle,pose.z]]);
  }

  function syncWoodPose() {
    if (!woodPose) return false;
    const preview = objectTools.preview;
    const next = preview?.id === woodId ? woodCandidate(preview) : woodPose.pose;
    const moved = next.x!==woodDisplayPose.x || next.y!==woodDisplayPose.y || next.yaw!==woodDisplayPose.yaw ||
      ['width','height','grainX','grainY','thickness','material'].some(key=>next[key]!==woodDisplayPose[key]);
    const load = woodCargo;
    if (woodCargo && !objectTools.editing) {
      if (moved) applyCardPoses(woodCargo.original);
      woodCargo = undefined;
    } else if (moved && woodCargo) {
      applyCardPoses(woodPoints(window.NomadWoodCargo.transform(woodObject(next),
        window.NomadWoodCargo.rebase(woodObject(next),woodCargo))));
    }
    if (!moved) return false;
    woodDisplayPose = next;
    woodRect = woodPose.support(woodStock(next),next);
    if (load?.riders.length) {
      const carried=woodCargo && window.NomadWorldSupport.carry(load.riders,load.board,woodObject(next),woodRect);
      plantedLayout=carried ? plantedLayout.map(item=>carried.poses.get(item.id)??item) : plantings.layout(woodRect);
    }
    if (load) {
      for (const card of cards) if (load.passive.has(card.id) && card.visualRest) card.visualRest.settling = true;
      load.notes?.preview(woodCargo && woodObject(next));
    }
    paintWood();
    tableRenderer?.setWoodPose(woodRect,woodBounds());
    return true;
  }

  function persistStationMove(key,station,pose,deck) {
    return window.NomadDeskStationMoves.persistStationMove(
      {storage, placements, positionKey}, key, station, pose, deck);
  }

  function recoverStationMove(key,station) {
    return window.NomadDeskStationMoves.recoverStationMove(
      {storage, placements, positionKey, byId}, key, station);
  }

  function commitWood(pose) {
    const target = woodTarget(pose);
    if (!target.ok) return;
    if (target.carried?.changes.length && !plantings.moveGroup(target.carried.changes)) return;
    const points = woodPoints(target.entries);
    applyCardPoses(points);
    const notes = woodCargo.notes;
    woodCargo = undefined;
    const saved = persistStationMove(woodMoveKey,woodPose,pose,Object.fromEntries(points));
    const notesSaved = notes?.commit(woodObject(pose));
    return {saved:saved && notesSaved !== false};
  }

  function syncObjectPoses() {
    const pose = objectTools.preview;
    const next = pose?.id === mapId ? mapCandidate(pose) : undefined;
    const mapMoved = next?.x !== mapPreview?.x || next?.y !== mapPreview?.y || next?.yaw !== mapPreview?.yaw;
    if (mapMoved) { mapPreview = next; paintMapPose(); }
    const periodicMoved = syncPeriodic();
    const bookMoved = syncBookPose();
    const woodMoved = syncWoodPose();
    return mapMoved || periodicMoved || bookMoved || woodMoved;
  }

  function bookClear(pose,moving) {
    const surfaces = moving ? [...bookLayout.supportSurfaces(bookOrigin,1),bookCover] : [bookCover];
    const plants = plantedLayout.map(plantBounds);
    // Loose cards can rest on the closed cover and slide away before the hinge lifts.
    return bookPose.clear({surfaces,pose,cards:cards.filter(card => !card.bookPull && fixedBookCard(card)),
      obstacles:[mapSurface(),periodicSurface(),woodRect,...paperFootprints(),...plants].filter(Boolean)});
  }

  // Preview any angle over loose cards. Only displace them on release,
  // so cancelling a turn never changes the layout.
  function commitBookPose(pose) {
    if (!bookClear(pose,true) || bookSlide) return;
    if (!collectionBook.open) return bookPose.commit(pose);
    const faces = bookLayout.supportSurfaces(bookOrigin,1)
      .map(rect => contactSurface(bookPose.support(rect,pose)));
    const blockers = cards.filter(card => !card.bookPull &&
      faces.some(face => window.NomadTableContact.overlaps(card,face)));
    if (!blockers.length) return bookPose.commit(pose);
    const area = bookPose.bounds(bookLayout.motionFootprint(bookOrigin),pose);
    const moves = planBookClearance(blockers,area);
    if (!moves) return;
    const result = bookPose.commit(pose);
    if (result) startBookSlide(moves,()=>{});
    return result;
  }

  function syncBookPose() {
    const restore = bookDrag && !objectTools.editing;
    if (restore) {
      if (bookDrag.original.size) applyCardPoses(bookDrag.original);
      bookDrag = undefined;
    }
    const preview = objectTools.preview;
    const next = preview?.id === bookStationId ? bookCandidate(preview) : bookPose.pose;
    if (next.x === bookDisplayPose.x && next.y === bookDisplayPose.y && next.yaw === bookDisplayPose.yaw) return Boolean(restore);
    bookDisplayPose = next;
    stableBookSupports = bookUnderlay = undefined;
    collectionBook.setWorldPose(next);
    light.applyPaperDirection($('#collection-book'),next.yaw);
    return true;
  }

  // Adapt a desk item to the shared contact solver. Only deliberately
  // planted roots reserve floor space. Automatic foliage makes way.
  const landingOffsets = new WeakMap();
  let landingMarker;
  function rootDisk(plant) {
    return {x:plant.x,y:plant.y,radius:plantBounds(plant).width/2+2};
  }
  function rootLanding(point, angle, previous) {
    const body={x:point.x,y:point.y,angle,halfX:95,halfY:152};
    const core=window.NomadContactCore;
    if (!plantedLayout.some(p=>core.intersects(body,rootDisk(p))))
      return {x:body.x,y:body.y,adjusted:false};
    return core.resolve(body,plantedLayout.map(rootDisk),previous);
  }

  function previewLanding(drag, angle, physical) {
    if (!drag || drag.stationaryHold || !physical.has(drag.card) || !plantedLayout.length || coveringPull(drag) || drag.bookScale < .99 ||
        (collectionBook.open && drag.point && collectionBook.contains(drag.point))) {
      if (landingMarker) landingMarker.hidden=true;
      if (drag) drag.rootPreview=undefined;
      return;
    }
    const pose = drag.rootPreview = rootLanding(drag.card, angle, drag.rootPreview);
    if (!pose.adjusted) {
      if (landingMarker) landingMarker.hidden=true;
      return;
    }
    if (!landingMarker) {
      landingMarker=document.createElement('div');
      landingMarker.className='landing-shadow';
      landingMarker.setAttribute('aria-hidden','true');
      cardLayer.prepend(landingMarker);
    }
    landingMarker.hidden=false;
    landingMarker.style.transform='translate3d('+(pose.x-95)+'px,'+(pose.y-152)+'px,'+drag.floor+'px) rotate('+angle+'deg)';
    // The held card is on the GPU canvas below this overlay. Cut its
    // projection out of the marker so no guide crosses the printed face.
    const r=angle*Math.PI/180, c=Math.cos(r), s=Math.sin(r);
    const hole=physical.get(drag.card).surface.points.map(p=>{
      const at=camera.toWorld(camera.toScreen(p,p.z),drag.floor);
      const x=at.x-pose.x,y=at.y-pose.y;
      return (95+c*x+s*y).toFixed(2)+' '+(152+c*y-s*x).toFixed(2);
    });
    landingMarker.style.clipPath='path(evenodd,"M0 0H190V304H0ZM'+hole.join('L')+'Z")';
  }

  // A ray through the held corner intersects the desk farther up the screen
  // than the lifted card's centre. Keep the same local grip on the resting
  // face, and lower the displayed card along the ray over the landing tween.
  function seatGrip(drag, point, now, supports = carrySupports.filter(s=>!s.overhead)) {
    const {card,grip}=drag;
    if (!point || !grip || drag.rootPreview?.adjusted || drag.bookScale<.99 ||
        (card.id===salt?.id && salt.state && salt.state.mode!=='free')) return;
    const target={...card,angle:card.turn?.target.heading ?? card.angle};
    for(let i=0;i<3;i++){
      const rest=cardRest.rest(target,supports,cardDepth);
      const delta=faceOffset({...target,...rest},grip);
      const hit=camera.toWorld(point,rest.elevation+delta.z);
      const x=hit.x-delta.x,y=hit.y-delta.y;
      if(!Number.isFinite(x+y))return;
      const done=Math.hypot(target.x-x,target.y-y)<.005;
      target.x=x;target.y=y;
      if(done)break;
    }
    if (!motion.matches) landingOffsets.set(card,{x:card.x-target.x,y:card.y-target.y,start:now,drop:true});
    card.x=target.x;
    card.y=target.y;
  }

  function settleAtRoots(card, now, previous) {
    if (!plantedLayout.length || card.id===salt?.id && salt.state?.mode==='pinned') return;
    const pose=rootLanding(card,card.turn?.target.heading ?? card.angle,previous);
    if (!pose.adjusted) return;
    // Persist the final point immediately. Ease only the displayed position.
    if (!motion.matches) landingOffsets.set(card,{x:card.x-pose.x,y:card.y-pose.y,start:now});
    card.x=pose.x;
    card.y=pose.y;
    animateBodies();
  }

  function landingOffset(card, now, held) {
    const delta=landingOffsets.get(card);
    if (!delta) return;
    const t=clamp((now-delta.start)/(delta.drop?240:170),0,1);
    if (held || t>=1 || motion.matches || throwFlight?.card===card) {
      landingOffsets.delete(card);
      return;
    }
    animateBodies();
    const k=delta.drop ? 1-t*t : (1-t)**2;
    return {x:delta.x*k,y:delta.y*k,angle:(delta.angle??0)*k};
  }
  function a08World(articleId) {
    const contactEnabled=()=>window.NomadTableSettings?.contactsEnabled()!==false;
    return {
      point:scenePoint,
      rememberSheet:placements.rememberSheet,forgetSheet:placements.forgetSheet,
      toScreen:(point,z)=>camera.toScreen(point,z),
      gripVelocity({x,y},dt) {
        const w=viewport.clientWidth,h=viewport.clientHeight;
        const margin=Math.min(58,Math.max(35,Math.min(w,h)*.108));
        const ramp=d=>Math.min(1,Math.max(0,1-d/margin))**2;
        const dx=ramp(x)-ramp(w-x),dy=ramp(y)-ramp(h-y);
        const step=Math.min(38,Math.max(0,dt))*.42/Math.max(1,Math.hypot(dx,dy));
        return {x:dx*step,y:dy*step};
      },
      followGrip(point,x,y) {
        camera.set(camera.anchored(camera.toWorld(point),{x:point.x+x,y:point.y+y},camera.pose.zoom));
      },
      gripFrame(){
        const f=visibleFrame();
        return {left:f.x,top:f.y,right:f.x+f.width,bottom:f.y+f.height,cx:viewport.clientWidth/2,cy:viewport.clientHeight/2};
      },
      gripObstacles:()=>[zoomRuler.getBoundingClientRect()],
      closedCoverFloor(rect) {
        if(collectionBook.snapshot.open || collectionBook.snapshot.animating || bookSlide || bookDrag)return;
        const cover=bookWorldFootprint();
        if(window.NomadTableContact.overlaps(window.NomadA08.body(rect),contactSurface(cover)))
          return cover.elevation+window.NomadA08.depth;
      },
      place(rect,id,anchor,byHand=false) {
        const body=window.NomadA08.body(rect);
        const rest=this.rest(body,id,true);
        const placed={...rect,...rest};
        const atRoot=plantedLayout.some(plant=>window.NomadContactCore.intersects(body,rootDisk(plant)));
        const moving=[
          ...(mapChanging || mapTravel ? [mapSurface()] : []),
          ...(collectionBook.snapshot.animating || bookSlide || bookDrag ? [bookWorldFootprint()] : []),
        ];
        // Only an intentional pull may clear the raised, stationary cover.
        // Keep the ordinary height limit for automatic and unrelated landings.
        const floor=byHand && this.closedCoverFloor(rect);
        const onCover=!!floor && placed.elevation<=floor+1;
        const blocked=(!onCover && placed.elevation-anchor.elevation>30) || atRoot || moving.some(other=>worldOverlap(placed,other));
        return {rect:placed,blocked,onCover,docked:Math.abs(placed.elevation-anchor.elevation)<=10};
      },
      blocked:rects=>openings.flash(`article:${articleId}`,rects),
      stopCamera() { camera.stop(); stopThrow(); },
      covered:event=>Boolean(cardOverLeaf(event.target,scenePoint(event))),
      motion(active) { leafMotion=active || undefined; if (!active) openings.reconsider(); },
      toWorld:(event,z)=>camera.toWorld(scenePoint(event),z),
      axis(rect,side){
        const {dx,dy}=window.NomadA08.edges[side];
        const point={x:rect.x+rect.width/2,y:rect.y+rect.height/2};
        const a=camera.toScreen(point,rect.elevation);
        const b=camera.toScreen({x:point.x+dx*40,y:point.y+dy*40},rect.elevation);
        const length=Math.hypot(b.x-a.x,b.y-a.y)||1;
        const c=camera.toScreen({x:point.x+Math.abs(dy)*40,y:point.y+Math.abs(dx)*40},rect.elevation);
        const tangent=Math.hypot(c.x-a.x,c.y-a.y)||1;
        return {x:(b.x-a.x)/length,y:(b.y-a.y)/length,scale:length/40,
          tangent:{x:(c.x-a.x)/tangent,y:(c.y-a.y)/tangent}};
      },
      velocity:(trail,elevation,now)=>contactEnabled() && trail.length>1 && releaseVelocity({trail,elevation,card:{}},now),
      friction:()=>window.NomadTableSettings?.getFriction(),
      solids:(id,now)=>contactSolids(undefined,now,id),
      rest(body,id,remember=false,previous,previousHeight=Infinity,openingTabs){
        const now=performance.now();
        const order=cards.filter(card=>!card.bookPull && card!==throwFlight?.card && card!==gesture?.card).sort((a,b)=>a.z-b.z);
        const sheets=paperFootprints().filter(sheet=>sheet.growthOwner!==id &&
          (!sheet.leafBody || sheet.elevation<previousHeight));
        const surfaces=tableSurfaces(sheets).map(cardRest.rectangle);
        // The spine and raised cloth stand above the inner contact planes.
        // Use the same closed cover for detachable pages and their owner.
        if(!collectionBook.snapshot.open)surfaces.push(cardRest.rectangle(bookWorldFootprint()));
        const arrangement=arrangeBoards(order,now,false,id,sheets,remember ? {body,previous} : undefined);
        const below = card => !previous || !supportsCard({beneath:previous},card);
        surfaces.push(...[...arrangement].filter(([card])=>below(card)).map(([,row])=>row.surface));
        if(articleId.startsWith('personal-') && personalSession?.row?.kind==='card' && 'personal-'+personalSession.row.id===articleId){
          const card=personalSession.row;
          const cover={x:card.x,y:card.y,halfX:card.width/2,halfY:card.height/2,angle:card.angle,
            depth:globalThis.NomadCardStock?.depth??2.38,cardOrder:card.cardOrder};
          const elevation=noteElevation(cover,personalSupports());
          surfaces.push(cardRest.face(cover,{elevation,tiltX:0,tiltY:0}));
        }
        const root=id==='growth/'+articleId+'/root';
        // A root stays horizontal even across the edge of a raised board.
        // Include the physical tabs, which project past its lower edge.
        const flatHeight=()=>{
          const height=cardRest.minimum(body,surfaces,body.depth,0,0);
          const owner=personalSession?.panel?.id===articleId ? personalSession.panel : journals.get(articleId);
          const tabs=root && (openingTabs??owner?.growth?.tabDepth);
          if(!root)return height;
          // The closed cover includes a raised border beyond the flat
          // inner collision planes. Open pages retain their own profiles.
          const fixed=tableSurfaces([]);
          if(!collectionBook.snapshot.open)fixed.push(bookWorldFootprint());
          if(!tabs)return Math.max(height,cardRest.minimum(body,fixed.map(cardRest.rectangle),body.depth,0,0));
          const half=tabs/2,theta=body.angle*Math.PI/180;
          const stock={...body,x:body.x-half*Math.sin(theta),y:body.y+half*Math.cos(theta),halfY:body.halfY+half};
          // Picker top is .95 below the stock. Its layers occupy another
          // 1.28 units and require clearance above the supporting surface.
          const floor=cardRest.minimum(stock,fixed.map(cardRest.rectangle),body.depth,0,0);
          return Math.max(height,floor>body.depth+.3 ? floor+1.3 : floor);
        };
        if (!remember) return flatHeight();
        const onWood=woodRect && cardRest.overlapRise(cardRest.underside(body,
          {elevation:body.depth,tiltX:0,tiltY:0},body.depth),cardRest.rectangle(woodRect))!==undefined;
        const pose=onWood && !root ? cardRest.leafPlane(body,surfaces) :
          {elevation:flatHeight(),slopeX:0,slopeY:0};
        const beneath=Object.fromEntries(order.filter(card => below(card) &&
          window.NomadTableContact.overlaps(card,body))
          .map(card => [card.id,[card.x,card.y,card.z]]));
        return {...pose,beneath};
      },
      resizeSupport(initial,rect,id) {
        // A growing edge passes over newly reached cards. Only cards that
        // already covered the original sheet keep their deliberate priority.
        const start=window.NomadA08.body(initial),end=window.NomadA08.body(rect);
        const previous={...initial.beneath};
        for(const card of cards) {
          if(card.bookPull || !window.NomadTableContact.overlaps(card,end) ||
              window.NomadTableContact.overlaps(card,start))continue;
          previous[card.id]=[card.x,card.y,card.z];
        }
        if(!Object.keys(previous).length && id!=='growth/'+articleId+'/root')return rect;
        const rest=this.rest(end,id,true,previous,initial.elevation);
        return {...rect,elevation:rest.elevation,beneath:Object.keys(rest.beneath).length?rest.beneath:undefined};
      },
      supportChanged(beneath) {
        return Object.keys(beneath).some(id=>{
          const card=cards.find(item=>item.id===id);
          return !card || supportsCard({beneath},card) || beneath[id][0]!==card.x || beneath[id][1]!==card.y;
        });
      },
      nudgeBody,
      save() { savePositions(); navigation.persist(); },
    };
  }

  function stopThrow(now = performance.now(), land = true) {
    if (!throwFlight) return;
    const { card, simulation, turn, pushed, deckRelease } = throwFlight;
    throwFlight = undefined;
    for (const finalize of pushed) finalize();
    if (pushed.size) navigation.persist();
    if (land) card.landing = { ...displayedPose(card), elevation: simulation.body.bottom + cardDepth, start: now };
    card.turn = turn && { ...turn, start: now };
    if (!deckRelease) settleAtRoots(card,now);
    savePositions();
  }

  function startThrow(card, velocity, bottom, turn, now, deckRelease = false) {
    stopThrow(now);
    card.landing = undefined;
    bottom=Math.max(window.NomadTableContact.floor,bottom);
    window.NomadA08?.stopFlight();
    const flight = { card, turn, deckRelease, time: now, solids: contactSolids(card, now), pushed:new Set() };
    // The deck is close to the next card. Keep its range short while
    // preserving the difference between a gentle release and a hard flick.
    const gain = deckRelease ? .78 : 1;
    // Held cards rest on the local slope. The flat flight envelope uses the
    // highest corner instead, so clear that small seam on existing contacts.
    // Never clear a tall obstacle or a neighbour ahead of the moving card.
    const releaseBase=bottom, ceiling=bottom+cardDepth*2;
    for(const solid of flight.solids) {
      if(solid.material==='card' && solid.bottom<releaseBase && solid.top>bottom && solid.top<=ceiling &&
         window.NomadTableContact.overlaps(card,solid)) bottom=solid.top;
    }
    flight.simulation = window.NomadTableContact.create({ x: card.x, y: card.y, angle: card.angle, bottom,
      travelLimit:Infinity, mass:window.NomadContactCore.materials.mass('card'),
      friction: window.NomadTableSettings?.getFriction(),
      vx: velocity.x * gain * 1000, vy: velocity.y * gain * 1000, getSolids: () => flight.solids,
      moveCard:(id,next)=>nudgeBody(id,next,flight.solids,flight.pushed) });
    throwFlight = flight;
    animateBodies();
  }

  function advanceThrow(now) {
    if (!throwFlight || now <= throwFlight.time) return;
    if (motion.matches) { stopThrow(now, false); return; }
    const { card, simulation } = throwFlight;
    throwFlight.solids = contactSolids(card, now);
    // Shared motion already substeps at 240 Hz with a bounded catch-up.
    simulation.advance((now - throwFlight.time) / 1000);
    throwFlight.time = now;
    card.x = simulation.body.x;
    card.y = simulation.body.y;
    if (simulation.moving) animateBodies();
    else stopThrow(now);
  }

  function displayedPose(card) {
    const node = nodes.get(card.id);
    return {
      elevation: Number(node.dataset.elevation),
      tiltX: Number.parseFloat(node.style.getPropertyValue('--card-pitch')) || 0,
      tiltY: Number.parseFloat(node.style.getPropertyValue('--card-roll')) || 0,
    };
  }

  let heldPersonalPose;
  function outlinePersonal(pose){
    heldPersonalPose=pose;
    updateOcclusionOutline();
  }
  function updateOcclusionOutline() {
    const card = gesture?.mode === 'card' ? gesture.card : selected;
    const node = card && nodes.get(card.id);
    const covered = node && (node.classList.contains('is-held-under')
      || gesture?.mode !== 'card' && node.dataset.contact === 'covered'
        && !paperLayer.querySelector('[data-habitat-selected]:not([hidden])'));
    occlusionOutline.toggleAttribute('hidden', !covered && !heldPersonalPose);
    if (!covered && !heldPersonalPose) return;
    const pose = heldPersonalPose ?? {...card, ...displayedPose(card)};
    const corners = outlineCorners.map(corner => {
      const point = surfacePoint(pose, corner);
      const {x, y} = camera.toScreen(point, point.z);
      return `${x.toFixed(2)},${y.toFixed(2)}`;
    });
    outlineShape.setAttribute('points', corners.join(' '));
  }

  let lastWoodSupportElevation;
  function drawCards() {
    const now = performance.now();
    // Keep the first returning pose at its pocket while the renderer stages
    // the page. Never hold the animation indefinitely on a failed print.
    if (tableRenderer && bookBatch?.plan.kind === 'restore' && bookBatch.flights) {
      const flights = bookBatch.flights;
      if (flights.some(({card}) => !readyMeshes.has(card.id))) {
        bookBatch.prepareUntil ??= now + 350;
        if (now < bookBatch.prepareUntil) bookBatch.started = now;
      } else bookBatch.prepareUntil = undefined;
    }
    if (bookBatch) advanceBookBatch(now);
    advanceBookInsertion(now);
    const lockMotion = sampleJournalTug(now);
    const pinned = salt?.state?.mode === 'pinned' && cards.find(card => card.id === salt.id);
    if (pinned && !(gesture?.mode === 'card' && gesture.card === pinned)) {
      pinned.x = salt.state.anchor.x;
      pinned.y = salt.state.anchor.y;
      pinned.vx = pinned.vy = 0;
    }
    settleAngles(now);
    advanceThrow(now);
    if((!gesture || (gesture.mode==='card' && gesture.raised && gesture.coverSheets?.length)) && !throwFlight && !leafMotion) {
      let changed=false;
      for(const panel of personalSession?.panel ? [...journals.values(),personalSession.panel] : journals.values()) {
        if(panel.refreshRootSupport?.())changed=true;
        if(panel.growth?.refreshSupports(false))changed=true;
      }
      // Commit once, after all the riders have their final supports.
      if(refreshLeafStack() || changed) {
        savePositions();
        navigation.persist();
      }
    }
    const feeding = paperFrames.size ? new Map() : undefined;
    if (!motion.matches && tableRenderer) for (const panel of paperFrames.keys()) {
      const load=window.NomadLeafMotion.card(panel.layout());
      if(load) feeding.set(panel.id,load);
    }
    // Visiting a species temporarily lifts its own card out of the pile.
    // Only the contact solver for this frame sees the changed support order.
    // The first actual move assigns a new z and takes ownership of the card.
    const preview=kinshipTrip?.preview;
    const lifted=preview && selected===preview.card && selected.z===preview.z && !selected.bookPull &&
      !mapTravel && gesture?.mode!=='card' ? selected : undefined;
    const order = [...cards].sort((a,b)=>a===lifted?1:b===lifted?-1:a.z-b.z);
    const surfaces=lifted && paperFootprints().map(sheet=>{
      if(!sheet.beneath?.[lifted.id])return sheet;
      const beneath={...sheet.beneath};
      delete beneath[lifted.id];
      return {...sheet,beneath};
    });
    const physical = arrangeBoards(order.filter(card => !card.bookPull && !sweepCardPose(card)), now,true,undefined,surfaces);
    inkCards=inkSheets.some(sheet=>sheet.looseLeaf)
      ? [...physical].map(([card,slot])=>({card,surface:slot.surface,top:slot.top})) : [];
    if (gesture?.mode === 'card') {
      carrySupports = tableSurfaces(paperFootprints()).map(rect =>
        ({ ...cardRest.rectangle(rect), solid: contactSurface(rect), overhead: !supportsCard(rect,gesture.card) }));
      for (const [body,{elevation,surface}] of physical.personal) {
        carrySupports.push({...surface,overhead:!supportsCard(surface,gesture.card),
          solid:{...body,bottom:elevation-body.depth,top:surface.heightAt(body)}});
      }
      for (const [card, slot] of physical) if (gesture.card !== card) {
        carrySupports.push({ ...slot.surface, card, slot });
      }
    } else carrySupports = [];
    const drag=gesture?.mode==='card' ? gesture : null;
    previewLanding(drag,drag && plantedLayout.length && !motion.matches ? drag.swing.release().target.heading : drag?.card.angle,physical);
    const models = [];
    const selectedSheet = selected && paperFor(selected.id);
    const treeFocusActive = selectedSheet?.mode === 'tree' && view === 'paper';
    const tabFrame = updateTabs(physical, selectedSheet, now);
    const heldUnder = gesture?.mode === 'card' && coveringPull(gesture);
    order.forEach((card, index) => {
      const node = nodes.get(card.id);
      const active = selected?.id === card.id;
      const swept=sweepCardPose(card,now);
      const pulled = card.bookPull;
      const held = Boolean(swept || pulled && !pulled.deposit || gesture?.mode === 'card' && gesture.card === card);
      const offset=landingOffset(card,now,held);
      const drawAngle=swept?.angle ?? card.angle+(offset?.angle??0);
      const drawX=swept?.x ?? card.x+(offset?.x??0),drawY=swept?.y ?? card.y+(offset?.y??0);
      const slot = swept ? {top:swept.elevation,restingTop:swept.elevation,depth:cardDepth,tiltX:swept.tiltX??0,tiltY:swept.tiltY??0} : physical.get(card) ?? {top:pulled.elevation, restingTop:pulled.elevation, depth:cardDepth*pulled.scale, tiltX:0, tiltY:0};
      let visualScale = pulled?.scale ?? (held ? gesture?.bookScale : undefined) ?? 1;
      if (card.bookGrow) {
        const elapsed = motion.matches ? 1 : clamp((now - card.bookGrow.start) / 145, 0, 1);
        visualScale = 1 - (1 - card.bookGrow.scale) * (1 - elapsed) ** 2;
        if (elapsed < 1) animateBodies();
        else {
          card.bookGrow = undefined;
          card.pocketPrint = undefined;
        }
      }
      const pocketTransfer = Boolean(pulled || card.bookGrow);
      const { restingTop: resting, depth } = slot;
      const lockTug = lockMotion?.card === card ? lockMotion : undefined;
      const elevation=Math.max(slot.top,lockTug?.elevation??slot.top);
      const tiltX=lockTug?0:slot.tiltX,tiltY=lockTug?0:slot.tiltY;
      const journalOpen = hasOpenJournal(card.id);
      // An offscreen card can be stationary before its first GPU upload.
      // Repaint when the mesh arrives or is evicted, even at the same pose.
      const meshReady = readyMeshes.has(card.id);
      const stable = tableRenderer && !offset && !held && !active &&
        !pocketTransfer && !lockTug && !slot.onPaper && !slot.periodicPaper && !slot.landing &&
        !journalOpen && throwFlight?.card !== card;
      const prior = paintedCards.get(node);
      if (!stable || !prior || prior.meshReady !== meshReady || prior.x !== card.x || prior.y !== card.y || prior.angle !== card.angle ||
          prior.index !== index || prior.covered !== slot.covered || prior.dim !== treeFocusActive ||
          prior.resting !== resting || prior.elevation !== elevation || prior.depth !== depth ||
          prior.tiltX !== tiltX || prior.tiltY !== tiltY) {
        if (stable) paintedCards.set(node,{meshReady,x:card.x,y:card.y,angle:card.angle,index,covered:slot.covered,
          dim:treeFocusActive,resting,elevation,depth,tiltX,tiltY});
        else paintedCards.delete(node);
        node.style.left = `${drawX+(lockTug?.x??0)}px`;
        node.style.top = `${drawY+(lockTug?.y??0)}px`;
        node.style.setProperty('--card-angle', `${drawAngle}deg`);
        node.style.zIndex = swept ? 200+Math.round(swept.elevation) : lockTug ? 180 : 10 + index;
        node.dataset.x = String(card.x);
        node.dataset.y = String(card.y);
        if (journalOpen) node.dataset.journal = 'open';
        else delete node.dataset.journal;
        node.classList.toggle('is-selected', active);
        node.toggleAttribute('data-book-pull', Boolean(pulled));
        node.toggleAttribute('data-book-insert', Boolean(pulled?.deposit));
        node.toggleAttribute('data-pocket-transfer', pocketTransfer);
        node.toggleAttribute('data-pocket-sleeve', Boolean(pulled?.inSleeve || pulled?.deposit));
        node.style.setProperty('--book-card-scale', visualScale);
        if (!tableRenderer || !readyMeshes.has(card.id) || slot.periodicPaper) light.applyPaperDirection(node, card.angle);
        node.style.setProperty('--card-elevation', `${elevation}px`);
        node.style.setProperty('--card-pitch', `${tiltX}deg`);
        node.style.setProperty('--card-roll', `${tiltY}deg`);
        node.dataset.elevation = String(elevation);
        node.dataset.restElevation = String(resting);
        node.dataset.depth = String(depth);
        node.dataset.contact = held ? 'held' : throwFlight?.card === card ? 'flying' : slot.landing ? 'landing' : slot.covered ? 'covered' : 'resting';
        node.classList.toggle('is-lifted', Boolean(pulled) || held && gesture?.liftStarted !== undefined);
        node.classList.toggle('is-raised', Boolean(pulled) || held && elevation > gesture?.floor + liftHeight * .5);
        node.classList.toggle('is-held-under', held && heldUnder);
        node.toggleAttribute('data-journal-tugging',Boolean(lockTug));
        node.classList.toggle('is-dim', treeFocusActive && !active);
        node.setAttribute('aria-pressed', String(active));
        node.classList.toggle('has-mesh', Boolean(tableRenderer && readyMeshes.has(card.id)));
        node.classList.toggle('is-on-paper', Boolean(slot.onPaper || lockTug));
        node.classList.toggle('is-on-periodic', Boolean(slot.periodicPaper));
        if (tableRenderer) syncMeshPrint(card.id);
      }
      if (tableRenderer) {
        models.push({
          id: card.id, x: drawX, y: drawY, angle: drawAngle, tiltX, tiltY, elevation, depth: slot.depth, bottom: elevation - slot.depth,
          scale:visualScale, flex:window.NomadTableDragPose.sampleFlex(card,now,motion.matches,animateBodies) ?? feeding?.get(card.id),
          pocketPrint:card.pocketPrint,
          batchReturn:Boolean(pulled && bookBatch?.plan.kind === 'restore'),
          pocketTransfer, inSleeve:Boolean(pulled?.inSleeve || pulled?.deposit),
          selected: active, held, dynamic:held || Boolean(card.landing) || throwFlight?.card === card,
          dim: treeFocusActive && !active,
          lockTugX: lockTug?.x ?? 0, lockTugY: lockTug?.y ?? 0, lockTugTurn: 0,
          ...cardPrintData(card.id),
        });
      }
    });
    // Only saved or manually placed models belong to the desk.
    deck?.render(models);
    tableRenderer?.update(models, [], tabFrame);
    if (!tableRenderer) window.NomadSceneFPS?.flat();
    if (mapTravel?.pose) paintMapTravel(mapTravel.card,mapTravel.pose);
    syncBroughtSpecimen();
    tableRenderer?.setCollectionBook(collectionBook.snapshot);
    syncSceneFoldHandles();
    updateOcclusionOutline();
    syncPaper();
    const woodHeightChanged=lastWoodSupportElevation!==undefined && woodRect.elevation!==lastWoodSupportElevation;
    lastWoodSupportElevation=woodRect.elevation;
    if (!woodCargo) woodNotes?.refreshSupports(noteSupports, physical, highest);
    if (!woodCargo || woodHeightChanged) window.NomadPersonal?.supports?.(personalSupports,highest,woodHeightChanged);
    syncPlanting();
    scheduleArtwork();
    scheduleFlatPrints();
    openings.paint();
    openings.reconsider();
  }

  function paperFor(id) {
    const panel = journals.get(id) || (openPaper?.id === id ? openPaper : undefined);
    return panel?.element.hidden ? undefined : panel;
  }

  const deskPoint = card => [card.x,card.y,card.angle,card.z];
  const sameDeskPoint = (a,b) => a.length === b.length && a.every((n,i) => n === b[i]);
  const atDeskPoint = ([x,y,angle]) => ({x,y,angle});
  const mapTransferBusy = card => !card || gesture || bookBatch || bookInsertion || bookSlide || throwFlight ||
    mapTravel || mapChanging || woodCargo || objectTools.editing || card.turn || card.landing || card.vx || card.vy || card.bookPull ||
    paperFor(card.id)?.mode==='tree' || isJournalFolding(card.id) || pendingArticle ||
    card.id === salt?.id && salt.state?.mode !== 'free';

  function stationContacts(point, readingCard) {
    const face = cardRest.face(atDeskPoint(point),{elevation:0,tiltX:0,tiltY:0});
    const root=readingCard?.id && paperFor(readingCard.id)?.sheetBounds;
    return tableSurfaces(paperFootprints())
      .filter(rect => cardRest.overlapRise(face,cardRest.rectangle(rect)) !== undefined)
      .map(({x,y,width,height,elevation,angle=0,slopeX=0,slopeY=0}) => {
        // A sheet over this card settles vertically as the card leaves.
        // Reserve -1 in the eight-number contact record for this underlay.
        // Its footprint and rotation, and all other contacts, must still match.
        const own=root && x===root.x && y===root.y && width===root.width && height===root.height;
        return [x,y,width,height,own?-1:elevation,angle,slopeX,slopeY].join(',');
      })
      .sort();
  }

  function cardContacts(id, point, record) {
    const shape = atDeskPoint(point);
    return [...record].flatMap(([other,place]) => other !== id && place.kind === 'desk' &&
      window.NomadTablePhysics.overlaps(shape,atDeskPoint(place.point)) ? [[other,place.point]] : [])
      .sort(([a],[b]) => a.localeCompare(b));
  }

  function travelClearance(travel) {
    const {from,to,card} = travel;
    const obstacles = [
      ...tableSurfaces(paperFootprints()),
      ...plantedLayout.map(plant => {
        const radius = plant.height * .60;
        return {x:plant.x-radius,y:plant.y-radius,width:2*radius,height:2*radius,elevation:plant.z+plant.height};
      }),
      ...cards.filter(other => other !== card).map(other => ({...other,elevation:displayedPose(other).elevation})),
    ];
    // Sample the path between the two physical rest poses. If a nearby tall
    // support would require an unreasonably high lift, skip the mid-air pose.
    let clearance = 96;
    for (const progress of [.12,.25,.4,.6,.75,.88]) {
      const x = from.x + (to.x-from.x)*progress;
      const y = from.y + (to.y-from.y)*progress;
      const face = cardRest.face({x,y,angle:from.angle+(to.angle-from.angle)*progress},
        {elevation:0,tiltX:0,tiltY:0});
      for (const surface of obstacles) {
        if (!Number.isFinite(surface.elevation)) continue;
        if (surface.id && !surface.width) {
          if (!window.NomadTablePhysics.overlaps({x,y,angle:from.angle},surface)) continue;
        } else if (cardRest.overlapRise(face,cardRest.rectangle(surface)) === undefined) continue;
        const floor = from.elevation + (to.elevation-from.elevation)*progress;
        clearance = Math.max(clearance,(surface.elevation + cardDepth + 5-floor)/Math.sin(Math.PI*progress));
      }
    }
    return clearance;
  }

  function paintMapTravel(card, pose) {
    const node = nodes.get(card.id);
    if (!node) return;
    node.toggleAttribute('data-map-travel',Boolean(pose));
    node.inert = Boolean(pose);
    const {x,y,angle,elevation,tiltX,tiltY} = pose ?? {...card,...displayedPose(card)};
    node.style.left = `${x}px`;
    node.style.top = `${y}px`;
    node.style.setProperty('--card-angle',`${angle}deg`);
    node.style.setProperty('--card-elevation',`${elevation}px`);
    node.style.setProperty('--card-pitch',`${tiltX}deg`);
    node.style.setProperty('--card-roll',`${tiltY}deg`);
    tableRenderer?.setTravelCard(card.id,pose);
  }

  function frameMapTravel(travel, progress, ease) {
    if (mapTravel !== travel) return;
    if (progress === 1) {
      mapTravel = undefined;
      paintMapTravel(travel.card);
      drawCards();
      updateDock();
      return;
    }
    const {from,to} = travel;
    const turn = ((to.angle - from.angle) % 360 + 540) % 360 - 180;
    const lerp = key => from[key] + (to[key] - from[key]) * ease;
    travel.pose = {x:lerp('x'),y:lerp('y'),angle:from.angle + turn * ease,tiltX:lerp('tiltX'),tiltY:lerp('tiltY'),
      elevation:lerp('elevation') + Math.sin(Math.PI * progress) * travel.clearance};
    paintMapTravel(travel.card,travel.pose);
  }

  function prepareMapTravel(card, returning = false) {
    const anchor = placements.mapReturn(card?.id);
    if (mapTransferBusy(card) || (returning && !anchor)) return undefined;
    const from = deskPoint(card);
    const live = new Map(cards.map(other => [other.id,{kind:'desk',point:deskPoint(other)}]));
    const wasUnder=paperFor(card.id)?.rootBeneath?.[card.id]?.[2]===card.z;
    const support = {stations:stationContacts(from,wasUnder?card:null),cards:cardContacts(card.id,from,live)};
    const footprint = mapFoot();
    const pose = getMapPose();
    const rotation = (card.angle - pose.yaw) * Math.PI / 180;
    const margin = 20 + 95 * Math.abs(Math.sin(rotation)) + 152 * Math.abs(Math.cos(rotation));
    const berths = [margin,margin+350].flatMap(distance => [0,-370,370,-740,740].map(offset => {
      const {x,y} = mapPose.fromBase({x:footprint.x + footprint.width / 2 + offset,
        y:footprint.y + footprint.height + distance},pose);
      return [x,y,card.angle,card.z];
    }));
    const free = (point,record) => !stationContacts(point).length && !cardContacts(card.id,point,record).length;
    if (!returning && berths.some(candidate => sameDeskPoint(from,candidate))) return undefined;
    const destination = returning ? anchor.point : berths.find(point => free(point,live));
    if (!destination) return undefined;
    const saved = placements.moveMapCard(card.id,from,destination,{returning,support,canLand(point,record,expected) {
      if (!returning) return free(point,record);
      if ([...record].some(([id,place]) => id !== card.id && place.kind === 'desk' && place.point[3] === point[3])) return false;
      const expectedStations=JSON.stringify(expected?.stations ?? []);
      return (JSON.stringify(stationContacts(point,card))===expectedStations ||
        JSON.stringify(stationContacts(point))===expectedStations) &&
        JSON.stringify(cardContacts(card.id,point,record)) === JSON.stringify(expected?.cards ?? []);
    }});
    if (!saved.ok) {
      if (returning || saved.reason === 'storage' || saved.reason === 'stale') {
        notice(mapText(saved.reason === 'occupied' ? 'returnOccupied' : 'transferUnavailable'));
      }
      return undefined;
    }
    const panel = paperFor(card.id);
    // An open spread stays in desk coordinates while its card travels. The
    // reading pose belongs to this spread, not to unrelated trips or cards.
    const reading = returning && panel?.origin?.mapReading;
    if(panel?.mode==='article'){
      if(returning)delete panel.origin.mapReading;
      else if(!anchor)panel.origin.mapReading={...camera.pose};
    }
    const travel = {card,from:{...atDeskPoint(from),...displayedPose(card)},destination,reading};
    [card.x,card.y,card.angle,card.z] = destination;
    card.visualRest = undefined;
    invalidateRest();
    if(returning && anchor.support?.stations?.some(row=>row.split(',')[4]==='-1')){
      panel?.restoreRootCard?.(card);
    }
    mapTravel = travel;
    travel.pose = travel.from;
    drawCards();
    travel.to = {...atDeskPoint(destination),...displayedPose(card)};
    travel.clearance = travelClearance(travel);
    return travel;
  }

  function returnMapCard() {
    const travel = prepareMapTravel(selected,true);
    if (!travel) return;
    framing.reset();
    setView('free');
    const {x,y} = travel.to;
    const frame = {x:x-110,y:y-165,width:220,height:330};
    if (travel.clearance > 320) frameMapTravel(travel,1,1);
    const pose=travel.reading;
    const valid=pose && ['x','y','zoom','zoomTilt','side','manualPitch','roll'].every(key=>Number.isFinite(pose[key])) &&
      pose.zoom>=minZoom && pose.zoom<=maxZoom && Number.isFinite(pose.azimuth??0);
    camera.fly(valid?pose:camera.fit(frame,articleFrame(),.88),460,true,
      (progress,ease) => frameMapTravel(travel,progress,ease),
      () => navigation.persist({returnedCard:travel.card.id}));
  }

  const plantGroupTool = new URLSearchParams(location.search).get('groups')==='1' ? createPlantGroupTool() : null;
  function createModelActions() {
    // The selection owns the same bottom dock as the card and the island.
    // Clipboard and undo belong to this desk, not to the selected object's lifetime.
    const labels={
      ru:['Готово','Копировать','Вставить','Дублировать','Удалить','Вернуть','Скрыть','В буфере','Удалено','Выбери место на столе','Рядом нет места. Выбери другое место','Достигнут предел растений','В буфер','Копия рядом'],
      en:['Done','Copy','Paste','Duplicate','Delete','Restore','Dismiss','Copied','Deleted','Choose a spot on the table','No room nearby. Choose another spot','Plant limit reached','Copy','Duplicate'],
      es:['Listo','Copiar','Pegar','Duplicar','Eliminar','Restaurar','Cerrar','Copiado','Eliminado','Elige un sitio en la mesa','No hay espacio cerca. Elige otro sitio','Límite de plantas alcanzado','Copiar','Duplicar'],
      id:['Selesai','Salin','Tempel','Duplikat','Hapus','Pulihkan','Tutup','Disalin','Dihapus','Pilih tempat di meja','Area penuh. Pilih tempat lain','Batas tanaman tercapai','Salin','Duplikat']
    };
    const words=labels[locale.current().primary] || labels.en;
    const dock=document.createElement('section');
    dock.id='model-actions';
    dock.hidden=true;
    dock.setAttribute('aria-labelledby','model-action-name');
    const paths={
      copy:'M8 8h12v13H8z M15 5V3H3v13h2',
      paste:'M9 5H5v16h14V5h-4 M9 3h6v4H9z M8 13h8m-4-4v8',
      duplicate:'M2 6h9v12H2z M14 6h8v12h-8z M16 12h4m-2-2v4',
      delete:'M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7',
      restore:'M8 4 2 10l6 6M2 10h12q6 0 6 5t-6 5h-2',
      done:'m5 12 5 5L20 6', dismiss:'M6 6l12 12m0-12L6 18'
    };
    const button=(action,index,short=index)=>
      '<button type="button" data-model-action="'+action+'" aria-label="'+words[index]+'" title="'+words[index]+'">'+
      '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+paths[action]+'"/></svg>'+
      '<span>'+words[index]+'</span>'+(short!==index?'<small>'+words[short]+'</small>':'')+'</button>';
    dock.innerHTML='<div class="model-head"><span class="tool-icon">'+icon('plant')+'</span><strong id="model-action-name"></strong>'+
      button('restore',5)+button('done',0)+button('dismiss',6)+'</div>'+
      '<div class="model-row">'+button('copy',1,12)+button('paste',2)+button('duplicate',3,13)+button('delete',4)+'</div>';
    plantContext.before(dock);
    const name=$('#model-action-name',dock);
    const buttons=Object.fromEntries([...dock.querySelectorAll('button')].map(button=>[button.dataset.modelAction,button]));
    const row=$('.model-row',dock);
    const finishes=['',...window.NomadWoodCargo.materials];
    const finishLabels=({
      ru:'Доска|Орех|Дуб|Ясень|Палисандр|Чёрный мрамор|Белый мрамор|Зелёный мрамор|Сланец|Гранит|Песчаник|Латунь|Сталь',
      es:'Tabla|Nogal|Roble|Fresno|Palisandro|Mármol negro|Mármol blanco|Mármol verde|Pizarra|Granito|Arenisca|Latón|Acero',
      id:'Papan|Walnut|Ek|Ash|Sonokeling|Marmer hitam|Marmer putih|Marmer hijau|Batu sabak|Granit|Batu pasir|Kuningan|Baja'
    }[locale.current().primary]??'Board|Walnut|Oak|Ash|Rosewood|Black marble|White marble|Green marble|Slate|Granite|Sandstone|Brass|Steel').split('|');
    const samples=document.createElement('div');
    samples.className='stock-samples';
    samples.hidden=true;
    dock.append(samples);
    function populateSamples(){
      for(const [i,id] of finishes.entries()){
        const b=document.createElement('button');
        b.type='button';b.dataset.finish=id;
        b.title=finishLabels[i];b.setAttribute('aria-label',b.title);
        b.style.backgroundImage=id?'url("./materials/'+id+'/sample.webp")':'linear-gradient(95deg,#ac7b4f,#bf9669)';
        b.onclick=()=>{
          const selected=objectTools.selection?.[0];
          if(!selected||(!selected.spacePanel&&selected.id!==woodId)||gesture)return;
          if(objectTools.editing&&!objectTools.clear(true))return;
          if(selected.spacePanel){
            const panel=space.panelObjects().find(item=>item.id===selected.id);
            if(panel){
              space.editPanel({...panel,material:id||undefined});
              objectTools.choose(space.panelObjects().find(item=>item.id===selected.id));
            }
            return;
          }
          const pose=woodPose.pose;
          const {saved}=woodPose.commit({...pose,...window.NomadWoodCargo.stock(woodStock(pose)),material:id||undefined});
          syncWoodPose();
          if(!saved)notice(t('plant.notSaved'));
          objectTools.choose(woodObject());
        };
        samples.append(b);
      }
    }
    const deleted=[];
    let clipboard, brief=true, wasActive=false;
    const selectedPlant=()=>objectTools.selection?.find(item=>item.cardId);
    const title=item=>displayTitle(byId.get(item.cardId));

    function paint() {
      const stock=objectTools.selection?.[0];
      const board=(stock?.spacePanel||stock?.id===woodId) && !!tableRenderer;
      samples.hidden=!board;
      $('.tool-icon',dock).hidden=board;
      if(board){
        if(!samples.childElementCount)populateSamples();
        dock.hidden=buttons.done.hidden=false;
        row.hidden=buttons.restore.hidden=buttons.dismiss.hidden=true;
        toolbox.toggleAttribute('data-model-dock',true);
        if(!wasActive&&toolbox.classList.contains('is-panel-collapsed'))toolbox.querySelector('.dock-handle').click();
        wasActive=true;
        const material=stock.material??'';
        const label=finishLabels[finishes.indexOf(material)]+' · '+[stock.width,stock.height,stock.thickness].map(Math.round).join(' × ');
        if(name.textContent!==label)name.textContent=label;
        if(samples.dataset.current!==material){
          samples.dataset.current=material;
          for(const b of samples.children)b.setAttribute('aria-pressed',String(b.dataset.finish===material));
        }
        return;
      }
      const item=selectedPlant(), last=deleted.at(-1);
      const recall=!item && !objectTools.active && !plantMode && !catalog.open && brief && (last || clipboard);
      dock.hidden=!item&&!recall;
      toolbox.toggleAttribute('data-model-dock',!!item);
      if (item && !wasActive && toolbox.classList.contains('is-panel-collapsed')) {
        toolbox.querySelector('.dock-handle').click();
      }
      wasActive=!!item;
      if (dock.hidden) return;
      const label=item ? (clipboard?.id===item.id?words[7]+' · ':'')+title(item)
        : last ? words[8]+' · '+title(last.record) : words[7]+' · '+title(clipboard);
      if (name.textContent!==label) name.textContent=label;
      buttons.restore.hidden=!last;
      buttons.done.hidden=!item;
      buttons.dismiss.hidden=!!item;
      buttons.paste.disabled=!clipboard;
      for (const id of ['copy','duplicate','delete']) buttons[id].hidden=!item;
      if (!item && !last) {
        if (buttons.paste.parentElement===row) buttons.dismiss.before(buttons.paste);
      } else if (buttons.paste.parentElement!==row) buttons.duplicate.before(buttons.paste);
      row.hidden=!item;
    }
    function refresh(id) {
      plantedLayout=plantings.layout(woodRect);
      syncPlanting(); drawCards();
      const inserted=plantedLayout.find(p=>p.id===id);
      if (inserted) objectTools.choose(inserted);
      updateDock();
    }
    function insert(record) {
      if (!plantings.insert(record)) {notice(t('plant.notSaved'));return false;}
      refresh(record.id);
      return true;
    }
    function duplicate(source) {
      const item=plantings.copyOf(source);
      const step=Math.max(32,source.height*.66);
      const frame=articleFrame();
      let nearest;
      const inset=Math.min(frame.width*.35,frame.height*.3,source.height*camera.pose.zoom*.31);
      for (const ring of [1,1.6,2.4]) for (const turn of [0,1,-1,2,-2,3,-3,4]) {
        const a=turn*Math.PI/4;
        const p=camera.toScreen({x:source.x+step*ring*Math.cos(a),y:source.y+step*ring*Math.sin(a)},source.z);
        if (!inPlantRect(p,frame,-10)) continue;
        const site=plantSite(p,item);
        if (site.plant.blocked || site.plant.surfaceId!==source.surfaceId) continue;
        const crown=camera.toScreen(site.plant,site.plant.z+site.plant.height*.8);
        if (inPlantRect(crown,frame,-inset)) return insert(site.record);
        nearest??=site.record;
      }
      if(nearest) return insert(nearest);
      // No silent placement under paper or off screen.
      beginPlanting(item);
      notice(words[10]);
    }
    function remove(id,showRecall=true) {
      const last=plantings.remove(id);
      if(!last){notice(t('plant.removeFailed'));return;}
      brief=showRecall;
      deleted.push(last);
      if(deleted.length>16)deleted.shift();
      refresh();
    }
    function run(action) {
      if (gesture || plantMode || catalog.open || toolbox.hasAttribute('data-terrain-dock')) return false;
      const item=selectedPlant();
      if (action==='dismiss') {brief=false;paint();return true;}
      if (action==='copy' && item) {
        clipboard={...item}; brief=true; paint();return true;
      }
      if (action==='done' && (item||objectTools.selectedId===woodId||objectTools.selection?.[0]?.spacePanel)) return objectTools.clear(true);
      if (action==='restore' && deleted.length) {
        const last=deleted.at(-1), pose=plantings.pose(last.record,woodRect);
        if (objectTools.active && !objectTools.clear(true)) return true;
        if (!pose || !plantClear(pose)) {notice(t('plant.blocked'));return true;}
        if (!plantings.insert(last.record,last.index)) {notice(t('plant.notSaved'));return true;}
        deleted.pop();
        refresh(pose.id);
        return true;
      }
      if (action==='delete' && item) {
        if (!objectTools.clear(true)) return true;
        remove(item.id);
        return true;
      }
      if (action==='duplicate' && item || action==='paste' && clipboard && (!objectTools.active || item)) {
        if (plantings.full) {notice(words[11]);return true;}
        if (item && !objectTools.clear(true)) return true;
        if (action==='duplicate') duplicate(item);
        else beginPlanting(plantings.copyOf(clipboard));
        return true;
      }
      return false;
    }
    dock.onclick=e=>{
      const button=e.target.closest('[data-model-action]');
      if (!button || button.disabled) return;
      run(button.dataset.modelAction);
      if (button.hidden || !button.getClientRects().length) viewport.focus({preventScroll:true});
    };
    function key(e) {
      if (e.defaultPrevented || e.altKey || e.shiftKey || e.isComposing || e.target.closest?.('input,textarea,select,[contenteditable],dialog')) return false;
      if (dock.contains(e.target) && ['Enter',' '].includes(e.key)) return true;
      const ctrl=e.ctrlKey||e.metaKey;
      if (ctrl && !window.getSelection()?.isCollapsed) return false;
      const action=ctrl ? ({KeyC:'copy',KeyV:'paste',KeyD:'duplicate',KeyZ:'restore'})[e.code]
        : ['Delete','Backspace'].includes(e.key)?'delete':null;
      if (!action || e.repeat || !run(action)) return false;
      e.preventDefault();
      return true;
    }
    return {key,paint,insert,remove,words};
  }
  function createPlantGroupTool() {
    const {marquee,translateGroup}=window.NomadTablePlanting;
    const box=document.createElement('div'), grip=document.createElement('button');
    box.style.cssText='position:fixed;z-index:20;pointer-events:none;border:1.5px dashed #326951;background:#65ae7e20;border-radius:8px';
    grip.style.cssText='position:absolute;left:50%;top:100%;transform:translate(-50%,5px);pointer-events:auto;background:#fff3d4;color:#214931;border:1px solid currentColor;border-radius:14px;min-width:48px;height:34px;cursor:move';
    grip.type='button';
    grip.dataset.groupMove='';
    grip.title=({ru:'Переместить растения',es:'Mover plantas',id:'Pindahkan tanaman'})[locale.current().primary] || 'Move plants';
    box.hidden=true;
    box.append(grip);
    document.body.append(box);
    let ids=new Set(), drag, preview;
    const project=(p,z)=>camera.toScreen(p,z);
    function rect(left,top,width,height) {
      box.hidden=false;
      Object.assign(box.style,{left:left+'px',top:top+'px',width:width+'px',height:height+'px'});
    }
    function paint() {
      if (drag?.select) return;
      const group=(preview || visiblePlantings).filter(p=>ids.has(p.id)).map(p=>project(p,p.z));
      if (!group.length || group.length!==ids.size) { box.hidden=true; return; }
      const xs=group.map(p=>p.x), ys=group.map(p=>p.y);
      const left=Math.min(...xs), top=Math.min(...ys);
      rect(left-18,top-18,Math.max(...xs)-left+36,Math.max(...ys)-top+36);
      grip.hidden=false;
      grip.textContent='✥ '+ids.size;
    }
    new MutationObserver(paint).observe(world,{attributes:true,attributeFilter:['style']});
    function start(e,select) {
      if (drag || gesture || plantMode || objectTools.editing || e.pointerType!=='mouse' || e.button!==0 ||
          !tableRenderer || !visiblePlantings.length) return;
      if (select && (!e.shiftKey || ![viewport,world,ground,plantLayer].includes(e.target))) return;
      e.preventDefault();
      e.stopPropagation();
      camera.stop();
      const origin=scenePoint(e);
      drag={select,id:e.pointerId,origin,point:camera.toWorld(origin)};
      e.currentTarget.setPointerCapture(e.pointerId);
      if (select) { grip.hidden=true; rect(origin.x,origin.y,0,0); }
    }
    viewport.addEventListener('pointerdown',e=>start(e,true),true);
    grip.addEventListener('pointerdown',e=>start(e,false));
    function update(e) {
      const p=scenePoint(e), a=drag.origin;
      if (drag.select) {
        rect(Math.min(a.x,p.x),Math.min(a.y,p.y),Math.abs(p.x-a.x),Math.abs(p.y-a.y));
        return;
      }
      const end=camera.toWorld(p);
      preview=translateGroup(plantedLayout,ids,{x:end.x-drag.point.x,y:end.y-drag.point.y},plantClear);
      box.style.borderColor=preview?'':'#a43623';
      syncPlanting();
    }
    function finish(e) {
      const active=drag;
      drag=undefined;
      if (active?.select && e) {
        ids=new Set(marquee(visiblePlantings,active.origin,scenePoint(e),project).map(p=>p.id));
      } else if (preview && e) {
        const next=preview.filter(p=>ids.has(p.id)).map(p=>p.surfaceId==='wood'?{...p,...woodPlantLocal(p)}:p);
        if (plantings.moveGroup(next)) plantedLayout=plantings.layout(woodRect);
        else notice(t('plant.notSaved'));
      } else if (!active) ids.clear();
      preview=undefined;
      box.style.borderColor='';
      syncPlanting();
      paint();
    }
    for (const type of ['pointermove','pointerup','pointercancel','lostpointercapture']) {
      window.addEventListener(type,e=>{
        if (drag?.id!==e.pointerId) return;
        e.stopPropagation();
        if (type==='pointermove' || type==='pointerup') update(e);
        if (type!=='pointermove') finish(type==='pointerup'?e:null);
      },true);
    }
    window.addEventListener('keydown',e=>{
      if (e.key==='Escape' && (drag || ids.size)) { e.stopPropagation(); finish(); }
    },true);
    for (const type of ['blur','wheel']) window.addEventListener(type,()=>{ if(drag) finish(); },true);
    return {paint,get preview(){return preview;}};
  }

  function inPlantRect(point, rect, border = 0) {
    if (!rect) return false;
    return point.x >= rect.x - border && point.y >= rect.y - border
      && point.x <= rect.x + rect.width + border && point.y <= rect.y + rect.height + border;
  }

  let sentPlantPreview = null;
  function syncPlanting() {
    if (!tableRenderer || (!plantedLayout.length && !plantPreview && !sentPlantPreview
      && !renderedPlantings.length)) return;
    // Sheets can overlap a crown. Only the root is subject to placement checks.
    const layout = plantGroupTool?.preview ?? plantedLayout;
    if (layout.length !== visiblePlantings.length || layout.some((plant, i) => plant !== visiblePlantings[i])) {
      visiblePlantings = layout;
    }
    const preview = objectTools.preview?.cardId ? objectTools.preview : undefined;
    // Keep world instances under translucent controls. The renderer culls
    // against the camera, and the DOM controls retain input priority.
    const moving = objectTools.movingPlant;
    const plants = visiblePlantings.filter(plant => plant.id !== moving?.id)
      .map(plant => plant.id === preview?.id ? preview : plant);
    if (plants.length !== renderedPlantings.length || plants.some((plant,index) => plant !== renderedPlantings[index])) {
      renderedPlantings = plants;
    }
    plantGroupTool?.paint();
    sentPlantPreview = moving ?? plantPreview;
    tableRenderer.setPlanting({plants:renderedPlantings,preview:sentPlantPreview});
  }

  function plantClear(plant,plants=plantedLayout) {
    return plantings.clear(plant,{wood:woodRect, local:woodPlantLocal, plants,
      obstacles:[mapSurface(),periodicContactSurface(),bookWorldFootprint(),packageLabel,...paperFootprints()],
      overlaps:worldOverlap, hitsCard:root=>cards.some(card=>window.NomadTableContact.overlaps(card,contactSurface(root)))});
  }

  function plantSite(screen, item) {
    const {surfaceId,point,local,rect:base} = window.NomadWorldSupport.pick(screen,camera,
      [{surfaceId:'wood',rect:woodRect}]);
    const record = {id:item.id,cardId:item.cardId,surfaceId,x:local.x,y:local.y,scale:item.scale};
    if (Number.isFinite(item.yaw)) record.yaw=item.yaw-(base?.angle ?? 0);
    const plant = plantings.pose(record,woodRect);
    const allowed = viewport.contains(document.elementFromPoint(screen.x,screen.y))
      && plantSiteFree(screen,point,base,item.id) && plantClear(plant);
    return {record,plant:allowed ? plant : {...plant,blocked:true}};
  }

  function plantSiteFree(screen,point,base,ignoreId) {
    const footprint = mapFoot();
    const mapOverlap = mapPose.hit(point,{...footprint,x:footprint.x-12,y:footprint.y-12,
      width:footprint.width+24,height:footprint.height+24},getMapPose());
    const free = !mapOverlap && [periodicBounds(), collectionBook.snapshot.bounds, ...paperFootprints()]
      .every(rect => !inPlantRect(point, rect, 12));
    if (!free || (!base && onWood(point))) return undefined;
    for (const card of cards) {
      const pose = displayedPose(card);
      const above = camera.toWorld(screen, pose.elevation);
      const angle = -card.angle * Math.PI / 180;
      const dx = above.x - card.x;
      const dy = above.y - card.y;
      if (Math.abs(dx * Math.cos(angle) - dy * Math.sin(angle)) < 104
        && Math.abs(dx * Math.sin(angle) + dy * Math.cos(angle)) < 161) return undefined;
    }
    if (plantedLayout.some(plant => plant.id !== ignoreId && Math.hypot(point.x - plant.x, point.y - plant.y) < 15)) return undefined;
    return true;
  }

  function plantedAt(screen) {
    if (!screen || !plantedLayout.length) return;
    const hit=tableRenderer?.pickPlant?.(screen);
    return hit && plantedLayout.find(plant=>plant.id===hit.id);
  }

  function updatePlantHint() {
    if (!plantMode) return;
    const mouse=matchMedia('(any-hover: hover)').matches;
    const key=!plantMode.ready ? 'plant.loading' : !mouse ? 'plant.place' :
      plantMode.overPlant ? 'plant.remove' : 'plant.mouse';
    const line=$('[data-plant-hint]',plantContext),hint=t(key);
    if(line.textContent!==hint)line.textContent=hint;
  }

  function pointPlanting(screen) {
    if (!plantMode) return undefined;
    plantMode.screen = screen;
    if (!plantMode.ready) return undefined;
    const overPlant=Boolean(plantedAt(screen));
    if (overPlant!==Boolean(plantMode.overPlant)) {
      plantMode.overPlant=overPlant;
      updatePlantHint();
    }
    const site = screen && !overPlant && plantSite(screen,plantMode);
    plantPreview = site?.plant ?? null;
    if (plantPreview) viewport.dataset.plantPreview = plantPreview.blocked ? 'blocked' : 'valid';
    else delete viewport.dataset.plantPreview;
    // Clearing a preview sends the null snapshot as well, even before the first planting.
    syncPlanting();
    return plantPreview?.blocked ? undefined : site?.record;
  }

  function refreshPlantPointer(screen) {
    // Instance picking reads the last rendered scene. Recast on the next
    // painted state unless the user already moved or left the tool.
    const mode=plantMode;
    mode.screen=screen;
    if (!window.requestAnimationFrame || !matchMedia('(any-hover: hover)').matches) return;
    window.requestAnimationFrame(()=>{
      if (plantMode===mode && mode.screen===screen) pointPlanting(screen);
    });
  }

  function secondaryPlanting(screen) {
    if (!plantMode) return;
    const hit=plantedAt(screen);
    if (!hit) {
      finishPlanting();
      return;
    }
    pointPlanting(null);
    modelActions.remove(hit.id,false);
    refreshPlantPointer(screen);
  }

  function finishPlanting() {
    if (!plantMode) return;
    pointPlanting(null);
    plantMode = undefined;
    delete viewport.dataset.planting;
    updateDock();
    drawCards();
  }

  function canPlant(id) {
    return Boolean(tableRenderer && ['webgl2','webgpu'].includes(viewport.dataset.renderer) && Object.hasOwn(plantSpecies, id));
  }

  async function beginPlanting(copy,keyboard=false) {
    const cardId=copy?.cardId ?? selected?.id;
    if (plantMode || !cardId || !canPlant(cardId)) return;
    const mode = copy ? {...copy,once:true,ready:false} : {id:plantings.createId(),cardId,ready:false};
    plantMode = mode;
    viewport.dataset.planting = 'loading';
    camera.stop();
    updateDock();
    drawCards();
    try { await tableRenderer.preparePlant(mode.cardId); }
    catch {
      if (plantMode === mode) { finishPlanting(); notice(t('plant.missing')); }
      return;
    }
    if (plantMode !== mode) return;
    mode.ready = true;
    viewport.dataset.planting = 'active';
    updateDock();
    viewport.focus({preventScroll:true});
    // Pointer activation has no target until the user enters the scene.
    // Preserve movement during asynchronous model loading.
    if (mode.screen || !keyboard) { pointPlanting(mode.screen); return; }
    const frame = visibleFrame();
    for (const [x,y] of [[.5,.52],[.26,.62],[.74,.62],[.26,.29],[.74,.29]]) {
      if (pointPlanting({x:frame.x+frame.width*x,y:frame.y+frame.height*y})) break;
    }
  }

  function placePlant(screen) {
    const record = pointPlanting(screen);
    if (!record) { pointPlanting(null); notice(t('plant.blocked')); return; }
    if (plantings.full) { notice(modelActions.words[11]); return; }
    if (plantMode.once) {
      finishPlanting();
      modelActions.insert(record);
      return;
    }
    const result = plantings.commit(record);
    if (!result) return;
    plantedLayout = plantings.layout(woodRect);
    plantMode.id = plantings.createId();
    pointPlanting(null);
    // The next pointer move starts a fresh specimen with a new persistent ID.
    syncPlanting();
    refreshPlantPointer(screen);
    if(!result.saved)notice(t('plant.notSaved'));
  }

  function createFamilyMove(card) {
    const panel=journals.get(card.id);
    if (!panel || panel.growth?.animating || panel.layout().progress<.999) return;
    const start=deskPoint(card);
    const move=panel.familyTranslation();
    const prior=panel.growth?.position;
    let dx=0,dy=0,done=false,preview=false;
    const valid=()=>journals.get(card.id)===panel && !panel.growth?.animating && move.valid();
    function update(x,y) {
      if(done || !valid() || !Number.isFinite(x) || !Number.isFinite(y) || !move.allowed(x,y) ||
        Math.max(Math.abs(start[0]+x),Math.abs(start[1]+y))>100000)return;
      if(preview && x===dx && y===dy)return;
      dx=x;dy=y;preview=true;
      panel.familyPreview={prior,carry:true};
      move.paint(dx,dy,false);
    }
    function cancel() {
      if(done)return;
      done=true;
      delete panel.familyPreview;
      if(preview && valid())move.paint(0,0,false);
    }
    function commit() {
      if(done || !preview || !valid() || Math.hypot(dx,dy)<.01 ||
         !move.allowed(dx,dy) || Math.max(Math.abs(start[0]+dx),Math.abs(start[1]+dy))>100000){
        cancel();
        return false;
      }
      const point=[start[0]+dx,start[1]+dy,start[2],start[3]];
      // The history entry owns the placement AND the paper transform.
      const restore=familyUndo(card.id,start,dx,dy);
      if(!placements.moveFamily(card.id,point,restore)){cancel();return false;}
      done=true;
      delete panel.familyPreview;
      card.x=point[0];card.y=point[1];
      move.paint(dx,dy,true);
      navigation.persist();
      animateBodies();
      return true;
    }
    return {update,cancel,commit,get offset(){return {x:dx,y:dy};}};
  }

  // Do not retain old detached paper elements or their GPU material in undo history.
  function familyUndo(id,start,dx,dy) {
    return ()=>{
      const source=cards.find(item=>item.id===id);
      if(!source)return;
      const inverse=journals.get(id)?.familyTranslation();
      Object.assign(source,{x:start[0],y:start[1],angle:start[2],z:start[3]});
      inverse?.paint(-dx,-dy,true);
      drawCards();
    };
  }
  // Keep the translated ink and mesh on the same plane. Use changes in
  // velocity to give successive sheets a small, damped vertical response.
  const carriedSpreads=new WeakMap();
  function liftedSpread(panel,sheets) {
    const now=performance.now(),r=sheets[0].sheetBounds;
    let state=carriedSpreads.get(panel);
    const personal=personalSession?.panel===panel;
    const rise=personal ? (panel.familyPreview?34:0) : standardFamilyRise(panel.id);
    if(!rise && !state)return sheets;
    if(!state){
      state={x:r.x,y:r.y,time:now,lift:0,wave:0};
      carriedSpreads.set(panel,state);
    }
    const dt=Math.max(1,Math.min(60,now-state.time));
    const follow=1-Math.exp(-dt/58);
    const speed=Math.max(-1,Math.min(1,(r.x-state.x+.6*(r.y-state.y))/dt));
    state.wave+=(speed-state.wave)*follow;
    state.lift=personal && !motion.matches ? state.lift+(rise-state.lift)*follow : rise;
    Object.assign(state,{x:r.x,y:r.y,time:now});
    if(!rise && state.lift<.2){
      carriedSpreads.delete(panel);
      for(const sheet of sheets)sheet.ink?.parentElement?.style.removeProperty('translate');
      return sheets;
    }
    if(personal && Math.abs(rise-state.lift)>.1)animateBodies();
    return sheets.map((sheet,i)=>{
      const dz=state.lift*(1+(motion.matches?0:.095*state.wave*Math.cos(i*1.8)));
      const owner=sheet.ink?.parentElement;
      if(owner)owner.style.translate='0px 0px '+dz+'px';
      return {...sheet,carrying:true,elevation:sheet.elevation+dz};
    });
  }

  function hasOpenJournal(id) {
    const journal = journals.get(id);
    return Boolean(journal && !journal.element.hidden) || isJournalFolding(id);
  }

  function isJournalFolding(id) {
    for (const panel of foldingPapers) if (panel.mode === 'article' && panel.id === id) return true;
    return false;
  }

  function gripsJournalFamily(current) {
    const pose = displayedPose(current.card);
    const grip = findGrip({...current.card,...pose},current.start,pose.elevation);
    // Card-local Y increases down the face. The cord leaves 58 units
    // below the top edge of the 304-unit stock.
    return grip.y <= -152 + 58;
  }

  function pullJournal(current, point, now = performance.now()) {
    const {card}=current;
    if (journalTug?.gesture!==current) {
      if (leafMotion) return;
      const move=createFamilyMove(card);
      if (!move) return;
      const base=displayedPose(card).elevation;
      const panel=journals.get(card.id);
      const sheets=[panel.layout(),...(panel.growth?.snapshots()??[])];
      const raised=Math.max(base,...sheets.map(sheet=>sheet.elevation??0))+liftHeight;
      journalTug={card,gesture:current,start:deskPoint(card),base,raised,
        elevation:base,startedAt:now,grab:camera.toWorld(current.start,base),move};
    }
    const tug=journalTug;
    const progress=motion.matches ? 1 : clamp((now-tug.startedAt)/142,0,1);
    tug.rise=1-(1-progress)**3;
    tug.elevation=tug.base+(tug.raised-tug.base)*tug.rise;
    const at=camera.toWorld(point,tug.elevation);
    tug.move.update(at.x-tug.grab.x,at.y-tug.grab.y);
    animateBodies();
  }

  function releaseJournalTug(current,released) {
    if (!journalTug?.move || journalTug.gesture!==current) return;
    const {card,move,rise,elevation}=journalTug;
    journalTug=undefined;
    if (released && move.commit() && rise>0 && !motion.matches) {
      journalTug={card,rise,elevation,releasedAt:performance.now()};
    } else move.cancel();
    animateBodies();
  }

  function standardFamilyRise(id,now=performance.now()) {
    const tug=journalTug;
    if (motion.matches || tug?.card.id!==id) return 0;
    const fall=tug.releasedAt===undefined ? 0 : clamp((now-tug.releasedAt)/165,0,1);
    return (tug.rise??0)*liftHeight*.56*(1-fall**2);
  }

  function sampleJournalTug(now) {
    const tug=journalTug;
    if (!tug) return;
    if (tug.move) {
      if (tug.rise<1) pullJournal(tug.gesture,tug.gesture.point,now);
      return {card:tug.card,...tug.move.offset,elevation:tug.elevation};
    }
    if (motion.matches || now-tug.releasedAt>=165 || gesture?.card===tug.card && gesture.mode!=='journal-path') {
      journalTug=undefined;
      return;
    }
    const fall=clamp((now-tug.releasedAt)/165,0,1);
    animateBodies();
    return {card:tug.card,elevation:tug.elevation*(1-fall**2)};
  }

  function updateTabs(physical, sheet, now) {
    const resting = physical.get(selected);
    const alignAvailable = canAlign(selected);
    $('#selection-actions [data-align]').hidden = !alignAvailable;
    const idle = resting && journalTug?.card!==selected && mapTravel?.card !== selected && !selected.turn && !selected.bookGrow && !resting.settling
      && !resting.landing && throwFlight?.card !== selected
      && !(gesture?.card === selected && (gesture.mode === 'card' || gesture.caughtThrow));
    const covered = idle && [...physical].some(([card, pose]) => card !== selected
      && cardRest.overlapRise(resting.surface, pose.surface) > .08);
    if (selected && (!idle || covered)) tabBlocked = {id:selected.id, until:now + 75};
    const available = idle && !covered && sheet?.mode !== 'tree'
      && !plantMode && !collectionBook.active && view !== 'periodic';
    const waiting = available && tabBlocked?.id === selected.id && now < tabBlocked.until;
    if (waiting) animateBodies();
    const open = Boolean(available && !waiting);
    const amountAt = () => {
      if (!tabTransition || motion.matches) return Number(tabOpen);
      const progress = clamp((now - tabTransition.start) / (tabOpen ? 225 : 100), 0, 1);
      if (progress < 1) animateBodies();
      return tabTransition.from + (Number(tabOpen) - tabTransition.from) * (1 - (1-progress) ** 3);
    };
    if (open && tabPose?.id !== selected.id) {
      tabOpen = false;
      tabTransition = undefined;
      tabPose = undefined;
    }
    if (open !== tabOpen) {
      tabTransition = {from:amountAt(), start:now};
      tabOpen = open;
    }
    const amount = amountAt();
    const expanded = open && amount >= .98;
    const owner = open ? selected : cards.find(card => card.id === tabPose?.id);
    const pose = physical.get(owner);
    if (!expanded && tabs.contains(document.activeElement)) nodes.get(tabPose?.id)?.focus({preventScroll:true});
    tabs.inert = !expanded;
    tabs.hidden = !pose || (!open && amount <= 0);
    if (tabs.hidden) { tabPose = undefined; return; }
    const {id,x,y,angle} = owner;
    const {top:elevation,tiltX,tiltY} = pose;
    const slots = open ? refreshTabs(byId.get(id), !alignAvailable) : tabPose.slots;
    // The book grip slides back under the card as the paper clears it.
    // Read the very same travel on the return stroke, including interruption.
    const paper=journals.get(id)??[...foldingPapers].find(p=>p.id===id&&p.mode==='article');
    const articleEdge=articleTravel(owner,{id,x,y,angle,elevation,tiltX,tiltY},paper,now);
    const articleAmount=paper&&paper.layout().progress>=1?0:1;
    const article=tabs.querySelector('[data-tab="article"]');
    if(article){
      article.inert=Boolean(paper);
      article.style.visibility=articleAmount?'':'hidden';
      article.style.setProperty('--tab-closed',1-amount*articleAmount);
    }
    // Inactive tabs still share the moving card's pose until they are under its face.
    tabPose = {id,x,y,angle,elevation,tiltX,tiltY,slots,articleAmount,articleBusy:Boolean(paper||articleEdge),articleEdge};
    const point = surfacePoint(tabPose, {x:0,y:0,z:-(globalThis.NomadCardStock?.inset??.187)});
    tabs.style.left = `${point.x}px`;
    tabs.style.top = `${point.y}px`;
    tabs.style.transform = `translateZ(${point.z}px) rotate(${tabPose.angle}deg) rotateX(${tabPose.tiltX}deg) rotateY(${tabPose.tiltY}deg)`;
    tabs.style.setProperty('--tab-closed', 1 - amount);
    return {...tabPose, amount, expanded};
  }

  function compact() { return mobileControls.matches; }

  function visibleFrame() {
    const width = viewport.clientWidth;
    const height = viewport.clientHeight;
    const margin = compact() ? 12 : 73;
    const safeTop = parseFloat(getComputedStyle(viewport).getPropertyValue('--table-safe-top')) || 0;
    const top = safeTop + (compact() ? 14 : 28);
    const bottom = height - toolbox.getBoundingClientRect().top + (compact() ? 27 : 14);
    return { x: margin, y: top, width: Math.max(100, width - margin * 2), height: Math.max(100, height - top - bottom) };
  }

  function aim(rect, cap, duration) { camera.fly(camera.fit(rect, visibleFrame(), cap), duration); }

  function articleFrame() {
    const frame = visibleFrame();
    if (zoomRuler.classList.contains('is-panel-collapsed')) return frame;
    const rail = $('.zoom-controls').getBoundingClientRect();
    const width = Math.min(rail.left-10,viewport.clientWidth-rail.width-24)-frame.x;
    return {...frame,width:Math.max(100,Math.min(frame.width,width))};
  }

  function planBookClearance(blockers,area,anchor) {
    if (!blockers.length) return [];
    const occupied = cards.filter(card => !blockers.includes(card));
    const avoid = [mapSurface(),...periodicFootprints(),woodRect,packageLabel,...paperFootprints(),
      ...(typeof deck === "undefined" ? [] : deck?.surfaces() ?? []),...plantedLayout.map(plantBounds)].filter(Boolean);
    const moves = [];
    for (const card of blockers) {
      if (gesture?.card === card || fixedBookCard(card)) {
        continue;
      }
      const center = anchor ? bookPose.local(card,anchor) : card;
      const angle = (card.angle - (anchor?.yaw ?? 0)) * Math.PI / 180;
      const halfX = 95 * Math.abs(Math.cos(angle)) + 152 * Math.abs(Math.sin(angle));
      const halfY = 95 * Math.abs(Math.sin(angle)) + 152 * Math.abs(Math.cos(angle));
      const edges = [
        {x:center.x,y:area.y - halfY - 9,parallel:'x'},
        {x:center.x,y:area.y + area.height + halfY + 9,parallel:'x'},
        {x:area.x - halfX - 9,y:center.y,parallel:'y'},
        {x:area.x + area.width + halfX + 9,y:center.y,parallel:'y'},
      ];
      const targets = edges.flatMap(({x,y,parallel}) => [0,-75,75,-150,150,-225,225].map(offset => ({
        x:x + (parallel === 'x' ? offset : 0), y:y + (parallel === 'y' ? offset : 0), angle:card.angle,
      }))).map(point => anchor ? {...bookPose.point(point,anchor),angle:card.angle} : point);
      const distance = point => Math.hypot(point.x - card.x, point.y - card.y);
      const nearby = targets.sort((a,b) => distance(a) - distance(b));
      const free = target => !avoid.some(rect => window.NomadTablePhysics.overlapsRect(target,rect));
      const clear = target => free(target) && !occupied.some(other => window.NomadTablePhysics.overlaps(target,other,8));
      // Prefer a short sideways slide to going all the way around the book.
      const local = nearby.filter(point => distance(point) <= distance(nearby[0]) + 165);
      const next = local.find(clear) ?? (anchor ? local.find(free) ?? local[0] : nearby.find(clear));
      if (!next) {
        if (anchor) continue;
        return;
      }
      occupied.push(next);
      moves.push({card, x:card.x, y:card.y, next});
    }
    return moves;
  }

  function startBookSlide(moves,done) {
    bookSlide = {moves, done, fraction:0, last:undefined};
    advanceBookSlide(performance.now());
  }

  function advanceBookSlide(now) {
    if (!bookSlide) return;
    const slide = bookSlide;
    const elapsed = slide.last === undefined ? 16.7 : Math.max(1, now - slide.last);
    slide.last = now;
    slide.fraction = motion.matches ? 1 : Math.min(1, slide.fraction + Math.min(.26, elapsed / 245));
    const fraction = 1 - (1 - slide.fraction) ** 2;
    for (const {card,x,y,next} of slide.moves) {
      card.x = x + (next.x - x) * fraction;
      card.y = y + (next.y - y) * fraction;
    }
    drawCards();
    if (slide.fraction < 1) requestAnimationFrame(advanceBookSlide);
    else {
      bookSlide = undefined;
      savePositions();
      slide.done();
    }
  }

  // Clip the actual card in the spread's coordinates. The strap, tabs and
  // the swept volume of the moving cover do not count towards occlusion.
  function bookCoverage(card,area,anchor) {
    const center = bookPose.local(card,anchor);
    const angle = (card.angle-anchor.yaw)*Math.PI/180;
    const c=Math.cos(angle), s=Math.sin(angle);
    let polygon = [[-95,-152],[95,-152],[95,152],[-95,152]].map(([x,y]) =>
      ({x:center.x+x*c-y*s,y:center.y+x*s+y*c}));
    for (const [axis,edge,sign] of [['x',area.x,1],['x',area.x+area.width,-1],
      ['y',area.y,1],['y',area.y+area.height,-1]]) {
      const clipped=[];
      let prev=polygon.at(-1);
      for (const point of polygon) {
        const a=(prev[axis]-edge)*sign, b=(point[axis]-edge)*sign;
        if ((a<0)!==(b<0)) {
          const t=a/(a-b);
          clipped.push({x:prev.x+(point.x-prev.x)*t,y:prev.y+(point.y-prev.y)*t});
        }
        if (b>=0) clipped.push(point);
        prev=point;
      }
      if (!clipped.length) return 0;
      polygon=clipped;
    }
    return Math.abs(polygon.reduce((sum,p,i) => {
      const q=polygon[(i+1)%polygon.length];
      return sum+p.x*q.y-p.y*q.x;
    },0))/(2*190*304);
  }

  function bookBlockers(area=bookLayout.pageBounds(bookOrigin),anchor=bookDisplayPose) {
    return cards.filter(card => !card.bookPull && card !== throwFlight?.card && !fixedBookCard(card) &&
      bookCoverage(card,area,anchor) > .90000001);
  }

  function requestBookOpen(open) {
    if (bookSlide || collectionBook.open) return;
    const anchor=bookDisplayPose, area=bookLayout.pageBounds(bookOrigin);
    const blockers=bookBlockers(area,anchor);
    const moves=planBookClearance(blockers,area,anchor);
    // Use the same underneath/extraction rule as the paper sheets. A card
    // on the closed cover is a rider, not underneath the unfolding page.
    bookUnderlay=Object.fromEntries(cards.filter(card => !card.bookPull &&
      bookCoverage(card,area,anchor)>0 && !bookCoverage(card,bookCover,anchor))
      .map(card => [card.id,[card.x,card.y,card.z]]));
    stableBookSupports=undefined;
    open();
    if (moves.length) startBookSlide(moves,()=>{});
  }

  let openingBookFromDock = false;
  let openingPersonalPocket = false;
  function openCollectionBook(slot) {
    if (collectionBook.open || openingBookFromDock) showCollectionBook(slot);
    else requestBookOpen(() => showCollectionBook(slot));
  }

  // The camera route and physical hinge are independent of the current selection.
  function activateBook() {
    if (collectionBook.active && !selected && !mappedArticle) return;
    collectionBook.setActive(true);
    if (selected || mappedArticle) select(undefined);
    else updateDock();
  }

  function releaseBookFocus() {
    if (!collectionBook.active) return;
    collectionBook.setActive(false);
    updateDock();
  }

  function showCollectionBook(slot) {
    objectTools.clear();
    if (view !== 'book') {
      if (gesturePaper && !gestureHelp.hidden) {
        gestureHelpButton.setAttribute('aria-expanded', 'false');
        hideZoomForHelp = false;
        syncZoomPanel();
        discardPaper(gesturePaper);
      }
      bookCamera = {view, hideZoomForMap, hideZoomForPaper};
      camera.stop();
      setView('book');
      hideZoomForBook = compact();
      syncZoomPanel();
    }
    if (!collectionBook.open) {
      collectionBook.setOpen(true);
      reflectBookOpen(true);
    }
    activateBook();
    camera.stop();
    const remembered = framing.enter('book',collectionBook.frame);
    const target = !openingPersonalPocket && remembered || bookOverviewPose();
    const trip = stationFlight = {destination:'book',target};
    camera.fly(target,480,true,(_progress,_ease,cancelled)=>{
      if (cancelled && stationFlight===trip) stationFlight=undefined;
    },()=>{
      if (stationFlight!==trip) return;
      stationFlight=undefined;
      navigation.persist();
    });
    if (Number.isInteger(slot)) {
      collectionBook.select(slot);
      collectionBook.focusSlot(slot);
    } else collectionBook.focusOpen();
    drawCards();
  }

  function bookOverviewPose() {
    const spread = collectionBook.frame;
    const transferRoom = compact() ? 0 : 345;
    const frame = {...spread, y:spread.y - transferRoom, height:spread.height + transferRoom};
    return camera.fit(frame,articleFrame(),1.05,{side:0,manualPitch:12,zoomTilt:0,roll:0});
  }

  function closeCollectionBook() {
    if (!collectionBook.open) return;
    if (bookBatch) cancelBookBatch();
    if (gesture?.mode === 'book-extract') {
      endMove();
      gesture = undefined;
      pointers.clear();
    }
    if (bookInsertion) finishBookInsertion(bookInsertion);
    if (bookSlide) return;
    // Only cards resting ON the pages need to leave before the cover turns.
    // A tucked card stays on the table throughout the reverse motion.
    const area=bookLayout.pageBounds(bookOrigin);
    const riders=cards.filter(card => !card.bookPull && card!==throwFlight?.card &&
      !(bookUnderlay?.[card.id] && bookUnderlay[card.id][2]===card.z) &&
      bookCoverage(card,area,bookDisplayPose)>0);
    const moves=planBookClearance(riders,area,bookDisplayPose);
    if (moves.length) startBookSlide(moves,()=>{});
    releaseBookFocus();
    reflectBookOpen(false);
    collectionBook.setOpen(false);
    if (view === 'book') {
      camera.stop();
      const previous = bookCamera;
      setView(previous?.view ?? 'free');
      hideZoomForMap = previous?.hideZoomForMap ?? false;
      hideZoomForPaper = previous?.hideZoomForPaper ?? false;
    }
    navigation.closeBook();
    $('#dock-navigation [data-flight="book"]').focus({preventScroll:true});
    syncZoomPanel();
    drawCards();
    navigation.persist();
  }

  function visitCollectionBook(personalId) {
    const visit = () => {
      if (typeof personalId === 'string' && !personalBook?.rows().some(row => row.id === personalId)) return;
      openingPersonalPocket = typeof personalId === 'string';
      try { navigation.go({view:'book'}); }
      finally { openingPersonalPocket = false; }
      if (typeof personalId === 'string') collectionBook.showPersonal(personalId);
    };
    if (collectionBook.open) {
      visit();
      return;
    }
    requestBookOpen(() => {
      openingBookFromDock = true;
      try { visit(); }
      finally { openingBookFromDock = false; }
    });
  }

  function reflectBookOpen(open) {
    refreshBatchAction(open);
    for (const button of all('#dock-navigation [data-flight="book"]')) button.setAttribute('aria-expanded', String(open));
  }

  function bookBlock(card) {
    if (!card) return '';
    if (bookInsertion || bookBatch) return 'book.waitCard';
    if (hasOpenJournal(card.id)) return 'book.foldArticle';
    if (card.id === salt?.id && salt.state && salt.state.mode !== 'free') return 'book.detachSalt';
    if (throwFlight?.card === card) return 'book.waitCard';
    return '';
  }

  function refreshBookEligibility() {
    refreshBatchAction(collectionBook.open);
    const block = bookBlock(selected);
    const official = activeBookId === 'atlas' && selected && !block;
    collectionBook.refresh({canPlace:Boolean(official), articleOpen:block === 'book.foldArticle',
      eligibleSlot:official ? placements.slotFor(selected.id) : null});
  }

  function refreshBatchAction(open) {
    bookActions.refresh({open:activeBookId === 'atlas' && open && collectionBook.active,busy:Boolean(bookBatch),saved:Boolean(placements.batchSnapshot()),count:cards.length});
  }

  function batchNotice(reason,id) {
    notice(bookActions.message(reason,byId.has(id) ? displayTitle(byId.get(id)) : id));
  }

  function sameBookPose(pose) {
    return pose && pose.x === bookDisplayPose.x && pose.y === bookDisplayPose.y && pose.yaw === bookDisplayPose.yaw;
  }

  function startBookBatch(kind) {
    if (activeBookId !== 'atlas' || !collectionBook.open || collectionBook.snapshot.animating || collectionBook.editionChanging
      || bookBatch || bookInsertion || bookSlide || throwFlight || gesture || pointers.size || woodCargo
      || objectTools.editing || pendingArticle || mapChanging
      || cards.some(card => card.bookPull || card.bookGrow || card.turn || card.vx || card.vy)) {
      return batchNotice('moving');
    }
    for (const card of cards) {
      if (hasOpenJournal(card.id)) return batchNotice('article-open',card.id);
      if (card.id === salt?.id && salt.state && salt.state.mode !== 'free') return batchNotice('salt-attached',card.id);
    }
    const desk = Object.fromEntries(cards.map(card => [card.id,[card.x,card.y,card.angle,card.z]]));
    const plan = placements.prepareBatch(kind,desk,bookDisplayPose,stationContacts);
    if (!plan.ok) return batchNotice(plan.reason,plan.id);
    if (kind === 'restore' && !sameBookPose(placements.batchSnapshot()?.bookPose)) {
      const surfaces = bookLayout.supportSurfaces(bookOrigin,1);
      for (const {id,point:[x,y,angle]} of plan.entries) {
        if (!bookPose.clear({surfaces,cards:[{x,y,angle}],pose:bookDisplayPose})) return batchNotice('book-blocked',id);
      }
    }
    const pages = new Map();
    for (const entry of plan.entries) {
      const page = Math.floor(entry.slot / bookSlots);
      if (!pages.has(page)) pages.set(page,[]);
      pages.get(page).push(entry);
    }
    const selectedId = selected?.id;
    notice('');
    clearStack();
    if (selected) select(undefined);
    bookBatch = {plan,selectedId,pose:{...bookDisplayPose},pages:pages.entries(),guard:new AbortController()};
    // Keep pointer and keyboard operations from moving a temporary desk copy.
    const options = {capture:true,signal:bookBatch.guard.signal};
    for (const type of ['pointerdown','click','keydown']) document.addEventListener(type,event => {
      if (event.key === 'Escape') cancelBookBatch();
      else if (event.target.closest?.('[data-book-action="cancel"]')) return;
      event.preventDefault();
      event.stopImmediatePropagation();
    },options);
    window.addEventListener('pagehide',() => cancelBookBatch(),options);
    refreshBatchAction(true);
    drawCards();
  }

  function beginBatchPage(batch,page,entries,now) {
    const collecting = batch.plan.kind === 'collect';
    const faces = new Map();
    const pending = [];
    for (const {id} of entries) {
      if (collecting && readyMeshes.has(id)) continue;
      const print = collectionBook.officialFace(id);
      if (print.canvas) faces.set(id,print.canvas);
      else pending.push(print.ready);
    }
    // Cards outside the viewport may have no table texture yet. Keep the
    // previous state visible until the matching full-colour prints are ready.
    if (pending.length) {
      batch.waiting = true;
      Promise.all(pending).then(prints => {
        if (bookBatch !== batch) return;
        batch.waiting = false;
        if (prints.some(print => !print)) finishBookBatch({reason:'failed'});
        drawCards();
      });
      return;
    }
    collectionBook.setBatchFlight(page,entries.map(entry => entry.id));
    batch.started = now;
    batch.flights = entries.map(({id,slot,point}) => {
      const pocket = collectionBook.pocketRect(slot);
      const [x,y,angle,z] = point;
      const card = collecting ? cards.find(item => item.id === id) : addCard(id,x,y,z);
      card.angle = angle;
      if (faces.has(id)) attachPocketPrint(card,faces.get(id),!collecting);
      card.landing = undefined;
      const home = {x:pocket.x+pocket.width/2,y:pocket.y+pocket.height/2,
        elevation:pocket.cardElevation ?? pocket.elevation,scale:pocket.width/190};
      const rise = collecting ? displayedPose(card).elevation : cardDepth;
      const heading = ((bookDisplayPose.yaw-angle)%360 + 540)%360 - 180;
      return {card,point,home,rise,heading};
    });
    // Take the top card first. Build a returning stack from the bottom up.
    batch.flights.sort((a,b) => collecting ? b.point[3]-a.point[3] : a.point[3]-b.point[3]);
  }

  function advanceBookBatch(now) {
    const batch = bookBatch;
    if (!sameBookPose(batch.pose)) return finishBookBatch({reason:'moving'});
    try {
      if (motion.matches) return finishBookBatch(placements.commitBatch(batch.plan));
      if (!batch.flights) {
        if (batch.waiting) return;
        batch.page ??= batch.pages.next();
        if (batch.page.done) return finishBookBatch(placements.commitBatch(batch.plan));
        beginBatchPage(batch,...batch.page.value,now);
        if (batch.waiting) return;
      }
      const collecting = batch.plan.kind === 'collect';
      const spacing = Math.min(86,550 / batch.flights.length);
      const arc = bookPose.offset({x:0,y:-78},batch.pose);
      let landed = true;
      batch.flights.forEach(({card,point:[x,y,angle],home,rise,heading},i) => {
        const elapsed = clamp((now-batch.started-i*spacing)/610,0,1);
        if (elapsed < 1) landed = false;
        const t = collecting ? elapsed : 1-elapsed;
        const u = t*t*(3-2*t);
        const lift = 4*u*(1-u);
        card.x = x+(home.x-x)*u+arc.x*lift;
        card.y = y+(home.y-y)*u+arc.y*lift;
        card.angle = angle+heading*u;
        card.bookPull = {deposit:true,scale:1+(home.scale-1)*u,
          elevation:rise+(home.elevation-rise)*u+(125+i*cardDepth)*lift};
      });
      if (landed) {
        for (const {card} of batch.flights) {
          if (collecting) removeDeskCard(card);
          else card.bookPull = card.pocketPrint = undefined;
        }
        batch.flights = undefined;
        batch.page = undefined;
        return advanceBookBatch(now);
      }
      animateBodies();
    } catch (error) {
      if (!bookBatch) throw error;
      finishBookBatch({reason:'failed'});
    }
  }

  function finishBookBatch(result) {
    const {plan,guard,selectedId} = bookBatch;
    guard.abort();
    bookBatch = undefined;
    const collecting = plan.kind === 'collect';
    const returnToDesk = result.ok ? !collecting : collecting;
    if (returnToDesk) {
      const existing = new Map(cards.map(card => [card.id,card]));
      const ordered = plan.entries.map(({id,point:[x,y,angle,z]}) => {
        const card = existing.get(id) ?? addCard(id,x,y,z);
        Object.assign(card,{x,y,angle,z,bookPull:undefined,pocketPrint:undefined});
        return card;
      });
      cards.splice(0,cards.length,...ordered);
    } else {
      for (const card of [...cards]) removeDeskCard(card);
    }
    collectionBook.setBatchFlight(null);
    if (!result.ok && selectedId) select(cards.find(card => card.id === selectedId));
    updateDock();
    announceStatus();
    batchNotice(result.ok ? (collecting ? 'collected' : 'restored') : result.reason,result.id);
  }

  function cancelBookBatch() {
    if (!bookBatch) return;
    finishBookBatch({reason:'cancelled'});
    drawCards();
  }

  let personalPocketReturning=false;
  function parkCard(card, slot, source, lastPoint, startScale = 1) {
    if (activeBookId !== 'atlas') return false;
    const block = bookBlock(card);
    if (block) { notice(t(block)); return false; }
    if (!collectionBook.open || collectionBook.snapshot.animating || !cards.includes(card)) return false;
    const result = placements.park(card.id, slot, {source, lastPoint});
    if (!result.ok) {
      collectionBook.refresh();
      if (result.reason === 'wrong-slot') notice(t('book.ownSlot'));
      return false;
    }
    clearStack();
    if (selected === card) select(undefined);
    if (collectionBook.pocketRect(slot)) {
      animateBookInsertion(card,slot,startScale,true,true);
      collectionBook.select(slot);
      if (!bookInsertion) collectionBook.focusSlot(slot);
    } else finishBookInsertion({card,slot,announce:true});
    drawCards();
    return true;
  }

  function animateBookInsertion(card,slot,scale,viaMouth,announce) {
    const pocket = collectionBook.pocketRect(slot);
    const yaw = bookDisplayPose.yaw;
    const destination = {x:pocket.x+pocket.width/2,y:pocket.y+pocket.height/2,yaw,
      elevation:pocket.cardElevation ?? pocket.elevation,scale:pocket.width/190};
    const mouth = bookPose.offset({x:0,y:-pocket.height},bookDisplayPose);
    const entrance = {x:destination.x+mouth.x,y:destination.y+mouth.y};
    const from = {x:card.x,y:card.y,angle:card.angle,
      elevation:card.bookPull?.elevation ?? displayedPose(card).elevation,scale};
    card.turn = card.landing = card.bookGrow = undefined;
    card.bookPull = {...from,deposit:true};
    collectionBook.setExtracting(slot);
    bookInsertion = {card,slot,destination,from,viaMouth,announce,
      entrance,lastFrame:performance.now(),elapsed:0};
    if (motion.matches) finishBookInsertion(bookInsertion);
    else animateBodies();
  }

  function removeDeskCard(card) {
    cards.splice(cards.indexOf(card),1);
    nodes.get(card.id)?.remove();
    nodes.delete(card.id);
    readyMeshes.delete(card.id);
  }

  function finishBookInsertion({card,slot,announce}) {
    bookInsertion = undefined;
    removeDeskCard(card);
    collectionBook.setExtracting(null);
    refreshBatchAction(collectionBook.open);
    savePositions();
    announceStatus();
    if (announce) {
      if (collectionBook.active && collectionBook.selectedSlot === slot) collectionBook.focusSlot(slot);
      notice(t('book.stored'));
    }
  }

  function advanceBookInsertion(now) {
    if (!bookInsertion) return;
    const {card,destination,from,viaMouth,entrance} = bookInsertion;
    const duration = viaMouth ? 360 : 155;
    bookInsertion.elapsed += clamp(now-bookInsertion.lastFrame,0,56);
    bookInsertion.lastFrame = now;
    const progress = motion.matches ? 1 : clamp(bookInsertion.elapsed/duration,0,1);
    if (progress >= 1) { finishBookInsertion(bookInsertion); return; }
    const smooth = value => value*value*(3-2*value);
    const approach = smooth(viaMouth ? clamp(progress/.58,0,1) : progress);
    const tuck = smooth(viaMouth ? clamp((progress-.58)/.42,0,1) : progress);
    const lerp = (from,to,t) => from+(to-from)*t;
    const align = viaMouth && progress < .58;
    const start = viaMouth && !align ? entrance : from;
    const end = align ? entrance : destination;
    const fraction = align ? approach : tuck;
    card.x = lerp(start.x,end.x,fraction);
    card.y = lerp(start.y,end.y,fraction);
    const turn = ((destination.yaw-from.angle)%360+540)%360-180;
    card.angle = from.angle+turn*approach;
    card.bookPull = {deposit:true,elevation:viaMouth
      ? lerp(lerp(from.elevation,destination.elevation+6,approach),destination.elevation,tuck)
      : lerp(from.elevation,destination.elevation,tuck),
      scale:lerp(from.scale,destination.scale,approach)};
    animateBodies();
  }

  function returnFromBook(id, drag, pointer, flight) {
    const saved = placements.location(id);
    if (activeBookId !== 'atlas' || bookBatch || bookInsertion || !collectionBook.open || collectionBook.snapshot.animating
      || saved?.kind !== 'pocket' || placements.inDeck(id)) return false;
    const pocket = collectionBook.pocketRect(saved.slot);
    if (!pocket) return false;
    const base = bookPose.local({x:pocket.x+pocket.width/2,y:pocket.y+pocket.height/2},bookDisplayPose);
    const page = bookLayout.pageBounds(bookOrigin);
    const preferred = drag?.card ?? bookPose.point({x:base.x,y:page.y-164},bookDisplayPose);
    const angle = drag?.card.angle ?? saved.lastPoint[2];
    const order = cards.filter(card => !card.bookPull && card !== throwFlight?.card).sort((a, b) => a.z - b.z);
    const arrangement = arrangeBoards(order, performance.now(), false);
    const support = [...tableSurfaces(paperFootprints()).map(cardRest.rectangle),
      ...[...arrangement.values()].map(item => item.surface)];
    const collides = target => order.some(card => hasOpenJournal(card.id)
      && window.NomadTablePhysics.overlaps({...target, angle}, card, 2));
    // Land below the held point while preserving its projected position when it can
    // rest on the paper at that point. Contacts with a sheet or strap are valid.
    const intended = {...preferred, angle};
    if (drag && pointer && !flight) {
      let previous = cardRest.minimum(intended, support, cardDepth, 0, 0);
      for (let step = 0; step < 2; step++) {
        const under = camera.toWorld(pointer, previous);
        const grip = bookPose.offset({x:drag.grip.x*drag.scale,y:drag.grip.y*drag.scale},drag.pose);
        const adjusted = {x:under.x-grip.x,y:under.y-grip.y,angle};
        const next = cardRest.minimum(adjusted, support, cardDepth, 0, 0);
        if (Math.abs(previous - next) > 2 || !Number.isFinite(adjusted.x + adjusted.y)) break;
        Object.assign(intended, adjusted);
        previous = next;
      }
    }
    const choices = [intended];
    if (collides(intended)) {
      for (let ring = 1; ring <= 8; ring++) for (let step = 0; step < 12; step++) {
        const direction = step * Math.PI / 6;
        choices.push({x:intended.x + Math.cos(direction) * ring * 25,
          y:intended.y + Math.sin(direction) * ring * 25});
      }
    }
    const free = choices.map(point=>rootLanding(point,angle)).find(point => !collides(point));
    if (!free) { notice(t('book.noRoom')); return false; }
    const result = placements.take(id, [free.x, free.y, angle, highest + 1], {fromBook:true});
    if (!result.ok) { collectionBook.refresh(); return false; }
    const [x, y, heading, z] = result.point;
    const card = drag?.card ?? addCard(id, x, y, z);
    const start = card.bookPull;
    Object.assign(card, {x, y, z, angle:heading, bookPull:undefined});
    highest = Math.max(highest, z);
    if (start) {
      card.landing = {elevation:start.elevation, tiltX:0, tiltY:0, start:performance.now(), supporting:false};
      card.bookGrow = {scale:start.scale, start:card.landing.start};
      if (flight) startThrow(card, flight, start.elevation-cardDepth, undefined, card.landing.start);
    }
    announceStatus();
    select(card);
    nodes.get(id).focus({preventScroll:true});
    notice(t('book.returned'));
    return true;
  }

  function beginBookExtract(event, slot, id) {
    if (event.button !== 0 || pointers.size || !collectionBook.open || collectionBook.snapshot.animating ||
      collectionBook.editionChanging || bookInsertion) return;
    const point = scenePoint(event);
    const extract = bookExtractGesture(event.pointerId, point, slot, id);
    if (!extract) return;
    event.stopPropagation();
    event.preventDefault();
    camera.stop();
    collectionBook.select(slot);
    pointers.set(event.pointerId, point);
    viewport.setPointerCapture(event.pointerId);
    gesture = extract;
  }

  function bookExtractGesture(id, point, slot, cardId) {
    if (bookBatch || bookInsertion || personalPocketReturning || collectionBook.editionChanging) return undefined;
    const pocket = collectionBook.pocketRect(slot);
    if (!pocket) return undefined;
    const center = {x:pocket.x + pocket.width / 2, y:pocket.y + pocket.height / 2};
    const elevation = pocket.cardElevation ?? pocket.elevation;
    const origin = camera.toWorld(point, elevation);
    const pose = bookDisplayPose;
    const pocketScale = pocket.width / 190;
    const delta = bookPose.inverseOffset({x:origin.x-center.x,y:origin.y-center.y},pose);
    const grip = {x:delta.x/pocketScale,y:delta.y/pocketScale};
    return {id, mode:'book-extract', cardId, slot, start:point, point, center, elevation, pocketScale, grip,
      carryElevation:pocket.carryElevation,
      origin, pose, exit:pocket.height};
  }

  function attachPocketPrint(card,face,awaitFrame = true) {
    const clone = document.createElement('canvas');
    clone.width = face.width;
    clone.height = face.height;
    clone.getContext('2d').drawImage(face,0,0);
    card.pocketPrint = clone;
    const node = nodes.get(card.id);
    node.toggleAttribute('data-pocket-await-frame', Boolean(tableRenderer) && awaitFrame);
    presentCardPrint(node,clone,'pocket');
  }

  function moveBookExtract(drag, point) {
    const atRest = camera.toWorld(point,drag.elevation);
    const restDelta = bookPose.inverseOffset({x:atRest.x-drag.origin.x,y:atRest.y-drag.origin.y},drag.pose);
    const clearance = clamp(-restDelta.y / (drag.exit * .12),0,1);
    const sleeveElevation = drag.elevation + (drag.carryElevation-drag.elevation) * clearance;
    const world = camera.toWorld(point,drag.free ? drag.carryElevation : sleeveElevation);
    const delta = bookPose.inverseOffset({x:world.x-drag.origin.x,y:world.y-drag.origin.y},drag.pose);
    const longitudinal = Math.max(0,-delta.y);
    const personal=drag.cardId.startsWith('personal:');
    if (!drag.card) {
      if (Math.hypot(point.x-drag.start.x,point.y-drag.start.y) < 5 || longitudinal <= 0) return;
      if(personal){
        drag.card={id:drag.cardId,x:drag.center.x,y:drag.center.y,angle:drag.pose.yaw,bookPull:{}};
        collectionBook.setExtracting(drag.slot);
      }else{
      const face = tableRenderer?.pocketPrint(drag.cardId) ?? collectionBook.officialFace(drag.cardId).canvas;
      if (!face) return;
      collectionBook.select(drag.slot);
      drag.card = addCard(drag.cardId, drag.center.x, drag.center.y);
      drag.card.angle = drag.pose.yaw;
      attachPocketPrint(drag.card,face);
      collectionBook.setExtracting(drag.slot);
      }
    }
    const card = drag.card;
    if (!drag.free && longitudinal < drag.exit) {
      const stroke = bookPose.offset({x:0,y:-longitudinal},drag.pose);
      card.x = drag.center.x+stroke.x;
      card.y = drag.center.y+stroke.y;
      drag.scale = drag.pocketScale;
      card.bookPull = {elevation:sleeveElevation, scale:drag.scale, inSleeve:true};
      if(personal)window.NomadPersonal.pocketPreview(drag.cardId.slice(9),{...card,scale:drag.scale,elevation:sleeveElevation});
      drawCards();
      return;
    }
    if (!drag.free) {
      drag.free = true;
      const offset = bookPose.offset({x:delta.x,y:-drag.exit},drag.pose);
      drag.detached = {x:drag.origin.x+offset.x,y:drag.origin.y+offset.y,lateral:delta.x};
    }
    const travel = drag.travel = Math.max(drag.travel ?? 0,
      clamp(Math.hypot(world.x-drag.detached.x,world.y-drag.detached.y)/86,0,1));
    const eased = travel * travel * (3 - 2 * travel);
    const scale = drag.pocketScale + (1 - drag.pocketScale) * eased;
    // The sleeve constrains the card until the trailing edge clears.
    const bend = window.NomadTableDragPose.holdFlex(card,drag.grip,eased*118,0,scale,null,
      motion.matches || !readyMeshes.has(card.id));
    const hold = h => {
      const at = camera.toWorld(point, h+bend.height);
      const grip = bookPose.offset({x:drag.grip.x*scale+drag.detached.lateral*(1-eased),y:drag.grip.y*scale},drag.pose);
      card.x = at.x-grip.x;
      card.y = at.y-grip.y;
    };
    let elevation = drag.carryElevation + eased * 25;
    hold(elevation);
    if (travel > .3) {
      const surfaces = tableSurfaces(paperFootprints()).map(cardRest.rectangle);
      const overlap = Math.max(0,cardRest.minimum(card, surfaces, cardDepth, 0, 0) + 3 - elevation);
      const gain = clamp((travel-.3)/.3,0,1);
      elevation += overlap*gain*gain*(3-2*gain);
      hold(elevation);
    }
    drag.scale = scale;
    card.bookPull = {elevation, scale};
    if(personal)window.NomadPersonal.pocketPreview(drag.cardId.slice(9),{...card,scale,elevation});
    drawCards();
  }

  function endBookExtract(drag, released, point, releaseTime) {
    if (!drag.card) return;
    if (released && point) moveBookExtract(drag, point);
    if(drag.cardId.startsWith('personal:')){
      const id=drag.cardId.slice(9),card=drag.card;
      const kept=released&&point&&drag.free&&collectionBook.hit(point)!==drag.slot&&
        personalBook.take(id,{x:card.x,y:card.y,angle:card.angle});
      if(kept){
        window.NomadPersonal.pocketPreview(id,null);
        collectionBook.setExtracting(null);
      }else{
        personalPocketReturning=true;
        const start=performance.now(),from={x:card.x,y:card.y,angle:card.angle,scale:drag.scale,elevation:card.bookPull.elevation};
        const tick=now=>{
          const u=motion.matches?1:Math.min(1,(now-start)/240),s=u*u*(3-2*u);
          window.NomadPersonal.pocketPreview(id,{x:from.x+(drag.center.x-from.x)*s,y:from.y+(drag.center.y-from.y)*s,
            angle:from.angle,scale:from.scale+(drag.pocketScale-from.scale)*s,elevation:from.elevation+(drag.elevation-from.elevation)*s});
          if(u<1)requestAnimationFrame(tick);
          else{window.NomadPersonal.pocketPreview(id,null);collectionBook.setExtracting(null);personalPocketReturning=false;}
        };
        requestAnimationFrame(tick);
      }
      return;
    }
    window.NomadTableDragPose.releaseFlex(drag.card,performance.now());
    const flight = released && point && drag.scale === 1 && drag.trail?.length > 1 &&
      !collectionBook.contains(point) && window.NomadTableSettings?.contactsEnabled() !== false &&
      releaseVelocity({...drag,elevation:drag.card.bookPull.elevation},releaseTime);
    const kept = released && point && drag.free && collectionBook.hit(point) !== drag.slot && returnFromBook(drag.cardId, drag, point, flight);
    if (kept) collectionBook.setExtracting(null);
    else animateBookInsertion(drag.card,drag.slot,drag.scale,Boolean(drag.free),false);
  }

  function mapOverviewFrame() {
    const frame = visibleFrame();
    if (!compact()) return frame;
    const portrait = viewport.clientWidth <= viewport.clientHeight;
    const zoom = zoomHandle.getBoundingClientRect();
    const dock = $('.dock-handle', toolbox).getBoundingClientRect();
    const top = portrait ? Math.max(frame.y, zoom.bottom) : frame.y;
    const bottom = Math.min(toolbox.getBoundingClientRect().top, dock.top);
    const gap = portrait ? 14 : 6;
    const margin = 11;
    const right = portrait ? viewport.clientWidth - margin : viewport.clientWidth - zoomHandle.offsetWidth - 16;
    return {x:margin, y:top + gap, width:right - margin, height:Math.max(100,bottom - top - gap * 2)};
  }

  function mapFootprint() {
    const {cx, cy} = camera.optics;
    const points = [{x:0,y:0}, {x:cx * 2,y:0}, {x:0,y:cy * 2}, {x:cx * 2,y:cy * 2}]
      .map(point => mapPose.toBase(camera.toWorld(point,mapRect.elevation),getMapPose()));
    return {left:Math.min(...points.map(point => point.x)), right:Math.max(...points.map(point => point.x)),
      top:Math.min(...points.map(point => point.y)), bottom:Math.max(...points.map(point => point.y))};
  }

  function setView(destination) {
    if (destination !== 'paper') paperCorrection = undefined;
    if (destination !== 'book') {
      bookCamera = undefined;
      if (hideZoomForBook) { hideZoomForBook = false; syncZoomPanel(); }
    }
    view = destination;
    viewport.dataset.view = view;
    periodic.element.inert = !periodicVisible && view !== 'periodic';
    if (view !== 'paper' && hideZoomForPaper) { hideZoomForPaper = false; syncZoomPanel?.(); }
    if (hideZoomForMap && ['desk','paper','salt'].includes(view)) {
      hideZoomForMap = false;
      syncZoomPanel?.();
    }
    for (const button of all('[data-flight]:not([data-flight="book"])')) button.setAttribute('aria-pressed', String(button.dataset.flight === view));
    updateDock();
    salt?.show(view === 'salt', Boolean(openPaper?.backToSalt && view === 'paper'));
  }

  function onMap() {
    if (view === 'map' || mapPreview) return true;
    const {cx, cy} = camera.optics;
    const center = camera.toWorld({x:cx, y:cy},mapSurface().elevation);
    return mapPose.hit(center,mapFoot(),getMapPose());
  }

  function paintMapPose() {
    const pose = getMapPose();
    mapSheet.style.left = `${pose.x}px`;
    mapSheet.style.top = `${pose.y}px`;
    mapSheet.style.transform = `translateZ(${mapRect.elevation}px) rotate(${pose.yaw}deg)`;
    mapSheet.toggleAttribute('data-packed',Boolean(tableRenderer && (mapPacked || mapChanging)));
    mapSheet.inert = mapSheet.hasAttribute('data-packed');
    tableRenderer?.invalidate();
  }

  function mapClear(folded, next) {
    const surface = contactSurface(mapSurface(folded,next),'map');
    if (cards.some(card => window.NomadTableContact.overlaps(card,surface))) return false;
    const bounds = mapPose.bounds(mapFoot(folded),next);
    return [periodicBounds(), collectionBook.snapshot.bounds, woodBounds(), ...paperFootprints(),...plantedLayout.map(plantBounds)].filter(Boolean)
      .every(rect => bounds.x + bounds.width <= rect.x || rect.x + rect.width <= bounds.x ||
        bounds.y + bounds.height <= rect.y || rect.y + rect.height <= bounds.y);
  }

  function mapUnfoldClear() {
    return [mapSurface(true),mapSurface(false)].every(footprint =>
      !cards.some(card => !card.bookPull && window.NomadTableContact.overlaps(card,contactSurface(footprint))) &&
      [...periodicFootprints(),bookWorldFootprint(),woodRect,...paperFootprints()].filter(Boolean)
        .every(rect => !worldOverlap(footprint,rect)));
  }

  function requestMapUnfold() {
    const anchor = getMapPose();
    const renderer = tableRenderer;
    openings.request({id:mapId,rects:[mapSurface(false,anchor)],
      valid:() => mapPacked && tableRenderer === renderer && sameAnchor(anchor,getMapPose()),
      clear:mapUnfoldClear,open:() => toggleMapFold(true,anchor)});
  }

  async function toggleMapFold(confirmed = false, anchor) {
    if (!tableRenderer || mapChanging || objectTools.editing) return;
    const renderer = tableRenderer;
    if (mapPacked && !confirmed) { requestMapUnfold(); return; }
    if (!mapPacked && !mapClear(false)) { notice(mapText('blocked')); return; }
    const next = !mapPacked;
    try {
      await renderer.prepareMapFold();
      if (tableRenderer !== renderer || mapChanging || (anchor && !sameAnchor(anchor,getMapPose()))) return;
      if (anchor && (openingSceneBusy() || !mapUnfoldClear())) { requestMapUnfold(); return; }
      mapChanging = true;
      objectTools.paint(!plantMode && !catalog.open);
      paintMapPose();
      updateMapTools();
      if (await renderer.setMapOpen(!next)) {
        mapPacked = next;
        mapPose.update({folded:next});
        if (view === 'map') camera.fly(camera.fit(mapStation(),mapOverviewFrame(),1.3),motion.matches ? 0 : 330,false);
      }
    } catch { notice(mapText('failed')); }
    finally {
      mapChanging = false;
      paintMapPose();
      updateMapTools();
      drawCards();
    }
  }

  function updateMapTools() {
    // Proximity alone must not replace another selection during camera flight.
    const visible = !mapPacked && !mapChanging && !plantMode && !objectTools.active &&
      (view === 'map' || (view === 'free' && !selected && !openPaper && onMap()));
    if (mapTools.hidden === visible) mapTools.hidden = !visible;
    const id = selected?.id || mappedArticle;
    map.updateLegend(visible && !mapPacked && !mapChanging && (view === 'map' || !(id && paperFor(id))));
    // A packed map can be opened from its upper-left corner or the focused map command.
    mapObjectActions.hidden = true;
    const foldButton = $('[data-map-fold]',mapObjectActions);
    foldButton.disabled = mapChanging;
    foldButton.textContent = mapText('unfold');
    mapObjectActions.dataset.state = mapChanging ? 'moving' : mapPacked ? 'folded' : 'open';
    syncSceneFoldHandles();
  }

  function syncSceneFoldHandles() {
    const language = ['ru','en','id','es'].indexOf(locale.current().primary);
    const label = id => foldHandleCopy[id][language] ?? foldHandleCopy[id][0];
    let corner;
    if (tableRenderer && !mapChanging && !objectTools.active && !plantMode) {
      const grip = tableRenderer.sceneGripPoint('map',mapPacked);
      if (grip) corner = {point:grip,z:grip.z,direction:grip.direction,expanded:!mapPacked,
        label:mapPacked ? mapText('unfold') : label('map')};
    }
    sceneFoldHandles.set('map',corner);
    let tab;
    const closed=!collectionBook.open;
    if ((closed || collectionBook.snapshot.open >= .999) && !collectionBook.snapshot.animating && !bookInsertion && !objectTools.active && !plantMode) {
      let grip = tableRenderer?.sceneGripPoint('book',closed);
      if (!grip && !$('#collection-book').matches('[data-webgl="true"]')) {
        if (closed) {
          // The flat cover places its clasp from 75% to 104% across the cover.
          const {x,y,width,height,elevation} = bookCover;
          const z = elevation + 1;
          const at = fraction => ({...bookPose.point({x:x+width*fraction,y:y+height*.5},bookDisplayPose),z});
          grip = {...at(.94),claspCenter:at(.895)};
        } else {
          const page = bookLayout.pageBounds(bookOrigin);
          const base = {x:page.x+page.width*1.012,y:page.y+page.height*.5-(collectionBook.snapshot.binding?.offset??0)*(bookOrigin.scale??bookLayout.scale)};
          grip = {...bookPose.point(base,bookDisplayPose),z:collectionBook.surface.elevation+.17};
        }
      }
      if (grip) {
        const unit = bookOrigin.scale ?? bookLayout.scale;
        tab = {point:grip,z:grip.z,direction:bookPose.offset({x:closed?1:-1,y:0},bookDisplayPose),
          clasp:closed,unit,label:label(closed?'clasp':'book')};
        if (closed) {
          tab.inwardReach = 2 * Math.max(...bookLayout.capProfile.map(([radius]) => radius)) * unit;
          tab.claspCenter = grip.claspCenter;
          tab.covered = point => tableRenderer
            ? tableRenderer.bookClaspCovered(point,grip.claspCenter?.z ?? grip.z)
            : Boolean(document.elementsFromPoint(point.x,point.y)
              .find(node => node.matches('.board-card[data-card], [data-collection-cover]'))
              ?.matches('.board-card[data-card]'));
        }
      }
    }
    sceneFoldHandles.set('book',tab);
    syncPeriodicGrip();
  }

  function syncPeriodicGrip() {
    let grip;
    if (periodic && camera.optics && ['periodic','free'].includes(view) && !objectTools.editing && !catalog.open && !plantMode
      && ['webgl','flat'].includes(document.documentElement.dataset.tableStartup)) {
      const pose = periodic.grip();
      const screen = camera.toScreen(pose.point,pose.z);
      const {cx,cy} = camera.optics;
      if (screen.x >= 0 && screen.x <= 2*cx && screen.y >= 35 && screen.y <= 2*cy - 45) grip = pose;
    }
    sceneFoldHandles.set('periodic',grip);
  }

  const modelActions=createModelActions();
  function cardNavigation(article) {
    return {
      map:Boolean(article && map.hasRange(article.id)),
      kinship:Boolean(article?.taxonomy?.family==='Arecaceae' && tableRenderer?.setKinship),
      periodic:Boolean(article && (periodic?.hasCompound?.(article.id) || periodic?.hasElement?.(article.id))),
    };
  }

  function navigateFromCard(action) {
    if(!selected || !cardNavigation(byId.get(selected.id))[action] || kinshipTrip?.board || plantMode)return;
    if(action==='map')return showCardOnMap(selected.id);
    if(action==='kinship')return openKinship();
    if(action==='periodic'){
      if(periodic.folded)togglePeriodicFold(false);
      periodic.highlightCompound(selected.id,true);
      return navigation.go({view:'periodic',returnToReading:true});
    }
  }

  function updateDock() {
    periodic?.highlightCompound?.(selected?.id);
    const periodicBack=$('[data-periodic-back]');
    periodicBack.hidden=view!=='periodic' || !navigation.canReturnPeriodic;
    if(!periodicBack.hidden)periodicBack.setAttribute('aria-label',t('table.back'));
    $('#dock-navigation [data-flight="book"]').setAttribute('aria-pressed', String(collectionBook.active));
    updateMapTools();
    const objectPreview = objectTools.preview;
    objectTools.paint(!plantMode && !catalog.open);
    syncPeriodicGrip();
    if (objectPreview && !objectTools.preview) {
      if (objectPreview.spacePanel) space.previewPanel();
      if (syncObjectPoses()) drawCards();
      else syncPlanting();
    }
    refreshBookEligibility();
    const article = byId.get(plantMode?.cardId || selected?.id || mappedArticle);
    const board=kinshipTrip?.board;
    const species=board?.paths.find(path=>path.id===board.active);
    const genus=board?.paths.find(path=>'genus:'+path.genus===board.active);
    const family=board?.active==='family'?board.paths[0]:undefined;
    const node=species || genus || family;
    $('[data-kinship-visit]').hidden=!species;
    const hint=species?t('kinship.visit'):genus?.genus==='Borassus'?t('kinship.borassus'):
      genus?genus.genusNote||t('kinship.group'):family?t('kinship.family'):'';
    if(toolbox.dataset.kinshipHint!==hint)toolbox.dataset.kinshipHint=hint;
    const back=$('[data-kinship-back]');
    back.hidden=!kinshipTrip;
    if(kinshipTrip){
      const origin=byId.get(kinshipTrip.home.selected);
      back.setAttribute('aria-label',t('kinship.back',{name:displayTitle(origin)}));
      if(board)back.setAttribute('aria-description',board.paths.map((path,i)=>(i+1)+' '+path.title).join(', '));
      else back.removeAttribute('aria-description');
      const owner=article&&!collectionBook.active&&!objectTools.active&&!plantMode&&view!=='map'?$('#selection-bar'):$('.dock-d03-rail');
      if(back.parentElement!==owner)owner.prepend(back);
    }
    framing.update(selected && !board && map.hasRange(selected.id) && ['free','paper','desk'].includes(view) && !plantMode && !objectTools.active ? selected.id : undefined);
    const mapReturn = $('#selection-actions [data-map-return]');
    mapReturn.hidden = !selected || !placements.mapReturn(selected.id) || Boolean(mapTravel);
    mapReturn.title = mapText('returnCard');
    mapReturn.setAttribute('aria-label',mapReturn.title);
    $('.tool-caption',mapReturn).textContent = mapReturn.title;
    plantContext.hidden = !plantMode;
    modelActions.paint();
    if (plantMode) {
      $('[data-plant-title]', plantContext).textContent = displayTitle(byId.get(plantMode.cardId));
      updatePlantHint();
    }
    $('#selection-bar').hidden = !article || objectTools.active;
    if (!article) { delete toolbox.dataset.kind; return; }
    toolbox.dataset.kind = article.type;
    $('#selected-image').src = thumb(node?.id||article.id);
    $('#selected-name').textContent = board?(species?.title||genus?.genusNames[board.lang]||family?.familyNames[board.lang]||t('kinship.open')):displayTitle(article);
    $('#selected-species').textContent = board?(species?.species||genus?.genus||family?.family||t('kinship.choose')):secondaryName(article);
    const sheet = !plantMode && !board && paperFor(article.id);
    const options=cardNavigation(article);
    const owner=sheet?$('#selection-bar'):$('#selection-actions');
    for(const action of ['kinship','periodic']){
      const entry=$('[data-'+action+'-open]');
      if(entry.parentElement!==owner)owner.append(entry);
      entry.hidden=Boolean(board || plantMode || !selected || !options[action] || isJournalFolding(article.id));
    }
    toolbox.bindPaper?.(sheet);
    $('#selection-actions').hidden = Boolean(plantMode || board) || !selected || Boolean(sheet) || isJournalFolding(article.id);
    $('[data-collapse]').hidden = !sheet;
    $('#selection-actions [data-plant-start]').hidden = !canPlant(article.id);
    $('[data-salt-open]').hidden = article.id !== salt?.id;
  }

  let stationFlight;

  const { stationCameraPose, flight } = window.createDeskStationNavigation({
    camera, mapStation, periodicStation, mapOverviewFrame, framing, navigation, sceneFoldHandles,
    releaseBookFocus, finishPlanting, foldPaper, clearStack, setView, compact, frameMapTravel,
    aim, contactsDemo, contactDesk, phoneDesk, originalDesk,
    syncZoomPanel: () => syncZoomPanel(),
    desk: {
      get stationFlight() { return stationFlight; },
      get openPaper() { return openPaper; },
      get periodic() { return periodic; },
      get mappedArticle() { return mappedArticle; },
      get selected() { return selected; },
      set stationFlight(value) { stationFlight = value; },
      set returnToSalt(value) { returnToSalt = value; },
      set hideZoomForMap(value) { hideZoomForMap = value; },
    },
  });

  function periodicObject() {
    return {...periodicPose.point(periodicCenter()),id:periodicId,z:periodicRect.elevation,
      height:periodicRect.height,yaw:periodicPose.pose.yaw};
  }

  function periodicCandidate(item) {
    return periodicPose.around(periodicCenter(),item,item.yaw);
  }

  function periodicClear(pose) {
    const plants = plantedLayout.map(plantBounds);
    return periodicPose.clear({
      surfaces:[periodicRect], pose, cards:cards.filter(card => !card.bookPull),
      obstacles:[mapSurface(),woodRect,collectionBook.snapshot.bounds,...paperFootprints(),...plants].filter(Boolean),
    });
  }

  function periodicContactSurface() {
    const sheet = periodicSurface();
    if (!periodic?.folded) return sheet;
    const {x,y,width,height,depth} = periodic.stackRect;
    const centre = window.NomadTableStationPose.pointOnRect(sheet,{x:x+width/2,y:y+height/2});
    return {...sheet, x:centre.x-width/2, y:centre.y-height/2, width, height, elevation:sheet.elevation+depth};
  }

  function togglePeriodicFold(folded) {
    if (periodic.folded === folded || objectTools.editing) return false;
    if (!folded) {
      const anchor = periodicDisplayPose;
      openings.request({id:periodicId,rects:[periodicSurface()],
        valid:() => periodic.folded && sameAnchor(anchor,periodicDisplayPose),
        clear:() => periodicClear(anchor),open:() => applyPeriodicFold(false)});
      return false;
    }
    if (!periodicClear(periodicPose.pose)) {
      const reason = {
        ru:'Освободи место периодической таблицы.', en:'Clear the periodic table’s space.',
        id:'Kosongkan area tabel periodik.', es:'Despeja el espacio de la tabla periódica.',
      };
      notice(reason[locale.current().primary] ?? reason.ru);
      return false;
    }
    return applyPeriodicFold(folded);
  }

  function applyPeriodicFold(folded) {
    objectTools.clear();
    sceneFoldHandles.clearFeedback('periodic');
    if (!periodic.setFolded(folded)) return false;
    drawCards();
    return true;
  }

  function syncPeriodic() {
    const preview = objectTools.preview;
    const next = preview?.id === periodicId ? periodicCandidate(preview) : periodicPose.pose;
    if (next.x === periodicDisplayPose.x && next.y === periodicDisplayPose.y && next.yaw === periodicDisplayPose.yaw) return false;
    periodicDisplayPose = next;
    const rect = periodicSurface();
    periodic.setRect(rect);
    light.applyPaperDirection(periodic.element,rect.angle);
    tableRenderer?.setPeriodicPose(next);
    return true;
  }

  function canBringPeriodicCard(sample, element) {
    const article = byId.get(sample.id);
    // The current catalogue prints elemental substances with the existing substance card style.
    return Boolean((article?.status === 'approved' || article?.atomicNumber === sample.number && article?.status === 'preview')
      && article.type === 'substance'
      && article.formula === element?.symbol && article.images?.length);
  }

  function freeElementPosition(preferred) {
    const surfaces = [periodicBounds(), mapPose.bounds(mapFoot(),getMapPose()), collectionBook.snapshot.bounds, woodBounds(), ...paperFootprints()].filter(Boolean);
    const occupied = point => cards.some(card => !card.bookPull && window.NomadTablePhysics.overlaps(point, card, 12)) ||
      surfaces.some(rect => window.NomadTablePhysics.overlapsRect(point, rect));
    for (const dy of [0, 330, 660]) for (const dx of [0, 365, -365, 730, -730]) {
      const point = {x:preferred.x + dx, y:preferred.y + dy, angle:0};
      if (!occupied(point)) return point;
    }
    return undefined;
  }

  function bringPeriodicCard(sample) {
    const id = sample.id;
    if (!canBringPeriodicCard(sample, window.NomadPeriodicElements[sample.number - 1]) || bookInsertion) return;
    let card = cards.find(item => item.id === id && !item.bookPull);
    if (!card) {
      const rect = periodicSurface();
      const anchor = window.NomadTableStationPose.pointOnRect(rect, {x:rect.width / 2, y:rect.height + 230, z:.1});
      const point = freeElementPosition(anchor);
      if (!point) { notice(t('book.noRoom')); return; }
      if (placements.location(id)?.kind === 'pocket') {
        const transfer = placements.take(id, [point.x, point.y, 0, highest + 1]);
        if (!transfer.ok) return;
        card = addCard(id, ...transfer.point.slice(0, 2), transfer.point[3]);
        collectionBook.refresh();
      } else card = addCard(id, point.x, point.y);
      savePositions();
      announceStatus();
    }
    broughtSpecimen = sample.model ? {id, model:sample.model} : undefined;
    select(card, true);
    setView('free');
    aim({x:card.x - 155, y:card.y - 180, width:515, height:380}, compact() ? .92 : 1.12, 460);
    return card;
  }

  function syncBroughtSpecimen() {
    if (!activeSpecimen && !broughtSpecimen) return;
    const card = broughtSpecimen && cards.find(item => item.id === broughtSpecimen.id && !item.bookPull);
    const next = card && {model:broughtSpecimen.model, x:card.x + 216, y:card.y + 24, z:.1};
    if (next?.model === activeSpecimen?.model && next?.x === activeSpecimen?.x && next?.y === activeSpecimen?.y) return;
    activeSpecimen = next;
    if (!card) broughtSpecimen = undefined;
    tableRenderer?.setElementSpecimen(activeSpecimen);
  }

  function select(card, focus = false) {
    if (card) {
      objectTools.clear();
      releaseBookFocus();
    }
    if (selected !== card) {
      framing.leave();
      finishPlanting();
      pendingArticle = undefined;
      returnToSalt = false;
      if (view === 'paper') setView('free');
    }
    if (openPaper?.mode === 'tree' && selected !== card) foldPaper(false);
    selected = card;
    mappedArticle = undefined;
    const article = card && byId.get(card.id);
    map.select(article);
    updateDock();
    drawCards();
    if (focus && card) nodes.get(card.id).focus({ preventScroll: true });
  }

  function canAlign(card) {
    return Boolean(card && !hasOpenJournal(card.id) && Math.abs(card.turn?.target.heading ?? card.angle) >= .2);
  }

  function refreshTabs(article, aligned) {
    const showPlant = canPlant(article.id);
    const showReturn = Boolean(placements.mapReturn(article.id));
    const journalOpen=journals.has(article.id);
    const links=cardNavigation(article);
    const actions = view === 'map' && showReturn ? ['map-return'] : ['article','align',
      ...(showReturn?['map-return']:links.map?['map']:[]),
      ...['kinship','periodic'].filter(key=>links[key])];
    if (window.NomadInspect && actions.includes('article')) actions.push('inspect');
    // The plant model can arrive late. Append its grip without moving a
    // loaded control out from under the pointer.
    if (showPlant && actions.includes('article')) actions.push('plant');
    // Keep the sliding book on its rail. Other actions face away from the
    // open paper, in adjacent rows with no gaps for unavailable actions.
    const bounds=journals.get(article.id)?.sheetBounds;
    const side=bounds&&bounds.x+bounds.width/2<selected.x?'right':'left';
    let row=1;
    const slots=actions.map(action=>{
      if(action==='article'||action==='align'||(!journalOpen&&action==='plant'))return tabSlot(action,action==='align'&&aligned);
      return tabSlot(action,false,{side,row:row++});
    });
    const key = `${article.id}/${aligned}/${actions}/${side}/${view}/${locale.current().primary}/${journalOpen}`;
    if (key !== tabContent) {
      tabContent = key;
      tabs.dataset.kind = article?.type ?? '';
      const definition = {
        inspect: [window.NomadInspect?.label(locale.current().primary), 'search', 'data-inspect aria-keyshortcuts="F"'],
        article: [t('table.article'), 'article', `data-paper="article" aria-expanded="${journalOpen}"`],
        map: [t('map.title'), 'map', ''],
        kinship: [t('kinship.open'), 'kinship', ''],
        periodic: [t('periodicHeading'), 'periodic', ''],
        'map-return': [mapText('returnCard'), 'map-return', 'data-map-return'],
        align: [t('table.align'), 'align', 'data-align'],
        plant: [t('plant.action'), 'plant', 'data-plant-start'],
      };
      tabs.innerHTML = slots.map(({action, side,x,y,width,height,disabled}) => {
        const [label, glyph, attributes] = definition[action];
        return `<button type="button" data-tab="${action}" data-side="${side}" ${attributes}${disabled ? ' disabled' : ''} style="left:${x}px;top:${y}px;width:${width}px;height:${height}px;--tab-travel:${width - 6}px" aria-label="${label}" title="${label}"><span class="tool-icon" aria-hidden="true">${icon(glyph)}</span></button>`;
      }).join('');
    }
    return slots;
  }

  function alignCard(card) {
    if (!canAlign(card)) return;
    const heading = card.angle;
    const duration = 240;
    const target = { heading: 0, tiltX: 0, tiltY: 0 };
    const tiltX = card.tiltX, tiltY = card.tiltY;
    card.turn = { start: performance.now(), duration, target, sample(elapsed) {
      const factor = (1 - Math.min(1, elapsed / duration)) ** 3;
      return { heading: heading * factor, tiltX: tiltX * factor, tiltY: tiltY * factor };
    } };
    savePositions();
    drawCards();
    nodes.get(card.id).focus({ preventScroll: true });
  }

  function getCard(id, nearby = false) {
    const existing = cards.find(card => card.id === id);
    if (existing) return existing;
    if (placements.location(id)?.kind === 'pocket') return undefined;
    const anchor = nearby && selected ? selected : { x: 65, y: 0 };
    const card = addCard(id, anchor.x + 157, anchor.y + (cards.length % 4 - 1) * 38);
    if (card) savePositions();
    return card;
  }

  function goToCard(id, duration = 460, {queueBook = true, allowOpenBook = true} = {}) {
    const held = placements.inDeck(id);
    const card = held ? takeLinkedDeckCard(id) : getCard(id);
    if (!card) {
      if (held) return;
      const location = placements.location(id);
      if (location?.kind === 'pocket' && (collectionBook.open || allowOpenBook)) openCollectionBook(location.slot,queueBook);
      return;
    }
    select(card, true);
    setView('free');
    const target = framing.enter('card:'+id,card);
    camera.fly(target || camera.fit({x:card.x-151,y:card.y-202,width:302,height:404},articleFrame(),1.24),duration);
  }

  function takeLinkedDeckCard(id) {
    const point = freeElementPosition({x:680,y:12}) ?? freeElementPosition({x:-320,y:-780});
    if (!point || !placements.take(id,[point.x,point.y,0,highest+1]).ok) {
      notice(t('book.noRoom'));
      return undefined;
    }
    const card = addCard(id,point.x,point.y);
    collectionBook.refresh();
    announceStatus();
    return card;
  }

  function moveSaltCard(card, point) {
    card.x = point.x;
    card.y = point.y;
    card.angle = card.tiltX = card.tiltY = 0;
    card.turn = card.landing = undefined;
    card.z = ++highest;
    savePositions();
  }

  function pondAnchor(source) {
    const obstacles = [mapSurface(), periodicBounds(), woodBounds(), collectionBook.snapshot.bounds,
      packageLabel, ...paperFootprints(), ...plantedLayout.map(plantBounds),
      ...cards.filter(c=>!c.bookPull).map(c=>{
        const {left,right,top,bottom}=cardRest.face(c,displayedPose(c)).bounds;
        return {x:left,y:top,width:right-left,height:bottom-top,source:c===source};
      })].filter(Boolean);
    // Include the slot and the explanatory sheet below the ponds (beside on landscape phones).
    const side = viewport.clientHeight < 500 && viewport.clientWidth > viewport.clientHeight * 1.3;
    // Reserve the union of the pond sheet and the wider seven-token Améd layout.
    const bounds = ({x,y})=>({x:x-470,y:y-200,width:side?1610:940,height:side?1180:1380});
    const clear = (anchor,pin=false)=> {
      const rect=bounds(anchor);
      return obstacles.every(o=>(pin && o.source) || !worldOverlap(rect,o));
    };
    if(salt.state?.mode==='away' && clear(salt.state.anchor)) return {mode:'away',anchor:salt.state.anchor};
    if(clear(source,true)) return {mode:'pinned',anchor:{x:source.x,y:source.y}};
    // Keep the article and its source stationary, using the existing detached slot.
    for(let r=1;r<=36;r++) {
      for(let k=-r;k<=r;k++) {
        for(const [dx,dy] of [[k,-r],[-r,k],[r,k],[k,r]]) {
          const anchor={x:source.x+dx*160,y:source.y+dy*160};
          if(clear(anchor)) return {mode:'away',anchor};
        }
      }
    }
    return {mode:'pinned',anchor:{x:source.x,y:source.y}};
  }

  function openSalt(pin = false, duration = 460, focus = true, queueBook = true, allowOpenBook = true, ponds = false) {
    const held = salt && placements.inDeck(salt.id);
    const card = salt && (held ? takeLinkedDeckCard(salt.id) : getCard(salt.id));
    if (!card) {
      if (held) return;
      const location = placements.location(salt?.id);
      if (location?.kind === 'pocket' && (collectionBook.open || allowOpenBook)) {
        openCollectionBook(location.slot,queueBook);
        notice(t('book.returnForScene'));
      }
      return;
    }
    returnToSalt = false;
    if (openPaper?.mode === 'tree') foldPaper(false);
    clearStack();
    select(card);
    if (ponds || pin || (salt.state && salt.state.mode !== 'free')) {
      // A stage selects the physical ponds. A blank stage opens the regional lesson.
      const site = salt.state;
      const {mode,anchor}=pondAnchor(card);
      const stage=ponds === 'process' ? null : site?.selected || (ponds ? 'intake' : null);
      if(site?.mode!==mode || site.selected!==stage || site.anchor.x!==anchor.x || site.anchor.y!==anchor.y)
        salt.save(mode,anchor,stage);
    }
    setView('salt');
    const frame = articleFrame();
    camera.fly(camera.fit(salt.focusRect(card), frame, compact() ? .85 : 1.16), duration);
    if (focus) salt.focus(salt.state?.mode === 'pinned' ? 'carry' : salt.state?.mode === 'away' ? 'return' : 'pin');
  }

  function carrySalt(point) {
    const card = getCard(salt.id);
    const state = salt.state;
    if (hasOpenJournal(card.id)) { notice('Сначала сверни журнал карточки.'); return; }
    if (state?.mode !== 'pinned') return;
    moveSaltCard(card, point ?? {x: state.anchor.x + 230, y: state.anchor.y + 55});
    salt.save('away', state.anchor, state.selected);
    setView('salt');
    salt.focus('return');
    drawCards();
    notice('Карточка снята. Пруды и пустой слот остались на столе.');
  }

  function attachSalt() {
    const card = getCard(salt.id);
    const state = salt.state;
    if (hasOpenJournal(card.id)) { notice('Сначала сверни журнал карточки.'); return; }
    if (state?.mode !== 'away') return;
    moveSaltCard(card, state.anchor);
    salt.save('pinned', state.anchor, state.selected);
    openSalt();
    notice('Карточка вернулась в слот.');
  }

  function packSalt(point) {
    const card = getCard(salt.id);
    const state = salt.state;
    if (!state || state.mode === 'free') return;
    if (point) moveSaltCard(card, point);
    salt.save('free', state.anchor);
    setView('salt');
    salt.focus('pin');
    drawCards();
    notice('Пруды сложены. Карточка свободна.');
  }

  function dropSalt(card, start) {
    const state = salt?.state;
    if (card.id !== salt?.id || !state || state.mode === 'free') return;
    const dx = card.x - state.anchor.x, dy = card.y - state.anchor.y;
    if (state.mode === 'pinned' && dy < -76) packSalt({x: card.x, y: card.y});
    else if (state.mode === 'pinned' && Math.hypot(dx, dy) >= 105) carrySalt({x: card.x, y: card.y});
    else if (state.mode === 'pinned') moveSaltCard(card, state.anchor);
    else if (Math.abs(dx) < 90 && Math.abs(dy) < 126
      && Math.hypot(start.x - card.x, start.y - card.y) >= 5) attachSalt();
  }

  function kinshipPositions(paths) {
    const poses={family:{x:0,y:-275}};
    for(const [i,path] of paths.entries()){
      const x=(i-1)*(globalThis.innerWidth>=960?330:300);
      poses['genus:'+path.genus]={x,y:-40};
      poses[path.id]={x,y:233};
    }
    return poses;
  }

  function selectKinshipNode(key) {
    const board=kinshipTrip?.board;
    if(!board)return;
    board.active=Object.hasOwn(board.poses,key)?key:null;
    tableRenderer.moveKinship(board);
    updateDock();
  }

  function hoverKinship(point) {
    const board=kinshipTrip?.board;
    if(!board)return;
    const hover=point?tableRenderer.pickKinship(point)??null:null;
    if(hover===board.hover)return;
    board.hover=hover;
    tableRenderer.moveKinship(board);
  }

  function beginKinshipMove(event,point) {
    const board=kinshipTrip?.board;
    if(!board || event.button!==0 || event.altKey)return;
    const key=tableRenderer.pickKinship(point);
    if(key!=='sheet' && !Object.hasOwn(board.poses,key))return;
    const z=tableRenderer.pickKinshipElevation(point)??(key==='sheet'?1.28:5.08);
    return {mode:'kinship',id:event.pointerId,board,key,z,start:point,origin:camera.toWorld(point,z),
      initial:{x:board.x,y:board.y,poses:board.poses,active:board.active},touch:event.pointerType==='touch'};
  }

  function moveKinshipPointer(g,point) {
    const {key,board,initial,origin,z,start}=g;
    if(board!==kinshipTrip?.board)return;
    if(!g.moved){
      if(Math.hypot(point.x-start.x,point.y-start.y)<(g.touch?9:5))return;
      g.moved=true;
      viewport.classList.add('is-panning');
      if(key!=='sheet')selectKinshipNode(key);
    }
    const next=camera.toWorld(point,z);
    const dx=next.x-origin.x,dy=next.y-origin.y;
    if(key==='sheet'){
      board.x=initial.x+dx;
      board.y=initial.y+dy;
    }else{
      // Keep the whole card on the cloth, below the heading.
      const species=board.paths.some(path=>path.id===key);
      const halfW=species?95:129.6,halfH=species?152:80;
      const x=clamp(initial.poses[key].x+dx,-468+halfW,468-halfW);
      const y=clamp(initial.poses[key].y+dy,-375+halfH,428-halfH);
      board.poses={...initial.poses,[key]:{x,y}};
    }
    tableRenderer.moveKinship(board);
  }

  function finishKinshipMove(g,point) {
    const {board,key,initial}=g;
    viewport.classList.remove('is-panning');
    if(board!==kinshipTrip?.board)return;
    if(point)moveKinshipPointer(g,point);
    viewport.classList.remove('is-panning');
    if(!point){
      Object.assign(board,initial,{hover:null});
      tableRenderer.moveKinship(board);
      updateDock();
    } else if(g.moved){
      kinshipSession={x:board.x,y:board.y,poses:board.poses};
    } else if(key===tableRenderer.pickKinship(point)){
      selectKinshipNode(key);
    }
  }

  function kinshipPaths() {
    const genera={Borassus:'Борассус',Cocos:'Кокос',Wodyetia:'Водиетия'};
    const familyNames={ru:'Пальмовые',en:'Palms',id:'Palem',es:'Palmeras'};
    return articles.filter(a=>a.taxonomy?.family==='Arecaceae' && a.taxonomy.genus && a.taxonomy.species)
      .map(a=>{
        const {genus,order}=a.taxonomy;
        const full=a.id==='coconut'?'assets/coconut/coconut.jpg':'assets/plants/'+a.id+'.jpg';
        return {...a.taxonomy,id:a.id,title:displayTitle(a),image:thumb(a.id),level:cardPrintData(a.id).level,
          alternateArtwork:new URL(full,catalogueRoot).href,orderLabel:t('kinship.order',{order}),
          genusNote:['Cocos','Wodyetia'].includes(genus)?t('kinship.one'):genus==='Borassus'?t('kinship.five'):'',
          moreLabel:genus==='Borassus'?t('kinship.more'):'',
          names:{ru:a.title,en:a.english,id:a.indonesian,es:a.spanish||a.translations?.es?.title||a.english},
          familyNames,genusNames:{ru:genera[genus]||genus,en:genus,id:genus,es:genus}};
      }).sort((a,b)=>a.genus.localeCompare(b.genus));
  }

  function kinshipCenter(source) {
    const occupied=[...deskObstacles(),...space.blocks().map(window.NomadSpace.blockRect),
      ...(window.NomadPersonal?.loads?.()??[]).map(noteBounds),...plantedLayout.map(plantBounds),
      mapSurface(),periodicBounds(),woodBounds(),collectionBook.snapshot.bounds,packageLabel].filter(Boolean);
    for(let r=1;r<=20;r++) {
      for(let k=0;k<=r;k++)for(const i of k?[k,-k]:[0]){
        for(const [dx,dy] of [[i,-r],[r,i],[-r,i],[i,r]]){
          const x=source.x+dx*1560,y=source.y+dy*1440;
          const clear={x:x-760,y:y-700,width:1520,height:1400};
          if(occupied.every(o=>!worldOverlap(clear,o)))return {x,y};
        }
      }
    }
  }

  function openKinship() {
    if(!selected || !tableRenderer?.setKinship || plantMode || mapTravel || isJournalFolding(selected.id))return;
    const paths=kinshipPaths();
    if(paths.length!==3 || !paths.some(p=>p.id===selected.id))return;
    const center=kinshipCenter(selected);
    if(!center)return notice(t('book.noRoom'));
    camera.stop();
    const home=kinshipTrip?.home ?? {...captureScene(),hideZoomForPaper};
    const layout=kinshipSession || { ...center,poses:kinshipPositions(paths) };
    const board={...layout,id:selected.id,lang:locale.current().primary,paths,active:null,hover:null};
    kinshipTrip={home,board,foldScale:compact()};
    zoomRuler.toggleAttribute("data-kinship",true);
    syncZoomPanel();
    navigation.persist();
    framing.leave();
    setView('free');
    tableRenderer.setKinship(board).catch(()=>{
      if(kinshipTrip?.board!==board)return;
      returnFromKinship();
      notice(t('kinship.failed'));
    });
    const back=$('[data-kinship-back]');
    back.focus({preventScroll:true});
    const rect={x:board.x-480,y:board.y-440,width:960,height:880};
    camera.fly(camera.fit(rect,articleFrame(),1.24,{side:0,manualPitch:0,zoomTilt:0,roll:0}),600);
  }

  function clearKinship() {
    if(!kinshipTrip)return;
    if(gesture?.mode==='kinship')endMove();
    tableRenderer?.setKinship?.(null);
    kinshipTrip=undefined;
    zoomRuler.removeAttribute("data-kinship");
    syncZoomPanel();
    updateDock();
  }

  function returnFromKinship(duration=550) {
    if(!kinshipTrip)return;
    const {home}=kinshipTrip;
    camera.stop();
    clearKinship();
    const original=cards.find(c=>c.id===home.selected);
    select(original);
    if(home.active && journals.has(home.active)){
      openPaper=journals.get(home.active);
      window.NomadTablePapers?.selectArticle(openPaper.element);
    }
    if(cameraControls.flatView!==home.flatView)setCameraMode(home.flatView);
    setView(home.view);
    hideZoomForPaper=home.hideZoomForPaper;
    syncZoomPanel();
    camera.fly(home.pose,duration,true,undefined,()=>navigation.persist());
    if(original)nodes.get(original.id)?.focus({preventScroll:true});
  }

  function visitKinshipSpecies(id) {
    const current=kinshipTrip?.board;
    if(!current || current.active!==id || !current.paths.some(p=>p.id===id))return;
    if(id===kinshipTrip.home.selected)return returnFromKinship();
    tableRenderer.setKinship(null);
    kinshipTrip.board=undefined;
    kinshipTrip.foldScale=false;
    zoomRuler.removeAttribute("data-kinship");
    syncZoomPanel();
    const panel=journals.get(id);
    const card=cards.find(c=>c.id===id);
    if(card && !card.bookPull)kinshipTrip.preview={card,z:card.z};
    if(card && panel && !panel.element.hidden && !isJournalFolding(id)){
      // A previously opened sheet can be well outside the card-only frame.
      // Keep the spread intact and prefer a readable sheet over a distant pair.
      select(card,true);
      openPaper=panel;
      window.NomadTablePapers.selectArticle(panel.element);
      setView('paper');
      hideZoomForPaper=compact();
      syncZoomPanel();
      const frame=articleFrame(),sheet=panel.layout().sheetBounds;
      const tabs=(panel.growth?.tabDepth||0)+16;
      const pair=camera.fit({...panel.bounds,height:panel.bounds.height+tabs},frame,1.15);
      const single=camera.fit({...sheet,height:sheet.height+tabs},frame,1.15);
      framing.resume('paper:'+id,panel.bounds);
      camera.fly(framing.paperPose(panel,pair.zoom>=single.zoom*.74?pair:single),520);
      return;
    }
    // The normal card resolver also knows how to open the original pocket.
    goToCard(id);
    updateDock();
  }

  function markRead(id) {
    const isNew = !mine(id);
    Object.assign(seen, readStore(progressKey));
    if (!mine(id)) {
      seen[id] = 'seen';
      discovery[id] = Date.now();
      writeStore(progressKey, seen);
      writeStore(discoveryKey, { ...readStore(discoveryKey), ...discovery });
    }
    if (mine(id)) nodes.get(id)?.setAttribute('aria-description', t('table.saved'));
    announceStatus();
    if (isNew) notice(t('book.discovered',{title:displayTitle(byId.get(id))}));
  }

  // Subtract each convex cover in sheet coordinates. At each edge the
  // outside piece survives and only the inside continues to the next edge.
  // This also handles overlapping covers without even-odd holes reopening.
  function visibleInk(width,height,covers) {
    let pieces = [[[0,0],[width,0],[width,height],[0,height]]];
    for (const cover of covers) {
      const area = cover.reduce((sum,[x,y],i) => {
        const [u,v] = cover[(i+1)%cover.length];
        return sum+x*v-y*u;
      },0);
      if (!area) continue;
      const remaining = [];
      for (let piece of pieces) {
        for (let i=0; i<cover.length && piece.length>=3; i++) {
          const [x,y] = cover[i], [u,v] = cover[(i+1)%cover.length];
          if (x===u && y===v) continue;
          const side = ([a,b]) => Math.sign(area)*((u-x)*(b-y)-(v-y)*(a-x));
          const inside = [], outside = [];
          let prev = piece[piece.length-1], d = side(prev);
          for (const point of piece) {
            const e = side(point);
            if (d*e<0) {
              const t = d/(d-e);
              const cross = prev.map((n,k)=>n+(point[k]-n)*t);
              inside.push(cross);
              outside.push(cross);
            }
            if (e>=0) inside.push(point);
            if (e<=0) outside.push(point);
            prev = point;
            d = e;
          }
          if (outside.length>=3) remaining.push(outside);
          piece = inside;
        }
      }
      pieces = remaining;
    }
    return pieces.map(piece=>'M'+piece.map(([x,y])=>x.toFixed(2)+' '+y.toFixed(2)).join('L')+'Z').join('') || 'M0 0Z';
  }

  function syncPaperInk() {
    // A moved overview can be above a module or another journal. Use the
    // same world heights for the DOM hit targets and the ink cut-outs.
    const paperCovers=[];
    // World and print coordinates must rotate about the same centre as the mesh.
    const spun=new Map();
    for(const sheet of inkSheets) {
      if((sheet.progress<.999 && !(sheet.fileSlide && sheet.progress>.001)) || !(sheet.looseLeaf || sheet.mode==='article') || !sheet.ink)continue;
      const {x,y,width,height,slopeX=0,slopeY=0}=sheet.sheetBounds;
      const heightAt=p=>sheet.elevation+(p.x-x)*slopeX+(p.y-y)*slopeY;
      // Hidden stock under the index must never erase ink on its owner.
      const exposed=y+(sheet.fileSlide?.cut ?? 0);
      const trim=sheet.fileSlide?.trim ?? 0;
      const left=x+trim,right=x+width-trim;
      const points=[{x:left,y:exposed},{x:right,y:exposed},{x:right,y:y+height},{x:left,y:y+height}];
      const owner=sheet.ink.parentElement;
      const order=String(5+Math.round(heightAt({x:x+width/2,y:y+height/2})*10));
      if(owner && owner.style.zIndex!==order)owner.style.zIndex=order;
      let bounds={left,top:exposed,right,bottom:y+height};
      if(sheet.rotation){
        const c=Math.cos(sheet.rotation),s=Math.sin(sheet.rotation);
        const cx=x+width/2,cy=y+height/2;
        for(const p of points){
          const u=p.x-cx,v=p.y-cy;
          p.x=cx+c*u-s*v;p.y=cy+s*u+c*v;
        }
        bounds={left:Math.min(...points.map(p=>p.x)),right:Math.max(...points.map(p=>p.x)),
          top:Math.min(...points.map(p=>p.y)),bottom:Math.max(...points.map(p=>p.y))};
        spun.set(sheet,{c,s,bounds,low:Math.min(...points.map(heightAt))});
      }
      paperCovers.push({sheet,bounds,
        top:Math.max(...points.map(heightAt)),points,heightAt});
    }
    if(inkSheets.length && typeof tableRenderer!=='undefined')for(const rect of tableRenderer?.personalCovers?.()??[]){
      paperCovers.push({...cardRest.rectangle(rect),top:rect.elevation});
    }
    const tools=globalThis.NomadSceneTools;
    if(tools)for(const part of [tools.patch,tools.topics]){
      for(const cover of part.covers?.()??[])paperCovers.push({...cover,tool:true});
    }
    const cards=inkCards.map(({surface,top})=>({...surface,top}));
    for (const sheet of inkSheets) {
      if (!sheet.ink) continue;
      const {x,y,width,height,slopeX=0,slopeY=0} = sheet.sheetBounds;
      const turn=spun.get(sheet);
      const extent=turn?.bounds ?? {left:x,right:x+width,top:y,bottom:y+height};
      const low=turn?.low ?? sheet.elevation+Math.min(0,width*slopeX)+Math.min(0,height*slopeY);
      const polygons = [];
      if (sheet.progress >= .999 || sheet.fileSlide) for (const cover of sheet.looseLeaf ? paperCovers.concat(cards) : paperCovers) {
        const {left,top,right,bottom}=cover.bounds;
        if (cover.sheet===sheet || cover.top<=low+.02 || extent.right+24<left || right+24<extent.left || extent.bottom+24<top || bottom+24<extent.top) continue;
        const points=cover.points.map(point=>{
          const z=cover.heightAt(point);
          return {...point,z,delta:z-sheet.elevation-(point.x-x)*slopeX-(point.y-y)*slopeY};
        });
        const above=[];
        for (const [index,a] of points.entries()) {
          const b=points[(index+1)%points.length];
          if (a.delta>=0) above.push(a);
          if ((a.delta>0)===(b.delta>0)) continue;
          const t=a.delta/(a.delta-b.delta);
          above.push({x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t,z:a.z+(b.z-a.z)*t});
        }
        if (above.length<3) continue;
        const projected=above.map(point=>camera.toScreen(point,point.z));
        const calibrated=cover.tool ? tools.patch.clipFor?.(sheet.ink,projected) : null;
        const polygon=calibrated??projected.map(screen=>{
          const at=camera.toWorld(screen,sheet.elevation);
          if(!slopeX && !slopeY)return [at.x-x,at.y-y];
          const next=camera.toWorld(screen,sheet.elevation+1);
          const dx=next.x-at.x,dy=next.y-at.y;
          const denom=1-dx*slopeX-dy*slopeY;
          const rise=Math.abs(denom)<1e-6?0:((at.x-x)*slopeX+(at.y-y)*slopeY)/denom;
          return [at.x-x+rise*dx,at.y-y+rise*dy];
        });
        if(turn && !calibrated)for(const p of polygon){
          const u=p[0]-width/2,v=p[1]-height/2;
          p[0]=width/2+turn.c*u+turn.s*v;
          p[1]=height/2+turn.c*v-turn.s*u;
        }
        if(polygon.every(([u])=>u<=.02)||polygon.every(([u])=>u>=width-.02)||
          polygon.every(([,v])=>v<=.02)||polygon.every(([,v])=>v>=height-.02))continue;
        polygons.push(polygon);
      }
      // A data-URL mask may still be decoding when the compositor paints.
      // Clip synchronously in the same style update as the moving leaf.
      const key=polygons.length ? visibleInk(width,height,polygons) : '';
      if (key===(inkMask.get(sheet.ink) ?? '')) continue;
      inkMask.set(sheet.ink,key);
      sheet.ink.style.clipPath=key ? `path("${key}")` : '';
    }
  }

  function spreadFrame(panel) {
    const root=panel.layout();
    const sheets=[root,...(panel.growth?.snapshots() ?? [])];
    if(personalSession?.panel===panel&&personalSession.onEdit){
      const {row,pencilSection}=personalSession;
      const sectionByPage=new Map((row.sections??[]).map(({id})=>['growth/'+panel.id+'/'+id+'-0',id]));
      for(const [index,sheet] of sheets.entries()){
        const section=index===0?'root':sectionByPage.get(sheet.id);
        if(section!==undefined)
          sheets[index]={...sheet,personalOwner:row.id,personalSection:section,personalPencil:pencilSection===section};
      }
    }
    if(root.progress===1 && !panel.familyFlying)return liftedSpread(panel,sheets);
    if(sheets.length<2 || !root.feed)return sheets;
    const p=root.progress;
    if(p===1){
      if(panel.familyFlying){
        delete panel.familyFlying;
        for(const sheet of sheets)sheet.ink?.parentElement?.style.removeProperty('translate');
      }
      return sheets;
    }
    const card=cards.find(item=>item.id===panel.id);
    if(!card)return sheets;
    panel.familyFlying=true;
    const source={x:card.x-95,y:card.y-152,width:190,height:304};
    const arc=Math.sin(Math.PI*p);
    return sheets.map((sheet,index)=>{
      const rect=sheet.sheetBounds;
      // The exposed tip of a diagonal feed is constrained to the nearest
      // shared edge. Move that tip from the card to its own resting corner.
      const feed=window.NomadLeafMotion.join(rect,source);
      const {nx,ny,i,j,lo,hi}=feed;
      const u=nx<0?rect.width:0,v=ny<0?rect.height:0;
      const a=(j?clamp(u,lo,hi):u)-rect.width/2;
      const b=(i?clamp(v,lo,hi):v)-rect.height/2;
      const c=Math.cos(sheet.rotation||0),s=Math.sin(sheet.rotation||0);
      const x=rect.x+rect.width/2+a*c-b*s;
      const y=rect.y+rect.height/2+a*s+b*c;
      const dx=(clamp(x,source.x,source.x+source.width)-x)*(1-p)**2;
      const dy=(clamp(y,source.y,source.y+source.height)-y)*(1-p)**2;
      const dz=arc*(14+Math.min(42,index*5));
      const owner=sheet.ink?.parentElement;
      // The animation tick may run after Three has already consumed this
      // frame. Publish ink position in the same pass as the bent geometry,
      // otherwise a fast or distant sheet prints one frame ahead of its edge.
      function moveInk(){
        if(owner)owner.style.translate=dx+'px '+dy+'px '+dz+'px';
      }
      if(!tableRenderer)moveInk();
      return {...sheet,feed,elevation:sheet.elevation+dz,paint(){moveInk();sheet.paint();},
        sheetBounds:{...rect,x:rect.x+dx,y:rect.y+dy}};
    });
  }

  function syncPaper() {
    const next = new Set(tableRenderer ? visiblePapers() : []);
    for (const panel of webglPapers) if (!next.has(panel)) panel.setWebGL(false);
    for (const panel of next) if (!webglPapers.has(panel)) panel.setWebGL(true);
    webglPapers = next;
    const nacl = journals.get(sodiumChloride);
    const latticeAvailable = next.has(nacl);
    nacl?.setLatticeAvailable(latticeAvailable);
    const pending=visiblePapers().flatMap(spreadFrame);
    // A frame can end between the input event and the renderer consuming
    // its new snapshot. Keep the visible cut-outs until the last sheet in
    // that render has painted, including the landing or cancellation frame.
    if(tableRenderer && pending.length &&
      (pending.some(s=>s.fileSlide) || inkSheets.some(s=>s.fileSlide))){
      const last=pending.at(-1);
      pending[pending.length-1]={...last,paint(){
        last.paint();
        inkSheets=pending;
        syncPaperInk();
      }};
    }else{
      inkSheets=pending;
      syncPaperInk();
    }
    tableRenderer?.setPapers(pending);
    tableRenderer?.setNaclLattice(latticeAvailable ? nacl.layout().lattice : undefined);
  }

  function discardPaper(panel) {
    if (!panel) return;
    cancelAnimationFrame(paperFrames.get(panel));
    paperFrames.delete(panel);
    foldingPapers.delete(panel);
    panel.dispose();
  }

  function animatePaper(panel, target, onEnd) {
    cancelAnimationFrame(paperFrames.get(panel));
    paperFrames.delete(panel);
    let start = performance.now();
    const {progress:from,hinged,feed} = panel.layout();
    let started = false;
    const duration = (feed ? window.NomadLeafMotion.duration(feed)*(target?1:.84)
      : target ? 560 : panel.mode === 'article' ? 430 : 290) * Math.abs(target - from);
    function step(now) {
      if (hinged && tableRenderer && !started && now > start) {
        // Compiling the first visible fold frame must not skip the hinge motion.
        start = Math.max(start,now - 100);
        started = true;
      }
      const t = motion.matches || !duration ? 1 : clamp((now - start) / duration, 0, 1);
      const eased = t * t * (3 - 2 * t);
      panel.setProgress(t === 1 ? target : from + (target - from) * eased);
      if (t < 1) paperFrames.set(panel, requestAnimationFrame(step));
      else {
        paperFrames.delete(panel);
        if (!target) discardPaper(panel);
        onEnd?.();
      }
      drawCards();
    }
    step(start);
  }

  function toggleGestureSheet(show) {
    if (show && view === 'book') navigation.go({view:'desk'});
    gestureHelpButton.setAttribute('aria-expanded', String(show));
    hideZoomForHelp = show;
    syncZoomPanel();
    if (!show) {
      gestureHelp.inert = true;
      gestureHelpButton.focus({preventScroll:true});
      animatePaper(gesturePaper, 0);
      return;
    }
    const label = packageLabel;
    gesturePaper ??= window.NomadTablePapers.mountGestureHelp(gestureHelp, label, {
      obstacles: () => {
        const book = collectionBook.snapshot.bounds;
        return [book && {left:book.x,right:book.x+book.width,top:book.y,bottom:book.y+book.height},
          ...cards.map(card => cardRest.face(card, displayedPose(card)).bounds)].filter(Boolean);
      },
      onLayout:drawCards, onFocus:paperFocus,
    });
    gesturePaper.show();
    const bounds = gesturePaper.layout().sheetBounds;
    const frame = visibleFrame();
    const left = Math.min(bounds.x, label.x);
    const target = {x:left, y:label.y - 10, width:Math.max(bounds.x + bounds.width, label.x + label.width) - left,
      height:bounds.y + bounds.height - label.y + 10};
    camera.fly(camera.fit(target, frame, 1.08, {side:0,manualPitch:8,zoomTilt:0,roll:0}), 460, false);
    animatePaper(gesturePaper, 1, () => {
      if (document.activeElement === gestureHelpButton) $('#gesture-title').focus({preventScroll:true});
    });
  }

  function restorePaperFrame() {
    // Changing editor modes resizes the dock. While typing, the caret owns
    // the camera even if an atlas page is still open elsewhere on the desk.
    // On the desk the user owns the camera. A dock transition or a restored
    // journal must not turn a local pull into a second navigation request.
    if (!openPaper?.frameArticle || toolbox.hasAttribute('data-personal-editor')) return;
    if (view !== 'paper' || openPaper?.mode !== 'article' || camera.flying || pointers.size || gesture) return;
    // Keep the reader's requested pose across successive rotations. Any
    // independent camera input replaces the pose object and ends this chain.
    const {cx,cy} = camera.optics;
    const last = paperCorrection;
    const preferred = last?.panel === openPaper && last.applied === camera.pose
      ? {...last.preferred,x:last.preferred.x+cx-last.cx,y:last.preferred.y+cy-last.cy}
      : camera.pose;
    // The direct prototype route fits once on first creation. On reload a
    // deliberate close-up of a corner must retain the reader's exact pose.
    if(openPaper.id==='butterfly-pea' && new URLSearchParams(location.search).get('fold')==='1' &&
       openPaper.growth?.snapshots().some(s=>s.habitat))return;
    const adjusted = framing.paperPose(openPaper,preferred);
    paperCorrection = adjusted === preferred ? undefined : {panel:openPaper,applied:adjusted,preferred,cx,cy};
    if (adjusted !== camera.pose) camera.set(adjusted);
  }

  function paperFocus(rect,margin=0,onFinish) {
    const frame = articleFrame();
    const z = rect.elevation ?? openPaper?.layout().elevation;
    const corners = [[rect.x, rect.y], [rect.x + rect.width, rect.y], [rect.x, rect.y + rect.height],
      [rect.x + rect.width, rect.y + rect.height]].map(([x, y]) => camera.toScreen({ x, y }, z));
    function shift(axis, start, extent) {
      const values = corners.map(point => point[axis]);
      const low = Math.min(...values), high = Math.max(...values);
      return high - low > extent ? start - low : Math.min(0, start + extent - high) + Math.max(0, start - low);
    }
    const dx = shift('x', frame.x+margin, frame.width-margin*2);
    const dy = shift('y', frame.y+margin, frame.height-margin*2);
    if (dx || dy) {
      const pose = camera.pose;
      const center = { x: viewport.clientWidth / 2, y: viewport.clientHeight / 2 };
      camera.fly(camera.anchored(camera.toWorld(center), { x: center.x + dx, y: center.y + dy }, pose.zoom), 270, false,undefined,onFinish);
    }
  }

  let growthModule;
  let growthRequest;
  let returningGrip;

  // Keep the grab offset in world units. An enlarged touch target must not
  // snap the leather centre to a finger that landed beside it.
  function articleTravel(owner,pose,paper,now){
    const slot=tabSlot('article');
    const start=surfacePoint(pose,{x:slot.x+slot.width/2,y:slot.y+slot.height/2,z:-.22});
    const hand=gridPull?.card===owner?gridPull:null;
    const back=returningGrip?.card===owner?returningGrip:null;
    if(!paper&&!hand&&!back)return;
    const sheet=paper?.layout(),p=sheet?.progress??0;
    const smooth=t=>(t=clamp(t,0,1),t*t*(3-2*t));
    const between=(a,b,t)=>a+(b-a)*t;
    if(hand){
      const a=camera.toWorld(hand.start,start.z),b=camera.toWorld(hand.latest,start.z);
      const dx=b.x-a.x,dy=b.y-a.y;
      const reach=Math.hypot(dx,dy);
      if(reach<1){hand.edge=null;return;}
      const lift=smooth(reach/42);
      const z=between(start.z,Math.max(start.z+5,hand.plan?.elevation??0),lift);
      const tip=camera.toWorld(hand.latest,z);
      hand.edge={x:start.x+tip.x-a.x,y:start.y+tip.y-a.y,z,
        width:Math.min(hand.size?.width??380,reach+5),height:between(38,Math.min(276,hand.size?.height??276),smooth(reach/180)),
        inset:between(19,58,smooth(reach/130))};
      return hand.edge;
    }
    if(!sheet){
      if(!back)return;
      const t=motion.matches?1:smooth((now-back.time)/175);
      if(t>=1){returningGrip=null;return;}
      animateBodies();
      const e=back.edge;
      return {x:between(e.x,start.x,t),y:between(e.y,start.y,t),z:between(e.z,start.z,t),
        width:e.width*(1-t),height:between(e.height,38,t),inset:between(e.inset,19,t)};
    }
    // The bent, printed mesh already travels to the card on this stroke.
    // The ordinary pull's blank stock would become a second sheet beneath it.
    if(p>=1||motion.matches||sheet.curl?.closing && sheet.curl.amount>0)return;
    const e=(!foldingPapers.has(paper)&&paper.grabbedEdge)||{...start,width:0,height:38,inset:19};
    const b=sheet.sheetBounds;
    // The travelling front lands at the right edge. The last part of the
    // unfolding clock withdraws the grip beneath the settled stock.
    const travel=smooth(p/.82),tuck=smooth((p-.82)/.18);
    const inset=Math.min(58,b.height/3);
    const angle=sheet.rotation||0,u=b.width/2+14-43*tuck,v=inset-b.height/2;
    const x=b.x+b.width/2+Math.cos(angle)*u-Math.sin(angle)*v;
    const y=b.y+b.height/2+Math.sin(angle)*u+Math.cos(angle)*v;
    return {x:between(e.x,x,travel),y:between(e.y,y,travel),
      z:between(e.z,sheet.elevation-.3,travel)+(motion.matches?0:Math.sin(travel*Math.PI)*7),
      width:between(e.width,b.width,travel),height:between(e.height,b.height,travel),
      inset:between(e.inset,inset,travel),angle:angle*travel,tuck};
  }
  function loadGrowth() {
    if (location.protocol === 'file:') return undefined;
    growthRequest ??= import('./world-growth-continuations.js?v=215a').then(module => { growthModule = module; })
      .catch(error => console.warn('Article continuation could not be loaded',error));
    return growthRequest;
  }

  function requestPaper(mode,fitFamily=false,openHabitat=false,frameArticle=false) {
    const card = selected;
    if (!card) return;
    const entry = byId.get(card.id);
    const source = window.NomadExpeditionArticle;
    const token = ++articleRun;
    if (mode !== 'article' || !source) {
      pendingArticle = undefined;
      paper(mode, entry, undefined, fitFamily, openHabitat, frameArticle);
      return;
    }
    pendingArticle = token;
    Promise.all([source.load(card.id),loadGrowth()]).then(([article]) => {
      if (pendingArticle !== token || selected !== card) return;
      pendingArticle = undefined;
      paper(mode, article ?? entry, undefined, fitFamily, openHabitat, frameArticle);
    }).catch(() => {
      if (pendingArticle !== token) return;
      pendingArticle = undefined;
      returnToSalt = false;
      notice(t('reader.unavailable'));
    });
  }

  // Only fresh, manually opened sheets inherit a width from the viewport.
  // The camera and the type size are independent of the paper dimensions.
  function deskPaperWidth(card) {
    if(compact())return clamp(Math.floor(visibleFrame().width/camera.pose.zoom)-32,275,540);
    const frame=articleFrame();
    const face=cardRest.face(card,displayedPose(card)).bounds;
    const right=frame.x+frame.width-4;
    let low=275, high=540;
    while(low<high){
      const width=Math.ceil((low+high)/2);
      const x=face.right+22+width;
      if([0,170,300].every(offset=>camera.toScreen({x,y:face.top+offset},3).x<=right))low=width;
      else high=width-1;
    }
    return low;
  }

  // Project only the start of the heading. Fitting the entire reserved
  // rectangle would change the zoom even when the text is already readable.
  function headingShift(rect,frame=articleFrame()) {
    const point=camera.toScreen({x:rect.x+Math.min(68,rect.width/2),y:rect.y+36},rect.elevation??3);
    const x=clamp(point.x,frame.x+20,frame.x+frame.width-48);
    const y=clamp(point.y,frame.y+14,frame.y+frame.height-36);
    return {x:x-point.x,y:y-point.y};
  }

  function revealLocalHeading(rect,root=false) {
    const narrow=compact();
    const frame=narrow ? visibleFrame() : articleFrame();
    const shift=headingShift(rect,frame);
    if(narrow) {
      const z=rect.elevation??3;
      const left=camera.toScreen({x:rect.x,y:rect.y+30},z);
      const right=camera.toScreen({x:rect.x+rect.width,y:rect.y+30},z);
      const span=right.x-left.x;
      if(span>0 && span<=frame.width)shift.x=clamp(left.x,frame.x,frame.x+frame.width-span)-left.x;
      if(root) {
        const bottom=camera.toScreen({x:rect.x+rect.width/2,y:rect.y+rect.height+40},z);
        if(bottom.y-left.y<frame.height-35)shift.y=Math.min(shift.y,frame.y+frame.height-bottom.y);
      }
    }
    if(!shift.x&&!shift.y)return;
    const center={x:viewport.clientWidth/2,y:viewport.clientHeight/2};
    const target={x:center.x+shift.x,y:center.y+shift.y};
    camera.fly(camera.anchored(camera.toWorld(center),target,camera.pose.zoom),motion.matches?0:200,false,
      undefined,()=>navigation.persist());
  }

  // A search rectangle can include hundreds of units of future text. The
  // reader sees only the current sheet, so compare that edge with the card.
  function besideCard(face,rect,side,printedHeight,margin) {
    const bottom=rect.y+printedHeight,right=rect.x+rect.width;
    const dx=Math.max(0,rect.x-face.right,face.left-right);
    const dy=Math.max(0,rect.y-face.bottom,face.top-bottom);
    const overlap=side==='down'||side==='up'
      ? Math.min(right,face.right)-Math.max(rect.x,face.left)
      : Math.min(bottom,face.bottom)-Math.max(rect.y,face.top);
    return Math.max(dx,dy)<=margin && overlap>=Math.min(68,printedHeight/2,rect.width/2);
  }

  function gridPlacement(card,size,options={}) {
    const face=cardRest.face(card,displayedPose(card)).bounds;
    const fixed=[packageLabel,...paperFootprints(),...periodicFootprints(),collectionBook.snapshot.bounds,
      ...plantedLayout.map(({x,y})=>({x:x-14,y:y-14,width:28,height:28}))].filter(Boolean);
    for(const panel of journals.values()){
      if(panel.id!==card.id && panel.origin.gridReserve && !panel.growth?.snapshots().length) fixed.push(panel.origin.gridReserve);
    }
    const solids=options.push ? contactSolids(undefined,performance.now(),'compact-grid') : [];
    const bySolid=new Map(solids.map(solid=>[solid.id,solid]));
    const elevated=tableSurfaces([]).filter(rect=>rect.elevation>window.NomadTableContact.floor+.12);
    const raisedObstacles=elevated.map((rect,index)=>contactSurface(rect,`rise-${index}`));
    const bodies=cards.filter(other=>other!==card&&!other.bookPull).map(other=>{
      const pose=displayedPose(other);
      const solid=bySolid.get(other.id);
      const resting=nodes.get(other.id)?.dataset.contact==='resting';
      const movable=solid?.movable&&solid.onFloor&&resting&&!solid.under?.length&&
        !other.turn&&!other.landing&&!other.bookGrow&&!other.visualRest?.settling&&Math.abs(pose.tiltX)+Math.abs(pose.tiltY)<.05&&
        !plantedLayout.some(plant=>window.NomadTableContact.overlaps(other,{x:plant.x,y:plant.y,halfX:18,halfY:18}));
      return {id:other.id,x:other.x,y:other.y,angle:other.angle,halfX:95,halfY:152,movable,raisedObstacles};
    });
    // Only a new automatic opening needs flat stock. During a manual pull
    // a raised board or map remains a valid physical support.
    if(!options.push)fixed.push(...elevated);
    const local = options.local || options.push;
    const frame = local && articleFrame();
    // A long pull can put the line endings under the zoom ruler even though
    // the same side has a clear landing one or two grid units nearer the card.
    if(options.push && options.distance>0 && options.preferred==='right') {
      const far=face.right+22+size.width;
      const y=face.top+(options.along||0)*compactGrid.unit;
      const fits=distance=>[y,y+size.height].every(row=>
        camera.toScreen({x:far+distance*compactGrid.unit,y:row},3).x<=frame.x+frame.width);
      let distance=options.distance;
      while(distance>0&&!fits(distance))distance--;
      if(fits(distance))options={...options,distance};
    }
    const portrait=!local&&compact()&&viewport.clientHeight>viewport.clientWidth;
    const accept = (rect,side) => {
      if(portrait)return side==='down'||side==='up';
      if(!local)return true; // A deep link will frame the sheet after landing.
      if(options.push && side!==options.preferred)return false;
      const shift=headingShift(rect,frame);
      if(shift.x||shift.y)return false;
      if(!options.push && compact()) {
        const start=camera.toScreen({x:rect.x+12,y:rect.y+36},3);
        const tabs=camera.toScreen({x:rect.x+32,y:rect.y+(size.sheetHeight??rect.height)+34},3);
        if(start.x<frame.x || tabs.y>frame.y+frame.height)return false;
      }
      return true;
    };
    const near = (rect,side) => accept(rect,side) && (options.push
      ? Math.max(0,rect.x-face.right,face.left-rect.x-rect.width,rect.y-face.bottom,face.top-rect.y-rect.height)<=compactGrid.unit*4
      : besideCard(face,rect,side,size.sheetHeight??rect.height,compactGrid.unit*2));
    const input={face,size,bodies,fixed,...options};
    if(portrait)input.preferred='down';
    let plan=compactGrid.plan({...input,accept:near});
    if(!plan) {
      // A reserve for later text can be much taller than the current sheet.
      // Retry with the printed footprint before considering a distant spot.
      // A compact retry may drop room for future facts, never the physical tabs.
      const printed={...size,height:size.sheetHeight==null?size.height:size.sheetHeight+(size.tabHeight??0)};
      const free={...input,size:printed,push:false,accept:near,allowAbove:!options.push&&compact()&&!portrait};
      plan=compactGrid.plan(free);
      const reserve=!options.push && size.height>printed.height;
      if(!plan || (reserve && elevated.some(surface=>worldOverlap({...plan.rect,height:size.height},surface)))) {
        // A stationary stack can carry paper, just as during a manual move.
        // Keep sloping boards, existing sheets and moving cards out of it.
        const stable={...free,fixed:[...fixed,...(options.push?elevated:[])],
          bodies:bodies.filter(b=>{
            const c=cards.find(card=>card.id===b.id);
            return c.turn||c.landing||c.vx||c.vy||c.bookPull;
          })};
        let stack=reserve ? compactGrid.plan({...stable,size}) : undefined;
        if(stack) stack={...stack,rect:{...stack.rect,height:printed.height}};
        if(!stack && !plan)stack=compactGrid.plan(stable);
        if(!stack && portrait)stack=compactGrid.plan({...stable,allowAbove:true});
        // A phone can have a book below the card and no complete slot in
        // view. Choose the closest adjacent support before panning a little.
        if(!stack && compact() && !portrait){
          const side=options.push?options.preferred:'down';
          stack=compactGrid.plan({...stable,preferred:side,accept:(r,s)=>{
            if(s!==side)return false;
            const p=camera.toScreen({x:r.x+16,y:r.y+24},3);
            return p.x>0 && p.x<viewport.clientWidth && p.y>0 && p.y<viewport.clientHeight;
          }});
        }
        if(stack) {
          const support=a08World(card.id).place({...stack.rect,height:stack.rect.height+(size.tabHeight?0:42)},'growth/'+card.id+'/root',{elevation:displayedPose(card).elevation});
          if(!support.blocked&&!support.rect.slopeX&&!support.rect.slopeY){
            plan=stack;
            plan.support=support.rect.elevation;
            plan.beneath=support.rect.beneath;
          }
        }
      }
    }
    if(!plan)plan=compactGrid.plan(input);
    if(plan){
      const elevation=2.4+Math.max(0,...elevated.filter(rect=>worldOverlap(rect,plan.rect)).map(rect=>rect.elevation));
      plan.elevation=plan.support??elevation;
    }
    return plan;
  }

  function restoreGridPull(pull) {
    if(pull.original.size){
      applyCardPoses(pull.original);
      pull.original.clear();
    }
  }

  function beginGridPull(card,id,start) {
    if(!compactGrid.enabled||!card||hasOpenJournal(card.id)||throwFlight||leafMotion||
      mapTravel||bookBatch||objectTools.editing) return;
    returningGrip=null;
    const pull={mode:'grid-article',id,card,start,original:new Map(),latest:start};
    pull.outline=document.createElement('div');
    pull.outline.className='grid-article-outline';
    pull.outline.setAttribute('aria-hidden','true');
    pull.outline.hidden=true;
    world.append(pull.outline);
    pendingArticle=undefined;
    gridPull=pull;
    Promise.all([window.NomadExpeditionArticle.load(card.id),loadGrowth(),document.fonts.ready]).then(([article])=>{
      if(pull.releaseToken){
        if(pendingArticle!==pull.releaseToken)return;
        pendingArticle=undefined;
        if(gesture||gridPull||hasOpenJournal(card.id)||objectTools.editing||bookBatch)return;
      }else if(gridPull!==pull)return;
      if(selected!==card||!growthModule)return;
      pull.article=article;
      pull.size=window.NomadTablePapers.open(paperLayer,{article,mode:'article',x:card.x,y:card.y,compact:compact(),
        onOpenArticle:()=>{},onShowMap:map.hasRange(card.id)?()=>{}:undefined,growthModule,
        a08:{moduleGrid:true},preferredWidth:deskPaperWidth(card),measureOnly:true,
        rootSize:paperSizes.get(card.id,'root',locale.current().primary)});
      if(pull.releaseToken)commitGridPull(pull,pull.latest);
      else paintGridPull(pull,pull.latest);
    }).catch(error=>{
      pull.failed=true;
      if(pull.releaseToken && pendingArticle===pull.releaseToken)pendingArticle=undefined;
      console.warn('Article size could not be measured',error);
    });
    return pull;
  }

  function paintGridPull(pull,point) {
    pull.latest=point;
    const travel=Math.hypot(point.x-pull.start.x,point.y-pull.start.y);
    pull.moved ||= travel>7;
    if(!pull.size||travel<8){
      pull.plan=undefined;
      pull.outline.hidden=true;
      restoreGridPull(pull);
      drawCards();
      return;
    }
    const z=displayedPose(pull.card).elevation;
    const start=pull.releaseStart??camera.toWorld(pull.start,z), now=pull.releaseEnd??camera.toWorld(point,z);
    const dx=now.x-start.x,dy=now.y-start.y;
    if(dy < -Math.abs(dx)){
      pull.plan=undefined;
      pull.outline.hidden=true;
      restoreGridPull(pull);
      drawCards();
      return;
    }
    const preferred=dy>Math.abs(dx) ? 'down' : dx<0 ? 'left' : 'right';
    const along=Math.round((preferred==='down'?dx:dy)/compactGrid.unit);
    const reach=preferred==='down'?dy:Math.abs(dx);
    const distance=clamp(Math.floor(reach/(compactGrid.unit*3)),0,3);
    const cell=`${preferred}/${along}/${distance}`;
    if(pull.cell!==cell||!pull.plan) {
      restoreGridPull(pull);
      pull.plan=gridPlacement(pull.card,pull.size,{preferred,along,distance,push:true});
      pull.cell=cell;
      if(pull.plan) for(const {id} of pull.plan.moves){
        const other=cards.find(card=>card.id===id);
        pull.original.set(id,[other.x,other.y,other.angle,other.z]);
      }
    }
    const plan=pull.plan;
    pull.outline.hidden=!plan;
    if(plan){
      const amount=clamp((travel-8)/22,0,1);
      if(plan.moves.length) applyCardPoses(plan.moves.map(({id,x,y})=>{
        const [fromX,fromY,angle,z]=pull.original.get(id);
        return [id,[fromX+(x-fromX)*amount,fromY+(y-fromY)*amount,angle,z]];
      }));
      const {rect}=plan;
      Object.assign(pull.outline.style,{left:`${rect.x}px`,top:`${rect.y}px`,
        width:`${rect.width}px`,height:`${rect.height}px`,transform:`translateZ(${plan.elevation+2}px)`});
      pull.outline.toggleAttribute('data-grid-ready',travel>=30);
    }
    drawCards();
  }

  function finishGridPull(pull,point) {
    gridPull=undefined;
    if(pull.edge)returningGrip={edge:pull.edge,card:pull.card,time:performance.now()};
    gridClickSuppressionUntil=performance.now()+450;
    pull.outline.remove();
    // A quick drag can end before the first article request or font load.
    // Freeze its direction now. Escape and reselection invalidate the token.
    if(point && !pull.size && !pull.failed && selected===pull.card &&
      Math.hypot(point.x-pull.start.x,point.y-pull.start.y)>=30){
      const z=displayedPose(pull.card).elevation;
      pull.releaseStart=camera.toWorld(pull.start,z);
      pull.releaseEnd=camera.toWorld(point,z);
      pull.latest=point;
      pull.releaseToken=pendingArticle=++articleRun;
      return;
    }
    commitGridPull(pull,point);
  }

  function commitGridPull(pull,point) {
    if(point){
      pull.cell=undefined;
      paintGridPull(pull,point);
    }
    const commit=point&&pull.plan&&pull.article&&Math.hypot(point.x-pull.start.x,point.y-pull.start.y)>=30&&selected===pull.card;
    const {plan}=pull;
    restoreGridPull(pull);
    if(commit){
      const moves=plan.moves.map(({id,x,y})=>{
        const other=cards.find(card=>card.id===id);
        return [id,[x,y,other.angle,other.z]];
      });
      const before=moves.map(([id])=>{
        const other=cards.find(card=>card.id===id);
        return [id,[other.x,other.y,other.angle,other.z]];
      });
      applyCardPoses(moves);
      const panel=paper('article',pull.article,{...plan.rect,reserve:plan.reserve,support:plan.support,beneath:plan.beneath});
      if(panel) {
        panel.grabbedEdge=returningGrip?.edge;
        returningGrip=null;
        if(moves.length)savePositions();
      }else applyCardPoses(before);
    }else if(point&&!pull.moved&&selected===pull.card){
      requestPaper('article');
    }
    drawCards();
  }

  function fitHabitat(rect,duration=260,demo=false){
    const f=articleFrame();
    const pad=Math.min(68,f.width*.14,f.height*.16);
    const room=demo ? Math.min(f.width*.10,72) : 0;
    const frame={x:f.x+pad,y:f.y+pad,width:f.width-pad*2-room,height:f.height-pad*2};
    camera.fly(camera.fit(rect,frame,1.2,undefined,rect.elevation??3),motion.matches?0:duration);
  }

  // Preserve the camera when the whole sheet is already readable. If only
  // a strip is off-screen, pan by that strip without changing the zoom.
  function revealRememberedSheet(rect,tabs=0){
    const c=Math.abs(Math.cos(rect.rotation||0)),s=Math.abs(Math.sin(rect.rotation||0));
    const width=c*rect.width+s*rect.height,height=c*rect.height+s*rect.width;
    const box={x:rect.x+(rect.width-width)/2,y:rect.y+(rect.height-height)/2,
      width,height:height+tabs,elevation:rect.elevation};
    const frame=articleFrame();
    const top=camera.toScreen(box,rect.elevation);
    const bottom=camera.toScreen({x:box.x+width,y:box.y+box.height},rect.elevation);
    if(bottom.y-top.y>frame.height)box.height=Math.min(height,90);
    if(bottom.x-top.x>frame.width)box.width=Math.min(width,100);
    paperFocus(box,0,()=>navigation.persist());
  }

  function revealCompletedPull(rect){
    // Check the actual projection after unfolding. Only shift vertically
    // when the dock or its protruding collapse button covers the new ink.
    const angle=rect.rotation||0,c=Math.cos(angle),s=Math.sin(angle);
    const points=[];
    for(const x of [-rect.width/2,rect.width/2])for(const y of [-rect.height/2,rect.height/2]){
      points.push(camera.toScreen({x:rect.x+rect.width/2+x*c-y*s,y:rect.y+rect.height/2+x*s+y*c},rect.elevation));
    }
    const xs=points.map(p=>p.x),ys=points.map(p=>p.y);
    const box={left:Math.min(...xs),right:Math.max(...xs),top:Math.min(...ys),bottom:Math.max(...ys)};
    const dy=window.NomadA08.dockClearance(box,toolbox.getBoundingClientRect(),
      toolbox.querySelector('.dock-handle')?.getBoundingClientRect(),visibleFrame().y);
    if(!dy)return;
    const center={x:viewport.clientWidth/2,y:viewport.clientHeight/2};
    camera.fly(camera.anchored(camera.toWorld(center),{x:center.x,y:center.y+dy},camera.pose.zoom),
      motion.matches?0:260,false,undefined,()=>navigation.persist());
  }

  function mountSheet(mode, article, origin, previousGrowth, frameArticle=false, session) {
    let panel;
    let stackedHeight=origin.gridPosition?.support;
    const card=session?.row ?? cards.find(c=>c.id===article.id);
    const lang=locale.current().primary;
    const sizes=session?.sizes ?? paperSizes;
    const lastSize=mode==='article' && !previousGrowth && !origin.rootSize && !Number.isFinite(origin.elevation)
      ?sizes.get(article.id,'root',lang):undefined;
    // A deliberate book pull supplies a new landing. A click recalls world coordinates.
    const recall=!origin.gridPosition && lastSize?.pose;
    if(recall)origin={...origin,sheetPosition:{x:recall.x,y:recall.y},elevation:recall.elevation,beneath:recall.beneath};
    const portrait=compact() && viewport.clientHeight>viewport.clientWidth;
    const preferredWidth=session ? (portrait ? 336 : undefined) : mode==='article' && card && !previousGrowth && !origin.rootSize && !lastSize &&
      !Number.isFinite(origin.elevation) ? origin.gridPosition?.width ??
        (frameArticle ? portrait ? clamp(visibleFrame().width-10,275,10*compactGrid.unit-4) : undefined : deskPaperWidth(card)) : undefined;
    function growthObstacles(includeSourceCard = false) {
      const footprint = mapPose.bounds(mapFoot(),getMapPose());
      // Only direct pulls can stack on stable supports. Automatic layout still
      // prefers clear desk space. The contact solver supplies the actual height.
      return [{...footprint,paperSupport:!mapPacked && !mapChanging && !mapTravel},
        ...(session ? personalFootprints() : []),
        periodicBounds(),{...woodBounds(),paperSupport:!woodCargo},...space.panels().map(p=>({...p,paperSupport:true})),collectionBook.snapshot.bounds,
        ...paperFootprints().map(sheet=>({...sheet,stackableSheet:true})),...cards.filter(card => (includeSourceCard || card.id !== article.id) && !card.bookPull).map(card => {
          const {left,right,top,bottom} = cardRest.face(card,displayedPose(card)).bounds;
          return {x:left,y:top,width:right-left,height:bottom-top,paperSupport:card.id!==article.id,cardFace:true};
        })].filter(Boolean);
    }
    const a08=window.NomadTablePapers.hasMovableGrowth(article,mode) && window.NomadA08;
    // A live spread keeps its existing sheet sizes until it is folded and reopened.
    const keepPreviousLayout=previousGrowth?.sourceId && previousGrowth.sourceId!=='overview' &&
      !['fibonacci-1','fibonacci-2','fibonacci-compact-1'].includes(previousGrowth.layout);
    panel = window.NomadTablePapers.open(paperLayer, {
      article, mode, ...origin, compact: compact(), articles, preferredWidth,
      // Earlier journals stored the root rectangle on the spread only.
      rootSize:origin.rootSize ?? lastSize ?? (previousGrowth && {w:previousGrowth.rootWidth,h:previousGrowth.rootHeight}),
      ownerBounds:card && (()=>{
        if(session){
          if(card.kind!=='card')return;
          const c=Math.abs(Math.cos(card.angle||0)),s=Math.abs(Math.sin(card.angle||0));
          const width=card.width*c+card.height*s,height=card.width*s+card.height*c;
          return {x:card.x-width/2,y:card.y-height/2,width,height};
        }
        const {left,right,top,bottom}=cardRest.face(card,displayedPose(card)).bounds;
        return {x:left,y:top,width:right-left,height:bottom-top};
      }),
      growthModule:session?.growthModule ?? growthModule, sourceCard:card, growthOccupied:growthObstacles, stockUnit:origin.stockUnit ?? 34,
      a08:a08 ? {...a08World(article.id),moduleGrid:!keepPreviousLayout,initialReserve:origin.gridReserve,
        ...(session ? {
          rememberSheet(){},forgetSheet(){},
          save(){savePersonalSpread(session);},
          stopCamera(){settlePersonalSpread(session);camera.stop();stopThrow();},
        } : {}),
        readingSize:section=>sizes.get(article.id,section,lang),
        rememberSize:(section,size,rect)=>sizes.put(article.id,section,lang,size,rect),
        canDock:(rect,id)=>growthObstacles(true).every(other =>
        other.growthOwner === id || !worldOverlap(rect,other))} : undefined,
      onGrowthPlace:size => {
        if(session)return personalLanding(card,size,growthObstacles(true));
        if(!compactGrid.enabled) return findArticlePosition(article,mode,{x:origin.x,y:origin.y,id:article.id},size);
        if(size.savedPosition && origin.sheetPosition && previousGrowth) return size.savedPosition;
        if(size.savedPosition) return undefined;
        const owner=cards.find(card=>card.id===article.id);
        const proposal=owner&&gridPlacement(owner,size,{local:!frameArticle});
        stackedHeight=proposal?.support;
        return proposal ? {...proposal.rect,reserve:proposal.reserve,beneath:proposal.beneath} : findArticlePosition(article,mode,{x:origin.x,y:origin.y,id:article.id},size);
      },
      growthCanPlace:(rects,except,align=false) => {
        // A flat map or a stationary board already supports a dragged sheet.
        // Keep the stricter vacancy test for automatic layout and other cards.
        const obstacles = growthObstacles(Boolean(except)).filter(rect =>
          (!except || rect.growthOwner !== except) && !(align && rect.paperSupport && !rect.cardFace));
        return rects.every(rect => obstacles.every(other =>
          rect.x+rect.width <= other.x+.05 || rect.x >= other.x+other.width-.05 ||
          rect.y+rect.height <= other.y+.05 || rect.y >= other.y+other.height-.05));
      },
      onGrowthFocus:(rect,duration,local,recalled,completingPull) => {
        if(completingPull)return revealCompletedPull(rect);
        if(panel)panel.frameArticle=false;
        if(recalled)revealRememberedSheet(rect);
        else revealLocalHeading(rect);
      },
      onGrowthBlocked:notice,
      onGrowthRequest:({rects,valid,clear,open}) => openings.request({id:`article:${article.id}`,rects,valid,clear,open}),
      onGrowthCancel:() => openings.cancel(`article:${article.id}`),
      onGrowthCursor:() => session ? savePersonalSpread(session) : navigation.persist(),
      elevationAt: rect => {
        if(Number.isFinite(stackedHeight))return Math.max(0,stackedHeight-window.NomadA08.depth);
        const mapBounds = {...mapPose.bounds(mapFoot(),getMapPose()),elevation:mapSurface().elevation};
        const supports = [mapBounds, {...periodicBounds(),elevation:periodicRect.elevation}, {...woodBounds(),elevation:woodRect.elevation}, ...space.panels(), ...paperFootprints(panel)].filter(Boolean);
        return supports.reduce((highest, surface) => {
          const intersects = rect.x < surface.x + surface.width && rect.x + rect.width > surface.x
            && rect.y < surface.y + surface.height && rect.y + rect.height > surface.y;
          return intersects ? Math.max(highest, surface.elevation ?? 0) : highest;
        }, 0);
      },
      onOpenArticle: id => {
        if(kinshipTrip?.home.selected===id && !kinshipTrip.board)return returnFromKinship();
        // A related item takes the reader to its card. Only the book opens its sheets.
        navigation.go({card:id});
        if (article.id === sodiumChloride && id === 'sea-salt' && nodes.get(id)?.dataset.contact === 'covered') {
          notice('Карточка технологии в стопке. Открой статью или пруды из нижней панели.');
        }
      },
      onShowMap: map.hasRange(article.id) ? framing.range : undefined,
      onShowPonds: (view='ponds') => navigation.go({scene:'sea-salt',view}),
      onInsertChange: () => navigation.persist(),
      onLowerChange: () => navigation.persist(),
      onRootMove(x,y,elevation,rootSize,beneath) {
        if(!panel?.origin)return;
        const previous=panel.origin.sheetPosition;
        if(!previous || previous.x!==x || previous.y!==y)delete panel.origin.gridReserve;
        Object.assign(panel.origin,{sheetPosition:{x,y},elevation});
        if(beneath)panel.origin.beneath=beneath;
        else delete panel.origin.beneath;
        if(rootSize){
          rootSize.exact=true;
          sizes.put(article.id,'root',lang,rootSize,{x,y,elevation,rotation:rootSize.rotation,beneath});
          panel.origin.rootSize=rootSize;
          delete panel.origin.gridReserve;
          if(!session)navigation.persist();
        }
        if(session)savePersonalSpread(session);
      },
      onClose: () => session ? closePersonalReader(session,true) : closeStudyPaper(panel),
      onLayout: () => {
        syncPaper();
        openings.reconsider();
        if (a08 || panel?.layout().foldout) animateBodies();
      },
      onFocus: paperFocus,
    });
    if (panel) {
      const layout=panel.layout();
      const sheetPosition=panel.element.hasAttribute('data-module-grid') ?
        {x:layout.sheetBounds.x,y:layout.sheetBounds.y} : origin.sheetPosition;
      const {gridPosition,...persistentOrigin}=origin;
      if(panel.rootBeneath)persistentOrigin.beneath=panel.rootBeneath;
      else if(recall)delete persistentOrigin.beneath;
      if((lastSize || preferredWidth && preferredWidth<540) && layout.habitat){
        persistentOrigin.rootSize={w:layout.sheetBounds.width,h:layout.sheetBounds.height,...(lastSize?.exact && {exact:true,rotation:lastSize.rotation})};
      }
      Object.assign(panel,{mode,id:article.id,origin:{...persistentOrigin,sheetPosition,stockUnit:origin.stockUnit ?? 34,
        gridReserve:gridPosition?.reserve??panel.element.gridReserve??origin.gridReserve,elevation:layout.elevation}});
    }
    return panel;
  }

  function findArticlePosition(article, mode, card, measured) {
    const dimensions = measured ?? window.NomadTablePapers.dimensions?.(article, mode);
    if (!dimensions || mode !== 'article') return undefined;
    const {width, height} = dimensions;
    const preferBelow = compact() && viewport.clientHeight >= viewport.clientWidth;
    const edge={left:card.x-112,right:card.x+112,bottom:card.y+176};
    const directions = [
      {x:edge.right, y:card.y - 152, axis:'y'},
      {x:card.x - width / 2, y:edge.bottom, axis:'x'},
      {x:edge.left - width, y:card.y - 152, axis:'y'},
    ];
    directions.push({x:card.x - width / 2,y:card.y - height - 176,axis:'x'});
    if (preferBelow) directions.unshift(directions.splice(1, 1)[0]);
    const papers = tableSurfaces(paperFootprints());
    const occupied = [...papers, ...cards.filter(other => (measured ? other.id !== card.id : other !== card) && !other.bookPull)
      .map(other => ({x:other.x - 100,y:other.y - 158,width:200,height:316}))];
    const overlap = rect => occupied.reduce((area, item) => area
      + Math.max(0, Math.min(rect.x + width, item.x + item.width) - Math.max(rect.x, item.x))
      * Math.max(0, Math.min(rect.y + height, item.y + item.height) - Math.max(rect.y, item.y)), 0);
    const candidates = [0, -90, 90, -180, 180, -270, 270].flatMap(shift => directions.map(({x, y, axis}) => ({
      x:x + (axis === 'x' ? shift : 0), y:y + (axis === 'y' ? shift : 0),
    })));
    if(measured) {
      const expanded=directions.flatMap(({x,y,axis}, index)=>[0,90,180,300,460,660,900].flatMap(distance=>
        [0,-100,100,-220,220].map(slide=>({
          x:x+(axis==='x'?slide:Math.sign(x-card.x)*distance),
          y:y+(axis==='y'?slide:Math.sign(y-card.y)*distance),
          rank:distance+Math.abs(slide)*1.1+index*5,
        }))));
      const available=expanded.filter(point=>overlap(point)===0).sort((a,b)=>a.rank-b.rank)[0];
      if(available) return available;
    }
    return candidates.map(point => ({point, area:overlap(point)})).sort((a, b) => a.area - b.area)[0].point;
  }

  // A folded spread belongs to the actual card on this desk. Only geometry
  // and reading ranges go into the existing journal snapshot.
  const foldedSpreads=new WeakMap();
  // Folded sheets have no live DOM. Translate every absolute position
  // once from the stored card origin, including manually detached sheets.
  function foldedAt(entry,x,y) {
    const dx=x-entry.origin.x,dy=y-entry.origin.y;
    if(!dx && !dy)return entry;
    const shift=rect=>({...rect,x:rect.x+dx,y:rect.y+dy});
    const origin={...entry.origin,x,y,sheetPosition:shift(entry.origin.sheetPosition)};
    delete origin.beneath;
    if(origin.gridReserve)origin.gridReserve=shift(origin.gridReserve);
    const growth={...entry.growth};
    if(growth.sheets)growth.sheets=Object.fromEntries(Object.entries(growth.sheets).map(([id,row])=>{
      const next=shift(row);
      // Supports and unused space are local to the old neighbourhood.
      delete next.beneath;
      delete next.reserves;
      delete next.reserveOrigin;
      return [id,next];
    }));
    return {...entry,origin,growth};
  }
  function captureFoldedJournals(){
    return cards.flatMap(card=>{
      const entry=foldedSpreads.get(card);
      if(!entry || journals.has(card.id) || restoringJournals.has(card.id))return [];
      const point=placements.location(card.id)?.point;
      return [point ? foldedAt(entry,point[0],point[1]) : entry];
    });
  }
  function restoreFoldedJournals(items){
    for(const card of cards)foldedSpreads.delete(card);
    if(!Array.isArray(items))return;
    for(const item of items){
      if(item?.folded!==true || !Array.isArray(item.growth?.pages))continue;
      const card=cards.find(card=>card.id===item.id);
      const origin=item.origin;
      if(!card || ![origin?.x,origin?.y,origin?.sheetPosition?.x,origin?.sheetPosition?.y].every(Number.isFinite))continue;
      foldedSpreads.set(card,item);
    }
  }
  function paper(mode, article, gridPosition, fitFamily=false, openHabitat=false, frameArticle=false) {
    if (!selected || isJournalFolding(selected.id) || (mode === 'tree' && !byId.get(selected.id).taxonomy?.family)) return;
    framing.leave();
    const existing = mode === 'article' && journals.get(article.id);
    if (mode === 'article') {
      physics.stop(selected);
      if (throwFlight?.card === selected) stopThrow();
    }
    if (openPaper?.mode !== 'article') discardPaper(openPaper);
    const below = mode === 'article' && viewport.clientWidth <= 660 && viewport.clientWidth < viewport.clientHeight;
    const sheetPosition = findArticlePosition(article, mode, selected);
    const saved=mode==='article' && !existing && !gridPosition && foldedSpreads.get(selected);
    const restore=saved && (saved.growth.locale===locale.current().primary || article.id==="butterfly-pea" && saved.growth.pages?.some(p=>p.habitat)) ? foldedAt(saved,selected.x,selected.y) : undefined;
    const offset=restore && {x:selected.x-restore.origin.x,y:selected.y-restore.origin.y};
    const origin=restore ? {...restore.origin,x:selected.x,y:selected.y,gridReserve:undefined,
      sheetPosition:{x:restore.origin.sheetPosition.x+offset.x,y:restore.origin.sheetPosition.y+offset.y}} :
      {x:selected.x,y:selected.y,below,sheetPosition,gridPosition};
    const panel = existing || mountSheet(mode,article,origin,restore?.growth,frameArticle);
    if (!panel) {
      notice(t('book.noRoom'));
      if(compactGrid.enabled&&mode==='article')openings.flash('grid-root',[{x:selected.x-95,y:selected.y-152,width:190,height:304}]);
      return;
    }
    // Rebuild the spread while it is still off-scene. Rendering or saving
    // a partially restored family loses leaves on a quick reverse/reload.
    if(restore){
      panel.setInsertOpen?.(Boolean(restore.insertOpen),false);
      if(typeof restore.lowerOpen==='boolean')panel.setLowerOpen?.(restore.lowerOpen,false);
      panel.growth?.restore(restore.growth,offset);
    }
    // Expose the label of the requested owner without changing anyone's
    // location. A saved paper riding on the card must keep its support order.
    if(mode==='article' && !existing && !restore && !gridPosition && !selected.bookPull &&
       !panel.rootBeneath?.[selected.id] && !paperFootprints().some(sheet=>!supportsCard(sheet,selected)) &&
       cards.some(c=>!c.bookPull && c.z>selected.z && window.NomadTablePhysics.overlaps(selected,c))){
      selected.z=++highest;
      savePositions();
    }
    openPaper = Object.assign(panel, { mode, id: article.id, backToSalt: returnToSalt, frameArticle });
    if (mode === 'article') {
      restoringJournals.delete(article.id);
      journals.set(article.id, panel);
      window.NomadTablePapers.selectArticle(panel.element);
    }
    if (!existing) panel.setProgress(0);
    setView('paper');
    drawCards();
    hideZoomForPaper = mode === 'article' && viewport.clientWidth <= 660;
    syncZoomPanel();
    const framePaper = {...panel.bounds};
    const tabs = panel.growth?.tabDepth || 0;
    const edge = panel.growth?.firstEdgeBounds;
    if(tabs) framePaper.height += tabs;
    if (edge) {
      const right = Math.max(framePaper.x + framePaper.width,edge.x + edge.width);
      const bottom = Math.max(framePaper.y + framePaper.height,edge.y + edge.height);
      framePaper.x = Math.min(framePaper.x,edge.x);
      framePaper.y = Math.min(framePaper.y,edge.y);
      framePaper.width = right - framePaper.x;
      framePaper.height = bottom - framePaper.y;
    }
    const remembered = mode === 'article' && frameArticle && framing.enter('paper:'+article.id,framePaper);
    const feed=panel.layout().feed;
    const flyTime=feed && !existing ? window.NomadLeafMotion.duration(feed)*.76 : 270;
    // Reserve a reading area on first entry only. On a short phone
    // use the room above the heading, never zoom out to make it fit.
    function firstReadingPose(target) {
      if(!compact() || existing || restore || panel.origin.rootSize?.exact || gridPosition || tabs || mode!=='article' || !panel.element.readingHeight)return target;
      const {sheetBounds:sheet,elevation}=panel.layout();
      const f=articleFrame();
      const top=Math.max(f.y,($('#desk-trigger')?.getBoundingClientRect().bottom??0)+6);
      const frame={...f,y:top,height:f.height+f.y-top-10};
      const full={...sheet,height:panel.element.readingHeight+6,elevation};
      const reading=camera.reveal(full,[frame],target);
      return reading.zoom>=target.zoom-.0001?reading:target;
    }
    const flyToPaper = (target,duration,dip=false) =>
      camera.fly(firstReadingPose(framing.paperPose(panel,target)),duration,dip,undefined,restorePaperFrame);
    if(mode==='article' && !frameArticle){
      paperCorrection=undefined;
      if(!existing && !gridPosition && (restore || panel.origin.rootSize?.exact)){
        const {sheetBounds,elevation}=panel.layout();
        revealRememberedSheet({...sheetBounds,elevation},tabs);
      }else if(!existing && !restore && !gridPosition) {
        // A nearby heading can be visible while its line endings lie under the
        // ruler. Frame only today's print and tabs, keeping the current zoom.
        const {sheetBounds:sheet,elevation}=panel.layout();
        const pose=firstReadingPose(camera.pose);
        if(pose!==camera.pose)camera.fly(pose,motion.matches?0:270,false,undefined,()=>navigation.persist());
        else paperFocus({...sheet,height:sheet.height+tabs,elevation},8,()=>navigation.persist());
      }else revealLocalHeading(panel.layout().sheetBounds,true);
    }
    else if (remembered) flyToPaper(remembered,270);
    else if(!existing && !restore && !openHabitat && !fitFamily && mode==='article' && tabs>0 &&
            new URLSearchParams(location.search).get('tabs')==='1') {
      const sheet=panel.layout().sheetBounds;
      const frame=articleFrame();
      const inset=compact()?Math.max(0,($('#desk-trigger')?.getBoundingClientRect().bottom??0)+6-frame.y):0;
      const available={...frame,y:frame.y+inset,height:Math.max(100,frame.height-inset)};
      const target={...sheet,height:sheet.height+Math.max(tabs+12,98)};
      let pose=camera.fit(target,available,.95);
      if(compact() && viewport.clientHeight>viewport.clientWidth){
        const face=cardRest.face(selected,displayedPose(selected)).bounds;
        const x=Math.min(face.left,sheet.x),y=Math.min(face.top,sheet.y);
        const pair={x,y,width:Math.max(face.right,sheet.x+sheet.width)-x,
          height:Math.max(face.bottom,sheet.y+sheet.height+tabs+12)-y};
        const both=camera.fit(pair,available,.95);
        // On a very short phone keep the original legibility of a long article.
        if(both.zoom>=Math.min(.62,pose.zoom))pose=both;
      }
      flyToPaper(pose,flyTime);
    }
    else if(fitFamily && !existing && !restore) {
      // The explicit family link reserves a hand-width beside the source card.
      const frame=articleFrame(),pad=Math.min(64,frame.width*.16);
      flyToPaper(camera.fit(framePaper,{...frame,x:frame.x+pad+Math.min(60,Math.max(0,156-innerWidth*.3)),width:frame.width-2*pad},.82),flyTime);
    } else if (panel.element.hasAttribute('data-module-grid') && edge && compact()) {
      const frame=articleFrame();
      // Keep room to pull through the size thresholds on the initial phone view.
      const pullRoom=compactGrid.enabled ? 48 : Math.min(150,frame.width*.43);
      const readingFrame=compactGrid.enabled ? panel.layout().sheetBounds : framePaper;
      flyToPaper(camera.fit(readingFrame,{...frame,width:frame.width-pullRoom},.98),flyTime);
    } else if (panel.layout().foldout) {
      flyToPaper(camera.fit(framePaper,articleFrame(),compact() ? .9 : 1.05),310,true);
    } else if (mode === 'article') {
      flyToPaper(camera.fit(framePaper,articleFrame(),.9),flyTime);
    } else {
      paperFocus(mode === 'article' ? framePaper : { ...panel.entryBounds, height: Math.min(panel.entryBounds.height, compact() ? 285 : 320) });
    }
    if(mode==='article')foldedSpreads.delete(selected);
    animatePaper(panel, 1,openHabitat && !restore ? ()=>{
      if (journals.get(article.id)!==panel || openPaper!==panel || selected?.id!==article.id)return;
      const bounds=panel.growth?.openHabitat?.();
      if(bounds)fitHabitat(bounds,260,true);
    } : undefined);
    const heading = $('h2', panel.element);
    if (heading) {
      heading.tabIndex = -1;
      heading.focus({ preventScroll: true });
    }
    if (mode === 'article') navigation.persist();
    return panel;
  }

  // Keep personal poses together with their text, outside catalogue journals.
  const personalEditions=new WeakMap();
  window.addEventListener?.('pagehide',()=>{
    personalSession?.finishCarry?.(false);
    if(personalSession?.move)settlePersonalSpread(personalSession);
  });
  function savePersonalSpread(session,open=true){
    if(!session?.ready || session.finishCarry || !session.onLayout || (open && personalSession!==session))return;
    const layout=window.NomadPersonalReader.capture(session.row,session.panel,session.memory,open);
    if(layout && JSON.stringify(layout)!==JSON.stringify(session.row.layout))session.onLayout(layout);
  }

  function settlePersonalSpread(session){
    const move=session.move;
    if(!move)return;
    cancelAnimationFrame(move.frame);
    session.move=undefined;
    if(move.family.valid())move.family.paint(move.x,move.y,true,move.support);
    savePersonalSpread(session);
  }

  // The cover leads the entire family by a few frames. Always calculate
  // from a fixed origin so rapid reversals cannot accumulate position error.
  function movePersonalSpread(session,dx,dy){
    if(!session.ready || session.row.kind!=='card' || !Number.isFinite(dx) || !Number.isFinite(dy))return;
    const {panel}=session;
    if(!session.move || !session.move.family.valid()){
      if(session.move)cancelAnimationFrame(session.move.frame);
      const world=a08World(panel.id);
      const floor=Math.max(0,...paperFootprints(panel).map(rect=>rect.elevation??0));
      session.move={family:panel.familyTranslation(),x:0,y:0,shownX:0,shownY:0,
        support(rect,id,commit){
          if(!commit)return {elevation:Math.max(floor,rect.elevation)+9};
          // Test against other families only. A previous frame of our own
          // pile cannot support the next, or it ratchets upward as we drag.
          panel.measuringFamily=true;
          try{return world.rest(window.NomadA08.body(rect),id,true);}
          finally{delete panel.measuringFamily;}
        }};
    }
    const move=session.move;
    if(!move.family.allowed(move.x+dx,move.y+dy))return;
    move.x+=dx;move.y+=dy;
    if(move.frame)return;
    function step(now){
      if(personalSession!==session || !move.family.valid())return settlePersonalSpread(session);
      const blend=1-Math.exp(-Math.max(1,now-(move.time??now-16))/42);
      move.time=now;
      move.shownX+=(move.x-move.shownX)*blend;
      move.shownY+=(move.y-move.shownY)*blend;
      if(motion.matches || Math.hypot(move.shownX-move.x,move.shownY-move.y)<.2)return settlePersonalSpread(session);
      move.family.paint(move.shownX,move.shownY,false,move.support);
      move.frame=requestAnimationFrame(step);
    }
    move.frame=requestAnimationFrame(step);
  }

  function personalBox(row) {
    const radians=row.angle*Math.PI/180;
    const c=Math.abs(Math.cos(radians)),s=Math.abs(Math.sin(radians));
    const w=row.width??row.halfX*2,h=row.height??row.halfY*2;
    const width=w*c+h*s,height=w*s+h*c;
    return {x:row.x-width/2,y:row.y-height/2,width,height};
  }

  function beginPersonalCarry(session,row,initial,apply){
    if(!session?.ready || session.finishCarry || session.row!==row || row.kind!=='card')return;
    settlePersonalSpread(session);
    const {panel,memory}=session;
    if(panel.growth?.animating || panel.layout().progress<.999)return;

    const family=panel.familyTranslation();
    const prior=panel.growth?.position;
    const world=a08World(panel.id);
    let dx=0,dy=0,previewed=false,finished=false;
    const valid=()=>personalSession===session && family.valid();
    const support=(rect,id)=>{
      panel.measuringFamily=true;
      try{return world.rest(window.NomadA08.body(rect),id,true);}
      finally{delete panel.measuringFamily;}
    };
    function finish(accept){
      if(finished)return false;
      finished=true;
      accept=accept && previewed && valid() && (dx!==0 || dy!==0);
      delete panel.familyPreview;
      if(accept){
        family.paint(dx,dy,true,support);
        window.NomadPersonalReader.moveStored(row,dx,dy,memory);
      }else if(previewed){
        apply(initial,false);
        if(valid())family.paint(0,0,false);
      }
      session.finishCarry=null;
      if(accept)savePersonalSpread(session);
      return accept;
    }
    session.finishCarry=finish;
    return {
      move(point){
        if(finished || !valid())return false;
        const x=point.x-initial.x,y=point.y-initial.y;
        if(!Number.isFinite(x) || !Number.isFinite(y) || !family.allowed(x,y))return false;
        if(previewed && x===dx && y===dy)return true;
        dx=x;dy=y;previewed=true;
        panel.familyPreview={prior};
        apply(point,true);
        family.paint(dx,dy,false);
        return true;
      },
      finish,
    };
  }

  function personalFootprints() {
    return window.NomadPersonal.loads().map(personalBox);
  }

  function personalLanding(row,size,occupied) {
    const {width,height}=size;
    // With no cover, reading replaces the visible writing surface in situ.
    // The reserved space for later levels is not part of today's sheet.
    if(row.kind!=='card')return {x:row.x-width/2,y:row.y-(size.sheetHeight??height)/2};
    const box=personalBox(row);
    const leftTool=window.NomadPersonalCard.toolProjection;
    const coverTab=43;
    const at={x:box.x+box.width+width/2+leftTool+coverTab+12,y:box.y+height/2};
    const spot=window.NomadPersonal.freeSpot(at,width,height,occupied,[]);
    return {x:spot.x-width/2,y:spot.y-height/2};
  }

  function revealPersonalOwner(row) {
    if(row.inBook)return;
    camera.stop();
    const frame=articleFrame(),box=personalBox(row);
    const padded={x:box.x-14,y:box.y-14,width:box.width+28,height:box.height+28};
    const next=camera.reveal(padded,[frame]);
    if(next!==camera.pose)camera.fly(next,motion.matches?0:260);
  }

  function closePersonalReader(session,fold=false,keepView=false) {
    if(!session || personalSession!==session)return;
    session.finishCarry?.(false);
    settlePersonalSpread(session);
    personalSession=undefined;
    const panel=session.panel;
    if(panel) {
      openings.cancel('article:'+panel.id);
      panel.growth?.rememberLeaves?.();
      savePersonalSpread(session,false);
      panel.element.inert=true;
      if(fold){
        panel.element.dataset.paperFolding='';
        foldingPapers.add(panel);
        animatePaper(panel,0,session.onClose);
        if(!keepView)revealPersonalOwner(session.row);
        return;
      }else{
        discardPaper(panel);
        drawCards();
        if(!keepView)revealPersonalOwner(session.row);
      }
    }
    session.onClose?.();
  }

  async function showPersonalReader(session) {
    await Promise.all([loadGrowth(),document.fonts.ready]);
    if(personalSession!==session)return;
    const {row}=session;
    const language=locale.current().primary;
    // Old hosts without a persistence hook keep ephemeral dimensions. Their
    // uncovered sheet always replaces the writing surface at its current spot.
    const key=JSON.stringify([language,row.title,row.titles,row.body,row.levels,row.sections,row.kind,row.articleKind,row.layout]);
    let edition=personalEditions.get(row);
    if(edition?.key!==key){
      const next=window.NomadPersonalReader.prepare(row,language,growthModule);
      if(!next?.article?.id || byId.has(next.article.id))throw Error('Invalid personal article ID');
      edition={key,...next};
      personalEditions.set(row,edition);
    }
    const {article,memory}=edition;
    session.memory=memory;
    session.growthModule=edition.growthModule;
    session.sizes={
      get:(_,section)=>{
        const saved=memory.readingSize(section);
        if(!saved)return;
        if(!row.layout && row.kind!=='card' && section==='root')return {w:saved.w,h:saved.h};
        const level=row.layout?.sheets.find(sheet=>sheet.section===section)?.level;
        return level===undefined?saved:{...saved,level};
      },
      put:(_,section,lang,size,rect)=>memory.rememberSize(section,size,rect),
    };
    for(const previous of foldingPapers)if(previous.id===article.id)discardPaper(previous);
    const origin={x:row.x,y:row.y,below:false};
    const panel=session.panel=mountSheet('article',article,origin,undefined,false,session);
    if(!panel || (row.sections?.length && !panel.growth))throw Error('Personal article unavailable');
    panel.element.dataset.personalReader=row.id;
    panel.setProgress(1);
    window.NomadPersonalReader.restore(row,panel.growth);
    session.ready=true;
    savePersonalSpread(session);
    if(session.restore){drawCards();return;}
    window.NomadTablePapers.selectArticle(panel.element);
    // Family selection alone does not expose the physical row on its owner.
    window.dispatchEvent(new CustomEvent('nomad:topics-grab',{detail:panel.element}));
    framing.leave();
    drawCards();
    focusReadingSheet(panel);
  }
  function focusReadingSheet(panel){
    const {sheetBounds,elevation}=panel.layout();
    const tabs=panel.growth?.tabDepth||0;
    const frame=articleFrame();
    const projection=personalSession?.onEdit?window.NomadPersonalCard.toolProjection:0;
    const box={...sheetBounds,x:sheetBounds.x-projection,width:sheetBounds.width+projection,height:sheetBounds.height+tabs};
    const inset={x:frame.x+16,y:frame.y+18,width:Math.max(100,frame.width-32),height:Math.max(100,frame.height-40)};
    camera.fly(camera.fit(box,inset,1.25,undefined,elevation),motion.matches?0:260);
  }

  function pencilAt(session,event){
    if(session.pencilSection===undefined)return false;
    const hit=tableRenderer?.pickReadingTool(event.clientX,event.clientY);
    return hit?.hit.object.userData.readingOwner===session.row.id &&
      hit.hit.object.userData.readingSection===session.pencilSection;
  }
  function bindPencilInput(){
    let tap;
    function sectionAt(session,event,element){
      if(!viewport.contains(element)||element.closest('dialog,.glass-panel,#table-toolbox,#table-tabs'))return;
      return tableRenderer?.pickPersonalSheet(event.clientX,event.clientY,session.row.id);
    }
    window.addEventListener('pointerdown',event=>{
      if(!event.isPrimary){
        if(tap)tap.moved=true;
        return;
      }
      const session=personalSession;
      if(event.button!==0||event.altKey||!session?.ready||!session.onEdit)return;
      const target=event.target;
      const tool=viewport.contains(target)&&!target.closest?.('dialog,.glass-panel,#table-toolbox,#table-tabs')&&
        pencilAt(session,event);
      tap={session,id:event.pointerId,x:event.clientX,y:event.clientY,tool,
        section:tool?session.pencilSection:sectionAt(session,event,target),moved:false};
      if(tool){
        event.preventDefault();
        event.stopImmediatePropagation();
        viewport.setPointerCapture(event.pointerId);
      }
    },true);
    window.addEventListener('pointermove',event=>{
      if(tap?.id!==event.pointerId)return;
      if(tap.tool)event.stopImmediatePropagation();
      if(Math.hypot(event.clientX-tap.x,event.clientY-tap.y)>=6)tap.moved=true;
    },true);
    for(const type of ['pointerup','pointercancel','lostpointercapture'])window.addEventListener(type,event=>{
      if(tap?.id!==event.pointerId)return;
      const {session,moved,x,y,tool,section}=tap;
      tap=undefined;
      if(tool)event.stopImmediatePropagation();
      if(type!=='pointerup'||moved||Math.hypot(event.clientX-x,event.clientY-y)>=6||session!==personalSession)return;
      if(tool){
        if(section===session.pencilSection&&pencilAt(session,event))session.onEdit(section);
        return;
      }
      const hit=sectionAt(session,event,document.elementFromPoint(event.clientX,event.clientY));
      if(hit!==section||hit===session.pencilSection)return;
      session.pencilSection=hit;
      if(hit!==undefined)session.onSelect?.();
      syncPaper();
    },true);
  }

  const personalReader={
    bindPencilInput,
    beginCarry(row,initial,apply){return beginPersonalCarry(personalSession,row,initial,apply);},
    selectOwner(id){
      if(!this.isOpen(id)||!personalSession.ready)return;
      window.NomadTablePapers.selectArticle(personalSession.panel.element);
    },
    titleLines(id){
      if(!this.isOpen(id))return;
      const panel=personalSession.panel?.element;
      const surface=panel?.querySelector('.table-paper-surface');
      const heading=surface?.querySelector('[data-paper-heading]');
      const text=heading?.firstChild;
      if(text?.nodeType!==Node.TEXT_NODE||heading.childNodes.length!==1)return;
      const title=text.textContent;
      const range=document.createRange();
      const breaks=[];
      let offset=0,lineStart=0;
      for(const character of title){
        const end=offset+character.length;
        range.setStart(text,lineStart);
        range.setEnd(text,end);
        if(offset>lineStart&&range.getClientRects().length>1){
          breaks.push(offset);
          lineStart=offset;
        }
        offset=end;
      }
      const width=personalSession.row.layout?.sheets.find(sheet=>sheet.section==='root')?.w??surface.offsetWidth;
      // Mirror the local line boxes used by the reading surface's ink texture.
      function localBox(el){
        let left=0,top=0;
        for(let p=el;p&&p!==surface&&surface.contains(p);p=p.offsetParent){
          left+=p.offsetLeft;
          top+=p.offsetTop;
        }
        return {left,top};
      }
      function ink(selector){
        const el=surface.querySelector(selector);
        if(!el?.offsetHeight)return;
        const style=getComputedStyle(el);
        const {left,top}=localBox(el);
        const paddingLeft=parseFloat(style.paddingLeft)||0;
        const size=parseFloat(style.fontSize);
        const leading=parseFloat(style.lineHeight)||size*1.2;
        return {left:left+paddingLeft,top:top+(parseFloat(style.paddingTop)||0),leading,
          width:el.clientWidth-paddingLeft-(parseFloat(style.paddingRight)||0),
          font:style.fontWeight+' '+style.fontSize+' '+style.fontFamily,spacing:style.letterSpacing==='normal'?'0px':style.letterSpacing,
          color:style.color,text:style.textTransform==='uppercase'?el.textContent.toUpperCase():el.textContent};
      }
      const rule=heading.closest('.reader-heading');
      const ruleStyle=getComputedStyle(rule);
      const border=parseFloat(ruleStyle.borderBottomWidth);
      return {title,breaks,width,ink:{title:ink('[data-paper-heading]'),body:ink('.reader-summary'),
        category:ink('.reader-category'),level:ink('.habitat-level'),
        rule:border?{...localBox(rule),width:rule.offsetWidth,height:border,
          bottom:rule.offsetHeight-border,color:ruleStyle.borderBottomColor}:null}};
    },
    focus(id){if(this.isOpen(id)&&personalSession.panel)focusReadingSheet(personalSession.panel);},
    isOpen:id=>!!personalSession && personalSession.row.id===id,
    close(id,{keepView=false}={}){if(this.isOpen(id))closePersonalReader(personalSession,false,keepView);},
    moved(row,dx,dy){
      const session=this.isOpen(row.id)?personalSession:undefined;
      window.NomadPersonalReader.moveStored(row,dx,dy,session?.memory);
      if(session)movePersonalSpread(session,dx,dy);
    },
    open(row,{onClose,onLayout,onSelect,onEdit,pencilSection,restore=false}={}) {
      if(!row || row.inBook || !window.NomadPersonalReader || location.protocol==='file:')return false;
      closePersonalReader(personalSession);
      const session=personalSession={row,onClose,onLayout,onSelect,onEdit,pencilSection,restore};
      showPersonalReader(session).catch(error=>{
        if(personalSession!==session)return;
        closePersonalReader(session);
        console.warn('Personal article could not be opened',error);
        notice(t('reader.unavailable'));
      });
      return true;
    },
  };
  personalReader.bindPencilInput();
  const paperSizes=window.NomadDeskFile.readingSizes();
  function captureScene() {
    const flightTarget = stationFlight?.destination === view ? stationFlight.target : undefined;
    const result={pose: {...(camera.terrainReturnPose || flightTarget || camera.pose)}, view, flatView:cameraControls.flatView,
      hideZoomForMap, hideZoomForPaper, mappedArticle, selected: selected?.id, active: openPaper?.id ?? (restoringJournals.has(restoringActive) ? restoringActive : undefined),
      bookActive:collectionBook.active, bookSelection:collectionBook.selectedSlot,
      paperSizes:paperSizes.list(),
      journals: [...journals.values()].filter(panel => !panel.element.hidden)
        .map(panel => ({id: panel.id, origin: panel.origin, backToSalt: panel.backToSalt,
          insertOpen:panel.insertOpen, lowerOpen:panel.lowerOpen, growth:panel.familyPreview ? panel.familyPreview.prior : panel.growth?.position}))
        .concat([...restoringJournals.values()],captureFoldedJournals())};
    // This visit borrows the camera, never the cards or the live journal layout.
    if(kinshipTrip){
      const home=kinshipTrip.home;
      for(const key of ['pose','view','flatView','hideZoomForMap','hideZoomForPaper','mappedArticle','selected','active','bookActive','bookSelection'])result[key]=home[key];
    }
    return result;
  }

  function showRouteScene(route, saved, initial = false, preserveBookPose = false, historyTraversal = false) {
    if(kinshipTrip)clearKinship();
    if(initial)paperSizes.load(saved?.paperSizes??workspace?.resume?.paperSizes,byId);
    if (initial) restoreFoldedJournals(saved?.journals ?? workspace?.resume?.journals);
    return window.showDeskRouteScene({
      framing, byId, persistence, placements, minZoom, maxZoom, cards, restoringJournals,
      map, cameraControls, setCameraMode, camera, journals, t, contactsDemo, packageLabel,
      introDeck:experiment ? undefined : deskDeckHome,
      select, getCard, setView, restorePaperFrame, compact, openCollectionBook, activateBook,
      releaseBookFocus, loadGrowth, mountSheet, drawCards, flight, openSalt, prepareMapTravel,
      updateDock, freeElementPosition, notice, addCard, announceStatus, goToCard, requestPaper,
      syncZoomPanel: () => syncZoomPanel(),
      // Navigation is registered before book binding. Async sheet loads also need live desk state.
      desk: {
        get mapTransferIntent() { return mapTransferIntent; },
        set mapTransferIntent(value) { mapTransferIntent = value; },
        set restoringActive(value) { restoringActive = value; },
        get mappedArticle() { return mappedArticle; },
        set mappedArticle(value) { mappedArticle = value; },
        set hideZoomForPaper(value) { hideZoomForPaper = value; },
        set hideZoomForMap(value) { hideZoomForMap = value; },
        set hideZoomForBook(value) { hideZoomForBook = value; },
        get openPaper() { return openPaper; },
        set openPaper(value) { openPaper = value; },
        get selected() { return selected; },
        get view() { return view; },
        get salt() { return salt; },
        get highest() { return highest; },
        get binding() { return binding; },
        get collectionBook() { return collectionBook; },
      },
    }, route, saved, initial, preserveBookPose, historyTraversal);
  }

  function foldPaper(focusCard, panel = openPaper, onEnd) {
    pendingArticle = undefined;
    if (!panel || foldingPapers.has(panel)) return;
    if (panel.mode === 'article' && journalTug?.card.id===panel.id) {
      releaseJournalTug(journalTug.gesture,false);
      journalTug=undefined;
    }
    if (panel.mode === 'article') {
      const lang=locale.current().primary;
      // The fold animation may already be displaying the minimum. The origin
      // and the module records still describe the last committed dimensions.
      const root=panel.committedRoot;
      if(root)paperSizes.put(panel.id,'root',lang,{w:root.width,h:root.height},root);
      panel.growth?.rememberLeaves?.();
      journals.delete(panel.id);
      workspace?.closedJournal(panel.id,captureFoldedJournals().find(item=>item.id===panel.id),paperSizes.list());
      markRead(panel.id);
    }
    const wasActive = panel === openPaper;
    if (wasActive) { framing.leave(); openPaper = undefined; }
    if (wasActive && hideZoomForPaper) {
      hideZoomForPaper = false;
      syncZoomPanel();
    }
    panel.element.inert = true;
    panel.element.dataset.paperFolding = '';
    foldingPapers.add(panel);
    drawCards();
    updateDock();
    if (wasActive && view === 'paper') setView('free');
    if (focusCard) nodes.get(panel.id)?.focus({ preventScroll: true });
    if (panel.mode === 'article') navigation.persist({closedArticle:panel.id});
    const closeRoot=()=>animatePaper(panel, 0, () => {
      onEnd?.();
      updateDock();
      if (panel.mode === 'article') navigation.persist({closedArticle:panel.id});
    });
    // A card owns the whole spread. Only an individual corner is allowed
    // to remove a branch, the journal closes every sheet on the same clock.
    closeRoot();
  }

  function closeStudyPaper(panel = paperFor(selected?.id) || openPaper, fromSwipe = false) {
    const back = panel?.backToSalt && panel === openPaper && view === 'paper';
    const reveal = !fromSwipe && !back && panel && panel === openPaper &&
      panel.mode === 'article' && compact() && panel.id === selected?.id;
    foldPaper(!back && !fromSwipe, panel, () => {
      if (back) openSalt();
      // A portrait view may show only the sheet. After an explicit close,
      // pan just enough to see its owner above the dock, at the current zoom.
      else if (reveal && !openPaper && selected?.id === panel.id && view === 'free') {
        const pose = displayedPose(selected);
        const {left,top,right,bottom} = cardRest.face(selected,pose).bounds;
        paperFocus({x:left,y:top,width:right-left,height:bottom-top,elevation:pose.elevation},
          12,()=>navigation.persist({closedArticle:panel.id}));
      }
    });
  }

  function stackAt(point) {
    const hits=[];
    for(const card of cards){
      if(card.bookPull || !nodes.has(card.id))continue;
      const pose=displayedPose(card);
      const face=cardRest.face(card,pose);
      const corners=face.points.map(p=>camera.toScreen(p,face.heightAt(p)));
      let sign=0;
      if(!corners.every((a,i)=>{
        const b=corners[(i+1)%corners.length];
        const side=Math.sign((b.x-a.x)*(point.y-a.y)-(b.y-a.y)*(point.x-a.x));
        if(!sign)sign=side;
        return !side || side===sign;
      }))continue;
      hits.push({card,z:face.heightAt(camera.toWorld(point,pose.elevation))});
    }
    return hits.sort((a,b)=>b.z-a.z || b.card.z-a.card.z).map(hit=>hit.card);
  }

  function showStack(point,change=0,fresh=false) {
    // A touch chooses the visible face. Only explicit wheel steps dig deeper.
    const ids=(fresh && tableRenderer?.inspectionHits?.(point,id=>nodes.has(id))) || stackAt(point).map(card=>card.id);
    if(!ids.length){clearStack();return false;}
    const previous=fresh ? -1 : ids.indexOf(stack?.current);
    const index=(Math.max(0,previous)+change+ids.length)%ids.length;
    stack={ids,index,current:ids[index],x:point.x,y:point.y};
    return positionInspection(point);
  }

  function positionInspection(point){
    stack.x=point.x;
    stack.y=point.y;
    if(tableRenderer)tableRenderer.inspectCard?.(stack);
    else {
      const inspector=$('#stack-inspector');
      inspector.hidden=false;
      inspector.textContent=displayTitle(byId.get(stack.current));
      inspector.style.left=clamp(point.x+18,10,viewport.clientWidth-214)+'px';
      inspector.style.top=clamp(point.y+16,8,viewport.clientHeight-78)+'px';
    }
    return true;
  }

  function clearStack(){
    if(!stack)return;
    stack=undefined;
    $('#stack-inspector').hidden=true;
    tableRenderer?.inspectCard?.(null);
  }

  viewport.addEventListener('pointerleave',()=>{if(!peekFinger)clearStack();});

  let stackHold, peekFinger;
  // A new primary touch means there are no other live touch contacts.
  window.addEventListener('pointerdown',event=>{
    if(event.pointerType==='touch' && event.isPrimary &&
       (primaryTouch || nativePaperPointer || cameraFingers.size || stackHold || cardSweep || pointers.size))
      interruptDeskInput();
  },true);
  // Safari emits GestureEvents independently of the captured PointerEvents.
  // Consume the whole gesture, even if the modifier finger lifts first.
  let stackGesture=false;
  for(const type of ['gesturestart','gesturechange','gestureend','touchstart','touchmove','wheel']){
    window.addEventListener(type,e=>{
      if(type==='wheel' && !e.ctrlKey)return;
      const native=type.startsWith('gesture');
      const held=!!(stackHold || cardSweep);
      if(type==='gesturestart')stackGesture=held;
      const block=held || (native && stackGesture);
      if(type==='gestureend')stackGesture=false;
      if(!block)return;
      if(e.cancelable)e.preventDefault();
      e.stopImmediatePropagation();
    },{capture:true,passive:false});
  }
  function sweepTouchHeld(){return stackHold?.mode==='gather';}
  function stopStackHold(){
    if(stackHold)stackHold.button.setAttribute('aria-pressed','false');
    if(stackHold?.mode==='peek')clearStack();
    stackHold=peekFinger=undefined;
  }
  for(const button of document.querySelectorAll('[data-stack-hold]')){
    const mode=button.dataset.stackHold;
    const names={en:['Look through cards','Gather cards'],id:['Lihat kartu','Kumpulkan kartu'],es:['Ver las cartas','Recoger cartas']};
    button.setAttribute('aria-label',names[locale.current().primary]?.[mode==='peek'?0:1] ?? button.getAttribute('aria-label'));
    button.addEventListener('pointerdown',e=>{
      e.preventDefault();e.stopPropagation();
      if(stackHold || gesture || cardSweep)return;
      camera.stop();
      stackHold={mode,button,id:e.pointerId};
      button.setPointerCapture(e.pointerId);
      button.setAttribute('aria-pressed','true');
    });
    button.addEventListener('contextmenu',e=>e.preventDefault());
  }
  for(const name of ['pointerdown','pointermove','pointerup','pointercancel','lostpointercapture']){
    window.addEventListener(name,e=>{
      if(!stackHold)return;
      if(e.pointerId===stackHold.id){
        if(name!=='pointermove' && name!=='pointerdown')stopStackHold();
        return;
      }
      if(stackHold.mode!=='peek' || e.pointerType!=='touch')return;
      if(name==='pointerdown' && peekFinger===undefined && viewport.contains(e.target)){
        peekFinger=e.pointerId;
        viewport.setPointerCapture(e.pointerId);
      }
      if(e.pointerId!==peekFinger){
        if(name==='pointerdown' && viewport.contains(e.target))e.stopImmediatePropagation();
        return;
      }
      if(name==='lostpointercapture' && e.target!==viewport)return;
      e.preventDefault();e.stopImmediatePropagation();
      if(name==='pointerdown')showStack(scenePoint(e),0,true);
      else if(name==='pointermove'){
        if(stack)positionInspection(scenePoint(e));
        else showStack(scenePoint(e),0,true);
      }
      else peekFinger=undefined;
    },true);
  }

  function scenePoint(event) { return { x: event.clientX, y: event.clientY }; }

  // Keyboard focus may scroll the clipped DOM scene independently of the shared camera.
  viewport.addEventListener('scroll', () => {
    if (viewport.scrollLeft || viewport.scrollTop) viewport.scrollTo(0,0);
  }, {passive:true});

  function timedInput(handle) {
    return event=>{
      const meter=window.NomadSceneFPS;
      if (!meter) return handle(event);
      const began=performance.now(), mode=gesture?.mode;
      try { return handle(event); }
      finally {
        meter.journal.input(event,gesture?.mode||mode,began,viewport.dataset.view,camera.pose?.zoom??0);
      }
    };
  }
  function navigationHeight(target) {
    return Number(target.closest('[data-card]')?.dataset.elevation)
      || parseFloat(target.closest('.table-paper')?.style.getPropertyValue('--paper-elevation')) || 0;
  }
  function touchHeight(point) {
    const surfaces=tableSurfaces(paperFootprints()).map(rect=>({rect}));
    const z=window.NomadWorldSupport.pick(point,camera,surfaces).z;
    const hit=document.elementFromPoint(point.x,point.y);
    return Math.max(z,hit ? navigationHeight(hit) : 0);
  }
  // Terrain and hand-held tools can own the first pointer without putting
  // it into the desk map. Retain the contact for the second-finger handoff.
  let primaryTouch;
  window.addEventListener('pointerdown',e=>{
    if (gesture?.drag?.committed && pointers.has(gesture.id) && viewport.contains(e.target)) {
      e.preventDefault();
      e.stopImmediatePropagation();
      viewport.setPointerCapture(e.pointerId);
      return;
    }
    if (e.pointerType==='touch' && e.isPrimary)
      primaryTouch=viewport.contains(e.target)?{id:e.pointerId,point:scenePoint(e)}:undefined;
    else if(e.pointerType==='touch' && viewport.contains(e.target)){
      const grip=window.NomadSheetTouch?.joining(e);
      if(grip)primaryTouch=grip;
    }
  },true);
  window.addEventListener('pointermove',e=>{
    if (primaryTouch?.id===e.pointerId) primaryTouch.point=scenePoint(e);
  },true);
  for (const name of ['pointercancel','pointerup']) window.addEventListener(name,e=>{
    if (primaryTouch?.id===e.pointerId) {
      stopHeldCamera(name==='pointerup');
      primaryTouch=undefined;
    }
  },true);

  // Once the card has actually moved, the other hand can operate the camera.
  // Keep those contacts out of the desk map: lifting them must not drop the
  // card, and lifting the card first must not turn them into a new pan.
  const cameraFingers = new Map();
  function heldTouch() {
    return primaryTouch && gesture?.id===primaryTouch.id &&
      (gesture.mode==='card' && !gesture.stationaryHold || gesture.mode==='journal-path');
  }
  function gripHeight() {
    return gesture.mode==='card' ? gesture.elevation : journalTug?.elevation ?? 0;
  }
  function consumeCameraFinger(event) {
    if (event.cancelable) event.preventDefault();
    event.stopImmediatePropagation();
  }
  function paintHeldCamera(current) {
    if (!heldTouch() || current!==gesture || !current.heldCamera || cameraFingers.size!==2) return;
    const base=current.heldCamera;
    base.frame=0;
    // Re-anchor each sample: the first finger may move during a pinch.
    // Only a real drag changes the world position of the grab point.
    base.center=current.point;
    const anchorZ=gripHeight();
    base.anchor={...camera.toWorld(base.center,anchorZ),anchorZ};
    updateTouchCamera(base,touchPair(cameraFingers),tableRenderer?.invalidate);
  }
  function stopHeldCamera(flush) {
    const base=gesture?.heldCamera;
    if (!base) return;
    if (base.frame) {
      cancelAnimationFrame(base.frame);
      if (flush) paintHeldCamera(gesture);
    }
    gesture.heldCamera=undefined;
  }
  window.addEventListener('pointerdown',event=>{
    if (event.pointerType!=='touch' || event.isPrimary || !heldTouch() || !viewport.contains(event.target)) return;
    consumeCameraFinger(event);
    if (cameraFingers.size>=2) return;
    viewport.setPointerCapture(event.pointerId);
    cameraFingers.set(event.pointerId,scenePoint(event));
    if (cameraFingers.size===2) {
      camera.stop();
      gesture.heldCamera=beginTouchCamera(event.pointerId,gesture.point,gripHeight(),cameraFingers);
    }
  },true);
  window.addEventListener('pointermove',event=>{
    if (!cameraFingers.has(event.pointerId)) return;
    consumeCameraFinger(event);
    cameraFingers.set(event.pointerId,scenePoint(event));
    const current=gesture;
    if (current?.heldCamera && !current.heldCamera.frame)
      current.heldCamera.frame=requestAnimationFrame(()=>paintHeldCamera(current));
  },true);
  for (const name of ['pointerup','pointercancel','lostpointercapture']) window.addEventListener(name,event=>{
    if (name==='lostpointercapture' && event.target!==viewport) return;
    if (!cameraFingers.has(event.pointerId)) return;
    consumeCameraFinger(event);
    stopHeldCamera(name==='pointerup');
    cameraFingers.delete(event.pointerId);
  },true);
  viewport.addEventListener('touchstart',e=>{
    if (heldTouch() && e.touches.length>1 && e.cancelable) e.preventDefault();
  },{capture:true,passive:false});

  function cancelHeldCard() {
    if (gesture?.mode!=='journal-path' && gesture?.mode!=='card') return;
    const id=gesture.id;
    endMove();
    gesture=undefined;
    pointers.delete(id);
    if (viewport.hasPointerCapture(id)) viewport.releasePointerCapture(id);
    drawCards();
  }
  window.addEventListener('keydown',event=>{
    if (event.key!=='Escape' || !(gesture?.mode==='journal-path' ||
      gesture?.mode==='card' && gesture.journalCard)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    cancelHeldCard();
  },true);
  // WebKit can suspend the page without pointerup, pointercancel or capture loss.
  // Cancel the gesture as a unit: ending fingers one by one starts a new pan.
  function interruptDeskInput() {
    const ids=new Set([...pointers.keys(),...cameraFingers.keys(),peekFinger,primaryTouch?.id,nativePaperPointer?.id]);
    const hold=stackHold;
    const redraw=gesture?.stationaryHold;
    if(gesture?.frame)cancelAnimationFrame(gesture.frame);
    stopHeldCamera(false);
    if(gesture)endMove();
    gesture=primaryTouch=nativePaperPointer=handledPointer=recoveredPeriodicTap=undefined;
    recoverPeriodicTap=false;
    pointers.clear();
    cameraFingers.clear();
    if(edgeFrame)cancelAnimationFrame(edgeFrame);
    edgeFrame=0;
    viewport.classList.remove('is-panning');
    finishCardSweep(undefined,performance.now(),false);
    sweepClick=undefined;
    stopStackHold();
    stackGesture=false;
    clearStack();
    if(hold?.button.hasPointerCapture(hold.id))hold.button.releasePointerCapture(hold.id);
    for(const id of ids)if(id!=null && viewport.hasPointerCapture(id))viewport.releasePointerCapture(id);
    if(redraw)drawCards();
  }
  window.addEventListener('blur',interruptDeskInput);
  window.addEventListener('pagehide',interruptDeskInput,true);
  window.addEventListener('pageshow',event=>{if(event.persisted)interruptDeskInput();});
  document.addEventListener('visibilitychange',interruptDeskInput);

  viewport.addEventListener('wheel', timedInput(event => {
    if (!event.ctrlKey && !event.shiftKey && scrollableSheet(event.target)) return;
    event.preventDefault();
    pointer = scenePoint(event);
    if (event.shiftKey && showStack(pointer, (event.deltaY || event.deltaX) >= 0 ? 1 : -1)) return;
    clearStack();
    cameraControls.navigate(event, pointer, navigationHeight(event.target), tableRenderer?.invalidate);
  }), { passive: false });

  for (const type of ['gesturestart','gesturechange','gestureend']) {
    viewport.addEventListener(type, timedInput(event => {
      // Touchscreen pinch already belongs to the two tracked pointers.
      if (pointers.size || primaryTouch || nativePaperPointer) { event.preventDefault(); return; }
      event.preventDefault();
      const center = Number.isFinite(event.clientX) && Number.isFinite(event.clientY) && (event.clientX || event.clientY)
        ? scenePoint(event) : pointer ?? {x:viewport.clientWidth / 2, y:viewport.clientHeight / 2};
      clearStack();
      cameraControls.navigate(event, center, navigationHeight(event.target), tableRenderer?.invalidate);
    }), {passive:false});
  }

  function scrollableSheet(target) {
    const reading = target.closest('.sheet-reading');
    return reading && reading.scrollHeight > reading.clientHeight;
  }

  function faceOffset(card, point) {
    return surfacePoint({ x: 0, y: 0, elevation: 0, angle: card.angle, tiltX: card.tiltX, tiltY: card.tiltY }, point);
  }

  function findGrip(card, point, height) {
    const side = faceOffset(card, { x: 1, y: 0 });
    const length = faceOffset(card, { x: 0, y: 1 });
    const normal = faceOffset(card, { x: 0, y: 0, z: 1 });
    const atTop = camera.toWorld(point, height);
    const above = camera.toWorld(point, height + 1);
    const deltaX = above.x - atTop.x, deltaY = above.y - atTop.y;
    const dz = -((atTop.x - card.x) * normal.x + (atTop.y - card.y) * normal.y)
      / (deltaX * normal.x + deltaY * normal.y + normal.z);
    const x = atTop.x + dz * deltaX - card.x, y = atTop.y + dz * deltaY - card.y;
    return { x: clamp(x * side.x + y * side.y + dz * side.z, -95, 95),
      y: clamp(x * length.x + y * length.y + dz * length.z, -152, 152) };
  }

  function cardOverLeaf(element,point) {
    const paper=element.closest('.world-growth-page[data-a08]');
    if (!paper) return;
    const z=Number.parseFloat(paper.style.getPropertyValue('--paper-elevation'));
    let front, height=z+.2;
    for (const {card,surface,top} of inkCards) {
      if (top<=height) continue;
      const polygon=surface.points.map(vertex=>camera.toScreen(vertex,surface.heightAt(vertex)));
      const edges=polygon.map((a,i)=>{const b=polygon[(i+1)%polygon.length];return (b.x-a.x)*(point.y-a.y)-(b.y-a.y)*(point.x-a.x);});
      if (edges.every(side=>side>=0) || edges.every(side=>side<=0)) { front=nodes.get(card.id); height=top; }
    }
    return front;
  }

  // Own secondary drags before paper controls and edit handles consume the
  // event. Chording a secondary button during a left drag is not pointerdown.
  const startSecondaryDrag = timedInput(event => {
    event.preventDefault();
    event.stopImmediatePropagation();
    viewport.dataset.focusInput = 'pointer';
    const point = scenePoint(event);
    pointers.set(event.pointerId, point);
    viewport.setPointerCapture(event.pointerId);
    camera.stop();
    const aboveUI=event.target.closest('.glass-panel,.terrain-editor,button,input,textarea,a,[contenteditable],[data-board-interactive]');
    const turn=!event.shiftKey && !event.altKey && (!aboveUI || aboveUI.matches('.world-object-contour'))
      && objectTools.beginSecondary(point);
    if (turn) gesture={id:event.pointerId,...turn};
    else {
      gesture = beginOrbit(event.pointerId, point, false, navigationHeight(event.target));
      gesture.mode = cameraControls.dragMode(event);
    }
    clearStack();
  });
  window.addEventListener('pointerdown', event => {
    if (event.button !== 2 || event.pointerType !== 'mouse' || pointers.size) return;
    if (plantMode) {
      // Wait for the native secondary-click event, which occurs on different
      // sides of pointerup on Windows and macOS. Never begin an orbit here.
      if (viewport.contains(event.target)) event.stopImmediatePropagation();
      return;
    }
    if (viewport.contains(event.target) || event.target.closest('.glass-panel, .terrain-editor')) startSecondaryDrag(event);
  }, {capture:true});
  window.addEventListener('contextmenu', event => {
    if (plantMode) {
      if (event.button!==2 || event.pointerType==='touch' || !viewport.contains(event.target) ||
          event.target.closest('.glass-panel, .terrain-editor, dialog, [data-panel-toggle]')) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      if (!pointers.size && !gesture) secondaryPlanting(scenePoint(event));
      return;
    }
    if (['orbit','mouse-pan','mouse-roll','object-held','object-placement'].includes(gesture?.mode)) event.preventDefault();
  }, {capture:true});

  function pencilLinkAt(event,point){
    if(plantMode||camera.terrainSurface||event.button!==0||event.altKey||event.shiftKey||
      event.target.closest('dialog,.glass-panel,#table-toolbox,.terrain-editor'))return;
    return tableRenderer?.pickPaperLink(point);
  }
  function movePencilLink(gesture,point,save=false){
    const {link,start,origin}=gesture;
    if(!gesture.moved && Math.hypot(point.x-start.x,point.y-start.y)<4)return;
    gesture.moved=true;
    const axis=link.axis;
    const delta=camera.toWorld(point,link.elevation)[axis]-origin;
    if(!Number.isFinite(delta))return;
    const bend={offset:0,...link.bend,axis:link.route};
    if(link.field==='offset')bend.offset+=delta;
    else bend[link.field]=Math.max(-.82,Math.min(.82,(bend[link.field]||0)+delta/link.radius));
    tableRenderer?.setPaperLinkBend(link.id,bend,save);
  }
  viewport.addEventListener('dblclick',event=>{
    if(gesture||pointers.size)return;
    const link=pencilLinkAt(event,scenePoint(event));
    if(!link?.bend)return;
    event.preventDefault();
    tableRenderer?.setPaperLinkBend(link.id,null,true);
  });

  viewport.addEventListener('pointerdown', timedInput(event => {
    if ((event.button < 0 || event.button > 2) || pointers.size >= 2) return;
    // Terrain brushes capture valid hits. Empty space must not start a
    // primary mouse pan while the terrain editor owns the table.
    if (camera.terrainSurface && event.pointerType === 'mouse' && event.button === 0 && !event.altKey) return;
    const point = scenePoint(event);
    const extendedGrip = compactGrid.enabled && event.target.closest('#table-tabs [data-tab="article"]');
    const bounds = extendedGrip?.getBoundingClientRect();
    const outsideGrip = bounds && (event.clientX<bounds.left || event.clientX>bounds.right ||
      event.clientY<bounds.top || event.clientY>bounds.bottom);
    const cardUnderGrip = outsideGrip && document.elementsFromPoint(event.clientX,event.clientY)
      .map(element=>element.closest('.board-card[data-card]')).find(card=>card&&card.dataset.card!==selected?.id);
    const foldButton = event.button === 0 ? event.target.closest('[data-scene-fold]') : null;
    const coveredClasp = foldButton?.dataset.sceneFold === 'book' && !sceneFoldHandles.hitAt(foldButton,point);
    const cardOverClasp = coveredClasp && document.elementsFromPoint(event.clientX,event.clientY)
      .map(element=>element.closest('.board-card[data-card]')).find(Boolean);
    const coveringCard = window.NomadCollectionBookTabs.coveringCardAt(event) ?? cardOverLeaf(event.target,point) ??
      (cardUnderGrip || cardOverClasp || undefined);
    const node = coveringCard ?? event.target.closest('[data-card]');
    const touch = event.pointerType === 'touch';
    recoveredPeriodicTap = undefined;
    const bookButton = coveringCard ? null : event.target.closest('[data-collection-cover]') ??
      (touch ? event.target.closest('[data-collection-slot]') : null);
    const foldHandle = !coveredClasp && foldButton;
    const objectHandle = event.button === 0 && event.target.closest('.world-object-contour');
    const growthStep = !coveringCard && event.button === 0 && event.target.closest('[data-growth-step]:not([hidden])');
    if (touch) document.documentElement.dataset.touchInput = '';
    const control = !coveringCard && event.target.closest('#table-tabs, [data-board-interactive], a, button:not(.board-card)');
    const bookBody = !node && !foldHandle && !objectHandle &&
      (bookButton?.hasAttribute('data-collection-cover') || !control && !event.target.closest('.table-paper') && bookAt(point));
    const wantsOrbit = event.button === 1 || event.button === 2 || (event.button === 0 && event.altKey);
    if (touch && !pointers.size && !nativePaperPointer && primaryTouch && primaryTouch.id!==event.pointerId)
      nativePaperPointer=primaryTouch;
    const joiningTouch = touch && Boolean(pointers.size || (nativePaperPointer && nativePaperPointer.id !== event.pointerId));
    const periodicControl = touch && !foldHandle && control && control.closest('[data-periodic-board]')
      ? control : undefined;
    const bookControl = touch && !bookButton && !foldHandle && control && control.closest('.collection-book');
    const nativePaper = periodicControl || bookControl || (!coveringCard && touch && event.target.closest('.table-paper, [data-growth-step]'));
    const joiningPeriodicTouch = joiningTouch && (periodicControl || nativePaperPointer?.periodic);
    if (nativePaper && !growthStep && !joiningTouch && !wantsOrbit && (control || scrollableSheet(event.target))) {
      // A single finger can read and activate controls. A second finger takes over the camera.
      nativePaperPointer = {id:event.pointerId, point, start:point, periodic:periodicControl || undefined};
      // WebKit may reuse an ID whose implicit capture still points at the desk
      // after a canceled pinch. Keep this tap on its original control.
      if (periodicControl && viewport.hasPointerCapture(event.pointerId)) {
        periodicControl.setPointerCapture(event.pointerId);
      }
      return;
    }
    const paintedTab = !wantsOrbit && event.button === 0 && !event.shiftKey && !tabs.hidden && !tabs.inert
      ? tableRenderer?.pickTab(point) : undefined;
    const nativeTab = event.target.closest('[data-tab]');
    const gridTab = compactGrid.enabled && !coveringCard && !wantsOrbit && event.button===0 && !event.shiftKey && !tabs.inert&&
      (paintedTab==='article'||nativeTab?.dataset.tab==='article') && !hasOpenJournal(selected?.id);
    if (!joiningPeriodicTouch && !wantsOrbit && !gridTab && nativeTab && !tabs.classList.contains('has-webgl-tabs')) return;
    if (!joiningPeriodicTouch && !(joiningTouch && nativePaper) && !wantsOrbit && !node && !paintedTab && !gridTab && !growthStep && !bookButton && !foldHandle && !objectHandle &&
        event.target.closest('#table-tabs, [data-board-interactive], a, button')) return;
    viewport.dataset.focusInput = 'pointer';
    if (joiningTouch && nativePaperPointer) {
      const {id, point: first} = nativePaperPointer;
      nativePaperPointer = undefined;
      pointers.set(id, first);
      viewport.setPointerCapture(id);
    }
    pointers.set(event.pointerId, point);
    viewport.setPointerCapture(event.pointerId);
    camera.stop();
    event.preventDefault();
    if (pointers.size > 1) {
      const redraw = gesture?.stationaryHold || gesture?.mode === 'book-extract' && gesture.card;
      releaseJournalTug(journalTug?.gesture, false);
      if(gesture?.mode==='object-placement'||gesture?.mode==='object-held')gesture.objectCameraHandoff=true;
      endMove();
      gesture = beginTouchCamera(event.pointerId, point, touchHeight(touchPair().middle));
      gesture.periodicPinch = Boolean(joiningPeriodicTouch);
      clearStack();
      if (redraw) drawCards();
      return;
    }
    const kinshipMove=!wantsOrbit && beginKinshipMove(event,point);
    if(kinshipMove){
      gesture=kinshipMove;
      clearStack();
      return;
    }
    const link=!wantsOrbit&&!paintedTab&&!gridTab&&!foldHandle&&!objectHandle&&!growthStep&&!bookButton&&
      pencilLinkAt(event,point);
    if(link){
      const origin=camera.toWorld(point,link.elevation)[link.axis];
      gesture={id:event.pointerId,mode:'paper-link',link,start:point,origin};
      clearStack();
      return;
    }
    if (foldHandle && !wantsOrbit) {
      const drag = sceneFoldHandles.begin(foldHandle,point);
      if (drag) gesture = {id:event.pointerId,mode:'scene-fold',drag};
      else {
        pointers.delete(event.pointerId);
        viewport.releasePointerCapture(event.pointerId);
      }
      return;
    }
    if (objectHandle && !wantsOrbit) {
      const drag = objectTools.beginHandle(objectHandle,point);
      if (drag?.objectBackground) gesture={id:event.pointerId,...drag,point,touch,origin:camera.toWorld(point),
        pose:{...camera.pose},emptyTable:true};
      else if (drag) gesture = {id:event.pointerId,...drag,protectTouchSelection:touch};
      else {
        pointers.delete(event.pointerId);
        viewport.releasePointerCapture(event.pointerId);
      }
      return;
    }
    if (growthStep && !wantsOrbit) {
      const target = growthStep.getBoundingClientRect();
      const stamp = growthStep.firstElementChild.getBoundingClientRect();
      const dx = (stamp.left+stamp.width/2)-(target.left+target.width/2);
      const dy = (stamp.top+stamp.height/2)-(target.top+target.height/2);
      const length = Math.max(1,Math.hypot(dx,dy));
      gesture = {id:event.pointerId,mode:'growth-step',start:point,button:growthStep,axis:{x:dx/length,y:dy/length}};
      return;
    }
    if (plantMode && event.button === 0 && !wantsOrbit) {
      gesture = {id:event.pointerId, mode:'plant-place', start:point, point};
      pointPlanting(point);
      return;
    }
    if (bookButton && !wantsOrbit) {
      const slot = Number(bookButton.dataset.collectionSlot);
      const occupied = collectionBook.open && !collectionBook.snapshot.animating && Number.isInteger(slot)
        ? collectionBook.pocketId(slot) : undefined;
      const extract = occupied && bookExtractGesture(event.pointerId, point, slot, occupied);
      gesture = extract ? {...extract, tapPocket:true} : {
        id:event.pointerId, mode:'book-press', start:point, point, slot, bookButton, touch,
        origin:camera.toWorld(point), pose:{...camera.pose},
      };
      if (bookButton.hasAttribute('data-collection-cover')) {
        const holding = objectTools.beginHold(gesture);
        gesture.bookBody = Boolean(bookBody && holding);
        gesture.protectTouchSelection = touch && holding;
      }
      return;
    }
    if (wantsOrbit) {
      gesture = beginOrbit(event.pointerId, point, touch, navigationHeight(event.target));
      if (!touch) gesture.mode = cameraControls.dragMode(event);
      clearStack();
      return;
    }
    if(gridTab){
      const pull=beginGridPull(selected,event.pointerId,point);
      gesture=pull??{id:event.pointerId,mode:'tab',action:'article',start:point,moved:false};
      return;
    }
    if (paintedTab) {
      gesture = { id: event.pointerId, mode: 'tab', action: paintedTab, start: point, moved: false };
      return;
    }
    const cardId = event.button === 0 && !event.altKey ? (event.shiftKey && stack?.current) || node?.dataset.card : undefined;
    const card = cards.find(candidate => candidate.id === cardId);
    if (card && !hasOpenJournal(card.id)) physics.stop(card);
    const cardNode = card && nodes.get(card.id);
    const floor = cardNode ? Number(cardNode.dataset.elevation) : 0;
    const origin = camera.toWorld(point, floor);
    const sceneStage = !node && !event.target.closest('.table-paper') && !event.shiftKey && event.button === 0
      ? tableRenderer?.pickSalt(point) || salt?.pickFlat(point, Boolean(tableRenderer)) : undefined;
    const pendingThrow = Boolean(card && throwFlight?.card === card);
    const current = { id: event.pointerId, mode: card && isJournalFolding(card.id) ? 'journal-folding' : 'pending',
      card, touch, point, start: point, pose: { ...camera.pose }, sceneStage,
      origin, inPaper: Boolean(event.target.closest('.table-paper')),
      pendingThrow, bookBody, time: performance.now(), inputTime: event.timeStamp };
    gesture = current;
    if(kinshipTrip?.board && event.button===0 && !current.card && !current.inPaper && !current.sceneStage){
      current.kinshipBackground=true;
      current.inPaper=true;
    }
    if (event.button === 0 && !current.card && !current.inPaper && !current.sceneStage) {
      const holding = objectTools.beginHold(current);
      current.emptyTable = !holding && !bookBody;
      current.protectTouchSelection = touch && holding;
    }
    if (pendingThrow) current.catchTimer = setTimeout(() => {
      if (gesture === current && current.mode === 'pending' && atCard(current.card, current.point)) {
        catchThrow(current, current.point);
        drawCards();
      }
    }, catchDelay);
    if (touch && card && !pendingThrow && current.mode === 'pending') {
      current.press = new window.NomadTableDragPose.CardPress(event, () => {
        if (gesture !== current || current.mode !== 'pending' || pointers.size !== 1 ||
            !pointers.has(current.id) || isJournalFolding(card.id)) return;
        current.journalCard = hasOpenJournal(card.id);
        current.journalGrip = current.journalCard && gripsJournalFamily(current);
        current.stationaryHold = true;
        beginCardDrag(current, current.start);
      });
    }
  }));

  function atCard(card, point) {
    return document.elementFromPoint(point.x, point.y)?.closest('[data-card]') === nodes.get(card.id);
  }

  function catchThrow(current, point) {
    const {card} = current;
    if (throwFlight?.card !== card) return;
    current.caughtThrow = true;
    current.start = point;
    stopThrow();
  }

  function advanceLift(time) {
    if (coveringPull(gesture) || time - gesture.dragStarted < liftDelay) return false;
    if (gesture.liftStarted === undefined) {
      gesture.liftStarted = time;
      gesture.card.z = ++highest;
      gesture.raised = true;
    }
    const progress = motion.matches ? 1 : Math.min(1, (time - gesture.liftStarted) / 142);
    const rise = window.NomadTableDragPose.CardPress.rise(progress);
    if (rise === gesture.liftRise) return false;
    gesture.liftRise = rise;
    return true;
  }

  // A neighbour on the same plane can be pushed before lift. Keep the
  // original covers with the extraction friction model, even on reversal.
  const { beginCardDrag, moveCardDrag, endCardDrag } = window.createDeskGestures({
    hasRange:map.hasRange,
    sheetCovers: card => paperFootprints().filter(sheet => !supportsCard(sheet,card)).map(cardRest.rectangle),
    cards, nodes, viewport, camera, physics, motion, cardDepth, cardRest, liftHeight, readyMeshes,
    collectionBook, placements, clamp, scenePoint, bookBlock, coveringPull, heldPose, hasOpenJournal,
    faceOffset, findGrip, applyAngles, displayedPose, releaseBookFocus, drawCards, select, advanceLift,
    parkCard, savePositions, releaseVelocity, dropSalt, moveSaltCard, startThrow, settleAtRoots, seatGrip,
    hatchLanding, deckCanReceive:(card,point) => !hasOpenJournal(card.id) && deck?.canReceive(card,point,hatchLanding(card,point)),
    returnDeskCardToDeck,
    state: {
      get gesture() { return gesture; },
      set gesture(value) { gesture = value; },
      get pointer() { return pointer; },
      get selected() { return selected; },
      get tableRenderer() { return tableRenderer; },
      get carrySupports() { return carrySupports; },
      get throwFlight() { return throwFlight; },
      get salt() { return salt; },
      get edgeFrame() { return edgeFrame; },
      set edgeFrame(value) { edgeFrame = value; },
      get highest() { return highest; },
      set highest(value) { highest = value; },
    },
  });

  function releaseVelocity(drag, now, releasePoint) {
    if (motion.matches || (drag.card.id === salt?.id && salt.state && salt.state.mode !== 'free')) return;
    if (drag.mode === 'card')
      return window.NomadTableDragPose.cardVelocity(drag.trail, releasePoint, now,
        p => camera.toWorld(p, drag.elevation));
    if (drag.mode === 'book-extract')
      return window.NomadTableDragPose.releaseVelocity(drag.trail, releasePoint, now,
        p => camera.toWorld(p, drag.elevation));
    const last = drag.trail.at(-1);
    if (now - last.time > 100) return;
    const first = drag.trail[0];
    const elapsed = Math.max(16, last.time - first.time);
    if (Math.hypot(last.x - first.x, last.y - first.y) / elapsed < .42) return;
    const a = camera.toWorld(first, drag.elevation);
    const b = camera.toWorld(last, drag.elevation);
    const dx = b.x - a.x, dy = b.y - a.y;
    const gain = Math.min(.62 / elapsed, 1.8 / Math.max(1, Math.hypot(dx, dy)));
    return { x: dx * gain, y: dy * gain };
  }

  // A family can travel farther than a phone's viewport. Don't
  // move the camera during a second-hand pinch.
  function moveJournalPointer(current, point) {
    pullJournal(current, point);
    if (edgeFrame || !journalTug?.move) return;
    let last=performance.now();
    function edgePan(now) {
      edgeFrame=0;
      if (gesture!==current || !journalTug?.move || current.heldCamera) return;
      const speed=(v,size)=>{
        const band=Math.min(54,size*.12);
        return clamp((v-band)/band,-1,0)+clamp((v-size+band)/band,0,1);
      };
      const vx=speed(current.point.x,viewport.clientWidth);
      const vy=speed(current.point.y,viewport.clientHeight);
      if (!vx && !vy) return;
      const dt=clamp(now-last,0,32);
      last=now;
      const anchorZ=journalTug.elevation;
      const anchor={...camera.toWorld(current.point,anchorZ),anchorZ};
      camera.set(camera.anchored(anchor,{x:current.point.x-vx*dt*.56,y:current.point.y-vy*dt*.56},camera.pose.zoom));
      pullJournal(current,current.point,now);
      edgeFrame=requestAnimationFrame(edgePan);
    }
    edgeFrame=requestAnimationFrame(edgePan);
  }

  viewport.addEventListener('pointerleave',()=>{
    if (plantMode && !gesture) pointPlanting(null);
    if(!gesture)hoverKinship(null);
  });
  viewport.addEventListener('pointermove', timedInput(event => {
    pointer = scenePoint(event);
    if (nativePaperPointer?.id === event.pointerId && window.NomadA08?.sheetPanRequested?.(event)) {
      const {start} = nativePaperPointer;
      nativePaperPointer = undefined;
      camera.stop();
      gesture = { id:event.pointerId, mode:'pan', touch:true, inPaper:true, start,
        origin:camera.toWorld(start), pose:{...camera.pose} };
      pointers.set(event.pointerId, pointer);
      viewport.setPointerCapture(event.pointerId);
      viewport.classList.add('is-panning');
      if (view === 'paper') setView('free');
    }
    if (nativePaperPointer?.id === event.pointerId) nativePaperPointer.point = pointer;
    if (!gesture || !pointers.has(event.pointerId)) {
      if (plantMode && event.pointerType !== 'touch') pointPlanting(pointer);
      if (!gesture && event.pointerType==='mouse') hoverKinship(pointer);
      if (event.shiftKey) showStack(pointer);
      else clearStack();
      return;
    }
    pointers.set(event.pointerId, pointer);
    if(gesture.mode==='paper-link'){movePencilLink(gesture,pointer);return;}
    if(gesture.mode==='kinship'){moveKinshipPointer(gesture,pointer);return;}
    if(gesture.mode==='grid-article') {paintGridPull(gesture,pointer);return;}
    if (gesture.mode === 'scene-fold') { sceneFoldHandles.move(gesture.drag,pointer); return; }
    if (gesture.mode === 'growth-step') return;
    if (gesture.mode === 'plant-place') { pointPlanting(pointer); return; }
    if (event.pointerType==='mouse' && (gesture.mode==='object-placement' || gesture.mode==='object-held'))
      objectTools.changeButtons(gesture,pointer,event.buttons);
    if (gesture.mode === 'object-placement') { objectTools.updatePointer(gesture,pointer); return; }
    if (gesture.mode === 'object-held') {
      if (gesture.bookBody) gesture.commitOnRelease = true;
      objectTools.dragHeld(gesture,pointer);
      return;
    }
    if (gesture.mode === 'wait-release' || gesture.mode === 'journal-folding') return;
    if (gesture.mode === 'touch-camera') {
      queueTouchCamera(gesture, tableRenderer?.invalidate);
      return;
    }
    const dx = pointer.x - gesture.start.x;
    const dy = pointer.y - gesture.start.y;
    gesture.point = pointer;
    if (gesture.mode === 'book-extract') {
      moveBookExtract(gesture, pointer);
      if (gesture.free) {
        gesture.trail = [...(gesture.trail ?? []), {...pointer,time:event.timeStamp}]
          .filter(sample => event.timeStamp - sample.time <= 140);
      }
      return;
    }
    if (gesture.mode === 'book-press') {
      if (Math.hypot(dx,dy) < 9) return;
      if (gesture.bookButton.hasAttribute('data-collection-cover') &&
          objectTools.dragFromBody(gesture,pointer,bookStationId)) return;
      objectTools.cancelHold(gesture);
      gesture.mode = 'pan';
      viewport.classList.add('is-panning');
    }
    if (gesture.mode === 'journal-path') {
      moveJournalPointer(gesture, pointer);
      return;
    }
    if (gesture.mode === 'tab') {
      if (Math.hypot(dx, dy) > 9) gesture.moved = true;
      return;
    }
    if (gesture.mode === 'mouse-roll') {
      rollCamera(gesture, dx * .32);
      return;
    }
    if (gesture.mode === 'mouse-pan') {
      if (!gesture.moved && Math.hypot(dx, dy) < 3) return;
      if (!gesture.moved) {
        gesture.moved = true;
        viewport.classList.add('is-panning');
        if (!openPaper && view !== 'salt') setView('free');
      }
      camera.set(camera.anchored(gesture.origin, pointer, gesture.zoom));
      return;
    }
    if (gesture.mode === 'orbit') {
      if (!gesture.moved && Math.hypot(dx, dy) < 2) return;
      gesture.moved = true;
      turnOrbit(gesture, dx, dy);
      return;
    }
    if (gesture.mode === 'pending') {
      const threshold=gesture.card ? window.NomadTableDragPose.CardPress.threshold(event) : (event.pointerType === 'touch' ? 9 : gesture.bookBody ? 6 : 5);
      if (Math.hypot(dx, dy) < threshold) return;
      gesture.press?.cancel();
      if (gesture.bookBody && !gesture.sceneStage && !gesture.kinshipBackground &&
          objectTools.dragFromBody(gesture,pointer,bookStationId)) return;
      objectTools.cancelHold(gesture);
      clearStack();
      if (gesture.card && !gesture.pendingThrow && gesture.press?.pan(event)) {
        gesture.card=undefined;
        gesture.origin=camera.toWorld(gesture.start);
      }
      if (gesture.pendingThrow && !gesture.caughtThrow && !atCard(gesture.card, pointer)) {
        clearTimeout(gesture.catchTimer);
        gesture.card = undefined;
      }
      if (gesture.card) {
        gesture.journalCard=hasOpenJournal(gesture.card.id);
        if (gesture.journalCard && gripsJournalFamily(gesture)) {
          clearTimeout(gesture.catchTimer);
          if (throwFlight?.card===gesture.card) stopThrow();
          gesture.mode = 'journal-path';
          moveJournalPointer(gesture, pointer);
          return;
        }
        if (openPaper?.mode === 'tree') foldPaper(false);
        if (gesture.pendingThrow && !gesture.caughtThrow) {
          gesture.start = pointer;
          catchThrow(gesture, pointer);
        }
        beginCardDrag(gesture, gesture.start);
      } else {
        gesture.mode = 'pan';
        if (view === 'paper') setView('free');
        viewport.classList.add('is-panning');
      }
      if (!openPaper && view !== 'salt') setView('free');
    }
    if (gesture.stationaryHold) {
      if (Math.hypot(dx, dy) < window.NomadTableDragPose.CardPress.threshold(event)) return;
      if (gesture.journalGrip) {
        endMove();
        gesture.mode = 'journal-path';
        gesture.stationaryHold = false;
        moveJournalPointer(gesture, pointer);
        return;
      }
      gesture.stationaryHold = false;
      if (selected === gesture.card && !map.hasRange(gesture.card.id)) select(undefined);
      if (openPaper?.mode === 'tree') foldPaper(false);
      if (!openPaper && view !== 'salt') setView('free');
    }
    if (gesture.mode === 'card') moveCardDrag(event);
    else if (gesture.mode === 'pan') camera.set(camera.anchored(gesture.origin, pointer, gesture.pose.zoom));
  }));

  function endMove(releaseTime, releasePoint) {
    const released = releaseTime !== undefined;
    if(released && gesture?.mode==='pending' && gesture.emptyTable && releasePoint)
      window.NomadPersonal?.tableTap?.(releasePoint,releaseTime);
    gesture?.press?.cancel();
    if(gesture?.mode==='paper-link'){
      const {link,moved}=gesture;
      if(released&&releasePoint)movePencilLink(gesture,releasePoint,true);
      else if(moved)tableRenderer?.setPaperLinkBend(link.id,link.bend);
      return;
    }
    if(gesture?.mode==='kinship')return finishKinshipMove(gesture,released?releasePoint:undefined);
    if(released && gesture?.mode==='pending' && gesture.kinshipBackground)selectKinshipNode(null);
    stopHeldCamera(released);
    objectTools.cancelHold(gesture);
    if(gesture?.mode==='grid-article') {
      finishGridPull(gesture,released?releasePoint:undefined);
      return;
    }
    if (gesture?.mode === 'scene-fold') {
      if (released && releasePoint) sceneFoldHandles.move(gesture.drag,releasePoint);
      sceneFoldHandles.end(gesture.drag,released);
      return;
    }
    if (gesture?.mode === 'growth-step') {
      const {button,start,axis} = gesture;
      if (!released || !releasePoint || !button.isConnected || button.hidden) return;
      const dx=releasePoint.x-start.x, dy=releasePoint.y-start.y;
      const along=dx*axis.x+dy*axis.y;
      if (Math.hypot(dx,dy) < 9 || (along >= 17 && along > Math.abs(dx*axis.y-dy*axis.x))) {
        button.dispatchEvent(new Event('nomad-paper-pull'));
      }
      return;
    }
    if (gesture?.mode === 'object-placement') {
      objectTools.endPointer(gesture,released ? releasePoint : undefined);
      return;
    }
    if (gesture?.mode === 'object-held') {
      objectTools.releaseHeld(released || gesture.objectCameraHandoff);
      return;
    }
    if (gesture?.mode === 'plant-place') {
      if (released && plantMode?.ready) placePlant(releasePoint);
      else pointPlanting(null);
      return;
    }
    clearTimeout(gesture?.catchTimer);
    if(released && gesture?.mode==='journal-path' && releasePoint) pullJournal(gesture,releasePoint);
    releaseJournalTug(gesture, released);
    collectionBook.showCarry(null, false);
    if (gesture?.mode === 'book-extract') {
      endBookExtract(gesture, released, releasePoint, releaseTime);
      return;
    }
    if (gesture?.mode === 'pending' && gesture.caughtThrow) {
      const now = performance.now();
      if (gesture.card.landing) gesture.card.landing.start = now;
      if (gesture.card.turn) gesture.card.turn.start = now;
      gesture.caughtThrow = false;
    }
    if (gesture?.mode === 'card' && endCardDrag(released, releasePoint, releaseTime)) return;
    if (edgeFrame) cancelAnimationFrame(edgeFrame);
    edgeFrame = 0;
    viewport.classList.remove('is-panning');
  }

  window.installDeskPointerRelease({
    viewport, pointers, timedInput, scenePoint, endMove, camera,
    updateTouchCamera, touchPair, $, tabs, collectionBook, visitCollectionBook, clearStack,
    objectTools, select, activateBook, releaseBookFocus, drawCards, updateDock,
    state: {
      get gesture() { return gesture; },
      set gesture(value) { gesture = value; },
      get nativePaperPointer() { return nativePaperPointer; },
      set nativePaperPointer(value) { nativePaperPointer = value; },
      get recoverPeriodicTap() { return recoverPeriodicTap; },
      set recoverPeriodicTap(value) { recoverPeriodicTap = value; },
      get recoveredPeriodicTap() { return recoveredPeriodicTap; },
      set recoveredPeriodicTap(value) { recoveredPeriodicTap = value; },
      get handledPointer() { return handledPointer; },
      set handledPointer(value) { handledPointer = value; },
      get salt() { return salt; },
    },
  });
  const deckControls = $('#deck-context');
  const deckStatus = $('[data-deck-status]', deckControls);
  const deckBottom = $('[data-deck-bottom]', deckControls);
  const deckTake = $('[data-deck-take]', deckControls);
  const deskDeckHome = {x:-240,y:-793};
  const deckWords = () => ({
    ru:['Колода', 'Колода пуста', 'Под колоду', 'Из колоды на стол'],
    en:['Deck', 'The deck is empty', 'To the bottom of the deck', 'From deck to table'],
    id:['Tumpukan', 'Tumpukan kosong', 'Ke bawah tumpukan', 'Dari tumpukan ke meja'],
    es:['Mazo', 'El mazo está vacío', 'Al fondo del mazo', 'Del mazo a la mesa']
  }[locale.current().primary]);

  function refreshDeckTrigger() {
    deckControls.hidden = !deck || Boolean(experiment);
    if (!deckControls.hidden) reportDeck();
  }

  function closeDeskDeck() {
    deck?.dispose();
    deck = undefined;
    refreshDeckTrigger();
  }

  function reportDeck(ids = placements.deckOrder()) {
    const [title,empty,bottom,take] = deckWords();
    deckStatus.textContent = ids.length ? `${title}: ${displayTitle(byId.get(ids[0]))} · ${ids.length}` : empty;
    deckBottom.textContent = bottom;
    deckTake.textContent = take;
    deckBottom.setAttribute('aria-disabled',String(ids.length<2));
    deckTake.setAttribute('aria-disabled',String(!ids.length));
  }
  deckBottom.addEventListener('click',()=>deck?.command(-1));
  deckTake.addEventListener('click',()=>deck?.command(1));

  function deckCovered(screen, elevation, excluded) {
    return cards.some(card => {
      if (card === excluded) return false;
      const surface = cardRest.face(card,displayedPose(card));
      if (!surface.points.some(point => surface.heightAt(point) > elevation)) return false;
      const corners = surface.points.map(point => camera.toScreen(point,surface.heightAt(point)));
      const sides = corners.map((a,i) => {
        const b = corners[(i+1)%corners.length];
        return (b.x-a.x)*(screen.y-a.y) - (b.y-a.y)*(screen.x-a.x);
      });
      return sides.every(side => side >= 0) || sides.every(side => side <= 0);
    });
  }

  function deckClearance(origin) {
    const faceAt = body => cardRest.face(body,{elevation:body.z,tiltX:0,tiltY:0});
    const face = card => cardRest.face(card,displayedPose(card));
    const start = faceAt(origin);
    // Only cards already covering the draw may stay above it.
    const covers = new Set(cards.filter(card => cardRest.overlapRise(start,face(card)) > .12));
    return (atHeight, base, lift) => {
      if (covers.size) {
        const flat = atHeight(base), top = faceAt(flat);
        for (const card of covers) {
          if (!cards.includes(card) || cardRest.overlapRise(top,face(card)) === undefined) covers.delete(card);
        }
        if (covers.size) return flat;
      }
      const surfaces = cards.map(face);
      let held = atHeight(lift);
      // Reproject the grip after lifting. An oblique view can bring another pile into reach.
      for (let i=0; i<=surfaces.length; i++) {
        const top = faceAt(held);
        let rise = 0;
        for (const surface of surfaces) {
          const delta = cardRest.overlapRise(top,surface);
          if (delta !== undefined) rise = Math.max(rise,delta+cardDepth+6);
        }
        if (rise < .01) break;
        held = atHeight(held.z+rise);
      }
      return held;
    };
  }

  function deckReturnEligible(card) {
    return !bookBlock(card) && placements.location(card.id)?.kind === 'desk';
  }

  function hatchLanding(card,point) {
    if (!point || !gesture?.grip || gesture.card!==card) return card;
    const grip=faceOffset({angle:card.angle,tiltX:0,tiltY:0},gesture.grip);
    const at=camera.toWorld(point,9+cardDepth);
    return {x:at.x-grip.x,y:at.y-grip.y,angle:card.angle};
  }

  function deckReturnTarget() {
    if (gesture?.mode !== 'card' || coveringPull(gesture) || hasOpenJournal(gesture.card.id)) return false;
    const target = deck?.canReceive(gesture.card,gesture.point,hatchLanding(gesture.card,gesture.point));
    return target === 'top' || target === 'bottom' ? target : false;
  }

  function returnDeskCardToDeck(card, lastPoint, position, landing) {
    if (position === 'bottom' && !deck?.beginHatch()) return false;
    if (!placements.returnToDeck(card.id,lastPoint,{position})) {
      if (position === 'bottom') tableRenderer?.deckDrive?.end('card');
      return false;
    }
    window.NomadTableDragPose.releaseFlex(card,performance.now());
    physics.end(card.id);
    const {elevation:z,tiltX,tiltY}=displayedPose(card);
    const {x,y,angle}=card;
    clearStack();
    if (selected === card) select(undefined);
    removeDeskCard(card);
    deck?.animateReturn(card.id,{x,y,angle,z,tiltX,tiltY,landing},position);
    collectionBook.refresh();
    refreshBookEligibility();
    reportDeck();
    announceStatus();
    return true;
  }

  function landDeckCard(card, pose) {
    const now = performance.now();
    const {z:elevation,angle,tiltX,tiltY,point,offset} = pose;
    Object.assign(card,{angle,tiltX,tiltY});
    card.landing = {elevation,tiltX,tiltY,start:now};
    if (point && offset) {
      const supports = tableSurfaces(paperFootprints()).filter(rect => supportsCard(rect,card)).map(cardRest.rectangle);
      const order = cards.filter(other => other !== card && !other.bookPull).sort((a,b) => a.z-b.z);
      for (const slot of arrangeBoards(order,now,false).values()) supports.push(slot.surface);
      const rad = angle*Math.PI/180;
      const c = Math.cos(rad), s = Math.sin(rad);
      const grip = {x:-c*offset.x-s*offset.y,y:s*offset.x-c*offset.y};
      seatGrip({card,grip,bookScale:1},point,now,supports);
    }
    animateBodies();
  }

  async function startDeskDeck(renderer) {
    try {
      const {createDeck} = await import('./deck-mode.js?v=214a');
      if (deck || renderer !== tableRenderer) return;
      if (placements.initializeDeck()) collectionBook.refresh();
      deck = createDeck(Object.assign(Object.create(deckContext()), {
        home:deskDeckHome, title:()=>deckWords()[0], covered:deckCovered, clearance:deckClearance,
        changed:reportDeck, placed:()=>{savePositions();refreshBookEligibility();},
        landCard:landDeckCard,
        throwCard:(card,velocity,bottom,pose)=>{
          if (pose) landDeckCard(card,pose);
          startThrow(card,velocity,bottom,undefined,performance.now(),true);
        },
        resting:c=>!cardSweep && !gesture?.card && !c.bookPull && !c.bookGrow && !c.landing && !c.turn &&
          !landingOffsets.has(c) && !mapTravel && !bookSlide && !bookDrag,
        receiveLoad:group=>{if(trySweepHatch(group))savePositions();},
        canReturn:deckReturnEligible, dropTarget:deckReturnTarget, hatchBlocked:deskHatchBlocked,
        controls:deckControls,
        ownsInput:(point,event) => window.NomadPersonal?.ownsPoint?.(event.clientX,event.clientY)
          || (!tabs.hidden && !tabs.inert && tableRenderer?.pickTab(point)),
      }));
      refreshDeckTrigger();
      drawCards();
    } catch (error) {
      console.warn('Deck unavailable',error);
    }
  }
  locale.subscribe(refreshDeckTrigger);

  function deskHatchBlocked(exclude) {
    const test=tableRenderer?.deckDrive?.acrossHatch;
    if(!test)return false;
    const crosses=body=>body && !body.deck && test(deskDeckHome,body);
    if(tableRenderer.toolSolids?.().some(crosses))return true;
    if(cards.some(c=>c!==exclude && !exclude?.has?.(c) && !sweepCardPose(c) && c!==gesture?.card&&
      crosses({x:c.x,y:c.y,angle:c.angle,halfX:95,halfY:152})))return true;
    return tableSurfaces(paperFootprints()).some(crosses) ||
      woodNotes?.loads?.().some(crosses) || window.NomadPersonal?.loads?.().some(crosses) ||
      plantedLayout.some(p=>crosses(plantBounds(p))) || false;
  }

  function trySweepHatch(group,point){
    if(!deck?.acceptGroup(group,point,()=>{
      const entries=group.map(c=>({id:c.id,lastPoint:[c.x,c.y,c.angle,c.z]}));
      if(!placements.returnGroupToDeck(entries))return false;
      clearStack();
      if(group.includes(selected))select(undefined);
      for(const card of group){
        physics.end(card.id);
        removeDeskCard(card);
      }
      return true;
    }))return false;
    collectionBook.refresh();
    refreshBookEligibility();
    reportDeck();
    announceStatus();
    return true;
  }
  function rememberSpread(panel) {
    const owner=panel?.mode==='article'&&cards.find(card=>card.id===panel.id);
    if(owner){
      if(panel.growth?.animating)return false;
      // Preserve the complete spread when stowing it from the dock.
      const growth=panel.growth?.position;
      if(growth?.pages && panel.origin.sheetPosition)foldedSpreads.set(owner,structuredClone({
        id:panel.id,folded:true,growth,backToSalt:panel.backToSalt,
        origin:{...panel.origin,x:owner.x,y:owner.y},
        insertOpen:panel.insertOpen,lowerOpen:panel.lowerOpen,
      }));
    }
    return true;
  }

  function showCardOnMap(id) {
    // The map borrows the card only. Its open sheets are independent desk objects.
    mapTransferIntent = id && cards.some(card=>card.id===id) ? id : undefined;
    return navigation.go({view:'map',card:id});
  }

  function listCatalog() {
    const searchText = value => value.toLowerCase().normalize('NFD').replace(/\p{Mark}/gu,'');
    const query = searchText($('#catalog-query').value.trim());
    const category = $('#catalog-filter').value;
    const group = collectionGroups.get(catalogGroup.value);
    const results = articles.filter(article => {
      const text = searchText([article.title, displayTitle(article), secondaryName(article), article.english, article.indonesian, article.spanish,
        ...(article.aliases ?? [])].join(' '));
      return (catalogMode !== 'mine' || mine(article.id))
        && (!category || category === article.type) && (!group || group.articleIds.includes(article.id))
        && query.split(/\s+/).every(word => text.includes(word));
    });
    $('#catalog-status').textContent = results.length ? t('search.count', {number:results.length}) : catalogMode === 'mine' && !query
      ? t('search.emptyMine') : t('search.empty');
    const draft = {ru:'Черновик',en:'Draft',id:'Draf',es:'Borrador'}[locale.current().primary] || 'Draft';
    $('#catalog-results').innerHTML = results.map(article => `<li><button type="button" data-find="${article.id}">
      <img src="${thumb(article.id)}" alt="" width="46" height="46" loading="lazy"><span><strong>${escape(displayTitle(article))}</strong>
      <small>${article.status==='preview'?draft+' · ':''}${escape(secondaryName(article) || labelFor(article.type))}</small></span><span aria-hidden="true">↗</span></button></li>`).join('');
  }

  function showCatalog(route) {
    if (!route.panel) {
      if (catalog.open) {
        catalog.close();
        openings.reconsider();
        if (document.activeElement === document.body) viewport.focus({preventScroll: true});
      }
      return;
    }
    catalogMode = route.panel;
    finishPlanting();
    const heading = $('#catalog-title');
    const query = $('#catalog-query');
    heading.textContent = t({ mine: 'search.mine', collection: 'table.collection', search: 'search.heading' }[route.panel]);
    query.value = route.q;
    $('#catalog-filter').value = route.kind;
    catalogGroup.value = route.group;
    listCatalog();
    if (!catalog.open) catalog.showModal();
    (route.panel === 'search' ? query : heading).focus({preventScroll: true});
  }

  function refineCatalog() {
    navigation.refine({q: $('#catalog-query').value, kind: $('#catalog-filter').value, group: catalogGroup.value});
    listCatalog();
  }

  document.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button || button.disabled || (button.dataset.tab && (tabs.hidden || tabs.inert))) return;
    if(button.hasAttribute('data-kinship-open'))return navigateFromCard('kinship');
    if(button.hasAttribute('data-periodic-back'))return navigation.returnPeriodic();
    if(button.hasAttribute('data-periodic-open'))return navigateFromCard('periodic');
    if(button.hasAttribute('data-kinship-back'))return returnFromKinship();
    if(button.hasAttribute('data-kinship-visit'))return visitKinshipSpecies(kinshipTrip?.board?.active);
    if (button.dataset.flight === 'book') {
      visitCollectionBook();
      return;
    }
    if (button.hasAttribute('data-map-fold')) { toggleMapFold(); return; }
    if(event.detail&&button.dataset.tab==='article'&&performance.now()<gridClickSuppressionUntil)return;
    if (event.detail && button.dataset.tab && handledPointer?.tab && performance.now() - handledPointer.time < 450
      && Math.hypot(event.clientX - handledPointer.x, event.clientY - handledPointer.y) < 14) return;
    if(['map','kinship','periodic'].includes(button.dataset.tab))return navigateFromCard(button.dataset.tab);
    if (button.hasAttribute('data-plant-start')) { beginPlanting(undefined,event.detail===0); return; }
    if (button.hasAttribute('data-plant-finish')) {
      finishPlanting();
      if (selected) nodes.get(selected.id)?.focus({preventScroll:true});
      return;
    }
    const { flight: next, paper: mode, catalog: list, find, card } = button.dataset;
    if (button.hasAttribute('data-map-return')) returnMapCard();
    else if (next) {
      if (next === 'map' && view === 'map' && mapPacked && !mapChanging) {
        toggleMapFold();
        return;
      }
      if (next === 'map') showCardOnMap(selected?.id || mappedArticle);
      else {
        if(next==='periodic')periodic.leaveCompound();
        navigation.go({view:next});
      }
    }
    else if (mode === 'article') {
      if(button.dataset.tab==='article'&&selected&&hasOpenJournal(selected.id))return;
      if (mode === 'article' && selected?.id === salt?.id && view === 'salt') returnToSalt = true;
      requestPaper(mode);
    } else if (button.hasAttribute('data-collapse')) {
      const panel=paperFor(selected?.id) || openPaper;
      if (!rememberSpread(panel)) return;
      closeStudyPaper(panel);
    }
    else if (button.hasAttribute('data-salt-open')) navigation.go({scene: salt.id});
    else if (button.hasAttribute('data-align')) alignCard(selected);
    else if (list) navigation.open(list);
    else if (find) navigation.go({card: find});
    else if (button.hasAttribute('data-catalog-close')) navigation.close();
    else if (button.hasAttribute('data-random')) {
      const pool = articles.filter(article => !mine(article.id));
      const choices = pool.length ? pool : articles;
      navigation.go({card: choices[Math.floor(Math.random() * choices.length)].id});
    } else if (card) {
      // Touch browsers can deliver a retargeted click without the expected capture sequence.
      const fromHandledPointer = event.detail && handledPointer && performance.now() - handledPointer.time < 450
        && Math.hypot(event.clientX - handledPointer.x, event.clientY - handledPointer.y) < 14;
      if (fromHandledPointer || isJournalFolding(card)) return;
      if (selected?.id !== card) select(cards.find(item => item.id === card));
      if (event.detail) return;
      const rect = button.getBoundingClientRect();
      if (rect.right < 0 || rect.bottom < 0 || rect.left > viewport.clientWidth || rect.top > viewport.clientHeight) {
        goToCard(card);
      }
    }
  });

  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && gesture?.mode === 'scene-fold') {
      // Keep capture until release. The pointer must not activate the object
      // under the restored tongue or complete a second fold on its way out.
      event.preventDefault();
      sceneFoldHandles.end(gesture.drag,false);
      gesture.mode = 'wait-release';
      return;
    }
    if(event.key==='Escape'&&gesture?.mode==='grid-article'){
      const {id}=gesture;
      finishGridPull(gesture);
      gesture=undefined;
      pointers.delete(id);
      if(viewport.hasPointerCapture(id))viewport.releasePointerCapture(id);
      event.preventDefault();
      return;
    }
    viewport.dataset.focusInput = 'keyboard';
    if (event.key === 'Shift' && pointer && !gesture) showStack(pointer);
    if (catalog.open || $('#table-settings').open) return;
    if(kinshipTrip && !plantMode && !event.target.closest('input, textarea, select, [contenteditable]')){
      if(event.key==='Escape'){event.preventDefault();return returnFromKinship();}
      if(kinshipTrip.board && /^[123]$/.test(event.key) && !event.altKey && !event.ctrlKey && !event.metaKey){
        event.preventDefault();
        selectKinshipNode(kinshipTrip.board.paths[Number(event.key)-1].id);
        $('[data-kinship-visit]').focus({preventScroll:true});
        return;
      }
    }
    if (event.key === 'Escape' && gestureHelpButton.getAttribute('aria-expanded') === 'true') {
      event.preventDefault();
      toggleGestureSheet(false);
      return;
    }
    if (event.key === 'Escape' && openings.escape()) { event.preventDefault(); return; }
    if (modelActions.key(event)) return;
    if (!event.altKey && !event.ctrlKey && !event.metaKey && objectTools.key(event)) return;
    if (event.key === 'Escape') {
      if (plantMode) {
        finishPlanting();
        if (selected) nodes.get(selected.id)?.focus({preventScroll:true});
      } else if (gesture?.mode === 'book-extract' || (collectionBook.open && gesture?.mode === 'card')) {
        endMove();
        gesture = undefined;
        pointers.clear();
        drawCards();
      } else if (collectionBook.active) releaseBookFocus();
      else if (pendingArticle) {
        pendingArticle = undefined;
        returnToSalt = false;
      } else if (openPaper) closeStudyPaper();
      else if (stack) clearStack();
      else if (selected) select(undefined);
      return;
    }
    if (event.altKey || event.ctrlKey || event.metaKey || event.target.closest('input, select, textarea, [contenteditable]')) return;
    if (plantMode?.ready && event.target === viewport && event.key === 'Enter') {
      event.preventDefault();
      if (plantMode.screen) placePlant(plantMode.screen);
      return;
    }
    const plantStep = {ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[event.key];
    if (plantMode?.ready && event.target === viewport && plantStep) {
      event.preventDefault();
      const frame = visibleFrame();
      const {x,y} = plantMode.screen ?? {x:frame.x+frame.width/2,y:frame.y+frame.height/2};
      pointPlanting({x:clamp(x+plantStep[0]*20,frame.x+1,frame.x+frame.width-1),
        y:clamp(y+plantStep[1]*20,frame.y+1,frame.y+frame.height-1)});
      return;
    }
    if (event.key === 'Home') {
      event.preventDefault();
      resetCameraAngle();
      return;
    }
    const step = { ArrowLeft: [56, 0], ArrowRight: [-56, 0], ArrowUp: [0, 56], ArrowDown: [0, -56] }[event.key];
    if (step) {
      if (scrollableSheet(event.target)) return;
      event.preventDefault();
      const card = cards.find(item => item.id === event.target.dataset.card);
      if (card && openPaper?.mode !== 'tree') {
        if (hasOpenJournal(card.id) || (card.id === salt?.id && salt.state?.mode === 'pinned')) return;
        if (throwFlight?.card === card) stopThrow();
        physics.begin(card.id);
        physics.drag(card.id, card.x - step[0] / 4, card.y - step[1] / 4);
        if (!physics.covering(card.id).length) card.z = ++highest;
        physics.end(card.id);
        select(card);
        savePositions();
      } else {
        camera.stop();
        camera.set({ ...camera.pose, x: camera.pose.x + step[0], y: camera.pose.y + step[1] });
        if (!openPaper && view !== 'salt') setView('free');
      }
    } else if (['+', '=', '-', '−'].includes(event.key)) {
      event.preventDefault();
      const factor = event.key === '+' || event.key === '=' ? 1.2 : 1 / 1.2;
      zoomCentered(camera.pose.zoom * factor);
    } else if (event.key === '0') navigation.go({view: 'desk'});
  });

  document.addEventListener('keyup', event => { if (event.key === 'Shift') clearStack(); });
  window.addEventListener('blur', clearStack);
  $('#catalog-query').addEventListener('input', refineCatalog);
  $('#catalog-filter').addEventListener('change', refineCatalog);
  catalogGroup.addEventListener('change', refineCatalog);
  for (const {id, title} of collectionGroups.values()) catalogGroup.append(new Option(title, id));
  catalog.addEventListener('cancel', event => { event.preventDefault(); navigation.close(); });
  $('#catalog-query').addEventListener('keydown', event => { if (event.key === 'Enter') $('#catalog-results button')?.click(); });
  cameraControls.bindButtons();
  gestureHelpButton.addEventListener('click', () =>
    toggleGestureSheet(gestureHelpButton.getAttribute('aria-expanded') !== 'true'));
  $('[data-gesture-close]').addEventListener('click', () => toggleGestureSheet(false));
  cameraControls.bindGlass();
  if (navigator.maxTouchPoints) document.documentElement.dataset.touchInput = '';
  // A touch laptop can switch between the mouse and a finger at any time.
  const paperInput=e=>{
    if(!e.isPrimary || !e.pointerType)return;
    const root=document.documentElement;
    if(root.dataset.paperPointer!==e.pointerType){
      root.dataset.paperPointer=e.pointerType;
      window.dispatchEvent(new Event('nomad:paper-input'));
    }
  };
  window.addEventListener('pointerover',paperInput,true);
  window.addEventListener('pointermove',paperInput,true);
  for (const element of all('[data-icon]')) {
    element.innerHTML = icon(element.dataset.icon, Boolean(element.closest('.glass-panel')));
  }
  cameraControls.setupZoomRuler();
  setupMobilePanels();
  cameraControls.setupFullscreen();
  function labelUndo() {
    const button = $('#undo-placement');
    button.title = $('.tool-caption',button).textContent = copy()[2];
    button.setAttribute('aria-label',button.title);
  }

  function undoPlacement() {
    if (openingSceneBusy() || pendingArticle || gridPull || gesture ||
        cards.some(card => card.turn || card.vx || card.vy || card.bookGrow)) return notice({
          ru:'Дождись окончания движения',en:'Wait for movement to finish',es:'Espera a que termine el movimiento',id:'Tunggu hingga gerakan selesai'
        }[locale.current().primary]);
    if (placements.sheetLast) {
      if(!placements.undo())return notice(copy()[4]);
      navigation.persist();
      return;
    }
    if (journals.size || openPaper) return notice({
      ru:'Чтобы отменить перемещение карточки, сверни статьи',en:'Fold articles to undo a card move',
      es:'Cierra los artículos para deshacer el movimiento de la tarjeta',id:'Lipat artikel untuk membatalkan perpindahan kartu'
    }[locale.current().primary]);
    if (!placements.undo()) return notice(copy()[4]);
    openings.cancel(bookStationId);
    const selectedId = selected?.id;
    const {desk} = placements.snapshot();
    for (const card of [...cards]) if (!desk[card.id]) removeDeskCard(card);
    for (const [id,[x,y,angle,z]] of Object.entries(desk)) {
      const card = cards.find(item => item.id === id) ?? addCard(id,x,y,z);
      Object.assign(card,{x,y,angle,z,tiltX:0,tiltY:0});
    }
    if (collectionBook.open && bookBlockers().length) {
      releaseBookFocus();
      collectionBook.setOpen(false,{immediate:true});
      reflectBookOpen(false);
      hideZoomForBook = false;
      syncZoomPanel();
      if (view === 'book') flight('desk',0);
    }
    collectionBook.refresh();
    if (selectedId) select(cards.find(card => card.id === selectedId));
    updateDock();
    drawCards();
    announceStatus();
    navigation.persist();
  }

  restoreCards();
  const undoButton = $('#undo-placement');
  labelUndo();
  undoButton.hidden = false;
  placements.trackHistory(count => { undoButton.disabled = count === 0; });
  undoButton.addEventListener('click',undoPlacement);
  window.addEventListener('keydown',event => {
    if (undoButton.disabled || event.defaultPrevented || !(event.metaKey || event.ctrlKey) ||
        event.shiftKey || event.altKey || event.code !== 'KeyZ' ||
        event.target.closest?.('input,textarea,[contenteditable],dialog')) return;
    event.preventDefault();
    undoPlacement();
  });
  announceStatus();
  paintMapPose();
  const startupPage = document.documentElement;
  if (startupPage.dataset.fallbackReason) {
    window.nomadRecordFallback?.(startupPage.dataset.fallbackReason,'bootstrap');
  }
  const retryWebGL = $('[data-retry-webgl]');
  const recovery = $('#desk-recovery');
  function offerRecovery(reason) {
    if (!recovery || location.protocol==='file:' || !reason || reason==='requested') return;
    $('span',recovery).textContent=t('boot.'+reason);
    recovery.hidden=false;
  }
  $('[data-graphics-retry]')?.addEventListener('click',()=>retryWebGL.click());
  $('[data-graphics-flat]')?.addEventListener('click',()=>{recovery.hidden=true;});
  const terrainEntry = $('[data-terrain-action="open"]',toolbox);
  let terrainCSS;
  function loadTerrainCSS(){
    if(terrainCSS)return;
    terrainCSS=document.createElement('link');
    terrainCSS.rel='stylesheet';terrainCSS.href='terrain-house-edit.css?v=116c';
    terrainCSS.onerror=()=>{terrainCSS.remove();terrainCSS=undefined;};
    document.head.append(terrainCSS);
  }
  const terrainQuery=new URLSearchParams(location.search);
  const legacyLayout=terrainQuery.get('terrain')==='1'&&terrainQuery.get('landscape')!=='1';
  const terrainRoute=legacyLayout?(terrainQuery.get('saltworks')==='1'?'ponds':'open'):'landscape';
  if(terrainQuery.get('terrain')==='1')loadTerrainCSS();
  function terrainLabel(){
    const labels={
      ru:{landscape:'Остров',open:'Гексы',ponds:'Солеварня'},
      en:{landscape:'Island',open:'Hexes',ponds:'Saltworks'},
      es:{landscape:'Isla',open:'Hexágonos',ponds:'Salinas'},
      id:{landscape:'Pulau',open:'Heksagon',ponds:'Tambak garam'},
    };
    const title=(labels[locale.current().primary]??labels.en)[terrainRoute];
    terrainEntry.title=title;
    terrainEntry.setAttribute('aria-label',title);
    terrainEntry.querySelector('.tool-caption').textContent=title;
  }
  terrainLabel();
  locale.subscribe(terrainLabel);
  terrainEntry.addEventListener('click',async()=>{
    const owner=tableRenderer;
    if(!owner||terrainEntry.disabled)return;
    terrainEntry.disabled=true;
    loadTerrainCSS();
    try{await owner.openTerrain(terrainRoute);}
    catch(error){
      console.warn('Terrain',error);
      if(owner===tableRenderer)$('#table-dock-status').textContent=locale.current().primary==='ru'?'Не удалось открыть редактор. Попробуй ещё раз.':'Cannot open the editor. Try again.';
    }finally{terrainEntry.disabled=false;}
  });
  let webGLAttempt = 0;
  let webGLTimer;
  let bookLoadFailed = false;
  if (startupPage.dataset.tableStartup === 'pending') collectionBook.expectRenderer(true);
  // Restore the object before interpreting the camera route or assigning focus.
  const safeResume = protectedRestore ? {
    pose:camera.fit(compact() ? phoneDesk : originalDesk, visibleFrame(), compact() ? .88 : 1.15,
      {zoomTilt:0, side:0, manualPitch:0, roll:0}),
    view:'free', bookActive:false, bookSelection:null, hideZoomForMap:false,
  } : undefined;
  const binding = protectedRestore ? {open:false} : readStore(bookBindingKey);
  if (typeof binding.open === 'boolean') {
    if (binding.open && binding.underlay) {
      bookUnderlay=Object.fromEntries(cards.flatMap(card => {
        const row=binding.underlay[card.id];
        return Array.isArray(row) && row.length===3 && row.every(Number.isFinite) &&
          row[2]===card.z && row[0]===card.x && row[1]===card.y ? [[card.id,row]] : [];
      }));
      stableBookSupports=undefined;
    }
    collectionBook.restoreBinding(binding);
    if (collectionBook.open) reflectBookOpen(true);
  }
  bindingReady = true;
  workspace = contactsDemo || experiment ? undefined : window.NomadWorkspace.mount({
    personal, persistence, space, ids:[...byId.keys()], captureScene, language:locale.current().primary,
    books:{choices:bookChoices,title:bookTitle,active:()=>activeBookId,open:id=>{
      if (!selectBook(id)) return false;
      visitCollectionBook();
      return true;
    }},
    protectedRestore:()=>protectedRestore, safeResume,
  });
  window.NomadInspect?.install({getCard:()=>selected, getNode:id=>nodes.get(id),
    getPrint:id=>tableRenderer?.cardPrint(id), cardPrintData, catalogueRoot, locale, viewport,
    busy:()=>Boolean(gesture||plantMode)});
  if(experiment) frameExperiment(experiment);
  else navigation.start();
  workspace?.start();
  if (protectedRestore && !persistence.unavailable) $('#table-memory').textContent = {
    ru:'После сбоя камера и книга временные. Исходный вид сохранён.',
    en:'Recovery mode. Your original view and book state are saved.',
    id:'Mode pemulihan. Tampilan dan keadaan buku semula tersimpan.',
    es:'Modo de recuperación. Se conservan la vista y el estado original del libro.',
  }[locale.current().primary];

  const paperFrameResize = new ResizeObserver(() => restorePaperFrame());
  for (const node of [toolbox,zoomRuler]) {
    paperFrameResize.observe(node);
    node.addEventListener('transitionend',event=>{
      if (event.target === node && event.propertyName === 'transform') restorePaperFrame();
    });
  }
  new ResizeObserver(() => {
    const interrupted = stationFlight?.destination === view ? stationFlight : undefined;
    const previousPose = camera.pose;
    if (!camera.resize()) return;
    if (view === 'paper') {
      if (paperCorrection?.applied === previousPose) paperCorrection.applied = camera.pose;
      restorePaperFrame();
    }
    if (!['map', 'periodic'].includes(view)) return;
    if (interrupted || camera.pose.zoom < .23) {
      camera.set(stationCameraPose(view,interrupted?.berth));
      if (interrupted) navigation.persist();
    }
  }).observe(viewport);

  function restoreFlatTable(reason='startup', restarting=false) {
    if (kinshipTrip) returnFromKinship(0);
    window.nomadGraphicsGuard?.disarm();
    startupPage.dataset.fallbackReason=reason;
    webGLAttempt++;
    clearTimeout(webGLTimer);
    bookLoadFailed = false;
    startupPage.dataset.tableStartup = restarting?'pending':'flat';
    retryWebGL.hidden = restarting || location.protocol === 'file:';
    const renderer = tableRenderer;
    tableRenderer = undefined;
    closeDeskDeck(false);
    refreshDeckTrigger();
    terrainEntry.hidden=true;
    renderedPlantings = [];
    mapPacked = mapChanging = false;
    mapPreview = undefined;
    objectTools.clear();
    paintMapPose();
    collectionBook.expectRenderer(false);
    readyMeshes.clear();
    delete viewport.dataset.renderer;
    viewport.classList.remove('has-table-webgl');
    for (const node of nodes.values()) node.removeAttribute('data-pocket-await-frame');
    renderer?.destroy();
    camera.refreshFloor?.();
    if (mapTravel) camera.stop();
    finishPlanting();
    updateDock();
    syncPaper();
    drawCards();
  }

  function startWebGL(retryAvailable = true) {
    resetFailedPrints();
    const attempt = ++webGLAttempt;
    const currentAttempt = () => webGLAttempt === attempt;
    const loading = new AbortController();
    const previousFailure = startupPage.dataset.fallbackReason;
    if (recovery) recovery.hidden=true;
    let bookInStartupFrame = collectionBook.open;
    // A restored spread already has an interactive DOM representation on iOS.
    // Its optional mesh must not consume the remaining graphics startup budget.
    const restoredSpread = Boolean(window.nomadGraphicsGuard && binding.open &&
      collectionBook.open && !collectionBook.snapshot?.animating);
    let tableReady = false;
    let bookReady = false;
    delete startupPage.dataset.fallbackReason;
    startupPage.dataset.tableStartup = 'pending';
    const progress = window.nomadStartProgress?.(viewport.dataset.view === 'map') ?? {update(){}, book(){}};
    retryWebGL.hidden = true;
    collectionBook.expectRenderer(true);
    let usingGPU;
    function recover(reason) {
      if (!currentAttempt()) return;
      const api=usingGPU===undefined?'pending':usingGPU?'webgpu':'webgl2';
      if (window.NomadLocalJournal?.active) window.NomadLocalJournal.mark('gpu-fallback',
        {reason,phase,api,tableReady,bookReady,bookInStartupFrame});
      window.nomadRecordFallback?.(reason,phase);
      if (reason==='startup-timeout' || reason==='book-timeout')
        window.NomadDiagnostics?.mark(reason,{phase,tableReady,bookReady,bookInStartupFrame});
      if (usingGPU) window.NomadSceneFPS?.graphicsEvent?.(reason==='startup-timeout' || reason==='book-timeout' ? 'gpu-timeout' : 'gpu-failed');
      // A lost or timed-out device may still own all the previous buffers.
      // Retrying automatically here can double the peak on an iPhone.
      const guarded = window.nomadGraphicsGuard && ['context-lost','draw','startup-timeout','book-timeout'].includes(reason);
      const repeat = retryAvailable && !guarded && (startupPage.dataset.tableStartup==='pending' || usingGPU);
      loading.abort();
      restoreFlatTable(reason,repeat);
      if (guarded) window.nomadGraphicsGuard.pause();
      if (!repeat) { offerRecovery(reason); return; }
      const pending=webGLAttempt;
      webGLTimer=setTimeout(()=>{
        if (pending!==webGLAttempt || startupPage.dataset.tableStartup!=='pending') return;
        window.NomadLocalJournal?.mark('retry',{reason,phase,api});
        startWebGL(false);
      },300);
    }
    const waitingForBook = () => collectionBook.open && bookInStartupFrame && !bookReady &&
      !(restoredSpread && !collectionBook.snapshot?.animating);
    webGLTimer = setTimeout(() => recover(tableReady ? 'book-timeout' : 'startup-timeout'), 12000);
    function reveal() {
      if (!currentAttempt() || !tableReady || waitingForBook() || startupPage.dataset.tableStartup!=='pending') return;
      clearTimeout(webGLTimer);
      progress.update('frame');
      startupPage.dataset.tableStartup = 'webgl';
      camera.refreshFloor?.();
    }
    let phase='module';
    window.nomadGraphicsGuard?.arm();
    const modulePath='./table-render.js?v=216a';
    const reloadModule=previousFailure==='module'||previousFailure==='startup-timeout';
    import(reloadModule?modulePath+'&retry='+attempt:modulePath).then(async ({ makeTableRenderer }) => {
      if (!currentAttempt()) return;
      progress.update('module');
      phase='renderer';
      const renderer = await makeTableRenderer({
        space, syncInk:syncPaperInk, toolSupports:()=>tableSurfaces(paperFootprints()).map(rect=>cardRest.rectangle(rect)), resumeToolTouch:touch=>{nativePaperPointer=touch;},
        storage, deskDice:window.NOMAD_CONTENT?.mode==='preview' && !experiment && !contactsDemo,
        deskGesture:() => Boolean(gesture || cardSweep || stackHold),
        cameraGesture:() => Boolean(gesture?.heldCamera?.pair) || gesture?.mode === 'touch-camera' || gesture?.mode === 'pan',
        toolPhysics:{
          refreshDeck:animateBodies,
          velocity:(trail,elevation,now)=>trail.length>1 && window.NomadTableSettings?.contactsEnabled()!==false &&
            releaseVelocity({trail,elevation,card:{}},now),
          solids:(now,tool)=>contactSolids(undefined,now,undefined,tool),
          push(id,next,solids,pushed) {
            nudgeBody(id,next,solids,pushed);
            animateBodies();
          },
          save(){savePositions(); navigation.persist();},
        },
        propSupports:()=>[...(deck?.surfaces()??[]),...space.panels(),...paperFootprints(),...periodicFootprints(),...bookSupports(),woodRect,packageLabel,
          ...plantedLayout.map(plantBounds)],
        canDragProp:()=>!gesture && !plantMode && !mapChanging && !mapPacked && !mapPreview &&
          !objectTools.active && !camera.terrainSurface && !catalog.open,
        viewport, camera, tabs, woodRect, woodFrame:woodBounds(), map, mapRect, mapPose, getMapPose, periodicRect:periodicBase, periodicPose, packageLabel,
        backendAttempt: {
          signal:loading.signal,
          ready(key) { if (currentAttempt()) progress.update(key); },
          select(gpu) {
            if (!currentAttempt()) return;
            usingGPU = gpu;
            if (window.NomadLocalJournal?.active) window.NomadLocalJournal.mark('gpu-start',{api:gpu?'webgpu':'webgl2'});
            window.NomadSceneFPS?.graphicsEvent?.(gpu ? 'try-gpu' : 'try-gl');
          },
          check() { if (!currentAttempt()) throw new Error('Superseded graphics startup'); },
        },
        onUnavailable:recover,
        onStartupBookFrame(inFrame) {
          if (!currentAttempt() || startupPage.dataset.tableStartup !== 'pending') return true;
          bookInStartupFrame = inFrame;
          reveal();
          return startupPage.dataset.tableStartup === 'webgl';
        },
        onCollectionBookReady() {
          if (!currentAttempt()) return;
          window.NomadDiagnostics?.mark('book-mesh-ready');
          collectionBook.setWebGL(true);
          bookReady = true;
          reveal();
        },
        onSceneGripFrame:syncSceneFoldHandles,
        onCollectionBookFrame(now, inFrame) { collectionBook.afterWebGLFrame(now, inFrame); },
        onCollectionBookError() {
          if (!currentAttempt()) return;
          if (window.NomadLocalJournal?.active) window.NomadLocalJournal.mark('book-cover',{reason:'book-mesh'});
          window.NomadLocalJournal?.mark('gpu-fallback',{reason:'book-mesh',phase:'book',tableReady,bookReady});
          window.nomadRecordFallback?.('book-mesh','book');
          bookLoadFailed = true;
          retryWebGL.hidden = false;
          collectionBook.expectRenderer(false);
          bookReady = true;
          reveal();
        },
        onFirstFrame(backend) {
          if (!currentAttempt()) return;
          viewport.dataset.renderer = backend;
          tableReady = true;
          window.NomadDiagnostics?.mark('table-frame',{api:backend,restoredSpread,bookInStartupFrame,waitingForBook:waitingForBook()});
          if (waitingForBook()) progress.book();
          reveal();
          scheduleFlatPrints();
          drawCards();
          updateDock();
        },
        onCardError(id) { if (currentAttempt()) printFailed(id); },
        onCardEvicted(id) {
          readyMeshes.delete(id);
          const node = nodes.get(id);
          if (!node) return;
          paintedCards.delete(node);
          node.classList.remove('has-mesh');
          if (node.dataset.cardPrint === 'mesh') presentCardPrint(node,undefined);
        },
        onCardReady(id) {
          readyMeshes.add(id);
          const card = cards.find(item => item.id === id);
          if (tableRenderer && card) {
            nodes.get(id).classList.add('has-mesh');
            syncMeshPrint(id);
          }
        },
        onPocketFrame(id) { nodes.get(id)?.removeAttribute('data-pocket-await-frame'); },
        onCardPrintChanged:syncMeshPrint,
      });
      if (!currentAttempt()) { renderer.destroy(); return; }
      phase='scene';
      tableRenderer = renderer;
      terrainEntry.hidden=false;
      periodic.paintCrystal();
      paintMapPose();
      if (mapPose.pose.folded) renderer.prepareMapFold().then(model => {
        if (!model || tableRenderer !== renderer) return;
        mapPacked = true;
        paintMapPose();
        if (view === 'map') camera.fly(camera.fit(mapStation(),mapOverviewFrame(),1.3),0,false);
        drawCards();
        updateMapTools();
      }).catch(() => {});
      renderer.setPeriodicPose(periodicDisplayPose);
      renderer.setElementSpecimen(activeSpecimen);
      refreshDeckTrigger();
      if(experiment==='deck' && !contactsDemo) startPreviewDeck(renderer);
      else if(!experiment && !contactsDemo) startDeskDeck(renderer);
      salt?.render();
      drawCards();
      updateDock();
      syncPaper();
    }).catch(error => {
      recover(error?.message==='WebGL2 unavailable'?'context':phase);
    });
  }

  retryWebGL.addEventListener('click', () => {
    if (window.NomadLocalJournal?.active) window.NomadLocalJournal.mark('gpu-resume');
    if (bookLoadFailed) {
      location.reload();
      return;
    }
    $('#table-settings').close();
    const url = new URL(location.href);
    if (url.searchParams.has('render')) {
      url.searchParams.delete('render');
      try { history.replaceState(history.state,'',url); } catch { /* A sandboxed origin can still retry this session. */ }
    }
    startWebGL();
  });
  clearTimeout(window.nomadTableBootstrapTimer);
  if (startupPage.dataset.tableStartup === 'pending' || startupPage.dataset.fallbackReason==='bootstrap-timeout') startWebGL();
  else if (location.protocol !== 'file:') {
    retryWebGL.hidden = false;
    offerRecovery(startupPage.dataset.fallbackReason);
  }
  // Older cached entry pages may not load the optional notes module.
  if (!contactsDemo) woodNotes = window.NomadNotes?.mount({camera, world, storage,
    focusNote:rect=>camera.fly(camera.fit(rect,articleFrame(),1.24),motion.matches?0:320),
    language:locale.current().primary, noteElevation, onLoadsChanged:animateBodies});
  if (!contactsDemo) window.NomadPersonal?.supports(personalSupports,highest);
  if (!contactsDemo) window.NomadPersonal?.mount({camera, viewport, storage, language:locale.current().primary,
    languages:()=>locale.current(),
    focusPersonal:(target,onFinish)=>camera.fly(target,motion.matches?0:420,false,undefined,onFinish),
    onBookChange:personalBookChanged,bookBounds:()=>collectionBook.snapshot.bounds,personalReader,
    books:{choices:bookChoices,title:bookTitle,active:()=>activeBookId,
      canMove:()=>!openingSceneBusy()&&!collectionBook.editionChanging,
      changed:()=>{collectionBook.refresh();navigation.persist();}},
    editingPage:active=>{
      hideZoomForPersonal=active;
      zoomRuler.toggleAttribute('data-personal-page',active);
      syncZoomPanel?.();
    },
    noteElevation:personalElevation, outlinePersonal, motion, articleFrame, paperObstacles:paperFootprints,
    flightSolids:()=>contactSolids(undefined,performance.now()).filter(solid=>!solid.personalId),
    obstacles:()=>[...deskObstacles(),...(deck?.surfaces()??[]),...space.blocks().map(window.NomadSpace.blockRect)], onChange:()=>navigation.persist(), onLoadsChanged:animateBodies});
  initialPockets = undefined;
  highest = Math.max(highest,window.NomadPersonal?.order?.()??0);
  if (!contactsDemo) window.NomadPersonal?.supports(personalSupports,highest,true);
  if (!contactsDemo) collectionBook.refresh();
  if (workspace && !protectedRestore) restorePersonalPocketFrame();
})();
