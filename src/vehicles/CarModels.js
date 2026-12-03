import * as THREE from 'three';

const geometryCache = new Map();

function getCachedGeo(key, factory) {
  if (!geometryCache.has(key)) {
    geometryCache.set(key, factory());
  }
  return geometryCache.get(key);
}

/**
 * Creates a smooth high-poly automotive lower-body profile (with wheel arch cutouts)
 * extruded along the X axis and centered on X = 0.
 * Shape coordinates: shapeX = +Z (rear to front: -2.1 front to +2.1 rear), shapeY = Y.
 */
function buildBodyGeometry(variant) {
  return getCachedGeo(`body_${variant}`, () => {
    const isSport = variant === 'sport';
    const isCompact = variant === 'compact';

    const frontZ = isCompact ? -1.98 : -2.14;
    const rearZ = isCompact ? 1.98 : 2.14;
    const fArchZ = -1.28;
    const rArchZ = 1.28;
    const archR = 0.42;
    const sillY = -0.27;
    const beltY = isSport ? 0.16 : 0.22;
    const noseY = isSport ? -0.02 : 0.06;
    const hoodY = isSport ? 0.15 : 0.21;
    const trunkY = isSport ? 0.22 : isCompact ? 0.28 : 0.23;

    const s = new THREE.Shape();
    // Start at front bottom chin
    s.moveTo(frontZ + 0.08, sillY + 0.04);
    // Line to front wheel arch start
    s.lineTo(fArchZ - archR, sillY);
    // Smooth front wheel arch cutout (semicircle)
    s.absarc(fArchZ, sillY + 0.02, archR, Math.PI, 0, true);
    // Rocker panel between front & rear wheels
    s.lineTo(rArchZ - archR, sillY);
    // Smooth rear wheel arch cutout
    s.absarc(rArchZ, sillY + 0.02, archR, Math.PI, 0, true);
    // Rear lower valence
    s.lineTo(rearZ - 0.08, sillY + 0.04);
    // Rear bumper & tail curve up to trunk deck
    s.bezierCurveTo(
      rearZ + 0.04, sillY + 0.16,
      rearZ + 0.04, trunkY - 0.14,
      rearZ - 0.06, trunkY
    );
    // Trunk deck / rear haunch
    s.bezierCurveTo(
      rearZ - 0.42, trunkY + 0.03,
      1.05, beltY + 0.05,
      0.75, beltY + 0.02
    );
    // Beltline along doors
    s.lineTo(-0.78, beltY);
    // Sculpted curved hood sloping to nose
    s.bezierCurveTo(
      -1.25, hoodY + 0.02,
      -1.72, hoodY - 0.03,
      frontZ + 0.08, noseY
    );
    // Front nose grille curve down to chin
    s.bezierCurveTo(
      frontZ - 0.04, noseY - 0.1,
      frontZ - 0.03, sillY + 0.12,
      frontZ + 0.08, sillY + 0.04
    );

    const width = isSport ? 1.84 : 1.78;
    const geo = new THREE.ExtrudeGeometry(s, {
      depth: width,
      bevelEnabled: true,
      bevelThickness: 0.11,
      bevelSize: 0.07,
      bevelSegments: 4,
      curveSegments: 16,
    });
    // Center along extrusion depth (currently Z) then rotate so extrusion is along X,
    // shapeX maps to +Z (front=-Z, rear=+Z), shapeY maps to +Y.
    geo.translate(0, 0, -width / 2);
    geo.rotateY(-Math.PI / 2);
    geo.computeVertexNormals();
    return geo;
  });
}

/**
 * Creates a smooth curved automotive cabin/greenhouse (windshield, roof arch, C-pillar)
 * narrower than the lower body for realistic automotive tumblehome.
 */
