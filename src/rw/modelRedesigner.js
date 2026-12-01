import * as THREE from 'three';

/**
 * Procedurally redesigns and upgrades GTA III low-poly vehicles and peds
 * in Three.js with high-poly 3D wheels (alloy rims + brake discs + calipers),
 * glowing LED headlights/taillights, and enhanced material differentiation.
 */
export function redesignModel(group, options = {}) {
  const { isVehicle = false, enabled = true } = options;
  if (!enabled || !group) return { addedTriangles: 0 };

  let addedTriangles = 0;

  if (isVehicle) {
    addedTriangles += upgradeVehicleWheels(group);
    addedTriangles += addVehicleLedLights(group);
  } else {
    upgradePedMaterials(group);
  }

  return { addedTriangles };
}

function createHighPolyWheel(radius, width, isLeftSide) {
  const wheelGroup = new THREE.Group();

  // High-poly rounded rubber tire
  const tireGeom = new THREE.TorusGeometry(radius * 0.72, radius * 0.28, 18, 36);
  tireGeom.rotateY(Math.PI / 2);
  // Stretch slightly to match wheel width
  const widthScale = Math.max(0.6, width / (radius * 0.56));
  tireGeom.scale(widthScale, 1, 1);
  const tireMat = new THREE.MeshStandardMaterial({
    color: 0x16181d,
    roughness: 0.78,
    metalness: 0.08,
  });
  const tireMesh = new THREE.Mesh(tireGeom, tireMat);
  tireMesh.castShadow = true;
  tireMesh.receiveShadow = true;
  wheelGroup.add(tireMesh);

  // Inner tire sidewall cylinder
  const wallGeom = new THREE.CylinderGeometry(radius * 0.68, radius * 0.68, width * 0.85, 28);
  wallGeom.rotateZ(Math.PI / 2);
  const wallMesh = new THREE.Mesh(wallGeom, tireMat);
  wheelGroup.add(wallMesh);

  // Metallic alloy rim barrel
  const rimMat = new THREE.MeshPhysicalMaterial({
    color: 0xd8dee9,
    roughness: 0.16,
    metalness: 0.92,
    clearcoat: 0.8,
    envMapIntensity: 2.0,
  });
  const barrelGeom = new THREE.CylinderGeometry(radius * 0.54, radius * 0.54, width * 0.88, 28, 1, true);
  barrelGeom.rotateZ(Math.PI / 2);
  wheelGroup.add(new THREE.Mesh(barrelGeom, rimMat));

  // Center hub
  const hubGeom = new THREE.CylinderGeometry(radius * 0.14, radius * 0.14, width * 0.92, 16);
  hubGeom.rotateZ(Math.PI / 2);
  wheelGroup.add(new THREE.Mesh(hubGeom, rimMat));

  // 5-spoke sport alloy spokes
  const spokeCount = 5;
  const spokeOffset = (isLeftSide ? -1 : 1) * width * 0.36;
  const spokeGeom = new THREE.BoxGeometry(width * 0.14, radius * 0.44, radius * 0.08);
  for (let i = 0; i < spokeCount; i++) {
    const angle = (i / spokeCount) * Math.PI * 2;
    const spoke = new THREE.Mesh(spokeGeom, rimMat);
    spoke.position.x = spokeOffset;
    spoke.position.y = Math.cos(angle) * radius * 0.32;
    spoke.position.z = Math.sin(angle) * radius * 0.32;
    spoke.rotation.x = angle;
    wheelGroup.add(spoke);
  }

  // Brake disc + red caliper inside
  const discMat = new THREE.MeshStandardMaterial({
    color: 0x8b949e,
    roughness: 0.3,
    metalness: 0.85,
  });
  const discGeom = new THREE.CylinderGeometry(radius * 0.4, radius * 0.4, width * 0.12, 24);
  discGeom.rotateZ(Math.PI / 2);
  const disc = new THREE.Mesh(discGeom, discMat);
  disc.position.x = (isLeftSide ? -1 : 1) * width * 0.12;
  wheelGroup.add(disc);

  const caliperMat = new THREE.MeshStandardMaterial({
    color: 0xe63946,
    roughness: 0.25,
    metalness: 0.4,
  });
  const caliper = new THREE.Mesh(
    new THREE.BoxGeometry(width * 0.2, radius * 0.16, radius * 0.12),
    caliperMat
  );
  caliper.position.set((isLeftSide ? -1 : 1) * width * 0.14, radius * 0.26, radius * 0.2);
  wheelGroup.add(caliper);

  return wheelGroup;
}

