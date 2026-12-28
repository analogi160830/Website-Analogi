import React, { useEffect, useMemo, useRef, useState } from 'react';
import { isExtraTime } from '../../utils/sessions';
import {
  Camera,
  Sparkles,
  Calendar,
  Clock,
  MapPin,
  CheckCircle2,
  ArrowLeft,
  User,
  Phone,
  GraduationCap,
  Send,
  AlertCircle,
  Loader2,
  Check,
  Plus,
  Trash2
} from 'lucide-react';
import { AddOnItem, BookingRequest, PackagePlan, Region } from '../../types';
import { BookingFaq } from './BookingFaq';
import { parseStartMinutes } from '../../utils/sessionHours';
import { formatRupiah, formatDateIndo, buildWhatsAppLink } from '../../utils/formatters';
import { setAdminWhatsapp, useAdminWhatsapp } from '../../utils/adminContact';
import { SessionTimePicker } from '../common/SessionTimePicker';
import { BRAND, BANK_LINE } from '../../config/brand';
import {
  fetchPublicCatalogFromFirestore,
  submitPublicBookingToFirestore
} from '../../services/firestoreSync';
import { supabase } from '../../lib/supabase';

interface SessionDraft {
  key: string;
  region: Region;
  packageId: string;
  addons: string[];
  photoDate: string;
  sessionTime: string;
  photoLocation: string;
  notes: string;
}

const MAX_SESSIONS = 5;

const HERO_BG = `url('${BRAND.images.hero}')`;

