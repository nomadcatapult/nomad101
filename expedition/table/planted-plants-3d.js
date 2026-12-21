import {createPalm38} from './palm-38.js';
import {createPlantContact} from './plant-contact.js?v=94';
const maxVisible = 48;
const maxAssetBytes = 100 * 1024;
const assetId = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function plantFormatError(message) {
  return new Error(`Unsupported plant GLB: ${message}`);
}

// The authored models are GLB 2 with one untransformed, opaque, vertex-colored primitive.
function readPlantGeometry(THREE, data) {
  const view = new DataView(data);
  const word = offset => view.getUint32(offset, true);
  if (data.byteLength < 28 || data.byteLength > maxAssetBytes || word(0) !== 0x46546c67
    || word(4) !== 2 || word(8) !== data.byteLength || word(16) !== 0x4e4f534a) {
    throw plantFormatError('GLB 2 header');
  }
  const jsonEnd = 20 + word(12);
  if (jsonEnd + 8 > data.byteLength || jsonEnd % 4 || word(jsonEnd + 4) !== 0x004e4942
    || jsonEnd + 8 + word(jsonEnd) !== data.byteLength) {
    throw plantFormatError('JSON and BIN chunks');
  }
  const spec = JSON.parse(new TextDecoder('utf-8', {fatal:true}).decode(new Uint8Array(data, 20, jsonEnd - 20)));
  const bin = jsonEnd + 8;
  const binLength = word(jsonEnd);
  const buffer = spec.buffers?.[0];
  const scene = spec.scenes?.[spec.scene ?? 0];
  const root = spec.nodes?.[scene?.nodes?.[0]];
  const primitives = spec.meshes?.[root?.mesh]?.primitives;
  const primitive = primitives?.[0];
  const material = spec.materials?.[primitive?.material];
  if (spec.asset?.version !== '2.0' || spec.extensionsUsed?.length || spec.extensionsRequired?.length
    || spec.images?.length || spec.animations?.length || spec.skins?.length || spec.textures?.length
    || spec.buffers?.length !== 1 || !buffer || buffer.uri !== undefined
    || !Number.isInteger(buffer.byteLength) || buffer.byteLength <= 0
    || binLength < buffer.byteLength || binLength - buffer.byteLength > 3
    || scene?.nodes?.length !== 1 || spec.nodes?.length !== 1 || !root
    || root.matrix || root.translation || root.rotation || root.scale || root.children?.length
    || spec.meshes?.length !== 1 || primitives?.length !== 1 || primitive.targets || (primitive.mode ?? 4) !== 4
    || spec.materials?.length !== 1 || !material || (material.alphaMode ?? 'OPAQUE') !== 'OPAQUE') {
    throw plantFormatError('expected a single opaque static mesh');
  }

  function readAccessor(index, ArrayType, componentType, type, dimensions, normalized = false) {
    const accessor = spec.accessors?.[index];
    const region = spec.bufferViews?.[accessor?.bufferView];
    if (!accessor || !region || region.buffer !== 0 || accessor.sparse
      || accessor.type !== type || accessor.componentType !== componentType
      || Boolean(accessor.normalized) !== normalized || !Number.isInteger(accessor.count) || accessor.count <= 0) {
      throw plantFormatError(`accessor ${index}`);
    }
    const stride = ArrayType.BYTES_PER_ELEMENT * dimensions;
    const relative = accessor.byteOffset ?? 0;
    const regionStart = region.byteOffset ?? 0;
    const used = accessor.count * stride;
    if (!Number.isInteger(relative) || relative < 0 || !Number.isInteger(regionStart) || regionStart < 0
      || !Number.isInteger(region.byteLength) || relative + used > region.byteLength
      || regionStart + region.byteLength > buffer.byteLength
      || (region.byteStride ?? stride) !== stride || (bin + regionStart + relative) % ArrayType.BYTES_PER_ELEMENT) {
      throw plantFormatError(`buffer bounds for accessor ${index}`);
    }
    return new ArrayType(data, bin + regionStart + relative, accessor.count * dimensions);
  }

  const {POSITION, NORMAL, COLOR_0} = primitive.attributes ?? {};
  const positions = readAccessor(POSITION, Float32Array, 5126, 'VEC3', 3);
  const normals = readAccessor(NORMAL, Float32Array, 5126, 'VEC3', 3);
  const colors = readAccessor(COLOR_0, Uint8Array, 5121, 'VEC4', 4, true);
  const indices = readAccessor(primitive.indices, Uint16Array, 5123, 'SCALAR', 1);
  const count = positions.length / 3;
  if (normals.length !== positions.length || colors.length !== count * 4 || indices.length % 3
    || !positions.every(Number.isFinite) || !normals.every(Number.isFinite) || !indices.every(index => index < count)) {
    throw plantFormatError('invalid vertex data');
  }
  let minY = Infinity;
  let maxY = -Infinity;
  for (let index = 1; index < positions.length; index += 3) {
    minY = Math.min(minY, positions[index]);
    maxY = Math.max(maxY, positions[index]);
  }
  const height = maxY - minY;
  if (!(height > .001)) throw plantFormatError('invalid height');

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 4, true));
  geometry.setIndex(new THREE.BufferAttribute(indices, 1));
  geometry.rotateX(Math.PI / 2);
  geometry.translate(0, 0, -minY);
  geometry.scale(1 / height, 1 / height, 1 / height);
  geometry.computeBoundingSphere();
  return geometry;
}

