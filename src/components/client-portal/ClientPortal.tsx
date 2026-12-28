import { supabase } from '../../lib/supabase';
import React, { useState, useEffect, useMemo } from 'react';
import {
  Sparkles,
  Lock,
  Calendar,
  Clock,
  MapPin,
  CheckCircle2,
  Camera,
  Download,
  Phone,
  FileText,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  X,
  Check,
  ArrowLeft,
  ArrowRight,
  Star,
  Send,
  LogOut,
  AlertTriangle,
  HelpCircle,
  ExternalLink,
  Image as ImageIcon,
  Edit3,
  Search,
  Maximize2
} from 'lucide-react';
import {
  ClientBooking,
  BookingStatus,
  Transaction,
  AddOnItem,
  PackagePlan,
  ClientChangeRequest,
  ClientChangeRequestProposal
} from '../../types';
import {
  formatRupiah,
  formatDateIndo,
  buildWhatsAppLink,
  shouldAutoStartPhotoSession
} from '../../utils/formatters';
import { useAdminWhatsapp } from '../../utils/adminContact';
import { PortalPaymentProof, usePaymentProofStatus } from './PortalPaymentProof';
import { downloadInvoicePdf } from '../../utils/invoiceGenerator';
import { ClientHelpCenter } from './ClientHelpCenter';
import { ClientEditRequestModal } from './ClientEditRequestModal';
import { ClientChatbotDrawer } from './ClientChatbotDrawer';
import { SecretChatImportModal } from './SecretChatImportModal';
import {
  PortalFilmstripStepper,
  PortalTicketCard,
  PortalSessionCountdown,
  PortalDeliveryBoxCard,
  PortalSlideToConfirm,
  getFirstName
} from './PortalEditorialWidgets';
import {
  listDriveFolderImages,
  fetchDriveImageBlobUrl,
  DriveGalleryPhoto
} from '../../services/googleDriveAuth';
import { BRAND, BANK_LINE } from '../../config/brand';
import {
  fetchPortalCardByCredentials,
  submitPortalActionReliably,
  flushPendingPortalActions,
  PortalSendStatus
} from '../../services/supabaseSync';

interface MirroredGalleryFile {
  id: string;
  name: string;
  folder?: 'jpg' | 'edited';
  sessionNo?: number;
  sessionLabel?: string;
}

interface ClientPortalProps {
  clients: ClientBooking[];
  transactions?: Transaction[];
  packages?: PackagePlan[];
  addons?: AddOnItem[];
  activeClientId?: string;
  initialClientIdQuery?: string;
  onExitPortal: () => void;
  onStartPhotoSelection: (clientId: string) => void;
  onSubmitPhotoSelection: (clientId: string, selectedIds: string[]) => void;
  onCompleteFinalAccess: (clientId: string) => void;
  onSubmitFeedback: (clientId: string, rating: number | undefined, comment: string) => void;
  onSubmitFgRating?: (clientId: string, rating: number, comment: string) => void;
  onSkipFeedback: (clientId: string) => void;
  onRequestClientEdit?: (
    clientId: string,
    proposed: ClientChangeRequestProposal,
    reason: string
  ) => void;
}

const PORTAL_STEPS = [
  { step: 1, shortLabel: 'Booking confirmed', label: '01 Booking Confirmed' },
  { step: 2, shortLabel: 'Photo session', label: '02 Photo Session' },
  { step: 3, shortLabel: 'Photo gallery', label: '03 Photo Gallery' },
  { step: 4, shortLabel: 'Photo selection', label: '04 Photo Selection' },
  { step: 5, shortLabel: 'Editing process', label: '05 Editing Process' },
  { step: 6, shortLabel: 'Final delivery', label: '06 Final Delivery' },
  { step: 7, shortLabel: 'Done', label: '07 Finished' }
];

function getStepNumberFromStatus(status: BookingStatus): number {
  switch (status) {
    case 'confirmed':
      return 1;
    case 'photo_session':
      return 2;
    case 'file_uploaded':
      return 3;
    case 'selection_pending':
    case 'selection_submitted':
      return 4;
    case 'editing':
      return 5;
    case 'final_access':
      return 6;
    case 'completed':
      return 7;
    default:
      return 1;
  }
}

function extractDriveFileId(urlOrId?: string): string | null {
  if (!urlOrId) return null;
  const trimmed = urlOrId.trim();
  if (/^[a-zA-Z0-9_-]{15,}$/.test(trimmed)) return trimmed;
  const matchD = trimmed.match(/\/d\/([a-zA-Z0-9_-]+)/);
  if (matchD?.[1]) return matchD[1];
  const matchId = trimmed.match(/[?&]id=([a-zA-Z0-9_-]+)/);
  if (matchId?.[1]) return matchId[1];
  return null;
}

function buildPublicDriveThumbnailUrl(fileId: string, width = 400): string {
  return `https://drive.google.com/thumbnail?id=${encodeURIComponent(fileId)}&sz=w${width}`;
}

function normalizeMirroredGallery(rawGallery: unknown): MirroredGalleryFile[] {
  if (!Array.isArray(rawGallery)) return [];
  const seen = new Set<string>();
  const result: MirroredGalleryFile[] = [];

  for (let i = 0; i < rawGallery.length; i++) {
    const item = rawGallery[i];
    if (typeof item === 'string') {
      const fid = extractDriveFileId(item) || item.trim();
      if (fid && !seen.has(fid)) {
        seen.add(fid);
        result.push({ id: fid, name: fid });
      }
    } else if (item && typeof item === 'object') {
      const obj = item as {
        id?: string;
        name?: string;
        title?: string;
        fileId?: string;
        sessionNo?: number;
        sessionLabel?: string;
      };
      const rawCandidate = obj.id || obj.fileId || '';
      const fid = extractDriveFileId(rawCandidate) || rawCandidate.trim();
      const label = (obj.name || obj.title || fid || `IMG_${i + 1}`).trim();
      if (fid && !seen.has(fid)) {
        seen.add(fid);
        result.push({
          id: fid,
          name: label,
          ...(typeof obj.sessionNo === 'number' ? { sessionNo: obj.sessionNo } : {}),
          ...(typeof obj.sessionLabel === 'string' && obj.sessionLabel
            ? { sessionLabel: obj.sessionLabel }
            : {})
        });
      }
    }
  }

  return result;
}

const LOGIN_GUARD_KEY = 'bestari_portal_login_guard';
const LOGIN_MAX_ATTEMPTS = 5;
const LOGIN_LOCK_MINUTES = 10;
const readLoginGuard = (): { fails: number; lockUntil: number } => {
  try {
    const raw = JSON.parse(localStorage.getItem(LOGIN_GUARD_KEY) || '{}');
    return { fails: Number(raw.fails) || 0, lockUntil: Number(raw.lockUntil) || 0 };
  } catch {
    return { fails: 0, lockUntil: 0 };
  }
};
const writeLoginGuard = (g: { fails: number; lockUntil: number }) => {
  try {
    localStorage.setItem(LOGIN_GUARD_KEY, JSON.stringify(g));
  } catch {
    /* abaikan */
  }
};

