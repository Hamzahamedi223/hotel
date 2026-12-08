import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { useAuthStore } from '../store/authStore';
import { hasPermission, type GuestProblem } from '../../shared/types';
import {
  IconSnowflake, IconDroplet, IconPlunger, IconZap, IconTv, IconWifi, IconKey, IconSparkles, IconHelpCircle,
  IconArrowLeft, IconArrowRight, IconBackspace, IconCamera, IconCheckCircle, IconX, IconMapPin, IconBed, IconAlertCircle,
  IconChevronDown,
} from '../components/icons';
import Flag from '../components/Flag';

/**
 * "Borne client": the guest-facing screen on a tablet at the front desk.
 * Three taps — what's wrong, which room, send — with an optional comment and
 * photo. No account, four languages, big targets, and it resets itself so the
 * next guest starts clean.
 */

type Lang = 'fr' | 'en' | 'ar' | 'de';
type Step = 'welcome' | 'problem' | 'place' | 'details' | 'done' | 'disabled';

const LANGS: { key: Lang; label: string }[] = [
  { key: 'fr', label: 'Français' },
  { key: 'en', label: 'English' },
  { key: 'ar', label: 'العربية' },
  { key: 'de', label: 'Deutsch' },
];

const T = {
  fr: {
    welcome: 'Bienvenue', title: 'Un problème pendant votre séjour ?', subtitle: 'Signalez-le ici en quelques secondes. Notre équipe s’en occupe.',
    start: 'Signaler un problème', step: 'Étape', of: 'sur', back: 'Retour', next: 'Continuer', cancel: 'Annuler',
    whatTitle: 'Quel est le problème ?', placeTitle: 'Quel est votre numéro de chambre ?', placeHint: 'Tapez le numéro sur le clavier',
    unknownRoom: 'Chambre introuvable. Vérifiez le numéro.', commonArea: 'Ce n’est pas dans ma chambre', pickArea: 'Où se trouve le problème ?',
    myRoom: 'C’est dans ma chambre', detailsTitle: 'Voulez-vous ajouter un détail ?', optional: 'Facultatif — vous pouvez envoyer directement.',
    detailsPh: 'Ex. : la climatisation fait du bruit et ne refroidit pas', namePh: 'Votre nom (facultatif)', photo: 'Prendre une photo avec la tablette',
phoneTitle: 'La photo est sur votre téléphone ?', phoneText: 'Scannez ce code avec l’appareil photo de votre téléphone, puis choisissez la photo.', photosCount: 'photo(s) ajoutée(s)',
    photoAdded: 'Photo ajoutée', remove: 'Retirer', send: 'Envoyer', sending: 'Envoi…', room: 'Chambre',
    thanks: 'Merci, c’est envoyé !', thanksText: 'Notre équipe a été prévenue et va intervenir rapidement.',
    dupTitle: 'Déjà signalé', dupText: 'Ce problème a déjà été signalé. Notre équipe est prévenue et s’en occupe.',
    ticket: 'Votre numéro de suivi', finish: 'Terminer', backHome: 'Retour à l’accueil dans', seconds: 's',
    error: 'L’envoi a échoué. Réessayez ou adressez-vous à la réception.',
    disabled: 'Borne indisponible', disabledText: 'Merci de vous adresser directement à la réception.', staff: 'Personnel',
    problems: { ac: 'Climatisation / chauffage', water: 'Eau chaude / fuite', clog: 'WC / lavabo bouché', electricity: 'Lumière / électricité', tv: 'Télévision', wifi: 'Wi-Fi / Internet', door: 'Porte / serrure / carte', cleaning: 'Ménage / linge', other: 'Autre problème' },
  },
  en: {
    welcome: 'Welcome', title: 'Something wrong during your stay?', subtitle: 'Report it here in a few seconds. Our team will take care of it.',
    start: 'Report a problem', step: 'Step', of: 'of', back: 'Back', next: 'Continue', cancel: 'Cancel',
    whatTitle: 'What is the problem?', placeTitle: 'What is your room number?', placeHint: 'Type the number on the keypad',
    unknownRoom: 'Room not found. Please check the number.', commonArea: 'It’s not in my room', pickArea: 'Where is the problem?',
    myRoom: 'It’s in my room', detailsTitle: 'Would you like to add details?', optional: 'Optional — you can send right away.',
    detailsPh: 'E.g. the air conditioning is noisy and not cooling', namePh: 'Your name (optional)', photo: 'Take a photo with the tablet',
phoneTitle: 'Photo on your phone?', phoneText: 'Scan this code with your phone camera, then choose the photo.', photosCount: 'photo(s) added',
    photoAdded: 'Photo added', remove: 'Remove', send: 'Send', sending: 'Sending…', room: 'Room',
    thanks: 'Thank you, it’s sent!', thanksText: 'Our team has been notified and will be with you shortly.',
    dupTitle: 'Already reported', dupText: 'This problem has already been reported. Our team is on it.',
    ticket: 'Your reference number', finish: 'Done', backHome: 'Back to start in', seconds: 's',
    error: 'Sending failed. Please try again or ask the front desk.',
    disabled: 'Kiosk unavailable', disabledText: 'Please ask the front desk directly.', staff: 'Staff',
    problems: { ac: 'Air conditioning / heating', water: 'Hot water / leak', clog: 'Blocked toilet / sink', electricity: 'Lights / electricity', tv: 'Television', wifi: 'Wi-Fi / Internet', door: 'Door / lock / key card', cleaning: 'Cleaning / linen', other: 'Other problem' },
  },
  ar: {
    welcome: 'مرحبًا بكم', title: 'هل تواجه مشكلة أثناء إقامتك؟', subtitle: 'أبلغ عنها هنا في ثوانٍ، وسيتكفّل بها فريقنا.',
    start: 'الإبلاغ عن مشكلة', step: 'الخطوة', of: 'من', back: 'رجوع', next: 'متابعة', cancel: 'إلغاء',
    whatTitle: 'ما هي المشكلة؟', placeTitle: 'ما هو رقم غرفتك؟', placeHint: 'اكتب الرقم على لوحة الأرقام',
    unknownRoom: 'الغرفة غير موجودة. تحقّق من الرقم.', commonArea: 'المشكلة ليست في غرفتي', pickArea: 'أين توجد المشكلة؟',
    myRoom: 'المشكلة في غرفتي', detailsTitle: 'هل تريد إضافة تفاصيل؟', optional: 'اختياري — يمكنك الإرسال مباشرة.',
    detailsPh: 'مثال: المكيّف يصدر ضجيجًا ولا يبرّد', namePh: 'اسمك (اختياري)', photo: 'التقاط صورة بالجهاز اللوحي',
phoneTitle: 'الصورة في هاتفك؟', phoneText: 'امسح هذا الرمز بكاميرا هاتفك، ثم اختر الصورة.', photosCount: 'صورة مضافة',
    photoAdded: 'تمت إضافة الصورة', remove: 'حذف', send: 'إرسال', sending: 'جارٍ الإرسال…', room: 'غرفة',
    thanks: 'شكرًا، تم الإرسال!', thanksText: 'تم إعلام فريقنا وسيتدخّل في أقرب وقت.',
    dupTitle: 'تم الإبلاغ مسبقًا', dupText: 'تم الإبلاغ عن هذه المشكلة من قبل، وفريقنا يعمل عليها.',
    ticket: 'رقم المتابعة', finish: 'إنهاء', backHome: 'العودة إلى البداية خلال', seconds: 'ث',
    error: 'فشل الإرسال. أعد المحاولة أو توجّه إلى الاستقبال.',
    disabled: 'الجهاز غير متاح', disabledText: 'يرجى التوجّه مباشرة إلى الاستقبال.', staff: 'الموظفون',
    problems: { ac: 'التكييف / التدفئة', water: 'الماء الساخن / تسرّب', clog: 'انسداد المرحاض / الحوض', electricity: 'الإنارة / الكهرباء', tv: 'التلفاز', wifi: 'الواي فاي / الإنترنت', door: 'الباب / القفل / البطاقة', cleaning: 'التنظيف / المناشف', other: 'مشكلة أخرى' },
  },
  de: {
    welcome: 'Willkommen', title: 'Ein Problem während Ihres Aufenthalts?', subtitle: 'Melden Sie es hier in wenigen Sekunden. Unser Team kümmert sich darum.',
    start: 'Problem melden', step: 'Schritt', of: 'von', back: 'Zurück', next: 'Weiter', cancel: 'Abbrechen',
    whatTitle: 'Was ist das Problem?', placeTitle: 'Wie lautet Ihre Zimmernummer?', placeHint: 'Geben Sie die Nummer auf dem Ziffernfeld ein',
    unknownRoom: 'Zimmer nicht gefunden. Bitte prüfen Sie die Nummer.', commonArea: 'Es ist nicht in meinem Zimmer', pickArea: 'Wo ist das Problem?',
    myRoom: 'Es ist in meinem Zimmer', detailsTitle: 'Möchten Sie Details hinzufügen?', optional: 'Optional — Sie können direkt senden.',
    detailsPh: 'Z. B. die Klimaanlage ist laut und kühlt nicht', namePh: 'Ihr Name (optional)', photo: 'Foto mit dem Tablet aufnehmen',
phoneTitle: 'Foto auf Ihrem Handy?', phoneText: 'Scannen Sie diesen Code mit der Handykamera und wählen Sie das Foto aus.', photosCount: 'Foto(s) hinzugefügt',
    photoAdded: 'Foto hinzugefügt', remove: 'Entfernen', send: 'Senden', sending: 'Wird gesendet…', room: 'Zimmer',
    thanks: 'Danke, gesendet!', thanksText: 'Unser Team wurde informiert und kommt in Kürze.',
    dupTitle: 'Bereits gemeldet', dupText: 'Dieses Problem wurde bereits gemeldet. Unser Team kümmert sich darum.',
    ticket: 'Ihre Referenznummer', finish: 'Fertig', backHome: 'Zurück zum Start in', seconds: 's',
    error: 'Senden fehlgeschlagen. Bitte erneut versuchen oder an der Rezeption fragen.',
    disabled: 'Terminal nicht verfügbar', disabledText: 'Bitte wenden Sie sich direkt an die Rezeption.', staff: 'Personal',
    problems: { ac: 'Klimaanlage / Heizung', water: 'Warmwasser / Leck', clog: 'Toilette / Waschbecken verstopft', electricity: 'Licht / Strom', tv: 'Fernseher', wifi: 'WLAN / Internet', door: 'Tür / Schloss / Karte', cleaning: 'Reinigung / Wäsche', other: 'Anderes Problem' },
  },
} satisfies Record<Lang, any>;

