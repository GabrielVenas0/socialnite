import { createRequire } from 'module';
import fs from 'fs';
import fsp from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const require = createRequire(path.join(rootDir, 'packages/backend/package.json'));
const pg = require('pg');
const sharp = require('sharp');
const yaml = require('js-yaml');

const cfg = yaml.load(fs.readFileSync(path.join(rootDir, '.config/default.yml'), 'utf8'));
const filesDir = path.join(rootDir, 'files');
const SIMILARITY_THRESHOLD = 5;

async function computeDHash(filePath) {
  const { data } = await sharp(filePath).grayscale().resize(9, 8, { fit: 'fill' }).raw().toBuffer({ resolveWithObject: true });
  let bits = '';
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      const left = data[y * 9 + x];
      const right = data[y * 9 + x + 1];
      bits += left < right ? '1' : '0';
    }
  }
  return bits;
}

function hamming(a, b) {
  let d = 0;
  for (let i = 0; i < 64; i++) if (a[i] !== b[i]) d++;
  return d;
}

const client = new pg.Client({
  host: cfg.db.host,
  port: cfg.db.port,
  user: cfg.db.user,
  password: cfg.db.pass,
  database: cfg.db.db,
});

await client.connect();

const { rows } = await client.query(`SELECT id, "accessKey", "thumbnailAccessKey", "webpublicAccessKey", url, "thumbnailUrl", "webpublicUrl", size, type, phash, "deduplicatedFromId", "isLink" FROM drive_file WHERE "isLink" = FALSE ORDER BY id ASC`);

const masters = [];
let removedFiles = 0;
let dedupCount = 0;

for (const row of rows) {
  if (row.deduplicatedFromId) continue;
  if (!row.type || !row.type.startsWith('image/') || row.type === 'image/gif' || row.type === 'image/apng') continue;

  const mainPath = path.join(filesDir, row.accessKey);
  let hash = row.phash;
  if (!hash) {
    if (!fs.existsSync(mainPath)) continue;
    hash = await computeDHash(mainPath);
    await client.query('UPDATE drive_file SET phash = $1 WHERE id = $2', [hash, row.id]);
  }

  const match = masters.find(m => hamming(m.hash, hash) <= SIMILARITY_THRESHOLD);
  if (!match) {
    masters.push({ row, hash });
    continue;
  }

  await client.query(
    `UPDATE drive_file SET url = $1, "thumbnailUrl" = $2, "webpublicUrl" = $3, size = $4, phash = $5, "deduplicatedFromId" = $6 WHERE id = $7`,
    [match.row.url, match.row.thumbnailUrl, match.row.webpublicUrl, match.row.size, hash, match.row.id, row.id]
  );
  dedupCount++;

  for (const key of [row.accessKey, row.thumbnailAccessKey, row.webpublicAccessKey]) {
    if (!key) continue;
    if ([match.row.accessKey, match.row.thumbnailAccessKey, match.row.webpublicAccessKey].includes(key)) continue;
    const target = path.join(filesDir, key);
    if (fs.existsSync(target)) {
      await fsp.unlink(target);
      removedFiles++;
    }
  }
}

console.log(`Registros deduplicados: ${dedupCount} | Arquivos fisicos removidos: ${removedFiles}`);
await client.end();