function buildCabinGeometry(variant) {
  return getCachedGeo(`cabin_${variant}`, () => {
    const isSport = variant === 'sport';
    const isCompact = variant === 'compact';

    const baseY = isSport ? 0.13 : 0.19;
    const roofY = isSport ? 0.56 : 0.68;
    const frontBaseZ = isSport ? -0.78 : -0.82;
    const frontRoofZ = isSport ? -0.18 : -0.32;
    const rearRoofZ = isSport ? 0.72 : isCompact ? 1.15 : 0.88;
    const rearBaseZ = isSport ? 1.56 : isCompact ? 1.76 : 1.44;

    const s = new THREE.Shape();
    s.moveTo(frontBaseZ, baseY);
    // Raked aerodynamic front windshield (A-pillar)
    s.bezierCurveTo(
      frontBaseZ + 0.18, baseY + 0.2,
      frontRoofZ - 0.2, roofY - 0.02,
      frontRoofZ, roofY
    );
    // Gently arched roof line
    s.bezierCurveTo(
      (frontRoofZ + rearRoofZ) * 0.5, roofY + 0.045,
      rearRoofZ - 0.15, roofY + 0.02,
      rearRoofZ, roofY - 0.01
    );
    // Fastback / C-pillar rear window slope
    s.bezierCurveTo(
      rearRoofZ + 0.25, roofY - 0.12,
      rearBaseZ - 0.15, baseY + 0.18,
      rearBaseZ, baseY
    );
    s.closePath();

    const width = isSport ? 1.38 : 1.44;
    const geo = new THREE.ExtrudeGeometry(s, {
      depth: width,
      bevelEnabled: true,
      bevelThickness: 0.09,
      bevelSize: 0.055,
      bevelSegments: 4,
      curveSegments: 14,
    });
    geo.translate(0, 0, -width / 2);
    geo.rotateY(-Math.PI / 2);
    geo.computeVertexNormals();
    return geo;
  });
}

/**
 * Creates a slightly wider curved glass band wrapping around the cabin greenhouse.
 */
function buildGlassGeometry(variant) {
  return getCachedGeo(`glass_${variant}`, () => {
    const isSport = variant === 'sport';
    const isCompact = variant === 'compact';

    // Protrude cleanly past cabin bevel on front/rear slopes & sides so there is zero
    // z-fighting and dark reflective windshields are 100% visible from every angle.
    const baseY = isSport ? 0.19 : 0.25;
    const roofY = isSport ? 0.52 : 0.63;
    const frontBaseZ = (isSport ? -0.78 : -0.82) - 0.055;
    const frontRoofZ = (isSport ? -0.18 : -0.32) - 0.045;
    const rearRoofZ = (isSport ? 0.72 : isCompact ? 1.15 : 0.88) + 0.045;
    const rearBaseZ = (isSport ? 1.56 : isCompact ? 1.76 : 1.44) + 0.055;

    const s = new THREE.Shape();
    s.moveTo(frontBaseZ, baseY);
    s.bezierCurveTo(
      frontBaseZ + 0.18, baseY + 0.17,
      frontRoofZ - 0.18, roofY - 0.02,
      frontRoofZ, roofY
    );
    s.lineTo(rearRoofZ, roofY);
    s.bezierCurveTo(
      rearRoofZ + 0.22, roofY - 0.1,
      rearBaseZ - 0.14, baseY + 0.15,
      rearBaseZ, baseY
    );
    s.closePath();

    const width = isSport ? 1.52 : 1.58;
    const geo = new THREE.ExtrudeGeometry(s, {
      depth: width,
      bevelEnabled: true,
      bevelThickness: 0.045,
      bevelSize: 0.018,
      bevelSegments: 3,
      curveSegments: 14,
    });
    geo.translate(0, 0, -width / 2);
    geo.rotateY(-Math.PI / 2);
    geo.computeVertexNormals();
    return geo;
  });
}

/**
 * Creates a smooth curved hood bulge/scoop.
 */
function buildHoodGeometry(variant) {
  return getCachedGeo(`hood_${variant}`, () => {
    const isSport = variant === 'sport';
    const geo = new THREE.BoxGeometry(isSport ? 1.34 : 1.46, 0.06, 1.12, 4, 2, 6);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      // Crown the hood subtly across X and taper down toward the front (-Z)
      const crown = Math.cos((x / 0.8) * (Math.PI / 2)) * 0.035;
      const slope = z < 0 ? z * 0.045 : 0;
      pos.setY(i, y + crown + slope);
    }
    geo.computeVertexNormals();
    return geo;
  });
}

/**
 * Creates a rounded sculpted bumper with curved corners.
 */