const PROBLEMS: { key: GuestProblem; icon: (p: any) => JSX.Element; tone: string }[] = [
  { key: 'ac', icon: IconSnowflake, tone: 'text-sky-500 bg-sky-500/10' },
  { key: 'water', icon: IconDroplet, tone: 'text-blue-500 bg-blue-500/10' },
  { key: 'clog', icon: IconPlunger, tone: 'text-orange-600 bg-orange-500/10' },
  { key: 'electricity', icon: IconZap, tone: 'text-amber-500 bg-amber-500/10' },
  { key: 'tv', icon: IconTv, tone: 'text-violet-500 bg-violet-500/10' },
  { key: 'wifi', icon: IconWifi, tone: 'text-indigo-500 bg-indigo-500/10' },
  { key: 'door', icon: IconKey, tone: 'text-yellow-700 bg-yellow-600/10' },
  { key: 'cleaning', icon: IconSparkles, tone: 'text-emerald-600 bg-emerald-500/10' },
  { key: 'other', icon: IconHelpCircle, tone: 'text-ink-soft bg-surface-alt' },
];

/** Back to the welcome screen after this long without a touch (mid-report), and this long on the thank-you screen. */
const IDLE_MS = 90_000;
/** Photos per report (tablet + phone), same limit as the server. */
const MAX_PHOTOS = 3;
const DONE_SECONDS = 15;

