// ╔══════════════════════════════════════════════════════════════════╗
// ║  FIREBASE CONFIG — Replace values below with your own          ║
// ║                                                                ║
// ║  1. Go to https://console.firebase.google.com                  ║
// ║  2. Create a new project (name it "trumpapproval" or whatever) ║
// ║  3. Add a Web App (click </> icon)                             ║
// ║  4. Copy your config values below                              ║
// ║  5. Enable Auth providers: Google, Apple (see SETUP.md)        ║
// ║  6. Create a Firestore database (see SETUP.md)                 ║
// ╚══════════════════════════════════════════════════════════════════╝

import { initializeApp } from "firebase/app";
import { getAuth, GoogleAuthProvider, OAuthProvider } from "firebase/auth";
import { getFirestore } from "firebase/firestore";

const firebaseConfig = {
  apiKey:            "AIzaSyDKtb9QH4PbHgRCm-IPo7yhoiZW2zqzSe0",
  authDomain:        "don-rating.firebaseapp.com",
  projectId:         "don-rating",
  storageBucket:     "don-rating.firebasestorage.app",
  messagingSenderId: "1077561739357",
  appId:             "1:1077561739357:web:3bf43ebda8e3644e40a5b4",
  measurementId:     "G-G78GJXFV6N",
};

// ── Initialize Firebase ──
const app = initializeApp(firebaseConfig);

// ── Auth ──
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
export const appleProvider = new OAuthProvider("apple.com");

// ── Firestore ──
export const db = getFirestore(app);

export default app;