function buildBumperGeometry() {
  return getCachedGeo('bumper_sculpted', () => {
    const geo = new THREE.BoxGeometry(1.94, 0.2, 0.24, 10, 3, 4);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const edgeT = Math.abs(x) / 0.97;
      // Wrap bumper corners gracefully back toward wheel wells
      const wrap = edgeT * edgeT * 0.09;
      pos.setZ(i, z - Math.sign(z || 1) * wrap * 0.5);
      pos.setY(i, y * (1 - edgeT * edgeT * 0.18));
    }
    geo.computeVertexNormals();
    return geo;
  });
}

/**
 * Creates high-poly wheel parts: rounded tire profile (LatheGeometry), deep alloy barrel,
 * 5 sculpted Y-spokes, brake rotor disc, and brake caliper.
 */
function getWheelGeometries() {
  return getCachedGeo('wheel_parts_hipoly', () => {
    // Rounded tire sidewall profile revolved 28 segments around Y, then rotated to X axis
    const tireProfile = [
      new THREE.Vector2(0.22, -0.13),
      new THREE.Vector2(0.31, -0.145),
      new THREE.Vector2(0.35, -0.115),
      new THREE.Vector2(0.36, -0.06),
      new THREE.Vector2(0.36, 0.06),
      new THREE.Vector2(0.35, 0.115),
      new THREE.Vector2(0.31, 0.145),
      new THREE.Vector2(0.22, 0.13),
    ];
    const tire = new THREE.LatheGeometry(tireProfile, 28);
    tire.rotateZ(Math.PI / 2);

    // Deep alloy rim lip + inner barrel
    const rimProfile = [
      new THREE.Vector2(0.23, -0.125),
      new THREE.Vector2(0.20, -0.12),
      new THREE.Vector2(0.18, -0.04),
      new THREE.Vector2(0.18, 0.04),
      new THREE.Vector2(0.20, 0.12),
      new THREE.Vector2(0.23, 0.125),
    ];
    const rim = new THREE.LatheGeometry(rimProfile, 24);
    rim.rotateZ(Math.PI / 2);

    const hub = new THREE.CylinderGeometry(0.065, 0.075, 0.22, 16);
    hub.rotateZ(Math.PI / 2);

    // Tapered alloy spoke
    const spoke = new THREE.BoxGeometry(0.19, 0.21, 0.042);

    // Metallic brake rotor disc
    const rotor = new THREE.CylinderGeometry(0.175, 0.175, 0.035, 20);
    rotor.rotateZ(Math.PI / 2);

    // Sport brake caliper (sized cleanly to show through 5-spoke rims)
    const caliper = new THREE.BoxGeometry(0.075, 0.13, 0.09);

    return { tire, rim, hub, spoke, rotor, caliper };
  });
}

function getTrimGeometries() {
  return getCachedGeo('trim_parts_hipoly', () => {
    const exhaust = new THREE.CylinderGeometry(0.048, 0.052, 0.28, 14);
    exhaust.rotateX(Math.PI / 2);

    const headlightLens = new THREE.CylinderGeometry(0.07, 0.07, 0.06, 14);
    headlightLens.rotateX(Math.PI / 2);

    const mirrorPod = new THREE.SphereGeometry(0.09, 12, 10);
    mirrorPod.scale(1.15, 0.65, 0.9);

    const fenderFlare = new THREE.TorusGeometry(0.42, 0.048, 10, 20, Math.PI);
    fenderFlare.rotateY(Math.PI / 2);

    const handle = new THREE.BoxGeometry(0.04, 0.035, 0.16);
    const plate = new THREE.BoxGeometry(0.46, 0.13, 0.04);
    const pillar = new THREE.BoxGeometry(1.56, 0.34, 0.08);
    const lightbarDome = new THREE.CapsuleGeometry(0.07, 0.34, 6, 12);
    lightbarDome.rotateZ(Math.PI / 2);

    return {
      exhaust,
      headlightLens,
      mirrorPod,
      fenderFlare,
      handle,
      plate,
      pillar,
      lightbarDome,
    };
  });
}

/**
 * Builds a complete high-poly sculpted automotive mesh hierarchy for a Car instance.
 * Populates `car.chassis`, `car.hoodTrim`, `car.frontBumper`, `car.bodyMat`,
 * `car.glassMat`, `car.headlightMat`, `car.taillightMat`, and the 4 wheel groups.
 */
