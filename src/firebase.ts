import { initializeApp } from 'firebase/app';
import {
  browserLocalPersistence,
  getAuth,
  GoogleAuthProvider,
  setPersistence,
} from 'firebase/auth';
import firebaseConfig from '../firebase-applet-config.json';

// Firebase Authentication only — no Firestore or other database initialized.
const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

// Persist session across page reloads
void setPersistence(auth, browserLocalPersistence).catch(() => {
  // Browser storage may be restricted in private contexts; Firebase falls back cleanly
});
