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
  apiKey:            "AIzaSyCmCnBV1PDhCoBC8qPUHkel9mydTmAnYGA",
  authDomain:        "trump-approval-rating.firebaseapp.com",
  projectId:         "trump-approval-rating",
  storageBucket:     "trump-approval-rating.firebasestorage.app",
  messagingSenderId: "739951084918",
  appId:             "1:739951084918:web:ed269b75447f60c4b06657",
  measurementId:     "G-4Q7EJ47PYJ",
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
