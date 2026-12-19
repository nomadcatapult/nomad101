// WebGPU only. Keep the WebGL factories independent of the node bundle.
const converted = new WeakMap();
const configured = new WeakSet();

function effectMaterial(T, source) {
  const effect = source.tableEffect;
  if (!effect || configured.has(source)) return source;
  if (converted.has(source)) return converted.get(source);
  let m = source;
  if (!source.isNodeMaterial) {
    // Map and album meshes may come from modules importing three.module.
    const Type = source.isMeshBasicMaterial ? T.MeshBasicNodeMaterial : T.MeshStandardNodeMaterial;
    m = new Type();
    for (const key of Object.keys(source)) {
      if (key in m && !['uuid','type','onBeforeCompile','customProgramCacheKey','_listeners'].includes(key)) m[key] = source[key];
    }
    m.tableEffect = effect;
    converted.set(source, m);
    source.addEventListener('dispose', () => m.dispose());
  }
  const N = T.TSL;
  const {uv, vec2, vec4, min, max, mix, smoothstep, materialOpacity, output} = N;
  switch (effect.kind) {
    case 'ink': {
      const t = N.reference('value','float',effect.revealPhase);
      const start = t.mul(1.42);
      const front = smoothstep(start.sub(.42), start, uv().x).oneMinus();
      m.opacityNode = materialOpacity.mul(mix(smoothstep(0,1,t), front, .55));
      break;
    }
    case 'foil': {
      const d = uv().sub(.5).abs();
      m.maskNode = max(d.x,d.y).lessThanEqual(.50001);
      break;
    }
    case 'print': {
      const {x,y,width,height} = effect.bounds;
      const p = vec2(uv().x,uv().y.oneMinus());
      const d = min(p.sub(vec2(x,y)),vec2(x+width,y+height).sub(p));
      const ribbon = smoothstep(0,.004,min(d.x,d.y)).mul(.94);
      const art = smoothstep(.36,.58,N.texture(m.roughnessMap).g).oneMinus().mul(.91);
      // materialColor follows the current print even after a resolution change.
      m.outputNode = vec4(mix(output.rgb,N.materialColor.rgb,max(ribbon,art)),output.a);
      break;
    }
    case 'strap': stamp(N,m,effect); break;
    case 'paper': paper(N,m,effect); break;
  }
  m.needsUpdate = true;
  configured.add(m);
  return m;
}

export function adaptScene(THREE, scene) {
  scene.traverseVisible(object => {
    const m = object.material;
    if (Array.isArray(m)) {
      for (let i=0;i<m.length;i++) if (m[i]?.tableEffect) m[i] = effectMaterial(THREE,m[i]);
    } else if (m?.tableEffect) object.material = effectMaterial(THREE,m);
  });
}

// View-space surface gradient, including the handedness of the projected basis.
function relief(N,n,h) {
  const dx = N.cross(N.dFdy(N.positionView),n);
  const dy = N.cross(n,N.dFdx(N.positionView));
  const facing = N.dot(N.dFdx(N.positionView),dx);
  const slope = dx.mul(N.dFdx(h)).add(dy.mul(N.dFdy(h))).mul(facing.sign());
  return n.mul(facing.abs().max(1e-6)).sub(slope).normalize();
}

function stamp(N,m,{strapStampState,center}) {
  const {uv,smoothstep,max,min,mix,vec4} = N;
  const state = N.uniform(strapStampState.value);
  const x = uv().x.mul(145).sub(center), y = uv().y.sub(.5).mul(19.3).abs();
  const inside = state.x.mul(smoothstep(.83,1,N.attribute('strapFace','float')));
  const shape = min(max(x.sub(1).abs().sub(3.6),y.sub(.76)),max(x.add(.8),y.sub(x.add(4.6).mul(.75))));
  const aa = N.fwidth(shape).max(.18);
  const ink = smoothstep(aa.negate(),aa,shape).oneMinus().mul(inside);
  m.colorNode = vec4(N.materialColor.rgb.mul(ink.mul(mix(.36,.49,state.y)).oneMinus()),N.materialColor.a);
  m.normalNode = relief(N,N.materialNormal,smoothstep(-.48,.24,shape).oneMinus().mul(inside).mul(-.24));
}