interface Info {
  hotel_name: string;
  rooms: { id: number; room_number: string }[];
  areas: { id: number; name: string }[];
}

export default function KioskPage({ onExit }: { onExit: () => void }) {
  const [lang, setLang] = useState<Lang>('fr');
  const t = T[lang];
  const [info, setInfo] = useState<Info | null>(null);
  const [step, setStep] = useState<Step>('welcome');
  const [problem, setProblem] = useState<GuestProblem | null>(null);
  const [roomText, setRoomText] = useState('');
  const [areaMode, setAreaMode] = useState(false);
  const [areaId, setAreaId] = useState<number | null>(null);
  const [details, setDetails] = useState('');
  const [guestName, setGuestName] = useState('');
  const [photo, setPhoto] = useState<string | null>(null);
  /** Guest's own phone: upload session behind the QR code, and the photos received through it. */
  const [upload, setUpload] = useState<{ session: string; token: string } | null>(null);
  const [phonePhotos, setPhonePhotos] = useState<{ id: number; file_path: string }[]>([]);
  const [qr, setQr] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ ticket_number: string; duplicate: boolean } | null>(null);
  const [staffOpen, setStaffOpen] = useState(false);

  const loadInfo = useCallback(async () => {
    try {
      setInfo(await window.api.kiosk.info());
      setStep((s) => (s === 'disabled' ? 'welcome' : s));
    } catch (e: any) {
      if (e?.status === 401) setStep('disabled');
    }
  }, []);
  useEffect(() => {
    loadInfo();
    const id = setInterval(loadInfo, 10 * 60_000); // pick up new rooms without anyone touching the tablet
    return () => clearInterval(id);
  }, [loadInfo]);

  const reset = useCallback(() => {
    setStep((s) => (s === 'disabled' ? s : 'welcome'));
    setLang('fr');
    setProblem(null);
    setRoomText('');
    setAreaMode(false);
    setAreaId(null);
    setDetails('');
    setGuestName('');
    setPhoto(null);
    setUpload(null);
    setPhonePhotos([]);
    setQr(null);
    setError(null);
    setResult(null);
    setSending(false);
  }, []);

  // idle reset: a guest who walks away mid-report doesn't leave their room number on screen
  const lastTouch = useRef(Date.now());
  useEffect(() => {
    const touch = () => (lastTouch.current = Date.now());
    window.addEventListener('pointerdown', touch);
    window.addEventListener('keydown', touch);
    const id = setInterval(() => {
      if (step !== 'welcome' && step !== 'done' && step !== 'disabled' && !staffOpen && Date.now() - lastTouch.current > (step === 'details' ? 2 * IDLE_MS : IDLE_MS)) reset();
    }, 5000);
    return () => {
      window.removeEventListener('pointerdown', touch);
      window.removeEventListener('keydown', touch);
      clearInterval(id);
    };
  }, [step, staffOpen, reset]);

  const room = useMemo(() => {
    const q = roomText.trim().toLowerCase();
    return q ? info?.rooms.find((r) => r.room_number.trim().toLowerCase() === q) ?? null : null;
  }, [roomText, info]);
  const suggestions = useMemo(() => {
    const q = roomText.trim().toLowerCase();
    if (!q || room) return [];
    return (info?.rooms ?? []).filter((r) => r.room_number.toLowerCase().startsWith(q)).slice(0, 6);
  }, [roomText, room, info]);
  const placeOk = areaMode ? areaId != null : room != null;
  const placeLabel = areaMode ? info?.areas.find((a) => a.id === areaId)?.name : room ? `${t.room} ${room.room_number}` : '';

  // details step: get a phone-upload link once per report, then watch for photos sent through it
  useEffect(() => {
    if (step !== 'details' || upload) return;
    window.api.kiosk.uploadLink().then(setUpload).catch(() => {});
  }, [step, upload]);
  useEffect(() => {
    if (!upload) return;
    const url = `${location.origin}/?photo=${encodeURIComponent(upload.token)}&l=${lang}`;
    QRCode.toDataURL(url, { margin: 1, width: 360, errorCorrectionLevel: 'L' }).then(setQr).catch(() => setQr(null));
  }, [upload, lang]);
  useEffect(() => {
    if (step !== 'details' || !upload) return;
    let alive = true;
    const poll = async () => {
      try {
        const rows = await window.api.kiosk.uploads(upload.session);
        if (!alive) return;
        setPhonePhotos((prev) => {
          if (rows.length > prev.length) lastTouch.current = Date.now(); // the guest is busy on their phone
          return rows.length === prev.length && rows.every((r, i) => r.id === prev[i].id) ? prev : rows;
        });
      } catch {
        /* next poll */
      }
    };
    poll();
    const id = setInterval(poll, 2500);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, [step, upload]);

  async function removePhonePhoto(id: number) {
    setPhonePhotos((p) => p.filter((x) => x.id !== id));
    await window.api.kiosk.removeUpload(upload!.session, id).catch(() => {});
  }

  const photoCount = (photo ? 1 : 0) + phonePhotos.length;

  async function addPhoto() {
    try {
      const p = await window.api.photos.pick(0, true);
      if (p) setPhoto(p);
    } catch {
      /* unreadable image: just ignore it, the photo is optional */
    }
  }

  async function send() {
    if (!problem || !placeOk || sending) return;
    setSending(true);
    setError(null);
    try {
      const r = await window.api.kiosk.report({
        problem,
        room_id: areaMode ? null : room!.id,
        area_id: areaMode ? areaId : null,
        details,
        guest_name: guestName,
        photo,
        lang,
        upload_session: upload?.session ?? null,
      });
      setResult(r);
      setStep('done');
    } catch (e: any) {
      if (e?.status === 401) setStep('disabled');
      else setError(t.error);
    } finally {
      setSending(false);
    }
  }

  const stepIndex = step === 'problem' ? 1 : step === 'place' ? 2 : step === 'details' ? 3 : 0;
  const rtl = lang === 'ar';

  return (
    <div dir={rtl ? 'rtl' : 'ltr'} className="h-[100dvh] flex flex-col bg-canvas text-ink select-none overflow-hidden">
      {/* top bar */}
      <header className="shrink-0 flex items-center justify-between gap-3 px-3 sm:px-5 md:px-8 py-3 sm:py-4 border-b border-line bg-surface">
        <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
          <div className="w-9 h-9 sm:w-11 sm:h-11 rounded-xl bg-brand-600 text-white flex items-center justify-center shrink-0">
            <IconBed size={20} />
          </div>
          <div className="min-w-0">
            <div className="text-base sm:text-lg font-bold truncate">{info?.hotel_name || ' '}</div>
            {stepIndex > 0 && (
              <div className="text-sm text-ink-faint">
                {t.step} {stepIndex} {t.of} 3
              </div>
            )}
          </div>
        </div>
        <LangPicker lang={lang} onChange={setLang} />
      </header>

      {stepIndex > 0 && (
        <div className="shrink-0 h-1.5 bg-line">
          <div className="h-full bg-brand-600 transition-all duration-300" style={{ width: `${(stepIndex / 3) * 100}%` }} />
        </div>
      )}

      <main className="flex-1 min-h-0 overflow-y-auto">
        <div className="max-w-4xl mx-auto px-5 md:px-8 py-6 md:py-10 h-full">
          {step === 'welcome' && (
            <div className="h-full flex flex-col items-center justify-center text-center gap-6">
              <div className="text-brand-600 font-semibold text-lg">{t.welcome}</div>
              <h1 className="text-3xl md:text-5xl font-bold tracking-tight leading-tight max-w-2xl">{t.title}</h1>
              <p className="text-lg md:text-xl text-ink-soft max-w-xl">{t.subtitle}</p>
              <button onClick={() => setStep('problem')} className="btn-primary !text-xl !px-10 !py-6 !rounded-2xl mt-4 shadow-float">
                {t.start}
                <IconArrowRight size={24} className={rtl ? 'rotate-180' : ''} />
              </button>
            </div>
          )}

          {step === 'problem' && (
            <>
              <h2 className="text-2xl md:text-3xl font-bold mb-6">{t.whatTitle}</h2>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 md:gap-4">
                {PROBLEMS.map((p) => (
                  <button
                    key={p.key}
                    onClick={() => {
                      setProblem(p.key);
                      setStep('place');
                    }}
                    className={`card flex flex-col items-center justify-center gap-3 p-5 md:p-7 min-h-[140px] text-center transition-all active:scale-[0.97] hover:border-brand-500 ${
                      problem === p.key ? 'ring-2 ring-brand-500 border-brand-500' : ''
                    }`}
                  >
                    <span className={`w-16 h-16 rounded-2xl flex items-center justify-center ${p.tone}`}>
                      <p.icon size={34} />
                    </span>
                    <span className="text-base md:text-lg font-semibold leading-snug">{t.problems[p.key]}</span>
                  </button>
                ))}
              </div>
            </>
          )}

          {step === 'place' && !areaMode && (
            <div className="flex flex-col items-center">
              <h2 className="text-2xl md:text-3xl font-bold mb-2 text-center">{t.placeTitle}</h2>
              <p className="text-ink-soft mb-6">{t.placeHint}</p>
              <div
                dir="ltr"
                className={`w-full max-w-sm h-20 rounded-2xl border-2 flex items-center justify-center text-4xl font-bold tracking-widest mb-2 ${
                  room ? 'border-emerald-500 bg-emerald-500/5' : 'border-line-strong bg-surface'
                }`}
              >
                {roomText || <span className="text-ink-faint">—</span>}
              </div>
              <div className="h-10 flex items-center gap-2 flex-wrap justify-center">
                {suggestions.map((r) => (
                  <button key={r.id} onClick={() => setRoomText(r.room_number)} className="btn-secondary btn-sm !rounded-full">
                    {r.room_number}
                  </button>
                ))}
                {!room && !suggestions.length && roomText.length >= 2 && (
                  <span className="text-sm text-red-600 dark:text-red-400">{t.unknownRoom}</span>
                )}
              </div>
              <Keypad value={roomText} onChange={setRoomText} />
              <button onClick={() => setAreaMode(true)} className="btn-ghost btn-md mt-5 !text-base">
                <IconMapPin size={18} /> {t.commonArea}
              </button>
            </div>
          )}

          {step === 'place' && areaMode && (
            <>
              <h2 className="text-2xl md:text-3xl font-bold mb-6">{t.pickArea}</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {(info?.areas ?? []).map((a) => (
                  <button
                    key={a.id}
                    onClick={() => setAreaId(a.id)}
                    className={`card p-5 text-start text-lg font-semibold flex items-center gap-3 transition-all active:scale-[0.98] ${
                      areaId === a.id ? 'ring-2 ring-brand-500 border-brand-500' : 'hover:border-brand-500'
                    }`}
                  >
                    <IconMapPin size={22} className="text-brand-600 shrink-0" />
                    {a.name}
                  </button>
                ))}
              </div>
              <button
                onClick={() => {
                  setAreaMode(false);
                  setAreaId(null);
                }}
                className="btn-ghost btn-md mt-5 !text-base"
              >
                <IconBed size={18} /> {t.myRoom}
              </button>
            </>
          )}

          {step === 'details' && problem && (
            <div className="max-w-2xl mx-auto">
              <div className="flex flex-wrap gap-2 mb-5">
                <span className="px-3 py-1.5 rounded-full bg-brand-600/10 text-brand-700 dark:text-brand-300 font-semibold">{t.problems[problem]}</span>
                <span className="px-3 py-1.5 rounded-full bg-surface-alt font-semibold">{placeLabel}</span>
              </div>
              <h2 className="text-2xl md:text-3xl font-bold mb-1">{t.detailsTitle}</h2>
              <p className="text-ink-soft mb-5">{t.optional}</p>
              <textarea
                className="input !text-lg !p-4 !rounded-2xl min-h-[130px] resize-none mb-3"
                placeholder={t.detailsPh}
                value={details}
                maxLength={1000}
                onChange={(e) => setDetails(e.target.value)}
              />
              <input className="input-lg mb-4" placeholder={t.namePh} value={guestName} maxLength={80} onChange={(e) => setGuestName(e.target.value)} />
              {photoCount > 0 && (
                <div className="flex items-center gap-3 flex-wrap mb-4">
                  {[...(photo ? [{ key: 'tablet', src: photo, remove: () => setPhoto(null) }] : []),
                    ...phonePhotos.map((u) => ({ key: String(u.id), src: u.file_path, remove: () => removePhonePhoto(u.id) }))].map((ph) => (
                    <div key={ph.key} className="relative">
                      <img src={ph.src} alt="" className="w-24 h-24 rounded-xl object-cover border border-line" />
                      <button onClick={ph.remove} aria-label={t.remove} className="absolute -top-2 -end-2 w-8 h-8 rounded-full bg-surface border border-line shadow-xs flex items-center justify-center">
                        <IconX size={16} />
                      </button>
                    </div>
                  ))}
                  <span className="font-semibold text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5">
                    <IconCheckCircle size={20} /> {photoCount} {t.photosCount}
                  </span>
                </div>
              )}
              {photoCount < MAX_PHOTOS && (
                <div className="grid sm:grid-cols-[auto_1fr] gap-4 items-center card p-4">
                  <div className="w-40 h-40 mx-auto rounded-xl bg-white p-2 flex items-center justify-center">
                    {qr ? <img src={qr} alt="QR" className="w-full h-full" /> : <span className="text-ink-faint text-sm">…</span>}
                  </div>
                  <div className="text-center sm:text-start">
                    <div className="text-lg font-bold mb-1">{t.phoneTitle}</div>
                    <p className="text-ink-soft mb-3">{t.phoneText}</p>
                    {!photo && (
                      <button onClick={addPhoto} className="btn-secondary !py-3 !px-4 !rounded-xl">
                        <IconCamera size={20} /> {t.photo}
                      </button>
                    )}
                  </div>
                </div>
              )}
              {error && (
                <div className="mt-4 p-4 rounded-xl bg-red-500/10 text-red-700 dark:text-red-300 flex items-center gap-2">
                  <IconAlertCircle size={20} /> {error}
                </div>
              )}
            </div>
          )}

          {step === 'done' && result && <DoneScreen t={t} result={result} onFinish={reset} />}

          {step === 'disabled' && (
            <div className="h-full flex flex-col items-center justify-center text-center gap-4">
              <IconAlertCircle size={56} className="text-ink-faint" />
              <h1 className="text-3xl font-bold">{t.disabled}</h1>
              <p className="text-lg text-ink-soft">{t.disabledText}</p>
            </div>
          )}
        </div>
      </main>

      {/* bottom navigation for the three steps */}
      {stepIndex > 0 && (
        <footer className="shrink-0 border-t border-line bg-surface px-5 md:px-8 py-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <div className="max-w-4xl mx-auto flex items-center gap-3">
            <button
              onClick={() => {
                if (step === 'problem') reset();
                else if (step === 'place') setStep('problem');
                else setStep('place');
              }}
              className="btn-secondary !text-lg !px-6 !py-4 !rounded-2xl"
            >
              {step === 'problem' ? <IconX size={22} /> : <IconArrowLeft size={22} className={rtl ? 'rotate-180' : ''} />}
              {step === 'problem' ? t.cancel : t.back}
            </button>
            <div className="flex-1" />
            {step === 'place' && (
              <button disabled={!placeOk} onClick={() => setStep('details')} className="btn-primary !text-lg !px-8 !py-4 !rounded-2xl disabled:opacity-40">
                {t.next}
                <IconArrowRight size={22} className={rtl ? 'rotate-180' : ''} />
              </button>
            )}
            {step === 'details' && (
              <button disabled={sending} onClick={send} className="btn-success !text-lg !px-10 !py-4 !rounded-2xl disabled:opacity-60">
                {sending ? t.sending : t.send}
                {!sending && <IconCheckCircle size={22} />}
              </button>
            )}
          </div>
        </footer>
      )}

      {/* discreet way back to the staff app */}
      {(step === 'welcome' || step === 'disabled') && (
        <button onClick={() => setStaffOpen(true)} className="fixed bottom-3 end-3 text-xs text-ink-faint/60 hover:text-ink-soft px-3 py-2">
          {t.staff}
        </button>
      )}
      {staffOpen && <StaffExit onClose={() => setStaffOpen(false)} onExit={onExit} />}
    </div>
  );
}

