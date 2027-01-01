import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

import {cpSync} from 'node:fs';

// Fail-closed deployment target (A1). A build must declare where it will
// be deployed, so a bundle can never silently inherit the production API
// rewrite (the default vercel.json no longer contains it; only
// vercel.production.json does, swapped in at coordinated cutover).
//   VERCEL_ENV=production                      -> production build
//   VERCEL_ENV=preview + TRIPZOVA_DEPLOY_TARGET=staging -> preview build
//     (default vercel.json has no production /api rewrite, so preview
//     can never write to the production API)
//   TRIPZOVA_DEPLOY_TARGET=production|staging|local
// Anything else throws before output.
// Local verification: TRIPZOVA_DEPLOY_TARGET=local npm run build
// The dev server (vite serve) is unaffected; it proxies /api to localhost.
const vercelEnv = process.env.VERCEL_ENV;
const deployTarget = process.env.TRIPZOVA_DEPLOY_TARGET;
if (vercelEnv && vercelEnv !== 'production' &&
    !(vercelEnv === 'preview' && deployTarget === 'staging')) {
  throw Error('Preview blocked: set TRIPZOVA_DEPLOY_TARGET=staging for Vercel preview (production API rewrite is never used in preview)');
}
const isBuild = process.argv.slice(2).includes('build');
if (isBuild) {
  if (vercelEnv === 'production') {
    if (deployTarget && deployTarget !== 'production') {
      throw Error(`Deployment target mismatch: VERCEL_ENV=production but TRIPZOVA_DEPLOY_TARGET=${deployTarget}`);
    }
  } else if (!['production', 'staging', 'local'].includes(deployTarget)) {
    throw Error('Deployment target required: set TRIPZOVA_DEPLOY_TARGET=production|staging|local (local builds: TRIPZOVA_DEPLOY_TARGET=local npm run build)');
  }
}
export default defineConfig({
  build:{copyPublicDir:false},
  plugins: [react(),{name:'safe-public-assets',apply:'build',writeBundle({dir}){
    cpSync('public/travel',dir+'/travel',{recursive:true});
    // Photos for the preview's sample fleet never ship to production.
    if(vercelEnv!=='production'&&deployTarget!=='production')cpSync('public/cars',dir+'/cars',{recursive:true});
    for(const f of ['logo.svg','logo-mark.svg','favicon.svg','logo-dark.svg','logo-compact.svg','app-icon.svg','sw.js','site.webmanifest'])cpSync('public/'+f,dir+'/'+f)
  }}],
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:5000',
        changeOrigin: true,
      },
    },
  },
});
