/* ============================================================================
 * Firebase client init (Auth + Firestore + Analytics).
 * Config comes from VITE_FIREBASE_* env vars. When any required value is
 * missing the app runs in offline/local mode (localStorage saves) and the
 * same interface is used, so callers never branch on configuration.
 * ========================================================================== */
import { initializeApp, getApps, getApp, type FirebaseApp } from 'firebase/app';
import {
  getAuth, signInAnonymously, onAuthStateChanged, signOut, type Auth, type User,
  GoogleAuthProvider, signInWithPopup, signInWithEmailAndPassword, createUserWithEmailAndPassword,
} from 'firebase/auth';
import {
  getFirestore, initializeFirestore, persistentLocalCache, persistentMultipleTabManager, type Firestore,
  collection, doc, setDoc, getDoc, getDocs, deleteDoc, query, where, orderBy, limit, writeBatch, serverTimestamp, enableNetwork, disableNetwork,
} from 'firebase/firestore';
import { getAnalytics, isSupported, type Analytics } from 'firebase/analytics';

export interface FirebaseEnvConfig {
  apiKey: string;
  authDomain: string;
  databaseURL?: string;
  projectId: string;
  storageBucket?: string;
  messagingSenderId: string;
  appId: string;
  measurementId?: string;
}

export interface FirebaseStatus {
  configured: boolean;
  /** 'firebase' when configured and reachable, 'local' otherwise */
  mode: 'firebase' | 'local';
  reason?: string;
  projectId?: string;
}

const REQUIRED_KEYS: (keyof FirebaseEnvConfig)[] = ['apiKey', 'authDomain', 'projectId', 'messagingSenderId', 'appId'];

/** Read the config from Vite env vars. Never hardcode secrets; only the public web config lives here. */
export function readFirebaseConfig(): FirebaseEnvConfig | null {
  const env = (import.meta as any).env ?? {};
  const cfg: Partial<FirebaseEnvConfig> = {
    apiKey: env.VITE_FIREBASE_API_KEY,
    authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
    databaseURL: env.VITE_FIREBASE_DATABASE_URL,
    projectId: env.VITE_FIREBASE_PROJECT_ID,
    storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET,
    messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID,
    appId: env.VITE_FIREBASE_APP_ID,
    measurementId: env.VITE_FIREBASE_MEASUREMENT_ID,
  };
  if (!REQUIRED_KEYS.every((k) => !!cfg[k])) return null;
  return cfg as FirebaseEnvConfig;
}

let app: FirebaseApp | null = null;
let db: Firestore | null = null;
let auth: Auth | null = null;
let analytics: Analytics | null = null;
let status: FirebaseStatus = { configured: false, mode: 'local', reason: 'not initialised' };

export function getFirebaseStatus(): FirebaseStatus {
  return status;
}

/**
 * Probe the Identity Toolkit endpoint with the public API key. If the project does not
 * have Firebase Auth provisioned (CONFIGURATION_NOT_FOUND) or the key is invalid, we know
 * up front that auth/Firestore calls would fail with HTTP 400 -> fall back to local mode
 * silently instead of firing failing requests from the page.
 */
async function probeIdentityToolkit(cfg: FirebaseEnvConfig): Promise<{ ok: boolean; reason?: string }> {
  if (typeof fetch === 'undefined') return { ok: true };
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 4000);
    const res = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=${encodeURIComponent(cfg.apiKey)}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"returnSecureToken":true}', signal: ctrl.signal,
    });
    clearTimeout(timer);
    if (res.ok) return { ok: true };
    // Read as text and parse manually: some browsers reject res.json() on non-2xx or
    // aborted requests in ways that hide the error code we need here.
    const text = await res.text().catch(() => '');
    let msg = `HTTP ${res.status}`;
    try { const body = JSON.parse(text); msg = body?.error?.message ?? msg; } catch { /* keep HTTP status */ }
    const authNotEnabled = msg.indexOf('CONFIGURATION_NOT_FOUND') !== -1;
    const keyRejected = msg.indexOf('API_KEY_INVALID') !== -1 || msg.indexOf('INVALID_API_KEY') !== -1;
    if (authNotEnabled) {
      return { ok: false, reason: `Firebase Auth is not enabled for project ${cfg.projectId} - enable Authentication (Anonymous + Email/Google) in the Firebase console. Running in local mode.` };
    }
    // Auth is provisioned but anonymous guest sign-in is switched off (ADMIN_ONLY_OPERATION):
    // keep Firebase configured (email / Google sign-in still work) and skip the doomed
    // anonymous call on startup.
    if (msg.indexOf('ADMIN_ONLY_OPERATION') !== -1) {
      anonymousDisabled = true;
    }
    if (keyRejected) {
      return { ok: false, reason: 'Firebase API key rejected - check VITE_FIREBASE_* values. Running in local mode.' };
    }
    // (debug aid kept minimal: any other response keeps Firebase configured)
    // any other error (e.g. ADMIN_ONLY_OPERATION / OPERATION_NOT_ALLOWED) means the project exists:
    // keep Firebase configured; sign-in failures are handled per action.
    return { ok: true };
  } catch {
    return { ok: true }; // offline: keep configured, Firestore cache handles it
  }
}

