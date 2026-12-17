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
  ChevronRight,
  X,
  Check,
  ArrowLeft,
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
import { formatRupiah, formatDateIndo, buildWhatsAppLink } from '../../utils/formatters';
import { useAdminWhatsapp } from '../../utils/adminContact';
import { downloadInvoicePdf } from '../../utils/invoiceGenerator';
import { ClientHelpCenter } from './ClientHelpCenter';
import { ClientEditRequestModal } from './ClientEditRequestModal';
import {
  listDriveFolderImages,
  DriveGalleryPhoto
} from '../../services/googleDriveAuth';
import {
  fetchPortalCardByCredentials,
  submitPortalActionReliably,
  flushPendingPortalActions,
  PortalSendStatus
} from '../../services/supabaseSync';
import { BRAND, BANK_LINE } from '../../config/brand';

interface MirroredGalleryFile {
  id: string;
  name: string;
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
  onSkipFeedback: (clientId: string) => void;
  onRequestClientEdit?: (
    clientId: string,
    proposed: ClientChangeRequestProposal,
    reason: string
  ) => void;
}

const PORTAL_STEPS = [
  { step: 1, label: '01 Booking Confirmed' },
  { step: 2, label: '02 Photo Session' },
  { step: 3, label: '03 Photo Gallery' },
  { step: 4, label: '04 Photo Selection' },
  { step: 5, label: '05 Editing Process' },
  { step: 6, label: '06 Final Delivery' },
  { step: 7, label: '07 Finished' }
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
      const obj = item as { id?: string; name?: string; title?: string; fileId?: string };
      const rawCandidate = obj.id || obj.fileId || '';
      const fid = extractDriveFileId(rawCandidate) || rawCandidate.trim();
      const label = (obj.name || obj.title || fid || `IMG_${i + 1}`).trim();
      if (fid && !seen.has(fid)) {
        seen.add(fid);
        result.push({ id: fid, name: label });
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
  onSkipFeedback,
  onRequestClientEdit
}) => {
  const adminWaNumber = useAdminWhatsapp();
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [localChangeReq, setLocalChangeReq] = useState<ClientChangeRequest | null>(null);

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

  const client = useMemo(() => {
    if (supabase && serverClient) return serverClient;
    const localMatch = clients.find(c => c.id === selectedClientId) || null;
    if (localMatch && serverClient && serverClient.id === localMatch.id) {
      return new Date(serverClient.updated_at).getTime() >= new Date(localMatch.updated_at).getTime()
        ? serverClient
        : localMatch;
    }
    return localMatch || serverClient;
  }, [clients, selectedClientId, serverClient]);

  // Sub-view inside Stage 4 (`selection_pending`) after clicking "Choose Photos to Edit"
  const [isPickingPhotos, setIsPickingPhotos] = useState(false);
  const [showLoginHelpCenter, setShowLoginHelpCenter] = useState(false);

  // Photo selection state synced with logged-in client
  const editQuota = client?.edit_quota || 15;
  const [selectedPhotos, setSelectedPhotos] = useState<string[]>([]);
  const [lightboxImage, setLightboxImage] = useState<string | null>(null);

  // Live Google Drive JPG subfolder photos + fallback mirrored gallery_files from portal_cards
  const GALLERY_PAGE_SIZE = 40;
  const [drivePhotos, setDrivePhotos] = useState<
    Array<{ id: string; title: string; src: string; fullSrc?: string }>
  >([]);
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
            fullSrc: buildPublicDriveThumbnailUrl(file.id, 1200)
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
          ? buildPublicDriveThumbnailUrl(fid, 1200)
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
    serverGalleryFiles
  ]);

  // Galeri = mirror folder JPG Google Drive klien. Jika belum ada foto yang diunggah, galeri kosong.
  const samplePhotoGallery = drivePhotos;

  const filteredPhotoGallery = useMemo(() => {
    const q = photoSearchQuery.trim().toLowerCase();
    return samplePhotoGallery.filter(photo => {
      if (showOnlySelected && !selectedPhotos.includes(photo.id)) return false;
      if (q && !photo.id.toLowerCase().includes(q) && !photo.title.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [samplePhotoGallery, photoSearchQuery, showOnlySelected, selectedPhotos]);

  const visiblePhotoGallery = useMemo(
    () => filteredPhotoGallery.slice(0, visiblePhotoCount),
    [filteredPhotoGallery, visiblePhotoCount]
  );

  const galleryEmptyState = (
    <div className="col-span-full flex flex-col items-center justify-center gap-2 py-14 px-6 text-center border border-dashed border-[#CFE3FA] rounded-2xl bg-white/84 backdrop-blur-xl/60">
      <ImageIcon className="w-8 h-8 text-[#5C606A]" />
      <p className="text-sm font-semibold text-[#0E2440]">
        {isLoadingDriveGallery ? 'Loading photos from the JPG folder...' : 'No photos in the JPG folder yet'}
      </p>
      <p className="text-xs text-[#435E7E] max-w-sm">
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

    const query = inputOrderId.trim().toLowerCase();
    const pin = inputPin.trim();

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
        setServerGalleryFiles([]);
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

  const syncPortalActionToServer = async (
    action:
      | 'start_selection'
      | 'submit_selection'
      | 'complete_final'
      | 'submit_feedback'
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
          selection_submitted_at: nowIso.split('T')[0],
          editing_deadline: editingDeadline.toISOString().split('T')[0],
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
    setIsLoggedIn(false);
    setSelectedClientId('');
    setPortalCardHash(null);
    setServerClient(null);
    setServerTransactions(null);
    setServerAddons(null);
    setServerGalleryFiles([]);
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
      const raw = localStorage.getItem(`analogi_portal_edit_req_${client.id}`);
      if (!raw) {
        setLocalChangeReq(null);
        return;
      }
      const saved = JSON.parse(raw) as ClientChangeRequest;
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
        localStorage.setItem(`analogi_portal_edit_req_${client.id}`, JSON.stringify(approvedReq));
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
      localStorage.setItem(`analogi_portal_edit_req_${client.id}`, JSON.stringify(pendingReq));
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
  if (showLoginScreen) {
    return (
      <div className="min-h-screen bestari-canvas-bg text-[#0E2440] flex flex-col justify-between p-4 sm:p-8 relative overflow-hidden font-['DM_Sans']">
        <header className="flex items-center justify-between max-w-5xl w-full mx-auto z-10">
          <div className="flex items-center gap-3">
            <img src={BRAND.images.logo} alt="Analogi Pict logo" className="w-10 h-10 rounded-2xl shadow-[0_8px_20px_-8px_rgba(217,87,127,0.6)]" />
            <div>
              <span className="text-base font-extrabold tracking-tight font-display text-[#0E2440]">
                Analogi Pict
              </span>
              <span className="block text-[10px] text-[#1458BA] font-semibold tracking-[0.2em]">CLIENT PORTAL</span>
            </div>
          </div>

          <button
            onClick={onExitPortal}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#435E7E] hover:text-[#0E2440] bg-white/84 backdrop-blur-xl hover:bg-[#EAF4FF] border border-[#CFE3FA] rounded-lg transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back</span>
          </button>
        </header>

        <div className="max-w-md w-full mx-auto mt-10 mb-12 relative z-10">
        <div className="flex justify-center -mb-8 relative z-20" aria-hidden="true">
          {[BRAND.images.bannerSide1, BRAND.images.hero, BRAND.images.bannerSide2].map((img, i) => (
            <div
              key={img + i}
              className={`w-24 h-28 sm:w-28 sm:h-32 rounded-2xl overflow-hidden ring-4 ring-white shadow-xl bg-cover bg-center ${
                i === 0 ? '-rotate-6 translate-y-2' : i === 2 ? 'rotate-6 translate-y-2' : 'z-10 -mx-3'
              }`}
              style={{ backgroundImage: `url('${img}')`, backgroundPosition: '50% 30%' }}
            />
          ))}
        </div>
        <div className="w-full bg-white/85 backdrop-blur-xl border border-[#CFE3FA] rounded-3xl p-7 pt-12 sm:p-8 sm:pt-14 shadow-[0_30px_70px_-40px_rgba(150,60,95,0.5)] space-y-6">
          <div className="text-center space-y-2">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 bg-[#1C73E8]/15 text-[#1458BA] text-xs font-semibold rounded-full border border-[#1C73E8]/30">
              <Lock className="w-3.5 h-3.5 text-[#1458BA]" />
              <span>Locked · ID & PIN Required</span>
            </div>
            <h1 className="text-xl sm:text-2xl font-extrabold text-[#0E2440] tracking-tight">
              Graduate Portal Sign In
            </h1>
            <p className="text-xs text-[#435E7E] leading-relaxed">
              Enter your <strong>Client ID (first 3 digits)</strong> and <strong>5-digit PIN</strong> sent by the Analogi Pict Admin via WhatsApp.
            </p>
          </div>

          <form onSubmit={handleManualLogin} className="space-y-4 text-xs">
            {loginError && (
              <div className="p-3 bg-rose-50 border border-rose-200 text-rose-600 rounded-xl text-xs leading-relaxed">
                {loginError}
              </div>
            )}

            <div className="space-y-1.5">
              <label className="text-[#435E7E] font-semibold uppercase tracking-wider block">
                Client ID (3 Digits or Order ID)
              </label>
              <input
                type="text"
                placeholder="e.g. 001 or AP001-120127"
                value={inputOrderId}
                onChange={e => setInputOrderId(e.target.value)}
                required
                autoComplete="off"
                className="w-full px-3.5 py-2.5 bg-[#F4F9FF] border border-[#CFE3FA] rounded-xl text-[#0E2440] font-mono text-sm focus:outline-none focus:border-[#1C73E8] transition-colors"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-[#435E7E] font-semibold uppercase tracking-wider block">
                5-Digit Access PIN
              </label>
              <input
                type="password"
                placeholder="Enter your 5-digit PIN"
                maxLength={5}
                inputMode="numeric"
                value={inputPin}
                onChange={e => setInputPin(e.target.value)}
                required
                autoComplete="off"
                className="w-full px-3.5 py-2.5 bg-[#F4F9FF] border border-[#CFE3FA] rounded-xl text-[#0E2440] font-mono text-sm tracking-widest focus:outline-none focus:border-[#1C73E8] transition-colors"
              />
            </div>

            <button
              type="submit"
              disabled={isLoggingIn}
              className="w-full py-4 px-4 text-sm font-extrabold uppercase tracking-widest text-[#FFFFFF] bg-[#1C73E8] hover:bg-[#90C8FA] rounded-xl shadow-[0_0_0_1px_rgba(247, 179, 200,0.6),0_12px_36px_-8px_rgba(238, 137, 168,0.85)] transition-all active:scale-[0.98] flex items-center justify-center gap-2.5 disabled:opacity-60"
            >
              <Lock className="w-4 h-4" />
              <span>{isLoggingIn ? 'Verifying...' : 'Verify & Enter Portal'}</span>
            </button>
          </form>

          <div className="pt-2 border-t border-[#CFE3FA] text-center">
            <button
              type="button"
              onClick={() => setShowLoginHelpCenter(!showLoginHelpCenter)}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1458BA] hover:text-[#1458BA] transition-colors"
            >
              <HelpCircle className="w-3.5 h-3.5" />
              <span>
                {showLoginHelpCenter
                  ? 'Close Client Help Center (FAQ)'
                  : 'Need Help? Open Client Help Center (FAQ)'}
              </span>
            </button>
          </div>
        </div>
        </div>

        {showLoginHelpCenter && (
          <div className="max-w-3xl w-full mx-auto mb-10 relative z-10 animate-in fade-in duration-200">
            <ClientHelpCenter compact />
          </div>
        )}

        <footer className="text-center text-xs text-[#6C86A6] z-10">
          ANALOGI PICT · #YouDidItLetsFrameIt
        </footer>
      </div>
    );
  }

  // 2. LOGGED-IN PORTAL — STRICTLY LOCKED TO CLIENT'S CURRENT ADMIN-APPROVED STAGE
  const currentStep = getStepNumberFromStatus(client.status);
  const remainingBalance = Math.max(
    0,
    (client.total_price || client.package_price) - client.paid_amount
  );

  return (
    <div className="min-h-screen bestari-canvas-bg text-[#0E2440] font-['DM_Sans'] pb-24 selection:bg-[#1C73E8]/20">
      {/* Top Navbar */}
      <div className="sticky top-0 z-40 bg-[#F4F9FF]/85 backdrop-blur-xl border-b border-[#CFE3FA] px-4 lg:px-8 py-3">
        <div className="max-w-5xl mx-auto flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <img src={BRAND.images.logo} alt="Analogi Pict logo" className="w-10 h-10 rounded-2xl shadow-[0_8px_20px_-8px_rgba(217,87,127,0.6)]" />
            <div>
              <span className="text-sm font-extrabold tracking-tight font-display text-[#0E2440]">
                Analogi Pict
              </span>
              <span className="block text-[10px] text-[#1458BA] font-mono">
                {client.client_name} · ID {client.client_id_display} ({client.order_id})
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {currentStep < 6 && (
              <button
                type="button"
                onClick={() => setIsEditModalOpen(true)}
                className="px-3 py-1.5 text-xs font-semibold text-[#1458BA] bg-white/84 backdrop-blur-xl hover:bg-[#EAF4FF] border border-[#1C73E8]/35 rounded-lg transition-colors flex items-center gap-1.5 cursor-pointer"
              >
                <Edit3 className="w-3.5 h-3.5 text-[#1C73E8]" />
                <span>Edit Data</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                downloadInvoicePdf(
                  client,
                  serverTransactions ?? transactions,
                  serverAddons ?? addons
                );
              }}
              className="px-3 py-1.5 text-xs font-semibold text-[#1458BA] bg-white/84 backdrop-blur-xl hover:bg-[#EAF4FF] border border-[#1C73E8]/35 rounded-lg transition-colors flex items-center gap-1.5"
            >
              <FileText className="w-3.5 h-3.5 text-[#1458BA]" />
              <span className="hidden sm:inline">Invoice PDF</span>
            </button>

            <button
              type="button"
              onClick={() => {
                document
                  .getElementById('client-help-center')
                  ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
              }}
              className="px-3 py-1.5 text-xs font-semibold text-[#1458BA] bg-white/84 backdrop-blur-xl hover:bg-[#EAF4FF] border border-[#1C73E8]/35 rounded-lg transition-colors flex items-center gap-1.5"
            >
              <HelpCircle className="w-3.5 h-3.5 text-[#1458BA]" />
              <span className="hidden sm:inline">Help Center</span>
            </button>

            <button
              onClick={handleLogoutPortal}
              className="px-3 py-1.5 text-xs font-semibold text-[#0E2440] bg-white/84 backdrop-blur-xl hover:bg-[#EAF4FF] border border-[#CFE3FA] rounded-lg transition-colors flex items-center gap-1.5"
            >
              <LogOut className="w-3.5 h-3.5 text-[#1458BA]" />
              <span>Sign Out</span>
            </button>

            <button
              onClick={onExitPortal}
              className="px-3 py-1.5 text-xs font-semibold text-[#FFFFFF] bg-[#1C73E8] hover:bg-[#4BA3F7] rounded-lg transition-colors flex items-center gap-1.5"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Back</span>
            </button>
          </div>
        </div>
      </div>

      {/* NON-INTERACTIVE 7-STAGE LOCKED PROGRESS TRACKER */}
      <div className="bg-[#EAF4FF]/85 backdrop-blur-md border-b border-[#CFE3FA] px-4 py-3 overflow-x-auto">
        <div className="max-w-5xl mx-auto flex items-center gap-2 text-xs">
          {PORTAL_STEPS.map(s => {
            const isCompleted = s.step < currentStep;
            const isActive = s.step === currentStep;
            const isLocked = s.step > currentStep;

            return (
              <div
                key={s.step}
                title={
                  isActive
                    ? 'Your current active stage'
                    : isCompleted
                    ? 'This stage is complete (cannot go back)'
                    : 'This stage is locked — waiting for Admin approval'
                }
                className={`px-3 py-1.5 rounded-lg text-[11px] font-semibold whitespace-nowrap border flex items-center gap-1.5 select-none ${
                  isActive
                    ? 'bg-[#1C73E8] text-[#FFFFFF] border-[#1C73E8] shadow-sm font-bold'
                    : isCompleted
                    ? 'bg-emerald-50 text-emerald-600 border-emerald-200'
                    : 'bg-[#F4F9FF] text-[#6C86A6] border-[#CFE3FA]/70 opacity-65'
                }`}
              >
                {isCompleted && <Check className="w-3 h-3 shrink-0" />}
                {isLocked && <Lock className="w-3 h-3 shrink-0" />}
                <span>{s.label}</span>
              </div>
            );
          })}
        </div>
      </div>

      <div className="max-w-4xl mx-auto px-4 sm:px-6 pt-8 space-y-8">
        {/* Status Pengajuan Edit Data Klien */}
        {activeChangeRequest && (
          <div
            className={`rounded-2xl p-4 sm:p-5 border backdrop-blur-xl shadow-sm text-xs space-y-2 ${
              activeChangeRequest.status === 'pending'
                ? 'bg-amber-50/90 border-amber-300/80 text-amber-900'
                : activeChangeRequest.status === 'approved'
                ? 'bg-emerald-50/90 border-emerald-300/80 text-emerald-900'
                : 'bg-rose-50/90 border-rose-300/80 text-rose-900'
            }`}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="font-bold text-sm">
                {activeChangeRequest.status === 'pending' &&
                  'Pengajuan Perubahan Data Sedang Ditinjau Admin'}
                {activeChangeRequest.status === 'approved' &&
                  'Pengajuan Perubahan Data Disetujui (ACC)'}
                {activeChangeRequest.status === 'rejected' &&
                  'Pengajuan Perubahan Data Ditolak Admin'}
              </div>
              {activeChangeRequest.status !== 'pending' && (
                <button
                  type="button"
                  onClick={() => {
                    setLocalChangeReq(null);
                    try {
                      localStorage.removeItem(`analogi_portal_edit_req_${client.id}`);
                    } catch {
                      // ignore
                    }
                  }}
                  className="text-[11px] opacity-80 hover:opacity-100 underline cursor-pointer shrink-0 font-semibold"
                >
                  Tutup
                </button>
              )}
            </div>
            <p className="opacity-90 leading-relaxed">
              {activeChangeRequest.status === 'pending' &&
                `Admin ${BRAND.name} sedang mengecek ketersediaan fotografer dan jadwal terbaru. Data resmi Anda akan diperbarui otomatis setelah disetujui.`}
              {activeChangeRequest.status === 'approved' &&
                'Perubahan jadwal/paket Anda sudah disetujui dan diterapkan pada data sesi foto di bawah.'}
              {activeChangeRequest.status === 'rejected' &&
                'Mohon maaf, pengajuan perubahan belum dapat disetujui sehingga jadwal/paket Anda tetap mengikuti data sebelumnya.'}
            </p>
            {activeChangeRequest.admin_note && (
              <div className="pt-1 text-[11px] font-semibold">
                Catatan Admin: <span className="font-normal">{activeChangeRequest.admin_note}</span>
              </div>
            )}
            <div className="flex flex-wrap gap-2 pt-1 text-[11px]">
              {activeChangeRequest.proposed.photo_date && (
                <span className="px-2.5 py-1 rounded-lg bg-white/80 border border-[#CFE3FA] text-[#0E2440] font-medium">
                  Tanggal diajukan: {formatDateIndo(activeChangeRequest.proposed.photo_date)}
                </span>
              )}
              {activeChangeRequest.proposed.session_time && (
                <span className="px-2.5 py-1 rounded-lg bg-white/80 border border-[#CFE3FA] text-[#0E2440] font-medium">
                  Jam: {activeChangeRequest.proposed.session_time}
                </span>
              )}
              {activeChangeRequest.proposed.package_name && (
                <span className="px-2.5 py-1 rounded-lg bg-white/80 border border-[#CFE3FA] text-[#0E2440] font-medium">
                  Paket: {activeChangeRequest.proposed.package_name}
                </span>
              )}
              {activeChangeRequest.proposed.campus && (
                <span className="px-2.5 py-1 rounded-lg bg-white/80 border border-[#CFE3FA] text-[#0E2440] font-medium">
                  Kampus: {activeChangeRequest.proposed.campus}
                </span>
              )}
            </div>
          </div>
        )}

        {/* STAGE 1: "01 Booking Confirmed" */}
        {currentStep === 1 && (
          <div className="space-y-6 animate-in fade-in duration-200">
            <div className="bg-white/84 backdrop-blur-xl border border-[#CFE3FA] rounded-3xl p-8 sm:p-12 text-center space-y-6 shadow-2xl relative overflow-hidden">
              <div className="absolute top-0 right-0 left-0 h-1 bg-gradient-to-r from-transparent via-[#1C73E8] to-transparent" />

              <div className="w-16 h-16 rounded-full bg-[#1C73E8]/15 border border-[#1C73E8]/40 flex items-center justify-center text-[#1458BA] mx-auto shadow-lg">
                <Calendar className="w-8 h-8" />
              </div>

              <div className="space-y-2 max-w-lg mx-auto">
                <span className="inline-flex items-center gap-1.5 px-3 py-1 bg-[#1C73E8]/15 text-[#1458BA] text-xs font-bold rounded-full border border-[#1C73E8]/30">
                  <Sparkles className="w-3.5 h-3.5 text-[#1458BA]" />
                  <span>01 Booking Confirmed</span>
                </span>
                <h1 className="text-2xl sm:text-3xl font-extrabold text-[#0E2440] tracking-tight font-['Plus_Jakarta_Sans']">
                  Your Photo Session Starts On:
                </h1>
              </div>

              <div className="p-6 sm:p-8 bg-[#F4F9FF] border border-[#1C73E8]/40 rounded-2xl max-w-md mx-auto space-y-3 shadow-inner">
                <div className="text-2xl sm:text-3xl font-extrabold text-[#1458BA] font-mono">
                  {formatDateIndo(client.photo_date)}
                </div>
                <div className="text-base sm:text-lg font-bold text-[#0E2440] font-mono">
                  At {client.session_time} WIB
                </div>
                <div className="text-xs text-[#435E7E] pt-2 border-t border-[#CFE3FA]/50 flex items-center justify-center gap-1.5">
                  <MapPin className="w-4 h-4 text-[#1458BA] shrink-0" />
                  <span>{client.campus}</span>
                </div>
              </div>

              <p className="text-[11px] text-[#6C86A6] flex items-center justify-center gap-1.5">
                <Lock className="w-3.5 h-3.5 text-[#6C86A6]" />
                <span>The next stage can only be opened by the Analogi Pict Admin when the photo session begins.</span>
              </p>
            </div>
          </div>
        )}

        {/* STAGE 2: "02 Photo Session" */}
        {currentStep === 2 && (
          <div className="space-y-6 animate-in fade-in duration-200">
            <div className="bg-white/84 backdrop-blur-xl border border-[#CFE3FA] rounded-3xl p-8 sm:p-12 text-center space-y-6 shadow-2xl relative overflow-hidden">
              <div className="w-16 h-16 rounded-full bg-blue-50 border border-blue-300 flex items-center justify-center text-blue-600 mx-auto shadow-lg">
                <Camera className="w-8 h-8" />
              </div>

              <div className="space-y-2 max-w-lg mx-auto">
                <span className="inline-flex items-center gap-1.5 px-3 py-1 bg-blue-50 text-blue-600 text-xs font-bold rounded-full border border-blue-200">
                  <Camera className="w-3.5 h-3.5 text-blue-600" />
                  <span>02 Photo Session</span>
                </span>
                <h1 className="text-2xl sm:text-3xl font-extrabold text-[#0E2440] tracking-tight font-['Plus_Jakarta_Sans']">
                  Final Payment & Session Preparation
                </h1>
                <p className="text-sm font-semibold text-[#1458BA]">
                  Please settle the remaining balance of your package soon.
                </p>
                <p className="text-xs text-[#435E7E] leading-relaxed">
                  Please be patient, our photographer team will contact you soon to coordinate on location.
                </p>
              </div>

              <div className="p-6 bg-[#F4F9FF] border border-[#CFE3FA] rounded-2xl max-w-md mx-auto space-y-4 text-xs text-left">
                {/* Detail Klien: Nama, Kampus, Tanggal Sesi Foto */}
                <div className="space-y-2 pb-3 border-b border-[#CFE3FA]/50">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[#435E7E]">Client Name:</span>
                    <span className="text-[#0E2440] font-semibold text-right">
                      {client.client_name}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[#435E7E]">Campus:</span>
                    <span className="text-[#0E2440] font-semibold text-right">
                      {client.campus}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[#435E7E]">Photo Session Date:</span>
                    <span className="text-[#0E2440] font-semibold text-right font-mono">
                      {formatDateIndo(client.photo_date)}
                    </span>
                  </div>
                </div>

                <div className="flex items-center justify-between pb-2 border-b border-[#CFE3FA]/50">
                  <span className="text-[#435E7E]">Payment Status:</span>
                  {client.payment_status === 'PAID' ? (
                    <span className="px-2.5 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-600 font-bold">
                      PAID
                    </span>
                  ) : (
                    <span className="font-mono text-base font-extrabold text-amber-600">
                      Remaining {formatRupiah(remainingBalance)}
                    </span>
                  )}
                </div>

                {client.payment_status !== 'PAID' && (
                  <div className="space-y-1">
                    <span className="text-[#6C86A6] block text-[10px] uppercase font-bold">
                      Official Payment Account:
                    </span>
                    <div className="font-mono text-sm font-bold text-[#1458BA]">
                      {BRAND.bank.name}: {BRAND.bank.accountNumber}
                    </div>
                    <div className="text-[#0E2440] font-medium text-xs">
                      a/n {BRAND.bank.accountHolder}
                    </div>
                  </div>
                )}

                <div className="pt-2 border-t border-[#CFE3FA]/50 flex items-center justify-between text-[11px] text-[#435E7E]">
                  <span>Assigned Photographer:</span>
                  <span className="text-[#0E2440] font-semibold">
                    {client.photographer?.trim() && client.photographer !== 'Unassigned'
                      ? client.photographer
                      : 'Waiting for photographer assignment'}
                  </span>
                </div>
              </div>

              <div className="pt-2">
                <a
                  href={buildWhatsAppLink(
                    adminWaNumber,
                    `Hello Analogi Pict Admin, I am ${client.client_name} (${client.order_id}) and I'd like to confirm the final payment for my graduation photo session.`
                  )}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-2 px-5 py-3 text-xs font-bold text-emerald-600 bg-emerald-50 hover:bg-emerald-50 border border-emerald-200 rounded-xl transition-colors shadow-md"
                >
                  <Phone className="w-4 h-4" />
                  <span>Confirm Final Payment with Admin (WhatsApp)</span>
                </a>
              </div>
            </div>
          </div>
        )}

        {/* STAGE 3: "03 Photo Gallery" */}
        {currentStep === 3 && (
          <div className="space-y-6 animate-in fade-in duration-200">
            <div className="p-6 bg-white/84 backdrop-blur-xl border border-[#1C73E8]/40 rounded-3xl space-y-4 shadow-xl">
              <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-5">
                <div className="space-y-1.5 text-center lg:text-left">
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 bg-[#1C73E8]/15 text-[#1458BA] text-xs font-bold rounded-full border border-[#1C73E8]/30">
                    <Sparkles className="w-3.5 h-3.5 text-[#1458BA]" />
                    <span>03 Photo Gallery</span>
                  </span>
                  <h2 className="text-xl font-bold text-[#0E2440]">
                    Your Graduation Session Photos Have Been Uploaded!
                  </h2>
                  <p className="text-sm font-medium text-[#1458BA] leading-relaxed max-w-xl">
                    Please check Google Drive to see all photos in full quality.
                  </p>
                  <p className="text-xs text-[#435E7E] leading-relaxed max-w-xl">
                    Please choose your photos for editing <strong>within D+5</strong> after this photo delivery so our editors can process your photos right away. Your edit quota:{' '}
                    <strong className="text-[#1458BA]">{editQuota} photos</strong>.
                  </p>
                </div>

                <div className="flex flex-wrap items-center justify-center lg:justify-end gap-2.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      void syncPortalActionToServer('start_selection');
                      onStartPhotoSelection(client.id);
                      setIsPickingPhotos(true);
                    }}
                    className="py-3 px-5 text-xs font-extrabold text-[#FFFFFF] bg-gradient-to-r from-[#1C73E8] via-[#4BA3F7] to-[#1C73E8] hover:opacity-95 rounded-2xl transition-all shadow-lg active:scale-95 flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <span>Choose Photos to Edit</span>
                    <ChevronRight className="w-4 h-4" />
                  </button>

                  <a
                    href={
                      client.drive_jpg_folder_url ||
                      client.drive_folder_url ||
                      'https://drive.google.com'
                    }
                    target="_blank"
                    rel="noreferrer"
                    className="py-3 px-4 text-xs font-bold text-emerald-600 bg-emerald-50 hover:bg-emerald-50 border border-emerald-200 rounded-2xl transition-colors flex items-center justify-center gap-2"
                    title="Download all raw photos (JPG) from Google Drive"
                  >
                    <Download className="w-4 h-4 text-emerald-600" />
                    <span>Download All</span>
                  </a>

                  <a
                    href={client.drive_folder_url || 'https://drive.google.com'}
                    target="_blank"
                    rel="noreferrer"
                    className="py-3 px-4 text-xs font-semibold text-[#0E2440] bg-[#F4F9FF] hover:bg-[#EAF4FF] border border-[#CFE3FA] hover:border-[#1C73E8]/50 rounded-2xl transition-colors flex items-center justify-center gap-2"
                    title="Open your Google Drive folder in a new tab"
                  >
                    <ExternalLink className="w-4 h-4 text-[#1458BA]" />
                    <span>Open Drive Link</span>
                  </a>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* STAGE 4: "04 Photo Selection" */}
        {currentStep === 4 && (
          <div className="space-y-6 animate-in fade-in duration-200">
            {!isPickingPhotos ? (
              <div className="space-y-6">
                <div className="p-6 bg-white/84 backdrop-blur-xl border border-[#1C73E8]/40 rounded-3xl space-y-4 shadow-xl">
                  <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-5">
                    <div className="space-y-1.5 text-center lg:text-left">
                      <span className="inline-flex items-center gap-1.5 px-3 py-1 bg-[#1C73E8]/15 text-[#1458BA] text-xs font-bold rounded-full border border-[#1C73E8]/30">
                        <Sparkles className="w-3.5 h-3.5 text-[#1458BA]" />
                        <span>04 Photo Gallery & Selection Open</span>
                      </span>
                      <h2 className="text-xl font-bold text-[#0E2440]">
                        Your Graduation Session Photos Have Been Uploaded!
                      </h2>
                      <p className="text-sm font-medium text-[#1458BA] leading-relaxed max-w-xl">
                        Please check Google Drive to see all photos in full quality.
                      </p>
                      <p className="text-xs text-[#435E7E] leading-relaxed max-w-xl">
                        Please choose your photos for editing <strong>within D+5</strong> after this photo delivery. Your package edit quota is{' '}
                        <strong className="text-[#1458BA]">{editQuota} photos</strong>.
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center justify-center lg:justify-end gap-2.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => setIsPickingPhotos(true)}
                        className="py-3 px-5 text-xs font-extrabold text-[#FFFFFF] bg-gradient-to-r from-[#1C73E8] via-[#4BA3F7] to-[#1C73E8] hover:opacity-95 rounded-2xl transition-all shadow-lg active:scale-95 flex items-center justify-center gap-2 cursor-pointer"
                      >
                        <span>Choose Photos to Edit</span>
                        <ChevronRight className="w-4 h-4" />
                      </button>

                      <a
                        href={
                          client.drive_jpg_folder_url ||
                          client.drive_folder_url ||
                          'https://drive.google.com'
                        }
                        target="_blank"
                        rel="noreferrer"
                        className="py-3 px-4 text-xs font-bold text-emerald-600 bg-emerald-50 hover:bg-emerald-50 border border-emerald-200 rounded-2xl transition-colors flex items-center justify-center gap-2"
                      >
                        <Download className="w-4 h-4 text-emerald-600" />
                        <span>Download All</span>
                      </a>

                      <a
                        href={client.drive_folder_url || 'https://drive.google.com'}
                        target="_blank"
                        rel="noreferrer"
                        className="py-3 px-4 text-xs font-semibold text-[#0E2440] bg-[#F4F9FF] hover:bg-[#EAF4FF] border border-[#CFE3FA] hover:border-[#1C73E8]/50 rounded-2xl transition-colors flex items-center justify-center gap-2"
                      >
                        <ExternalLink className="w-4 h-4 text-[#1458BA]" />
                        <span>Open Drive Link</span>
                      </a>
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <div className="space-y-6">
                <div className="p-6 bg-white/84 backdrop-blur-xl border border-[#CFE3FA] rounded-3xl space-y-2">
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 bg-[#1C73E8]/15 text-[#1458BA] text-xs font-bold rounded-full border border-[#1C73E8]/30">
                      <Check className="w-3.5 h-3.5 text-[#1458BA]" />
                      <span>04 Photo Selection</span>
                    </span>
                    <span className="text-xs font-mono text-[#435E7E]">
                      Package Maximum: {client.package_name} ({editQuota} Photos)
                    </span>
                  </div>
                  <h2 className="text-xl font-bold text-[#0E2440]">
                    Choose Your Best Photos to Be Edited
                  </h2>
                  <p className="text-xs text-[#435E7E]">
                    Click a photo to select or deselect it. The maximum number of edited photos follows your package ({editQuota} photos). When finished, click <strong>Submit Edit List</strong>.
                  </p>
                  <div className="text-[11px] font-mono text-[#1458BA]">
                    {isLoadingDriveGallery
                      ? 'Loading photo list from the JPG folder...'
                      : isUsingLiveDriveGallery
                      ? `Gallery active · ${drivePhotos.length} photo files available in the JPG folder`
                      : 'No photos in the Google Drive JPG folder yet'}
                  </div>
                </div>

                {/* Filter & Search Bar for Large Galleries (500+ Photos) */}
                {samplePhotoGallery.length > 0 && (
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 bg-white/84 backdrop-blur-xl border border-[#CFE3FA] rounded-2xl p-3 text-xs shadow-sm">
                    <div className="relative flex-1">
                      <Search className="w-3.5 h-3.5 text-[#547294] absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={photoSearchQuery}
                        onChange={e => {
                          setPhotoSearchQuery(e.target.value);
                          setVisiblePhotoCount(GALLERY_PAGE_SIZE);
                        }}
                        placeholder="Cari kode foto (mis. DSC00204)..."
                        className="w-full min-h-[38px] pl-9 pr-3 py-1.5 rounded-xl bg-[#F4F9FF] border border-[#CFE3FA] text-[#0E2440] placeholder:text-[#6C86A6] focus:border-[#1C73E8] focus:bg-white outline-none transition-colors"
                      />
                    </div>
                    <div className="flex items-center justify-between sm:justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setShowOnlySelected(prev => !prev);
                          setVisiblePhotoCount(GALLERY_PAGE_SIZE);
                        }}
                        className={`min-h-[38px] px-3.5 rounded-xl font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                          showOnlySelected
                            ? 'bg-[#1C73E8] text-white border-[#1C73E8] shadow-sm'
                            : 'bg-[#EAF4FF] text-[#1458BA] border-[#CFE3FA] hover:bg-[#D9ECFF]'
                        }`}
                      >
                        Dipilih ({selectedPhotos.length})
                      </button>
                      <span className="text-[11px] font-mono text-[#547294] whitespace-nowrap">
                        {visiblePhotoGallery.length}/{filteredPhotoGallery.length} foto
                      </span>
                    </div>
                  </div>
                )}

                {/* Selectable Photos Grid (40 per wave for smooth mobile performance) */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pb-4">
                  {samplePhotoGallery.length === 0 && galleryEmptyState}
                  {samplePhotoGallery.length > 0 && visiblePhotoGallery.length === 0 && (
                    <div className="col-span-2 sm:col-span-4 py-10 text-center text-xs text-[#547294] bg-white/80 backdrop-blur-xl border border-[#CFE3FA] rounded-2xl">
                      Tidak ada foto yang cocok dengan pencarian/filter saat ini.
                    </div>
                  )}
                  {visiblePhotoGallery.map(photo => {
                    const isSelected = selectedPhotos.includes(photo.id);
                    const isLimitReached = !isSelected && selectedPhotos.length >= editQuota;

                    return (
                      <div
                        key={photo.id}
                        onClick={() => handleToggleSelectPhoto(photo.id)}
                        className={`group relative aspect-[4/5] rounded-2xl overflow-hidden bg-white/84 backdrop-blur-xl border-2 transition-all shadow-lg ${
                          isSelected
                            ? 'border-[#1C73E8] ring-2 ring-[#1C73E8]/50 scale-[1.02] cursor-pointer'
                            : isLimitReached
                            ? 'border-[#CFE3FA] opacity-45 cursor-not-allowed'
                            : 'border-[#CFE3FA] hover:border-[#1C73E8]/40 cursor-pointer'
                        }`}
                      >
                        <img
                          src={photo.src || undefined}
                          alt={photo.title}
                          referrerPolicy="no-referrer"
                          loading="lazy"
                          decoding="async"
                          className="w-full h-full object-cover"
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-[#0E2440]/80 via-transparent to-transparent opacity-80" />

                        <button
                          type="button"
                          onClick={e => {
                            e.stopPropagation();
                            setLightboxImage(photo.fullSrc || photo.src);
                          }}
                          aria-label={`Perbesar foto ${photo.id}`}
                          title="Perbesar foto (HD)"
                          className="absolute top-3 left-3 w-7 h-7 rounded-full bg-[#0E2440]/60 hover:bg-[#0E2440]/85 border border-white/30 text-white flex items-center justify-center transition-colors cursor-pointer"
                        >
                          <Maximize2 className="w-3.5 h-3.5" />
                        </button>

                        <div className="absolute top-3 right-3">
                          <div
                            className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-extrabold transition-all shadow-md ${
                              isSelected
                                ? 'bg-[#1C73E8] text-[#FFFFFF] scale-110'
                                : 'bg-[#0E2440]/35 border border-white/50 text-transparent'
                            }`}
                          >
                            ✓
                          </div>
                        </div>

                        <div className="absolute bottom-3 left-3 right-3 text-xs">
                          <span className="font-mono text-[10px] text-[#BEE0FF] block">{photo.id}</span>
                          <span className="font-medium text-white truncate block">{photo.title}</span>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Load More Bar for 500+ Photo Galleries */}
                <div className="pb-24 flex flex-col items-center gap-2">
                  {filteredPhotoGallery.length > visiblePhotoCount && (
                    <>
                      <button
                        type="button"
                        onClick={() => setVisiblePhotoCount(prev => prev + GALLERY_PAGE_SIZE)}
                        className="min-h-[44px] px-6 rounded-full text-xs font-bold text-[#1458BA] bg-white/90 hover:bg-[#EAF4FF] border border-[#1C73E8]/40 shadow-md transition-colors cursor-pointer"
                      >
                        Muat {Math.min(GALLERY_PAGE_SIZE, filteredPhotoGallery.length - visiblePhotoCount)} Foto Berikutnya (Tersisa {filteredPhotoGallery.length - visiblePhotoCount} foto)
                      </button>
                      <span className="text-[11px] text-[#547294] font-mono">
                        Menampilkan {visiblePhotoGallery.length} dari {filteredPhotoGallery.length} foto · Thumbnail ringan aktif
                      </span>
                    </>
                  )}
                </div>

                {/* Fixed Bottom Selection Counter & Submit Bar */}
                <div className="fixed bottom-0 left-0 right-0 z-40 bg-[#F4F9FF]/95 backdrop-blur-md border-t border-[#CFE3FA] p-4 shadow-2xl">
                  <div className="max-w-4xl mx-auto flex items-center justify-between gap-4">
                    <div className="space-y-0.5">
                      <div className="text-xs text-[#435E7E]">Total Photos Selected:</div>
                      <div className="text-base sm:text-lg font-extrabold font-mono text-[#0E2440]">
                        <span
                          className={
                            selectedPhotos.length === editQuota ? 'text-emerald-600' : 'text-[#1458BA]'
                          }
                        >
                          {selectedPhotos.length}
                        </span>{' '}
                        / {editQuota} Photos
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={handleSubmitPhotoList}
                      disabled={selectedPhotos.length === 0}
                      className="py-3 px-6 text-xs sm:text-sm font-bold text-[#FFFFFF] bg-gradient-to-r from-[#1C73E8] to-[#4BA3F7] hover:opacity-95 rounded-xl transition-all shadow-md active:scale-95 disabled:opacity-40 flex items-center gap-2"
                    >
                      <Send className="w-4 h-4" />
                      <span>Submit Edit List</span>
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* STAGE 5: "05 Editing Process" */}
        {currentStep === 5 && (
          <div className="space-y-6 animate-in fade-in duration-200">
            <div className="bg-white/84 backdrop-blur-xl border border-[#CFE3FA] rounded-3xl p-8 sm:p-12 text-center space-y-6 shadow-2xl relative overflow-hidden">
              <div className="w-16 h-16 rounded-full bg-amber-50 border border-amber-300 flex items-center justify-center text-amber-600 mx-auto shadow-lg">
                <Clock className="w-8 h-8" />
              </div>

              <div className="space-y-2 max-w-lg mx-auto">
                <span className="inline-flex items-center gap-1.5 px-3 py-1 bg-amber-50 text-amber-600 text-xs font-bold rounded-full border border-amber-200">
                  <Clock className="w-3.5 h-3.5 text-amber-600" />
                  <span>05 Editing Process</span>
                </span>
                <h1 className="text-2xl sm:text-3xl font-extrabold text-[#0E2440] tracking-tight font-['Plus_Jakarta_Sans']">
                  Your Photos Are Being Edited
                </h1>
                <p className="text-base font-bold text-[#1458BA]">
                  Editing takes up to D+10 (finished by {editingMaxDateLabel} · D-{editingDaysRemaining} days left), thank you for your patience.
                </p>
                <p className="text-xs text-[#435E7E] leading-relaxed">
                  The Analogi Pict editing team is color grading, retouching, and finishing{' '}
                  <strong>{(client.selected_photo_ids || []).length || client.edit_quota} photos</strong> of your selected photos.
                </p>
              </div>

              <div className="p-6 bg-[#F4F9FF] border border-[#CFE3FA] rounded-2xl max-w-md mx-auto space-y-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#435E7E]">Editing SLA:</span>
                  <span className="font-mono text-[#0E2440] font-bold">Maximum D+10</span>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#435E7E]">Countdown:</span>
                  <span className="font-mono text-amber-600 font-extrabold text-sm">
                    H-{editingDaysRemaining}
                  </span>
                </div>
                <div className="w-full bg-[#EAF4FF] h-2 rounded-full overflow-hidden">
                  <div
                    className="bg-gradient-to-r from-[#1C73E8] to-amber-400 h-full transition-all"
                    style={{ width: `${Math.max(10, ((10 - editingDaysRemaining) / 10) * 100)}%` }}
                  />
                </div>
                <span className="text-[11px] text-[#6C86A6] block text-center font-mono">
                  Finished By: {editingMaxDateLabel}
                </span>
              </div>

              {(client.drive_folder_url || client.drive_jpg_folder_url) && (
                <div className="max-w-md mx-auto space-y-2.5">
                  <a
                    href={client.drive_folder_url || client.drive_jpg_folder_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-[#1C73E8] hover:bg-[#F9CAD8] text-[#1458BA] text-sm font-extrabold transition-colors"
                  >
                    <ExternalLink className="w-4 h-4" />
                    <span>Open Your Google Drive Folder</span>
                  </a>

                  {(client.drive_jpg_folder_url || client.drive_announcement_folder_url) && (
                    <div className="flex flex-wrap items-center justify-center gap-2">
                      {client.drive_jpg_folder_url && (
                        <a
                          href={client.drive_jpg_folder_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-3 py-1.5 rounded-lg bg-[#F4F9FF] hover:bg-[#EAF4FF] border border-[#CFE3FA] text-xs font-semibold text-[#1458BA] inline-flex items-center gap-1.5"
                        >
                          <ExternalLink className="w-3.5 h-3.5 text-[#1458BA]" />
                          <span>JPG Folder</span>
                        </a>
                      )}
                      {client.drive_announcement_folder_url && (
                        <a
                          href={client.drive_announcement_folder_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-3 py-1.5 rounded-lg bg-[#F4F9FF] hover:bg-[#EAF4FF] border border-[#CFE3FA] text-xs font-semibold text-emerald-600 inline-flex items-center gap-1.5"
                        >
                          <ExternalLink className="w-3.5 h-3.5 text-emerald-600" />
                          <span>Read Announcement</span>
                        </a>
                      )}
                    </div>
                  )}

                  <p className="text-[11px] text-[#435E7E] leading-relaxed">
                    Your main folder contains the subfolders <strong>JPG</strong>, <strong>Edited Files</strong>, and <strong>Announcement</strong>. While waiting for your edits, you can still view all raw photos and read the information in the Announcement folder.
                  </p>
                </div>
              )}
            </div>
          </div>
        )}

        {/* STAGE 6: "06 Final Delivery" */}
        {currentStep === 6 && (
          <div className="space-y-6 animate-in fade-in duration-200">
            <div className="bg-white/84 backdrop-blur-xl border border-[#1C73E8]/50 rounded-3xl p-8 sm:p-12 text-center space-y-6 shadow-2xl relative overflow-hidden">
              <div className="w-16 h-16 rounded-full bg-[#1C73E8]/20 border border-[#1C73E8]/40 flex items-center justify-center text-[#1458BA] mx-auto shadow-lg">
                <Sparkles className="w-8 h-8" />
              </div>

              <div className="space-y-3 max-w-xl mx-auto">
                <span className="inline-flex items-center gap-1.5 px-3 py-1 bg-[#1C73E8]/15 text-[#1458BA] text-xs font-bold rounded-full border border-[#1C73E8]/30">
                  <CheckCircle2 className="w-3.5 h-3.5 text-[#1458BA]" />
                  <span>06 Final Delivery</span>
                </span>
                <h1 className="text-2xl sm:text-3xl font-extrabold text-[#0E2440] tracking-tight font-['Plus_Jakarta_Sans']">
                  Your Edited Photos Are Ready!
                </h1>
                <p className="text-sm font-semibold text-[#0E2440] leading-relaxed">
                  All photos in the folder <strong>JPG</strong> and <strong>Edited Files</strong> are available in your personal Google Drive.
                </p>
                <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-xl text-xs font-semibold text-amber-600 max-w-lg mx-auto flex items-center justify-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>
                    Please download & back up your files right away — access will close automatically in{' '}
                    <strong className="font-mono">{finalAccessDaysRemaining} days</strong> (7-day limit) and move on to the Review stage.
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-xl mx-auto pt-2">
                <a
                  href={client.drive_folder_url || 'https://drive.google.com'}
                  target="_blank"
                  rel="noreferrer"
                  className="py-3.5 px-5 bg-gradient-to-r from-[#1C73E8] to-[#4BA3F7] text-[#FFFFFF] font-bold text-xs rounded-xl shadow-lg hover:opacity-95 transition-all flex items-center justify-center gap-2"
                >
                  <Download className="w-4 h-4" />
                  <span>Download All (JPG & Edited Files)</span>
                </a>

                <button
                  type="button"
                  onClick={() => {
                    void syncPortalActionToServer('complete_final');
                    onCompleteFinalAccess(client.id);
                  }}
                  className="py-3.5 px-5 bg-emerald-500 hover:bg-emerald-400 text-[#FFFFFF] font-bold text-xs rounded-xl shadow-lg transition-all flex items-center justify-center gap-2 cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Downloaded → Leave a Review</span>
                </button>
              </div>

              <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                {client.drive_jpg_folder_url && (
                  <a
                    href={client.drive_jpg_folder_url}
                    target="_blank"
                    rel="noreferrer"
                    className="py-2.5 px-3.5 bg-[#F4F9FF] hover:bg-[#DCEEFF] border border-[#CFE3FA] text-[#0E2440] font-semibold text-xs rounded-xl transition-colors inline-flex items-center gap-1.5"
                  >
                    <ExternalLink className="w-3.5 h-3.5 text-[#1458BA]" />
                    <span>Subfolder JPG</span>
                  </a>
                )}

                {client.drive_edited_folder_url && (
                  <a
                    href={client.drive_edited_folder_url}
                    target="_blank"
                    rel="noreferrer"
                    className="py-2.5 px-3.5 bg-[#F4F9FF] hover:bg-[#DCEEFF] border border-[#CFE3FA] text-[#0E2440] font-semibold text-xs rounded-xl transition-colors inline-flex items-center gap-1.5"
                  >
                    <ExternalLink className="w-3.5 h-3.5 text-[#1458BA]" />
                    <span>Subfolder Edited Files</span>
                  </a>
                )}

                {client.drive_announcement_folder_url && (
                  <a
                    href={client.drive_announcement_folder_url}
                    target="_blank"
                    rel="noreferrer"
                    className="py-2.5 px-3.5 bg-[#F4F9FF] hover:bg-[#DCEEFF] border border-[#CFE3FA] text-[#0E2440] font-semibold text-xs rounded-xl transition-colors inline-flex items-center gap-1.5"
                  >
                    <ExternalLink className="w-3.5 h-3.5 text-[#1458BA]" />
                    <span>Announcement</span>
                  </a>
                )}

                <a
                  href={client.drive_folder_url || 'https://drive.google.com'}
                  target="_blank"
                  rel="noreferrer"
                  className="py-2.5 px-4 bg-[#F4F9FF] hover:bg-[#DCEEFF] border border-[#CFE3FA] text-[#1458BA] font-semibold text-xs rounded-xl transition-colors inline-flex items-center gap-2"
                >
                  <ExternalLink className="w-3.5 h-3.5 text-[#1458BA]" />
                  <span>Open Google Drive Link</span>
                </a>

                <a
                  href={buildWhatsAppLink(
                    adminWaNumber,
                    `Hello Analogi Pict Admin, I am ${client.client_name} (${client.order_id}) received the final delivery link and would like to confirm.`
                  )}
                  target="_blank"
                  rel="noreferrer"
                  className="py-2.5 px-4 bg-[#F4F9FF] hover:bg-[#DCEEFF] border border-[#CFE3FA] text-[#0E2440] font-semibold text-xs rounded-xl transition-colors inline-flex items-center gap-2"
                >
                  <Phone className="w-3.5 h-3.5 text-[#1458BA]" />
                  <span>Contact Analogi Pict Admin</span>
                </a>
              </div>
            </div>
          </div>
        )}

        {/* STAGE 7: "07 Finished" */}
        {currentStep === 7 && (
          <div className="space-y-6 animate-in fade-in duration-200">
            <div className="bg-white/84 backdrop-blur-xl border border-[#CFE3FA] rounded-3xl p-8 sm:p-12 text-center space-y-6 shadow-2xl relative overflow-hidden">
              <div className="w-16 h-16 rounded-full bg-emerald-50 border border-emerald-300 flex items-center justify-center text-emerald-600 mx-auto shadow-lg">
                <CheckCircle2 className="w-8 h-8" />
              </div>

              <div className="space-y-2 max-w-lg mx-auto">
                <span className="inline-flex items-center gap-1.5 px-3 py-1 bg-emerald-50 text-emerald-600 text-xs font-bold rounded-full border border-emerald-200">
                  <Sparkles className="w-3.5 h-3.5 text-emerald-600" />
                  <span>07 Finished</span>
                </span>
                <h1 className="text-2xl sm:text-3xl font-extrabold text-[#0E2440] tracking-tight font-['Plus_Jakarta_Sans']">
                  Thank you for choosing Analogi Pict!
                </h1>
                <p className="text-xs text-[#435E7E] leading-relaxed">
                  It was an honor to capture your graduation moment. #YouDidItLetsFrameIt
                </p>
              </div>

              <div className="p-6 sm:p-8 bg-[#F4F9FF] border border-[#CFE3FA] rounded-2xl max-w-md mx-auto space-y-5 text-left">
                <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#CFE3FA]/70">
                  <div>
                    <span className="text-xs font-bold text-[#0E2440] block">
                      Rate Our Service & Photographer
                    </span>
                    <span className="text-[11px] text-[#435E7E]">
                      Optional — only if you'd like
                    </span>
                  </div>
                  <span className="px-2.5 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider bg-[#EAF4FF] text-[#1458BA] border border-[#1C73E8]/35 shrink-0">
                    Optional
                  </span>
                </div>

                {client.photographer?.trim() && client.photographer !== 'Unassigned' && (
                  <div className="px-3 py-2 bg-white/84 backdrop-blur-xl border border-[#CFE3FA] rounded-xl flex items-center justify-between text-[11px]">
                    <span className="text-[#435E7E]">Your photographer:</span>
                    <span className="font-bold text-[#1458BA] flex items-center gap-1.5">
                      <Camera className="w-3.5 h-3.5 text-[#1458BA]" />
                      <span>{client.photographer}</span>
                    </span>
                  </div>
                )}

                {reviewSkipped ? (
                  <div className="p-4 bg-white/84 backdrop-blur-xl border border-[#CFE3FA] rounded-xl text-center space-y-2.5">
                    <p className="text-xs text-[#0E2440] font-medium">
                      You chose to skip the rating. Thank you for trusting Analogi Pict with your graduation moment!
                    </p>
                    <button
                      type="button"
                      onClick={() => setReviewSkipped(false)}
                      className="text-[11px] font-semibold text-[#1458BA] hover:underline cursor-pointer"
                    >
                      Would you like to leave a rating now?
                    </button>
                  </div>
                ) : (
                  <>
                    <div className="space-y-2 text-center">
                      <span className="text-xs font-semibold text-[#435E7E] block">
                        Choose Stars (1 - 5 · Optional):
                      </span>
                      <div className="flex items-center justify-center gap-2">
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
                                className={`w-7 h-7 transition-colors ${
                                  isFilled ? 'fill-[#1C73E8] text-[#1458BA]' : 'text-[#C7B1BB]'
                                }`}
                              />
                            </button>
                          );
                        })}
                      </div>
                      <span className="text-[11px] font-mono font-bold text-[#1458BA] block min-h-[16px]">
                        {rating === 0 && 'No stars selected (Optional)'}
                        {rating === 5 && '★★★★★ Excellent'}
                        {rating === 4 && '★★★★☆ Very Good'}
                        {rating === 3 && '★★★☆☆ Good'}
                        {rating === 2 && '★★☆☆☆ Fair'}
                        {rating === 1 && '★☆☆☆☆ Needs Improvement'}
                      </span>
                      <p className="text-[10px] text-[#6C86A6] leading-relaxed">
                        Your rating goes into the Analogi Pict service summary & photographer performance review.
                      </p>
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-[#435E7E] font-semibold text-xs uppercase tracking-wider block">
                        Comments, Feedback & Suggestions (Optional):
                      </label>
                      <textarea
                        rows={3}
                        disabled={reviewSubmitted}
                        placeholder="Write your feedback, suggestions, or impressions of the Analogi Pict service..."
                        value={feedbackComment}
                        onChange={e => setFeedbackComment(e.target.value)}
                        className="w-full p-3 bg-white/84 backdrop-blur-xl border border-[#CFE3FA] rounded-xl text-xs text-[#0E2440] focus:outline-none focus:border-[#1C73E8] transition-colors disabled:opacity-75"
                      />
                    </div>

                    {reviewSubmitted ? (
                      <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-600 text-xs font-semibold text-center rounded-xl">
                        ✓ Thank you! Your review has been saved to the Analogi Pict service summary
                        {client.photographer?.trim() && client.photographer !== 'Unassigned'
                          ? ` & photographer performance ${client.photographer}.`
                          : '.'}
                      </div>
                    ) : (
                      <div className="space-y-2">
                        <button
                          type="button"
                          onClick={handleSaveReview}
                          disabled={rating === 0 && !feedbackComment.trim()}
                          className="w-full py-3 px-4 text-xs font-bold text-[#FFFFFF] bg-gradient-to-r from-[#1C73E8] to-[#4BA3F7] hover:opacity-95 rounded-xl transition-all shadow-md active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center gap-2 cursor-pointer"
                        >
                          <Send className="w-3.5 h-3.5" />
                          <span>Submit Rating & Feedback</span>
                        </button>

                        <button
                          type="button"
                          onClick={handleSkipReview}
                          className="w-full py-2.5 px-4 text-xs font-semibold text-[#435E7E] hover:text-[#0E2440] bg-white/84 backdrop-blur-xl hover:bg-[#EAF4FF] border border-[#CFE3FA] rounded-xl transition-colors cursor-pointer"
                        >
                          Skip (No Rating Needed)
                        </button>
                      </div>
                    )}
                  </>
                )}
              </div>
            </div>
          </div>
        )}

        {/* CLIENT HELP CENTER (FAQ) */}
        <ClientHelpCenter clientName={client.client_name} orderId={client.order_id} />
      </div>

      {/* Status Toast */}
      {sendStatus && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed bottom-20 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-xl text-xs font-semibold shadow-2xl border max-w-[90vw] text-center ${
            sendStatus === 'sent'
              ? 'bg-emerald-50 text-emerald-600 border-emerald-200'
              : sendStatus === 'queued'
              ? 'bg-red-50 text-red-700 border-red-200'
              : 'bg-white/84 backdrop-blur-xl/95 text-[#1458BA] border-[#1C73E8]/40'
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

      {/* Lightbox Modal */}
      {lightboxImage && (
        <div
          className="fixed inset-0 z-50 bg-[#3A2631]/45 backdrop-blur-md flex items-center justify-center p-4 cursor-pointer"
          onClick={() => setLightboxImage(null)}
        >
          <button
            onClick={() => setLightboxImage(null)}
            className="absolute top-5 right-5 p-2 rounded-full bg-white/10 text-white hover:bg-white/20 transition-colors"
          >
            <X className="w-6 h-6" />
          </button>
          <img
            src={lightboxImage}
            alt="Preview Fullscreen"
            referrerPolicy="no-referrer"
            className="max-w-4xl max-h-[85vh] object-contain rounded-xl shadow-2xl"
          />
        </div>
      )}
    </div>
  );
};
