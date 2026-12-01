import { defineConfig } from 'vite';
import fs from 'fs';
import path from 'path';

const GAME_ROOT = 'D:\\Grand Theft Auto 3 Extreme\\Grand Theft Auto III';

const MIME_TYPES = {
  '.dat': 'text/plain; charset=utf-8',
  '.ide': 'text/plain; charset=utf-8',
  '.ipl': 'text/plain; charset=utf-8',
  '.cfg': 'text/plain; charset=utf-8',
  '.dir': 'application/octet-stream',
  '.img': 'application/octet-stream',
  '.txd': 'application/octet-stream',
  '.dff': 'application/octet-stream',
};

function gta3GameServerPlugin() {
  return {
    name: 'gta3-game-server',
    configureServer(server) {
      server.middlewares.use('/game', (req, res, next) => {
        try {
          const urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
          const relPath = urlPath.replace(/^\/+/, '').replace(/\//g, '\\');
          const filePath = path.resolve(GAME_ROOT, relPath);

          if (!filePath.startsWith(path.resolve(GAME_ROOT))) {
            res.statusCode = 403;
            res.end('Forbidden');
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
          if (range && /^bytes=(\d*)-(\d*)$/.test(range)) {
            const match = range.match(/^bytes=(\d*)-(\d*)$/);
            const start = match[1] !== '' ? parseInt(match[1], 10) : 0;
            const end = match[2] !== '' ? Math.min(parseInt(match[2], 10), total - 1) : total - 1;

            if (start >= total || start > end) {
              res.statusCode = 416;
              res.setHeader('Content-Range', `bytes */${total}`);
              res.end();
              return;
            }

            res.statusCode = 206;
            res.setHeader('Content-Range', `bytes ${start}-${end}/${total}`);
            res.setHeader('Content-Length', end - start + 1);
            fs.createReadStream(filePath, { start, end }).pipe(res);
          } else {
            res.statusCode = 200;
            res.setHeader('Content-Length', total);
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
