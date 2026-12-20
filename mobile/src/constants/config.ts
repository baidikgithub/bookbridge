// On Android (phone or emulator), run `adb reverse tcp:8080 tcp:8080` so localhost reaches the Mac.
// For a phone on Wi-Fi without USB, use your Mac's LAN IP instead, e.g. http://192.168.1.5:8080.
export const API_BASE_URL = 'http://localhost:8080';

// Google sign-in: the *Web application* OAuth client ID from Google Cloud Console (not the Android one).
// The server's GOOGLE_WEB_CLIENT_ID must match. Empty turns the Google button off.
export const GOOGLE_WEB_CLIENT_ID: string = '702702892333-egho9tk1cgv105bt0u1vv97lo36pl4il.apps.googleusercontent.com';