export function buildHighPolyCarMesh(car, colorHex) {
  car.mesh = new THREE.Group();
  car.proceduralGroup = new THREE.Group();
  car.mesh.add(car.proceduralGroup);

  const upperName = (car.name || 'KURUMA').toUpperCase();
  const isPolice = upperName === 'POLICE';
  const isSport = upperName === 'BANSHEE' || upperName === 'STALLION';
  const isTaxi = upperName === 'TAXI' || upperName === 'CABBIE';
  const isCompact = upperName === 'MANANA';
  const variant = isSport ? 'sport' : isCompact ? 'compact' : 'sedan';

  // Automotive metallic paint & trims
  car.bodyMat = new THREE.MeshStandardMaterial({
    color: isPolice ? '#151920' : colorHex,
    roughness: 0.19,
    metalness: 0.56,
    envMapIntensity: 1.45,
  });
  const bodyMat = car.bodyMat;

  const whitePaintMat = new THREE.MeshStandardMaterial({
    color: '#eceff3',
    roughness: 0.22,
    metalness: 0.35,
    envMapIntensity: 1.25,
  });
  car.glassMat = new THREE.MeshStandardMaterial({
    color: '#122030',
    roughness: 0.07,
    metalness: 0.82,
    envMapIntensity: 1.75,
  });
  const glassMat = car.glassMat;

  const darkTrimMat = new THREE.MeshStandardMaterial({
    color: '#171a20',
    roughness: 0.62,
    metalness: 0.3,
  });
  const grilleMat = new THREE.MeshStandardMaterial({
    color: '#0c0e12',
    roughness: 0.4,
    metalness: 0.72,
  });
  const chromeMat = new THREE.MeshStandardMaterial({
    color: '#d4dce4',
    roughness: 0.14,
    metalness: 0.94,
  });
  const tireMat = new THREE.MeshStandardMaterial({
    color: '#15171b',
    roughness: 0.86,
    metalness: 0.05,
  });
  const alloyMat = new THREE.MeshStandardMaterial({
    color: '#c8d1db',
    roughness: 0.2,
    metalness: 0.88,
  });
  const rotorMat = new THREE.MeshStandardMaterial({
    color: '#7c858f',
    roughness: 0.38,
    metalness: 0.8,
  });
  const caliperMat = new THREE.MeshStandardMaterial({
    color: isSport ? '#f02020' : '#d62f26',
    emissive: '#380606',
    roughness: 0.3,
    metalness: 0.45,
  });
  const plateMat = new THREE.MeshBasicMaterial({ color: '#e8da98' });

  car.headlightMat = new THREE.MeshStandardMaterial({
    color: '#fff8d6',
    emissive: '#ffe48c',
    emissiveIntensity: 2.2,
  });
  car.taillightMat = new THREE.MeshStandardMaterial({
    color: '#f22626',
    emissive: '#e01616',
    emissiveIntensity: 2.1,
  });
  const amberMat = new THREE.MeshStandardMaterial({
    color: '#ff9d1c',
    emissive: '#e07a00',
    emissiveIntensity: 1.3,
  });

  const pg = car.proceduralGroup;
  const trim = getTrimGeometries();

  // 1. High-Poly Sculpted Main Body (ExtrudeGeometry with wheel arches & rounded bevels)
  car.chassis = new THREE.Mesh(buildBodyGeometry(variant), bodyMat);
  car.chassis.castShadow = true;
  car.chassis.receiveShadow = true;
  pg.add(car.chassis);

  // 2. Sculpted Curved Cabin Roof & Greenhouse
  const cabin = new THREE.Mesh(
    buildCabinGeometry(variant),
    isPolice ? whitePaintMat : bodyMat
  );
  cabin.castShadow = true;
  pg.add(cabin);

  // 3. Wraparound Reflective Tinted Glass Canopy + Dark B-Pillars
  const glassCanopy = new THREE.Mesh(buildGlassGeometry(variant), glassMat);
  pg.add(glassCanopy);

  const bPillar = new THREE.Mesh(trim.pillar, darkTrimMat);
  bPillar.scale.x = 1.07;
  bPillar.position.set(0, isSport ? 0.34 : 0.42, 0.22);
  pg.add(bPillar);

  // 4. Sculpted Curved Hood Center Power-Dome
  car.hoodTrim = new THREE.Mesh(buildHoodGeometry(variant), bodyMat);
  car.hoodTrim.position.set(0, isSport ? 0.145 : 0.205, -1.34);
  pg.add(car.hoodTrim);

  // 5. Sculpted Wheel Arch Fender Flares (4 curved torus arches)
  const flarePositions = [
    [-0.95, -0.25, -1.28],
    [0.95, -0.25, -1.28],
    [-0.95, -0.25, 1.28],
    [0.95, -0.25, 1.28],
  ];
  for (const [fx, fy, fz] of flarePositions) {
    const flare = new THREE.Mesh(trim.fenderFlare, isSport ? bodyMat : darkTrimMat);
    flare.position.set(fx, fy, fz);
    pg.add(flare);
  }

  // 6. Side Skirts & Underbody Floor Pan
  const underbody = new THREE.Mesh(
    new THREE.BoxGeometry(1.74, 0.1, 3.6),
    darkTrimMat
  );
  underbody.position.set(0, -0.29, 0);
  pg.add(underbody);

  // 7. Sculpted Front & Rear Bumpers + Radiator Intake Grille
  const frontZ = isCompact ? -2.02 : -2.17;
  const rearZ = isCompact ? 2.02 : 2.17;

  car.frontBumper = new THREE.Mesh(buildBumperGeometry(), darkTrimMat);
  car.frontBumper.position.set(0, -0.19, frontZ + 0.05);
  pg.add(car.frontBumper);

  const rearBumper = new THREE.Mesh(buildBumperGeometry(), darkTrimMat);
  rearBumper.position.set(0, -0.19, rearZ - 0.05);
  rearBumper.rotation.y = Math.PI;
  pg.add(rearBumper);

  const grille = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.19, 0.09), grilleMat);
  grille.position.set(0, -0.02, frontZ + 0.02);
  const gBar1 = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.026, 0.11), chromeMat);
  gBar1.position.set(0, 0.02, frontZ + 0.01);
  const gBar2 = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.026, 0.11), chromeMat);
  gBar2.position.set(0, -0.05, frontZ + 0.01);
  const emblem = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.05, 12), chromeMat);
  emblem.rotation.x = Math.PI / 2;
  emblem.position.set(0, -0.015, frontZ - 0.01);
  pg.add(grille, gBar1, gBar2, emblem);

  // 8. Aerodynamic Side Mirrors & Chrome Door Handles
  const mirrorY = isSport ? 0.25 : 0.31;
  const mirrorL = new THREE.Mesh(trim.mirrorPod, isPolice ? whitePaintMat : bodyMat);
  mirrorL.position.set(-0.98, mirrorY, -0.58);
  const mirrorR = new THREE.Mesh(trim.mirrorPod, isPolice ? whitePaintMat : bodyMat);
  mirrorR.position.set(0.98, mirrorY, -0.58);
  pg.add(mirrorL, mirrorR);

  for (const sx of [-0.99, 0.99]) {
    const hFront = new THREE.Mesh(trim.handle, chromeMat);
    hFront.position.set(sx, isSport ? 0.08 : 0.13, -0.02);
    pg.add(hFront);
    if (!isSport && !isCompact) {
      const hRear = new THREE.Mesh(trim.handle, chromeMat);
      hRear.position.set(sx, 0.13, 0.68);
      pg.add(hRear);
    }
  }

  // 9. Dual / Quad Chrome Exhaust Tips
  const exhaustOffsets = isSport ? [-0.62, -0.46, 0.46, 0.62] : [-0.52, 0.52];
  for (const ex of exhaustOffsets) {
    const pipe = new THREE.Mesh(trim.exhaust, chromeMat);
    pipe.position.set(ex, -0.24, rearZ + 0.04);
    pg.add(pipe);
  }

  // 10. Front & Rear License Plates
  const frontPlate = new THREE.Mesh(trim.plate, plateMat);
  frontPlate.position.set(0, -0.19, frontZ - 0.08);
  const rearPlate = new THREE.Mesh(trim.plate, plateMat);
  rearPlate.position.set(0, -0.05, rearZ + 0.09);
  pg.add(frontPlate, rearPlate);

  // 11. Variant-Specific High-Detail Trims
  if (isPolice) {
    // Classic LCPD White Side Doors
    const doorBand = new THREE.Mesh(
      new THREE.BoxGeometry(2.01, 0.42, 1.72),
      whitePaintMat
    );
    doorBand.position.set(0, -0.03, 0.08);
    pg.add(doorBand);

    // Heavy LCPD Steel Push-Bar (Bullbar)
    const pushLeft = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.38, 0.18), darkTrimMat);
    pushLeft.position.set(-0.42, -0.08, frontZ - 0.1);
    const pushRight = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.38, 0.18), darkTrimMat);
    pushRight.position.set(0.42, -0.08, frontZ - 0.1);
    const pushCross1 = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.92, 10), darkTrimMat);
    pushCross1.rotation.z = Math.PI / 2;
    pushCross1.position.set(0, 0.03, frontZ - 0.14);
    const pushCross2 = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.92, 10), darkTrimMat);
    pushCross2.rotation.z = Math.PI / 2;
    pushCross2.position.set(0, -0.16, frontZ - 0.14);
    pg.add(pushLeft, pushRight, pushCross1, pushCross2);

    // Aerodynamic Capsule Red/White/Blue Roof Lightbar
    const barMount = new THREE.Mesh(new THREE.BoxGeometry(1.08, 0.05, 0.2), darkTrimMat);
    barMount.position.set(0, 0.74, 0.18);
    car.policeRedMat = new THREE.MeshBasicMaterial({ color: '#ff2424' });
    const redPod = new THREE.Mesh(trim.lightbarDome, car.policeRedMat);
    redPod.position.set(-0.34, 0.8, 0.18);
    car.policeBlueMat = new THREE.MeshBasicMaterial({ color: '#2488ff' });
    const bluePod = new THREE.Mesh(trim.lightbarDome, car.policeBlueMat);
    bluePod.position.set(0.34, 0.8, 0.18);
    const whitePod = new THREE.Mesh(
      new THREE.BoxGeometry(0.18, 0.12, 0.14),
      new THREE.MeshBasicMaterial({ color: '#ffffff' })
    );
    whitePod.position.set(0, 0.8, 0.18);
    pg.add(barMount, redPod, bluePod, whitePod);
  } else if (isTaxi) {
    // Illuminated Liberty Cab Roof Sign
    const taxiBase = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.05, 0.24), darkTrimMat);
    taxiBase.position.set(0, 0.74, 0.18);
    const taxiSign = new THREE.Mesh(
      new THREE.BoxGeometry(0.56, 0.16, 0.2),
      new THREE.MeshStandardMaterial({
        color: '#ffe14d',
        emissive: '#ffbe00',
        emissiveIntensity: 1.5,
      })
    );
    taxiSign.position.set(0, 0.84, 0.18);
    pg.add(taxiBase, taxiSign);
  } else if (isSport) {
    // Dual Center Racing Stripes + Sculpted Hood Vent + High Rear Spoiler Wing
    for (const sx of [-0.14, 0.14]) {
      const hoodStripe = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.015, 1.3), whitePaintMat);
      hoodStripe.position.set(sx, 0.21, -1.42);
      hoodStripe.rotation.x = 0.06;
      const roofStripe = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.015, 1.0), whitePaintMat);
      roofStripe.position.set(sx, 0.63, 0.24);
      pg.add(hoodStripe, roofStripe);
    }
    const hoodScoop = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.07, 0.56), grilleMat);
    hoodScoop.position.set(0, 0.22, -1.22);
    const wingBlade = new THREE.Mesh(new THREE.BoxGeometry(1.82, 0.055, 0.28), bodyMat);
    wingBlade.position.set(0, 0.45, 1.94);
    wingBlade.rotation.x = 0.08;
    const endPlateGeo = new THREE.BoxGeometry(0.04, 0.16, 0.34);
    const epL = new THREE.Mesh(endPlateGeo, bodyMat);
    epL.position.set(-0.91, 0.45, 1.94);
    const epR = new THREE.Mesh(endPlateGeo, bodyMat);
    epR.position.set(0.91, 0.45, 1.94);
    const strutGeo = new THREE.BoxGeometry(0.06, 0.22, 0.16);
    const stL = new THREE.Mesh(strutGeo, darkTrimMat);
    stL.position.set(-0.56, 0.32, 1.92);
    const stR = new THREE.Mesh(strutGeo, darkTrimMat);
    stR.position.set(0.56, 0.32, 1.92);
    pg.add(hoodScoop, wingBlade, epL, epR, stL, stR);
  }

  // 12. Twin Recessed Round Projector Headlights & Wraparound Taillights (on car.mesh)
  const hlY = isSport ? -0.01 : 0.03;
  for (const side of [-1, 1]) {
    const housing = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.15, 0.08), grilleMat);
    housing.position.set(side * 0.66, hlY, frontZ + 0.04);
    const outerLamp = new THREE.Mesh(trim.headlightLens, car.headlightMat);
    outerLamp.position.set(side * 0.74, hlY, frontZ + 0.01);
    const innerLamp = new THREE.Mesh(trim.headlightLens, car.headlightMat);
    innerLamp.scale.set(0.82, 0.82, 1);
    innerLamp.position.set(side * 0.56, hlY, frontZ + 0.01);
    const turnSignal = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.09, 0.07), amberMat);
    turnSignal.position.set(side * 0.88, hlY - 0.02, frontZ + 0.07);
    car.mesh.add(housing, outerLamp, innerLamp, turnSignal);

    const tlHousing = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.16, 0.1), grilleMat);
    tlHousing.position.set(side * 0.64, hlY + 0.05, rearZ + 0.03);
    const tlLens = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.105, 0.08), car.taillightMat);
    tlLens.position.set(side * 0.64, hlY + 0.065, rearZ + 0.065);
    const tlAmber = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.06, 0.08), amberMat);
    tlAmber.position.set(side * 0.78, hlY + 0.01, rearZ + 0.065);
    car.mesh.add(tlHousing, tlLens, tlAmber);
  }

  car.headlightBeam = null;

  // 13. High-Poly 5-Spoke Deep-Dish Alloy Wheels with Brake Rotors & Red Calipers
  const wg = getWheelGeometries();
  const makeWheel = (x, z) => {
    const steerPivot = new THREE.Group();
    steerPivot.position.set(x, -0.25, z);

    // Non-spinning brake caliper attached to steering knuckle (visible through 5 spokes)
    const caliper = new THREE.Mesh(wg.caliper, caliperMat);
    caliper.position.set(x < 0 ? -0.025 : 0.025, 0.04, z < 0 ? 0.11 : -0.11);
    steerPivot.add(caliper);

    const spinGroup = new THREE.Group();
    const tire = new THREE.Mesh(wg.tire, tireMat);
    const rim = new THREE.Mesh(wg.rim, alloyMat);
    const hub = new THREE.Mesh(wg.hub, chromeMat);
    const rotor = new THREE.Mesh(wg.rotor, rotorMat);
    rotor.position.x = x < 0 ? 0.03 : -0.03;
    spinGroup.add(tire, rim, hub, rotor);

    // 5 sculpted radial spokes
    for (let k = 0; k < 5; k++) {
      const angle = (k / 5) * Math.PI * 2;
      const spoke = new THREE.Mesh(wg.spoke, alloyMat);
      spoke.position.set(
        x < 0 ? -0.04 : 0.04,
        Math.cos(angle) * 0.11,
        Math.sin(angle) * 0.11
      );
      spoke.rotation.x = angle;
      spinGroup.add(spoke);
    }

    steerPivot.add(spinGroup);
    car.mesh.add(steerPivot);
    return { steerPivot, spinGroup };
  };

  const wheelTrack = isSport ? 0.94 : 0.91;
  car.frontLeftWheel = makeWheel(-wheelTrack, -1.28);
  car.frontRightWheel = makeWheel(wheelTrack, -1.28);
  car.rearLeftWheel = makeWheel(-wheelTrack, 1.28);
  car.rearRightWheel = makeWheel(wheelTrack, 1.28);

  car.scene.add(car.mesh);
}