function upgradeVehicleWheels(group) {
  let added = 0;
  // Find bounding box of vehicle to locate wheel positions
  const box = new THREE.Box3().setFromObject(group);
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());

  // Heuristic: meshes near the bottom corners with small bounding boxes and names/textures or aspect
  const wheelMeshes = [];
  group.traverse((obj) => {
    if (!obj.isMesh) return;
    const mBox = new THREE.Box3().setFromObject(obj);
    const mSize = mBox.getSize(new THREE.Vector3());
    const mCenter = mBox.getCenter(new THREE.Vector3());
    const isNearBottom = mCenter.y < box.min.y + size.y * 0.45;
    const isWheelSized = mSize.y > 0.35 && mSize.y < 1.15 && Math.abs(mSize.y - mSize.z) < 0.25 && mSize.x < 0.6;
    if (isNearBottom && isWheelSized) {
      wheelMeshes.push({ mesh: obj, mBox, mSize, mCenter });
    }
  });

  for (const w of wheelMeshes) {
    const radius = Math.max(w.mSize.y, w.mSize.z) * 0.5;
    const width = Math.max(w.mSize.x, 0.22);
    const isLeft = w.mCenter.x < center.x;

    // Hide original low-poly octagonal wheel
    w.mesh.visible = false;

    const hdWheel = createHighPolyWheel(radius, width, isLeft);
    // Position in group local space
    const localPos = group.worldToLocal(w.mCenter.clone());
    hdWheel.position.copy(localPos);
    // Align with group's Z-up orientation (group has rotation.x = -PI/2)
    hdWheel.rotation.x = Math.PI / 2;
    group.add(hdWheel);

    hdWheel.traverse((c) => {
      if (c.isMesh && c.geometry) {
        const cnt = c.geometry.index ? c.geometry.index.count : c.geometry.attributes.position.count;
        added += cnt / 3;
      }
    });
  }

  return added;
}

function addVehicleLedLights(group) {
  const box = new THREE.Box3().setFromObject(group);
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());

  // GTA III vehicles face +Y in local space (which becomes -Z in world space)
  const frontZ = box.min.z + size.z * 0.04;
  const rearZ = box.max.z - size.z * 0.03;
  const lightY = box.min.y + size.y * 0.38;
  const offsetX = size.x * 0.34;

  const headMat = new THREE.MeshBasicMaterial({ color: 0xeaf6ff });
  const tailMat = new THREE.MeshBasicMaterial({ color: 0xff1e2d });
  const bulbGeom = new THREE.SphereGeometry(0.075, 16, 12);
  bulbGeom.scale(1.4, 0.7, 0.6);

  let added = 0;

  for (const side of [-1, 1]) {
    const headWorld = new THREE.Vector3(center.x + side * offsetX, lightY, frontZ);
    const headMesh = new THREE.Mesh(bulbGeom, headMat);
    headMesh.position.copy(group.worldToLocal(headWorld));
    group.add(headMesh);

    const tailWorld = new THREE.Vector3(center.x + side * offsetX, lightY + 0.04, rearZ);
    const tailMesh = new THREE.Mesh(bulbGeom, tailMat);
    tailMesh.position.copy(group.worldToLocal(tailWorld));
    group.add(tailMesh);

    added += (bulbGeom.index.count / 3) * 2;
  }

  return added;
}

function upgradePedMaterials(group) {
  group.traverse((obj) => {
    if (!obj.isMesh) return;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const m of mats) {
      if (!m) continue;
      m.roughness = 0.62;
      m.metalness = 0.05;
      m.envMapIntensity = 1.25;
      m.needsUpdate = true;
    }
  });
}
