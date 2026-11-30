const { getDefaultConfig } = require('expo/metro-config');
const path = require('node:path');

const config = getDefaultConfig(__dirname);

// Normal bundles must never contain the synthetic generator. Tests/Node tools keep
// importing the real module; only an explicit development DEMO bundle includes it.
const resolveRequest = config.resolver.resolveRequest;
config.resolver.resolveRequest = (context, moduleName, platform) => {
  const resolved = resolveRequest ? resolveRequest(context, moduleName, platform)
    : context.resolveRequest(context, moduleName, platform);
  if (process.env.EXPO_PUBLIC_DEMO !== '1' && resolved.type === 'sourceFile'
    && path.resolve(resolved.filePath) === path.resolve(__dirname, 'src/data/demo.ts')) {
    return { type: 'sourceFile', filePath: path.resolve(__dirname, 'src/data/demo-disabled.ts') };
  }
  return resolved;
};

// expo-sqlite's web worker loads its bundled WebAssembly asset.
if (!config.resolver.assetExts.includes('wasm')) {
  config.resolver.assetExts.push('wasm');
}

const enhanceMiddleware = config.server.enhanceMiddleware;
config.server.enhanceMiddleware = (middleware, server) => {
  const handler = enhanceMiddleware ? enhanceMiddleware(middleware, server) : middleware;
  return (req, res, next) => {
    const platform = req.headers['expo-platform'] ??
      new URL(req.url, 'http://localhost').searchParams.get('platform');
    // Cross-origin isolation is a browser requirement, not an Android/iOS setting.
    if (platform !== 'android' && platform !== 'ios') {
      res.setHeader('Cross-Origin-Embedder-Policy', 'credentialless');
      res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
    }
    return handler(req, res, next);
  };
};

module.exports = config;
