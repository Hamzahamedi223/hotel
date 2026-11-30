import { useState } from 'react';
import { IconCamera, IconCheckCircle, IconAlertCircle, IconImage } from '../components/icons';

/**
 * Opened on the guest's own phone by scanning the QR code on the kiosk
 * (/?photo=<token>). One job: pick photos already in the gallery (or take
 * one) and send them to the report being filled in on the tablet.
 */

type Lang = 'fr' | 'en' | 'ar' | 'de';

const T = {
  fr: {
    title: 'Envoyer vos photos', subtitle: 'Choisissez une photo du problème. Elle apparaîtra sur la borne.',
    pick: 'Choisir une photo', another: 'Ajouter une autre photo', sending: 'Envoi…',
    sent: 'Photo envoyée !', sentText: 'Regardez la borne, puis touchez « Envoyer » pour terminer votre signalement.',
    max: 'Nombre maximum de photos atteint.', expired: 'Ce lien a expiré. Scannez à nouveau le code sur la borne.',
    already: 'Ce signalement est déjà envoyé. Pour un nouveau problème, recommencez sur la borne.', error: 'L’envoi a échoué. Réessayez.',
  },
  en: {
    title: 'Send your photos', subtitle: 'Choose a photo of the problem. It will appear on the kiosk.',
    pick: 'Choose a photo', another: 'Add another photo', sending: 'Sending…',
    sent: 'Photo sent!', sentText: 'Look at the kiosk, then tap “Send” to finish your report.',
    max: 'Maximum number of photos reached.', expired: 'This link has expired. Scan the code on the kiosk again.',
    already: 'This report has already been sent. For a new problem, start again on the kiosk.', error: 'Sending failed. Please try again.',
  },
  ar: {
    title: 'أرسل صورك', subtitle: 'اختر صورة للمشكلة، وستظهر على الجهاز في الاستقبال.',
    pick: 'اختر صورة', another: 'أضف صورة أخرى', sending: 'جارٍ الإرسال…',
    sent: 'تم إرسال الصورة!', sentText: 'انظر إلى الجهاز، ثم اضغط «إرسال» لإنهاء البلاغ.',
    max: 'تم بلوغ الحد الأقصى لعدد الصور.', expired: 'انتهت صلاحية هذا الرابط. امسح الرمز على الجهاز مرة أخرى.',
    already: 'تم إرسال هذا البلاغ. لمشكلة جديدة، ابدأ من جديد على الجهاز.', error: 'فشل الإرسال. أعد المحاولة.',
  },
  de: {
    title: 'Fotos senden', subtitle: 'Wählen Sie ein Foto des Problems. Es erscheint auf dem Terminal.',
    pick: 'Foto auswählen', another: 'Weiteres Foto hinzufügen', sending: 'Wird gesendet…',
    sent: 'Foto gesendet!', sentText: 'Schauen Sie auf das Terminal und tippen Sie auf „Senden“, um die Meldung abzuschließen.',
    max: 'Maximale Anzahl an Fotos erreicht.', expired: 'Dieser Link ist abgelaufen. Scannen Sie den Code am Terminal erneut.',
    already: 'Diese Meldung wurde bereits gesendet. Für ein neues Problem bitte am Terminal neu beginnen.', error: 'Senden fehlgeschlagen. Bitte erneut versuchen.',
  },
} satisfies Record<Lang, any>;

function initialLang(): Lang {
  const fromUrl = new URLSearchParams(location.search).get('l');
  const guess = (fromUrl || navigator.language || 'fr').slice(0, 2);
  return (['fr', 'en', 'ar', 'de'] as Lang[]).includes(guess as Lang) ? (guess as Lang) : 'fr';
}

export default function GuestPhotoPage() {
  const [lang] = useState<Lang>(initialLang);
  const t = T[lang];
  const [sent, setSent] = useState<string[]>([]);
  const [max, setMax] = useState(3);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [blocked, setBlocked] = useState(false);

  async function pick() {
    setError(null);
    // no camera hint: phones offer the gallery (photos already taken) as well as the camera
    const photo = await window.api.photos.pick(0, false).catch(() => null);
    if (!photo) return;
    setBusy(true);
    try {
      const r = await window.api.guest.upload(photo);
      setSent((s) => [...s, photo]);
      setMax(r.max);
    } catch (e: any) {
      const msg = String(e?.message ?? '');
      const final = e?.status === 401 ? t.expired : msg === 'MAX_PHOTOS' ? t.max : msg === 'ALREADY_SENT' ? t.already : null;
      setError(final ?? t.error);
      if (final) setBlocked(true); // no point offering the button again
    } finally {
      setBusy(false);
    }
  }

  const full = sent.length >= max;

  return (
    <div dir={lang === 'ar' ? 'rtl' : 'ltr'} className="min-h-[100dvh] bg-canvas text-ink flex flex-col items-center px-5 py-10 text-center">
      <div className="w-16 h-16 rounded-2xl bg-brand-600 text-white flex items-center justify-center mb-5">
        <IconImage size={32} />
      </div>
      <h1 className="text-2xl font-bold mb-2">{sent.length ? t.sent : t.title}</h1>
      <p className="text-ink-soft mb-6 max-w-sm">{sent.length ? t.sentText : t.subtitle}</p>

      {sent.length > 0 && (
        <div className="flex gap-2 mb-6 flex-wrap justify-center">
          {sent.map((src, i) => (
            <div key={i} className="relative">
              <img src={src} alt="" className="w-24 h-24 rounded-xl object-cover" />
              <span className="absolute -top-2 -end-2 bg-emerald-600 text-white rounded-full p-0.5">
                <IconCheckCircle size={18} />
              </span>
            </div>
          ))}
        </div>
      )}

      {!full && !blocked && (
        <button onClick={pick} disabled={busy} className="btn-primary w-full max-w-sm !py-5 !text-lg !rounded-2xl disabled:opacity-60">
          <IconCamera size={24} /> {busy ? t.sending : sent.length ? t.another : t.pick}
        </button>
      )}

      {error && (
        <div className="mt-5 p-4 rounded-xl bg-red-500/10 text-red-700 dark:text-red-300 flex items-center gap-2 max-w-sm text-start">
          <IconAlertCircle size={20} className="shrink-0" /> {error}
        </div>
      )}
    </div>
  );
}
