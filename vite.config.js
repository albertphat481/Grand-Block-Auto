import { defineConfig } from 'vite';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'node:url';

const localGameRoot = process.env.GTA3_LOCAL_GAME_ROOT;
const originalFileDir = fileURLToPath(new URL('./Original file/', import.meta.url));
const publicGameDir = fileURLToPath(new URL('./public/game/', import.meta.url));
const GAME_ROOT = localGameRoot
  ? path.resolve(localGameRoot)
  : fs.existsSync(path.join(originalFileDir, 'models', 'gta3.img'))
    ? originalFileDir
    : publicGameDir;

if (localGameRoot && (!fs.existsSync(GAME_ROOT) || !fs.statSync(GAME_ROOT).isDirectory())) {
  throw new Error(`GTA3_LOCAL_GAME_ROOT is not a directory: ${GAME_ROOT}`);
}

const MIME_TYPES = {
  '.dat': 'text/plain; charset=utf-8',
  '.ide': 'text/plain; charset=utf-8',
  '.ipl': 'text/plain; charset=utf-8',
  '.cfg': 'text/plain; charset=utf-8',
  '.dir': 'application/octet-stream',
  '.img': 'application/octet-stream',
  '.txd': 'application/octet-stream',
  '.dff': 'application/octet-stream',
  '.col': 'application/octet-stream',
  '.wav': 'audio/wav',
  '.json': 'application/json; charset=utf-8',
};

function createLooseAssetManifest() {
  const modelsRoot = path.join(GAME_ROOT, 'models');
  const files = [];
  const visitDirectory = (directory) => {
    const entries = fs.readdirSync(directory, { withFileTypes: true })
      .sort((left, right) => left.name.localeCompare(right.name));

    for (const entry of entries) {
      const filePath = path.join(directory, entry.name);
      if (entry.isDirectory()) {
        visitDirectory(filePath);
      } else if (/\.(dff|txd)$/i.test(entry.name)) {
        files.push(filePath);
      }
    }
  };

  if (fs.existsSync(modelsRoot)) visitDirectory(modelsRoot);

  const manifest = {};
  for (const filePath of files) {
    const key = path.basename(filePath).toLowerCase();
    if (manifest[key]) continue;

    const relativePath = path.relative(GAME_ROOT, filePath).split(path.sep).join('/');
    manifest[key] = encodeURI(`/game/${relativePath}`);
  }
  return manifest;
}

function gta3GameServerPlugin() {
  return {
    name: 'gta3-game-server',
    configureServer(server) {
      let looseAssetManifest;
      server.middlewares.use('/game', (req, res, next) => {
        try {
          const urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
          if (
            localGameRoot &&
            req.method !== 'HEAD' &&
            req.method !== 'GET'
          ) {
            res.statusCode = 405;
            res.setHeader('Allow', 'GET, HEAD');
            res.end('Method not allowed');
            return;
          }

          if (urlPath.toLowerCase() === '/models/loose_manifest.json' && !fs.existsSync(path.join(GAME_ROOT, 'models', 'loose_manifest.json'))) {
            looseAssetManifest ||= createLooseAssetManifest();
            const body = JSON.stringify(looseAssetManifest);
            res.statusCode = 200;
            res.setHeader('Content-Type', MIME_TYPES['.json']);
            res.setHeader('Content-Length', Buffer.byteLength(body));
            if (req.method === 'HEAD') {
              res.end();
              return;
            }
            res.end(body);
            return;
          }

          const relPath = urlPath.replace(/^\/+/, '').replace(/\//g, '\\');
          const filePath = path.resolve(GAME_ROOT, relPath);
          const relativePath = path.relative(GAME_ROOT, filePath);

          if (relativePath === '..' || relativePath.startsWith(`..${path.sep}`) || path.isAbsolute(relativePath)) {
            res.statusCode = 403;
            res.end('Forbidden');
            return;
          }

          if (req.method !== 'GET' && req.method !== 'HEAD') {
            res.statusCode = 405;
            res.setHeader('Allow', 'GET, HEAD');
            res.end('Method not allowed');
            return;
          }

          if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
            res.statusCode = 404;
            res.end(`Not found: ${urlPath}`);
            return;
          }

          const stat = fs.statSync(filePath);
          const total = stat.size;
          const ext = path.extname(filePath).toLowerCase();
          res.setHeader('Content-Type', MIME_TYPES[ext] || 'application/octet-stream');
          res.setHeader('Accept-Ranges', 'bytes');

          const range = req.headers.range;
          if (range) {
            const match = range.match(/^bytes=(\d*)-(\d*)$/);
            if (!match || (!match[1] && !match[2])) {
              res.statusCode = 416;
              res.setHeader('Content-Range', `bytes */${total}`);
              res.end();
              return;
            }

            const suffixLength = match[1] === '' ? parseInt(match[2], 10) : 0;
            const start = match[1] === ''
              ? Math.max(0, total - suffixLength)
              : parseInt(match[1], 10);
            const end = match[1] === '' || match[2] === ''
              ? total - 1
              : Math.min(parseInt(match[2], 10), total - 1);

            if (
              (match[1] === '' && suffixLength === 0) ||
              start >= total ||
              start > end
            ) {
              res.statusCode = 416;
              res.setHeader('Content-Range', `bytes */${total}`);
              res.end();
              return;
            }

            res.statusCode = 206;
            res.setHeader('Content-Range', `bytes ${start}-${end}/${total}`);
            res.setHeader('Content-Length', end - start + 1);
            if (req.method === 'HEAD') {
              res.end();
              return;
            }
            fs.createReadStream(filePath, { start, end }).pipe(res);
          } else {
            res.statusCode = 200;
            res.setHeader('Content-Length', total);
            if (req.method === 'HEAD') {
              res.end();
              return;
            }
            fs.createReadStream(filePath).pipe(res);
          }
        } catch (err) {
          next(err);
        }
      });
    },
  };
}

export default defineConfig({
  plugins: [gta3GameServerPlugin()],
});