let initPromise: Promise<FirebaseStatus> | null = null;
let probed = false;
/** true when the project rejects anonymous sign-in (ADMIN_ONLY_OPERATION from the probe) */
let anonymousDisabled = false;
export function isAnonymousDisabled(): boolean { return anonymousDisabled; }
/** true once the probe told us the project is unprovisioned (sticky for the session) */
let unavailable = false;

/** Initialise Firebase once. Safe to call repeatedly (concurrent callers share one attempt). */
export function initFirebase(): Promise<FirebaseStatus> {
  if (status.configured) return Promise.resolve(status);
  if (unavailable) return Promise.resolve(status);
  if (initPromise) return initPromise;
  initPromise = doInitFirebase().finally(() => { initPromise = null; });
  return initPromise;
}

async function doInitFirebase(): Promise<FirebaseStatus> {
  if (status.configured) return status;
  if (unavailable) return status;
  const cfg = readFirebaseConfig();
  if (!cfg) {
    status = { configured: false, mode: 'local', reason: 'VITE_FIREBASE_* env vars missing - using local storage' };
    return status;
  }
  // Pre-flight probe (runs in every build unless VITE_FIREBASE_PROBE=false): catches projects
  // without Auth provisioned (HTTP 400 CONFIGURATION_NOT_FOUND) and falls back to local mode
  // before any Firebase SDK call is made. A healthy project answers ok and signs in normally.
  const probeEnabled = (import.meta as any).env?.VITE_FIREBASE_PROBE !== 'false';
  if (probeEnabled && !probed) {
    probed = true;
    const probe = await probeIdentityToolkit(cfg);
    if (!probe.ok) {
      unavailable = true;
      status = { configured: false, mode: 'local', reason: probe.reason ?? 'Firebase project not reachable - using local storage' };
      return status;
    }
  }
  try {
    app = getApps().length ? getApp() : initializeApp(cfg);
    // Firestore with persistent cache (multi-tab) -> offline fallback built in.
    try {
      db = initializeFirestore(app, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) });
    } catch {
      db = getFirestore(app);
    }
    auth = getAuth(app);
    if (cfg.measurementId && (await isSupported().catch(() => false))) {
      try { analytics = getAnalytics(app); } catch { analytics = null; }
    }
    status = { configured: true, mode: 'firebase', projectId: cfg.projectId };
  } catch (e: any) {
    status = { configured: false, mode: 'local', reason: `Firebase init failed: ${e?.message ?? e}` };
  }
  return status;
}

export function getFirebaseApp(): FirebaseApp | null { return app; }
export function getDb(): Firestore | null { return db; }
export function getFirebaseAuth(): Auth | null { return auth; }
export function getAnalyticsInstance(): Analytics | null { return analytics; }

/* ------------------------------- Auth ------------------------------------ */

export interface AuthUser { uid: string; displayName: string | null; email: string | null; isAnonymous: boolean; }

let currentUser: AuthUser | null = null;

export function getCurrentUser(): AuthUser | null { return currentUser; }

function toAuthUser(u: User | null): AuthUser | null {
  if (!u) return null;
  return { uid: u.uid, displayName: u.displayName, email: u.email, isAnonymous: u.isAnonymous };
}

/** Ensure a signed-in user: restores the persisted session, otherwise signs in anonymously. */
export async function ensureAuth(): Promise<AuthUser | null> {
  if (!auth) return null;
  if (anonymousDisabled) return null; // project has anonymous sign-in disabled: don't fire a failing call
  return new Promise((resolve) => {
    const unsub = onAuthStateChanged(auth!, async (u) => {
      unsub();
      if (u) { currentUser = toAuthUser(u); resolve(currentUser); return; }
      try {
        const cred = await signInAnonymously(auth!);
        currentUser = toAuthUser(cred.user);
        resolve(currentUser);
      } catch (e: any) {
        // Anonymous sign-in is disabled for the project (ADMIN_ONLY_OPERATION / OPERATION_NOT_ALLOWED):
        // stay signed out and let the user pick Email/Password or Google in Settings instead of
        // retrying a request that will always fail.
        const code = String(e?.code ?? '');
        if (code.indexOf('admin-restricted-operation') !== -1 || code.indexOf('operation-not-allowed') !== -1) {
          authUnavailable = true;
        }
        resolve(null);
      }
    });
  });
}

