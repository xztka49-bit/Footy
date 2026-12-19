/* ============================================================================
 * Add to Home Screen guide.
 *
 * iOS Safari does not expose a programmatic "install" API, so the app shows
 * a short guide that explains the Share → "Add to Home Screen" flow. On
 * Android/Chrome the native prompt (beforeinstallprompt) is used when it is
 * available and this guide becomes the fallback.
 * ========================================================================== */
import React, { useCallback, useEffect, useState } from 'react';
import { Modal } from './common';

export type InstallPlatform = 'ios' | 'android' | 'desktop';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

/** iOS detection: iPadOS reports as Mac, so check the touch-point count too. */
export function detectPlatform(): InstallPlatform {
  if (typeof navigator === 'undefined') return 'desktop';
  const ua = navigator.userAgent || '';
  const iOS = /iPad|iPhone|iPod/.test(ua) || (/Macintosh/.test(ua) && (navigator.maxTouchPoints ?? 0) > 1);
  if (iOS) return 'ios';
  if (/Android/.test(ua)) return 'android';
  return 'desktop';
}

/** True when the page is already running as an installed standalone app. */
export function isStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  return (
    window.matchMedia?.('(display-mode: standalone)').matches === true ||
    window.matchMedia?.('(display-mode: fullscreen)').matches === true ||
    nav.standalone === true
  );
}

/* ---------- inline icons (no icon font / SF Symbols dependency) ---------- */

