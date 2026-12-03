import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { createSeedDatabase } from './src/data/seedData';
import { reconcilePendingInvoiceStock } from './src/core/posEngine';
import { createMobileApiRouter } from './src/core/mobileApi';
import type { PosDatabase } from './src/types/pos';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DATA_DIR = path.resolve(__dirname, 'data');
const DB_PATH = path.join(DATA_DIR, 'onyx-pos-db.json');
const BACKUP_DIR = path.join(DATA_DIR, 'backups');

function ensureStorage(): PosDatabase {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(BACKUP_DIR)) {
    fs.mkdirSync(BACKUP_DIR, { recursive: true });
  }
  if (!fs.existsSync(DB_PATH)) {
    const seed = createSeedDatabase();
    fs.writeFileSync(DB_PATH, JSON.stringify(seed, null, 2), 'utf8');
    return seed;
  }
  try {
    const raw = fs.readFileSync(DB_PATH, 'utf8');
    const parsed = JSON.parse(raw) as PosDatabase;
    const reconciled = reconcilePendingInvoiceStock(parsed);
    if (reconciled.changed) {
      writeDbAtomic(reconciled.db);
      return reconciled.db;
    }
    return parsed;
  } catch {
    const seed = createSeedDatabase();
    fs.writeFileSync(DB_PATH, JSON.stringify(seed, null, 2), 'utf8');
    return seed;
  }
}

function writeDbAtomic(db: PosDatabase): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const tmpPath = `${DB_PATH}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(db, null, 2), 'utf8');
  fs.renameSync(tmpPath, DB_PATH);
}

async function startServer() {
  ensureStorage();

  const app = express();
  app.use(express.json({ limit: '25mb' }));

  app.use(
    '/api/mobile',
    createMobileApiRouter({
      readDb: ensureStorage,
      writeDb: writeDbAtomic,
    })
  );

  app.get('/api/db', (_req, res) => {
    const db = ensureStorage();
    res.json(db);
  });

  app.put('/api/db', (req, res) => {
    const payload = req.body as PosDatabase;
    if (!payload || typeof payload !== 'object' || !Array.isArray(payload.items)) {
      res.status(400).json({ error: 'Invalid database payload' });
      return;
    }
    writeDbAtomic(payload);
    res.json({ ok: true });
  });

  app.post('/api/backup', (req, res) => {
    const { fileName, password } = (req.body || {}) as {
      fileName?: string;
      password?: string;
    };
    const db = ensureStorage();
    const safeName = (fileName || `backup_${new Date().toISOString().slice(0, 10)}`)
      .replace(/[^a-zA-Z0-9._-]/g, '_');
    const finalName = safeName.endsWith('.json') || safeName.endsWith('.dmp')
      ? safeName
      : `${safeName}.json`;
    const backupPayload = {
      format: 'ONYX_POS_BACKUP_V2',
      createdAt: new Date().toISOString(),
      accountingUnit: db.accountingUnit,
      passwordProtected: Boolean(password && password.length > 0),
      passwordHash: password ? Buffer.from(password).toString('base64') : undefined,
      database: db,
    };
    fs.writeFileSync(
      path.join(BACKUP_DIR, finalName),
      JSON.stringify(backupPayload, null, 2),
      'utf8'
    );
    res.json({
      ok: true,
      fileName: finalName,
      backupPayload,
    });
  });

  app.get('/api/backups', (_req, res) => {
    ensureStorage();
    const files = fs
      .readdirSync(BACKUP_DIR)
      .filter((f) => f.endsWith('.json') || f.endsWith('.dmp'))
      .map((f) => {
        const stat = fs.statSync(path.join(BACKUP_DIR, f));
        return {
          fileName: f,
          sizeBytes: stat.size,
          modifiedAt: stat.mtime.toISOString(),
        };
      });
    res.json({ files });
  });

  app.post('/api/restore', (req, res) => {
    const { fileName, password, uploadedPayload } = (req.body || {}) as {
      fileName?: string;
      password?: string;
      uploadedPayload?: {
        accountingUnit?: string;
        passwordProtected?: boolean;
        passwordHash?: string;
        database?: PosDatabase;
      };
    };

    let parsed = uploadedPayload;
    if (!parsed && fileName) {
      const targetPath = path.join(BACKUP_DIR, path.basename(fileName));
      if (!fs.existsSync(targetPath)) {
        res.status(404).json({ error: 'ملف النسخة الاحتياطية غير موجود' });
        return;
      }
      parsed = JSON.parse(fs.readFileSync(targetPath, 'utf8'));
    }

    if (!parsed || !parsed.database) {
      res.status(400).json({ error: 'صيغة ملف النسخة الاحتياطية غير صالحة' });
      return;
    }

    const current = ensureStorage();
    if (parsed.accountingUnit && parsed.accountingUnit !== current.accountingUnit) {
      res.status(400).json({
        error: `يجب أن تكون النسخة الاحتياطية متطابقة مع الوحدة المحاسبية (${current.accountingUnit})`,
      });
      return;
    }

    if (parsed.passwordProtected) {
      const expected = parsed.passwordHash
        ? Buffer.from(parsed.passwordHash, 'base64').toString('utf8')
        : '';
      if (password !== expected) {
        res.status(403).json({ error: 'كلمة سر النسخة الاحتياطية غير صحيحة' });
        return;
      }
    }

    writeDbAtomic(parsed.database);
    res.json({ ok: true, database: parsed.database });
  });

  app.post('/api/reset', (_req, res) => {
    const seed = createSeedDatabase();
    writeDbAtomic(seed);
    res.json({ ok: true, database: seed });
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const PORT = Number(process.env.PORT) || 3000;
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Onyx Pro ERP POS server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
