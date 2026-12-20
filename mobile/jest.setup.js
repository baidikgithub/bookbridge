/* global jest */
// Native modules have no implementation under Jest; stand-ins just render nothing.
jest.mock('react-native-video', () => 'Video');
jest.mock('react-native-camera-kit', () => ({ Camera: 'Camera', CameraType: { Back: 'back', Front: 'front' } }));
jest.mock('react-native-image-picker', () => ({
  launchCamera: jest.fn(async () => ({ didCancel: true })),
  launchImageLibrary: jest.fn(async () => ({ didCancel: true })),
}));
