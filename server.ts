import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import {createExpressApp, setLastStartupVerify} from './server/app.ts';
import {verifySmtpConnection} from './server/emailService.ts';

export {createExpressApp};

async function startServer(): Promise<void> {
  const app = createExpressApp();
  const isProd = process.env.NODE_ENV === 'production';
  const rootDir = process.cwd();

  if (!isProd) {
    const {createServer: createViteServer} = await import('vite');
    const vite = await createViteServer({
      server: {middlewareMode: true},
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(rootDir, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.setHeader('Cache-Control', 'no-cache, must-revalidate');
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Production build not found.');
      }
    });
  }

  const port = Number(process.env.PORT || 3000);
  app.listen(port, '0.0.0.0', () => {
    console.log(`Nexora Labs Creation server running on port ${port}`);
    void verifySmtpConnection().then((status) => {
      setLastStartupVerify({...status, checkedAt: new Date().toISOString()});
      if (status.ok) {
        console.log(
          `[smtp-startup-verify] verified (${status.host}:${status.port})`
        );
      } else {
        console.log(
          `[smtp-startup-verify] pending secret update (check GET /api/smtp/verify)`
        );
      }
    });
  });
}

if (!process.env.VERCEL && !process.env.AWS_LAMBDA_FUNCTION_NAME) {
  void startServer();
}
