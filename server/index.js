// Purpose Technology SMS API — local / VPS server entry (npm run dev, npm start)
import 'dotenv/config';
import path from 'node:path';
import fs from 'node:fs';
import express from 'express';
import { fileURLToPath } from 'node:url';
import { createFromEnv, missingEnv } from './create.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const missing = missingEnv();
if (missing.length) {
  console.error(`\n  Missing in .env:\n   - ${missing.join('\n   - ')}\n  See .env.example\n`);
  process.exit(1);
}

const { app, sms, config } = createFromEnv(process.env);

// Serve the built React app (npm run build && npm start)
const dist = path.join(__dirname, '..', 'client', 'dist');
if (fs.existsSync(dist)) {
  app.use(express.static(dist));
  app.get(/^\/(?!api|v1|twilio).*/, (req, res) => res.sendFile(path.join(dist, 'index.html')));
}

// Poll Twilio for delivery updates (works even without a public URL)
setInterval(() => app.locals.syncPending().catch((e) => console.warn('[sync]', e.message)), 30_000);

const port = Number(process.env.PORT || 4000);
app.listen(port, () => {
  console.log(`\n  Purpose Technology SMS API  →  http://localhost:${port}`);
  console.log(`  Twilio auth: ${sms.authMode} · status callbacks: ${config.publicBaseUrl ? config.publicBaseUrl + '/twilio/status' : 'off (polling every 30s)'}\n`);
});
