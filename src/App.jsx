import { useState, useEffect } from "react";
import {
  signInWithPopup,
  signOut as firebaseSignOut,
  onAuthStateChanged,
} from "firebase/auth";
import {
  doc,
  getDoc,
  setDoc,
  updateDoc,
  increment,
  onSnapshot,
} from "firebase/firestore";
import { auth, googleProvider, appleProvider, db } from "./firebase.js";

// ─── Wikidata config ───
const WIKIDATA_ENTITY = "Q22686";
const DEATH_PROPERTY = "P570";
const BIRTH_PROPERTY = "P569";

const FALLBACK = {
  birthDate: "1946-06-14T00:00:00Z",
  image:
    "https://upload.wikimedia.org/wikipedia/commons/thumb/5/56/Donald_Trump_official_portrait.jpg/220px-Donald_Trump_official_portrait.jpg",
};

// ─── Firestore doc paths ───
const TOTALS_DOC = "votes/totals";
const userVoteDoc = (uid) => `votes/users_${uid}`;

export default function App() {
  // ─── Life status ───
  const [lifeStatus, setLifeStatus] = useState("loading");
  const [deathDate, setDeathDate] = useState(null);
  const [birthDate, setBirthDate] = useState(null);
  const [age, setAge] = useState(null);
  const [imageUrl, setImageUrl] = useState(null);

  // ─── Auth ───
  const [user, setUser] = useState(null);
  const [authReady, setAuthReady] = useState(false);
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState(null);

  // ─── Votes ───
  const [votes, setVotes] = useState({ approve: 0, disapprove: 0 });
  const [userVote, setUserVote] = useState(null);
  const [voteAnimation, setVoteAnimation] = useState(null);
  const [voteLoading, setVoteLoading] = useState(false);

  // ─── Helpers ───
  const calculateAge = (birth, death = null) => {
    const end = death ? new Date(death) : new Date();
    const start = new Date(birth);
    let a = end.getFullYear() - start.getFullYear();
    const m = end.getMonth() - start.getMonth();
    if (m < 0 || (m === 0 && end.getDate() < start.getDate())) a--;
    return a;
  };

  const parseWikidataDate = (claim) => {
    try {
      const t = claim.mainsnak?.datavalue?.value?.time;
      return t ? t.replace(/^\+/, "") : null;
    } catch {
      return null;
    }
  };

  const formatDate = (iso) => {
    if (!iso) return "";
    return new Date(iso).toLocaleDateString("en-US", {
      year: "numeric",
      month: "long",
      day: "numeric",
    });
  };

  const totalVotes = votes.approve + votes.disapprove;
  const approvalPct =
    totalVotes > 0 ? Math.round((votes.approve / totalVotes) * 100) : 50;
  const disapprovalPct = 100 - approvalPct;

  // ─── Fetch life status from Wikidata ───
  useEffect(() => {
    const check = async () => {
      try {
        const ctrl = new AbortController();
        const t = setTimeout(() => ctrl.abort(), 5000);
        const res = await fetch(
          `https://www.wikidata.org/w/api.php?action=wbgetclaims&entity=${WIKIDATA_ENTITY}&property=${DEATH_PROPERTY}&format=json&origin=*`,
          { signal: ctrl.signal }
        );
        clearTimeout(t);
        const data = await res.json();

        const bRes = await fetch(
          `https://www.wikidata.org/w/api.php?action=wbgetclaims&entity=${WIKIDATA_ENTITY}&property=${BIRTH_PROPERTY}&format=json&origin=*`
        );
        const bData = await bRes.json();
        const bClaims = bData.claims?.[BIRTH_PROPERTY];
        let birth = null;
        if (bClaims?.length) {
          birth = parseWikidataDate(bClaims[0]);
          setBirthDate(birth);
        }

        const dClaims = data.claims?.[DEATH_PROPERTY];
        if (dClaims?.length) {
          const d = parseWikidataDate(dClaims[0]);
          setDeathDate(d);
          setLifeStatus("dead");
          if (birth && d) setAge(calculateAge(birth, d));
        } else {
          setLifeStatus("alive");
          if (birth) setAge(calculateAge(birth));
        }

        try {
          const sRes = await fetch(
            "https://en.wikipedia.org/api/rest_v1/page/summary/Donald_Trump"
          );
          const sData = await sRes.json();
          setImageUrl(sData.thumbnail?.source || FALLBACK.image);
        } catch {
          setImageUrl(FALLBACK.image);
        }
      } catch {
        setBirthDate(FALLBACK.birthDate);
        setAge(calculateAge(FALLBACK.birthDate));
        setImageUrl(FALLBACK.image);
        setLifeStatus("alive");
      }
    };
    check();
    const interval = setInterval(check, 5 * 60 * 1000);
    return () => clearInterval(interval);
  }, []);

  // ─── Listen to Firebase Auth state ───
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  // ─── Listen to vote totals (real-time) ───
  useEffect(() => {
    const unsub = onSnapshot(
      doc(db, "votes", "totals"),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data();
          setVotes({
            approve: data.approve || 0,
            disapprove: data.disapprove || 0,
          });
        }
      },
      (err) => {
        console.error("Totals listener error:", err);
      }
    );
    return unsub;
  }, []);

  // ─── Load user's existing vote ───
  useEffect(() => {
    if (!user) {
      setUserVote(null);
      return;
    }
    const loadUserVote = async () => {
      try {
        const snap = await getDoc(doc(db, "user_votes", user.uid));
        if (snap.exists()) {
          setUserVote(snap.data().vote);
        } else {
          setUserVote(null);
        }
      } catch (err) {
        console.error("Failed to load user vote:", err);
      }
    };
    loadUserVote();
  }, [user]);

  // ─── Auth handlers ───
  const handleSignIn = async (provider) => {
    setAuthLoading(true);
    setAuthError(null);
    try {
      await signInWithPopup(auth, provider);
      setShowAuthModal(false);
    } catch (err) {
      console.error("Auth error:", err);
      if (err.code === "auth/popup-closed-by-user") {
        // user closed popup, not an error
      } else if (err.code === "auth/account-exists-with-different-credential") {
        setAuthError("An account already exists with that email. Try a different sign-in method.");
      } else {
        setAuthError("Sign-in failed. Please try again.");
      }
    } finally {
      setAuthLoading(false);
    }
  };

  const handleSignOut = async () => {
    await firebaseSignOut(auth);
    setUser(null);
    setUserVote(null);
  };

  // ─── Vote handler ───
  const handleVote = async (type) => {
    if (!user) {
      setShowAuthModal(true);
      return;
    }
    if (userVote === type || voteLoading) return;

    setVoteLoading(true);
    setVoteAnimation(type);
    setTimeout(() => setVoteAnimation(null), 600);

    try {
      const previousVote = userVote;
      const totalsRef = doc(db, "votes", "totals");
      const userVoteRef = doc(db, "user_votes", user.uid);

      // Ensure totals doc exists
      const totalsSnap = await getDoc(totalsRef);
      if (!totalsSnap.exists()) {
        await setDoc(totalsRef, { approve: 0, disapprove: 0 });
      }

      // Update totals atomically
      if (previousVote) {
        // Changing vote: decrement old, increment new
        await updateDoc(totalsRef, {
          [previousVote]: increment(-1),
          [type]: increment(1),
        });
      } else {
        // New vote
        await updateDoc(totalsRef, {
          [type]: increment(1),
        });
      }

      // Record user's vote
      await setDoc(userVoteRef, {
        vote: type,
        uid: user.uid,
        displayName: user.displayName || "Anonymous",
        updatedAt: new Date().toISOString(),
      });

      setUserVote(type);
    } catch (err) {
      console.error("Vote failed:", err);
      alert("Vote failed — please try again.");
    } finally {
      setVoteLoading(false);
    }
  };

  const isAlive = lifeStatus === "alive";
  const isDead = lifeStatus === "dead";

  return (
    <>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=DM+Serif+Display&family=IBM+Plex+Sans:wght@300;400;500;600;700&family=IBM+Plex+Mono:wght@300;400&display=swap');

        *, *::before, *::after { margin: 0; padding: 0; box-sizing: border-box; }
        body { background: #0c0f14; }

        :root {
          --bg: #0c0f14;
          --surface: #151920;
          --surface2: #1c2028;
          --border: rgba(255,255,255,0.07);
          --text: #e8eaed;
          --text2: rgba(255,255,255,0.5);
          --text3: rgba(255,255,255,0.25);
          --green: #34d399;
          --green-bg: rgba(52,211,153,0.1);
          --green-border: rgba(52,211,153,0.25);
          --red: #f87171;
          --red-bg: rgba(248,113,113,0.1);
          --red-border: rgba(248,113,113,0.25);
          --blue: #60a5fa;
        }

        .ta-root {
          min-height: 100vh;
          background: var(--bg);
          color: var(--text);
          font-family: 'IBM Plex Sans', sans-serif;
          overflow-x: hidden;
        }

        .ta-root::before {
          content: '';
          position: fixed;
          top: 0; left: 0; right: 0;
          height: 500px;
          background: radial-gradient(ellipse at 50% 0%, rgba(96,165,250,0.06) 0%, transparent 70%);
          pointer-events: none;
        }

        /* ── Nav ── */
        .ta-nav {
          position: sticky; top: 0; z-index: 100;
          backdrop-filter: blur(20px);
          background: rgba(12,15,20,0.8);
          border-bottom: 1px solid var(--border);
          padding: 0 2rem;
        }
        .ta-nav-inner {
          max-width: 1000px; margin: 0 auto;
          display: flex; align-items: center; justify-content: space-between;
          height: 56px;
        }
        .ta-logo {
          font-family: 'IBM Plex Mono', monospace;
          font-size: 0.8rem; letter-spacing: 0.08em;
          color: var(--text2); font-weight: 400;
        }
        .ta-logo strong { color: var(--text); font-weight: 600; }
        .ta-nav-right { display: flex; align-items: center; gap: 1rem; }
        .ta-user-pill {
          display: flex; align-items: center; gap: 0.5rem;
          font-size: 0.8rem; color: var(--text2);
        }
        .ta-avatar {
          width: 28px; height: 28px; border-radius: 50%;
          overflow: hidden; border: 2px solid var(--surface2);
        }
        .ta-avatar img {
          width: 100%; height: 100%; object-fit: cover;
        }
        .ta-avatar-fallback {
          width: 28px; height: 28px; border-radius: 50%;
          background: linear-gradient(135deg, var(--blue), #a78bfa);
          display: flex; align-items: center; justify-content: center;
          font-size: 0.6rem; font-weight: 700; color: #fff;
        }
        .ta-btn-sm {
          font-family: 'IBM Plex Sans', sans-serif;
          font-size: 0.75rem; font-weight: 500;
          padding: 0.35rem 0.9rem; border-radius: 6px;
          border: 1px solid var(--border);
          background: transparent; color: var(--text2);
          cursor: pointer; transition: all 0.2s;
        }
        .ta-btn-sm:hover { border-color: rgba(255,255,255,0.2); color: var(--text); }

        /* ── Main ── */
        .ta-main { max-width: 1000px; margin: 0 auto; padding: 3rem 2rem 4rem; }

        /* ── Hero ── */
        .ta-hero { text-align: center; margin-bottom: 3rem; }
        .ta-status-chip {
          display: inline-flex; align-items: center; gap: 0.45rem;
          font-size: 0.7rem; font-weight: 600; letter-spacing: 0.1em;
          text-transform: uppercase; padding: 0.3rem 0.9rem;
          border-radius: 100px; margin-bottom: 1.5rem;
        }
        .ta-status-chip.alive {
          background: var(--green-bg); color: var(--green);
          border: 1px solid var(--green-border);
        }
        .ta-status-chip.dead {
          background: var(--red-bg); color: var(--red);
          border: 1px solid var(--red-border);
        }
        .ta-status-dot {
          width: 7px; height: 7px; border-radius: 50%;
          background: currentColor;
        }
        .ta-status-chip.alive .ta-status-dot {
          animation: taPulse 2s ease-in-out infinite;
        }
        @keyframes taPulse {
          0%, 100% { opacity: 1; } 50% { opacity: 0.4; }
        }
        .ta-portrait-wrap { position: relative; display: inline-block; margin-bottom: 1.5rem; }
        .ta-portrait {
          width: 120px; height: 120px; border-radius: 50%;
          object-fit: cover; border: 3px solid var(--surface2);
        }
        .ta-portrait.dead-img { filter: grayscale(100%); opacity: 0.6; }
        .ta-hero-title {
          font-family: 'DM Serif Display', serif;
          font-size: clamp(2rem, 5vw, 3rem); font-weight: 400;
          line-height: 1.15; margin-bottom: 0.6rem;
        }
        .ta-hero-sub { color: var(--text2); font-size: 0.9rem; font-weight: 300; }
        .ta-hero-sub span { color: var(--text3); margin: 0 0.3rem; }

        /* ── Grid ── */
        .ta-grid {
          display: grid; grid-template-columns: 1fr 1fr;
          gap: 1.5rem; margin-bottom: 1.5rem;
        }
        @media (max-width: 640px) { .ta-grid { grid-template-columns: 1fr; } }
        .ta-card {
          background: var(--surface); border: 1px solid var(--border);
          border-radius: 16px; padding: 2rem;
        }

        /* ── Approval ── */
        .ta-approval-card {
          grid-column: 1 / -1; text-align: center; padding: 2.5rem 2rem;
          position: relative; overflow: hidden;
        }
        .ta-approval-card::before {
          content: ''; position: absolute; top: 0; left: 0; right: 0;
          height: 3px;
          background: linear-gradient(90deg, var(--green) ${approvalPct}%, var(--red) ${approvalPct}%);
        }
        .ta-approval-label {
          font-size: 0.7rem; letter-spacing: 0.15em; text-transform: uppercase;
          color: var(--text3); margin-bottom: 0.8rem; font-weight: 500;
        }
        .ta-approval-num {
          font-family: 'DM Serif Display', serif;
          font-size: clamp(4rem, 12vw, 7rem); line-height: 1;
          color: ${approvalPct >= 50 ? "var(--green)" : "var(--red)"};
          margin-bottom: 0.5rem;
        }
        .ta-approval-bar-wrap {
          max-width: 400px; margin: 1.2rem auto 0; display: flex;
          border-radius: 100px; overflow: hidden; height: 8px;
          background: var(--surface2);
        }
        .ta-bar-fill-g {
          width: ${approvalPct}%; background: var(--green);
          transition: width 0.6s cubic-bezier(0.22, 1, 0.36, 1);
        }
        .ta-bar-fill-r {
          width: ${disapprovalPct}%; background: var(--red);
          transition: width 0.6s cubic-bezier(0.22, 1, 0.36, 1);
        }
        .ta-bar-labels {
          max-width: 400px; margin: 0.6rem auto 0; display: flex;
          justify-content: space-between; font-size: 0.7rem;
          color: var(--text3); font-weight: 400;
        }
        .ta-bar-labels .g { color: var(--green); }
        .ta-bar-labels .r { color: var(--red); }

        /* ── Vote Buttons ── */
        .ta-vote-card {
          display: flex; flex-direction: column; align-items: center;
          justify-content: center; cursor: pointer;
          transition: all 0.25s; position: relative;
          overflow: hidden; user-select: none;
        }
        .ta-vote-card:hover {
          border-color: rgba(255,255,255,0.15);
          transform: translateY(-2px);
        }
        .ta-vote-card.selected { transform: translateY(-2px); }
        .ta-vote-card.approve-card.selected {
          border-color: var(--green-border); background: var(--green-bg);
        }
        .ta-vote-card.disapprove-card.selected {
          border-color: var(--red-border); background: var(--red-bg);
        }
        .ta-vote-card.disabled {
          opacity: 0.6; cursor: wait;
        }
        .ta-vote-icon { font-size: 2.5rem; margin-bottom: 0.8rem; transition: transform 0.3s; }
        .ta-vote-card:hover .ta-vote-icon { transform: scale(1.15); }
        @keyframes taVotePop {
          0% { transform: scale(1); } 50% { transform: scale(1.3); }
          100% { transform: scale(1); }
        }
        .ta-vote-pop { animation: taVotePop 0.5s cubic-bezier(0.22, 1, 0.36, 1); }
        .ta-vote-label { font-weight: 600; font-size: 0.95rem; margin-bottom: 0.3rem; }
        .ta-vote-count {
          font-size: 0.75rem; color: var(--text3);
          font-family: 'IBM Plex Mono', monospace;
        }
        .ta-vote-check { position: absolute; top: 0.8rem; right: 0.8rem; font-size: 0.9rem; }

        /* ── Info Row ── */
        .ta-info-row {
          grid-column: 1 / -1; display: flex; justify-content: center;
          gap: 2rem; flex-wrap: wrap;
        }
        .ta-info-item { text-align: center; }
        .ta-info-label {
          font-size: 0.65rem; letter-spacing: 0.12em; text-transform: uppercase;
          color: var(--text3); margin-bottom: 0.3rem;
        }
        .ta-info-val {
          font-family: 'IBM Plex Mono', monospace; font-size: 0.85rem; color: var(--text2);
        }

        /* ── Footer ── */
        .ta-footer {
          text-align: center; padding: 2rem; font-size: 0.65rem;
          color: var(--text3); font-family: 'IBM Plex Mono', monospace;
          letter-spacing: 0.05em;
        }
        .ta-footer a { color: var(--text3); text-decoration: underline; text-underline-offset: 2px; }

        /* ── Modal ── */
        .ta-overlay {
          position: fixed; inset: 0; z-index: 200;
          background: rgba(0,0,0,0.7); backdrop-filter: blur(8px);
          display: flex; align-items: center; justify-content: center;
          padding: 1rem; animation: taFadeIn 0.2s ease-out;
        }
        .ta-modal {
          background: var(--surface); border: 1px solid var(--border);
          border-radius: 20px; padding: 2.5rem 2rem;
          max-width: 380px; width: 100%; text-align: center;
          animation: taSlideUp 0.3s ease-out;
        }
        @keyframes taFadeIn { from { opacity: 0; } to { opacity: 1; } }
        @keyframes taSlideUp {
          from { opacity: 0; transform: translateY(20px); }
          to { opacity: 1; transform: translateY(0); }
        }
        .ta-modal-title {
          font-family: 'DM Serif Display', serif; font-size: 1.4rem;
          margin-bottom: 0.5rem;
        }
        .ta-modal-sub {
          font-size: 0.8rem; color: var(--text2); margin-bottom: 2rem;
          font-weight: 300;
        }
        .ta-sso-btn {
          width: 100%; display: flex; align-items: center;
          justify-content: center; gap: 0.6rem;
          padding: 0.85rem 1rem; border-radius: 10px;
          border: 1px solid var(--border); background: var(--surface2);
          color: var(--text); font-family: 'IBM Plex Sans', sans-serif;
          font-size: 0.85rem; font-weight: 500;
          cursor: pointer; transition: all 0.2s; margin-bottom: 0.7rem;
        }
        .ta-sso-btn:hover { border-color: rgba(255,255,255,0.2); background: rgba(255,255,255,0.05); }
        .ta-sso-btn:disabled { opacity: 0.5; cursor: not-allowed; }
        .ta-sso-icon { font-size: 1.1rem; }
        .ta-modal-note {
          font-size: 0.65rem; color: var(--text3); margin-top: 1.5rem; line-height: 1.6;
        }
        .ta-auth-error {
          font-size: 0.75rem; color: var(--red); margin-bottom: 1rem;
          padding: 0.5rem; border-radius: 8px; background: var(--red-bg);
        }
        .ta-spinner {
          display: inline-block; width: 16px; height: 16px;
          border: 2px solid var(--text3); border-top-color: var(--text);
          border-radius: 50%; animation: taSpin 0.6s linear infinite;
        }
        @keyframes taSpin { to { transform: rotate(360deg); } }

        /* ── Animations ── */
        @keyframes taPageIn {
          from { opacity: 0; transform: translateY(16px); }
          to { opacity: 1; transform: translateY(0); }
        }
        .ta-animate { animation: taPageIn 0.6s ease-out forwards; }
        .ta-d1 { animation-delay: 0.1s; opacity: 0; }
        .ta-d2 { animation-delay: 0.2s; opacity: 0; }
        .ta-d3 { animation-delay: 0.35s; opacity: 0; }
        .ta-d4 { animation-delay: 0.5s; opacity: 0; }
      `}</style>

      <div className="ta-root">
        {/* ── Nav ── */}
        <nav className="ta-nav">
          <div className="ta-nav-inner">
            <div className="ta-logo">
              <strong>Don</strong>Rating.com
            </div>
            <div className="ta-nav-right">
              {user ? (
                <>
                  <div className="ta-user-pill">
                    {user.photoURL ? (
                      <div className="ta-avatar">
                        <img src={user.photoURL} alt="" referrerPolicy="no-referrer" />
                      </div>
                    ) : (
                      <div className="ta-avatar-fallback">
                        {(user.displayName || "U")[0].toUpperCase()}
                      </div>
                    )}
                    {user.displayName?.split(" ")[0] || "You"}
                  </div>
                  <button className="ta-btn-sm" onClick={handleSignOut}>
                    Sign out
                  </button>
                </>
              ) : (
                <button
                  className="ta-btn-sm"
                  onClick={() => setShowAuthModal(true)}
                >
                  Sign in to vote
                </button>
              )}
            </div>
          </div>
        </nav>

        {/* ── Main ── */}
        <main className="ta-main">
          {/* ── Hero ── */}
          <div className="ta-hero ta-animate ta-d1">
            {(isAlive || isDead) && (
              <div className={`ta-status-chip ${isAlive ? "alive" : "dead"}`}>
                <span className="ta-status-dot" />
                {isAlive ? "Alive" : `Died ${formatDate(deathDate)}`}
              </div>
            )}
            {imageUrl && (
              <div className="ta-portrait-wrap">
                <img
                  src={imageUrl}
                  alt=""
                  className={`ta-portrait ${isDead ? "dead-img" : ""}`}
                />
              </div>
            )}
            <h1 className="ta-hero-title">Donald J. Trump</h1>
            <p className="ta-hero-sub">
              {age && <>Age {age}</>}
              {birthDate && (
                <>
                  <span>·</span>Born {formatDate(birthDate)}
                </>
              )}
              <span>·</span>47th President
            </p>
          </div>

          <div className="ta-grid">
            {/* ── Approval Number ── */}
            <div className="ta-card ta-approval-card ta-animate ta-d2">
              <div className="ta-approval-label">Current Approval Rating</div>
              <div className="ta-approval-num">{approvalPct}%</div>
              <div className="ta-approval-bar-wrap">
                <div className="ta-bar-fill-g" />
                <div className="ta-bar-fill-r" />
              </div>
              <div className="ta-bar-labels">
                <span className="g">Approve {approvalPct}%</span>
                <span className="r">Disapprove {disapprovalPct}%</span>
              </div>
            </div>

            {/* ── Vote: Approve ── */}
            <div
              className={`ta-card ta-vote-card approve-card ta-animate ta-d3 ${
                userVote === "approve" ? "selected" : ""
              } ${voteLoading ? "disabled" : ""}`}
              onClick={() => handleVote("approve")}
            >
              {userVote === "approve" && (
                <span className="ta-vote-check">✓</span>
              )}
              <div
                className={`ta-vote-icon ${
                  voteAnimation === "approve" ? "ta-vote-pop" : ""
                }`}
              >
                👍
              </div>
              <div className="ta-vote-label" style={{ color: "var(--green)" }}>
                Approve
              </div>
              <div className="ta-vote-count">
                {votes.approve.toLocaleString()} votes
              </div>
            </div>

            {/* ── Vote: Disapprove ── */}
            <div
              className={`ta-card ta-vote-card disapprove-card ta-animate ta-d3 ${
                userVote === "disapprove" ? "selected" : ""
              } ${voteLoading ? "disabled" : ""}`}
              onClick={() => handleVote("disapprove")}
            >
              {userVote === "disapprove" && (
                <span className="ta-vote-check">✓</span>
              )}
              <div
                className={`ta-vote-icon ${
                  voteAnimation === "disapprove" ? "ta-vote-pop" : ""
                }`}
              >
                👎
              </div>
              <div className="ta-vote-label" style={{ color: "var(--red)" }}>
                Disapprove
              </div>
              <div className="ta-vote-count">
                {votes.disapprove.toLocaleString()} votes
              </div>
            </div>

            {/* ── Info Row ── */}
            <div className="ta-info-row ta-animate ta-d4">
              <div className="ta-info-item">
                <div className="ta-info-label">Total Votes</div>
                <div className="ta-info-val">
                  {totalVotes.toLocaleString()}
                </div>
              </div>
              <div className="ta-info-item">
                <div className="ta-info-label">Your Vote</div>
                <div className="ta-info-val">
                  {userVote ? userVote : user ? "—" : "Sign in"}
                </div>
              </div>
              <div className="ta-info-item">
                <div className="ta-info-label">Data Source</div>
                <div className="ta-info-val">Wikidata</div>
              </div>
            </div>
          </div>
        </main>

        {/* ── Footer ── */}
        <footer className="ta-footer">
          DonRating.com — Data from{" "}
          <a
            href="https://www.wikidata.org/wiki/Q22686"
            target="_blank"
            rel="noopener noreferrer"
          >
            Wikidata
          </a>{" "}
          · One vote per account · Real-time updates
        </footer>

        {/* ── Auth Modal ── */}
        {showAuthModal && (
          <div
            className="ta-overlay"
            onClick={() => !authLoading && setShowAuthModal(false)}
          >
            <div className="ta-modal" onClick={(e) => e.stopPropagation()}>
              <div className="ta-modal-title">Sign in to vote</div>
              <div className="ta-modal-sub">
                One vote per account. Choose a sign-in method.
              </div>

              {authError && <div className="ta-auth-error">{authError}</div>}

              {authLoading ? (
                <div style={{ padding: "2rem 0" }}>
                  <div className="ta-spinner" />
                  <div
                    style={{
                      marginTop: "0.8rem",
                      fontSize: "0.8rem",
                      color: "var(--text2)",
                    }}
                  >
                    Authenticating...
                  </div>
                </div>
              ) : (
                <>
                  <button
                    className="ta-sso-btn"
                    onClick={() => handleSignIn(googleProvider)}
                  >
                    <svg
                      className="ta-sso-icon"
                      viewBox="0 0 24 24"
                      width="18"
                      height="18"
                    >
                      <path
                        fill="#4285F4"
                        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 01-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z"
                      />
                      <path
                        fill="#34A853"
                        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                      />
                      <path
                        fill="#EA4335"
                        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                      />
                    </svg>
                    Continue with Google
                  </button>
                  <button
                    className="ta-sso-btn"
                    onClick={() => handleSignIn(appleProvider)}
                  >
                    <span className="ta-sso-icon"></span>
                    Continue with Apple
                  </button>
                </>
              )}

              <div className="ta-modal-note">
                We only use your account ID to prevent duplicate votes.
                <br />
                No personal data is stored or shared.
              </div>
            </div>
          </div>
        )}
      </div>
    </>
  );
}
