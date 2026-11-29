import { initializeApp, getApps } from 'firebase/app';
import { getAuth, setPersistence, browserLocalPersistence } from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';
import { getStorage } from 'firebase/storage';
export const firebaseConfig = {
    apiKey: 'AIzaSyAPl_jPrJLNXrpw5UK77xn8Ak8dQcSN7fY',
    authDomain: 'the-one-school-system-zafarwal.firebaseapp.com',
    projectId: 'the-one-school-system-zafarwal',
    storageBucket: 'the-one-school-system-zafarwal.firebasestorage.app',
    messagingSenderId: '593201780780',
    appId: '1:593201780780:web:948a0d3ac078caebaad989',
};
export const firebaseReady = Boolean(firebaseConfig.apiKey && firebaseConfig.authDomain && firebaseConfig.projectId && firebaseConfig.appId);
const app = firebaseReady ? (getApps()[0] ?? initializeApp(firebaseConfig)) : undefined;
export const auth = app ? getAuth(app) : undefined;
if (auth) {
    setPersistence(auth, browserLocalPersistence).catch(() => undefined);
}
export const db = app ? getFirestore(app) : undefined;
export const storage = app ? getStorage(app) : undefined;
