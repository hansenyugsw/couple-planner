// Paste your Firebase web app settings here (Firebase console > Project settings > Your apps).
// These values are not secret: access to your data is protected by the rules in firestore.rules.
// While apiKey is empty, the app runs on this phone only, with no syncing.
export const firebaseConfig = {
  apiKey: '',
  authDomain: '',
  projectId: '',
  storageBucket: '',
  messagingSenderId: '',
  appId: ''
};
export const hasCloud = () => !!firebaseConfig.apiKey;
