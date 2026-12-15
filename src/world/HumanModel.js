import * as THREE from 'three';

const geoCache = new Map();

function cachedGeo(key, factory) {
  if (!geoCache.has(key)) {
    geoCache.set(key, factory());
  }
  return geoCache.get(key);
}

/**
 * Shared high-poly anatomical humanoid geometries using smooth LatheGeometry
 * profiles (18-22 radial segments) and CapsuleGeometry limbs.
 * Cached once globally so Player, all NPCs, and all Online Players share GPU buffers.
 */
export function getHumanoidGeometries() {
  return cachedGeo('humanoid_hipoly_v1', () => {
    // Sculpted anatomical torso (waist -> ribcage -> broad shoulders)
    const torsoProfile = [
      new THREE.Vector2(0.01, -0.30),
      new THREE.Vector2(0.18, -0.29),
      new THREE.Vector2(0.175, -0.18),
      new THREE.Vector2(0.195, -0.02),
      new THREE.Vector2(0.235, 0.16),
      new THREE.Vector2(0.245, 0.25),
      new THREE.Vector2(0.14, 0.30),
      new THREE.Vector2(0.08, 0.31),
    ];
    const torso = new THREE.LatheGeometry(torsoProfile, 20);

    // Open-front inner tee shirt insert
    const innerTee = new THREE.CylinderGeometry(0.105, 0.095, 0.50, 12);

    // Popped leather jacket collar
    const collar = new THREE.CylinderGeometry(
      0.155,
      0.175,
      0.11,
      16,
      1,
      true,
      Math.PI * 0.16,
      Math.PI * 1.68
    );

    // Sculpted waist belt + metallic buckle
    const belt = new THREE.CylinderGeometry(0.195, 0.195, 0.068, 18);
    const buckle = new THREE.BoxGeometry(0.075, 0.055, 0.04);

    // Neck & sculpted cranium + jaw
    const neck = new THREE.CylinderGeometry(0.068, 0.082, 0.12, 14);
    const head = new THREE.SphereGeometry(0.148, 20, 16);
    const hair = new THREE.SphereGeometry(
      0.156,
      20,
      14,
      0,
      Math.PI * 2,
      0,
      Math.PI * 0.58
    );
    const bangs = new THREE.BoxGeometry(0.21, 0.055, 0.1);
    const shades = new THREE.BoxGeometry(0.225, 0.042, 0.06);

    // Hats (Fedora, Baseball Cap, LCPD Peaked Cap)
    const fedoraBrim = new THREE.CylinderGeometry(0.215, 0.215, 0.022, 18);
    const fedoraCrown = new THREE.CylinderGeometry(0.125, 0.145, 0.105, 16);
    const capDome = new THREE.SphereGeometry(
      0.158,
      18,
      12,
      0,
      Math.PI * 2,
      0,
      Math.PI * 0.52
    );
    const capVisor = new THREE.CylinderGeometry(0.15, 0.16, 0.018, 14, 1, false, -Math.PI * 0.35, Math.PI * 0.7);
    const copBadge = new THREE.BoxGeometry(0.045, 0.045, 0.02);

    // Sculpted arm (deltoid shoulder cap + tapered sleeve + rounded hand)
    const shoulder = new THREE.SphereGeometry(0.092, 14, 12);
    const sleeveProfile = [
      new THREE.Vector2(0.055, -0.42),
      new THREE.Vector2(0.064, -0.28),
      new THREE.Vector2(0.078, -0.10),
      new THREE.Vector2(0.084, 0.0),
    ];
    const sleeve = new THREE.LatheGeometry(sleeveProfile, 14);
    const hand = new THREE.SphereGeometry(0.058, 12, 10);

    // Sculpted leg (thigh -> knee -> tapered calf/cuff + cargo pocket + rounded boot)
    const legProfile = [
      new THREE.Vector2(0.072, -0.62),
      new THREE.Vector2(0.084, -0.45),
      new THREE.Vector2(0.088, -0.30),
      new THREE.Vector2(0.102, -0.12),
      new THREE.Vector2(0.106, 0.0),
    ];
    const leg = new THREE.LatheGeometry(legProfile, 14);
    const pocket = new THREE.BoxGeometry(0.036, 0.13, 0.11);
    const boot = new THREE.CapsuleGeometry(0.066, 0.10, 6, 12);
    boot.rotateX(Math.PI / 2);

    return {
      torso,
      innerTee,
      collar,
      belt,
      buckle,
      neck,
      head,
      hair,
      bangs,
      shades,
      fedoraBrim,
      fedoraCrown,
      capDome,
      capVisor,
      copBadge,
      shoulder,
      sleeve,
      hand,
      leg,
      pocket,
      boot,
    };
  });
}

