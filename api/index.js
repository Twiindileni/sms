// Vercel serverless entry: every /api, /v1 and /twilio request is routed here (see vercel.json).
import { createFromEnv } from '../server/create.js';

let app;
let startupError;
try {
  ({ app } = createFromEnv(process.env, { serverless: true }));
} catch (e) {
  startupError = e;
}

export default function handler(req, res) {
  if (startupError) {
    res.statusCode = 500;
    res.setHeader('Content-Type', 'application/json');
    return res.end(JSON.stringify({ error: `Server not configured: ${startupError.message}. Add them in Vercel → Settings → Environment Variables, then redeploy.` }));
  }
  return app(req, res);
}
