module.exports = {
  preset: '@react-native/jest-preset',
  setupFiles: [
    // Mocks the Google Sign-In native module, which doesn't exist under Jest.
    '<rootDir>/node_modules/@react-native-google-signin/google-signin/jest/build/jest/setup.js',
    '<rootDir>/jest.setup.js',
  ],
  // These packages ship untranspiled TypeScript/ESM, so Jest has to run them through Babel.
  transformIgnorePatterns: [
    'node_modules/(?!((jest-)?react-native|@react-native(-community)?|@react-native-google-signin|react-native-image-picker|react-native-camera-kit|react-native-video|react-native-svg|react-native-safe-area-context)/)',
  ],
};
