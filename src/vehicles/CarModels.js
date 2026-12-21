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
  return getCachedGeo(`body_${variant}_v2`, () => {
    const isFerrari = variant === 'ferrari';
    const isAventador = variant === 'aventador';
    const isMclaren = variant === 'mclaren';
    const isUrus = variant === 'urus';
    const isHummer = variant === 'hummer';
    const isSuper = variant === 'supercar' || isFerrari || isAventador || isMclaren;
    const isSport = variant === 'sport' || isSuper;
    const isCompact = variant === 'compact';
    const isPickup = variant === 'pickup';
    const isSuv = variant === 'suv' || isPickup || isUrus || isHummer;
    const isVan = variant === 'van';

    const frontZ = isCompact ? -1.96 : isAventador || isFerrari ? -2.28 : isSuper ? -2.22 : isUrus ? -2.2 : -2.14;
    const rearZ = isCompact ? 1.96 : isAventador || isFerrari ? 2.26 : isSuper ? 2.22 : isUrus ? 2.2 : isVan ? 2.24 : 2.14;
    const fArchZ = -1.28;
    const rArchZ = 1.28;
    const archR = isHummer ? 0.49 : isUrus ? 0.47 : isSuv ? 0.46 : 0.42;
    const sillY = isAventador ? -0.33 : isFerrari || isMclaren ? -0.31 : isSuper ? -0.29 : isHummer ? -0.18 : isUrus ? -0.2 : isSuv ? -0.22 : -0.27;
    const beltY = isAventador ? 0.05 : isFerrari || isMclaren ? 0.08 : isSuper ? 0.12 : isSport ? 0.16 : isHummer ? 0.36 : isUrus ? 0.29 : isSuv ? 0.30 : isVan ? 0.34 : 0.22;
    const noseY = isAventador ? -0.15 : isFerrari || isMclaren ? -0.10 : isSuper ? -0.07 : isSport ? -0.02 : isHummer ? 0.28 : isUrus ? 0.12 : isSuv ? 0.16 : isVan ? 0.14 : 0.06;
    const hoodY = isAventador ? 0.02 : isFerrari || isMclaren ? 0.05 : isSuper ? 0.10 : isSport ? 0.15 : isHummer ? 0.34 : isUrus ? 0.25 : isSuv ? 0.29 : isVan ? 0.26 : 0.21;
    const trunkY = isAventador ? 0.18 : isFerrari || isMclaren ? 0.22 : isSuper ? 0.24 : isSport ? 0.22 : isHummer ? 0.38 : isUrus ? 0.35 : isSuv ? 0.32 : isVan ? 0.36 : isCompact ? 0.28 : 0.23;

    const s = new THREE.Shape();
    s.moveTo(frontZ + 0.08, sillY + 0.04);
    s.lineTo(fArchZ - archR, sillY);
    s.absarc(fArchZ, sillY + 0.02, archR, Math.PI, 0, true);
    s.lineTo(rArchZ - archR, sillY);
    s.absarc(rArchZ, sillY + 0.02, archR, Math.PI, 0, true);
    s.lineTo(rearZ - 0.08, sillY + 0.04);
    s.bezierCurveTo(
      rearZ + 0.04, sillY + 0.16,
      rearZ + 0.04, trunkY - 0.14,
      rearZ - 0.06, trunkY
    );
    s.bezierCurveTo(
      rearZ - 0.42, trunkY + 0.03,
      1.05, beltY + 0.05,
      0.75, beltY + 0.02
    );
    s.lineTo(-0.78, beltY);
    s.bezierCurveTo(
      -1.25, hoodY + 0.02,
      -1.72, hoodY - 0.03,
      frontZ + 0.08, noseY
    );
    s.bezierCurveTo(
      frontZ - 0.04, noseY - 0.1,
      frontZ - 0.03, sillY + 0.12,
      frontZ + 0.08, sillY + 0.04
    );

    const width = isHummer ? 2.02 : isUrus || isAventador ? 1.96 : isFerrari || isMclaren ? 1.92 : isSport ? 1.86 : 1.78;
    const geo = new THREE.ExtrudeGeometry(s, {
      depth: width,
      bevelEnabled: true,
      bevelThickness: 0.12,
      bevelSize: 0.075,
      bevelSegments: 10,
      curveSegments: 48,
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
  return getCachedGeo(`cabin_${variant}_v2`, () => {
    const isFerrari = variant === 'ferrari';
    const isAventador = variant === 'aventador';
    const isMclaren = variant === 'mclaren';
    const isUrus = variant === 'urus';
    const isHummer = variant === 'hummer';
    const isSuper = variant === 'supercar' || isFerrari || isAventador || isMclaren;
    const isSport = variant === 'sport' || isSuper;
    const isCompact = variant === 'compact';
    const isPickup = variant === 'pickup';
    const isSuv = variant === 'suv';
    const isVan = variant === 'van';

    const baseY = isAventador ? 0.03 : isFerrari || isMclaren ? 0.06 : isSuper ? 0.09 : isSport ? 0.13 : isHummer ? 0.33 : isUrus ? 0.26 : isSuv || isPickup ? 0.27 : isVan ? 0.31 : 0.19;
    const roofY = isAventador ? 0.39 : isFerrari || isMclaren ? 0.44 : isSuper ? 0.48 : isSport ? 0.56 : isHummer ? 0.96 : isUrus ? 0.80 : isSuv || isPickup ? 0.90 : isVan ? 1.08 : 0.68;
    const frontBaseZ = isAventador ? -1.16 : isFerrari || isMclaren ? -1.04 : isSuper ? -0.96 : isSport ? -0.78 : isHummer ? -0.72 : isUrus ? -0.92 : isVan ? -1.25 : -0.82;
    const frontRoofZ = isAventador ? -0.26 : isFerrari || isMclaren ? -0.22 : isSuper ? -0.26 : isSport ? -0.18 : isHummer ? -0.58 : isUrus ? -0.26 : isSuv || isPickup ? -0.45 : isVan ? -0.88 : -0.32;
    const rearRoofZ = isAventador ? 0.40 : isFerrari || isMclaren ? 0.42 : isSuper ? 0.52 : isSport ? 0.72 : isHummer ? 1.85 : isUrus ? 0.98 : isPickup ? 0.45 : isSuv ? 1.62 : isVan ? 2.04 : isCompact ? 1.15 : 0.88;
    const rearBaseZ = isAventador ? 1.78 : isFerrari || isMclaren ? 1.62 : isSuper ? 1.72 : isSport ? 1.56 : isHummer ? 2.02 : isUrus ? 1.98 : isPickup ? 0.56 : isSuv ? 1.90 : isVan ? 2.14 : isCompact ? 1.76 : 1.44;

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

    const width = isFerrari ? 1.36 : isUrus ? 1.50 : isSport ? 1.38 : 1.44;
    const geo = new THREE.ExtrudeGeometry(s, {
      depth: width,
      bevelEnabled: true,
      bevelThickness: 0.095,
      bevelSize: 0.058,
      bevelSegments: 5,
      curveSegments: 20,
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
    const isFerrari = variant === 'ferrari';
    const isUrus = variant === 'urus';
    const isSuper = variant === 'supercar' || isFerrari;
    const isSport = variant === 'sport' || isSuper;
    const isCompact = variant === 'compact';
    const isPickup = variant === 'pickup';
    const isSuv = variant === 'suv';
    const isVan = variant === 'van';

    const baseY = isFerrari ? 0.11 : isSuper ? 0.14 : isSport ? 0.19 : isUrus ? 0.32 : isSuv || isPickup ? 0.34 : isVan ? 0.38 : 0.25;
    const roofY = isFerrari ? 0.40 : isSuper ? 0.44 : isSport ? 0.52 : isUrus ? 0.74 : isSuv || isPickup ? 0.82 : isVan ? 0.84 : 0.63;
    const frontBaseZ = (isFerrari ? -1.04 : isSuper ? -0.96 : isSport ? -0.78 : isUrus ? -0.92 : isVan ? -1.25 : -0.82) - 0.055;
    const frontRoofZ = (isFerrari ? -0.22 : isSuper ? -0.26 : isSport ? -0.18 : isUrus ? -0.26 : isSuv || isPickup ? -0.45 : isVan ? -0.88 : -0.32) - 0.045;
    const rearRoofZ = (isFerrari ? 0.42 : isSuper ? 0.52 : isSport ? 0.72 : isUrus ? 0.98 : isPickup ? 0.45 : isSuv ? 1.62 : isVan ? 0.15 : isCompact ? 1.15 : 0.88) + 0.045;
    const rearBaseZ = (isFerrari ? 1.62 : isSuper ? 1.72 : isSport ? 1.56 : isUrus ? 1.98 : isPickup ? 0.56 : isSuv ? 1.90 : isVan ? 0.22 : isCompact ? 1.76 : 1.44) + 0.055;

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

    const width = isFerrari ? 1.50 : isUrus ? 1.64 : isSport ? 1.52 : 1.58;
    const geo = new THREE.ExtrudeGeometry(s, {
      depth: width,
      bevelEnabled: true,
      bevelThickness: 0.048,
      bevelSize: 0.02,
      bevelSegments: 8,
      curveSegments: 40,
    });
    geo.translate(0, 0, -width / 2);
    geo.rotateY(-Math.PI / 2);
    geo.computeVertexNormals();
    return geo;
  });
}

/**
 * Creates a high-poly sculpted hood with power-bulges & aerodynamic creases.
 */
function buildHoodGeometry(variant) {
  return getCachedGeo(`hood_${variant}_v2`, () => {
    const isSport = variant === 'sport' || variant === 'supercar' || variant === 'ferrari';
    const isUrus = variant === 'urus';
    const geo = new THREE.BoxGeometry(isSport ? 1.38 : isUrus ? 1.54 : 1.46, 0.065, 1.16, 18, 3, 18);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const crown = Math.cos((x / 0.82) * (Math.PI / 2)) * 0.04;
      // Sculpted twin character creases on exotic/Lamborghini/Ferrari hoods
      const crease = isUrus || isSport ? Math.exp(-Math.pow((Math.abs(x) - 0.36) / 0.12, 2)) * 0.028 : 0;
      const slope = z < 0 ? z * (isSport ? 0.06 : 0.045) : 0;
      pos.setY(i, y + crown + crease + slope);
    }
    geo.computeVertexNormals();
    return geo;
  });
}

/**
 * Creates a rounded high-poly sculpted bumper with curved corners.
 */
function buildBumperGeometry() {
  return getCachedGeo('bumper_sculpted_v2', () => {
    const geo = new THREE.BoxGeometry(1.96, 0.21, 0.25, 24, 5, 8);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const edgeT = Math.abs(x) / 0.98;
      const wrap = edgeT * edgeT * 0.1;
      pos.setZ(i, z - Math.sign(z || 1) * wrap * 0.5);
      pos.setY(i, y * (1 - edgeT * edgeT * 0.18));
    }
    geo.computeVertexNormals();
    return geo;
  });
}

/**
 * Creates ultra-high-poly wheel parts: 48-seg rounded tire profile, 40-seg deep alloy barrel,
 * sculpted alloy spokes, 36-seg drilled brake rotor disc, and Brembo brake caliper.
 */
function getWheelGeometries() {
  return getCachedGeo('wheel_parts_hipoly_v4', () => {
    const tireProfile = [
      new THREE.Vector2(0.22, -0.135),
      new THREE.Vector2(0.31, -0.15),
      new THREE.Vector2(0.35, -0.12),
      new THREE.Vector2(0.365, -0.065),
      new THREE.Vector2(0.365, 0.065),
      new THREE.Vector2(0.35, 0.12),
      new THREE.Vector2(0.31, 0.15),
      new THREE.Vector2(0.22, 0.135),
    ];
    const tire = new THREE.LatheGeometry(tireProfile, 64);
    tire.rotateZ(Math.PI / 2);

    const rimProfile = [
      new THREE.Vector2(0.235, -0.13),
      new THREE.Vector2(0.205, -0.122),
      new THREE.Vector2(0.18, -0.04),
      new THREE.Vector2(0.18, 0.04),
      new THREE.Vector2(0.205, 0.122),
      new THREE.Vector2(0.235, 0.13),
    ];
    const rim = new THREE.LatheGeometry(rimProfile, 56);
    rim.rotateZ(Math.PI / 2);

    const hub = new THREE.CylinderGeometry(0.065, 0.075, 0.22, 36);
    hub.rotateZ(Math.PI / 2);

    const spoke = new THREE.BoxGeometry(0.19, 0.21, 0.04);
    const thinSpoke = new THREE.BoxGeometry(0.19, 0.215, 0.022);
    const rotor = new THREE.CylinderGeometry(0.18, 0.18, 0.035, 48);
    rotor.rotateZ(Math.PI / 2);
    const caliper = new THREE.BoxGeometry(0.08, 0.14, 0.095);

    return { tire, rim, hub, spoke, thinSpoke, rotor, caliper };
  });
}

function getTrimGeometries() {
  return getCachedGeo('trim_parts_hipoly_v2', () => {
    const exhaust = new THREE.CylinderGeometry(0.048, 0.052, 0.28, 24);
    exhaust.rotateX(Math.PI / 2);

    const headlightLens = new THREE.CylinderGeometry(0.07, 0.07, 0.06, 24);
    headlightLens.rotateX(Math.PI / 2);
    const projectorRing = new THREE.TorusGeometry(0.076, 0.009, 8, 24);
    const headlightDrl = new THREE.BoxGeometry(0.22, 0.025, 0.018);
    const rearLedBar = new THREE.BoxGeometry(1.05, 0.035, 0.028);

    const mirrorPod = new THREE.SphereGeometry(0.09, 20, 16);
    mirrorPod.scale(1.15, 0.65, 0.9);

    const fenderFlare = new THREE.TorusGeometry(0.42, 0.048, 14, 32, Math.PI);
    fenderFlare.rotateY(Math.PI / 2);

    const handle = new THREE.BoxGeometry(0.04, 0.035, 0.16);
    const plate = new THREE.BoxGeometry(0.46, 0.13, 0.04);
    const pillar = new THREE.BoxGeometry(1.56, 0.34, 0.08);
    const lightbarDome = new THREE.CapsuleGeometry(0.07, 0.34, 6, 12);
    lightbarDome.rotateZ(Math.PI / 2);

    return {
      exhaust,
      headlightLens,
      projectorRing,
      headlightDrl,
      rearLedBar,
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
  const upperName = (car.name || 'TOYOTA CAMRY TRD').toUpperCase();
  if (upperName.includes('PANZER') || upperName.includes('TANK') || upperName.includes('MASCHINENGEWEHR')) {
    buildHighPolyTankMesh(car, colorHex);
    return;
  }

  car.mesh = new THREE.Group();
  car.proceduralGroup = new THREE.Group();
  car.mesh.add(car.proceduralGroup);

  const isPolice = upperName.includes('POLICE');
  const isFerrari = upperName.includes('FERRARI') || upperName.includes('430');
  const isAventador = upperName.includes('AVENTADOR');
  const isMclaren = upperName.includes('MCLAREN');
  const isUrus = upperName.includes('URUS');
  const isHummer = upperName.includes('HUMMER');
  const isSuper = isFerrari || isAventador || isMclaren;
  const isMuscle = upperName.includes('CHARGER R/T');
  const isSport = isSuper || isMuscle || upperName.includes('VIPER') || upperName.includes('MUSTANG');
  const isTaxi = upperName.includes('TAXI');
  const isCompact = upperName.includes('GOLF');
  const isPickup = upperName.includes('RAPTOR') || upperName.includes('F-150');
  const isSuv = isUrus || isPickup || isHummer || upperName.includes('CHEROKEE');
  const isFiretruck = upperName.includes('FIRETRUCK');
  const isSwat = upperName.includes('SWAT') || upperName.includes('BEARCAT');
  const isVan = upperName.includes('AMBULANCE') || isFiretruck || isSwat;
  const isLuxury = upperName.includes('MERCEDES') || upperName.includes('S600');
  const variant = isFerrari
    ? 'ferrari'
    : isAventador
      ? 'aventador'
      : isMclaren
        ? 'mclaren'
        : isUrus
          ? 'urus'
          : isHummer
            ? 'hummer'
            : isSuper
              ? 'supercar'
              : isSport
                ? 'sport'
                : isPickup
                  ? 'pickup'
                  : isSuv
                    ? 'suv'
                    : isVan
                      ? 'van'
                      : isCompact
                        ? 'compact'
                        : 'sedan';

  // Automotive metallic paint & trims
  car.bodyMat = new THREE.MeshPhysicalMaterial({
    color: isPolice
      ? '#151920'
      : isFiretruck
        ? '#c81d1d'
        : isSwat
          ? '#1a222d'
          : isVan
            ? '#edf1f5'
            : isLuxury
              ? '#111419'
              : colorHex,
    roughness: isSwat ? 0.42 : isSuper || isUrus ? 0.2 : 0.25,
    metalness: isSwat ? 0.3 : isSuper || isUrus ? 0.48 : 0.36,
    clearcoat: isSwat ? 0.28 : 0.82,
    clearcoatRoughness: 0.18,
    envMapIntensity: isSuper || isUrus ? 1.8 : 1.55,
  });
  const bodyMat = car.bodyMat;

  const whitePaintMat = new THREE.MeshPhysicalMaterial({
    color: '#eceff3',
    roughness: 0.22,
    metalness: 0.35,
    envMapIntensity: 1.25,
    clearcoat: 0.72,
    clearcoatRoughness: 0.2,
  });
  car.glassMat = new THREE.MeshPhysicalMaterial({
    color: '#122030',
    roughness: 0.07,
    metalness: 0.32,
    envMapIntensity: 1.75,
    clearcoat: 0.9,
    clearcoatRoughness: 0.08,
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
    color: '#f3f7ff',
    emissive: '#c9e3ff',
    emissiveIntensity: 2.0,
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
  const drlMat = new THREE.MeshStandardMaterial({
    color: '#f4f8ff',
    emissive: '#c7e4ff',
    emissiveIntensity: 1.25,
    roughness: 0.24,
    metalness: 0.08,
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
  const frontZ = isCompact ? -2.0 : isFerrari ? -2.28 : isUrus ? -2.23 : -2.17;
  const rearZ = isCompact ? 2.0 : isFerrari ? 2.26 : isUrus ? 2.23 : 2.17;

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
  const exhaustOffsets = isSport || isUrus ? [-0.62, -0.46, 0.46, 0.62] : [-0.52, 0.52];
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
    // Illuminated Liberty Cab Roof Sign + Iconic Black/Yellow Side Checker Trim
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
    for (let cz = -0.8; cz <= 0.8; cz += 0.32) {
      const checkL = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.1, 0.15), darkTrimMat);
      checkL.position.set(-0.97, 0.02, cz);
      const checkR = checkL.clone();
      checkR.position.x = 0.97;
      pg.add(checkL, checkR);
    }
  } else if (isAventador) {
    // Lamborghini Aventador SVJ: Huge carbon SVJ rear wing, angular side scoops & center hex exhaust
    const svjWing = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.055, 0.34), darkTrimMat);
    svjWing.position.set(0, 0.44, 2.02);
    svjWing.rotation.x = 0.1;
    for (const sx of [-0.96, 0.96]) {
      const endPlate = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.22, 0.4), darkTrimMat);
      endPlate.position.set(sx, 0.42, 2.02);
      const strut = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.26, 0.16), darkTrimMat);
      strut.position.set(sx * 0.5, 0.3, 1.98);
      const sideVent = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.24, 0.68), grilleMat);
      sideVent.position.set(sx * 1.04, 0.0, 0.48);
      pg.add(endPlate, strut, sideVent);
    }
    const frontSplitter = new THREE.Mesh(new THREE.BoxGeometry(1.98, 0.04, 0.28), darkTrimMat);
    frontSplitter.position.set(0, -0.32, frontZ - 0.06);
    const hexExhaust = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.13, 0.16), chromeMat);
    hexExhaust.position.set(0, -0.24, rearZ + 0.05);
    pg.add(svjWing, frontSplitter, hexExhaust);
  } else if (isMclaren) {
    // McLaren 720S: Active rear airbrake wing, dihedral door channels & twin center exhausts
    const activeWing = new THREE.Mesh(new THREE.BoxGeometry(1.76, 0.045, 0.3), bodyMat);
    activeWing.position.set(0, 0.35, 1.98);
    activeWing.rotation.x = 0.14;
    for (const ex of [-0.14, 0.14]) {
      const pipe = new THREE.Mesh(trim.exhaust, chromeMat);
      pipe.position.set(ex, 0.04, rearZ + 0.04);
      pg.add(pipe);
    }
    pg.add(activeWing);
  } else if (isFerrari) {
    // Ferrari 430: Twin F1 Nose Intakes, Side Scuderia Scoops, Glass Rear Engine Bay over Red V8 & Carbon Diffuser
    for (const sx of [-0.54, 0.54]) {
      const intake = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.16, 0.14), grilleMat);
      intake.position.set(sx, -0.17, frontZ - 0.02);
      const sideScoop = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.22, 0.58), grilleMat);
      sideScoop.position.set(sx < 0 ? -1.015 : 1.015, 0.02, 0.58);
      pg.add(intake, sideScoop);
    }
    const f1Splitter = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.045, 0.26), darkTrimMat);
    f1Splitter.position.set(0, -0.29, frontZ - 0.06);
    // Transparent engine bay glass revealing twin red Ferrari V8 intake plenums
    const engineGlass = new THREE.Mesh(
      new THREE.BoxGeometry(0.92, 0.03, 0.88),
      new THREE.MeshStandardMaterial({ color: '#1b2838', roughness: 0.05, metalness: 0.9, transparent: true, opacity: 0.55 })
    );
    engineGlass.position.set(0, 0.305, 1.24);
    engineGlass.rotation.x = 0.14;
    const redPlenumMat = new THREE.MeshStandardMaterial({ color: '#d41c1c', roughness: 0.35, metalness: 0.45 });
    for (const vx of [-0.22, 0.22]) {
      const plenum = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.085, 0.66, 12), redPlenumMat);
      plenum.rotation.x = Math.PI / 2;
      plenum.position.set(vx, 0.19, 1.25);
      pg.add(plenum);
    }
    const rearDiffuser = new THREE.Mesh(new THREE.BoxGeometry(1.64, 0.14, 0.16), darkTrimMat);
    rearDiffuser.position.set(0, -0.26, rearZ + 0.03);
    for (const fx of [-0.48, -0.16, 0.16, 0.48]) {
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.16, 0.22), darkTrimMat);
      fin.position.set(fx, -0.26, rearZ + 0.05);
      pg.add(fin);
    }
    const yellowBadge = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.09, 0.04), new THREE.MeshBasicMaterial({ color: '#ffd426' }));
    yellowBadge.position.set(0, -0.02, frontZ - 0.02);
    pg.add(f1Splitter, engineGlass, rearDiffuser, yellowBadge);
  } else if (isUrus) {
    // Lamborghini Urus: Hexagonal Aero Splitter, Y-Blade Intakes, Hood Vents, Carbon Flares & Coupe-SUV Dual Wing
    const hexGrille = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.24, 0.12), grilleMat);
    hexGrille.position.set(0, -0.1, frontZ - 0.01);
    const aeroLip = new THREE.Mesh(new THREE.BoxGeometry(1.96, 0.055, 0.24), darkTrimMat);
    aeroLip.position.set(0, -0.23, frontZ - 0.06);
    for (const sx of [-0.52, 0.52]) {
      const yStrake = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.04, 0.14), bodyMat);
      yStrake.position.set(sx, -0.1, frontZ - 0.03);
      yStrake.rotation.z = sx < 0 ? 0.32 : -0.32;
      const hoodVent = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.03, 0.36), grilleMat);
      hoodVent.position.set(sx * 0.85, 0.29, -1.34);
      pg.add(yStrake, hoodVent);
    }
    const roofWing = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.055, 0.26), darkTrimMat);
    roofWing.position.set(0, 0.83, 1.12);
    roofWing.rotation.x = 0.12;
    const deckLip = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.05, 0.18), darkTrimMat);
    deckLip.position.set(0, 0.37, 2.04);
    const lamboDiffuser = new THREE.Mesh(new THREE.BoxGeometry(1.68, 0.14, 0.16), darkTrimMat);
    lamboDiffuser.position.set(0, -0.22, rearZ + 0.04);
    pg.add(hexGrille, aeroLip, roofWing, deckLip, lamboDiffuser);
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
    if (isSuper) {
      // Mid-engine exotic side air scoops & rear louver deck
      const intakeGeo = new THREE.BoxGeometry(0.14, 0.2, 0.62);
      const inL = new THREE.Mesh(intakeGeo, grilleMat);
      inL.position.set(-1.015, 0.04, 0.52);
      const inR = new THREE.Mesh(intakeGeo, grilleMat);
      inR.position.set(1.015, 0.04, 0.52);
      pg.add(inL, inR);
    }
    if (isMuscle) {
      // Dodge Charger R/T Muscle: protruding chrome V8 supercharger blower & dual side exhausts
      const blowerBlock = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.2, 0.48), chromeMat);
      blowerBlock.position.set(0, 0.3, -1.25);
      const blowerIntake = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.11, 0.26), darkTrimMat);
      blowerIntake.position.set(0, 0.42, -1.32);
      const bugCatcher = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.08, 0.04), caliperMat);
      bugCatcher.position.set(0, 0.42, -1.46);
      pg.add(blowerBlock, blowerIntake, bugCatcher);
      for (const sx of [-1.01, 1.01]) {
        const sidePipe = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 1.65, 10), chromeMat);
        sidePipe.rotation.x = Math.PI / 2;
        sidePipe.position.set(sx, -0.22, 0.05);
        pg.add(sidePipe);
      }
    }
  } else if (isPickup) {
    // Bobcat Pickup Truck: dark cargo bedliner, chrome roll bar & dual off-road floodlights
    const bedLiner = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.14, 1.48), darkTrimMat);
    bedLiner.position.set(0, 0.36, 1.18);
    const rollBarL = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.62, 10), chromeMat);
    rollBarL.position.set(-0.72, 0.68, 0.48);
    const rollBarR = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.62, 10), chromeMat);
    rollBarR.position.set(0.72, 0.68, 0.48);
    const rollBarTop = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 1.48, 10), chromeMat);
    rollBarTop.rotation.z = Math.PI / 2;
    rollBarTop.position.set(0, 0.98, 0.48);
    const rollLampL = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.08, 10), car.headlightMat);
    rollLampL.rotation.x = Math.PI / 2;
    rollLampL.position.set(-0.32, 1.06, 0.45);
    const rollLampR = rollLampL.clone();
    rollLampR.position.x = 0.32;
    pg.add(bedLiner, rollBarL, rollBarR, rollBarTop, rollLampL, rollLampR);
  } else if (isSuv) {
    // Rugged SUV roof rack, off-road lightbar, chrome bullbar & rear spare tire
    const rackL = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 1.8), darkTrimMat);
    rackL.position.set(-0.62, 0.96, 0.55);
    const rackR = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 1.8), darkTrimMat);
    rackR.position.set(0.62, 0.96, 0.55);
    const rackBar = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.05, 0.08), darkTrimMat);
    rackBar.position.set(0, 0.96, -0.25);
    const offLights = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.08, 0.09), car.headlightMat);
    offLights.position.set(0, 1.02, -0.28);
    const bullBar = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.36, 0.14), chromeMat);
    bullBar.position.set(0, 0.02, frontZ - 0.12);
    const spareTire = new THREE.Mesh(
      new THREE.CylinderGeometry(0.32, 0.32, 0.2, 18),
      tireMat
    );
    spareTire.rotation.x = Math.PI / 2;
    spareTire.position.set(0, 0.24, rearZ + 0.14);
    pg.add(rackL, rackR, rackBar, offLights, bullBar, spareTire);
  } else if (isFiretruck) {
    // Liberty City Fire Engine: white side stripe, aluminum extension ladder, water cannon & lightbar
    const whiteStripe = new THREE.Mesh(new THREE.BoxGeometry(2.02, 0.18, 4.24), whitePaintMat);
    whiteStripe.position.set(0, 0.12, 0);
    const ladderRailL = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.12, 2.7), chromeMat);
    ladderRailL.position.set(-0.24, 1.2, 0.65);
    const ladderRailR = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.12, 2.7), chromeMat);
    ladderRailR.position.set(0.24, 1.2, 0.65);
    pg.add(whiteStripe, ladderRailL, ladderRailR);
    for (let rz = -0.5; rz <= 1.85; rz += 0.34) {
      const rung = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.05, 0.05), chromeMat);
      rung.position.set(0, 1.2, rz);
      pg.add(rung);
    }
    const cannonBase = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 0.18, 12), chromeMat);
    cannonBase.position.set(0, 1.22, -0.92);
    const cannonNozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.065, 0.45, 10), chromeMat);
    cannonNozzle.rotation.x = Math.PI / 2 - 0.2;
    cannonNozzle.position.set(0, 1.32, -1.12);
    car.policeRedMat = new THREE.MeshBasicMaterial({ color: '#ff2424' });
    car.policeBlueMat = new THREE.MeshBasicMaterial({ color: '#ffffff' });
    const fireLightL = new THREE.Mesh(trim.lightbarDome, car.policeRedMat);
    fireLightL.position.set(-0.42, 1.18, -0.58);
    const fireLightR = new THREE.Mesh(trim.lightbarDome, car.policeBlueMat);
    fireLightR.position.set(0.42, 1.18, -0.58);
    pg.add(cannonBase, cannonNozzle, fireLightL, fireLightR);
  } else if (isSwat) {
    // Enforcer SWAT Armored Van: armored visor slats, heavy ram bumper, roof turret hatch & blue/red lightbar
    const ramBumper = new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.38, 0.22), darkTrimMat);
    ramBumper.position.set(0, -0.05, frontZ - 0.16);
    const visorBar = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.08, 0.12), darkTrimMat);
    visorBar.position.set(0, 0.88, -1.16);
    const hatch = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.42, 0.14, 14), darkTrimMat);
    hatch.position.set(0, 1.16, 0.35);
    const sideArmorL = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.44, 3.6), darkTrimMat);
    sideArmorL.position.set(-1.01, 0.18, 0.15);
    const sideArmorR = sideArmorL.clone();
    sideArmorR.position.x = 1.01;
    car.policeRedMat = new THREE.MeshBasicMaterial({ color: '#ff2424' });
    car.policeBlueMat = new THREE.MeshBasicMaterial({ color: '#2b7cff' });
    const swatLightL = new THREE.Mesh(trim.lightbarDome, car.policeRedMat);
    swatLightL.position.set(-0.38, 1.18, -0.58);
    const swatLightR = new THREE.Mesh(trim.lightbarDome, car.policeBlueMat);
    swatLightR.position.set(0.38, 1.18, -0.58);
    pg.add(ramBumper, visorBar, hatch, sideArmorL, sideArmorR, swatLightL, swatLightR);
  } else if (isVan) {
    // Liberty City EMS Ambulance red side stripes, red cross & roof emergency lightbar
    const emsRedMat = new THREE.MeshStandardMaterial({ color: '#d92121', roughness: 0.35 });
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.01, 0.2, 4.18), emsRedMat);
    stripe.position.set(0, 0.12, 0);
    const crossH = new THREE.Mesh(new THREE.BoxGeometry(2.03, 0.12, 0.44), emsRedMat);
    crossH.position.set(0, 0.62, 0.85);
    const crossV = new THREE.Mesh(new THREE.BoxGeometry(2.03, 0.44, 0.12), emsRedMat);
    crossV.position.set(0, 0.62, 0.85);
    car.policeRedMat = new THREE.MeshBasicMaterial({ color: '#ff2424' });
    car.policeBlueMat = new THREE.MeshBasicMaterial({ color: '#ffffff' });
    const ambLightL = new THREE.Mesh(trim.lightbarDome, car.policeRedMat);
    ambLightL.position.set(-0.36, 1.18, -0.58);
    const ambLightR = new THREE.Mesh(trim.lightbarDome, car.policeBlueMat);
    ambLightR.position.set(0.36, 1.18, -0.58);
    pg.add(stripe, crossH, crossV, ambLightL, ambLightR);
  } else if (isLuxury) {
    // Mercedes-Benz S600: rear window louvers & subtle decklid spoiler
    const louverMat = darkTrimMat;
    for (let i = 0; i < 4; i++) {
      const slat = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.04, 0.1), louverMat);
      slat.position.set(0, 0.56 - i * 0.08, 0.96 + i * 0.12);
      pg.add(slat);
    }
    const lip = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.06, 0.18), bodyMat);
    lip.position.set(0, 0.28, 1.98);
    pg.add(lip);
  } else if (isCompact) {
    // Manana Compact Hatchback: roof whip antenna & rear wiper/hatch trim
    const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.018, 0.42, 6), darkTrimMat);
    antenna.position.set(-0.45, 0.88, 0.95);
    antenna.rotation.x = 0.22;
    const hatchTrim = new THREE.Mesh(new THREE.BoxGeometry(1.24, 0.05, 0.1), darkTrimMat);
    hatchTrim.position.set(0, 0.3, rearZ - 0.16);
    pg.add(antenna, hatchTrim);
  } else {
    // Standard Sedan (KURUMA / SENTINEL): front chin spoiler & recessed fog lamps
    const chin = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.05, 0.16), bodyMat);
    chin.position.set(0, -0.27, frontZ - 0.02);
    for (const sx of [-0.62, 0.62]) {
      const fog = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.06, 10), car.headlightMat);
      fog.rotation.x = Math.PI / 2;
      fog.position.set(sx, -0.18, frontZ - 0.02);
      pg.add(fog);
    }
    pg.add(chin);
  }

  // 12. Twin Recessed Round Projector Headlights & Wraparound Taillights (on car.mesh)
  const hlY = isSport ? -0.01 : 0.03;
  for (const side of [-1, 1]) {
    const housing = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.15, 0.08), grilleMat);
    housing.position.set(side * 0.66, hlY, frontZ + 0.04);
    const outerLamp = new THREE.Mesh(trim.headlightLens, car.headlightMat);
    outerLamp.position.set(side * 0.74, hlY, frontZ + 0.01);
    const outerRing = new THREE.Mesh(trim.projectorRing, chromeMat);
    outerRing.position.set(side * 0.74, hlY, frontZ - 0.026);
    const innerLamp = new THREE.Mesh(trim.headlightLens, car.headlightMat);
    innerLamp.scale.set(0.82, 0.82, 1);
    innerLamp.position.set(side * 0.56, hlY, frontZ + 0.01);
    const innerRing = new THREE.Mesh(trim.projectorRing, chromeMat);
    innerRing.scale.setScalar(0.82);
    innerRing.position.set(side * 0.56, hlY, frontZ - 0.026);
    const drl = new THREE.Mesh(trim.headlightDrl, drlMat);
    drl.position.set(side * 0.66, hlY - 0.09, frontZ - 0.018);
    const turnSignal = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.09, 0.07), amberMat);
    turnSignal.position.set(side * 0.88, hlY - 0.02, frontZ + 0.07);
    car.mesh.add(housing, outerLamp, outerRing, innerLamp, innerRing, drl, turnSignal);

    const tlHousing = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.16, 0.1), grilleMat);
    tlHousing.position.set(side * 0.64, hlY + 0.05, rearZ + 0.03);
    const tlLens = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.105, 0.08), car.taillightMat);
    tlLens.position.set(side * 0.64, hlY + 0.065, rearZ + 0.065);
    const tlAmber = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.06, 0.08), amberMat);
    tlAmber.position.set(side * 0.78, hlY + 0.01, rearZ + 0.065);
    car.mesh.add(tlHousing, tlLens, tlAmber);
  }

  const rearLedBar = new THREE.Mesh(trim.rearLedBar, car.taillightMat);
  rearLedBar.position.set(0, hlY + 0.065, rearZ + 0.12);
  car.mesh.add(rearLedBar);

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

    // Sculpted radial spokes: 10-spoke Y/twin-spoke for Ferrari/Urus, 5-spoke for standard cars
    const spokeCount = isFerrari || isUrus ? 10 : 5;
    const spokeGeo = isFerrari || isUrus ? wg.thinSpoke : wg.spoke;
    for (let k = 0; k < spokeCount; k++) {
      const angle = (k / spokeCount) * Math.PI * 2;
      const spoke = new THREE.Mesh(spokeGeo, isUrus ? darkTrimMat : alloyMat);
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

  if (isHummer) {
    // Hummer H1 Alpha: Snorkel intake, 7-slot military grille & heavy steel winch bumper
    const snorkel = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.72, 12), darkTrimMat);
    snorkel.position.set(0.98, 0.68, -0.66);
    const snorkelCap = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.1, 0.18), darkTrimMat);
    snorkelCap.position.set(0.98, 1.04, -0.66);
    pg.add(snorkel, snorkelCap);
  }
  const wheelTrack = isHummer ? 1.01 : isUrus || isAventador ? 0.98 : isSport ? 0.95 : 0.91;
  car.frontLeftWheel = makeWheel(-wheelTrack, -1.28);
  car.frontRightWheel = makeWheel(wheelTrack, -1.28);
  car.rearLeftWheel = makeWheel(-wheelTrack, 1.28);
  car.rearRightWheel = makeWheel(wheelTrack, 1.28);

  car.scene.add(car.mesh);
}

