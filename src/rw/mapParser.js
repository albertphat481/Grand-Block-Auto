/**
 * Parses GTA III .dat, .ide, and .ipl files.
 */

export async function fetchText(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Failed to fetch ${url} (${res.status})`);
  return res.text();
}

export function parseGtaDat(text) {
  const ides = [];
  const ipls = [];
  const colFiles = [];
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const parts = line.split(/\s+/);
    const cmd = parts[0].toUpperCase();
    if (cmd === 'COLFILE') {
      const relPath = parts.slice(2).join(' ').replace(/\\/g, '/');
      if (relPath) colFiles.push(relPath);
      continue;
    }

    const relPath = parts[1]?.replace(/\\/g, '/');
    if (!relPath) continue;
    if (cmd === 'IDE') ides.push(relPath);
    else if (cmd === 'IPL' && !relPath.toUpperCase().endsWith('.ZON')) ipls.push(relPath);
  }
  return { ides, ipls, colFiles };
}

export function parseIde(text, modelDb = new Map(), vehicles = [], peds = []) {
  let section = '';
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.split('#')[0].trim();
    if (!line) continue;
    const lower = line.toLowerCase();
    if (['objs', 'tobj', 'cars', 'peds', 'hier', 'weap', '2dfx', 'path'].includes(lower)) {
      section = lower;
      continue;
    }
    if (lower === 'end') {
      section = '';
      continue;
    }

    const parts = line.split(',').map((s) => s.trim());
    if (section === 'objs' || section === 'tobj') {
      const id = parseInt(parts[0], 10);
      const modelName = parts[1];
      const txdName = parts[2];
      const drawDist = parseFloat(parts[4] ?? parts[3] ?? '100') || 100;
      const flags = parseInt(parts[parts.length - 1], 10) || 0;
      if (modelName && txdName) {
        modelDb.set(modelName.toLowerCase(), {
          id,
          modelName,
          txdName,
          drawDist,
          flags,
          kind: section,
        });
      }
    } else if (section === 'cars') {
      const id = parseInt(parts[0], 10);
      const modelName = parts[1];
      const txdName = parts[2];
      const type = parts[3] || 'car';
      const gameName = parts[5] || modelName;
      if (modelName && txdName) {
        const entry = { id, modelName, txdName, type, gameName, kind: 'car' };
        modelDb.set(modelName.toLowerCase(), entry);
        vehicles.push(entry);
      }
    } else if (section === 'peds') {
      const id = parseInt(parts[0], 10);
      const modelName = parts[1];
      const txdName = parts[2];
      if (modelName && txdName) {
        const entry = { id, modelName, txdName, kind: 'ped' };
        modelDb.set(modelName.toLowerCase(), entry);
        peds.push(entry);
      }
    }
  }
  return { modelDb, vehicles, peds };
}

export function parseIpl(text) {
  const instances = [];
  let section = '';
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.split('#')[0].trim();
    if (!line) continue;
    const lower = line.toLowerCase();
    if (['inst', 'cull', 'pick', 'path', 'occl', 'zone'].includes(lower)) {
      section = lower;
      continue;
    }
    if (lower === 'end') {
      section = '';
      continue;
    }

    if (section === 'inst') {
      const p = line.split(',').map((s) => s.trim());
      if (p.length < 12) continue;
      const id = parseInt(p[0], 10);
      const modelName = p[1];
      const x = parseFloat(p[2]);
      const y = parseFloat(p[3]);
      const z = parseFloat(p[4]);
      const sx = parseFloat(p[5]);
      const sy = parseFloat(p[6]);
      const sz = parseFloat(p[7]);
      const qx = parseFloat(p[8]);
      const qy = parseFloat(p[9]);
      const qz = parseFloat(p[10]);
      const qw = parseFloat(p[11]);
      instances.push({
        id,
        modelName,
        pos: [x, y, z],
        scale: [sx, sy, sz],
        // RenderWare IPL files store inverse (conjugate) quaternions.
        // Negating (qx, qy, qz) restores true world orientation for asymmetric
        // street props (traffic lights, lampposts) and curved/sloped road pieces.
        quat: [-qx, -qy, -qz, qw],
      });
    }
  }
  return instances;
}
