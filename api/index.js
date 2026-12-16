import app from './_server.mjs';

export default function handler(req, res) {
  if (
    typeof req.url === 'string' &&
    req.url.startsWith('/api/index') &&
    typeof req.headers['x-vercel-original-uri'] === 'string' &&
    req.headers['x-vercel-original-uri'].startsWith('/api')
  ) {
    req.url = req.headers['x-vercel-original-uri'];
  }
  return app(req, res);
}