function Keypad({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const press = (k: string) => {
    if (k === 'del') onChange(value.slice(0, -1));
    else if (value.length < 8) onChange(value + k);
  };
  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'clear', '0', 'del'];
  return (
    <div dir="ltr" className="grid grid-cols-3 gap-3 w-full max-w-sm mt-2">
      {keys.map((k) =>
        k === 'clear' ? (
          <button key={k} onClick={() => onChange('')} className="h-16 rounded-2xl text-ink-faint text-lg font-semibold hover:bg-surface-alt active:scale-95 transition">
            C
          </button>
        ) : (
          <button
            key={k}
            onClick={() => press(k)}
            className="h-16 rounded-2xl bg-surface border border-line text-2xl font-bold shadow-xs hover:bg-surface-alt active:scale-95 transition flex items-center justify-center"
          >
            {k === 'del' ? <IconBackspace size={26} /> : k}
          </button>
        )
      )}
    </div>
  );
}

/**
 * Phone: one flag that opens a small menu. Tablet: a row of flags.
 * Large screens: flag and language name.
 */
function LangPicker({ lang, onChange }: { lang: Lang; onChange: (l: Lang) => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, [open]);
  const current = LANGS.find((l) => l.key === lang)!;

  return (
    <div className="shrink-0">
      {/* phone */}
      <div ref={ref} className="relative sm:hidden">
        <button
          onClick={() => setOpen((v) => !v)}
          aria-haspopup="menu"
          aria-expanded={open}
          aria-label={current.label}
          className="flex items-center gap-1 rounded-xl border border-line px-2 py-2 hover:bg-surface-alt"
        >
          <Flag code={lang} />
          <IconChevronDown size={14} className={`text-ink-faint transition-transform ${open ? 'rotate-180' : ''}`} />
        </button>
        {open && (
          <div role="menu" className="absolute top-full end-0 mt-1.5 w-44 card shadow-float p-1.5 z-50">
            {LANGS.map((l) => (
              <button
                key={l.key}
                role="menuitem"
                onClick={() => {
                  onChange(l.key);
                  setOpen(false);
                }}
                className={`w-full flex items-center gap-2.5 px-2.5 py-2.5 rounded-lg text-sm font-semibold ${
                  lang === l.key ? 'bg-brand-600 text-white' : 'text-ink-soft hover:bg-surface-alt'
                }`}
              >
                <Flag code={l.key} />
                {l.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* tablet and up */}
      <div className="hidden sm:flex items-center gap-1.5">
        {LANGS.map((l) => (
          <button
            key={l.key}
            onClick={() => onChange(l.key)}
            title={l.label}
            aria-label={l.label}
            aria-pressed={lang === l.key}
            className={`flex items-center gap-2 px-2.5 lg:px-3.5 py-2.5 rounded-xl text-sm font-semibold transition-colors ${
              lang === l.key ? 'bg-brand-600 text-white' : 'text-ink-soft hover:bg-surface-alt'
            }`}
          >
            <Flag code={l.key} />
            <span className="hidden lg:inline">{l.label}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

function DoneScreen({ t, result, onFinish }: { t: (typeof T)[Lang]; result: { ticket_number: string; duplicate: boolean }; onFinish: () => void }) {
  const [left, setLeft] = useState(DONE_SECONDS);
  useEffect(() => {
    if (left <= 0) {
      onFinish();
      return;
    }
    const id = setTimeout(() => setLeft((n) => n - 1), 1000);
    return () => clearTimeout(id);
  }, [left, onFinish]);
  return (
    <div className="h-full flex flex-col items-center justify-center text-center gap-5">
      <div className="w-28 h-28 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
        <IconCheckCircle size={64} />
      </div>
      <h1 className="text-3xl md:text-4xl font-bold">{result.duplicate ? t.dupTitle : t.thanks}</h1>
      <p className="text-lg md:text-xl text-ink-soft max-w-lg">{result.duplicate ? t.dupText : t.thanksText}</p>
      <div className="card px-6 py-4 mt-2">
        <div className="text-sm text-ink-faint">{t.ticket}</div>
        <div dir="ltr" className="text-2xl font-bold tracking-wide">{result.ticket_number}</div>
      </div>
      <button onClick={onFinish} className="btn-primary !text-lg !px-10 !py-4 !rounded-2xl mt-2">
        {t.finish}
      </button>
      <div className="text-sm text-ink-faint">
        {t.backHome} {left} {t.seconds}
      </div>
    </div>
  );
}

/** Staff sign in to leave kiosk mode; only roles allowed to set a kiosk up can take it down. */
function StaffExit({ onClose, onExit }: { onClose: () => void; onExit: () => void }) {
  const login = useAuthStore((s) => s.login);
  const logout = useAuthStore((s) => s.logout);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await login(username.trim(), password);
      const user = useAuthStore.getState().user;
      if (!user || !hasPermission(user.role, 'kiosk.setup')) {
        logout();
        throw new Error('Ce compte ne peut pas quitter la borne.');
      }
      onExit();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div dir="ltr" className="fixed inset-0 z-50 bg-overlay/50 flex items-center justify-center p-4" onClick={onClose}>
      <form onSubmit={submit} onClick={(e) => e.stopPropagation()} className="card p-6 w-full max-w-sm shadow-float">
        <h2 className="text-lg font-bold mb-1">Quitter la borne client</h2>
        <p className="text-sm text-ink-soft mb-4">Connexion du personnel (réception, responsable ou administrateur).</p>
        <label className="label">Identifiant</label>
        <input className="input mb-3" autoFocus autoComplete="off" value={username} onChange={(e) => setUsername(e.target.value)} />
        <label className="label">Mot de passe</label>
        <input className="input mb-3" type="password" autoComplete="off" value={password} onChange={(e) => setPassword(e.target.value)} />
        {error && <div className="text-sm text-red-600 dark:text-red-400 mb-3">{error}</div>}
        <div className="flex gap-2 justify-end">
          <button type="button" onClick={onClose} className="btn-ghost btn-md">
            Annuler
          </button>
          <button disabled={busy || !username || !password} className="btn-primary btn-md">
            Se connecter
          </button>
        </div>
      </form>
    </div>
  );
}