/**
 * Builds a high-poly WWII Light Tank with 47mm Leichte Panzerabwehrkanone:
 * sloped armored hull, dual steel tracks with 10 roadwheels, 360-degree rotating
 * turret, recoiling 47mm high-velocity cannon with muzzle brake, and cupola.
 */
function buildHighPolyTankMesh(car, colorHex) {
  car.mesh = new THREE.Group();
  car.proceduralGroup = new THREE.Group();
  car.mesh.add(car.proceduralGroup);
  const pg = car.proceduralGroup;

  car.bodyMat = new THREE.MeshStandardMaterial({
    color: colorHex || '#474f48', // Authentic Feldgrau / Panzer Grey
    roughness: 0.62,
    metalness: 0.42,
    envMapIntensity: 0.9,
  });
  const armorMat = car.bodyMat;
  car.glassMat = new THREE.MeshStandardMaterial({
    color: '#101418',
    roughness: 0.25,
    metalness: 0.8,
  });
  const darkSteelMat = new THREE.MeshStandardMaterial({
    color: '#1b1f24',
    roughness: 0.78,
    metalness: 0.55,
  });
  const gunSteelMat = new THREE.MeshStandardMaterial({
    color: '#2c3238',
    roughness: 0.45,
    metalness: 0.75,
  });
  const trackMat = new THREE.MeshStandardMaterial({
    color: '#16181a',
    roughness: 0.92,
    metalness: 0.2,
  });
  car.headlightMat = new THREE.MeshStandardMaterial({
    color: '#fff6cc',
    emissive: '#ffe082',
    emissiveIntensity: 2.0,
  });
  car.taillightMat = new THREE.MeshStandardMaterial({
    color: '#ef2b2b',
    emissive: '#d61818',
    emissiveIntensity: 1.8,
  });

  // 1. Sloped Armored Hull (ExtrudeGeometry side silhouette)
  const hullGeo = getCachedGeo('panzer47_hull', () => {
    const s = new THREE.Shape();
    s.moveTo(-2.15, -0.18);
    s.lineTo(2.12, -0.18);
    s.lineTo(2.22, 0.14);
    s.lineTo(1.88, 0.46); // Rear engine deck
    s.lineTo(-1.35, 0.46); // Top glacis hull
    s.lineTo(-2.22, 0.12); // Sloped front armor plate
    s.closePath();
    const g = new THREE.ExtrudeGeometry(s, {
      depth: 1.62,
      bevelEnabled: true,
      bevelThickness: 0.06,
      bevelSize: 0.04,
      bevelSegments: 3,
    });
    g.translate(0, 0, -0.81);
    g.rotateY(-Math.PI / 2);
    g.computeVertexNormals();
    return g;
  });
  car.chassis = new THREE.Mesh(hullGeo, armorMat);
  car.chassis.castShadow = true;
  car.chassis.receiveShadow = true;
  pg.add(car.chassis);

  // Dummy references for Car.js damage compatibility
  car.hoodTrim = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.08, 0.9), darkSteelMat);
  car.hoodTrim.position.set(0, 0.48, 1.32); // Engine deck louvers
  pg.add(car.hoodTrim);

  car.frontBumper = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.12, 0.14), darkSteelMat);
  car.frontBumper.position.set(0, -0.02, -2.22);
  pg.add(car.frontBumper);

  // Driver's armored visor slit + Notek blackout headlight
  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.09, 0.08), car.glassMat);
  visor.position.set(-0.34, 0.34, -1.78);
  const hl = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.12, 12), car.headlightMat);
  hl.rotation.x = Math.PI / 2;
  hl.position.set(-0.78, 0.32, -1.96);
  const tlL = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.1, 0.06), car.taillightMat);
  tlL.position.set(-0.76, 0.28, 2.2);
  const tlR = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.1, 0.06), car.taillightMat);
  tlR.position.set(0.76, 0.28, 2.2);
  pg.add(visor, hl, tlL, tlR);

  // Armored side mudguards / track fenders
  const fenderGeo = new THREE.BoxGeometry(0.42, 0.06, 4.32);
  const fenderL = new THREE.Mesh(fenderGeo, armorMat);
  fenderL.position.set(-1.02, 0.24, 0);
  const fenderR = new THREE.Mesh(fenderGeo, armorMat);
  fenderR.position.set(1.02, 0.24, 0);
  pg.add(fenderL, fenderR);

  // 2. Dual Continuous Steel Tracks & 10 Roadwheels
  const trackGeo = getCachedGeo('panzer47_track', () => {
    const s = new THREE.Shape();
    s.moveTo(-1.82, -0.54);
    s.lineTo(1.82, -0.54);
    s.lineTo(2.14, -0.14);
    s.lineTo(1.92, 0.16);
    s.lineTo(-1.92, 0.16);
    s.lineTo(-2.14, -0.14);
    s.closePath();
    const g = new THREE.ExtrudeGeometry(s, {
      depth: 0.34,
      bevelEnabled: true,
      bevelThickness: 0.02,
      bevelSize: 0.02,
      bevelSegments: 2,
    });
    g.translate(0, 0, -0.17);
    g.rotateY(-Math.PI / 2);
    g.computeVertexNormals();
    return g;
  });
  const roadWheelGeo = getCachedGeo('panzer47_roadwheel', () => {
    const g = new THREE.CylinderGeometry(0.26, 0.26, 0.38, 16);
    g.rotateZ(Math.PI / 2);
    return g;
  });

  const roadWheels = [];
  for (const side of [-1, 1]) {
    const track = new THREE.Mesh(trackGeo, trackMat);
    track.position.set(side * 1.0, 0, 0);
    track.castShadow = true;
    pg.add(track);

    for (let w = 0; w < 5; w++) {
      const zPos = -1.52 + w * 0.76;
      const rw = new THREE.Mesh(roadWheelGeo, darkSteelMat);
      rw.position.set(side * 1.0, -0.28, zPos);
      pg.add(rw);
      roadWheels.push(rw);
    }
  }
  car.tankRoadWheels = roadWheels;

  // 3. Rotating 360-degree Armored Turret + 47mm Leichte Panzerabwehrkanone
  car.turretGroup = new THREE.Group();
  car.turretGroup.position.set(0, 0.5, -0.12);

  const turretGeo = getCachedGeo('panzer47_turret', () => {
    const g = new THREE.CylinderGeometry(0.76, 0.92, 0.56, 8);
    g.rotateY(Math.PI / 8);
    return g;
  });
  const turretBody = new THREE.Mesh(turretGeo, armorMat);
  turretBody.position.y = 0.28;
  turretBody.castShadow = true;
  car.turretGroup.add(turretBody);

  // Rear turret bustle storage box
  const bustle = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.34, 0.44), darkSteelMat);
  bustle.position.set(0, 0.34, 0.88);
  car.turretGroup.add(bustle);

  // Commander's armored cupola hatch
  const cupola = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.31, 0.16, 14), armorMat);
  cupola.position.set(0.24, 0.62, 0.18);
  const hatchLid = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 0.04, 14), darkSteelMat);
  hatchLid.position.set(0.24, 0.71, 0.18);
  car.turretGroup.add(cupola, hatchLid);

  // Heavy armored gun mantlet
  const mantlet = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.34, 0.32), gunSteelMat);
  mantlet.position.set(0, 0.29, -0.82);
  car.turretGroup.add(mantlet);

  const isMgVariant = (car.name || '').toUpperCase().includes('MASCHINENGEWEHR');
  car.cannonRecoilGroup = new THREE.Group();
  car.cannonRecoilGroup.position.set(0, 0.30, -0.92);

  if (isMgVariant) {
    // Twin heavy water-cooled / perforated assault machine guns (Panzerkampfwagen Maschinengewehr)
    for (const gx of [-0.13, 0.13]) {
      const jacket = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.058, 0.72, 12), gunSteelMat);
      jacket.rotation.x = Math.PI / 2;
      jacket.position.set(gx, 0, -0.36);
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.028, 1.38, 10), darkSteelMat);
      barrel.rotation.x = Math.PI / 2;
      barrel.position.set(gx, 0, -1.05);
      barrel.castShadow = true;
      const flashHider = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.026, 0.14, 10), darkSteelMat);
      flashHider.rotation.x = Math.PI / 2;
      flashHider.position.set(gx, 0, -1.76);
      car.cannonRecoilGroup.add(jacket, barrel, flashHider);
    }
    // Side armored ammo drum box on turret
    const ammoBox = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.24, 0.42), darkSteelMat);
    ammoBox.position.set(-0.68, 0.32, 0.05);
    car.turretGroup.add(ammoBox);

    car.cannonMuzzle = new THREE.Object3D();
    car.cannonMuzzle.position.set(0, 0, -1.86);
    car.cannonRecoilGroup.add(car.cannonMuzzle);
  } else {
    // Recoiling 47mm Leichte Panzerabwehrkanone Cannon Barrel + Muzzle Brake
    const barrelBase = new THREE.Mesh(new THREE.CylinderGeometry(0.082, 0.098, 0.65, 14), gunSteelMat);
    barrelBase.rotation.x = Math.PI / 2;
    barrelBase.position.z = -0.32;

    const barrelTube = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.068, 2.35, 14), gunSteelMat);
    barrelTube.rotation.x = Math.PI / 2;
    barrelTube.position.z = -1.72;
    barrelTube.castShadow = true;

    const muzzleBrake = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.078, 0.26, 12), darkSteelMat);
    muzzleBrake.rotation.x = Math.PI / 2;
    muzzleBrake.position.z = -2.96;

    car.cannonMuzzle = new THREE.Object3D();
    car.cannonMuzzle.position.set(0, 0, -3.15);

    car.cannonRecoilGroup.add(barrelBase, barrelTube, muzzleBrake, car.cannonMuzzle);
  }
  car.turretGroup.add(car.cannonRecoilGroup);
  pg.add(car.turretGroup);

  // Dummy wheel pivots so Car.js wheel animation works seamlessly without errors
  const dummyWheel = () => ({ steerPivot: new THREE.Group(), spinGroup: new THREE.Group() });
  car.frontLeftWheel = dummyWheel();
  car.frontRightWheel = dummyWheel();
  car.rearLeftWheel = dummyWheel();
  car.rearRightWheel = dummyWheel();
  car.headlightBeam = null;

  car.scene.add(car.mesh);
}