export const ClientPortal: React.FC<ClientPortalProps> = ({
  clients,
  transactions = [],
  packages = [],
  addons = [],
  activeClientId,
  initialClientIdQuery = '',
  onExitPortal,
  onStartPhotoSelection,
  onSubmitPhotoSelection,
  onCompleteFinalAccess,
  onSubmitFeedback,
  onSubmitFgRating,
  onSkipFeedback,
  onRequestClientEdit
}) => {
  const adminWaNumber = useAdminWhatsapp();
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [localChangeReq, setLocalChangeReq] = useState<ClientChangeRequest | null>(null);
  const [showChatbot, setShowChatbot] = useState(false);
  const [showSecretImport, setShowSecretImport] = useState(false);
  const [isGoogleLoading, setIsGoogleLoading] = useState(false);
  const [googleAccessToken, setGoogleAccessToken] = useState('');
  const [googlePickerEmail, setGooglePickerEmail] = useState('');
  const [googleBookingsPicker, setGoogleBookingsPicker] = useState<
    Array<{
      id: string;
      order_id: string;
      client_id_display: string;
      client_name: string;
      campus: string;
      photo_date: string;
      package_name: string;
      status: string;
    }>
  >([]);
  const secretTapRef = React.useRef<{ count: number; lastAt: number }>({ count: 0, lastAt: 0 });
  const [fgRating, setFgRating] = useState<number>(0);
  const [fgHoverRating, setFgHoverRating] = useState<number>(0);
  const [fgRatingComment, setFgRatingComment] = useState<string>('');
  const [fgRatingSubmitted, setFgRatingSubmitted] = useState<boolean>(false);
  const [isSubmittingFgRating, setIsSubmittingFgRating] = useState<boolean>(false);

  const handleSecretBrandTap = () => {
    const now = Date.now();
    const prev = secretTapRef.current;
    const nextCount = now - prev.lastAt <= 1200 ? prev.count + 1 : 1;
    secretTapRef.current = { count: nextCount, lastAt: now };
    if (nextCount >= 3) {
      secretTapRef.current = { count: 0, lastAt: 0 };
      setShowSecretImport(true);
    }
  };

  // Auto-open directly if opened via Admin ("Buka Portal" with activeClientId), otherwise require ID & PIN
  useEffect(() => {
    if (activeClientId && clients.some(c => c.id === activeClientId)) {
      setSelectedClientId(activeClientId);
      setIsLoggedIn(true);
      setLoginError('');
    } else {
      setIsLoggedIn(false);
      setSelectedClientId('');
      setInputOrderId(initialClientIdQuery || '');
      setInputPin('');
      setLoginError('');
    }
  }, [activeClientId, initialClientIdQuery]);

  const [selectedClientId, setSelectedClientId] = useState<string>(() =>
    activeClientId && clients.some(c => c.id === activeClientId) ? activeClientId : ''
  );
  const [serverClient, setServerClient] = useState<ClientBooking | null>(null);
  const [serverTransactions, setServerTransactions] = useState<Transaction[] | null>(null);
  const [serverAddons, setServerAddons] = useState<AddOnItem[] | null>(null);
  const [serverGalleryFiles, setServerGalleryFiles] = useState<MirroredGalleryFile[]>([]);
  const [portalCardHash, setPortalCardHash] = useState<string | null>(null);
  const [inputOrderId, setInputOrderId] = useState(() => initialClientIdQuery || '');
  const [inputPin, setInputPin] = useState('');
  const [loginError, setLoginError] = useState('');
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [isLoggedIn, setIsLoggedIn] = useState<boolean>(() =>
    Boolean(activeClientId && clients.some(c => c.id === activeClientId))
  );

  const [portalNowMs, setPortalNowMs] = useState<number>(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setPortalNowMs(Date.now()), 30 * 1000);
    return () => window.clearInterval(id);
  }, []);

  const client = useMemo(() => {
    let resolved: ClientBooking | null = null;
    if (supabase && serverClient) {
      resolved = serverClient;
    } else {
      const localMatch = clients.find(c => c.id === selectedClientId) || null;
      if (localMatch && serverClient && serverClient.id === localMatch.id) {
        resolved =
          new Date(serverClient.updated_at).getTime() >= new Date(localMatch.updated_at).getTime()
            ? serverClient
            : localMatch;
      } else {
        resolved = localMatch || serverClient;
      }
    }
    if (resolved && shouldAutoStartPhotoSession(resolved, portalNowMs)) {
      return { ...resolved, status: 'photo_session' as const };
    }
    return resolved;
  }, [clients, selectedClientId, serverClient, portalNowMs]);

  // Sub-view inside Stage 4 (`selection_pending`) after clicking "Choose Photos to Edit"
  const [isPickingPhotos, setIsPickingPhotos] = useState(false);
  const [showLoginHelpCenter, setShowLoginHelpCenter] = useState(false);
  const [showFaqSection, setShowFaqSection] = useState(false);
  const loginFormRef = React.useRef<HTMLFormElement | null>(null);

  // Photo selection state synced with logged-in client
  const editQuota = client?.edit_quota || 15;
  const [selectedPhotos, setSelectedPhotos] = useState<string[]>([]);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [lightboxTouchStartX, setLightboxTouchStartX] = useState<number | null>(null);
  const [showStage3Details, setShowStage3Details] = useState(false);

  // Live Google Drive JPG subfolder photos + fallback mirrored gallery_files from portal_cards
  const GALLERY_PAGE_SIZE = 40;
  const [drivePhotos, setDrivePhotos] = useState<
    Array<{ id: string; title: string; src: string; fullSrc?: string; sessionNo?: number; sessionLabel?: string }>
  >([]);
  const [activeSessionTab, setActiveSessionTab] = useState<'all' | number>('all');
  const [visiblePhotoCount, setVisiblePhotoCount] = useState<number>(GALLERY_PAGE_SIZE);
  const [photoSearchQuery, setPhotoSearchQuery] = useState('');
  const [showOnlySelected, setShowOnlySelected] = useState(false);
  const [isLoadingDriveGallery, setIsLoadingDriveGallery] = useState(false);
  const [isUsingLiveDriveGallery, setIsUsingLiveDriveGallery] = useState(false);

  // Review & Rating state for Finished stage (Opsional)
  const [rating, setRating] = useState<number>(0);
  const [hoverRating, setHoverRating] = useState<number>(0);
  const [feedbackComment, setFeedbackComment] = useState<string>('');
  const [reviewSubmitted, setReviewSubmitted] = useState<boolean>(false);
  const [reviewSkipped, setReviewSkipped] = useState<boolean>(false);

  // Sync local interactive states whenever client changes or updates from Admin
  useEffect(() => {
    if (!client) return;
    setSelectedPhotos(client.selected_photo_ids || []);
    setRating(client.feedback_rating || 0);
    setFeedbackComment(client.feedback_comment || '');
    setReviewSubmitted(Boolean(client.feedback_rating || client.feedback_comment));
    setReviewSkipped(
      Boolean(client.feedback_skipped && !client.feedback_rating && !client.feedback_comment)
    );
    setVisiblePhotoCount(GALLERY_PAGE_SIZE);
    setPhotoSearchQuery('');
    setShowOnlySelected(false);
    if (client.status !== 'selection_pending' && client.status !== 'file_uploaded') {
      setIsPickingPhotos(false);
    }
  }, [
    client?.id,
    client?.status,
    client?.feedback_rating,
    client?.feedback_comment,
    client?.feedback_skipped
  ]);

  // Load images from client's Google Drive JPG folder; fallback to mirrored gallery_files when OAuth token is absent (e.g. client phone)
  useEffect(() => {
    let active = true;

    const applyMirroredFallback = () => {
      if (serverGalleryFiles.length > 0) {
        const mirrored = serverGalleryFiles.map((file, index) => {
          const cleanCode = file.name.replace(/\.[^/.]+$/, '') || `IMG_${index + 1}`;
          return {
            id: cleanCode,
            title: file.name,
            src: buildPublicDriveThumbnailUrl(file.id, 400),
            fullSrc: buildPublicDriveThumbnailUrl(file.id, 1600),
            ...(typeof file.sessionNo === 'number' ? { sessionNo: file.sessionNo } : {}),
            ...(file.sessionLabel ? { sessionLabel: file.sessionLabel } : {})
          };
        });
        setDrivePhotos(mirrored);
        setIsUsingLiveDriveGallery(true);
      } else {
        setDrivePhotos([]);
        setIsUsingLiveDriveGallery(false);
      }
    };

    const loadGallery = async () => {
      const targetFolder = client?.drive_jpg_folder_url || client?.drive_folder_url;
      const inGalleryStage =
        isLoggedIn &&
        client &&
        (client.status === 'file_uploaded' || client.status === 'selection_pending');

      if (!inGalleryStage) {
        setDrivePhotos([]);
        setIsUsingLiveDriveGallery(false);
        return;
      }

      if (!targetFolder) {
        applyMirroredFallback();
        return;
      }

      setIsLoadingDriveGallery(true);

      const multiSessions =
        Array.isArray(client.sessions) && client.sessions.length > 1 ? client.sessions : null;
      const sessionFolders = multiSessions
        ? multiSessions.filter(s => Boolean(s.drive_jpg_subfolder_url))
        : [];

      if (sessionFolders.length > 0) {
        const allResolved: Array<{
          id: string;
          title: string;
          src: string;
          fullSrc?: string;
          sessionNo?: number;
          sessionLabel?: string;
        }> = [];
        for (const s of sessionFolders) {
          const subListing = await listDriveFolderImages(s.drive_jpg_subfolder_url!);
          if (!active) return;
          if (subListing.ok && subListing.photos.length > 0) {
            subListing.photos.forEach((item: DriveGalleryPhoto) => {
              const fid = extractDriveFileId(item.id);
              const gridThumb = fid
                ? buildPublicDriveThumbnailUrl(fid, 400)
                : item.thumbnailLink || '';
              const fullThumb = fid
                ? buildPublicDriveThumbnailUrl(fid, 1600)
                : item.thumbnailLink || gridThumb;
              allResolved.push({
                id: item.code || item.name,
                title: item.name,
                src: gridThumb,
                fullSrc: fullThumb,
                sessionNo: s.session_no,
                sessionLabel: `Session ${s.session_no} · ${s.package_name}`
              });
            });
          }
        }
        if (allResolved.length > 0) {
          setDrivePhotos(allResolved);
          setIsUsingLiveDriveGallery(true);
          setIsLoadingDriveGallery(false);
          return;
        }
      }

      const listing = await listDriveFolderImages(targetFolder);
      if (!active) return;

      if (!listing.ok || listing.photos.length === 0) {
        applyMirroredFallback();
        setIsLoadingDriveGallery(false);
        return;
      }

      const resolved = listing.photos.map((item: DriveGalleryPhoto) => {
        const fid = extractDriveFileId(item.id);
        const gridThumb = fid
          ? buildPublicDriveThumbnailUrl(fid, 400)
          : item.thumbnailLink || '';
        const fullThumb = fid
          ? buildPublicDriveThumbnailUrl(fid, 1600)
          : item.thumbnailLink || gridThumb;
        return {
          id: item.code || item.name,
          title: item.name,
          src: gridThumb,
          fullSrc: fullThumb
        };
      });

      setDrivePhotos(resolved);
      setIsUsingLiveDriveGallery(true);
      setIsLoadingDriveGallery(false);
    };

    void loadGallery();

    return () => {
      active = false;
    };
  }, [
    isLoggedIn,
    client?.id,
    client?.status,
    client?.drive_jpg_folder_url,
    client?.drive_folder_url,
    client?.sessions,
    serverGalleryFiles
  ]);

  // Galeri = mirror folder JPG Google Drive klien. Jika belum ada foto yang diunggah, galeri kosong.
  const samplePhotoGallery = drivePhotos;

  const filteredPhotoGallery = useMemo(() => {
    const q = photoSearchQuery.trim().toLowerCase();
    return samplePhotoGallery.filter(photo => {
      if (activeSessionTab !== 'all' && photo.sessionNo !== activeSessionTab) return false;
      if (showOnlySelected && !selectedPhotos.includes(photo.id)) return false;
      if (q && !photo.id.toLowerCase().includes(q) && !photo.title.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [samplePhotoGallery, activeSessionTab, photoSearchQuery, showOnlySelected, selectedPhotos]);

  const visiblePhotoGallery = useMemo(
    () => filteredPhotoGallery.slice(0, visiblePhotoCount),
    [filteredPhotoGallery, visiblePhotoCount]
  );

  // Keyboard navigation (ArrowLeft, ArrowRight, Escape) when Lightbox HD viewer is open
  useEffect(() => {
    if (lightboxIndex === null) return;
    const total = filteredPhotoGallery.length;
    if (total === 0) {
      setLightboxIndex(null);
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setLightboxIndex(null);
      } else if (e.key === 'ArrowRight') {
        setLightboxIndex(prev => (prev === null ? null : (prev + 1) % total));
      } else if (e.key === 'ArrowLeft') {
        setLightboxIndex(prev => (prev === null ? null : (prev - 1 + total) % total));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lightboxIndex, filteredPhotoGallery.length]);

  const galleryEmptyState = (
    <div className="col-span-full flex flex-col items-center justify-center gap-2 py-14 px-6 text-center border border-dashed border-[#CFE3FA] rounded-2xl bg-white/84 backdrop-blur-xl/60">
      <ImageIcon className="w-8 h-8 text-[#435E7E]" />
      <p className="text-sm font-semibold text-[#0E2440]">
        {isLoadingDriveGallery ? 'Loading photos from the JPG folder...' : 'No photos in the JPG folder yet'}
      </p>
      <p className="text-xs text-[#6C86A6] max-w-sm">
        {isLoadingDriveGallery
          ? 'Please wait a moment.'
          : 'This gallery follows the contents of the JPG folder in your Google Drive. Photos appear automatically after they are uploaded.'}
      </p>
    </div>
  );

  // Calculate dynamic H-X days remaining for Editing Process (Stage 5)
  const editingDaysRemaining = useMemo(() => {
    if (!client?.editing_deadline) return 10;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const deadline = new Date(client.editing_deadline);
    deadline.setHours(0, 0, 0, 0);
    const diffDays = Math.ceil((deadline.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
    return Math.max(0, Math.min(10, diffDays));
  }, [client?.editing_deadline]);

  // Calculate exact maximum completion date (+10 days from selection submission / deadline)
  const editingMaxDateLabel = useMemo(() => {
    if (client?.editing_deadline) {
      return formatDateIndo(client.editing_deadline);
    }
    const baseDate = client?.selection_submitted_at
      ? new Date(client.selection_submitted_at)
      : new Date();
    baseDate.setDate(baseDate.getDate() + 10);
    return formatDateIndo(baseDate.toISOString().split('T')[0]);
  }, [client?.editing_deadline, client?.selection_submitted_at]);

  // Calculate dynamic days remaining for Final Delivery 7-day link expiry (Stage 6)
  const finalAccessDaysRemaining = useMemo(() => {
    if (!client?.final_access_expires_at) return 7;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const expiry = new Date(client.final_access_expires_at);
    expiry.setHours(0, 0, 0, 0);
    const diffDays = Math.ceil((expiry.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
    return Math.max(0, Math.min(7, diffDays));
  }, [client?.final_access_expires_at]);

  // Auto-close Stage 6 access & advance to Stage 7 once 7 days have passed
  useEffect(() => {
    if (
      isLoggedIn &&
      client &&
      client.status === 'final_access' &&
      client.final_access_expires_at &&
      finalAccessDaysRemaining <= 0
    ) {
      onCompleteFinalAccess(client.id);
    }
  }, [isLoggedIn, client?.id, client?.status, client?.final_access_expires_at, finalAccessDaysRemaining]);

  // Multi-device ID & PIN Authentication (Cloud Supabase + Express API + local fallback)
  // Pembatas percobaan login: 5 kali salah → dikunci 10 menit (per perangkat/browser)
  useEffect(() => {
    if (isLoggedIn) {
      try {
        localStorage.removeItem(LOGIN_GUARD_KEY);
      } catch {
        /* abaikan */
      }
    }
  }, [isLoggedIn]);

  const handleManualLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError('');

    const guard = readLoginGuard();
    if (guard.lockUntil > Date.now()) {
      const mins = Math.ceil((guard.lockUntil - Date.now()) / 60000);
      setLoginError(
        `Too many incorrect attempts. For security, login is temporarily locked. Try again in ${mins} minutes, or contact the admin if you forgot your ID/PIN.`
      );
      return;
    }

    const query = inputOrderId.replace(/[\s\u200B-\u200D\uFEFF]/g, '').toLowerCase();
    const pin = inputPin.replace(/\D/g, '').trim();

    if (!query || !pin) {
      setLoginError('Please enter your Client ID and access PIN first.');
      return;
    }

    setIsLoggingIn(true);
    try {
      const [apiRes, cloudRes] = await Promise.all([
        supabase
          ? Promise.resolve(null)
          : fetch('/api/portal/login', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              credentials: 'include',
              body: JSON.stringify({ clientIdQuery: query, pin })
            }).catch(() => null),
        fetchPortalCardByCredentials(query, pin).catch(() => null)
      ]);

      let apiClient: ClientBooking | null = null;
      let apiTxs: Transaction[] | null = null;
      let apiAddons: AddOnItem[] | null = null;

      if (apiRes && apiRes.ok) {
        const data = (await apiRes.json()) as {
          ok?: boolean;
          client?: ClientBooking;
          transactions?: Transaction[];
          addons?: AddOnItem[];
        };
        if (data.ok && data.client) {
          apiClient = data.client;
          apiTxs = Array.isArray(data.transactions) ? data.transactions : null;
          apiAddons = Array.isArray(data.addons) ? data.addons : null;
        }
      }

      if (cloudRes?.card) {
        const c = cloudRes.card;
        const cloudClient: ClientBooking = {
          id: c.client_id,
          order_id: c.order_id,
          client_id_display: c.client_id_display,
          booking_year: c.booking_year,
          booking_sequence: 0,
          status: c.status,
          booking_date: '',
          photo_date: c.photo_date,
          session_time: c.session_time,
          region_id: c.region_id,
          package_id: '',
          package_name: c.package_name,
          package_price: c.package_price,
          total_price: c.total_price,
          selected_addons: c.selected_addons,
          client_name: c.client_name,
          campus: c.campus,
          photo_location: c.photo_location,
          photographer: 'Analogi Pict Team',
          phone: '',
          payment_status: c.payment_status,
          paid_amount: c.paid_amount,
          file_uploaded: c.status !== 'confirmed' && c.status !== 'photo_session',
          selection_submitted:
            c.status === 'selection_submitted' ||
            c.status === 'editing' ||
            c.status === 'final_access' ||
            c.status === 'completed',
          editing_finished: c.status === 'final_access' || c.status === 'completed',
          notes: '',
          drive_folder_url: c.drive_folder_url || '',
          drive_jpg_folder_url: c.drive_jpg_folder_url,
          drive_edited_folder_url: c.drive_edited_folder_url,
          drive_announcement_folder_url: (
            c as unknown as { drive_announcement_folder_url?: string }
          ).drive_announcement_folder_url,
          edit_quota: c.edit_quota,
          selected_photo_ids: c.selected_photo_ids || [],
          selection_deadline: c.selection_deadline,
          editing_deadline: c.editing_deadline,
          final_access_expires_at: c.final_access_expires_at,
          feedback_rating: c.feedback_rating,
          feedback_comment: c.feedback_comment,
          feedback_skipped: c.feedback_skipped,
          invoice_number: c.invoice_number,
          invoice_issued_at: c.invoice_issued_at,
          portal_pin_hash: '',
          portal_pin_display: pin,
          unique_token: '',
          created_at: '',
          updated_at: c.updated_at
        };

        const cloudTxs: Transaction[] = (c.portal_transactions || []).map(t => ({
          id: t.id,
          date: t.date,
          client_id: c.client_id,
          client_name: c.client_name,
          order_id: c.order_id,
          type: t.type,
          amount: t.amount,
          payment_method: t.payment_method,
          status: t.status,
          created_at: t.date
        }));

        const useCloud =
          !apiClient ||
          new Date(cloudClient.updated_at).getTime() >= new Date(apiClient.updated_at).getTime();

        const rawGallery = (c as unknown as { gallery_files?: unknown }).gallery_files;
        setServerGalleryFiles(normalizeMirroredGallery(rawGallery));
        setPortalCardHash(cloudRes.cardHash);
        const chosen = useCloud ? cloudClient : apiClient!;
        setServerClient(chosen);
        setServerTransactions(useCloud ? cloudTxs : apiTxs);
        setServerAddons(cloudRes.addons.length > 0 ? cloudRes.addons : apiAddons);
        setSelectedClientId(chosen.id);
        setIsLoggedIn(true);
        setIsPickingPhotos(false);
        return;
      }

      if (apiClient) {
        setServerGalleryFiles(
          normalizeMirroredGallery((apiClient as unknown as { gallery_files?: unknown }).gallery_files)
        );
        setPortalCardHash(null);
        setServerClient(apiClient);
        setServerTransactions(apiTxs);
        setServerAddons(apiAddons);
        setSelectedClientId(apiClient.id);
        setIsLoggedIn(true);
        setIsPickingPhotos(false);
        return;
      }

      const found = supabase
        ? undefined
        : clients.find(c => {
            const matchesId =
              c.client_id_display.toLowerCase() === query ||
              c.order_id.toLowerCase() === query;
            const matchesPin = c.portal_pin_display === pin;
            return matchesId && matchesPin;
          });

      if (found) {
        setServerGalleryFiles([]);
        setPortalCardHash(null);
        setServerClient(found);
        setSelectedClientId(found.id);
        setIsLoggedIn(true);
        setIsPickingPhotos(false);
      } else {
        const fails = readLoginGuard().fails + 1;
        if (fails >= LOGIN_MAX_ATTEMPTS) {
          writeLoginGuard({ fails: 0, lockUntil: Date.now() + LOGIN_LOCK_MINUTES * 60000 });
          setLoginError(
            `Incorrect ${LOGIN_MAX_ATTEMPTS} times. For security, sign-in is locked for ${LOGIN_LOCK_MINUTES} minutes. Contact the admin if you forgot your ID/PIN.`
          );
        } else {
          writeLoginGuard({ fails, lockUntil: 0 });
          setLoginError(
            `Invalid Client ID or access PIN. Make sure your ID (e.g. 001 / AP001-120127) and 5-digit PIN are correct. Attempts remaining: ${LOGIN_MAX_ATTEMPTS - fails}.`
          );
        }
      }
    } finally {
      setIsLoggingIn(false);
    }
  };

  // Status pengiriman aksi klien (pilih foto, feedback) ke Supabase
  const [sendStatus, setSendStatus] = useState<PortalSendStatus | null>(null);

  useEffect(() => {
    if (!isLoggedIn) return;
    void flushPendingPortalActions(setSendStatus);
    const onOnline = () => void flushPendingPortalActions(setSendStatus);
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, [isLoggedIn]);

  useEffect(() => {
    if (sendStatus !== 'sent') return;
    const t = window.setTimeout(() => setSendStatus(null), 3500);
    return () => window.clearTimeout(t);
  }, [sendStatus]);

  // Sync Stage 03 photographer rating when client record changes
  useEffect(() => {
    if (!client) return;
    setFgRating(client.fg_workflow?.fg_rating || 0);
    setFgRatingComment(client.fg_workflow?.fg_rating_comment || '');
    setFgRatingSubmitted(Boolean(client.fg_workflow?.fg_rating && client.fg_workflow.fg_rating > 0));
  }, [client?.id, client?.fg_workflow?.fg_rating, client?.fg_workflow?.fg_rating_comment]);

  const exchangeGoogleTokenForPortal = React.useCallback(
    async (accessToken: string, pickedClientId?: string) => {
      setIsGoogleLoading(true);
      setLoginError('');
      try {
        const res = await fetch('/api/portal/google-login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({
            supabaseAccessToken: accessToken,
            selectedClientId: pickedClientId || undefined
          })
        });
        const data = (await res.json().catch(() => null)) as {
          ok?: boolean;
          requiresSelection?: boolean;
          email?: string;
          bookings?: typeof googleBookingsPicker;
          client?: ClientBooking;
          transactions?: Transaction[];
          addons?: AddOnItem[];
          galleryFiles?: MirroredGalleryFile[];
          error?: string;
        } | null;

        if (!res.ok || !data?.ok) {
          setLoginError(data?.error || 'Could not find a booking linked to this Google account.');
          return;
        }
        if (data.requiresSelection && Array.isArray(data.bookings)) {
          setGoogleAccessToken(accessToken);
          setGooglePickerEmail(data.email || '');
          setGoogleBookingsPicker(data.bookings);
          return;
        }
        if (data.client) {
          setGoogleBookingsPicker([]);
          setServerClient(data.client);
          setServerTransactions(Array.isArray(data.transactions) ? data.transactions : []);
          if (Array.isArray(data.addons)) setServerAddons(data.addons);
          if (Array.isArray(data.galleryFiles)) setServerGalleryFiles(data.galleryFiles);
          setSelectedClientId(data.client.id);
          setIsLoggedIn(true);
        }
      } catch {
        setLoginError('Network error during Google sign-in. Please try again.');
      } finally {
        setIsGoogleLoading(false);
      }
    },
    []
  );

  // Restore active 4h HttpOnly portal session on mount (no raw PIN stored in browser)
  useEffect(() => {
    if (activeClientId) return;
    let active = true;
    void (async () => {
      try {
        const res = await fetch('/api/portal/session', { credentials: 'include' });
        if (!active || !res.ok) return;
        const data = (await res.json().catch(() => null)) as {
          ok?: boolean;
          authenticated?: boolean;
          client?: ClientBooking;
          transactions?: Transaction[];
          addons?: AddOnItem[];
          galleryFiles?: MirroredGalleryFile[];
        } | null;
        if (active && data?.ok && data.authenticated && data.client) {
          setServerClient(data.client);
          setServerTransactions(Array.isArray(data.transactions) ? data.transactions : []);
          if (Array.isArray(data.addons)) setServerAddons(data.addons);
          if (Array.isArray(data.galleryFiles)) setServerGalleryFiles(data.galleryFiles);
          setSelectedClientId(data.client.id);
          setIsLoggedIn(true);
          return;
        }
      } catch {
        // Ignore offline/static preview mode
      }
      if (!active || !supabase) return;
      const { data: sessionData } = await supabase.auth.getSession();
      if (active && sessionData.session?.access_token && window.location.hash.includes('access_token')) {
        void exchangeGoogleTokenForPortal(sessionData.session.access_token);
      }
    })();
    return () => {
      active = false;
    };
  }, [activeClientId, exchangeGoogleTokenForPortal]);

  const handleGooglePortalSignIn = async () => {
    if (!supabase) {
      setLoginError('Google sign-in is not configured yet. Please use your Client ID and PIN.');
      return;
    }
    setIsGoogleLoading(true);
    setLoginError('');
    try {
      const { data } = await supabase.auth.getSession();
      if (data.session?.access_token) {
        await exchangeGoogleTokenForPortal(data.session.access_token);
        return;
      }
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: `${window.location.origin}${window.location.pathname}`
        }
      });
      if (error) {
        setLoginError(error.message || 'Failed to start Google sign-in.');
      }
    } catch {
      setLoginError('Failed to start Google sign-in.');
    } finally {
      setIsGoogleLoading(false);
    }
  };

  const syncPortalActionToServer = async (
    action:
      | 'start_selection'
      | 'submit_selection'
      | 'complete_final'
      | 'submit_feedback'
      | 'submit_fg_rating'
      | 'skip_feedback'
      | 'request_edit',
    payload: Record<string, unknown> = {}
  ) => {
    if (!client) return;

    if (portalCardHash) {
      void submitPortalActionReliably(
        {
          cardHash: portalCardHash,
          clientId: client.id,
          action,
          selectedIds: Array.isArray(payload.selectedIds)
            ? (payload.selectedIds as string[])
            : undefined,
          rating: typeof payload.rating === 'number' ? payload.rating : undefined,
          comment: typeof payload.comment === 'string' ? payload.comment : undefined
        },
        setSendStatus
      );
    }

    // Perbarui state portal langsung di layar HP klien (optimistic update)
    setServerClient(prev => {
      if (!prev) return prev;
      const nowIso = new Date().toISOString();
      if (action === 'start_selection') {
        const deadline = new Date();
        deadline.setDate(deadline.getDate() + 5);
        return {
          ...prev,
          status: 'selection_pending',
          file_uploaded: true,
          selection_deadline: deadline.toISOString().split('T')[0],
          updated_at: nowIso
        };
      }
      if (action === 'submit_selection') {
        const editingDeadline = new Date();
        editingDeadline.setDate(editingDeadline.getDate() + 10);
        const ids = Array.isArray(payload.selectedIds) ? (payload.selectedIds as string[]) : [];
        return {
          ...prev,
          status: 'editing',
          selection_submitted: true,
          selected_photo_ids: ids,
          selected_photos_count: ids.length,
          selection_submitted_at: prev.selection_submitted_at || nowIso.split('T')[0],
          editing_deadline: prev.editing_deadline || editingDeadline.toISOString().split('T')[0],
          updated_at: nowIso
        };
      }
      if (action === 'complete_final') {
        return { ...prev, status: 'completed', updated_at: nowIso };
      }
      if (action === 'submit_feedback') {
        return {
          ...prev,
          status: 'completed',
          ...(typeof payload.rating === 'number' ? { feedback_rating: payload.rating } : {}),
          feedback_comment: typeof payload.comment === 'string' ? payload.comment : '',
          feedback_skipped: false,
          updated_at: nowIso
        };
      }
      if (action === 'skip_feedback') {
        return { ...prev, status: 'completed', feedback_skipped: true, updated_at: nowIso };
      }
      return prev;
    });

    try {
      const res = await fetch('/api/portal/action', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ clientId: client.id, action, ...payload })
      });
      if (res.ok) {
        const data = (await res.json()) as { ok?: boolean; client?: ClientBooking };
        if (data.ok && data.client) {
          setServerClient(data.client);
        }
      }
    } catch {
      // Cloud Supabase submission and local callback still apply cleanly
    }
  };

  const handleLogoutPortal = () => {
    void fetch('/api/portal/logout', { method: 'POST', credentials: 'include' }).catch(() => {});
    setIsLoggedIn(false);
    setSelectedClientId('');
    setPortalCardHash(null);
    setServerClient(null);
    setServerTransactions(null);
    setServerAddons(null);
    setServerGalleryFiles([]);
    setGoogleBookingsPicker([]);
    setGoogleAccessToken('');
    setInputOrderId('');
    setInputPin('');
    setLoginError('');
    setIsPickingPhotos(false);
  };

  // Toggle photo selection up to package quota
  const handleToggleSelectPhoto = (photoId: string) => {
    if (!client || (client.status !== 'selection_pending' && client.status !== 'file_uploaded')) {
      return;
    }

    if (selectedPhotos.includes(photoId)) {
      setSelectedPhotos(prev => prev.filter(id => id !== photoId));
    } else {
      if (selectedPhotos.length >= editQuota) {
        return;
      }
      setSelectedPhotos(prev => [...prev, photoId]);
    }
  };

  // Submit selected photo list -> directly moves client into Stage 5 (05 Editing Process)
  const handleSubmitPhotoList = () => {
    if (!client || (client.status !== 'selection_pending' && client.status !== 'file_uploaded')) {
      return;
    }
    if (selectedPhotos.length === 0) return;

    void syncPortalActionToServer('submit_selection', { selectedIds: selectedPhotos });
    onSubmitPhotoSelection(client.id, selectedPhotos);
    setIsPickingPhotos(false);
  };

  // Submit optional review & rating -> automatically ensures status is 07 Completed in Main Database
  const handleSaveReview = () => {
    if (!client || (client.status !== 'completed' && client.status !== 'final_access')) return;
    if (rating === 0 && !feedbackComment.trim()) return;
    const cleanComment = feedbackComment.trim();
    const validRating = rating > 0 ? rating : undefined;
    void syncPortalActionToServer('submit_feedback', { rating: validRating, comment: cleanComment });
    onSubmitFeedback(client.id, validRating, cleanComment);
    setReviewSubmitted(true);
    setReviewSkipped(false);
  };

  // Submit dedicated photographer rating in Stage 03 (Photo Gallery)
  const handleSaveFgRating = async () => {
    if (!client || fgRating < 1 || fgRating > 5 || isSubmittingFgRating) return;
    const cleanComment = fgRatingComment.trim();
    setIsSubmittingFgRating(true);
    try {
      await syncPortalActionToServer('submit_fg_rating', {
        rating: fgRating,
        comment: cleanComment
      });
      setServerClient(prev =>
        prev
          ? {
              ...prev,
              fg_workflow: {
                ...(prev.fg_workflow || {}),
                fg_rating: fgRating,
                fg_rating_comment: cleanComment,
                fg_rating_at: new Date().toISOString()
              }
            }
          : prev
      );
      onSubmitFgRating?.(client.id, fgRating, cleanComment);
      setFgRatingSubmitted(true);
    } finally {
      setIsSubmittingFgRating(false);
    }
  };

  // Skip optional review in Stage 7
  const handleSkipReview = () => {
    if (!client || (client.status !== 'completed' && client.status !== 'final_access')) return;
    void syncPortalActionToServer('skip_feedback');
    onSkipFeedback(client.id);
    setReviewSkipped(true);
    setReviewSubmitted(false);
  };

  useEffect(() => {
    if (!client?.id) {
      setLocalChangeReq(null);
      return;
    }
    try {
      const raw = localStorage.getItem(`bestari_portal_edit_req_${client.id}`);
      if (!raw) {
        setLocalChangeReq(null);
        return;
      }
      const saved = JSON.parse(raw) as ClientChangeRequest;
      // If server data already matches all proposed values, mark as approved locally
      const p = saved.proposed || {};
      const allApplied =
        (!p.photo_date || p.photo_date === client.photo_date) &&
        (!p.session_time || p.session_time === client.session_time) &&
        (!p.campus || p.campus === client.campus) &&
        (p.photo_location === undefined || p.photo_location === (client.photo_location || '')) &&
        (!p.package_name || p.package_name === client.package_name);
      if (saved.status === 'pending' && allApplied) {
        const approvedReq: ClientChangeRequest = { ...saved, status: 'approved' };
        setLocalChangeReq(approvedReq);
        localStorage.setItem(`bestari_portal_edit_req_${client.id}`, JSON.stringify(approvedReq));
      } else {
        setLocalChangeReq(saved);
      }
    } catch {
      setLocalChangeReq(null);
    }
  }, [
    client?.id,
    client?.photo_date,
    client?.session_time,
    client?.campus,
    client?.photo_location,
    client?.package_name
  ]);

  const activeChangeRequest: ClientChangeRequest | undefined =
    client?.fg_workflow?.change_request || localChangeReq || undefined;

  const handleSubmitEditRequest = (
    proposed: ClientChangeRequestProposal,
    reason: string
  ) => {
    if (!client) return;
    const nowIso = new Date().toISOString();
    const pendingReq: ClientChangeRequest = {
      id: `creq-${Date.now()}`,
      status: 'pending',
      requested_at: nowIso,
      reason: reason || undefined,
      proposed
    };
    setLocalChangeReq(pendingReq);
    try {
      localStorage.setItem(`bestari_portal_edit_req_${client.id}`, JSON.stringify(pendingReq));
    } catch {
      // ignore storage quota
    }
    void syncPortalActionToServer('request_edit', {
      comment: JSON.stringify({ reason, proposed })
    });
    if (onRequestClientEdit) {
      onRequestClientEdit(client.id, proposed, reason);
    }
  };

  // 1. MANDATORY LOGIN SCREEN (No demo bypass, no auto-login)
  const showLoginScreen = !isLoggedIn || !client;
  useEffect(() => {
    if (!showLoginScreen) return;
    document.body.classList.add('booking-calm');
    return () => document.body.classList.remove('booking-calm');
  }, [showLoginScreen]);

  // Bukti pelunasan dari portal (tahap 01)
  const paymentProof = usePaymentProofStatus(client, portalCardHash, serverTransactions ?? transactions);
  if (showLoginScreen) {
    const waHelpLink = buildWhatsAppLink(
      adminWaNumber,
      'Halo Admin Analogi Pict, saya lupa ID klien atau PIN untuk masuk ke Portal Klien.'
    );
    return (
      <div className="min-h-[100dvh] bg-[#F4F9FF] lg:bg-white lg:portal-darkroom-backdrop text-[#0E2440] font-['DM_Sans'] flex flex-col lg:items-center lg:justify-center lg:p-8 overflow-x-clip">
        <div className="w-full flex-1 flex flex-col lg:flex-none lg:max-w-5xl lg:grid lg:grid-cols-12 lg:rounded-[32px] lg:overflow-hidden lg:border lg:border-[#CFE3FA] lg:bg-[#F4F9FF] lg:shadow-[0_28px_80px_rgba(0,0,0,0.52)]">
          {/* Atmospheric Portrait Hero (Top on Mobile, Left Split on Desktop) */}
          <div className="relative min-h-[365px] sm:min-h-[410px] lg:min-h-[640px] lg:col-span-6 bg-white text-[#0E2440] flex flex-col justify-between overflow-hidden px-5 sm:px-7 pt-[max(20px,env(safe-area-inset-top))] pb-12 lg:p-9">
            <img
              src={BRAND.images.portal}
              alt=""
              aria-hidden="true"
              fetchPriority="high"
              className="absolute inset-0 w-full h-full object-cover object-top opacity-78 scale-[1.03]"
            />
            <div
              className="absolute inset-0 bg-gradient-to-b from-[#F4F9FF]/65 via-[#F4F9FF]/30 to-[#F4F9FF]/95"
              aria-hidden="true"
            />

            {/* Top Navigation Row */}
            <header className="relative z-10 flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={onExitPortal}
                className="inline-flex items-center gap-2 min-h-[40px] px-4 text-[13px] font-medium text-[#0E2440] bg-[#EAF4FF] hover:bg-[#DCEEFF] border border-[#CFE3FA] rounded-full backdrop-blur-md transition-colors cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Back</span>
              </button>

              <span
                onClick={handleSecretBrandTap}
                className="font-the-season text-[11px] sm:text-[12px] tracking-[0.04em] text-[#0E2440] select-none cursor-default"
              >
                {BRAND.name}
              </span>
            </header>

            {/* Editorial Headline */}
            <div className="relative z-10 space-y-3 mt-14 lg:mt-auto">
              <h1 className="font-['Playfair_Display'] text-[34px] sm:text-[40px] lg:text-[44px] font-bold leading-[1.12] tracking-tight text-[#0E2440]">
                Your graduation,
                <span className="block italic font-semibold text-[#435E7E] mt-0.5">
                  all in one place.
                </span>
              </h1>
              <p className="text-[14px] sm:text-[15px] text-[#435E7E] leading-relaxed max-w-sm">
                Check your session schedule, choose your favorite photos, and download the final results straight from your phone.
              </p>
            </div>
          </div>

          {/* Warm Ivory Login Form Sheet (Overlapping Bottom Sheet on Mobile, Right Column on Desktop) */}
          <div className="relative z-20 -mt-7 lg:mt-0 lg:col-span-6 flex-1 bg-[#F4F9FF] rounded-t-[28px] lg:rounded-none px-5 sm:px-8 pt-7 pb-[max(28px,env(safe-area-inset-bottom))] lg:p-10 flex flex-col justify-between">
            <div className="w-full max-w-md mx-auto space-y-5 my-auto">
              <div className="space-y-1.5">
                <h2 className="font-['Playfair_Display'] text-[28px] sm:text-[30px] font-bold text-[#0E2440] tracking-tight leading-tight">
                  Sign in to the portal
                </h2>
                <p className="text-[13.5px] text-[#6C86A6] leading-relaxed">
                  Use the ID and PIN the admin sent you on WhatsApp.
                </p>
              </div>

              <form ref={loginFormRef} onSubmit={handleManualLogin} className="space-y-4">
                {loginError && (
                  <div className="p-3.5 bg-rose-50 border border-[#CFE3FA] text-[#1458BA] rounded-[16px] text-xs leading-relaxed">
                    {loginError}
                  </div>
                )}

                <div className="space-y-1.5">
                  <label htmlFor="portal-client-id" className="text-[#0E2440] font-semibold text-[13px] block">
                    Client ID
                  </label>
                  <input
                    id="portal-client-id"
                    type="text"
                    placeholder="e.g. 003"
                    value={inputOrderId}
                    onChange={e => setInputOrderId(e.target.value)}
                    required
                    autoComplete="off"
                    className="w-full min-h-[52px] px-4 py-3 bg-[#F4F9FF] border border-[#CFE3FA] rounded-[16px] text-[#0E2440] placeholder:text-[#435E7E] text-[15px] focus:outline-none focus:border-[#1C73E8] transition-colors"
                  />
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="portal-client-pin" className="text-[#0E2440] font-semibold text-[13px] block">
                    5-digit PIN
                  </label>
                  <input
                    id="portal-client-pin"
                    type="password"
                    inputMode="numeric"
                    placeholder="5-digit PIN from the admin"
                    maxLength={5}
                    value={inputPin}
                    onChange={e => setInputPin(e.target.value)}
                    required
                    autoComplete="off"
                    className="w-full min-h-[52px] px-4 py-3 bg-[#F4F9FF] border border-[#CFE3FA] rounded-[16px] text-[#0E2440] placeholder:text-[#435E7E] text-[15px] tracking-[0.12em] placeholder:tracking-normal focus:outline-none focus:border-[#1C73E8] transition-colors"
                  />
                </div>

                <div className="flex items-center justify-between gap-2 text-[12.5px] pt-0.5">
                  <span className="text-[#6C86A6]">Private access for each client</span>
                  <a
                    href={waHelpLink}
                    target="_blank"
                    rel="noreferrer"
                    className="text-[#6C86A6] hover:text-[#0E2440] transition-colors shrink-0"
                  >
                    Forgot? <span className="font-bold text-[#1458BA]">Ask the admin</span>
                  </a>
                </div>

                <div className="pt-1">
                  <PortalSlideToConfirm
                    label="Slide to open the portal"
                    loadingLabel="Verifying..."
                    loading={isLoggingIn}
                    onConfirm={() => {
                      if (!inputOrderId.trim() || !inputPin.trim()) {
                        setLoginError('Enter your client ID and 5-digit PIN first.');
                        return;
                      }
                      loginFormRef.current?.requestSubmit();
                    }}
                  />
                </div>
              </form>

              {/* Google Sign-In option (matches booking email) */}
              <div className="space-y-3 pt-1">
                <div className="flex items-center gap-3 text-[11px] text-[#6C86A6]">
                  <span className="h-px flex-1 bg-[#DCEBFB]" />
                  <span>or</span>
                  <span className="h-px flex-1 bg-[#DCEBFB]" />
                </div>

                <button
                  type="button"
                  disabled={isGoogleLoading}
                  onClick={() => void handleGooglePortalSignIn()}
                  className="w-full min-h-[46px] px-4 rounded-2xl bg-white hover:bg-[#EBF5FF] border border-[#CFE3FA] text-[#0E2440] text-xs font-semibold flex items-center justify-center gap-2 transition-colors shadow-xs disabled:opacity-50 cursor-pointer"
                >
                  <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                    <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z" />
                    <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z" />
                    <path fill="#FBBC05" d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z" />
                    <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z" />
                  </svg>
                  <span>{isGoogleLoading ? 'Connecting Google…' : 'Sign in with Google'}</span>
                </button>

                {googleBookingsPicker.length > 1 && (
                  <div className="p-3.5 rounded-2xl bg-white border border-[#CBE2FA] space-y-2">
                    <div className="text-[11px] font-bold text-[#0E2440]">
                      Multiple bookings found for {googlePickerEmail}
                    </div>
                    <div className="space-y-1.5">
                      {googleBookingsPicker.map(b => (
                        <button
                          key={b.id}
                          type="button"
                          onClick={() => void exchangeGoogleTokenForPortal(googleAccessToken, b.id)}
                          className="w-full text-left px-3 py-2 rounded-xl bg-[#F5FAFF] hover:bg-[#EBF5FF] border border-[#DCEBFB] text-xs"
                        >
                          <div className="font-bold text-[#0E2440]">{b.order_id} · {b.campus}</div>
                          <div className="text-[11px] text-[#5B7A9E]">
                            {b.photo_date || '-'} · {b.package_name}
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <div className="pt-1 flex flex-col items-center gap-3.5">
                <div className="flex items-center gap-2 flex-wrap justify-center">
                  <button
                    type="button"
                    onClick={() => setShowLoginHelpCenter(!showLoginHelpCenter)}
                    className="inline-flex items-center gap-2 min-h-[42px] px-4 text-[13px] font-semibold text-[#0E2440] bg-[#F4F9FF] hover:bg-[#DCEEFF] border border-[#CFE3FA] rounded-full shadow-xs transition-colors cursor-pointer"
                  >
                    <HelpCircle className="w-4 h-4 text-[#0E2440]" />
                    <span>{showLoginHelpCenter ? 'Close FAQ' : 'FAQ'}</span>
                    <ChevronRight
                      className={`w-3.5 h-3.5 text-[#6C86A6] transition-transform ${
                        showLoginHelpCenter ? 'rotate-90' : ''
                      }`}
                    />
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowChatbot(true)}
                    className="inline-flex items-center gap-1.5 min-h-[42px] px-4 text-[13px] font-semibold text-white bg-[#1C73E8] hover:bg-[#1458BA] rounded-full shadow-xs transition-colors cursor-pointer"
                  >
                    <Sparkles className="w-4 h-4" />
                    <span>Ask Assistant</span>
                  </button>
                </div>

                {showLoginHelpCenter && (
                  <div className="w-full animate-in fade-in duration-200">
                    <ClientHelpCenter compact />
                  </div>
                )}

                <footer className="text-center text-[11.5px] text-[#435E7E]">
                  {BRAND.name} · {BRAND.hashtag}
                </footer>
              </div>
            </div>
          </div>
        </div>

        <ClientChatbotDrawer
          isOpen={showChatbot}
          onClose={() => setShowChatbot(false)}
          client={null}
        />

        <SecretChatImportModal
          isOpen={showSecretImport}
          initialPackages={packages}
          onClose={() => setShowSecretImport(false)}
        />
      </div>
    );
  }

  // 2. LOGGED-IN PORTAL (EDITORIAL WARM IVORY + DARK FILMSTRIP HEADER)
  const currentStep = getStepNumberFromStatus(client.status);
  const remainingBalance = Math.max(
    0,
    (client.total_price || client.package_price) - client.paid_amount
  );
  const photographerLabel =
    client.photographer?.trim() && client.photographer !== 'Unassigned'
      ? client.photographer
      : 'Waiting for a photographer';
  const clientInitial = (client.client_name || 'B').trim().charAt(0).toUpperCase() || 'B';
  const isWideStage = currentStep === 4;

  return (
    <div className="min-h-[100dvh] bg-[#F4F9FF] text-[#0E2440] font-['DM_Sans'] pb-[max(44px,calc(env(safe-area-inset-bottom)+32px))] selection:bg-[#1C73E8]/15">
      {/* Atmospheric Dark Blurred Header + Filmstrip 7-Step Progress */}
      <header className="relative bg-white text-[#0E2440] overflow-hidden pt-[max(16px,env(safe-area-inset-top))] pb-6 px-4 sm:px-6 border-b border-[#DCEBFA]">
        <img
          src={BRAND.images.portal}
          alt=""
          aria-hidden="true"
          className="absolute inset-0 w-full h-full object-cover object-center opacity-20 blur-md scale-110 pointer-events-none"
        />
        <div
          className="absolute inset-0 bg-gradient-to-b from-[#EAF4FF]/85 via-[#F4F9FF]/90 to-[#F4F9FF] pointer-events-none"
          aria-hidden="true"
        />

        <div
          className={`relative z-10 mx-auto space-y-4 ${
            isWideStage ? 'max-w-4xl' : 'max-w-xl lg:max-w-2xl'
          }`}
        >
          {/* Client Identity + Logout / Admin Controls */}
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-11 h-11 rounded-[14px] bg-[#F4F9FF] text-[#0E2440] font-['Playfair_Display'] font-bold text-xl flex items-center justify-center shrink-0 shadow-sm">
                {clientInitial}
              </div>
              <div className="min-w-0">
                <div className="text-[15px] sm:text-base font-bold text-[#0E2440] truncate leading-tight">
                  {client.client_name}
                </div>
                <div className="text-xs text-[#435E7E] truncate mt-0.5">
                  {client.campus} · ID {client.client_id_display}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={onExitPortal}
                aria-label="Back"
                title="Back"
                className="hidden sm:inline-flex items-center gap-1.5 min-h-[40px] px-3.5 text-xs font-medium text-[#0E2440] bg-[#EAF4FF] hover:bg-[#DCEEFF] border border-[#CFE3FA] rounded-full transition-colors cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back</span>
              </button>
              <button
                type="button"
                onClick={handleLogoutPortal}
                aria-label="Sign Out"
                title="Sign Out"
                className="w-11 h-11 rounded-full bg-[#EAF4FF] hover:bg-[#DCEEFF] border border-[#CFE3FA] text-[#0E2440] flex items-center justify-center transition-colors cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Iconic 7-Frame Filmstrip Stepper */}
          <PortalFilmstripStepper currentStep={currentStep} steps={PORTAL_STEPS} />
        </div>
      </header>

      <main
        className={`mx-auto px-4 sm:px-6 pt-5 sm:pt-7 space-y-4 ${
          isWideStage ? 'max-w-4xl' : 'max-w-xl lg:max-w-2xl'
        }`}
      >

        {/* Status Pengajuan Edit Data Klien */}
        {activeChangeRequest && (
          <div
            className={`rounded-3xl p-4 border text-xs space-y-2 ${
              activeChangeRequest.status === 'pending'
                ? 'bg-amber-50/90 border-amber-200 text-amber-950'
                : activeChangeRequest.status === 'approved'
                ? 'bg-emerald-50/90 border-emerald-200 text-emerald-950'
                : 'bg-rose-50/90 border-rose-200 text-rose-950'
            }`}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="font-bold text-xs sm:text-sm">
                {activeChangeRequest.status === 'pending' &&
                  'Your Change Request Is Being Reviewed'}
                {activeChangeRequest.status === 'approved' &&
                  'Change Request Approved'}
                {activeChangeRequest.status === 'rejected' &&
                  'Change Request Declined'}
              </div>
              {activeChangeRequest.status !== 'pending' && (
                <button
                  type="button"
                  onClick={() => {
                    setLocalChangeReq(null);
                    try {
                      localStorage.removeItem(`bestari_portal_edit_req_${client.id}`);
                    } catch {
                      // ignore
                    }
                  }}
                  className="text-[11px] opacity-80 hover:opacity-100 underline cursor-pointer shrink-0 font-semibold"
                >
                  Close
                </button>
              )}
            </div>
            <p className="opacity-90 leading-relaxed">
              {activeChangeRequest.status === 'pending' &&
                'The admin is checking photographer availability and the latest schedule. Your details update automatically once approved.'}
              {activeChangeRequest.status === 'approved' &&
                'Your schedule/package change was approved and applied to the session details below.'}
              {activeChangeRequest.status === 'rejected' &&
                'Sorry, the change request could not be approved, so your schedule/package stays as before.'}
            </p>
            {activeChangeRequest.admin_note && (
              <div className="pt-1 text-[11px] font-medium">
                Admin note: <span className="font-normal">{activeChangeRequest.admin_note}</span>
              </div>
            )}
            <div className="flex flex-wrap gap-2 pt-1 text-[11px]">
              {activeChangeRequest.proposed.photo_date && (
                <span className="px-2.5 py-1 rounded-full bg-[#EAF4FF] border border-black/10">
                  Date: {formatDateIndo(activeChangeRequest.proposed.photo_date)}
                </span>
              )}
              {activeChangeRequest.proposed.session_time && (
                <span className="px-2.5 py-1 rounded-full bg-[#EAF4FF] border border-black/10">
                  Time: {activeChangeRequest.proposed.session_time}
                </span>
              )}
              {activeChangeRequest.proposed.package_name && (
                <span className="px-2.5 py-1 rounded-full bg-[#EAF4FF] border border-black/10">
                  Package: {activeChangeRequest.proposed.package_name}
                </span>
              )}
              {activeChangeRequest.proposed.campus && (
                <span className="px-2.5 py-1 rounded-full bg-[#EAF4FF] border border-black/10">
                  Campus: {activeChangeRequest.proposed.campus}
                </span>
              )}
            </div>
          </div>
        )}

        {/* STAGE 1: "01 Booking Confirmed" */}
        {currentStep === 1 && (
          <div className="space-y-6 animate-in fade-in duration-200">
            <section className="bg-[#F4F9FF] border border-[#CFE3FA] rounded-[24px] p-5 sm:p-7 shadow-[0_2px_12px_rgba(24,20,16,0.04)] space-y-5">
              <div className="space-y-1.5">
                <p className="font-['Playfair_Display'] italic text-[15px] text-[#1458BA]">
                  Date locked in
                </p>
                <h1 className="sr-only">Countdown to your photo session</h1>
              </div>

              <PortalSessionCountdown photoDate={client.photo_date} sessionTime={client.session_time} />

              <PortalTicketCard
                hideDate
                rows={[
                  { label: 'Campus', value: client.campus || '-' },
                  { label: 'Package', value: client.package_name || '-' },
                  {
                    label: 'Payment',
                    value: paymentProof.submittedAt ? (
                        <span className="inline-flex px-3 py-1 rounded-full text-xs font-semibold bg-[#EAF4FF] text-[#1458BA]">
                          Transfer being verified
                        </span>
                      ) :
                      client.payment_status === 'PAID' ? (
                        <span className="inline-flex px-3 py-1 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700">
                          PAID
                        </span>
                      ) : (
                        <span className="inline-flex px-3 py-1 rounded-full text-xs font-semibold bg-rose-50 text-[#1458BA]">
                          Deposit · balance {formatRupiah(remainingBalance)}
                        </span>
                      )
                  }
                ]}
              />

              {(paymentProof.submittedAt || client.payment_status !== 'PAID') && (
                <PortalPaymentProof
                  client={client}
                  cardHash={portalCardHash}
                  remainingBalance={remainingBalance}
                  adminWaNumber={adminWaNumber}
                  submittedAt={paymentProof.submittedAt}
                  onSubmitted={paymentProof.markSubmitted}
                />
              )}

              <div className="flex justify-center pt-1">
                <button
                  type="button"
                  onClick={() => setIsEditModalOpen(true)}
                  className="min-h-[48px] px-6 rounded-[18px] text-[13.5px] font-semibold text-[#0E2440] bg-[#F4F9FF] hover:bg-[#DCEEFF] border border-[#1C73E8] transition-colors inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Edit3 className="w-4 h-4 text-[#0E2440]" />
                  <span>Request Change</span>
                </button>
              </div>
            </section>
          </div>
        )}

        {/* STAGE 2: "02 Photo Session" */}
        {currentStep === 2 && (
          <div className="space-y-6 animate-in fade-in duration-200">
            <section className="bg-[#F4F9FF] border border-[#CFE3FA] rounded-[24px] p-5 sm:p-7 shadow-[0_2px_12px_rgba(24,20,16,0.04)] space-y-5">
              <div className="space-y-1.5">
                <p className="font-['Playfair_Display'] italic text-[15px] text-[#1458BA]">
                  Session day
                </p>
                <h1 className="font-['Playfair_Display'] text-[26px] sm:text-[30px] font-bold text-[#0E2440] leading-[1.18] tracking-tight">
                  Session prep &amp; final payment
                </h1>
                <p className="text-[13.5px] sm:text-sm text-[#6C86A6] leading-relaxed pt-0.5">
                  The photographer team will contact you to arrange a meeting point. Please pay the balance if your status is still Deposit.
                </p>
              </div>

              <PortalTicketCard
                photoDate={client.photo_date}
                sessionTime={client.session_time}
                rows={[
                  { label: 'Campus', value: client.campus || '-' },
                  { label: 'Photographer', value: photographerLabel },
                  {
                    label: 'Payment',
                    value:
                      client.payment_status === 'PAID' ? (
                        <span className="inline-flex px-3 py-1 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700">
                          PAID
                        </span>
                      ) : (
                        <span className="inline-flex px-3 py-1 rounded-full text-xs font-semibold bg-rose-50 text-[#1458BA]">
                          Deposit · balance {formatRupiah(remainingBalance)}
                        </span>
                      )
                  }
                ]}
              />

              {client.payment_status !== 'PAID' && (
                <div className="rounded-[18px] bg-[#F4F9FF] border border-[#CFE3FA] px-4 py-3.5 space-y-1">
                  <div className="text-[11px] uppercase tracking-[0.12em] font-semibold text-[#6C86A6]">
                    Balance payment account
                  </div>
                  <div className="font-mono text-[15px] font-bold text-[#0E2440]">
                    {BRAND.bank.name} · {BRAND.bank.accountNumber}
                  </div>
                  <div className="text-xs text-[#6C86A6]">a/n {BRAND.bank.accountHolder}</div>
                </div>
              )}

              <div className="space-y-2.5">
                <a
                  href={buildWhatsAppLink(
                    adminWaNumber,
                    `Hello Analogi Pict Admin, I am ${client.client_name} (${client.order_id}) and I'd like to confirm the final payment for my graduation photo session.`
                  )}
                  target="_blank"
                  rel="noreferrer"
                  className="w-full min-h-[56px] pl-6 pr-2.5 py-2 rounded-full text-[14.5px] font-semibold text-[#0E2440] bg-white hover:bg-[#EAF4FF] shadow-[0_10px_24px_rgba(24,21,18,0.16)] transition-all active:scale-[0.985] flex items-center justify-between gap-3"
                >
                  <span>Confirm Final Payment with Admin (WhatsApp)</span>
                  <span className="w-10 h-10 rounded-full bg-[#F4F9FF] text-[#0E2440] flex items-center justify-center shrink-0">
                    <Phone className="w-4 h-4" />
                  </span>
                </a>

                <button
                  type="button"
                  onClick={() => setIsEditModalOpen(true)}
                  className="w-full min-h-[48px] px-5 rounded-full text-[13.5px] font-semibold text-[#0E2440] bg-[#F4F9FF] hover:bg-[#DCEEFF] border border-[#1C73E8] transition-colors inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Edit3 className="w-4 h-4" />
                  <span>Request Change</span>
                </button>
              </div>
            </section>
          </div>
        )}

        {/* STAGE 3: "03 Photo Gallery" */}
        {currentStep === 3 && (
          <div className="space-y-6 animate-in fade-in duration-200">
            <section className="bg-[#F4F9FF] border border-[#CFE3FA] rounded-[24px] p-5 sm:p-7 shadow-[0_2px_12px_rgba(24,20,16,0.04)] space-y-5">
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1">
                  <p className="font-['Playfair_Display'] italic text-[15px] text-[#1458BA]">
                    JPG gallery ready
                  </p>
                  <h1 className="font-['Playfair_Display'] text-[26px] sm:text-[30px] font-bold text-[#0E2440] leading-[1.18] tracking-tight">
                    Your raw photos are uploaded
                  </h1>
                </div>
                {client.payment_status === 'PAID' && (
                  <span className="inline-flex px-3 py-1 rounded-full bg-emerald-50 text-emerald-700 text-xs font-semibold shrink-0 mt-1">
                    PAID
                  </span>
                )}
              </div>

              <p className="text-[13.5px] sm:text-sm text-[#6C86A6] leading-relaxed -mt-2">
                Preview them below or go straight to choosing{' '}
                <strong className="text-[#0E2440]">{editQuota} your favorite photos</strong> to move to the editing stage.
              </p>

              {/* Live Preview Galeri JPG Strip */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-[#0E2440]">Preview galeri JPG</span>
                  <span className="font-medium text-[#1458BA]">
                    {isLoadingDriveGallery
                      ? 'Loading preview...'
                      : samplePhotoGallery.length > 0
                      ? `${samplePhotoGallery.length} photos · tap to zoom`
                      : 'Preparing gallery...'}
                  </span>
                </div>

                {isLoadingDriveGallery ? (
                  <div className="grid grid-cols-3 gap-2">
                    {[0, 1, 2].map(idx => (
                      <div
                        key={idx}
                        className="aspect-[3/4] rounded-[16px] bg-[#F4F9FF] animate-pulse"
                      />
                    ))}
                  </div>
                ) : samplePhotoGallery.length > 0 ? (
                  <div className="grid grid-cols-3 gap-2">
                    {samplePhotoGallery.slice(0, 2).map((photo, idx) => (
                      <button
                        key={photo.id}
                        type="button"
                        onClick={() => setLightboxIndex(idx)}
                        className="group relative aspect-[3/4] rounded-[16px] overflow-hidden bg-[#F4F9FF] cursor-pointer text-left"
                      >
                        <img
                          src={photo.src || undefined}
                          alt={photo.title}
                          referrerPolicy="no-referrer"
                          loading="lazy"
                          decoding="async"
                          className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                        />
                        <div className="absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-black/75 via-black/25 to-transparent pointer-events-none" />
                        <span className="absolute bottom-2 left-2.5 right-2 font-mono text-[10px] font-medium text-[#0E2440] truncate">
                          {photo.id}
                        </span>
                      </button>
                    ))}

                    {(() => {
                      const thirdPhoto = samplePhotoGallery[2] || samplePhotoGallery[0];
                      const remainingCount = Math.max(0, samplePhotoGallery.length - 2);
                      return (
                        <button
                          type="button"
                          onClick={() => {
                            void syncPortalActionToServer('start_selection');
                            onStartPhotoSelection(client.id);
                            setIsPickingPhotos(true);
                          }}
                          className="group relative aspect-[3/4] rounded-[16px] overflow-hidden bg-white cursor-pointer"
                        >
                          {thirdPhoto?.src && (
                            <img
                              src={thirdPhoto.src}
                              alt="See all photos"
                              referrerPolicy="no-referrer"
                              loading="lazy"
                              decoding="async"
                              className="w-full h-full object-cover opacity-50 transition-transform duration-300 group-hover:scale-105"
                            />
                          )}
                          <div className="absolute inset-0 bg-white/50 flex flex-col items-center justify-center p-2 text-center">
                            <span className="font-['Playfair_Display'] text-2xl font-bold text-[#0E2440] leading-tight">
                              {remainingCount > 0 ? `+${remainingCount}` : 'View'}
                            </span>
                            <span className="text-[11px] font-medium text-[#0E2440] mt-0.5">
                              See all
                            </span>
                          </div>
                        </button>
                      );
                    })()}
                  </div>
                ) : null}
              </div>

              {/* Stat Strip: Kuota Edit & Batas Pilih */}
              <div className="grid grid-cols-2 gap-2.5">
                <div className="rounded-[16px] bg-[#F4F9FF] border border-[#CFE3FA] px-4 py-3">
                  <span className="text-[11px] font-medium text-[#6C86A6] block">Edit quota</span>
                  <span className="font-['Playfair_Display'] text-xl font-bold text-[#0E2440] mt-0.5 block">
                    {editQuota} photos
                  </span>
                </div>
                <div className="rounded-[16px] bg-[#F4F9FF] border border-[#CFE3FA] px-4 py-3">
                  <span className="text-[11px] font-medium text-[#6C86A6] block">Choose by</span>
                  <span className="text-[14px] font-bold text-[#1458BA] mt-1.5 block truncate">
                    {client.selection_deadline
                      ? formatDateIndo(client.selection_deadline)
                      : 'Max D+5'}
                  </span>
                </div>
              </div>

              {/* Primary Slide-to-Confirm CTA */}
              <PortalSlideToConfirm
                label={`Slide to start choosing photos (${editQuota})`}
                onConfirm={() => {
                  void syncPortalActionToServer('start_selection');
                  onStartPhotoSelection(client.id);
                  setIsPickingPhotos(true);
                }}
              />

              {/* Secondary Links */}
              <div className="grid grid-cols-2 gap-2.5">
                <a
                  href={
                    client.drive_jpg_folder_url ||
                    client.drive_folder_url ||
                    'https://drive.google.com'
                  }
                  target="_blank"
                  rel="noreferrer"
                  className="min-h-[44px] px-4 rounded-full text-xs sm:text-[13px] font-semibold text-[#0E2440] bg-[#F4F9FF] hover:bg-[#DCEEFF] border border-[#1C73E8] transition-colors flex items-center justify-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download All</span>
                </a>
                <a
                  href={client.drive_folder_url || 'https://drive.google.com'}
                  target="_blank"
                  rel="noreferrer"
                  className="min-h-[44px] px-4 rounded-full text-xs sm:text-[13px] font-semibold text-[#0E2440] bg-[#F4F9FF] hover:bg-[#DCEEFF] border border-[#1C73E8] transition-colors flex items-center justify-center gap-1.5"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Open Drive</span>
                </a>
              </div>

              {/* Dedicated Photographer Rating (1-5 stars) */}
              <div className="rounded-[20px] bg-white border border-[#CBE2FA] p-4 space-y-3 shadow-xs">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h4 className="text-xs font-bold text-[#0E2440]">Rate Your Photographer</h4>
                    <p className="text-[11px] text-[#5B7A9E]">
                      Share quick feedback for {client.photographer || 'your photographer'}.
                    </p>
                  </div>
                  <Camera className="w-4 h-4 text-[#1C73E8] shrink-0 mt-0.5" />
                </div>

                {fgRatingSubmitted ? (
                  <div className="rounded-xl bg-[#F5FAFF] border border-[#DCEBFB] px-3.5 py-2.5 flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-2">
                      <div className="flex items-center gap-0.5">
                        {[1, 2, 3, 4, 5].map(star => (
                          <Star
                            key={star}
                            className={`w-4 h-4 ${
                              star <= fgRating ? 'fill-amber-400 text-amber-400' : 'text-[#CFE3FA]'
                            }`}
                          />
                        ))}
                      </div>
                      <span className="text-xs font-semibold text-[#0E2440]">
                        Thanks for rating {fgRating}/5!
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setFgRatingSubmitted(false)}
                      className="text-[11px] font-semibold text-[#1C73E8] hover:underline"
                    >
                      Edit
                    </button>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    <div className="flex items-center gap-1.5">
                      {[1, 2, 3, 4, 5].map(star => (
                        <button
                          key={star}
                          type="button"
                          onMouseEnter={() => setFgHoverRating(star)}
                          onMouseLeave={() => setFgHoverRating(0)}
                          onClick={() => setFgRating(star)}
                          aria-label={`Rate ${star} stars`}
                          className="p-1 rounded-lg hover:bg-[#EBF5FF] transition-colors cursor-pointer"
                        >
                          <Star
                            className={`w-5 h-5 ${
                              star <= (fgHoverRating || fgRating)
                                ? 'fill-amber-400 text-amber-400'
                                : 'text-[#CFE3FA]'
                            }`}
                          />
                        </button>
                      ))}
                    </div>
                    <input
                      type="text"
                      value={fgRatingComment}
                      onChange={e => setFgRatingComment(e.target.value)}
                      placeholder="Optional note for your photographer…"
                      className="w-full h-9 px-3 rounded-xl bg-[#F5FAFF] border border-[#CBE2FA] text-xs text-[#0E2440] placeholder:text-[#8AA2BE] focus:outline-none focus:ring-2 focus:ring-[#1C73E8]/25"
                    />
                    <button
                      type="button"
                      disabled={fgRating < 1 || isSubmittingFgRating}
                      onClick={() => void handleSaveFgRating()}
                      className="px-4 py-2 rounded-xl bg-[#1C73E8] hover:bg-[#1458BA] text-white text-xs font-bold transition-colors disabled:opacity-45 cursor-pointer"
                    >
                      {isSubmittingFgRating ? 'Submitting…' : 'Submit Photographer Rating'}
                    </button>
                  </div>
                )}
              </div>

              {/* Collapsible Accordion: Detail Sesi & Panduan Pilih Foto */}
              <div className="rounded-[18px] bg-[#F4F9FF] border border-[#CFE3FA] overflow-hidden">
                <button
                  type="button"
                  aria-expanded={showStage3Details}
                  onClick={() => setShowStage3Details(prev => !prev)}
                  className="w-full px-4 py-3 flex items-center justify-between gap-2 text-xs font-semibold text-[#0E2440] cursor-pointer"
                >
                  <span>Session details &amp; photo selection guide</span>
                  <ChevronDown
                    className={`w-4 h-4 text-[#6C86A6] shrink-0 transition-transform duration-200 ${
                      showStage3Details ? 'rotate-180' : ''
                    }`}
                  />
                </button>

                {showStage3Details && (
                  <div className="px-4 pb-4 pt-1 border-t border-[#CFE3FA] space-y-3 text-xs">
                    <div className="divide-y divide-[#CFE3FA]">
                      <div className="flex items-center justify-between flex-wrap gap-2">
                        <span className="text-[#6C86A6]">Date</span>
                        <span className="font-semibold text-[#0E2440]">
                          {formatDateIndo(client.photo_date)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between flex-wrap gap-2">
                        <span className="text-[#6C86A6]">Session time</span>
                        <span className="font-semibold text-[#0E2440]">{client.session_time}</span>
                      </div>
                      <div className="flex items-center justify-between flex-wrap gap-2">
                        <span className="text-[#6C86A6]">Package</span>
                        <span className="font-semibold text-[#0E2440] text-right">
                          {client.package_name}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2 pt-2">
                        <span className="text-[#6C86A6]">Photographer</span>
                        <span className="font-semibold text-[#0E2440] text-right">
                          {photographerLabel}
                        </span>
                      </div>
                    </div>
                    <p className="text-[11.5px] text-[#6C86A6] leading-relaxed bg-[#F4F9FF] border border-[#CFE3FA] rounded-xl p-3">
                      Tip: tap the zoom icon in the photo corner, then swipe left or right to compare poses before sending your edit list.
                    </p>
                  </div>
                )}
              </div>
            </section>
          </div>
        )}

        {/* STAGE 4: "04 Photo Selection" */}
        {currentStep === 4 && (
          <div className="space-y-6 animate-in fade-in duration-200">
            <section className="bg-[#F4F9FF] border border-[#CFE3FA] rounded-[24px] p-5 sm:p-7 shadow-[0_2px_12px_rgba(24,20,16,0.04)] space-y-4">
              <div className="space-y-1.5">
                <p className="font-['Playfair_Display'] italic text-[15px] text-[#1458BA]">
                  Contact sheet
                </p>
                <h1 className="font-['Playfair_Display'] text-[26px] sm:text-[30px] font-bold text-[#0E2440] leading-[1.18] tracking-tight">
                  Mark your favorite photos
                </h1>
                <p className="text-[13.5px] sm:text-sm text-[#6C86A6] leading-relaxed pt-0.5">
                  Choose up to {editQuota} photos. The editors work from the list you send.
                </p>
              </div>

              {/* Swipeable Session Filter Pills (Multi-session: Sesi 1, Sesi 2, ...) */}
              {(() => {
                const derivedTabs: Array<{ sessionNo: number; label: string; count: number }> =
                  Array.isArray(client.sessions) && client.sessions.length > 1
                    ? client.sessions.map(s => ({
                        sessionNo: s.session_no,
                        label: `Session ${s.session_no} · ${s.package_name}`,
                        count: samplePhotoGallery.filter(p => p.sessionNo === s.session_no).length
                      }))
                    : Array.from(
                        samplePhotoGallery.reduce((map, p) => {
                          if (typeof p.sessionNo === 'number') {
                            const prev = map.get(p.sessionNo);
                            map.set(p.sessionNo, {
                              sessionNo: p.sessionNo,
                              label: p.sessionLabel || prev?.label || `Session ${p.sessionNo}`,
                              count: (prev?.count || 0) + 1
                            });
                          }
                          return map;
                        }, new Map<number, { sessionNo: number; label: string; count: number }>())
                          .values()
                      ).sort((a, b) => a.sessionNo - b.sessionNo);

                if (derivedTabs.length <= 1 || samplePhotoGallery.length === 0) return null;

                return (
                  <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5 text-xs">
                    <button
                      type="button"
                      onClick={() => {
                        setActiveSessionTab('all');
                        setVisiblePhotoCount(GALLERY_PAGE_SIZE);
                      }}
                      className={`min-h-[36px] px-3.5 rounded-full font-semibold border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                        activeSessionTab === 'all'
                          ? 'bg-white text-[#0E2440] border-[#CFE3FA]'
                          : 'bg-[#F4F9FF] text-[#435E7E] border-[#CFE3FA] hover:bg-[#DCEEFF]'
                      }`}
                    >
                      All ({samplePhotoGallery.length})
                    </button>
                    {derivedTabs.map(tab => {
                      const activeTab = activeSessionTab === tab.sessionNo;
                      return (
                        <button
                          key={tab.sessionNo}
                          type="button"
                          onClick={() => {
                            setActiveSessionTab(tab.sessionNo);
                            setVisiblePhotoCount(GALLERY_PAGE_SIZE);
                          }}
                          className={`min-h-[36px] px-3.5 rounded-full font-semibold border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                            activeTab
                              ? 'bg-white text-[#0E2440] border-[#CFE3FA]'
                              : 'bg-[#F4F9FF] text-[#435E7E] border-[#CFE3FA] hover:bg-[#DCEEFF]'
                          }`}
                        >
                          {tab.label} ({tab.count})
                        </button>
                      );
                    })}
                  </div>
                );
              })()}

              {/* Compact Search & Filter Bar (when gallery has photos) */}
              {samplePhotoGallery.length > 9 && (
                <div className="flex items-center gap-2 text-xs">
                  <div className="relative flex-1">
                    <Search className="w-3.5 h-3.5 text-[#6C86A6] absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={photoSearchQuery}
                      onChange={e => {
                        setPhotoSearchQuery(e.target.value);
                        setVisiblePhotoCount(GALLERY_PAGE_SIZE);
                      }}
                      placeholder="Search photo code (e.g. DSC00204)..."
                      className="w-full min-h-[38px] pl-9 pr-3 py-1.5 rounded-xl bg-[#F4F9FF] border border-[#CFE3FA] text-[#0E2440] placeholder:text-[#6C86A6] focus:border-[#1C73E8] focus:bg-white outline-none transition-colors"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setShowOnlySelected(prev => !prev);
                      setVisiblePhotoCount(GALLERY_PAGE_SIZE);
                    }}
                    className={`min-h-[40px] px-3.5 rounded-full font-semibold border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      showOnlySelected
                        ? 'bg-[#1C73E8] text-white border-[#1C73E8]'
                        : 'bg-[#F4F9FF] text-[#435E7E] border-[#CFE3FA] hover:bg-[#DCEEFF]'
                    }`}
                  >
                    Selected ({selectedPhotos.length})
                  </button>
                </div>
              )}

              {/* Contact Sheet Grid (3 cols mobile, 4 cols sm/md, 5 cols lg) */}
              {isLoadingDriveGallery ? (
                <div className="grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-5 gap-2 sm:gap-3">
                  {Array.from({ length: 9 }).map((_, idx) => (
                    <div
                      key={idx}
                      className="aspect-[3/4] rounded-[14px] bg-[#F4F9FF] animate-pulse"
                    />
                  ))}
                </div>
              ) : (
                <div className="grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-5 gap-2 sm:gap-3">
                  {samplePhotoGallery.length === 0 && (
                    <div className="col-span-3 sm:col-span-4 lg:col-span-5">{galleryEmptyState}</div>
                  )}
                  {samplePhotoGallery.length > 0 && visiblePhotoGallery.length === 0 && (
                    <div className="col-span-3 sm:col-span-4 lg:col-span-5 py-10 text-center text-xs text-[#6C86A6] bg-[#F4F9FF] rounded-[18px]">
                      No photos match your search.
                    </div>
                  )}
                  {visiblePhotoGallery.map(photo => {
                    const selectedIdx = selectedPhotos.indexOf(photo.id);
                    const isSelected = selectedIdx !== -1;
                    const isLimitReached = !isSelected && selectedPhotos.length >= editQuota;

                    return (
                      <div
                        key={photo.id}
                        onClick={() => handleToggleSelectPhoto(photo.id)}
                        className={`group relative aspect-[3/4] rounded-[14px] overflow-hidden bg-white transition-all ${
                          isSelected
                            ? 'ring-[2.5px] ring-[#1C73E8] shadow-md cursor-pointer'
                            : isLimitReached
                            ? 'opacity-45 cursor-not-allowed'
                            : 'cursor-pointer'
                        }`}
                      >
                        <img
                          src={photo.src || undefined}
                          alt={photo.title}
                          referrerPolicy="no-referrer"
                          loading="lazy"
                          decoding="async"
                          className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                        />
                        <div className="absolute inset-x-0 bottom-0 h-11 bg-gradient-to-t from-black/80 via-black/30 to-transparent pointer-events-none" />

                        {/* Zoom Lightbox Trigger */}
                        <button
                          type="button"
                          onClick={e => {
                            e.stopPropagation();
                            const idx = filteredPhotoGallery.findIndex(p => p.id === photo.id);
                            setLightboxIndex(idx >= 0 ? idx : 0);
                          }}
                          aria-label={`Zoom photo ${photo.id}`}
                          title="Zoom photo (HD)"
                          className="absolute top-2 left-2 w-7 h-7 rounded-full bg-black/40 hover:bg-black/70 border border-[#CFE3FA] text-white flex items-center justify-center transition-opacity sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 cursor-pointer"
                        >
                          <Maximize2 className="w-3 h-3" />
                        </button>

                        {/* Top-Right Circular Selection Ring */}
                        <div className="absolute top-2 right-2">
                          <div
                            className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold transition-all ${
                              isSelected
                                ? 'bg-[#1C73E8] text-white ring-2 ring-[#CFE3FA] shadow-md'
                                : 'bg-black/25 border-2 border-[#CFE3FA] text-transparent'
                            }`}
                          >
                            {isSelected ? selectedIdx + 1 : ''}
                          </div>
                        </div>

                        {/* Bottom-Left Photo Code */}
                        <div className="absolute bottom-2 left-2.5 right-2">
                          <span className="font-mono text-[11px] font-semibold text-[#0E2440] truncate block leading-tight drop-shadow-xs">
                            {photo.id}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Load More for Large Galleries */}
              {filteredPhotoGallery.length > visiblePhotoCount && (
                <div className="pt-1 flex flex-col items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setVisiblePhotoCount(prev => prev + GALLERY_PAGE_SIZE)}
                    className="min-h-[42px] px-5 rounded-full text-xs font-semibold text-[#0E2440] bg-[#F4F9FF] hover:bg-[#DCEEFF] border border-[#CFE3FA] transition-colors cursor-pointer"
                  >
                    Load {Math.min(GALLERY_PAGE_SIZE, filteredPhotoGallery.length - visiblePhotoCount)} more photos ({filteredPhotoGallery.length - visiblePhotoCount} left)
                  </button>
                  <span className="text-[11px] text-[#6C86A6]">
                    Showing {visiblePhotoGallery.length} of {filteredPhotoGallery.length} photos
                  </span>
                </div>
              )}

              {/* Dipilih Counter + Progress Bar + Submit Pill CTA */}
              <div className="pt-2 space-y-3">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-sm font-medium text-[#435E7E]">Selected</span>
                  <div className="flex items-baseline gap-1">
                    <span className="font-['Playfair_Display'] text-2xl font-bold text-[#0E2440] leading-none">
                      {selectedPhotos.length}
                    </span>
                    <span className="text-sm text-[#6C86A6]">/ {editQuota}</span>
                  </div>
                </div>

                <div className="w-full h-1.5 rounded-full bg-[#F4F9FF] overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[#1C73E8] transition-all duration-300"
                    style={{
                      width: `${Math.min(100, (selectedPhotos.length / Math.max(1, editQuota)) * 100)}%`
                    }}
                  />
                </div>

                <PortalSlideToConfirm
                  label={
                    selectedPhotos.length > 0
                      ? 'Slide to send your edit list'
                      : 'Choose at least 1 photo first'
                  }
                  disabled={selectedPhotos.length === 0}
                  onConfirm={handleSubmitPhotoList}
                />
              </div>
            </section>

            {/* Floating Sticky Dock when gallery is long & user has selected photos */}
            {samplePhotoGallery.length > 12 && selectedPhotos.length > 0 && (
              <div className="fixed bottom-3 inset-x-4 sm:inset-x-auto sm:left-1/2 sm:-translate-x-1/2 sm:w-full sm:max-w-lg z-40 pb-[env(safe-area-inset-bottom)]">
                <div className="bg-[#F4F9FF]/95 backdrop-blur-xl border border-[#1C73E8] shadow-[0_12px_32px_rgba(24,20,16,0.16)] rounded-full p-2 pl-5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-[#0E2440] leading-tight">
                      <span className="font-['Playfair_Display'] text-base text-[#1458BA]">
                        {selectedPhotos.length}
                      </span>{' '}
                      / {editQuota} selected
                    </div>
                    <div className="text-[11px] text-[#6C86A6] truncate">
                      {Math.max(0, editQuota - selectedPhotos.length) > 0
                        ? `${editQuota - selectedPhotos.length} left in your quota`
                        : 'Ready to send to the editors'}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleSubmitPhotoList}
                    className="min-h-[42px] pl-4 pr-2 py-1.5 bg-white hover:bg-[#EAF4FF] text-[#0E2440] text-xs sm:text-[13px] font-semibold rounded-full inline-flex items-center gap-2 shrink-0 cursor-pointer"
                  >
                    <span>Submit Edit List</span>
                    <span className="w-7 h-7 rounded-full bg-[#F4F9FF] text-[#0E2440] flex items-center justify-center">
                      <ArrowRight className="w-3.5 h-3.5" />
                    </span>
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* STAGE 5: "05 Editing Process" */}
        {currentStep === 5 && (
          <div className="space-y-6 animate-in fade-in duration-200">
            <section className="bg-[#F4F9FF] border border-[#CFE3FA] rounded-[24px] p-5 sm:p-7 shadow-[0_2px_12px_rgba(24,20,16,0.04)] space-y-5">
              <div className="space-y-1.5">
                <p className="font-['Playfair_Display'] italic text-[15px] text-[#1458BA]">
                  Being edited
                </p>
                <h1 className="font-['Playfair_Display'] text-[26px] sm:text-[30px] font-bold text-[#0E2440] leading-[1.18] tracking-tight">
                  Your photos are with the editors
                </h1>
                <p className="text-[13.5px] sm:text-sm text-[#6C86A6] leading-relaxed pt-0.5">
                  The editors are working on{' '}
                  <strong className="text-[#0E2440]">
                    {(client.selected_photo_ids || []).length || client.edit_quota} photos
                  </strong>{' '}
                  your picks (estimated max D+10, done by {editingMaxDateLabel}).
                </p>
              </div>

              <div className="rounded-[20px] bg-[#F4F9FF] border border-[#CFE3FA] p-4 sm:p-5 space-y-3.5">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <div className="text-xs text-[#6C86A6]">Estimated done</div>
                    <div className="text-[15px] font-bold text-[#0E2440] mt-0.5">
                      {editingMaxDateLabel}
                    </div>
                  </div>
                  <div className="font-['Playfair_Display'] text-3xl sm:text-4xl font-bold text-[#1458BA] leading-none">
                    H-{editingDaysRemaining}
                  </div>
                </div>
                <div className="w-full bg-[#EAF4FF] h-2 rounded-full overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[#1C73E8] transition-all duration-300"
                    style={{ width: `${Math.max(12, ((10 - editingDaysRemaining) / 10) * 100)}%` }}
                  />
                </div>
              </div>

              {(client.drive_folder_url || client.drive_jpg_folder_url) && (
                <div className="space-y-2.5">
                  <a
                    href={client.drive_folder_url || client.drive_jpg_folder_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full min-h-[56px] pl-6 pr-2.5 py-2 rounded-full bg-white hover:bg-[#EAF4FF] text-[#0E2440] text-[14.5px] font-semibold shadow-[0_10px_24px_rgba(24,21,18,0.16)] transition-all active:scale-[0.985] flex items-center justify-between gap-3"
                  >
                    <span>Open Your Google Drive Folder</span>
                    <span className="w-10 h-10 rounded-full bg-[#F4F9FF] text-[#0E2440] flex items-center justify-center shrink-0">
                      <ExternalLink className="w-4 h-4" />
                    </span>
                  </a>

                  {(client.drive_jpg_folder_url || client.drive_announcement_folder_url) && (
                    <div className="grid grid-cols-2 gap-2.5">
                      {client.drive_jpg_folder_url && (
                        <a
                          href={client.drive_jpg_folder_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="min-h-[44px] px-4 rounded-full bg-[#F4F9FF] hover:bg-[#DCEEFF] border border-[#1C73E8] text-xs sm:text-[13px] font-semibold text-[#0E2440] inline-flex items-center justify-center gap-1.5"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          <span>JPG Folder</span>
                        </a>
                      )}
                      {client.drive_announcement_folder_url && (
                        <a
                          href={client.drive_announcement_folder_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="min-h-[44px] px-4 rounded-full bg-[#F4F9FF] hover:bg-[#DCEEFF] border border-[#1C73E8] text-xs sm:text-[13px] font-semibold text-[#0E2440] inline-flex items-center justify-center gap-1.5"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          <span>Announcement</span>
                        </a>
                      )}
                    </div>
                  )}
                </div>
              )}
            </section>
          </div>
        )}

        {/* STAGE 6: "06 Final Delivery" */}
        {currentStep === 6 && (() => {
          const editedCount =
            (client.selected_photo_ids || []).length || client.selected_photos_count || editQuota;
          const boxPreviews = serverGalleryFiles
            .slice(0, 4)
            .map(f => buildPublicDriveThumbnailUrl(f.id, 400));

          return (
            <div className="space-y-6 animate-in fade-in duration-200">
              <section className="bg-[#F4F9FF] border border-[#CFE3FA] rounded-[24px] p-5 sm:p-7 shadow-[0_2px_12px_rgba(24,20,16,0.04)] space-y-4">
                <div className="space-y-1.5">
                  <p className="font-['Playfair_Display'] italic text-[15px] text-[#1458BA]">
                    Ready to download
                  </p>
                  <h1 className="font-['Playfair_Display'] text-[26px] sm:text-[30px] font-bold text-[#0E2440] leading-[1.18] tracking-tight">
                    Your edited photos are ready
                  </h1>
                  <p className="text-[13.5px] sm:text-sm text-[#6C86A6] leading-relaxed pt-0.5">
                    The JPG and Edited Photos folders are complete in Google Drive.
                  </p>
                </div>

                <PortalDeliveryBoxCard
                  clientName={client.client_name}
                  editedCount={editedCount}
                  previewPhotos={boxPreviews}
                />

                <p className="text-xs text-[#6C86A6] leading-relaxed">
                  This box follows the Edited Photos folder in Drive.
                  {serverGalleryFiles.length > 0
                    ? ` JPG folder: ${serverGalleryFiles.length} files.`
                    : ''}
                </p>

                {/* 7-Day Expiry Rose Banner */}
                <div className="rounded-[18px] bg-rose-50 px-4 py-3.5 flex items-center gap-3.5">
                  <span className="font-['Playfair_Display'] text-[34px] font-bold text-[#1458BA] leading-none shrink-0 min-w-[28px] text-center">
                    {finalAccessDaysRemaining}
                  </span>
                  <p className="text-[13px] text-[#1458BA] leading-snug">
                    days until Drive access closes. Download and keep your own copy.
                  </p>
                </div>

                {/* Primary Slide-to-Confirm & Secondary Pill CTAs */}
                <div className="space-y-2.5 pt-1">
                  <PortalSlideToConfirm
                    label="Slide to download all files"
                    icon="download"
                    onConfirm={() => {
                      window.open(
                        client.drive_folder_url || 'https://drive.google.com',
                        '_blank',
                        'noopener,noreferrer'
                      );
                    }}
                  />

                  <button
                    type="button"
                    onClick={() => {
                      void syncPortalActionToServer('complete_final');
                      onCompleteFinalAccess(client.id);
                    }}
                    className="w-full min-h-[52px] px-5 bg-[#F4F9FF] hover:bg-[#DCEEFF] border border-[#1C73E8] text-[#0E2440] font-semibold text-[14.5px] rounded-full transition-colors flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <span>Downloaded → Leave a Review</span>
                  </button>
                </div>

                {/* Optional Direct Subfolder Pills */}
                {(client.drive_jpg_folder_url ||
                  client.drive_edited_folder_url ||
                  client.drive_announcement_folder_url) && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    {client.drive_jpg_folder_url && (
                      <a
                        href={client.drive_jpg_folder_url}
                        target="_blank"
                        rel="noreferrer"
                        className="py-2.5 px-3.5 bg-[#F4F9FF] hover:bg-[#DCEEFF] border border-[#CFE3FA] text-[#0E2440] font-semibold text-xs rounded-xl transition-colors inline-flex items-center gap-1.5"
                      >
                        <ExternalLink className="w-3 h-3" />
                        <span>JPG Folder</span>
                      </a>
                    )}
                    {client.drive_edited_folder_url && (
                      <a
                        href={client.drive_edited_folder_url}
                        target="_blank"
                        rel="noreferrer"
                        className="py-2.5 px-3.5 bg-[#F4F9FF] hover:bg-[#DCEEFF] border border-[#CFE3FA] text-[#0E2440] font-semibold text-xs rounded-xl transition-colors inline-flex items-center gap-1.5"
                      >
                        <ExternalLink className="w-3 h-3" />
                        <span>Edited Photos</span>
                      </a>
                    )}
                    {client.drive_announcement_folder_url && (
                      <a
                        href={client.drive_announcement_folder_url}
                        target="_blank"
                        rel="noreferrer"
                        className="py-2.5 px-3.5 bg-[#F4F9FF] hover:bg-[#DCEEFF] border border-[#CFE3FA] text-[#0E2440] font-semibold text-xs rounded-xl transition-colors inline-flex items-center gap-1.5"
                      >
                        <ExternalLink className="w-3 h-3" />
                        <span>Announcement</span>
                      </a>
                    )}
                  </div>
                )}
              </section>
            </div>
          );
        })()}

        {/* STAGE 7: "07 Finished" */}
        {currentStep === 7 && (
          <div className="space-y-6 animate-in fade-in duration-200">
            {/* Dark Blurred Thank-You Banner */}
            <section className="relative rounded-[24px] overflow-hidden bg-white text-[#0E2440] p-6 sm:p-8 shadow-[0_8px_24px_rgba(24,20,16,0.14)]">
              <img
                src={BRAND.images.hero}
                alt=""
                aria-hidden="true"
                className="absolute inset-0 w-full h-full object-cover opacity-35 blur-xs scale-105 pointer-events-none"
              />
              <div
                className="absolute inset-0 bg-gradient-to-br from-[#F4F9FF]/80 via-[#F4F9FF]/70 to-[#F4F9FF]/90 pointer-events-none"
                aria-hidden="true"
              />
              <div className="relative z-10 space-y-2">
                <p className="font-['Playfair_Display'] italic text-[15px] text-[#435E7E]">
                  Thank you
                </p>
                <h1 className="font-['Playfair_Display'] text-[28px] sm:text-[34px] font-bold leading-[1.15] tracking-tight text-[#0E2440]">
                  Happy graduation,{' '}
                  <span className="italic font-semibold text-[#435E7E]">
                    {getFirstName(client.client_name)}!
                  </span>
                </h1>
                <p className="text-[13.5px] sm:text-sm text-[#435E7E] leading-relaxed max-w-md pt-0.5">
                  All sessions and final files are done. May the memories last.
                </p>
              </div>
            </section>

            {/* Editorial Review Card */}
            <section className="bg-[#F4F9FF] border border-[#CFE3FA] rounded-[24px] p-5 sm:p-7 shadow-[0_2px_12px_rgba(24,20,16,0.04)] space-y-5">
              <div className="space-y-1">
                <p className="font-['Playfair_Display'] italic text-[15px] text-[#1458BA]">
                  Just one minute
                </p>
                <h2 className="font-['Playfair_Display'] text-[26px] sm:text-[28px] font-bold text-[#0E2440] leading-[1.18] tracking-tight">
                  How was your experience?
                </h2>
              </div>

              {reviewSkipped ? (
                <div className="p-4 bg-[#F4F9FF] border border-[#CFE3FA] rounded-[18px] text-center space-y-2">
                  <p className="text-sm text-[#0E2440] font-medium">
                    Thank you for trusting Analogi Pict with your graduation!
                  </p>
                  <button
                    type="button"
                    onClick={() => setReviewSkipped(false)}
                    className="text-xs font-semibold text-[#1458BA] underline cursor-pointer"
                  >
                    Leave a review now?
                  </button>
                </div>
              ) : (
                <div className="space-y-4">
                  {/* 5 Interactive Stars */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-center sm:justify-start gap-2.5 py-1">
                      {[1, 2, 3, 4, 5].map(star => {
                        const isFilled = (hoverRating || rating) >= star;
                        return (
                          <button
                            key={star}
                            type="button"
                            disabled={reviewSubmitted}
                            onMouseEnter={() => !reviewSubmitted && setHoverRating(star)}
                            onMouseLeave={() => setHoverRating(0)}
                            onClick={() =>
                              !reviewSubmitted && setRating(prev => (prev === star ? 0 : star))
                            }
                            className="p-1 transition-transform hover:scale-125 focus:outline-none disabled:hover:scale-100 cursor-pointer"
                            title={`Give ${star} stars`}
                          >
                            <Star
                              className={`w-8 h-8 sm:w-9 sm:h-9 transition-colors ${
                                isFilled
                                  ? 'fill-[#1C73E8] text-[#1458BA]'
                                  : 'fill-[#435E7E] text-[#435E7E]'
                              }`}
                            />
                          </button>
                        );
                      })}
                    </div>
                    {rating > 0 && (
                      <p className="text-xs font-semibold text-[#1458BA] text-center sm:text-left">
                        {rating === 5 && '★★★★★ Excellent'}
                        {rating === 4 && 'Good'}
                        {rating === 3 && '★★★☆☆ Good'}
                        {rating === 2 && '★★☆☆☆ Fair'}
                        {rating === 1 && '★☆☆☆☆ Needs Improvement'}
                      </p>
                    )}
                  </div>

                  {/* Review Textarea */}
                  <div className="space-y-1.5">
                    <label className="text-[13px] font-semibold text-[#0E2440] block">Review</label>
                    <textarea
                      rows={4}
                      disabled={reviewSubmitted}
                      placeholder="Write your review here..."
                      value={feedbackComment}
                      onChange={e => setFeedbackComment(e.target.value)}
                      className="w-full p-4 bg-[#F4F9FF] border border-[#CFE3FA] rounded-[18px] text-[14px] text-[#0E2440] placeholder:text-[#435E7E] focus:outline-none focus:border-[#1C73E8] transition-colors disabled:opacity-70 resize-y"
                    />
                  </div>

                  {reviewSubmitted ? (
                    <div className="p-3.5 bg-emerald-50 text-emerald-700 text-sm font-semibold text-center rounded-[16px]">
                      ✓ Thank you! Your review is saved.
                    </div>
                  ) : (
                    <div className="space-y-2.5 pt-1">
                      <PortalSlideToConfirm
                        label={
                          rating > 0 || feedbackComment.trim()
                            ? 'Slide to send your review'
                            : 'Give a star rating or write a review first'
                        }
                        disabled={rating === 0 && !feedbackComment.trim()}
                        onConfirm={handleSaveReview}
                      />

                      <button
                        type="button"
                        onClick={handleSkipReview}
                        className="w-full py-2 text-xs font-medium text-[#6C86A6] hover:text-[#0E2440] transition-colors cursor-pointer"
                      >
                        Skip for now
                      </button>
                    </div>
                  )}
                </div>
              )}
            </section>

            {/* Compact Package & Payment Summary Card */}
            <section className="bg-[#F4F9FF] border border-[#CFE3FA] rounded-[22px] px-5 py-1.5 divide-y divide-[#CFE3FA] text-sm shadow-[0_2px_10px_rgba(24,20,16,0.03)]">
              <div className="flex items-center justify-between gap-3 py-3.5">
                <span className="text-[#6C86A6]">Package</span>
                <span className="font-bold text-[#0E2440] text-right">{client.package_name}</span>
              </div>
              <div className="flex items-center justify-between gap-3 py-3.5">
                <span className="text-[#6C86A6]">Payment</span>
                {client.payment_status === 'PAID' ? (
                  <span className="inline-flex px-3 py-1 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700">
                    PAID
                  </span>
                ) : (
                  <span className="inline-flex px-3 py-1 rounded-full text-xs font-semibold bg-rose-50 text-[#1458BA]">
                    Deposit · balance {formatRupiah(remainingBalance)}
                  </span>
                )}
              </div>
            </section>
          </div>
        )}

        {/* Bottom Utility Cards (Invoice & WhatsApp — hidden on Stage 4 Contact Sheet & Stage 7 Summary) */}
        {currentStep !== 4 && currentStep !== 7 && (
          <section className="bg-[#F4F9FF] border border-[#CFE3FA] rounded-[22px] divide-y divide-[#CFE3FA] shadow-[0_2px_10px_rgba(24,20,16,0.03)] overflow-hidden">
            <button
              type="button"
              onClick={() => {
                downloadInvoicePdf(
                  client,
                  serverTransactions ?? transactions,
                  serverAddons ?? addons
                );
              }}
              className="w-full px-4 sm:px-5 py-3.5 hover:bg-[#DCEEFF] transition-colors flex items-center justify-between gap-3 text-left cursor-pointer"
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="w-10 h-10 rounded-[12px] bg-[#F4F9FF] text-[#0E2440] flex items-center justify-center shrink-0">
                  <FileText className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-[14.5px] font-bold text-[#0E2440] leading-snug">
                    Invoice &amp; payment proof
                  </div>
                  <div className="text-xs text-[#6C86A6] truncate">
                    {client.payment_status === 'PAID'
                      ? 'Download the official PDF'
                      : 'Deposit status · view bill'}
                  </div>
                </div>
              </div>
              {client.payment_status === 'PAID' && currentStep === 6 ? (
                <span className="inline-flex px-3 py-1 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 shrink-0">
                  PAID
                </span>
              ) : (
                <ChevronRight className="w-4 h-4 text-[#435E7E] shrink-0" />
              )}
            </button>

            {currentStep !== 6 && (
              <a
                href={buildWhatsAppLink(
                  adminWaNumber,
                  `Hello Analogi Pict Admin, I am ${client.client_name} (${client.order_id}) would like to ask about the schedule or graduation photos.`
                )}
                target="_blank"
                rel="noreferrer"
                className="w-full px-4 sm:px-5 py-3.5 hover:bg-[#DCEEFF] transition-colors flex items-center justify-between gap-3 text-left"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="w-10 h-10 rounded-[12px] bg-[#F4F9FF] text-[#0E2440] flex items-center justify-center shrink-0">
                    <Phone className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-[14.5px] font-bold text-[#0E2440] leading-snug">
                      Chat the admin on WhatsApp
                    </div>
                    <div className="text-xs text-[#6C86A6] truncate">
                      Ask about the schedule &amp; photos
                    </div>
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-[#435E7E] shrink-0" />
              </a>
            )}
          </section>
        )}

        {/* Centered FAQ Pill & Collapsible Client Help Center */}
        <div className="pt-2 flex flex-col items-center gap-4">
          <button
            type="button"
            onClick={() => setShowFaqSection(prev => !prev)}
            className="inline-flex items-center gap-2 min-h-[42px] px-5 text-[13px] font-semibold text-[#0E2440] bg-[#F4F9FF] hover:bg-[#DCEEFF] border border-[#CFE3FA] rounded-full shadow-xs transition-colors cursor-pointer"
          >
            <HelpCircle className="w-4 h-4 text-[#0E2440]" />
            <span>{showFaqSection ? 'Close FAQ' : 'FAQ'}</span>
            <ChevronRight
              className={`w-3.5 h-3.5 text-[#6C86A6] transition-transform ${
                showFaqSection ? 'rotate-90' : ''
              }`}
            />
          </button>

          {showFaqSection && (
            <div className="w-full animate-in fade-in duration-200">
              <ClientHelpCenter clientName={client.client_name} orderId={client.order_id} />
            </div>
          )}

          <footer className="text-center text-[12px] text-[#435E7E] pb-2">
            {BRAND.name} · {BRAND.hashtag}
          </footer>
        </div>
      </main>

      {/* Status Toast */}
      {sendStatus && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed bottom-24 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-full text-xs font-semibold shadow-xl border backdrop-blur-xl max-w-[90vw] text-center ${
            sendStatus === 'sent'
              ? 'bg-emerald-50/95 text-emerald-700 border-emerald-200'
              : sendStatus === 'queued'
              ? 'bg-rose-50/95 text-[#1458BA] border-rose-200'
              : 'bg-white/92 text-[#0E2440] border-[#CFE3FA]'
          }`}
        >
          {sendStatus === 'sending' && 'Sending to the studio...'}
          {sendStatus === 'retrying' && 'Connection problem, retrying...'}
          {sendStatus === 'sent' && 'Sent to the studio'}
          {sendStatus === 'queued' &&
            'Not sent yet. Don\'t close this page; it will retry automatically when the connection is back.'}
        </div>
      )}

      {/* Edit Data Request Modal */}
      <ClientEditRequestModal
        isOpen={isEditModalOpen}
        client={client}
        packages={packages}
        onClose={() => setIsEditModalOpen(false)}
        onSubmit={handleSubmitEditRequest}
      />

      {/* Swipeable HD Lightbox Modal (Bandingkan Foto + Filmstrip + Pilih Langsung) */}
      {lightboxIndex !== null && filteredPhotoGallery[lightboxIndex] && (() => {
        const totalPhotos = filteredPhotoGallery.length;
        const activePhoto = filteredPhotoGallery[lightboxIndex];
        const prevIdx = (lightboxIndex - 1 + totalPhotos) % totalPhotos;
        const nextIdx = (lightboxIndex + 1) % totalPhotos;
        const prevPhoto = totalPhotos > 1 ? filteredPhotoGallery[prevIdx] : null;
        const nextPhoto = totalPhotos > 1 ? filteredPhotoGallery[nextIdx] : null;
        const selectedOrderIdx = selectedPhotos.indexOf(activePhoto.id);
        const isActiveSelected = selectedOrderIdx !== -1;
        const isQuotaFull = !isActiveSelected && selectedPhotos.length >= editQuota;

        // 5-thumbnail comparison filmstrip centered on active photo
        const stripStart = Math.max(0, Math.min(lightboxIndex - 2, Math.max(0, totalPhotos - 5)));
        const stripEnd = Math.min(totalPhotos, stripStart + 5);
        const stripItems = filteredPhotoGallery.slice(stripStart, stripEnd);

        const goPrev = () => setLightboxIndex(prevIdx);
        const goNext = () => setLightboxIndex(nextIdx);

        return (
          <div
            className="fixed inset-0 z-[70] bg-[#F4F9FF]/95 backdrop-blur-xl flex flex-col justify-between p-3 sm:p-5 select-none"
            onClick={() => setLightboxIndex(null)}
            onTouchStart={e => {
              if (e.touches.length === 1) {
                setLightboxTouchStartX(e.touches[0].clientX);
              }
            }}
            onTouchEnd={e => {
              if (lightboxTouchStartX === null || e.changedTouches.length === 0) return;
              const deltaX = e.changedTouches[0].clientX - lightboxTouchStartX;
              setLightboxTouchStartX(null);
              if (Math.abs(deltaX) >= 45 && totalPhotos > 1) {
                if (deltaX < 0) goNext();
                else goPrev();
              }
            }}
          >
            {/* Top Bar */}
            <div
              className="w-full max-w-4xl mx-auto flex items-center justify-between gap-2 pt-[env(safe-area-inset-top)]"
              onClick={e => e.stopPropagation()}
            >
              <button
                type="button"
                onClick={() => setLightboxIndex(null)}
                aria-label="Close preview"
                className="w-10 h-10 rounded-full bg-[#EAF4FF] hover:bg-[#DCEEFF] border border-[#CFE3FA] text-[#0E2440] flex items-center justify-center transition-colors cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>

              <div className="min-w-0 text-center">
                <div className="font-mono text-xs sm:text-sm font-bold text-[#0E2440] truncate">
                  {activePhoto.id}
                </div>
                <div className="text-[11px] text-[#435E7E] truncate">
                  Photos {lightboxIndex + 1} of {totalPhotos}
                  {activePhoto.sessionLabel ? ` · ${activePhoto.sessionLabel}` : ''}
                </div>
              </div>

              <span className="px-3 py-1.5 rounded-full bg-[#EAF4FF] border border-[#CFE3FA] text-[#0E2440] text-xs font-bold font-mono shrink-0">
                {selectedPhotos.length} / {editQuota}
              </span>
            </div>

            {/* Center Image Stage with Left / Right Arrows */}
            <div
              className="relative flex-1 min-h-0 w-full max-w-5xl mx-auto my-3 flex items-center justify-center"
              onClick={e => e.stopPropagation()}
            >
              {totalPhotos > 1 && (
                <button
                  type="button"
                  onClick={goPrev}
                  aria-label="Previous photo"
                  className="absolute left-1 sm:left-3 top-1/2 -translate-y-1/2 z-10 w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-black/55 hover:bg-black/80 border border-[#CFE3FA] text-white flex items-center justify-center transition-colors cursor-pointer"
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>
              )}

              <div className="relative max-w-full max-h-full flex items-center justify-center">
                {isActiveSelected && (
                  <span className="absolute top-3 right-3 z-10 px-3 py-1 rounded-full bg-[#F4F9FF] text-[#0E2440] text-[11px] font-bold shadow-lg">
                    ✓ Selected #{selectedOrderIdx + 1}
                  </span>
                )}
                <img
                  key={activePhoto.id}
                  src={activePhoto.fullSrc || activePhoto.src}
                  alt={activePhoto.title}
                  referrerPolicy="no-referrer"
                  className="max-w-full max-h-[64vh] sm:max-h-[68vh] object-contain rounded-2xl shadow-2xl"
                />
              </div>

              {totalPhotos > 1 && (
                <button
                  type="button"
                  onClick={goNext}
                  aria-label="Next photo"
                  className="absolute right-1 sm:right-3 top-1/2 -translate-y-1/2 z-10 w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-black/55 hover:bg-black/80 border border-[#CFE3FA] text-white flex items-center justify-center transition-colors cursor-pointer"
                >
                  <ChevronRight className="w-5 h-5" />
                </button>
              )}

              {/* Preload adjacent HD photos silently for smooth instant swipe */}
              {prevPhoto && (
                <img
                  src={prevPhoto.fullSrc || prevPhoto.src}
                  alt=""
                  aria-hidden="true"
                  referrerPolicy="no-referrer"
                  className="hidden"
                />
              )}
              {nextPhoto && (
                <img
                  src={nextPhoto.fullSrc || nextPhoto.src}
                  alt=""
                  aria-hidden="true"
                  referrerPolicy="no-referrer"
                  className="hidden"
                />
              )}
            </div>

            {/* Bottom Controls: Filmstrip + Direct Select CTA */}
            <div
              className="w-full max-w-md mx-auto space-y-2.5 pb-[env(safe-area-inset-bottom)]"
              onClick={e => e.stopPropagation()}
            >
              {totalPhotos > 1 && (
                <div className="grid grid-cols-5 gap-1.5">
                  {stripItems.map((thumb, i) => {
                    const realIdx = stripStart + i;
                    const isCurrent = realIdx === lightboxIndex;
                    const isThumbPicked = selectedPhotos.includes(thumb.id);
                    return (
                      <button
                        key={thumb.id}
                        type="button"
                        onClick={() => setLightboxIndex(realIdx)}
                        className={`relative h-12 sm:h-14 rounded-xl overflow-hidden border transition-all cursor-pointer ${
                          isCurrent
                            ? 'border-[#CFE3FA] ring-2 ring-[#CFE3FA] opacity-100 scale-[1.03]'
                            : 'border-[#CFE3FA] opacity-55 hover:opacity-85'
                        }`}
                      >
                        <img
                          src={thumb.src || undefined}
                          alt={thumb.title}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                        {isThumbPicked && (
                          <span className="absolute top-1 right-1 w-3.5 h-3.5 rounded-full bg-[#F4F9FF] text-[#0E2440] text-[9px] font-extrabold flex items-center justify-center">
                            ✓
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}

              {currentStep === 4 ? (
                <button
                  type="button"
                  disabled={isQuotaFull}
                  onClick={() => handleToggleSelectPhoto(activePhoto.id)}
                  className={`w-full min-h-[46px] px-5 rounded-full text-xs sm:text-sm font-bold transition-all active:scale-[0.98] flex items-center justify-center gap-2 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                    isActiveSelected
                      ? 'bg-[#F4F9FF] text-[#0E2440] hover:bg-white'
                      : 'bg-[#EAF4FF] hover:bg-[#DCEEFF] text-[#0E2440] border border-[#CFE3FA]'
                  }`}
                >
                  <Check className="w-4 h-4" />
                  <span>
                    {isActiveSelected
                      ? `Selected (#${selectedOrderIdx + 1}) · Tap to undo`
                      : isQuotaFull
                      ? `Quota full (${selectedPhotos.length} / ${editQuota})`
                      : `Choose this photo (${selectedPhotos.length + 1} / ${editQuota})`}
                  </span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setLightboxIndex(null);
                    void syncPortalActionToServer('start_selection');
                    onStartPhotoSelection(client.id);
                    setIsPickingPhotos(true);
                  }}
                  className="w-full min-h-[46px] px-5 rounded-full text-xs sm:text-sm font-bold bg-[#F4F9FF] hover:bg-white text-[#0E2440] transition-all flex items-center justify-center gap-2 cursor-pointer"
                >
                  <span>Start choosing photos to edit ({editQuota} quota)</span>
                  <ChevronRight className="w-4 h-4" />
                </button>
              )}

              {totalPhotos > 1 && (
                <p className="text-[10.5px] text-center text-[#6C86A6]">
                  Swipe left / right to compare photos
                </p>
              )}
            </div>
          </div>
        );
      })()}
      {/* Floating Client Assistant (0-Token FAQ + AI) */}
      <button
        type="button"
        onClick={() => setShowChatbot(true)}
        aria-label="Open Client Assistant"
        className="fixed bottom-5 right-5 z-[60] inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-[#1C73E8] hover:bg-[#1458BA] text-white text-xs font-bold shadow-lg shadow-[#1C73E8]/30 transition-all hover:scale-[1.03] active:scale-[0.98] cursor-pointer"
      >
        <Sparkles className="w-4 h-4" />
        <span>Ask Assistant</span>
      </button>

      <ClientChatbotDrawer
        isOpen={showChatbot}
        onClose={() => setShowChatbot(false)}
        client={client}
      />
    </div>
  );
};
