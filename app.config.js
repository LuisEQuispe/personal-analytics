// Opt-in package isolation for destructive Android acceptance tests. Normal
// builds retain app.json exactly and cannot activate the synthetic generator.
module.exports = ({ config }) => {
  if (process.env.PAA_INTERNAL_TEST !== '1') return config;
  if (process.env.EXPO_PUBLIC_DEMO !== '1') throw new Error('Internal Android tests require the isolated DEMO dataset.');
  return {
    ...config,
    name: 'Personal Analytics Pruebas',
    scheme: 'personalanalyticsinternaltest',
    android: { ...config.android, package: 'com.personalanalytics.internaltest' },
  };
};
