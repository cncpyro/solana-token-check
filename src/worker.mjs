import { createApi } from './api.mjs';

export function createWorker(assets, contentPolicy) {
  let api;
  return {
    async fetch(request, env = {}) {
      const url = new URL(request.url);
      if (url.pathname.startsWith('/api/')) {
        api ??= createApi({ config: env, verifyOnServer: false });
        return api(request);
      }

      const asset = Object.hasOwn(assets, url.pathname) ? assets[url.pathname] : undefined;
      if (!asset || (request.method !== 'GET' && request.method !== 'HEAD')) {
        return new Response('This page does not exist.', { status: 404 });
      }
      return new Response(request.method === 'HEAD' ? null : asset.payload, {
        headers: {
          'Content-Type': asset.type,
          'Content-Security-Policy': contentPolicy,
          'X-Content-Type-Options': 'nosniff'
        }
      });
    }
  };
}
