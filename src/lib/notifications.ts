export type SoundType = 'new_request' | 'trip_accepted' | 'driver_arrived' | 'trip_started' | 'trip_completed' | 'trip_cancelled';

export interface AppNotification {
  id: string;
  title: string;
  body: string;
  type: SoundType;
  role: 'passenger' | 'driver' | 'all';
  timestamp: number;
  read: boolean;
}

let audioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!audioCtx) {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (AudioCtx) {
      audioCtx = new AudioCtx();
    }
  }
  if (audioCtx && audioCtx.state === 'suspended') {
    void audioCtx.resume();
  }
  return audioCtx;
}

if (typeof window !== 'undefined') {
  const unlockAudio = () => {
    const ctx = getAudioContext();
    if (ctx && ctx.state === 'suspended') {
      void ctx.resume();
    }
    window.removeEventListener('click', unlockAudio);
    window.removeEventListener('touchstart', unlockAudio);
    window.removeEventListener('keydown', unlockAudio);
  };
  window.addEventListener('click', unlockAudio, { passive: true });
  window.addEventListener('touchstart', unlockAudio, { passive: true });
  window.addEventListener('keydown', unlockAudio, { passive: true });
}


/**
 * Generates an instant, loud, clear audio tone via Web Audio API.
 * Never fails on network/404 because it synthesizes sound directly.
 */
export function playAlertSound(type: SoundType = 'new_request') {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;

    const now = ctx.currentTime;

    if (type === 'new_request') {
      // Urgent triple beep for Driver
      [0, 0.16, 0.32].forEach((offset, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(idx === 2 ? 1174.66 : 880, now + offset);
        gain.gain.setValueAtTime(0.001, now + offset);
        gain.gain.linearRampToValueAtTime(0.4, now + offset + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.12);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + offset);
        osc.stop(now + offset + 0.13);
      });
    } else if (type === 'trip_accepted' || type === 'driver_arrived') {
      // Pleasant double chime for Passenger
      [0, 0.18].forEach((offset, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(idx === 0 ? 587.33 : 880, now + offset);
        gain.gain.setValueAtTime(0.001, now + offset);
        gain.gain.linearRampToValueAtTime(0.35, now + offset + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.28);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + offset);
        osc.stop(now + offset + 0.3);
      });
    } else if (type === 'trip_completed') {
      // Melodic completion chime
      [0, 0.12, 0.24].forEach((offset, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        const freqs = [523.25, 659.25, 1046.5];
        osc.frequency.setValueAtTime(freqs[idx], now + offset);
        gain.gain.setValueAtTime(0.001, now + offset);
        gain.gain.linearRampToValueAtTime(0.3, now + offset + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.35);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + offset);
        osc.stop(now + offset + 0.38);
      });
    } else {
      // Warning/cancellation tone
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(440, now);
      osc.frequency.exponentialRampToValueAtTime(220, now + 0.25);
      gain.gain.setValueAtTime(0.2, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.26);
    }

    // Trigger mobile vibration if supported
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      if (type === 'new_request') {
        navigator.vibrate([250, 100, 250, 100, 400]);
      } else {
        navigator.vibrate([180, 80, 180]);
      }
    }
  } catch (err) {
    console.warn('Audio playback not allowed yet by user gesture:', err);
  }
}

/**
 * Requests browser permission for native Web Notifications.
 */
export async function requestNotificationPermission(): Promise<NotificationPermission> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'denied';
  }
  if (Notification.permission === 'granted') {
    return 'granted';
  }
  try {
    return await Notification.requestPermission();
  } catch {
    return Notification.permission;
  }
}

/**
 * Fires a native system/phone notification if permission is granted.
 */
export function sendSystemNotification(title: string, body: string, type: SoundType = 'new_request') {
  playAlertSound(type);

  if (typeof window === 'undefined' || !('Notification' in window)) {
    return;
  }

  if (Notification.permission === 'granted') {
    try {
      new Notification(title, {
        body,
        icon: '/taxiicono.png',
        badge: '/taxiicono.png',
        tag: `taxis-unidos-${Date.now()}`,
      });
    } catch {
      // Some mobile browsers require ServiceWorkerRegistration.showNotification
      if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
        navigator.serviceWorker.ready
          .then((registration) => {
            registration.showNotification(title, {
              body,
              icon: '/taxiicono.png',
              badge: '/taxiicono.png',
            });
          })
          .catch(() => {});
      }
    }
  }
}