function contactTexture(THREE) {
  const size = 32;
  const pixels = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const radius = Math.hypot((x + .5) * 2 / size - 1, (y + .5) * 2 / size - 1);
    const offset = (y * size + x) * 4;
    pixels[offset] = pixels[offset + 1] = pixels[offset + 2] = 255;
    pixels[offset + 3] = Math.round(255 * Math.max(0, 1 - radius * radius) ** 2.4);
  }
  const texture = new THREE.DataTexture(pixels, size, size);
  texture.magFilter = texture.minFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

function samePlant(a, b) {
  return a && a.id === b.id && a.cardId === b.cardId && a.x === b.x && a.y === b.y && a.z === b.z
    && a.yaw === b.yaw && a.height === b.height;
}

function validPlant(plant) {
  return plant && typeof plant.cardId === 'string' && assetId.test(plant.cardId)
    && [plant.x, plant.y, plant.z, plant.yaw, plant.height].every(Number.isFinite) && plant.height > 0;
}

export function createPlantedPlants3D(THREE, invalidate) {
  const group = new THREE.Group();
  const contact = createPlantContact(THREE,group);
  group.name = 'Planted plants';
  const material = new THREE.MeshLambertMaterial({vertexColors:true, side:THREE.DoubleSide});
  const ghostMaterial = new THREE.MeshLambertMaterial({vertexColors:true, side:THREE.DoubleSide,
    transparent:true, opacity:.66, depthTest:false, depthWrite:false, forceSinglePass:true});
  // Draw on top of the card even when the support plane is behind it.
  const markerMaterial = new THREE.MeshBasicMaterial({transparent:true,depthWrite:false,depthTest:false,
    side:THREE.DoubleSide,opacity:.95});
  const marker = new THREE.Mesh(new THREE.RingGeometry(.85,1,48),markerMaterial);
  marker.name='Plant support';
  marker.visible=false;
  marker.renderOrder=101;
  const slash = new THREE.Mesh(new THREE.PlaneGeometry(1.85,.15),markerMaterial);
  slash.rotation.z=Math.PI/4;
  slash.renderOrder=101;
  marker.add(slash);
  group.add(marker);
  const texture = contactTexture(THREE);
  const shadowGeometry = new THREE.PlaneGeometry(1, 1);
  const shadowMaterial = new THREE.MeshBasicMaterial({color:0x463624, map:texture,
    opacity:.33, transparent:true, depthWrite:false});
  const shadow = new THREE.InstancedMesh(shadowGeometry, shadowMaterial, maxVisible);
  shadow.name = 'Plant contact shadows';
  shadow.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  shadow.count = 0;
  shadow.visible = shadow.frustumCulled = false;
  group.add(shadow);

  let palm;
  const loaded = new Map();
  const pending = new Map();
  const failed = new Set();
  const controller = new AbortController();
  const turnAxis = new THREE.Vector3(0, 0, 1);
  const matrix = new THREE.Matrix4();
  const position = new THREE.Vector3();
  const scale = new THREE.Vector3();
  const rotation = new THREE.Quaternion();
  const worldToClip = new THREE.Matrix4();
  const frustum = new THREE.Frustum();
  const estimate = new THREE.Sphere();
  const previousShadows = [];
  let previewMesh;
  let previousPreview;
  let latest = {plants:[]};
  let disposed = false;

  function load(id) {
    if (disposed) return Promise.reject(new Error('Plant renderer was disposed.'));
    if (typeof id !== 'string' || !assetId.test(id)) return Promise.reject(new Error('Invalid plant card ID.'));
    if (loaded.has(id)) return Promise.resolve();
    if (pending.has(id)) return pending.get(id);
    const request = (id === 'coconut' ? Promise.resolve(null) : fetch(new URL(`../../cards/${id}/assets/plant.glb`, import.meta.url), {signal:controller.signal})
      .then(response => {
        if (!response.ok) throw new Error(`Plant model ${id} returned HTTP ${response.status}.`);
        return response.arrayBuffer();
      })).then(data => {
        if (disposed) throw new Error('Plant renderer was disposed.');
        const custom = id === 'coconut' ? (palm = createPalm38(THREE, ghostMaterial)) : null;
        const geometry = custom?.geometry ?? readPlantGeometry(THREE, data);
        const mesh = new THREE.InstancedMesh(geometry, custom?.material ?? material, maxVisible);
        mesh.name = `Planted ${id}`;
        mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        mesh.count = 0;
        mesh.visible = mesh.frustumCulled = false;
        loaded.set(id, {mesh, prior:[]});
        failed.delete(id);
        group.add(mesh);
        redraw();
        invalidate?.();
      }).catch(error => {
        if (!disposed) failed.add(id);
        throw error;
      }).finally(() => pending.delete(id));
    pending.set(id, request);
    return request;
  }

  function prepare(id) {
    if (!pending.has(id) && !failed.has(id)) load(id).catch(() => {});
  }

  function plantTransform(plant) {
    position.set(plant.x, -plant.y, plant.z);
    rotation.setFromAxisAngle(turnAxis, -THREE.MathUtils.degToRad(plant.yaw));
    scale.setScalar(plant.height);
    return matrix.compose(position, rotation, scale);
  }

  function writeBatch(mesh, plants, prior, writeMatrix) {
    let changed = prior.length !== plants.length;
    for (const [index, plant] of plants.entries()) {
      if (samePlant(prior[index], plant)) continue;
      writeMatrix(plant, index);
      prior[index] = {...plant};
      changed = true;
    }
    prior.length = plants.length;
    if (changed) {
      mesh.count = plants.length;
      mesh.visible = plants.length > 0;
      mesh.boundingSphere = null;
      mesh.instanceMatrix.needsUpdate = true;
    }
    return changed;
  }

  function updatePreview(preview) {
    if (!preview) {
      if (!previousPreview) return false;
      marker.visible = previewMesh.visible = false;
      previousPreview = undefined;
      return true;
    }
    const asset = loaded.get(preview.cardId);
    if (!asset) {
      prepare(preview.cardId);
      return updatePreview(undefined);
    }
    if (samePlant(previousPreview, preview) && previousPreview.blocked === preview.blocked) return false;
    if (!previewMesh) {
      previewMesh = new THREE.Mesh(asset.mesh.geometry, ghostMaterial);
      previewMesh.name = 'Plant placement preview';
      previewMesh.renderOrder=100;
      group.add(previewMesh);
    }
    previewMesh.geometry = asset.mesh.geometry;
    previewMesh.material = preview.cardId === 'coconut' ? palm.preview : ghostMaterial;
    plantTransform(preview);
    previewMesh.position.copy(position);
    previewMesh.quaternion.copy(rotation);
    previewMesh.scale.copy(scale);
    marker.position.copy(position);
    marker.scale.setScalar(Math.max(8,preview.height*.15));
    markerMaterial.color.set(preview.blocked ? 0xf63222 : 0x21c77c);
    slash.visible=Boolean(preview.blocked);
    marker.visible = previewMesh.visible = true;
    previousPreview = {...preview};
    return true;
  }

  function redraw() {
    const {plants = [], preview, camera, reduced} = latest;
    let visible = plants.filter(plant => validPlant(plant) && !failed.has(plant.cardId));
    if (camera) {
      worldToClip.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      frustum.setFromProjectionMatrix(worldToClip, camera.coordinateSystem, camera.reversedDepth);
      visible = visible.filter(plant => {
        estimate.center.set(plant.x, -plant.y, plant.z + plant.height * .5);
        estimate.radius = plant.height;
        return frustum.intersectsSphere(estimate);
      });
      if (visible.length > maxVisible) {
        // In a dense view, keep the stems nearest the camera and skip excess instances.
        const distance = ({x,y,z}) => position.set(x, -y, z).distanceToSquared(camera.position);
        visible.sort((a, b) => distance(a) - distance(b));
      }
    }

    const bySpecies = new Map();
    const shadowPlants = [];
    const now = performance.now();
    let growing = false;
    for (let plant of visible.slice(0, maxVisible)) {
      if (!loaded.has(plant.cardId)) { prepare(plant.cardId); continue; }
      const progress = reduced || plant.growSince === undefined ? 1 : Math.min(1, Math.max(0,(now-plant.growSince)/360));
      if (progress < 1) {
        growing = true;
        const ease = 1 - (1-progress)**3;
        plant = {...plant, height:plant.height*(.08+.92*ease), z:plant.z-3*(1-ease)};
      }
      if (!bySpecies.has(plant.cardId)) bySpecies.set(plant.cardId, []);
      bySpecies.get(plant.cardId).push(plant);
      shadowPlants.push(plant);
    }
    if (growing) invalidate?.();
    let changed = updatePreview(validPlant(preview) ? preview : undefined);
    for (const [id, {mesh, prior}] of loaded) {
      changed = writeBatch(mesh, bySpecies.get(id) ?? [], prior, (plant, index) => {
        mesh.setMatrixAt(index, plantTransform(plant));
      }) || changed;
    }
    return writeBatch(shadow, shadowPlants, previousShadows, (plant, index) => {
      position.set(plant.x, -plant.y, plant.z + .07);
      rotation.identity();
      scale.set(plant.height * .30, plant.height * .24, 1);
      shadow.setMatrixAt(index, matrix.compose(position, rotation, scale));
    }) || changed;
  }

  function update(next) {
    if (disposed) return false;
    latest = next;
    return redraw();
  }

  function react(view,cards,now) {
    return contact.react(view,cards,now,loaded,latest.reduced,plantTransform);
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    controller.abort();
    group.clear();
    contact.dispose();
    for (const {mesh} of loaded.values()) {
      mesh.dispose();
      mesh.geometry.dispose();
    }
    marker.geometry.dispose();
    slash.geometry.dispose();
    markerMaterial.dispose();
    shadow.dispose();
    shadowGeometry.dispose();
    texture.dispose();
    material.dispose();
    palm?.dispose();
    ghostMaterial.dispose();
    shadowMaterial.dispose();
    loaded.clear();
    pending.clear();
    failed.clear();
  }

  function pick(ray) {
    const hits = [];
    for (const {mesh,prior} of loaded.values()) {
      if (!mesh.visible) continue;
      for (const hit of ray.intersectObject(mesh,false)) {
        const plant = prior[hit.instanceId];
        if (plant && plant.origin !== 'auto') hits.push({plant,distance:hit.distance});
      }
    }
    return hits.sort((a,b) => a.distance-b.distance)[0];
  }

  return {group, load, update, react, pick, dispose, batches:loaded};
}