/** true when the project rejects anonymous sign-in (no retry until the page reloads) */
let authUnavailable = false;
export function isAuthUnavailable(): boolean { return authUnavailable; }

export async function signInWithGoogle(): Promise<AuthUser | null> {
  if (!auth) return null;
  const cred = await signInWithPopup(auth, new GoogleAuthProvider());
  currentUser = toAuthUser(cred.user);
  return currentUser;
}

export async function signInWithEmail(email: string, password: string): Promise<AuthUser | null> {
  if (!auth) return null;
  const cred = await signInWithEmailAndPassword(auth, email, password);
  currentUser = toAuthUser(cred.user);
  return currentUser;
}

export async function signUpWithEmail(email: string, password: string): Promise<AuthUser | null> {
  if (!auth) return null;
  const cred = await createUserWithEmailAndPassword(auth, email, password);
  currentUser = toAuthUser(cred.user);
  return currentUser;
}

export async function signOutUser(): Promise<void> {
  if (!auth) return;
  await signOut(auth);
  currentUser = null;
}

export async function setNetworkOnline(online: boolean): Promise<void> {
  if (!db) return;
  if (online) await enableNetwork(db); else await disableNetwork(db);
}

/* --------------------------- Firestore helpers ---------------------------- */

export const COLLECTIONS = {
  meta: 'meta',
  players: 'players',
  clubs: 'clubs',
  leagues: 'leagues',
  skills: 'skills',
  agents: 'agents',
  economy: 'economy',
  saves: 'saves',
  dayLogs: 'dayLogs',
  interviews: 'interviews',
  transfers: 'transfers',
} as const;

export function saveDocRef(saveId: string) { return db ? doc(db, COLLECTIONS.saves, saveId) : null; }

/** Upsert a save document. Returns true when written to Firestore. */
export async function cloudUpsertSave(ownerId: string, save: any): Promise<boolean> {
  if (!db || !currentUser) return false;
  try {
    const ref = doc(db, COLLECTIONS.saves, save.id);
    await setDoc(ref, { ...save, ownerId, updatedAt: new Date().toISOString(), serverUpdatedAt: serverTimestamp() }, { merge: true });
    return true;
  } catch (e) {
    return false;
  }
}

export async function cloudDeleteSave(saveId: string): Promise<boolean> {
  if (!db || !currentUser) return false;
  try { await deleteDoc(doc(db, COLLECTIONS.saves, saveId)); return true; } catch { return false; }
}

export async function cloudListSaves(ownerId: string): Promise<any[]> {
  if (!db || !currentUser) return [];
  try {
    const q = query(collection(db, COLLECTIONS.saves), where('ownerId', '==', ownerId), orderBy('updatedAt', 'desc'), limit(30));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data());
  } catch {
    return [];
  }
}

export async function cloudGetSave(saveId: string): Promise<any | null> {
  if (!db || !currentUser) return null;
  try { const s = await getDoc(doc(db, COLLECTIONS.saves, saveId)); return s.exists() ? s.data() : null; } catch { return null; }
}

/** Append a day-skip / batch log entry into the owner-scoped dayLogs collection. */
export async function cloudAppendDayLog(ownerId: string, saveId: string, entry: { id: string; day: number; kind: string; label: string; lines: string[] }): Promise<boolean> {
  if (!db || !currentUser) return false;
  try {
    const ref = doc(db, COLLECTIONS.dayLogs, `${saveId}_${entry.id}`);
    await setDoc(ref, { ...entry, ownerId, saveId, createdAt: new Date().toISOString() });
    return true;
  } catch { return false; }
}

/** Sync the compact day-skip summary log to Firestore in one batch (last N entries). */
export async function cloudSyncDayLogs(ownerId: string, saveId: string, entries: { id: string; day: number; kind: string; label: string; lines: string[]; season: number }[]): Promise<boolean> {
  if (!db || !currentUser || !entries.length) return false;
  try {
    const batch = writeBatch(db);
    for (const e of entries.slice(0, 40)) {
      batch.set(doc(db, COLLECTIONS.dayLogs, `${saveId}_${e.id}`), { ...e, ownerId, saveId, createdAt: new Date().toISOString() });
    }
    await batch.commit();
    return true;
  } catch { return false; }
}