/**
 * Builds a complete high-poly articulated humanoid character hierarchy.
 * @param {object} options
 */
export function buildHighPolyHumanoid({
  jacketColor = '#1b1f26',
  teeColor = '#2c313a',
  pantsColor = '#43513e',
  skinColor = '#d4a380',
  hairColor = '#1c1613',
  shoeColor = '#16181c',
  hat = null, // null | 'fedora' | 'cap' | 'cop'
  shades = false,
  hasJacketDetails = false,
  castShadow = true,
} = {}) {
  const g = getHumanoidGeometries();
  const root = new THREE.Group();

  const jacketMat = new THREE.MeshStandardMaterial({
    color: jacketColor,
    roughness: hasJacketDetails ? 0.42 : 0.7,
    metalness: hasJacketDetails ? 0.18 : 0.08,
  });
  const teeMat = new THREE.MeshStandardMaterial({
    color: teeColor,
    roughness: 0.85,
  });
  const pantsMat = new THREE.MeshStandardMaterial({
    color: pantsColor,
    roughness: 0.86,
  });
  const skinMat = new THREE.MeshStandardMaterial({
    color: skinColor,
    roughness: 0.72,
  });
  const hairMat = new THREE.MeshStandardMaterial({
    color: hairColor,
    roughness: 0.84,
  });
  const shoeMat = new THREE.MeshStandardMaterial({
    color: shoeColor,
    roughness: 0.65,
    metalness: 0.12,
  });

  // 1. Sculpted Torso
  const chest = new THREE.Mesh(g.torso, jacketMat);
  chest.scale.set(1.16, 1.0, 0.72);
  chest.position.y = 1.05;
  chest.castShadow = castShadow;
  root.add(chest);

  if (hasJacketDetails) {
    const innerTee = new THREE.Mesh(g.innerTee, teeMat);
    innerTee.scale.set(1.0, 1, 0.76);
    innerTee.position.set(0, 1.06, 0.115);
    root.add(innerTee);

    const collar = new THREE.Mesh(g.collar, jacketMat);
    collar.position.set(0, 1.36, -0.01);
    root.add(collar);

    const beltMat = new THREE.MeshStandardMaterial({
      color: '#141518',
      roughness: 0.5,
      metalness: 0.3,
    });
    const buckleMat = new THREE.MeshStandardMaterial({
      color: '#c2cad2',
      roughness: 0.25,
      metalness: 0.88,
    });
    const belt = new THREE.Mesh(g.belt, beltMat);
    belt.scale.set(1.16, 1, 0.73);
    belt.position.y = 0.77;
    const buckle = new THREE.Mesh(g.buckle, buckleMat);
    buckle.position.set(0, 0.77, 0.145);
    root.add(belt, buckle);
  }

  // 2. Neck & Sculpted Head
  const neck = new THREE.Mesh(g.neck, skinMat);
  neck.position.y = 1.38;
  root.add(neck);

  const headGroup = new THREE.Group();
  headGroup.position.y = 1.54;

  const cranium = new THREE.Mesh(g.head, skinMat);
  cranium.scale.set(0.94, 1.12, 1.0);
  cranium.castShadow = castShadow;
  headGroup.add(cranium);

  const hairTop = new THREE.Mesh(g.hair, hairMat);
  hairTop.scale.set(0.97, 1.1, 1.04);
  hairTop.position.set(0, 0.02, -0.01);
  headGroup.add(hairTop);

  if (hasJacketDetails) {
    const bangs = new THREE.Mesh(g.bangs, hairMat);
    bangs.position.set(0, 0.11, 0.11);
    bangs.rotation.x = 0.18;
    headGroup.add(bangs);
  }

  if (shades) {
    const shadesMesh = new THREE.Mesh(g.shades, shoeMat);
    shadesMesh.position.set(0, 0.01, 0.125);
    headGroup.add(shadesMesh);
  }

  if (hat === 'fedora' || hat === 'cop') {
    const hatMat = new THREE.MeshStandardMaterial({
      color: hat === 'cop' ? '#18263b' : '#1b1d22',
      roughness: 0.72,
    });
    const brim = new THREE.Mesh(g.fedoraBrim, hatMat);
    brim.position.set(0, 0.085, 0.02);
    const crown = new THREE.Mesh(g.fedoraCrown, hatMat);
    crown.position.set(0, 0.14, 0);
    headGroup.add(brim, crown);

    if (hat === 'cop') {
      const badgeMat = new THREE.MeshStandardMaterial({
        color: '#e6c24c',
        roughness: 0.25,
        metalness: 0.85,
      });
      const badge = new THREE.Mesh(g.copBadge, badgeMat);
      badge.position.set(0, 0.145, 0.135);
      headGroup.add(badge);
    }
  } else if (hat === 'cap') {
    const capMat = new THREE.MeshStandardMaterial({
      color: jacketColor,
      roughness: 0.75,
    });
    const dome = new THREE.Mesh(g.capDome, capMat);
    dome.position.set(0, 0.04, 0);
    const visor = new THREE.Mesh(g.capVisor, capMat);
    visor.position.set(0, 0.055, 0.09);
    headGroup.add(dome, visor);
  }

  root.add(headGroup);

  // 3. Articulated Arms (Deltoid Shoulder + Lathe Sleeve + Rounded Hand)
  const buildArm = (side) => {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.30, 1.30, 0);

    const shoulder = new THREE.Mesh(g.shoulder, jacketMat);
    shoulder.castShadow = castShadow;
    pivot.add(shoulder);

    const sleeve = new THREE.Mesh(g.sleeve, jacketMat);
    sleeve.castShadow = castShadow;
    pivot.add(sleeve);

    const hand = new THREE.Mesh(g.hand, skinMat);
    hand.scale.set(0.85, 1.15, 0.85);
    hand.position.y = -0.46;
    pivot.add(hand);

    return pivot;
  };
  // Facing +Z: -X is character's RIGHT side, +X is character's LEFT side
  const rightArmPivot = buildArm(-1);
  const leftArmPivot = buildArm(1);
  root.add(leftArmPivot, rightArmPivot);

  // 4. Articulated Legs (Lathe Cargo/Trouser Leg + Cargo Pocket + Sculpted Boot)
  const buildLeg = (side) => {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.125, 0.74, 0);

    const legMesh = new THREE.Mesh(g.leg, pantsMat);
    legMesh.castShadow = castShadow;
    pivot.add(legMesh);

    if (hasJacketDetails) {
      const pocket = new THREE.Mesh(g.pocket, pantsMat);
      pocket.position.set(side * 0.09, -0.22, 0.01);
      pivot.add(pocket);
    }

    const boot = new THREE.Mesh(g.boot, shoeMat);
    boot.scale.set(1.05, 0.82, 1.05);
    boot.position.set(0, -0.66, 0.04);
    pivot.add(boot);

    return pivot;
  };
  const rightLegPivot = buildLeg(-1);
  const leftLegPivot = buildLeg(1);
  root.add(leftLegPivot, rightLegPivot);

  return {
    root,
    leftArmPivot,
    rightArmPivot,
    leftLegPivot,
    rightLegPivot,
    shirtMat: jacketMat,
    pantsMat,
    skinMat,
  };
}
