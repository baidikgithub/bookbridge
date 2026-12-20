import { Platform } from 'react-native';
import {
  GoogleSignin,
  isErrorWithCode,
  isSuccessResponse,
  statusCodes,
} from '@react-native-google-signin/google-signin';
import { GOOGLE_WEB_CLIENT_ID } from '../constants/config';

// Google sign-in is set up for Android only (iOS would need its own client ID and URL scheme).
export const googleSignInAvailable =
  Platform.OS === 'android' && GOOGLE_WEB_CLIENT_ID !== '';

let configured = false;

// Shows Google's account picker and returns an ID token for the server to verify,
// or null if the person backed out. Throws an Error with a readable message otherwise.
export async function getGoogleIdToken(): Promise<string | null> {
  if (!configured) {
    // webClientId makes Google issue an ID token whose audience is our server's client.
    GoogleSignin.configure({ webClientId: GOOGLE_WEB_CLIENT_ID });
    configured = true;
  }
  try {
    await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
    // Forget the last Google account so the picker always shows and people can switch.
    await GoogleSignin.signOut().catch(() => {});
    const res = await GoogleSignin.signIn();
    if (!isSuccessResponse(res)) {
      return null;
    }
    if (!res.data.idToken) {
      throw new Error('Google didn’t return an ID token. Check the web client ID.');
    }
    return res.data.idToken;
  } catch (e) {
    if (isErrorWithCode(e)) {
      switch (e.code) {
        case statusCodes.SIGN_IN_CANCELLED:
        case statusCodes.IN_PROGRESS:
          return null;
        case statusCodes.PLAY_SERVICES_NOT_AVAILABLE:
          throw new Error('Google Play services is unavailable or out of date on this device.');
      }
      // DEVELOPER_ERROR (code 10): the package name or SHA-1 doesn't match the Android
      // OAuth client in Google Cloud Console, or the web client ID is wrong.
      if (String(e.code) === '10' || /DEVELOPER_ERROR/.test(e.message)) {
        throw new Error('Google sign-in isn’t set up correctly for this build (DEVELOPER_ERROR).');
      }
    }
    throw e instanceof Error ? e : new Error(String(e));
  }
}
