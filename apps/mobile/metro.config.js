// Expo's own Metro configuration with Sentry's serializer, which gives each bundle and its
// source map the same debug id: that id is how Sentry finds the map for a stack it is sent
// (docs.sentry.io, React Native, Expo, read 2026-11-20). One thing is added: the office's
// build folder is not watched. `next dev` writes a package.json in it every few seconds, and
// Metro answers a change of any package.json by refreshing the app on the phone, which loses
// what was being typed.
const { getSentryExpoConfig } = require("@sentry/react-native/metro");

const config = getSentryExpoConfig(__dirname);
config.resolver.blockList = [
  ...[config.resolver.blockList].flat(),
  /[\\/]apps[\\/]web[\\/]\.next(?:[\\/]|$)/,
];

module.exports = config;
