// Paste your Firebase web app settings here (Firebase console > Project settings > Your apps).
// These values are not secret: access to your data is protected by the rules in firestore.rules.
// While apiKey is empty, the app runs on this phone only, with no syncing.
export const firebaseConfig = {
  apiKey: 'AIzaSyBXjAYUVUcRa2y4SuFev4zUqSUN8kwCKP0',
  authDomain: 'couple-planner-ca153.firebaseapp.com',
  projectId: 'couple-planner-ca153',
  storageBucket: 'couple-planner-ca153.firebasestorage.app',
  messagingSenderId: '900846636204',
  appId: '1:900846636204:web:4c522d8aebef9d03d92309'
};
export const hasCloud = () => !!firebaseConfig.apiKey;
