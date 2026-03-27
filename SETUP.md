# TrumpApproval.com — Setup Guide

## What You're Deploying

A single-page app with:
- **Live alive/dead status** pulled from Wikidata (auto-refreshes every 5 min)
- **Approval voting** with real-time updates via Firestore
- **Google & Apple SSO** to prevent duplicate votes (one vote per account)
- **Real-time vote counts** — everyone sees updates instantly

---

## Step 1: Create a Firebase Project (5 minutes)

1. Go to [Firebase Console](https://console.firebase.google.com)
2. Click **"Create a project"** → name it `trumpapproval` (or anything)
3. Disable Google Analytics if you want (optional, doesn't matter)
4. Click **Create project** → wait for it to finish

### Add a Web App

1. On the project overview page, click the **web icon** (`</>`)
2. Name it `trumpapproval-web`
3. **Don't** check "Firebase Hosting" (we'll use Vercel instead)
4. Click **Register app**
5. You'll see a config block like this:

```js
const firebaseConfig = {
  apiKey: "AIza...",
  authDomain: "trumpapproval-xxxxx.firebaseapp.com",
  projectId: "trumpapproval-xxxxx",
  storageBucket: "trumpapproval-xxxxx.firebasestorage.app",
  messagingSenderId: "123456789",
  appId: "1:123456789:web:abc123"
};
```

6. Copy these values into `src/firebase.js`

---

## Step 2: Enable Authentication (3 minutes)

### Google Sign-In

1. In Firebase Console → **Build** → **Authentication**
2. Click **Get started**
3. Go to **Sign-in method** tab
4. Click **Google** → **Enable**
5. Set a support email (your email)
6. Click **Save**

### Apple Sign-In (optional but recommended)

Apple Sign-In requires an Apple Developer account ($99/year). If you don't have one, skip this — Google-only works fine.

1. In Firebase → **Authentication** → **Sign-in method**
2. Click **Apple** → **Enable**
3. Follow Apple's setup steps (you'll need to create a Service ID in your Apple Developer account)
4. Click **Save**

> **Tip**: If you skip Apple, just remove the Apple sign-in button from `App.jsx` (delete the button with "Continue with Apple")

---

## Step 3: Set Up Firestore Database (2 minutes)

1. In Firebase Console → **Build** → **Firestore Database**
2. Click **Create database**
3. Select **Start in production mode**
4. Choose a location closest to your users (e.g., `us-east1` for US)
5. Click **Create**

### Deploy Security Rules

After creating the database:

1. Go to **Firestore** → **Rules** tab
2. Replace the default rules with the contents of `firestore.rules` from this project
3. Click **Publish**

### Seed the Totals Document

You need to create the initial vote totals document:

1. Go to **Firestore** → **Data** tab
2. Click **Start collection** → Collection ID: `votes`
3. Document ID: `totals`
4. Add fields:
   - `approve` → Type: number → Value: `0`
   - `disapprove` → Type: number → Value: `0`
5. Click **Save**

---

## Step 4: Add Your Domain to Firebase Auth (1 minute)

1. In Firebase → **Authentication** → **Settings**
2. Go to **Authorized domains**
3. Add `trumpapproval.com` (and `www.trumpapproval.com`)
4. Also add your Vercel preview domain if you know it (e.g., `trumpapproval.vercel.app`)

---

## Step 5: Deploy to Vercel (5 minutes)

### Option A: Vercel CLI (if you have Node.js installed)

```bash
# Install dependencies
npm install

# Test locally
npm run dev

# Deploy
npx vercel
```

### Option B: GitHub → Vercel (recommended for auto-deploys)

1. Push this project to a GitHub repo
2. Go to [vercel.com](https://vercel.com) → **Add New Project**
3. Import your GitHub repo
4. Framework preset: **Vite**
5. Click **Deploy**

### Connect Your Domain

1. In Vercel → **Settings** → **Domains**
2. Add `trumpapproval.com`
3. Vercel will show you DNS records to add at your registrar
4. Point your domain's DNS to Vercel (usually an A record + CNAME)

---

## Step 6: Register the Domain (if you haven't)

Recommended registrars (cheapest to most feature-rich):
- **Cloudflare Registrar** — at-cost pricing, ~$10/year for .com
- **Namecheap** — ~$10/year, free WHOIS privacy
- **Porkbun** — ~$10/year, clean UI

After purchasing, update DNS to point to Vercel (Step 5).

---

## Architecture Overview

```
User clicks vote
       ↓
Firebase Auth (Google/Apple SSO)
       ↓
Verified? → Write to Firestore
       ↓
┌──────────────────────────────┐
│  Firestore Database          │
│                              │
│  votes/totals                │
│    { approve: 247,           │
│      disapprove: 189 }       │
│                              │
│  user_votes/{uid}            │
│    { vote: "approve",        │
│      uid: "abc123",          │
│      displayName: "Tyler",   │
│      updatedAt: "..." }      │
│                              │
└──────────────────────────────┘
       ↓
onSnapshot listener → real-time UI update for ALL users
```

---

## Cost

Firebase free tier (Spark plan) covers:
- **50,000 auth** verifications/month
- **50,000 Firestore reads**/day
- **20,000 Firestore writes**/day
- **1 GiB** storage

You won't hit these limits unless the site goes massively viral. If it does — congrats, upgrade to Blaze (pay-as-you-go) which is still pennies.

Vercel free tier covers unlimited static deployments.

**Total cost to run: $0/month** (plus ~$10/year for the domain).

---

## Troubleshooting

### "Auth popup was blocked"
→ Make sure your domain is in Firebase Auth → Authorized Domains

### "Permission denied" on vote
→ Check Firestore rules are published, and the `votes/totals` doc exists

### Votes not updating in real-time
→ Make sure you created the Firestore database and the `votes/totals` document

### Apple Sign-In not working
→ Requires Apple Developer Program membership. Skip it if you don't have one.