function fingerprint(N,p) {
  return p.mul(N.vec2(127.1,93.7)).sin().mul(43758.5453).fract();
}

function stock(N,m,p,grid,rate) {
  const {vec2,min,smoothstep,select,texture,mix} = N;
  const tile = p.div(grid).sub(vec2(0,.5)), cell = tile.floor(), local = tile.fract();
  const edge = min(local,local.oneMinus());
  const blend = smoothstep(.035,.34,min(edge.x,edge.y)).mul(.82);
  const offset = fingerprint(N,cell.add(vec2(14.83,-8.21)).add(cell.yx.mul(.196)));
  const turn = fingerprint(N,cell.yx.add(vec2(4.31,19.42))).x.mul(8).floor();
  function rotate(v) {
    const a = vec2(select(turn.greaterThanEqual(4),v.x.negate(),v.x),v.y);
    const b = select(turn.mod(2).equal(1),vec2(a.y.negate(),a.x),a);
    return select(turn.mod(4).greaterThanEqual(2),b.negate(),b).mul(rate);
  }
  const grain = rotate(local.sub(.5).mul(grid)).add(offset);
  const rotated = texture(m.map,grain).grad(rotate(N.dFdx(p)),rotate(N.dFdy(p)));
  const slow = p.div(grid*1.37);
  const cloud = slow.dot(vec2(1.71,.87)).sin().mul(slow.dot(vec2(-.94,1.35)).sin())
    .add(slow.dot(vec2(.41,2.28)).add(1.5).sin().mul(.29));
  return mix(texture(m.map).rgb,rotated.rgb,blend).mul(cloud.mul(.022).add(offset.y.sub(.5).mul(.036).mul(blend)).add(1));
}

function paper(N,m,{dimensions,grid,tooling,persistent,colorOnly,stockRate}) {
  const {vec2,vec3,uv,smoothstep,dFdx,dFdy} = N;
  const p = uv().sub(.5).mul(N.uniform(dimensions));
  const shifted = p.sub(vec2(0,grid*.5)), line = shifted.div(grid).add(.5).floor();
  const distance = shifted.sub(line.mul(grid));
  const phase = fingerprint(N,line).mul(6.2831853);
  const span = Math.sqrt(Math.max(1,grid/48));
  const pressure = p.yx.mul(.024/span).add(phase).sin().mul(.15).add(1)
    .add(p.yx.mul(.067/span).add(phase.mul(2.71)).sin().mul(.069));
  const wide = smoothstep(48,360,N.float(grid));
  const major = N.step(vec2(.5),line.mod(5)).oneMinus().mul(wide.mul(.78).oneMinus());
  const width = major.mul(.24).add(1.04).add(wide.mul(.19));
  const weight = pressure.mul(major.mul(.12).add(1));
  const dx = dFdx(p), dy = dFdy(p);
  const blur = dx.mul(dx).add(dy.mul(dy)).mul(.22);
  function profile(d,w) {
    const radius = w.mul(w).add(blur).sqrt();
    const t = d.div(radius);
    const v = t.mul(t).negate().exp().mul(w).div(radius).mul(weight);
    return v.x.add(v.y);
  }
  const groove = profile(distance,width);
  const lip = profile(distance.add(width.mul(1.12)),width.mul(.61));
  const shade = profile(distance.sub(width.mul(.91)),width.mul(.64));
  const strength = N.reference('value','float',tooling);
  const tint = groove.min(1.5).mul(wide.mul(-.011).sub(.082)).add(lip.mul(.119)).sub(shade.mul(.038)).mul(strength);
  const height = groove.min(1.6).mul(wide.mul(-.042).sub(.39)).add(lip.mul(.095)).mul(strength);
  if (persistent && !colorOnly) {
    const fiber = stock(N,m,p,grid,N.uniform(stockRate));
    m.colorNode = fiber.mul(N.materialReference('color','color')).mul(tint.add(1));
    m.normalNode = relief(N,N.normalViewGeometry,fiber.dot(vec3(.2126,.7152,.0722)).mul(m.bumpScale).add(height));
  } else {
    m.colorNode = N.materialColor.rgb.mul(tint.add(1));
    if (!colorOnly) m.normalNode = relief(N,N.materialNormal,height);
  }
}