function newDraft(base?: Partial<SessionDraft>): SessionDraft {
  return {
    key: `s-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    region: 'malang',
    packageId: '',
    addons: [],
    photoDate: '',
    sessionTime: '08:30 - 10:00',
    photoLocation: '',
    notes: '',
    ...base
  };
}

function parseRange(text: string): [number, number] | null {
  const m = text.match(/(\d{1,2})\s*[:.]\s*(\d{2})\D+(\d{1,2})\s*[:.]\s*(\d{2})/);
  if (m) return [Number(m[1]) * 60 + Number(m[2]), Number(m[3]) * 60 + Number(m[4])];
  const start = parseStartMinutes(text);
  return start === null ? null : [start, start + 1];
}

interface PublicBookingFormProps {
  onExitBooking: () => void;
  onOpenClientPortal: () => void;
}

export const PublicBookingForm: React.FC<PublicBookingFormProps> = ({
  onExitBooking,
  onOpenClientPortal
}) => {
  const [packages, setPackages] = useState<PackagePlan[]>([]);
  const [addons, setAddons] = useState<AddOnItem[]>([]);
  const [selectedYear, setSelectedYear] = useState<number>(2027);
  const [isLoadingCatalog, setIsLoadingCatalog] = useState(true);

  const [clientName, setClientName] = useState('');
  const [phone, setPhone] = useState('');
  const [instagram, setInstagram] = useState('');
  const [email, setEmail] = useState('');
  const [campus, setCampus] = useState('');

  const [sessions, setSessions] = useState<SessionDraft[]>([newDraft()]);
  const [activeIdx, setActiveIdx] = useState(0);
  const cur = sessions[Math.min(activeIdx, sessions.length - 1)];
  const patchActive = (patch: Partial<SessionDraft>) =>
    setSessions(prev => prev.map((x, i) => (i === activeIdx ? { ...x, ...patch } : x)));

  const region: Region = cur.region;
  const selectedPackageId = cur.packageId;
  const selectedAddons = cur.addons;
  const photoDate = cur.photoDate;
  const sessionTime = cur.sessionTime;
  const photoLocation = cur.photoLocation;
  const notes = cur.notes;
  const setSelectedPackageId = (v: string) => patchActive({ packageId: v });
  const setRegion = (r: Region) =>
    patchActive({
      region: r,
      packageId: packages.find(p => p.region === r && p.is_active)?.id || '',
      addons: cur.addons.filter(name => {
        const lower = name.toLowerCase();
        const other = r === 'malang' ? 'surabaya' : 'malang';
        return !lower.includes(other);
      })
    });
  const setPhotoDate = (v: string) => patchActive({ photoDate: v });
  const setSessionTime = (v: string) => patchActive({ sessionTime: v });
  const setPhotoLocation = (v: string) => patchActive({ photoLocation: v });
  const setNotes = (v: string) => patchActive({ notes: v });

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [submittedRequests, setSubmittedRequests] = useState<BookingRequest[]>([]);
  const [sentEarlier, setSentEarlier] = useState<BookingRequest[]>([]);

  const stepIds = addons.some(a => !isExtraTime(a.name)) ? ['area', 'paket', 'addon', 'data'] : ['area', 'paket', 'data'];
  const STEP_LABEL: Record<string, string> = { area: 'Area', paket: 'Package', addon: 'Add-On', data: 'Details' };
  const [stepIdx, setStepIdx] = useState(0);
  const safeStepIdx = Math.min(stepIdx, stepIds.length - 1);
  const stepId = stepIds[safeStepIdx];
  const isLastStep = safeStepIdx === stepIds.length - 1;
  const stepNo = (id: string) => String(stepIds.indexOf(id) + 1).padStart(2, '0');
  useEffect(() => {
    document.body.classList.add('booking-calm');
    return () => document.body.classList.remove('booking-calm');
  }, []);
  const wizardTopRef = useRef<HTMLDivElement>(null);
  const heroRef = useRef<HTMLElement>(null);
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let frame = 0;
    const update = () => {
      frame = 0;
      const el = heroRef.current;
      if (el) el.style.setProperty('--scroll', `${Math.min(window.scrollY, el.offsetHeight)}px`);
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    update();
    return () => {
      window.removeEventListener('scroll', onScroll);
      cancelAnimationFrame(frame);
    };
  }, []);
  const firstStepRender = useRef(true);
  useEffect(() => {
    if (firstStepRender.current) {
      firstStepRender.current = false;
      return;
    }
    wizardTopRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [stepIdx]);

  const adminWaNumber = useAdminWhatsapp();
  useEffect(() => {
    let active = true;
    setIsLoadingCatalog(true);
    Promise.all([
      fetch('/api/public/catalog')
        .then(res => (res.ok ? res.json() : null))
        .catch(() => null),
      fetchPublicCatalogFromFirestore().catch(() => null)
    ])
      .then(
        ([apiData, fsCatalog]: [
          { selectedYear?: number; packages?: PackagePlan[]; addons?: AddOnItem[]; admin_whatsapp?: string } | null,
          { packages: PackagePlan[]; addons: AddOnItem[]; admin_whatsapp?: string } | null
        ]) => {
          if (!active) return;
          if (fsCatalog?.admin_whatsapp) setAdminWhatsapp(fsCatalog.admin_whatsapp);
          else if (apiData?.admin_whatsapp) setAdminWhatsapp(apiData.admin_whatsapp);
          const pkgs = fsCatalog?.packages?.length
            ? fsCatalog.packages
            : Array.isArray(apiData?.packages)
            ? apiData.packages
            : [];
          const adds = fsCatalog?.addons?.length
            ? fsCatalog.addons
            : Array.isArray(apiData?.addons)
            ? apiData.addons
            : [];
          if (pkgs.length === 0) {
            setErrorMsg('Failed to load the package catalog. Reload the page to try again.');
            return;
          }
          setPackages(pkgs);
          setAddons(adds);
          if (typeof apiData?.selectedYear === 'number') setSelectedYear(apiData.selectedYear);
          const firstMlg = pkgs.find(p => p.region === 'malang' && p.is_active !== false) || pkgs[0];
          if (firstMlg) setSelectedPackageId(firstMlg.id);
        }
      )
      .finally(() => {
        if (active) setIsLoadingCatalog(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const packagesOfRegion = (r: Region) => packages.filter(p => p.region === r && p.is_active);
  const regionPackages = useMemo(
    () => packages.filter(p => p.region === region && p.is_active),
    [packages, region]
  );

  const packageOf = (d: SessionDraft) => {
    const list = packagesOfRegion(d.region);
    return list.find(p => p.id === d.packageId) || list[0] || null;
  };
  const addonsTotalOf = (d: SessionDraft) =>
    d.addons.reduce((sum, name) => sum + (addons.find(a => a.name === name)?.price || 0), 0);
  const priceOf = (d: SessionDraft) => (packageOf(d)?.price || 0) + addonsTotalOf(d);

  const activePackage = packageOf(cur);
  const totalPrice = sessions.reduce((sum, d) => sum + priceOf(d), 0);
  const multi = sessions.length > 1;

  const toggleAddon = (name: string) =>
    patchActive({
      addons: cur.addons.includes(name) ? cur.addons.filter(item => item !== name) : [...cur.addons, name]
    });

  const regionAddons = addons.filter(
    a => !a.name.toLowerCase().includes(region === 'malang' ? 'surabaya' : 'malang')
  );
  const addonOption = (addon: AddOnItem) => {
    const checked = selectedAddons.includes(addon.name);
    return (
      <button
        key={addon.id}
        type="button"
        onClick={() => toggleAddon(addon.name)}
        className={`p-4 rounded-lg border text-left flex items-start gap-2.5 transition-all ${
          checked
            ? 'bg-[#F4F9FF] border-[#CFE3FA]'
            : 'bg-white border-[#CFE3FA] hover:border-[#CFE3FA]'
        }`}
      >
        <div
          className={`w-4 h-4 rounded mt-0.5 flex items-center justify-center border shrink-0 ${
            checked
              ? 'bg-white border-[#CFE3FA] text-[#0E2440]'
              : 'border-[#CFE3FA]'
          }`}
        >
          {checked && <Check className="w-3 h-3" />}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[#0E2440]">
              {addon.name}
            </span>
            <span className="text-[11px] text-[#1458BA] shrink-0">
              +{formatRupiah(addon.price)}
            </span>
          </div>
          <p className="text-[10px] text-[#6C86A6] mt-0.5">
            {addon.description}
          </p>
        </div>
      </button>
    );
  };

  const addSession = () => {
    if (sessions.length >= MAX_SESSIONS) return;
    const last = sessions[sessions.length - 1];
    setSessions(prev => [
      ...prev,
      newDraft({
        region: last.region,
        packageId: last.packageId,
        photoDate: last.photoDate,
        photoLocation: last.photoLocation,
        sessionTime: '11:00 - 12:30'
      })
    ]);
    setActiveIdx(sessions.length);
    setStepIdx(0);
    setErrorMsg('');
  };

  const removeSession = (idx: number) => {
    if (sessions.length <= 1) return;
    setSessions(prev => prev.filter((_, i) => i !== idx));
    setActiveIdx(prev => Math.max(0, Math.min(prev > idx ? prev - 1 : prev, sessions.length - 2)));
  };

  const findSessionProblem = (): string => {
    for (let i = 0; i < sessions.length; i++) {
      if (sessions.length > 1 && !sessions[i].sessionTime.trim()) {
        return `Fill in the time for Session ${i + 1}.`;
      }
    }
    for (let i = 0; i < sessions.length; i++) {
      for (let j = i + 1; j < sessions.length; j++) {
        const a = sessions[i];
        const b = sessions[j];
        if (!a.photoDate || a.photoDate !== b.photoDate) continue;
        const ra = parseRange(a.sessionTime);
        const rb = parseRange(b.sessionTime);
        const same = a.sessionTime.trim() === b.sessionTime.trim();
        const overlap = ra && rb ? ra[0] < rb[1] && rb[0] < ra[1] : same;
        if (overlap) {
          return `Session ${i + 1} and Session ${j + 1} overlap on the same date. Change one of the times.`;
        }
      }
    }
    return '';
  };

  const sendOne = async (
    d: SessionDraft,
    sessionNo: number,
    sessionTotal: number,
    groupId: string
  ): Promise<BookingRequest> => {
    const pkg = packageOf(d);
    if (!pkg) throw new Error('Please choose a photo package first.');
    const label = sessionTotal > 1 ? `[Session ${sessionNo} of ${sessionTotal}] ` : '';
    const noteText = `${label}${d.notes.trim()}`.trim();
    const sessionFields =
      sessionTotal > 1
        ? { booking_group_id: groupId, session_no: sessionNo, session_total: sessionTotal }
        : {};

    let created: BookingRequest | null = null;
    let savedToExpress = false;
    let serverError = '';
    if (!supabase) {
      try {
        const res = await fetch('/api/public/booking', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            client_name: clientName,
            phone,
            email: email.trim().toLowerCase() || undefined,
            instagram,
            campus,
            region: d.region,
            package_id: pkg.id,
            selected_addons: d.addons,
            photo_date: d.photoDate,
            session_time: d.sessionTime,
            photo_location: d.photoLocation,
            notes: noteText,
            ...sessionFields
          })
        });
        const data = (await res.json().catch(() => null)) as {
          ok?: boolean;
          request?: BookingRequest;
          error?: string;
        } | null;
        if (res.ok && data?.ok && data.request) {
          created = data.request;
          savedToExpress = true;
        } else if (res.status === 400 || res.status === 429) {
          serverError = data?.error || 'Invalid reservation form data.';
        }
      } catch {
        // Lanjut ke penyimpanan langsung Supabase di bawah.
      }
      if (serverError) throw new Error(serverError);
    }

    if (!created) {
      if (clientName.trim().length < 2) throw new Error('Full name is required (minimum 2 characters).');
      if (phone.replace(/\D/g, '').length < 8) throw new Error('Invalid WhatsApp number.');
      if (campus.trim().length < 2) throw new Error('Campus name is required.');
      const now = new Date();
      created = {
        id: `req-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        client_name: clientName.trim(),
        phone: phone.trim(),
        email: email.trim().toLowerCase() || undefined,
        instagram: instagram.trim() || undefined,
        campus: campus.trim(),
        region: d.region,
        package_id: pkg.id,
        package_name: pkg.name,
        package_price: pkg.price,
        total_price: priceOf(d),
        selected_addons: d.addons,
        photo_date: d.photoDate || undefined,
        session_time: d.sessionTime || undefined,
        photo_location: d.photoLocation.trim() || undefined,
        notes: noteText || undefined,
        status: 'new',
        created_at: now.toISOString(),
        expires_at: new Date(now.getTime() + 3 * 24 * 60 * 60 * 1000).toISOString(),
        dp_verified: false,
        warning_duplicate: false,
        ...(sessionTotal > 1
          ? { group_id: groupId, session_no: sessionNo, session_total: sessionTotal }
          : {})
      };
    }

    try {
      await submitPublicBookingToFirestore(created);
    } catch (cloudErr) {
      if (!savedToExpress) {
        const detail = cloudErr instanceof Error ? cloudErr.message : 'Failed to save to the cloud database.';
        throw new Error(`Reservation failed to save to the server (${detail}). Please try again.`);
      }
    }
    return created;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    if (!activePackage) {
      setErrorMsg('Please choose a photo package first.');
      return;
    }
    const problem = findSessionProblem();
    if (problem) {
      setErrorMsg(problem);
      return;
    }

    setIsSubmitting(true);
    const groupId =
      sentEarlier[0]?.group_id || `grp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const total = sentEarlier.length + sessions.length;
    const done: BookingRequest[] = [];
    try {
      for (let i = 0; i < sessions.length; i++) {
        const no = sentEarlier.length + i + 1;
        try {
          done.push(await sendOne(sessions[i], no, total, groupId));
        } catch (err) {
          if (done.length > 0) {
            setSentEarlier(prev => [...prev, ...done]);
            setSessions(prev => prev.slice(done.length));
            setActiveIdx(0);
          }
          const msg = err instanceof Error ? err.message : 'A connection problem occurred while sending the reservation.';
          setErrorMsg(
            done.length > 0
              ? `${done.length} session(s) sent, but Session ${no} failed: ${msg} Fix it and send again. Sessions already sent won't be sent twice.`
              : msg
          );
          return;
        }
      }
      setSubmittedRequests([...sentEarlier, ...done]);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleResetNewBooking = () => {
    setSubmittedRequests([]);
    setSentEarlier([]);
    setClientName('');
    setPhone('');
    setInstagram('');
    setCampus('');
    setSessions([newDraft({ packageId: packagesOfRegion('malang')[0]?.id || '' })]);
    setActiveIdx(0);
    setErrorMsg('');
    setStepIdx(0);
  };

  return (
    <div className="min-h-screen booking-bg text-[#0E2440] font-['DM_Sans'] antialiased">
      {/* Top Bar */}
      <header
        className={
          submittedRequests.length > 0
            ? 'sticky top-0 z-20 bg-[#F4F9FF]/85 backdrop-blur-md border-b border-[#CFE3FA]'
            : 'absolute top-0 inset-x-0 z-30'
        }
      >
        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-3.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <img src={BRAND.images.logo} alt="Analogi Pict logo" className="w-10 h-10 rounded-2xl shadow-[0_8px_20px_-8px_rgba(217,87,127,0.6)] shrink-0" />
            <div className="min-w-0">
              <h1 className="text-base sm:text-lg font-extrabold tracking-tight text-[#0E2440] font-display truncate">
                Analogi Pict
              </h1>
              <p className="text-[11px] text-[#435E7E] truncate">
                Reservation Form
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onOpenClientPortal}
              className="px-3 py-1.5 rounded-lg bg-white/84 backdrop-blur-xl hover:bg-[#EAF4FF] border border-[#CFE3FA] text-xs font-semibold text-[#1458BA] flex items-center gap-1.5 whitespace-nowrap"
            >
              <Sparkles className="w-3.5 h-3.5 text-[#1458BA]" />
              <span>Client Portal</span>
            </button>
            <button
              type="button"
              onClick={onExitBooking}
              className="px-3 py-1.5 rounded-lg bg-white/84 backdrop-blur-xl hover:bg-[#EAF4FF] border border-[#CFE3FA] text-xs font-medium text-[#435E7E] hover:text-[#0E2440] flex items-center gap-1.5 whitespace-nowrap"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Back</span>
            </button>
          </div>
        </div>
      </header>

      {submittedRequests.length === 0 && (
        <section aria-label="Intro" className="relative overflow-hidden">
          <div className="relative z-10 max-w-5xl mx-auto px-5 sm:px-8 pt-28 sm:pt-32 pb-10 grid md:grid-cols-[1.1fr_1fr] gap-10 items-center">
            <div>
              <div className="hero-rise flex items-center gap-3" style={{ animationDelay: '0.1s' }}>
                <span className="h-px w-10 bg-[#1C73E8]" />
                <span className="text-[11px] sm:text-xs font-bold tracking-[0.32em] uppercase text-[#1458BA]">
                  Reservation
                </span>
              </div>
              <h2
                className="hero-rise mt-5 font-display font-extrabold leading-[1.02] tracking-[-0.035em] text-[#0E2440] text-[clamp(2.3rem,5vw,3.9rem)]"
                style={{ animationDelay: '0.22s' }}
              >
                Your big day,
              </h2>
              <p
                className="hero-rise font-['Playfair_Display'] italic font-medium leading-[1.05] text-[clamp(2.3rem,5vw,3.9rem)] bg-gradient-to-r from-[#1C73E8] via-[#3898EC] to-[#60A5FA] bg-clip-text text-transparent pb-2"
                style={{ animationDelay: '0.34s' }}
              >
                beautifully framed.
              </p>
              <p className="hero-rise mt-4 max-w-md text-[15px] leading-relaxed text-[#435E7E]" style={{ animationDelay: '0.46s' }}>
                You've dreamed of this day for years. We turn it into portraits that feel real, warm, cinematic, and yours to keep forever.
              </p>
              <div className="hero-rise mt-7 flex flex-wrap items-center gap-x-6 gap-y-3" style={{ animationDelay: '0.6s' }}>
                <a
                  href="#wizard-top"
                  className="group inline-flex items-center gap-3 px-6 py-3.5 rounded-full bg-gradient-to-r from-[#E2628B] to-[#4BA3F7] text-white text-xs font-extrabold uppercase tracking-[0.2em] shadow-[0_14px_30px_-14px_rgba(217,87,127,0.95)] transition-all hover:brightness-105"
                >
                  Start Reservation
                  <span className="transition-transform group-hover:translate-y-0.5">↓</span>
                </a>
                <p className="text-xs text-[#435E7E]">
                  <span className="font-bold text-[#0E2440]">Rp 100.000 deposit</span> locks in your date
                </p>
              </div>
            </div>
            <div className="relative h-[300px] sm:h-[380px]" aria-hidden="true">
              <div className="absolute left-0 top-0 w-[66%] h-[92%] rounded-[30px] overflow-hidden ring-[6px] ring-white shadow-[0_30px_60px_-30px_rgba(150,60,95,0.55)]">
                <div className="hero-kenburns w-full h-full bg-cover" style={{ backgroundImage: HERO_BG, backgroundPosition: '50% 30%' }} />
              </div>
              <div className="absolute right-0 top-[10%] w-[46%] h-[42%] rounded-[24px] overflow-hidden ring-[6px] ring-white shadow-xl rotate-[3deg]">
                <div className="w-full h-full bg-cover bg-center" style={{ backgroundImage: `url('${BRAND.images.bannerSide1}')` }} />
              </div>
              <div className="absolute right-[3%] bottom-0 w-[48%] h-[38%] rounded-[24px] overflow-hidden ring-[6px] ring-white shadow-xl -rotate-[2deg]">
                <div className="w-full h-full bg-cover bg-center" style={{ backgroundImage: `url('${BRAND.images.bannerSide2}')` }} />
              </div>
            </div>
          </div>
        </section>
      )}

      <main className="relative z-10">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-14">
        {submittedRequests.length > 0 ? (
          <div className="max-w-xl mx-auto p-6 sm:p-8 bg-white/84 backdrop-blur-xl border border-[#1C73E8]/40 rounded-2xl shadow-2xl space-y-6 text-center">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-600">
              <CheckCircle2 className="w-7 h-7" />
            </div>
            <div className="space-y-2">
              <span className="text-[11px] text-[#1458BA]">
                Reservation Received
              </span>
              <h2 className="text-xl font-bold text-[#0E2440]">
                Thank you, {submittedRequests[0].client_name}!
              </h2>
              <p className="text-xs text-[#6C86A6] leading-relaxed">
                {submittedRequests.length > 1
                  ? `${submittedRequests.length} session(s) have entered the official Analogi Pict admin queue. `
                  : 'Your reservation has entered the official Analogi Pict admin queue. '}
                Your queue slot is held for <strong>3 calendar days</strong> until the Rp 100.000 deposit is verified by the admin via WhatsApp.
              </p>
            </div>

            <div className="space-y-3 text-left">
              {submittedRequests.map((r, i) => (
                <div key={r.id} className="p-4 bg-[#F4F9FF] border border-[#CFE3FA] rounded-xl space-y-2 text-xs">
                  {submittedRequests.length > 1 && (
                    <span className="inline-block px-2 py-0.5 rounded-md bg-[#1C73E8]/15 border border-[#1C73E8]/40 text-[10px] font-mono font-bold text-[#1458BA]">
                      SESSION {i + 1} OF {submittedRequests.length}
                    </span>
                  )}
                  <div className="flex justify-between gap-2">
                    <span className="text-[#6C86A6]">Area & Campus</span>
                    <span className="font-semibold text-[#0E2440] text-right">
                      {r.region === 'surabaya' ? 'Surabaya' : 'Malang'} · {r.campus}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-[#6C86A6]">Selected Package</span>
                    <span className="font-semibold text-[#1458BA] text-right">{r.package_name}</span>
                  </div>
                  {[
                    { label: 'Extra Time', items: (r.selected_addons || []).filter(isExtraTime) },
                    { label: 'Add-On', items: (r.selected_addons || []).filter(n => !isExtraTime(n)) }
                  ]
                    .filter(row => row.items.length > 0)
                    .map(row => (
                      <div key={row.label} className="flex justify-between gap-2">
                        <span className="text-[#6C86A6]">{row.label}</span>
                        <span className="text-[#0E2440] text-right">{row.items.join(', ')}</span>
                      </div>
                    ))}
                  {r.photo_date && (
                    <div className="flex justify-between gap-2">
                      <span className="text-[#6C86A6]">Session Plan</span>
                      <span className="font-mono text-[#0E2440] text-right">
                        {formatDateIndo(r.photo_date)} ({r.session_time || '-'})
                      </span>
                    </div>
                  )}
                  {r.photo_location && (
                    <div className="flex justify-between gap-2">
                      <span className="text-[#6C86A6]">Location</span>
                      <span className="text-[#0E2440] text-right">{r.photo_location}</span>
                    </div>
                  )}
                  <div className="flex justify-between gap-2 pt-1.5 border-t border-[#CFE3FA]">
                    <span className="text-[#6C86A6]">Estimated</span>
                    <span className="font-mono font-bold text-[#1458BA]">{formatRupiah(r.total_price)}</span>
                  </div>
                </div>
              ))}
              <div className="px-4 py-3 bg-[#F4F9FF] border border-[#1C73E8]/30 rounded-xl flex justify-between items-center">
                <span className="text-[#6C86A6] font-semibold text-xs">Estimated Total</span>
                <span className="font-mono text-base font-bold text-[#1458BA]">
                  {formatRupiah(submittedRequests.reduce((sum, r) => sum + (r.total_price || 0), 0))}
                </span>
              </div>
              <div className="p-3.5 bg-white border border-[#CFE3FA] rounded-xl space-y-2 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <span className="text-[#6C86A6] block text-[11px]">Deposit transfer to lock your date (Rp 100.000)</span>
                    <span className="font-mono font-bold text-[#0E2440]">{BRAND.bank.name} {BRAND.bank.accountNumber}</span>
                    <span className="text-[#6C86A6] block text-[11px]">a/n {BRAND.bank.accountHolder}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const text = BRAND.bank.accountNumber;
                      if (navigator.clipboard?.writeText) {
                        void navigator.clipboard.writeText(text).catch(() => {});
                      } else {
                        const ta = document.createElement('textarea');
                        ta.value = text;
                        document.body.appendChild(ta);
                        ta.select();
                        document.execCommand('copy');
                        document.body.removeChild(ta);
                      }
                      window.alert('Account number copied!');
                    }}
                    className="px-3 py-1.5 rounded-lg bg-[#F4F9FF] hover:bg-[#DCEEFF] border border-[#1C73E8]/40 text-[#1458BA] font-bold shrink-0 cursor-pointer"
                  >
                    Copy account
                  </button>
                </div>
              </div>
            </div>

            <a
              href={buildWhatsAppLink(
                adminWaNumber,
                `Halo Admin Analogi Pict, saya *${submittedRequests[0]?.client_name || clientName}* baru saja mengirim form reservasi:\n${submittedRequests
                  .map(
                    (r, i) =>
                      `- Sesi ${i + 1}: ${r.package_name} (${r.campus}) ${r.photo_date ? formatDateIndo(r.photo_date) : ''} ${r.session_time || ''}`
                  )
                  .join('\n')}\nTotal estimasi: ${formatRupiah(
                  submittedRequests.reduce((sum, r) => sum + (r.total_price || 0), 0)
                )}\n\nBerikut saya kirimkan bukti transfer DP Rp 100.000.`
              )}
              target="_blank"
              rel="noreferrer"
              className="w-full py-3 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center justify-center gap-2 transition-colors"
            >
              <Send className="w-4 h-4" />
              <span>Confirm &amp; Send Deposit Proof via WhatsApp</span>
            </a>

            <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
              <button
                type="button"
                onClick={handleResetNewBooking}
                className="flex-1 py-2.5 px-4 rounded-xl bg-white/84 backdrop-blur-xl hover:bg-[#EAF4FF] border border-[#CFE3FA] text-xs font-semibold text-[#0E2440]"
              >
                Make Another Reservation
              </button>
              <button
                type="button"
                onClick={onOpenClientPortal}
                className="flex-1 py-2.5 px-4 rounded-xl bg-white hover:bg-[#EAF4FF] text-xs font-bold text-[#0E2440]"
              >
                Already Have an ID? Open Client Portal
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="relative pb-32 space-y-8">
            <div id="wizard-top" ref={wizardTopRef} className="scroll-mt-6 space-y-2">
              <ol className="flex items-center gap-2 sm:gap-3">
                {stepIds.map((id, i) => {
                  const done = i < safeStepIdx;
                  const current = i === safeStepIdx;
                  return (
                    <li key={id} className="flex-1 min-w-0">
                      <button
                        type="button"
                        onClick={() => setStepIdx(i)}
                        aria-current={current ? 'step' : undefined}
                        className="w-full text-left group"
                      >
                        <span
                          className={`block h-1 rounded-full transition-colors ${
                            done || current ? 'bg-[#1C73E8]' : 'bg-[#F4F9FF]'
                          } ${current ? '' : done ? 'opacity-60' : ''}`}
                        />
                        <span
                          className={`mt-2 block truncate text-[10px] sm:text-[11px] ${
 current ? 'text-[#0E2440] font-bold' : 'text-[#6C86A6] group-hover:text-[#1C73E8]'
 }`}
                        >
                          {String(i + 1).padStart(2, '0')} {STEP_LABEL[id]}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ol>
            </div>

            {errorMsg && stepId !== 'data' && (
              <div
                role="alert"
                className="p-3 bg-rose-50 border border-rose-200 rounded-xl flex items-start gap-2 text-xs text-rose-700"
              >
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}

            <section aria-label="Booking sessions" className="space-y-3">
              <div className="flex flex-wrap items-stretch gap-2" role="tablist">
                {sessions.map((d, i) => {
                  const isActive = i === activeIdx;
                  return (
                    <div
                      key={d.key}
                      className={`flex items-center rounded-lg border text-xs transition-colors ${
                        isActive
                          ? 'bg-[#F4F9FF] border-[#CFE3FA] text-[#0E2440]'
                          : 'bg-white border-[#CFE3FA] text-[#6C86A6] hover:text-[#0E2440] hover:border-[#CFE3FA]'
                      }`}
                    >
                      <button
                        type="button"
                        role="tab"
                        aria-selected={isActive}
                        onClick={() => setActiveIdx(i)}
                        className="px-3.5 py-2 text-left"
                      >
                        <span className="block font-bold tracking-wider">Session {i + 1}</span>
                        <span className="block text-[10px] opacity-80">
                          {d.region === 'surabaya' ? 'Surabaya' : 'Malang'} · {packageOf(d)?.name || '-'}
                          {d.sessionTime.trim() ? ` · ${d.sessionTime.trim()}` : ''}
                        </span>
                      </button>
                      {sessions.length > 1 && (
                        <button
                          type="button"
                          aria-label={`Remove Session ${i + 1}`}
                          onClick={() => removeSession(i)}
                          className="px-2.5 py-2 text-[#6C86A6] hover:text-rose-700"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  );
                })}
                <button
                  type="button"
                  onClick={addSession}
                  disabled={sessions.length >= MAX_SESSIONS}
                  className="px-4 py-2 rounded-lg border border-dashed border-[#1C73E8]/60 text-[#1458BA] hover:bg-[#1C73E8]/10 text-xs font-bold uppercase tracking-wider flex items-center gap-1.5 disabled:opacity-40"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Session</span>
                </button>
              </div>
              <p className="text-[11px] text-[#6C86A6]">
                {multi ? (
                  <>
                    Currently editing <strong className="text-[#1458BA]">Session {activeIdx + 1}</strong> of {sessions.length}. Each session has its own area, package, time, and location. Click a session tab to change it any time.
                  </>
                ) : (
                  'Want more than one shoot, e.g. morning and afternoon? Add another session; each can have a different area, package, and time.'
                )}
              </p>
            </section>

            <div key={stepId} className="wizard-step">
            <div className="max-w-3xl mx-auto w-full space-y-12">
              {stepId === 'area' && (
              <section className="pt-5 border-t border-[#CFE3FA]/15 space-y-5">
                <div className="flex items-end justify-between gap-2">
                  <div id="sec-area" className="scroll-mt-8 space-y-1.5">
                  <h2 className="text-2xl sm:text-4xl font-extrabold uppercase tracking-tight text-[#0E2440]">Choose Area</h2>
                  <p className="text-xs sm:text-sm text-[#6C86A6]">Where would you like to be captured? Prices depend on the area.</p>
                </div>
                  <span className="text-[11px] text-[#435E7E] hidden sm:block">Prices depend on the area</span>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  {(['malang', 'surabaya'] as Region[]).map(r => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => setRegion(r)}
                      className={`p-5 rounded-lg border text-left transition-all ${
                        region === r
                          ? 'bg-[#F4F9FF] border-[#CFE3FA] text-[#0E2440]'
                          : 'bg-white border-[#CFE3FA] text-[#6C86A6] hover:text-[#0E2440] hover:border-[#CFE3FA]'
                      }`}
                    >
                      <span className="block font-['Plus_Jakarta_Sans'] text-lg sm:text-2xl font-extrabold uppercase tracking-tight">
                        {r === 'malang' ? 'Area Malang' : 'Area Surabaya'}
                      </span>
                      <span className="block text-[11px] opacity-80 mt-1.5">
                        {r === 'malang'
                          ? 'UB, UM, UMM, UIN, Polinema, etc.'
                          : 'UNAIR, ITS, UNESA, UPN, UINSA, etc.'}
                      </span>
                    </button>
                  ))}
                </div>
              </section>
              )}

              {stepId === 'paket' && (
              <section className="pt-5 border-t border-[#CFE3FA]/15 space-y-5">
                <div id="sec-paket" className="scroll-mt-8 space-y-1.5">
                  <h2 className="text-2xl sm:text-4xl font-extrabold uppercase tracking-tight text-[#0E2440]">Choose Package</h2>
                  <p className="text-xs sm:text-sm text-[#6C86A6]">Choose the package that best fits your story.</p>
                </div>
                {isLoadingCatalog ? (
                  <div className="py-8 flex items-center justify-center gap-2 text-xs text-[#435E7E]">
                    <Loader2 className="w-4 h-4 animate-spin text-[#1458BA]" />
                    <span>Loading active packages...</span>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {regionPackages.map(pkg => {
                      const active = activePackage?.id === pkg.id;
                      return (
                        <button
                          key={pkg.id}
                          type="button"
                          onClick={() => setSelectedPackageId(pkg.id)}
                          className={`p-5 rounded-lg border text-left transition-all flex flex-col justify-between gap-3 ${
                            active
                              ? 'bg-[#F4F9FF] border-[#CFE3FA] shadow-lg'
                              : 'bg-white border-[#CFE3FA] hover:border-[#CFE3FA]'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <span className="text-sm font-extrabold uppercase tracking-wide text-[#0E2440]">{pkg.name}</span>
                            <span className="text-sm font-mono font-bold text-[#1458BA] shrink-0">
                              {formatRupiah(pkg.price)}
                            </span>
                          </div>
                          <p className="text-[11px] text-[#6C86A6] leading-relaxed">
                            {pkg.description}
                          </p>
                          <span className="text-[10px] font-mono text-[#1458BA]">
                            Edit Quota: {pkg.edit_quota} Photos
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
                {regionAddons.some(a => isExtraTime(a.name)) && (
                  <div className="space-y-2.5">
                    <div className="space-y-1">
                      <h3 className="text-sm font-extrabold uppercase tracking-wide text-[#0E2440]">Extra Time</h3>
                      <p className="text-xs text-[#6C86A6]">
                        Optional. An extra session after the main one; it can have a different photographer.
                      </p>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {regionAddons.filter(a => isExtraTime(a.name)).map(addonOption)}
                    </div>
                  </div>
                )}
              </section>
              )}

              {stepId === 'addon' && addons.length > 0 && (
                <section className="pt-5 border-t border-[#CFE3FA]/15 space-y-5">
                  <div id="sec-addon" className="scroll-mt-8 space-y-1.5">
                  <h2 className="text-2xl sm:text-4xl font-extrabold uppercase tracking-tight text-[#0E2440]">Add-On</h2>
                  <p className="text-xs sm:text-sm text-[#6C86A6]">Optional extras for a more complete result.</p>
                </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {regionAddons.filter(a => !isExtraTime(a.name)).map(addonOption)}
                  </div>
                </section>
              )}
            </div>

            {stepId === 'data' && (
            <div className="max-w-2xl mx-auto w-full space-y-5">
              <section className="p-6 bg-[#F4F9FF]/75 backdrop-blur-md border border-[#CFE3FA]/10 rounded-2xl shadow-2xl space-y-5">
                <div id="sec-data" className="scroll-mt-8 space-y-1.5">
                  <h2 className="text-2xl sm:text-4xl font-extrabold uppercase tracking-tight text-[#0E2440]">Details & Schedule</h2>
                  <p className="text-xs sm:text-sm text-[#6C86A6]">Last step. Fill in your details and schedule, then submit.</p>
                </div>

                {errorMsg && (
                  <div
                    role="alert"
                    className="p-3 bg-rose-50 border border-rose-200 rounded-xl flex items-start gap-2 text-xs text-rose-700"
                  >
                    <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                    <span>{errorMsg}</span>
                  </div>
                )}

                <div className="space-y-3 text-xs">
                  <div className="space-y-1">
                    <label className="text-[#1458BA] font-semibold uppercase tracking-wider text-[10px] flex items-center gap-1.5">
                      <User className="w-3.5 h-3.5 text-[#1458BA]" />
                      <span>Graduate's Full Name *</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={clientName}
                      onChange={e => setClientName(e.target.value)}
                      placeholder="e.g. Alya Putri Rahmadani"
                      className="w-full px-0 py-2 bg-transparent border-b border-[#CFE3FA] rounded-none text-[#0E2440] focus:outline-none focus:border-[#1C73E8]"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label className="text-[#1458BA] font-semibold uppercase tracking-wider text-[10px] flex items-center gap-1.5">
                        <Phone className="w-3.5 h-3.5 text-[#1458BA]" />
                        <span>WhatsApp Number *</span>
                      </label>
                      <input
                        type="tel"
                        required
                        value={phone}
                        onChange={e => setPhone(e.target.value)}
                        placeholder="0812xxxxxxxx"
                        className="w-full px-0 py-2 bg-transparent border-b border-[#CFE3FA] rounded-none text-[#0E2440] focus:outline-none focus:border-[#1C73E8]"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[#1458BA] font-semibold uppercase tracking-wider text-[10px] block">Instagram</label>
                      <input
                        type="text"
                        value={instagram}
                        onChange={e => setInstagram(e.target.value)}
                        placeholder="@username"
                        className="w-full px-0 py-2 bg-transparent border-b border-[#CFE3FA] rounded-none text-[#0E2440] focus:outline-none focus:border-[#1C73E8]"
                      />
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label className="text-[#1458BA] font-semibold uppercase tracking-wider text-[10px] block">
                      Email (optional · for Google Portal Login &amp; photo updates)
                    </label>
                    <input
                      type="email"
                      value={email}
                      onChange={e => setEmail(e.target.value)}
                      placeholder="you@gmail.com"
                      className="w-full px-0 py-2 bg-transparent border-b border-[#CFE3FA] rounded-none text-[#0E2440] focus:outline-none focus:border-[#1C73E8]"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="text-[#1458BA] font-semibold uppercase tracking-wider text-[10px] flex items-center gap-1.5">
                      <GraduationCap className="w-3.5 h-3.5 text-[#1458BA]" />
                      <span>Campus Name *</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={campus}
                      onChange={e => setCampus(e.target.value)}
                      placeholder="e.g. Universitas Brawijaya"
                      className="w-full px-0 py-2 bg-transparent border-b border-[#CFE3FA] rounded-none text-[#0E2440] focus:outline-none focus:border-[#1C73E8]"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label className="text-[#1458BA] font-semibold uppercase tracking-wider text-[10px] flex items-center gap-1.5">
                        <Calendar className="w-3.5 h-3.5 text-[#1458BA]" />
                        <span>Photo Date</span>
                      </label>
                      <input
                        type="date"
                        value={photoDate}
                        onChange={e => setPhotoDate(e.target.value)}
                        className="w-full px-0 py-2 bg-transparent border-b border-[#CFE3FA] rounded-none text-[#0E2440] focus:outline-none focus:border-[#1C73E8]"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-[#1458BA] font-semibold uppercase tracking-wider text-[10px] flex items-center gap-1.5">
                        <Clock className="w-3.5 h-3.5 text-[#1458BA]" />
                        <span>Session Time</span>
                      </label>
                      <SessionTimePicker light value={sessionTime} onChange={setSessionTime} />
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label className="text-[#1458BA] font-semibold uppercase tracking-wider text-[10px] flex items-center gap-1.5">
                      <MapPin className="w-3.5 h-3.5 text-[#1458BA]" />
                      <span>Location / Photo Spot</span>
                    </label>
                    <input
                      type="text"
                      value={photoLocation}
                      onChange={e => setPhotoLocation(e.target.value)}
                      placeholder="Rectorate Building, Campus Garden, etc."
                      className="w-full px-0 py-2 bg-transparent border-b border-[#CFE3FA] rounded-none text-[#0E2440] focus:outline-none focus:border-[#1C73E8]"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="text-[#1458BA] font-semibold uppercase tracking-wider text-[10px] block">Concept Notes</label>
                    <textarea
                      rows={2}
                      value={notes}
                      onChange={e => setNotes(e.target.value)}
                      placeholder="Pose requests, photos with parents, etc."
                      className="w-full px-0 py-2 bg-transparent border-b border-[#CFE3FA]/25 rounded-none text-[#0E2440] focus:outline-none focus:border-[#1C73E8] resize-none"
                    />
                  </div>
                </div>

                <div className="p-4 bg-[#F4F9FF]/60 border border-[#CFE3FA]/10 rounded-lg space-y-1.5 text-xs">
                  {sessions.map((d, i) => (
                    <div key={d.key} className="flex justify-between gap-2">
                      <span className="text-[#6C86A6]">
                        {multi ? `Session ${i + 1} · ` : 'Package · '}
                        {packageOf(d)?.name || '-'}
                        {d.addons.some(isExtraTime) ? ' + Extra Time' : ''}
                        {d.addons.filter(n => !isExtraTime(n)).length > 0
                          ? ` + ${d.addons.filter(n => !isExtraTime(n)).length} add-on`
                          : ''}
                      </span>
                      <span className="font-mono text-[#0E2440] shrink-0">{formatRupiah(priceOf(d))}</span>
                    </div>
                  ))}
                  <div className="pt-2 border-t border-[#CFE3FA] flex justify-between items-center">
                    <span className="font-bold text-[#1458BA]">Estimated Total</span>
                    <span className="font-mono text-base font-bold text-[#1458BA]">
                      {formatRupiah(totalPrice)}
                    </span>
                  </div>
                  <p className="text-[10px] text-[#6C86A6] pt-1">
                    The Rp 100.000 schedule-locking deposit is paid after admin confirmation.
                    {multi ? ' The admin will confirm the deposit for each session via WhatsApp.' : ''}
                  </p>
                  <div className="mt-2 p-3 rounded-lg bg-white/84 backdrop-blur-xl border border-[#1C73E8]/30 space-y-1">
                    <p className="text-[10px] tracking-wider text-[#6C86A6] font-semibold">
                      Deposit Payment Account
                    </p>
                    <p className="text-xs font-bold text-[#1458BA]">{BRAND.bank.name}</p>
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-sm font-bold text-[#0E2440] tracking-wide">
                        {BRAND.bank.accountNumber}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard?.writeText(BRAND.bank.accountNumber).catch(() => {});
                        }}
                        className="px-2 py-1 text-[10px] font-semibold rounded-md border border-[#1C73E8]/40 text-[#1458BA] hover:bg-[#1C73E8]/10"
                      >
                        Copy
                      </button>
                    </div>
                    <p className="text-[11px] text-[#435E7E]">a.n. {BRAND.bank.accountHolder}</p>
                  </div>
                </div>

              </section>
            </div>
            )}
            </div>

            <div className="fixed bottom-0 inset-x-0 z-40 border-t border-[#CFE3FA]/10 bg-[#F4F9FF]/90 backdrop-blur-md">
              <div className="max-w-5xl mx-auto px-4 sm:px-6 py-3 flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setStepIdx(Math.max(0, safeStepIdx - 1))}
                  disabled={safeStepIdx === 0}
                  className="px-4 py-3 rounded-lg border border-[#CFE3FA]/20 text-xs font-bold uppercase tracking-widest text-[#0E2440] hover:border-[#CFE3FA]/50 disabled:opacity-30 disabled:cursor-not-allowed"
                >
                  <ArrowLeft className="w-4 h-4 sm:hidden" />
                  <span className="hidden sm:inline">Previous</span>
                </button>
                <div className="flex-1 min-w-0">
                  <p className="text-[10px] text-[#6C86A6]">Estimated Total</p>
                  <p className="font-mono text-base sm:text-lg font-bold text-[#1458BA] truncate">
                    {formatRupiah(totalPrice)}
                  </p>
                </div>
                {isLastStep ? (
                  <button
                    key="submit-booking"
                    type="submit"
                    disabled={isSubmitting || isLoadingCatalog || !activePackage}
                    className="px-5 sm:px-8 py-3 bg-[#1C73E8] hover:bg-[#EAF4FF] text-[#FFFFFF] text-xs font-extrabold uppercase tracking-widest rounded-lg flex items-center justify-center gap-2 shadow-lg disabled:opacity-60"
                  >
                    {isSubmitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                    <span>
                      {isSubmitting
                        ? 'Sending...'
                        : multi
                        ? `Send ${sessions.length} Sessions`
                        : 'Submit Booking'}
                    </span>
                  </button>
                ) : (
                  <button
                    key="next-step"
                    type="button"
                    onClick={() => setStepIdx(safeStepIdx + 1)}
                    disabled={stepId === 'paket' && !activePackage}
                    className="px-5 sm:px-8 py-3 bg-white hover:bg-[#EAF4FF] text-[#0E2440] text-xs font-extrabold rounded-lg disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    Next
                  </button>
                )}
              </div>
            </div>
          </form>
        )}
        <BookingFaq />
        </div>
      </main>
    </div>
  );
}; 