function ShareGlyph({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="6.5" y="3.5" width="11" height="17" rx="2.6" stroke="currentColor" strokeWidth="1.7" />
      <path d="M12 15.5V3.8" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
      <path d="M8.6 7.2 12 3.7l3.4 3.5" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function PlusGlyph({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="3.5" y="3.5" width="17" height="17" rx="4.2" stroke="currentColor" strokeWidth="1.7" />
      <path d="M12 8.2v7.6M8.2 12h7.6" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
    </svg>
  );
}

function MenuGlyph({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="5" cy="12" r="1.6" fill="currentColor" />
      <circle cx="12" cy="12" r="1.6" fill="currentColor" />
      <circle cx="19" cy="12" r="1.6" fill="currentColor" />
    </svg>
  );
}

function StarGlyph({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M12 3.6l2.5 5.1 5.6.8-4 3.9 1 5.6-5.1-2.7-5.1 2.7 1-5.6-4-3.9 5.6-.8z"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function RocketGlyph({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M13.4 3.6c2.9-1.1 6-.6 6.9.3.9.9 1.4 4 .3 6.9-1 2.6-3.2 5.2-5.6 7.1l-3-3c1.9-2.4 4.5-4.6 7.1-5.6"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinejoin="round"
      />
      <circle cx="15.6" cy="8.4" r="1.9" stroke="currentColor" strokeWidth="1.6" />
      <path d="M11.3 12.9 6.6 13.6l-2 2 .8 3.6 3.6.8 2-2 .7-4.7z" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
      <path d="M8 16.5c-.8 1.6-2.4 2.2-3.4 2.5.3-1 .9-2.6 2.5-3.4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

const GLYPHS = {
  share: ShareGlyph,
  plus: PlusGlyph,
  menu: MenuGlyph,
  star: StarGlyph,
  rocket: RocketGlyph,
};

type GlyphName = keyof typeof GLYPHS;

interface Step {
  glyph: GlyphName;
  title: string;
  body: string;
}

/* ---------- the install button ---------- */

/**
 * Install / Add-to-Home-Screen button.
 *  • installed → shows a subtle "On your Home Screen" state
 *  • Android with beforeinstallprompt → native one-tap install
 *  • iOS / desktop → opens the step-by-step guide modal
 */
export function InstallButton({ compact, className }: { compact?: boolean; className?: string }) {
  const [platform, setPlatform] = useState<InstallPlatform>('desktop');
  const [installed, setInstalled] = useState(false);
  const [guide, setGuide] = useState(false);
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null);

  useEffect(() => {
    setPlatform(detectPlatform());
    setInstalled(isStandalone());

    const onPrompt = (e: Event) => {
      // Keep the browser chrome from showing its own mini-infobar.
      e.preventDefault();
      setDeferred(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setInstalled(true);
      setDeferred(null);
    };
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  const onClick = useCallback(async () => {
    if (installed) return;
    if (deferred) {
      await deferred.prompt();
      const choice = await deferred.userChoice;
      if (choice.outcome === 'accepted') setInstalled(true);
      setDeferred(null);
      return;
    }
    setGuide(true);
  }, [deferred, installed]);

  if (installed) {
    return (
      <span className={`install-btn installed ${className ?? ''}`}>
        <span className="install-ico">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path d="M5 12.5 10 17.5 19 7.5" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </span>
        {!compact && <span>On your Home Screen</span>}
      </span>
    );
  }

  return (
    <>
      <button className={`install-btn ${className ?? ''}`} onClick={onClick} title="Add Footy Master to your Home Screen">
        <span className="install-ico">
          <ShareGlyph size={16} />
        </span>
        <span>{compact ? 'Install' : 'Add to Home Screen'}</span>
      </button>
      {guide && (
        <InstallGuide
          platform={platform}
          onClose={() => setGuide(false)}
          onNativeInstall={
            deferred
              ? async () => {
                  await deferred.prompt();
                  setDeferred(null);
                  setGuide(false);
                }
              : undefined
          }
        />
      )}
    </>
  );
}

/* ---------- the guide modal ---------- */

/** Step-by-step guide for iOS Safari and Android Chrome. */
export function InstallGuide({
  platform,
  onClose,
  onNativeInstall,
}: {
  platform: InstallPlatform;
  onClose: () => void;
  onNativeInstall?: () => void | Promise<void>;
}) {
  const isIOS = platform === 'ios';

  const iosSteps: Step[] = [
    { glyph: 'share', title: 'Tap the Share button', body: 'The square with an arrow pointing up, in the middle of the Safari toolbar.' },
    { glyph: 'plus', title: 'Scroll and tap “Add to Home Screen”', body: 'In the share sheet, scroll down past “Add to Reading List” and tap Add to Home Screen.' },
    { glyph: 'star', title: 'Tap “Add”', body: 'The app is saved to your Home Screen with the Footy Master crest.' },
    { glyph: 'rocket', title: 'Launch it from the Home Screen', body: 'It opens full-screen — no browser bars — and your saves load straight away.' },
  ];

  const androidSteps: Step[] = [
    { glyph: 'menu', title: 'Open the browser menu', body: 'Tap the three dots in the top-right corner of Chrome.' },
    { glyph: 'plus', title: 'Choose “Install app”', body: 'Look for the install icon in the top bar, or use the ⋮ menu → Install app.' },
    { glyph: 'star', title: 'Confirm the install', body: 'Footy Master is added as an app with its own icon.' },
    { glyph: 'rocket', title: 'Open it from your app drawer', body: 'It runs standalone and keeps working offline.' },
  ];

  const steps = isIOS ? iosSteps : androidSteps;

  return (
    <Modal title={<span>📲 Add to Home Screen</span>} onClose={onClose}>
      <p className="small muted" style={{ marginBottom: 14 }}>
        {isIOS
          ? 'Install Footy Master like a native app — full screen, one tap from your Home Screen.'
          : 'Install Footy Master to get the full-screen app icon on your device.'}
      </p>

      <div className="install-steps">
        {steps.map((s, i) => {
          const Glyph = GLYPHS[s.glyph];
          return (
            <div className="install-step" key={s.title}>
              <div className="install-num">{i + 1}</div>
              <div className="install-ico-box">
                <Glyph size={21} />
              </div>
              <div>
                <div style={{ fontWeight: 700, fontSize: 13.5 }}>{s.title}</div>
                <div className="small muted">{s.body}</div>
              </div>
            </div>
          );
        })}
      </div>

      {isIOS && (
        <div className="install-hint">
          <div className="install-share-demo">
            <span className="share-square">
              <i />
              <i />
              <i />
            </span>
            <span className="share-arrow">↑</span>
          </div>
          <div className="small muted">
            The <b>Share</b> icon looks like this: a square with an arrow pointing up. It sits between the address bar and the
            “Aa” button in Safari.
          </div>
        </div>
      )}

      <div className="row" style={{ gap: 8, marginTop: 16 }}>
        {onNativeInstall && (
          <button className="btn primary" onClick={() => void onNativeInstall()}>
            Install now
          </button>
        )}
        <button className="btn ghost" onClick={onClose}>
          Got it
        </button>
      </div>
    </Modal>
  );
}
