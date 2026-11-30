const { androidProfile, PRODUCTION_PACKAGE } = require('./scripts/lib/android-profile.cjs');

// One profile contract for config, debug and release; DEMO never uses production.
module.exports = ({ config }) => {
  const profile = androidProfile();
  if (config.android?.package !== PRODUCTION_PACKAGE) throw new Error('Production package changed; review compatibility before building.');
  if (!profile.demo) return config;
  return {
    ...config,
    name: 'Personal Analytics Pruebas',
    scheme: 'personalanalyticsinternaltest',
    android: { ...config.android, package: profile.package },
  };
};
