import { setAdminWhatsapp } from '../utils/adminContact';
import { findOrphanTransactions, isTransactionOfClient } from '../utils/transactions';
import { useState, useEffect, useRef, useCallback } from 'react';
import {
  ClientBooking,
  ClientSessionItem,
  BookingRequest,
  Transaction,
  AddOnItem,
  ActivityLogItem,
  AuditEventType,
  PackagePlan,
  SystemNotification,
  ClientChangeRequest,
  ClientChangeRequestProposal,
  ClientEmailStage,
  EmailNotificationLog,
  PaymentStatus,
  MessageTemplates,
  DriveConfigSettings,
  FgWorkflowState,
  FreelancePayoutItem,
  PhotographerProfile,
  PhotographerProfiles
} from '../types';
import { promoteExtraTimeToPackages } from '../utils/sessions';
import {
  buildPhotoListSig,
  deleteClientCalendarEvents,
  isRawTaskActive,
  mergeWorkflow,
  runFgAutomation,
  todayForAutomation
} from '../services/fgAutomation';
import { DEFAULT_FG_H1_TEMPLATE, diffDaysIso } from '../utils/fgMessages';
import {
  INITIAL_CLIENTS,
  SAMPLE_25_CLIENTS,
  INITIAL_REQUESTS,
  INITIAL_TRANSACTIONS,
  INITIAL_NOTIFICATIONS,
  INITIAL_ACTIVITY_LOGS,
  INITIAL_PACKAGES,
  INITIAL_ADDONS,
  SAMPLE_PHOTOGRAPHERS
} from '../services/mockData';
import {
  generateBookingId,
  generateRandomPin,
  getAuditStatusLabel,
  shouldAutoStartPhotoSession
} from '../utils/formatters';
import {
  initDriveAuth,
  googleDriveSignIn,
  googleDriveSignOut,
  getDriveAccessToken,
  uploadInvoicePdfToDriveFolder,
  createStructuredClientDriveFolders,
  ensureMultiSessionDriveSubfolders,
  moveClientDriveFolderToDatePath,
  isPlaceholderDriveFolder,
  lockClientGallerySubfoldersToViewer,
  buildClientDrivePathParts,
  DEFAULT_MAIN_DRIVE_URL,
  DEFAULT_ANNOUNCEMENT_TEMPLATE_URL
} from '../services/googleDriveAuth';
import {
  buildInvoiceFileName,
  buildInvoiceNumber,
  generateInvoicePdfBlob
} from '../utils/invoiceGenerator';
import { supabase } from '../lib/supabase';
import {
  createEmptyKnownIds,
  deleteProcessedQueueDocs,
  getFgBoardHashFromServer,
  isSupabaseAdminUser,
  loadInitialSupabaseState,
  sanitizeForDb,
  subscribeAdminLiveQueues,
  syncSnapshotToSupabase,
  type FgFieldUpdateDoc,
  type KnownSupabaseIds,
  type PortalSubmissionDoc
} from '../services/supabaseSync';

import { BRAND, BANK_LINE } from '../config/brand';

const STORAGE_KEYS = {
  CLIENTS: 'bestari_clients_v1',
  SAMPLE_25_SEEDED: 'bestari_sample25_seeded_v1',
  REQUESTS: 'bestari_requests_v1',
  TRANSACTIONS: 'bestari_transactions_v1',
  PACKAGES: 'bestari_packages_v1',
  ADDONS: 'bestari_addons_v1',
  LOGS: 'bestari_logs_v2',
  NOTIFICATIONS: 'bestari_notifications_v1',
  SELECTED_YEAR: 'bestari_selected_year_v1',
  PHOTOGRAPHERS: 'bestari_photographers_v1',
  PHOTOGRAPHER_PROFILES: 'bestari_photographer_profiles_v1',
  GCAL_PENDING_DELETES: 'bestari_gcal_pending_deletes_v1',
  MESSAGE_TEMPLATES: 'bestari_message_templates_v1',
  DRIVE_CONFIG: 'bestari_drive_config_v1'
};

export const PAYMENT_PROOF_METHOD = 'Transfer receipt (Client Portal)';

function parsePaymentProofComment(comment?: string): {
  proof_id?: string;
  ai_status: 'ok' | 'flag' | 'unchecked';
  ai_notes?: string;
  ai_amount?: number | null;
  amount_due?: number;
} {
  try {
    const parsed = comment ? JSON.parse(comment) : {};
    const status = parsed.ai_status === 'ok' || parsed.ai_status === 'flag' ? parsed.ai_status : 'unchecked';
    return {
      proof_id: typeof parsed.proof_id === 'string' ? parsed.proof_id : undefined,
      ai_status: status,
      ai_notes: typeof parsed.ai_notes === 'string' ? parsed.ai_notes : undefined,
      ai_amount: typeof parsed.ai_amount === 'number' ? parsed.ai_amount : null,
      amount_due: typeof parsed.amount_due === 'number' ? parsed.amount_due : undefined
    };
  } catch {
    return { ai_status: 'unchecked' };
  }
}

/** Tahun (YYYY) dari tanggal foto "YYYY-MM-DD"; null bila kosong atau tidak masuk akal. */
function yearFromPhotoDate(photoDate?: string): number | null {
  if (!photoDate) return null;
  const y = Number(String(photoDate).slice(0, 4));
  return Number.isInteger(y) && y >= 2000 && y <= 2100 ? y : null;
}

export const DEFAULT_DRIVE_CONFIG: DriveConfigSettings = {
  main_drive_url: DEFAULT_MAIN_DRIVE_URL,
  announcement_template_url: DEFAULT_ANNOUNCEMENT_TEMPLATE_URL
};

export const DEFAULT_PHOTOGRAPHERS: string[] = [...SAMPLE_PHOTOGRAPHERS];

export const DEFAULT_MESSAGE_TEMPLATES: MessageTemplates = {
  dp_followup:
    `Halo {client_name}, terima kasih sudah mengisi form booking Analogi Pict untuk paket {package_name} di {campus}.\n\nUntuk mengamankan slot sesi fotomu, silakan bayar DP Rp 100.000 ke:\n${BANK_LINE}.\n\nSetelah transfer, kirim bukti pembayarannya di sini ya. Terima kasih! #YouDidItLetsFrameIt`,
  booking_confirmed_copy: [
    '✨ *BOOKING DIKONFIRMASI!*',
    '',
    'Halo {client_name}! 👋',
    '',
    'Terima kasih sudah booking dan membayar DP di *Analogi Pict*. Jadwal kamu sudah aman! 🎓✨',
    '',
    'Ini akses *Portal Klien* pribadimu:',
    '',
    '🔗 {portal_url}',
    '🪪 *ID Klien:* {client_id}',
    '🔐 *PIN Akses:* {pin}',
    '',
    'Lewat portal ini kamu bisa memantau jadwal, membuka galeri foto, dan memilih foto yang ingin diedit.',
    '',
    'Beberapa hal yang perlu diingat:',
    '',
    '1. Jadwal masih bisa diubah paling lambat H-7, selama slot pengganti tersedia.',
    '2. Pelunasan paling lambat H-1 sebelum sesi foto.',
    '3. Fotografer kami akan menghubungimu di H-1 untuk koordinasi sesi. Kalau belum dihubungi, kabari admin ya.',
    '',
    'Simpan baik-baik ID dan PIN portalmu, jangan dibagikan ke orang lain!',
    '',
    'Semoga sesimu lancar dan jadi pengalaman yang menyenangkan bersama Analogi Pict! 🤗'
  ].join('\n'),
  pelunasan_fg_reminder:
    `Halo {client_name}, mengingatkan sesi foto wisuda Analogi Pict kamu pada {photo_date} pukul {session_time} WIB di {photo_location}.\n\nFotografer: {photographer}.\nSisa pelunasan: {remaining_balance} ke ${BANK_LINE}. Terima kasih!`,
  fg_h1_client_reminder: DEFAULT_FG_H1_TEMPLATE
};

/** Template bahasa Inggris versi lama. Bila yang tersimpan masih persis sama (belum diubah admin),
 *  otomatis diganti versi bahasa Indonesia. Template yang sudah diedit admin dibiarkan. */
const LEGACY_EN_MESSAGE_TEMPLATES: Partial<MessageTemplates> = {
  dp_followup:
    `Hi {client_name}, thank you for filling in the Analogi Pict booking form for the {package_name} package at {campus}.\n\nTo secure your photo session slot, please pay the Rp 100.000 deposit to:\n${BANK_LINE}.\n\nAfter transferring, please send the proof of payment here. Thank you! #YouDidItLetsFrameIt`,
  booking_confirmed_copy: [
    '✨ *BOOKING CONFIRMED!*',
    '',
    'Hi {client_name}! 👋',
    '',
    'Thank you for booking and paying the deposit with *Analogi Pict*. Your slot is secured! 🎓✨',
    '',
    'Here is your personal *Client Portal* access:',
    '',
    '🔗 {portal_url}',
    '🪪 *Client ID:* {client_id}',
    '🔐 *Access PIN:* {pin}',
    '',
    'Through this portal you can track your schedule, access your photo gallery, and choose photos to be edited.',
    '',
    'A few things to keep in mind:',
    '',
    '1. The schedule can still be changed up to D-7, as long as a replacement slot is available.',
    '2. The final payment is due no later than D-1 before the photo session.',
    '3. Our photographer will contact you on D-1 to coordinate the session. If you haven\'t been contacted, please let the admin know.',
    '',
    'Please keep your portal access details safe!',
    '',
    'We hope your session goes smoothly and is a wonderful experience with Analogi Pict! 🤗'
  ].join('\n'),
  pelunasan_fg_reminder:
    `Hi {client_name}, a reminder of your Analogi Pict graduation photo session on {photo_date} at {session_time} WIB at {photo_location}.\n\nAssigned photographer: {photographer}.\nRemaining balance: {remaining_balance} to ${BANK_LINE}. Thank you!`
};


function upgradeMessageTemplates(saved?: Partial<MessageTemplates> | null): MessageTemplates {
  const merged: MessageTemplates = { ...DEFAULT_MESSAGE_TEMPLATES, ...(saved && typeof saved === 'object' ? saved : {}) };
  (Object.keys(LEGACY_EN_MESSAGE_TEMPLATES) as Array<keyof MessageTemplates>).forEach(key => {
    const oldText = LEGACY_EN_MESSAGE_TEMPLATES[key];
    const current = merged[key];
    if (typeof oldText === 'string' && typeof current === 'string' && current.trim() === oldText.trim()) {
      (merged as unknown as Record<string, string>)[key] = DEFAULT_MESSAGE_TEMPLATES[key] as string;
    }
  });
  return merged;
}

const FIELD_LABELS: Record<string, string> = {
  client_name: 'Client Name',
  phone: 'WhatsApp',
  instagram: 'Instagram',
  campus: 'Campus',
  region_id: 'Region',
  photo_location: 'Photo Location',
  photo_date: 'Photo Date',
  session_time: 'Session Time',
  photographer: 'Photographer',
  package_name: 'Package',
  edit_quota: 'Edit Quota',
  drive_folder_url: 'Link Drive',
  notes: 'Notes',
  selected_photo_ids: 'Photo Selection',
  feedback_rating: 'Star Rating',
  feedback_comment: 'Review Comment',
  feedback_skipped: 'Review Status'
};

export interface AuditLogInput {
  action: string;
  details: string;
  event_type?: AuditEventType;
  from_status?: string;
  to_status?: string;
  order_id?: string;
  client_id?: string;
  client_name?: string;
  actor?: string;
  admin_user_id?: string;
  changed_fields?: string[];
}

function safeStorageParse<T>(key: string, fallback: T): T {
  try {
    const saved = localStorage.getItem(key);
    if (!saved) return fallback;
    return JSON.parse(saved) as T;
  } catch {
    return fallback;
  }
}

export function useBestariStore(isAdminAuthenticated: boolean = false) {
  const [selectedYear, setSelectedYear] = useState<number>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.SELECTED_YEAR);
      const parsed = saved ? parseInt(saved, 10) : new Date().getFullYear();
      return Number.isFinite(parsed) ? parsed : new Date().getFullYear();
    } catch {
      return new Date().getFullYear();
    }
  });

  const activeAdmin = {
    id: 'ADM-001',
    name: 'Analogi Admin',
    role: 'Admin'
  };

  const [clients, setClients] = useState<ClientBooking[]>(() => {
    if (supabase) {
      try {
        // Bersihkan sisa data lokal/contoh lama agar tidak muncul lagi
        [STORAGE_KEYS.CLIENTS, STORAGE_KEYS.REQUESTS, STORAGE_KEYS.TRANSACTIONS, STORAGE_KEYS.LOGS, STORAGE_KEYS.NOTIFICATIONS].forEach(k => localStorage.removeItem(k));
      } catch { /* abaikan */ }
      return [];
    } // Supabase = satu-satunya sumber data (tanpa data contoh/lokal)
    const loaded = safeStorageParse<ClientBooking[]>(STORAGE_KEYS.CLIENTS, INITIAL_CLIENTS);
    let baseList = Array.isArray(loaded) ? loaded : INITIAL_CLIENTS;

    try {
      const hasSeededSample25 = localStorage.getItem(STORAGE_KEYS.SAMPLE_25_SEEDED) === 'true';
      if (!hasSeededSample25) {
        const existingIds = new Set(baseList.map(c => c.id));
        const existingOrderIds = new Set(baseList.map(c => c.order_id));
        const missingSamples = SAMPLE_25_CLIENTS.filter(
          sc => !existingIds.has(sc.id) && !existingOrderIds.has(sc.order_id)
        );
        if (missingSamples.length > 0) {
          baseList = [...baseList, ...missingSamples];
        }
        localStorage.setItem(STORAGE_KEYS.SAMPLE_25_SEEDED, 'true');
      }
    } catch {
      // Ignore storage write errors
    }

    return baseList.map((c, idx) => ({
      ...c,
      total_price: c.total_price || c.package_price || 0,
      selected_addons: Array.isArray(c.selected_addons) ? c.selected_addons : [],
      selected_photo_ids: Array.isArray(c.selected_photo_ids) ? c.selected_photo_ids : [],
      client_id_display:
        c.client_id_display ||
        c.order_id?.match(/^[A-Z]+(\d{3})/i)?.[1] ||
        String(idx + 1).padStart(3, '0'),
      portal_pin_display: c.portal_pin_display || generateRandomPin()
    }));
  });

  const clientsRef = useRef<ClientBooking[]>(clients);
  clientsRef.current = clients;

  const [requests, setRequests] = useState<BookingRequest[]>(() => {
    if (supabase) return [];
    const loaded = safeStorageParse<BookingRequest[]>(STORAGE_KEYS.REQUESTS, INITIAL_REQUESTS);
    return Array.isArray(loaded) ? loaded : INITIAL_REQUESTS;
  });

  const [transactions, setTransactions] = useState<Transaction[]>(() => {
    if (supabase) return [];
    const loaded = safeStorageParse<Transaction[]>(STORAGE_KEYS.TRANSACTIONS, INITIAL_TRANSACTIONS);
    return Array.isArray(loaded) ? loaded : INITIAL_TRANSACTIONS;
  });

  const transactionsRef = useRef<Transaction[]>(transactions);
  transactionsRef.current = transactions;

  const [packages, setPackages] = useState<PackagePlan[]>(() => {
    const loadedPkgs = safeStorageParse<PackagePlan[]>(STORAGE_KEYS.PACKAGES, INITIAL_PACKAGES);
    const loadedAddons = safeStorageParse<AddOnItem[]>(STORAGE_KEYS.ADDONS, INITIAL_ADDONS);
    return promoteExtraTimeToPackages(
      Array.isArray(loadedPkgs) ? loadedPkgs : INITIAL_PACKAGES,
      Array.isArray(loadedAddons) ? loadedAddons : INITIAL_ADDONS
    ).packages;
  });

  const [addons, setAddons] = useState<AddOnItem[]>(() => {
    const loadedPkgs = safeStorageParse<PackagePlan[]>(STORAGE_KEYS.PACKAGES, INITIAL_PACKAGES);
    const loadedAddons = safeStorageParse<AddOnItem[]>(STORAGE_KEYS.ADDONS, INITIAL_ADDONS);
    return promoteExtraTimeToPackages(
      Array.isArray(loadedPkgs) ? loadedPkgs : INITIAL_PACKAGES,
      Array.isArray(loadedAddons) ? loadedAddons : INITIAL_ADDONS
    ).addons;
  });

  const [logs, setLogs] = useState<ActivityLogItem[]>(() => {
    if (supabase) return [];
    const loaded = safeStorageParse<ActivityLogItem[]>(STORAGE_KEYS.LOGS, INITIAL_ACTIVITY_LOGS);
    if (!Array.isArray(loaded)) return INITIAL_ACTIVITY_LOGS;
    return loaded.map(item => ({
      ...item,
      admin_user_id: item.admin_user_id || 'ADM-001'
    }));
  });

  const stripSeedNotifications = useCallback((list: SystemNotification[]) => {
    const seedIds = new Set(INITIAL_NOTIFICATIONS.map(n => n.id));
    return list.filter(n => !seedIds.has(n.id));
  }, []);

  const [notifications, setNotifications] = useState<SystemNotification[]>(() => {
    if (supabase) return [];
    const loaded = safeStorageParse<SystemNotification[]>(
      STORAGE_KEYS.NOTIFICATIONS,
      []
    );
    const seedIds = new Set(INITIAL_NOTIFICATIONS.map(n => n.id));
    return Array.isArray(loaded) ? loaded.filter(n => !seedIds.has(n.id)) : [];
  });

  const [photographers, setPhotographers] = useState<string[]>(() => {
    const loaded = safeStorageParse<string[]>(
      STORAGE_KEYS.PHOTOGRAPHERS,
      DEFAULT_PHOTOGRAPHERS
    );
    return Array.isArray(loaded) && loaded.length > 0 ? loaded : DEFAULT_PHOTOGRAPHERS;
  });

  // Email, WhatsApp, & pilihan Google Calendar per fotografer (key = nama FG)
  const [photographerProfiles, setPhotographerProfiles] = useState<PhotographerProfiles>(() => {
    const loaded = safeStorageParse<PhotographerProfiles>(STORAGE_KEYS.PHOTOGRAPHER_PROFILES, {});
    return loaded && typeof loaded === 'object' && !Array.isArray(loaded) ? loaded : {};
  });

  const [messageTemplates, setMessageTemplates] = useState<MessageTemplates>(() => {
    const loaded = safeStorageParse<Partial<MessageTemplates>>(
      STORAGE_KEYS.MESSAGE_TEMPLATES,
      DEFAULT_MESSAGE_TEMPLATES
    );
    return upgradeMessageTemplates(loaded);
  });

  // Google Drive Root & Announcement Template config
  const [driveConfig, setDriveConfig] = useState<DriveConfigSettings>(() => {
    const loaded = safeStorageParse<Partial<DriveConfigSettings>>(
      STORAGE_KEYS.DRIVE_CONFIG,
      DEFAULT_DRIVE_CONFIG
    );
    return {
      main_drive_url: loaded?.main_drive_url?.trim() || DEFAULT_MAIN_DRIVE_URL,
      announcement_template_url:
        loaded?.announcement_template_url?.trim() || DEFAULT_ANNOUNCEMENT_TEMPLATE_URL
    };
  });

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.DRIVE_CONFIG, JSON.stringify(driveConfig));
  }, [driveConfig]);

  // Google Drive Auth state (access token is kept strictly in memory by googleDriveAuth)
  const [driveUser, setDriveUser] = useState<any>(null);
  const [isDriveConnected, setIsDriveConnected] = useState<boolean>(false);
  const [isConnectingDrive, setIsConnectingDrive] = useState<boolean>(false);
  const [driveAuthError, setDriveAuthError] = useState<string | null>(null);

  useEffect(() => {
    const unsubscribe = initDriveAuth(
      user => {
        setDriveUser(user);
        setIsDriveConnected(Boolean(getDriveAccessToken()));
        setDriveAuthError(null);
      },
      () => {
        setDriveUser(null);
        setIsDriveConnected(false);
      }
    );
    return () => unsubscribe();
  }, []);

  // Sync to local storage
  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.SELECTED_YEAR, selectedYear.toString());
  }, [selectedYear]);

  useEffect(() => {
    if (supabase) return;
    localStorage.setItem(STORAGE_KEYS.CLIENTS, JSON.stringify(clients));
  }, [clients]);

  useEffect(() => {
    if (supabase) return;
    localStorage.setItem(STORAGE_KEYS.REQUESTS, JSON.stringify(requests));
  }, [requests]);

  useEffect(() => {
    if (supabase) return;
    localStorage.setItem(STORAGE_KEYS.TRANSACTIONS, JSON.stringify(transactions));
  }, [transactions]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.PACKAGES, JSON.stringify(packages));
  }, [packages]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.ADDONS, JSON.stringify(addons));
  }, [addons]);

  useEffect(() => {
    if (supabase) return;
    localStorage.setItem(STORAGE_KEYS.LOGS, JSON.stringify(logs));
  }, [logs]);

  useEffect(() => {
    if (supabase) return;
    localStorage.setItem(STORAGE_KEYS.NOTIFICATIONS, JSON.stringify(notifications));
  }, [notifications]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.PHOTOGRAPHERS, JSON.stringify(photographers));
  }, [photographers]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.PHOTOGRAPHER_PROFILES, JSON.stringify(photographerProfiles));
  }, [photographerProfiles]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.MESSAGE_TEMPLATES, JSON.stringify(messageTemplates));
    setAdminWhatsapp(messageTemplates.admin_whatsapp);
  }, [messageTemplates]);

  // Phase 2 + Cloud Supabase Synchronization
  const hasHydratedFromServerRef = useRef(false);
  const [hasHydrated, setHasHydrated] = useState(false);
  const skipNextServerSyncRef = useRef(false);
  const knownSupabaseRef = useRef<KnownSupabaseIds>(createEmptyKnownIds());
  const fgBoardHashRef = useRef<string>('');
  const processedCloudReqIdsRef = useRef<Set<string>>(new Set(requests.map(r => r.id)));
  const processingQueueIdsRef = useRef<Set<string>>(new Set());

  // Status penyimpanan ke Supabase (ditampilkan di header admin)
  type SyncStatus = 'idle' | 'saving' | 'saved' | 'error' | 'local_only';
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('idle');
  const [syncError, setSyncError] = useState<string>('');
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(null);
  const [syncRetryTick, setSyncRetryTick] = useState(0);
  const syncSeqRef = useRef(0);
  const syncRetryTimerRef = useRef<number | null>(null);

  const [isCloudAdminReady, setIsCloudAdminReady] = useState<boolean>(false);
  /** Server menolak memberi kunci papan Portal FG: jadwal tidak terkirim ke Portal FG. */
  const [fgBoardKeyMissing, setFgBoardKeyMissing] = useState<boolean>(false);

  useEffect(() => {
    if (!supabase) return;
    void supabase.auth.getSession().then(({ data }) => {
      setIsCloudAdminReady(isSupabaseAdminUser(data.session?.user));
    });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      setIsCloudAdminReady(isSupabaseAdminUser(session?.user));
    });
    return () => listener.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    requests.forEach(r => processedCloudReqIdsRef.current.add(r.id));
  }, [requests]);

  const pushStateToServer = useCallback(
    async (snapshot: {
      clients: ClientBooking[];
      requests: BookingRequest[];
      transactions: Transaction[];
      packages: PackagePlan[];
      addons: AddOnItem[];
      logs: ActivityLogItem[];
      notifications: SystemNotification[];
      selectedYear: number;
      photographers: string[];
      photographerProfiles: PhotographerProfiles;
      messageTemplates: MessageTemplates;
      driveConfig: DriveConfigSettings;
    }) => {
      if (supabase) return false; // mode Supabase: /api/state (file sementara) tidak dipakai
      try {
        const res = await fetch('/api/state', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify(snapshot)
        });
        return res.ok;
      } catch {
        // Offline / transient network errors fall back gracefully to localStorage
        return false;
      }
    },
    []
  );

  const applyServerStateSnapshot = useCallback((s: any) => {
    skipNextServerSyncRef.current = true;
    if (Array.isArray(s.clients)) setClients(s.clients);
    if (Array.isArray(s.requests)) {
      s.requests.forEach((r: BookingRequest) => processedCloudReqIdsRef.current.add(r.id));
      setRequests(s.requests);
    }
    if (Array.isArray(s.transactions)) setTransactions(s.transactions);
    if (Array.isArray(s.packages) && s.packages.length > 0) {
      const normalized = promoteExtraTimeToPackages(
        s.packages,
        Array.isArray(s.addons) ? s.addons : INITIAL_ADDONS
      );
      setPackages(normalized.packages);
      setAddons(normalized.addons);
    } else if (Array.isArray(s.addons)) {
      setAddons(s.addons);
    }
    if (Array.isArray(s.logs)) setLogs(s.logs);
    if (Array.isArray(s.notifications)) setNotifications(stripSeedNotifications(s.notifications));
    if (typeof s.selectedYear === 'number') setSelectedYear(s.selectedYear);
    if (Array.isArray(s.photographers) && s.photographers.length > 0) {
      setPhotographers(s.photographers);
    }
    if (s.photographerProfiles && typeof s.photographerProfiles === 'object' && !Array.isArray(s.photographerProfiles)) {
      setPhotographerProfiles(s.photographerProfiles);
    }
    if (s.messageTemplates && typeof s.messageTemplates === 'object') {
      setMessageTemplates(upgradeMessageTemplates(s.messageTemplates));
    }
    if (s.driveConfig && typeof s.driveConfig === 'object') {
      setDriveConfig({
        main_drive_url: s.driveConfig.main_drive_url?.trim() || DEFAULT_MAIN_DRIVE_URL,
        announcement_template_url:
          s.driveConfig.announcement_template_url?.trim() || DEFAULT_ANNOUNCEMENT_TEMPLATE_URL
      });
    }
  }, []);

  const refreshFromServer = useCallback(async () => {
    if (!isAdminAuthenticated) return;
    try {
      const res = await fetch('/api/state', { credentials: 'include' });
      if (!res.ok) return;
      const data = (await res.json()) as { initialized?: boolean; state?: any };
      if (data.initialized && data.state) {
        applyServerStateSnapshot(data.state);
      }
    } catch {
      // Ignore transient offline error
    }
  }, [applyServerStateSnapshot, isAdminAuthenticated]);

  // Initial server + Cloud Supabase hydration & automatic one-time migration
  useEffect(() => {
    if (!isAdminAuthenticated) {
      hasHydratedFromServerRef.current = false;
      setHasHydrated(false);
      knownSupabaseRef.current = createEmptyKnownIds();
      return;
    }

    let cancelled = false;
    (async () => {
      let baseSnapshot = {
        clients,
        requests,
        transactions,
        packages,
        addons,
        logs,
        notifications,
        selectedYear,
        photographers,
        photographerProfiles,
        messageTemplates,
        driveConfig
      };

      try {
        const res = supabase
          ? null
          : await fetch('/api/state', { credentials: 'include' });
        if (res && res.ok && !cancelled) {
          const data = (await res.json()) as { initialized?: boolean; state?: any };
          if (data.initialized && data.state) {
            baseSnapshot = {
              clients: Array.isArray(data.state.clients) ? data.state.clients : baseSnapshot.clients,
              requests: Array.isArray(data.state.requests) ? data.state.requests : baseSnapshot.requests,
              transactions: Array.isArray(data.state.transactions)
                ? data.state.transactions
                : baseSnapshot.transactions,
              packages:
                Array.isArray(data.state.packages) && data.state.packages.length > 0
                  ? data.state.packages
                  : baseSnapshot.packages,
              addons: Array.isArray(data.state.addons) ? data.state.addons : baseSnapshot.addons,
              logs: Array.isArray(data.state.logs) ? data.state.logs : baseSnapshot.logs,
              notifications: Array.isArray(data.state.notifications)
                ? data.state.notifications
                : baseSnapshot.notifications,
              selectedYear:
                typeof data.state.selectedYear === 'number'
                  ? data.state.selectedYear
                  : baseSnapshot.selectedYear,
              photographers:
                Array.isArray(data.state.photographers) && data.state.photographers.length > 0
                  ? data.state.photographers
                  : baseSnapshot.photographers,
              photographerProfiles:
                data.state.photographerProfiles && typeof data.state.photographerProfiles === 'object'
                  ? data.state.photographerProfiles
                  : baseSnapshot.photographerProfiles,
              messageTemplates: data.state.messageTemplates
                ? upgradeMessageTemplates(data.state.messageTemplates)
                : baseSnapshot.messageTemplates,
              driveConfig: data.state.driveConfig
                ? {
                    main_drive_url:
                      data.state.driveConfig.main_drive_url?.trim() || DEFAULT_MAIN_DRIVE_URL,
                    announcement_template_url:
                      data.state.driveConfig.announcement_template_url?.trim() ||
                      DEFAULT_ANNOUNCEMENT_TEMPLATE_URL
                  }
                : baseSnapshot.driveConfig
            };
            applyServerStateSnapshot(baseSnapshot);
          } else {
            await pushStateToServer(baseSnapshot);
          }
        }
      } catch {
        // Continue cleanly with localStorage if server unreachable
      }

      if (cancelled) return;

      if (isCloudAdminReady) {
        try {
          const boardHash = await getFgBoardHashFromServer();
          if (cancelled) return;
          fgBoardHashRef.current = boardHash;
          setFgBoardKeyMissing(!boardHash);

          const { hasCloudData, partial } = await loadInitialSupabaseState(
            knownSupabaseRef.current,
            boardHash
          );
          if (cancelled) return;

          if (hasCloudData) {
            const normName = (v?: string) => (v || '').trim().toLowerCase().replace(/\s+/g, ' ');
            const normPhone = (v?: string) => {
              const d = (v || '').replace(/\D/g, '');
              return d.startsWith('62') ? `0${d.slice(2)}` : d;
            };
            const normTime = (v?: string) => (v || '').replace(/\./g, ':').replace(/\s+/g, '').toLowerCase();
            const isAlreadyInClients = (r: BookingRequest, list: ClientBooking[]) =>
              list.some(c => {
                if (c.status === 'cancelled') return false;
                if (normName(c.client_name) !== normName(r.client_name)) return false;
                if (normPhone(c.phone) && normPhone(r.phone) && normPhone(c.phone) !== normPhone(r.phone)) {
                  return false;
                }
                if ((c.photo_date || '').trim() !== (r.photo_date || '').trim()) return false;
                const reqTime = normTime(r.session_time);
                if (!reqTime) return true;
                if (normTime(c.session_time) === reqTime) return true;
                return Array.isArray(c.sessions) && c.sessions.some(s => normTime(s.session_time) === reqTime);
              });

            const rawMerged = {
              ...baseSnapshot,
              ...partial
            };
            const rejectedIds = new Set<string>(
              (() => {
                try {
                  const raw = localStorage.getItem('bestari_rejected_request_ids_v1');
                  return raw ? (JSON.parse(raw) as string[]) : [];
                } catch {
                  return [];
                }
              })()
            );
            const staleReqIds: string[] = [];
            const cleanedRequests = (rawMerged.requests || []).filter(r => {
              if (
                r.status === 'expired' ||
                rejectedIds.has(r.id) ||
                isAlreadyInClients(r, rawMerged.clients || [])
              ) {
                staleReqIds.push(r.id);
                processedCloudReqIdsRef.current.add(r.id);
                knownSupabaseRef.current.requests.delete(r.id);
                return false;
              }
              processedCloudReqIdsRef.current.add(r.id);
              return true;
            });
            if (staleReqIds.length > 0) {
              void deleteProcessedQueueDocs('booking_requests', staleReqIds);
            }
            const mergedSnapshot = {
              ...rawMerged,
              requests: cleanedRequests
            };
            applyServerStateSnapshot(mergedSnapshot);
            await pushStateToServer(mergedSnapshot);
          } else {
            await syncSnapshotToSupabase(
              baseSnapshot,
              knownSupabaseRef.current,
              boardHash
            );
          }
        } catch (err) {
          console.error('Supabase hydration warning:', err);
        }
      }

      if (!cancelled) {
        hasHydratedFromServerRef.current = true;
        setHasHydrated(true);
        // Satu kali sinkron penuh setelah data dimuat (mis. memindahkan jadwal & email FG ke papan Portal FG)
        if (isCloudAdminReady) {
          window.setTimeout(() => {
            skipNextServerSyncRef.current = false;
            setSyncRetryTick(t => t + 1);
          }, 2000);
        }
        // Peringatkan sejak awal jika admin belum login Google (data belum masuk Supabase)
        if (!isCloudAdminReady) setSyncStatus('local_only');
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [isAdminAuthenticated, isCloudAdminReady]);

  // Real-time Supabase queue listeners (Public Bookings, Client Portal actions, FG Field Updates)
  // WAJIB menunggu hasHydrated=true agar hasil portal_submissions tidak terhapus sebelum data klien dari Supabase selesai dimuat.
  useEffect(() => {
    if (!isAdminAuthenticated || !isCloudAdminReady || !hasHydrated) return;

    const unsub = subscribeAdminLiveQueues({
      onNewPublicRequest: (cloudReqs: BookingRequest[]) => {
        const normName = (v?: string) => (v || '').trim().toLowerCase().replace(/\s+/g, ' ');
        const normPhone = (v?: string) => {
          const d = (v || '').replace(/\D/g, '');
          return d.startsWith('62') ? `0${d.slice(2)}` : d;
        };
        const normTime = (v?: string) => (v || '').replace(/\./g, ':').replace(/\s+/g, '').toLowerCase();
        const isAlreadyConfirmed = (r: BookingRequest) =>
          clientsRef.current.some(c => {
            if (c.status === 'cancelled') return false;
            if (normName(c.client_name) !== normName(r.client_name)) return false;
            if (normPhone(c.phone) && normPhone(r.phone) && normPhone(c.phone) !== normPhone(r.phone)) {
              return false;
            }
            if ((c.photo_date || '').trim() !== (r.photo_date || '').trim()) return false;
            const reqTime = normTime(r.session_time);
            if (!reqTime) return true;
            if (normTime(c.session_time) === reqTime) return true;
            return Array.isArray(c.sessions) && c.sessions.some(s => normTime(s.session_time) === reqTime);
          });

        const rejectedIds = new Set<string>(
          (() => {
            try {
              const raw = localStorage.getItem('bestari_rejected_request_ids_v1');
              return raw ? (JSON.parse(raw) as string[]) : [];
            } catch {
              return [];
            }
          })()
        );

        const orphanedIds: string[] = [];
        const unseen = cloudReqs.filter(r => {
          if (processedCloudReqIdsRef.current.has(r.id)) return false;
          if (r.status === 'expired' || rejectedIds.has(r.id) || isAlreadyConfirmed(r)) {
            orphanedIds.push(r.id);
            processedCloudReqIdsRef.current.add(r.id);
            knownSupabaseRef.current.requests.delete(r.id);
            return false;
          }
          return true;
        });
        if (orphanedIds.length > 0) {
          void deleteProcessedQueueDocs('booking_requests', orphanedIds);
        }
        if (unseen.length === 0) return;

        unseen.forEach(r => {
          processedCloudReqIdsRef.current.add(r.id);
          knownSupabaseRef.current.requests.set(
            r.id,
            JSON.stringify(sanitizeForDb(r))
          );
        });

        setRequests(prev => {
          const existingIds = new Set(prev.map(x => x.id));
          const fresh = unseen.filter(u => !existingIds.has(u.id));
          return fresh.length > 0 ? [...fresh, ...prev] : prev;
        });

        setNotifications(prev => [
          ...unseen.map(r => ({
            id: `notif-sb-${r.id}`,
            type: 'booking_request' as const,
            title: `New Booking Request · ${r.client_name}`,
            message: `${r.client_name} (${r.campus}) requested package ${r.package_name} via the Public Form.`,
            timestamp: r.created_at || new Date().toISOString(),
            read: false
          })),
          ...prev
        ].slice(0, 100));
      },
      onPortalSubmissions: (items: PortalSubmissionDoc[]) => {
        const pending = items
          .filter(it => !processingQueueIdsRef.current.has(it.id))
          .sort((a, b) => (a.created_at || '').localeCompare(b.created_at || ''));
        if (pending.length === 0) return;

        // Pastikan hanya memproses dan menghapus antrean yang kliennya sudah ada di memori
        const knownClientIds = new Set(clientsRef.current.map(c => c.id));
        const matchedPending = pending.filter(it => knownClientIds.has(it.client_id));
        if (matchedPending.length === 0) return;
        matchedPending.forEach(it => processingQueueIdsRef.current.add(it.id));

        const nowIso = new Date().toISOString();
        const todayStr = nowIso.split('T')[0];

        // Pastikan perubahan dari Portal Klien langsung tersimpan balik ke Supabase
        skipNextServerSyncRef.current = false;

        setClients(prev =>
          prev.map(c => {
            const matches = matchedPending.filter(p => p.client_id === c.id);
            if (matches.length === 0) return c;
            let updated = { ...c };
            for (const sub of matches) {
              if (sub.action === 'start_selection') {
                // Jangan pernah turunkan status klien yang sudah mengirim pilihan foto / sedang editing / selesai
                const alreadyPastSelection =
                  updated.selection_submitted ||
                  updated.status === 'selection_submitted' ||
                  updated.status === 'editing' ||
                  updated.status === 'final_access' ||
                  updated.status === 'completed';
                if (!alreadyPastSelection) {
                  const deadline = new Date();
                  deadline.setDate(deadline.getDate() + 5);
                  updated = {
                    ...updated,
                    status: 'selection_pending',
                    file_uploaded: true,
                    selection_deadline: deadline.toISOString().split('T')[0],
                    updated_at: nowIso
                  };
                }
              } else if (sub.action === 'submit_selection') {
                const ids = Array.isArray(sub.selected_ids) ? sub.selected_ids : [];
                const editingDeadline = new Date();
                editingDeadline.setDate(editingDeadline.getDate() + 10);
                const wasPreviouslySubmitted = Boolean(
                  updated.selection_submitted_at ||
                    (Array.isArray(updated.selected_photo_ids) && updated.selected_photo_ids.length > 0)
                );
                const nextWf = mergeWorkflow(
                  updated.fg_workflow,
                  wasPreviouslySubmitted
                    ? { selection_revision: (updated.fg_workflow?.selection_revision || 0) + 1 }
                    : undefined,
                  ['raw', 'raw_sessions']
                );
                updated = {
                  ...updated,
                  selection_submitted: true,
                  status: 'editing',
                  selected_photos_count: ids.length,
                  selected_photo_ids: ids,
                  selection_submitted_at: updated.selection_submitted_at || todayStr,
                  editing_deadline:
                    updated.editing_deadline || editingDeadline.toISOString().split('T')[0],
                  fg_workflow: Object.keys(nextWf).length > 0 ? nextWf : undefined,
                  updated_at: nowIso
                };
              } else if (sub.action === 'complete_final') {
                updated = { ...updated, status: 'completed', updated_at: nowIso };
              } else if (sub.action === 'submit_feedback') {
                updated = {
                  ...updated,
                  status: 'completed',
                  ...(typeof sub.rating === 'number' ? { feedback_rating: sub.rating } : {}),
                  feedback_comment: sub.comment || '',
                  feedback_skipped: false,
                  updated_at: nowIso
                };
              } else if (sub.action === 'skip_feedback') {
                updated = {
                  ...updated,
                  status: 'completed',
                  feedback_skipped: true,
                  updated_at: nowIso
                };
              } else if (sub.action === 'submit_payment_proof') {
                // Klien dianggap jujur: langsung LUNAS. AI hanya memberi tanda bila janggal.
                const info = parsePaymentProofComment(sub.comment);
                const totalDue = Number(updated.total_price || updated.package_price || 0);
                updated = {
                  ...updated,
                  payment_status: 'PAID',
                  paid_amount: Math.max(Number(updated.paid_amount || 0), totalDue),
                  fg_workflow: {
                    ...(updated.fg_workflow || {}),
                    payment_proof: {
                      proof_id: info.proof_id || sub.id,
                      submitted_at: sub.created_at || nowIso,
                      ai_status: info.ai_status,
                      ai_notes: info.ai_notes,
                      ai_amount: info.ai_amount ?? null,
                      amount_due: info.amount_due
                    }
                  },
                  updated_at: nowIso
                };
              } else if (sub.action === 'request_edit') {
                let parsed: { reason?: string; proposed?: ClientChangeRequestProposal } = {};
                try {
                  parsed = sub.comment ? JSON.parse(sub.comment) : {};
                } catch {
                  parsed = { reason: sub.comment || '' };
                }
                const proposed = parsed.proposed || {};
                const changeReq: ClientChangeRequest = {
                  id: sub.id,
                  status: 'pending',
                  requested_at: sub.created_at || nowIso,
                  reason: (parsed.reason || '').trim() || undefined,
                  proposed,
                  previous: {
                    photo_date: updated.photo_date,
                    session_time: updated.session_time,
                    campus: updated.campus,
                    photo_location: updated.photo_location,
                    package_name: updated.package_name,
                    notes: updated.notes
                  }
                };
                updated = {
                  ...updated,
                  fg_workflow: {
                    ...(updated.fg_workflow || {}),
                    change_request: changeReq
                  },
                  updated_at: nowIso
                };
              }
            }
            return updated;
          })
        );

        const proofSubs = matchedPending.filter(p => p.action === 'submit_payment_proof');
        if (proofSubs.length > 0) {
          const proofTxs: Transaction[] = [];
          const proofNotifs: SystemNotification[] = [];
          proofSubs.forEach(sub => {
            const target = clientsRef.current.find(c => c.id === sub.client_id);
            if (!target) return;
            const info = parsePaymentProofComment(sub.comment);
            const remaining = Math.max(
              0,
              Number(target.total_price || target.package_price || 0) - Number(target.paid_amount || 0)
            );
            if (remaining > 0) {
              proofTxs.push({
                id: `tx-proof-${sub.id}`,
                date: (sub.created_at || nowIso).split('T')[0],
                client_id: target.id,
                client_name: target.client_name,
                order_id: target.order_id,
                type: 'Final Payment',
                amount: remaining,
                payment_method: PAYMENT_PROOF_METHOD,
                status: 'verified',
                admin_notes: `Uploaded by the client in the Client Portal. AI check: ${info.ai_notes || info.ai_status}`,
                created_at: sub.created_at || nowIso
              });
            }
            proofNotifs.push({
              id: `notif-proof-${sub.id}`,
              type: 'payment_pending',
              title:
                info.ai_status === 'flag'
                  ? `Payment Proof Needs a Check · ${target.client_name}`
                  : `Payment Proof Uploaded · ${target.client_name}`,
              message:
                info.ai_status === 'flag'
                  ? `${target.client_name} (${target.order_id}) uploaded a transfer receipt that looks unusual: ${info.ai_notes || '-'}`
                  : `${target.client_name} (${target.order_id}) uploaded a transfer receipt. Marked as paid.`,
              timestamp: sub.created_at || nowIso,
              read: info.ai_status !== 'flag',
              order_id: target.order_id,
              client_id: target.id
            });
            addLog({
              action: 'Final Payment Proof Uploaded',
              event_type: 'payment',
              details: `${target.client_name} uploaded a transfer receipt in the Client Portal and was marked as paid. AI check: ${info.ai_notes || info.ai_status}`,
              order_id: target.order_id,
              client_id: target.id,
              client_name: target.client_name,
              actor: 'Client Portal',
              admin_user_id: `CLIENT-${target.client_id_display}`
            });
          });
          if (proofTxs.length > 0) {
            setTransactions(prev => [
              ...proofTxs.filter(tx => !prev.some(p => p.id === tx.id)),
              ...prev
            ]);
          }
          if (proofNotifs.length > 0) {
            setNotifications(prev => [...proofNotifs, ...prev].slice(0, 100));
          }
        }

        const selectionSubs = matchedPending.filter(p => p.action === 'submit_selection');
        const editSubs = matchedPending.filter(p => p.action === 'request_edit');
        if (selectionSubs.length > 0 || editSubs.length > 0) {
          setNotifications(prev => [
            ...selectionSubs.map(sub => {
              const target = clientsRef.current.find(c => c.id === sub.client_id);
              const name = target?.client_name || 'Client';
              const count = Array.isArray(sub.selected_ids) ? sub.selected_ids.length : 0;
              return {
                id: `notif-sel-${sub.id}`,
                type: 'selection_submitted' as const,
                title: `Edit List Received · ${name}`,
                message: `${name} sent ${count} photo picks for editing via the Client Portal.`,
                timestamp: sub.created_at || nowIso,
                read: false,
                order_id: target?.order_id,
                client_id: sub.client_id
              };
            }),
            ...editSubs.map(sub => {
              const target = clientsRef.current.find(c => c.id === sub.client_id);
              const name = target?.client_name || 'Client';
              return {
                id: `notif-edit-${sub.id}`,
                type: 'upcoming_session' as const,
                title: `Change Request · ${name}`,
                message: `${name} requested a schedule/details change via the Client Portal. Please review and approve or decline.`,
                timestamp: sub.created_at || nowIso,
                read: false,
                order_id: target?.order_id,
                client_id: sub.client_id
              };
            }),
            ...prev
          ].slice(0, 100));
        }

        if (selectionSubs.length > 0) {
          selectionSubs.forEach(sub => forceRawCheckIdsRef.current.add(sub.client_id));
          requestAutomationRun(1500);
        }

        const matchedIds = matchedPending.map(p => p.id);
        window.setTimeout(() => {
          void deleteProcessedQueueDocs('portal_submissions', matchedIds);
        }, 1500);
      },
      onFgUpdates: (items: FgFieldUpdateDoc[]) => {
        const pending = items.filter(it => !processingQueueIdsRef.current.has(it.id));
        if (pending.length === 0) return;
        pending.forEach(it => processingQueueIdsRef.current.add(it.id));

        const parseFgTarget = (rawId: string) => {
          const [clientId, sessionId] = rawId.split('::');
          return { clientId, sessionId: sessionId || null };
        };

        // Kunci izin subfolder ke Viewer (kecuali RAW) jika FG menandai JPG selesai diunggah (03 Photo Gallery)
        const clientsToLock = clientsRef.current.filter(c =>
          pending.some(
            u =>
              parseFgTarget(u.client_id).clientId === c.id &&
              u.action === 'mark_jpg_uploaded' &&
              (c.status === 'confirmed' || c.status === 'photo_session')
          )
        );
        clientsToLock.forEach(c => {
          void lockClientGallerySubfoldersToViewer(c).then(lockRes =>
            handleDriveLockResult(c, lockRes)
          );
        });

        // FG melaporkan RAW sudah diunggah: cek folder RAW sekarang juga
        const rawReports = pending.filter(u => u.action === 'mark_raw_uploaded');
        rawReports.forEach(u => forceRawCheckIdsRef.current.add(parseFgTarget(u.client_id).clientId));

        const nowIso = new Date().toISOString();
        const autoSettledTxs: Transaction[] = [];
        setClients(prev =>
          prev.map(c => {
            const matches = pending.filter(u => parseFgTarget(u.client_id).clientId === c.id);
            if (matches.length === 0) return c;
            let updated = { ...c };
            for (const u of matches) {
              const { sessionId } = parseFgTarget(u.client_id);
              if (u.action === 'mark_raw_uploaded') {
                const prevRaw = updated.fg_workflow?.raw;
                const nextRawPatch: Partial<FgWorkflowState> = {
                  raw: {
                    status: prevRaw?.status || 'waiting',
                    expected: prevRaw?.expected ?? (updated.selected_photo_ids?.length || 0),
                    found: prevRaw?.found || 0,
                    missing: prevRaw?.missing || (updated.selected_photo_ids || []).slice(0, 100),
                    ...prevRaw,
                    fg_reported_at: u.created_at || nowIso,
                    fg_reported_by: u.fg_name || updated.photographer
                  }
                };
                if (sessionId) {
                  const prevSessionRaw = updated.fg_workflow?.raw_sessions?.[sessionId];
                  nextRawPatch.raw_sessions = {
                    ...(updated.fg_workflow?.raw_sessions || {}),
                    [sessionId]: {
                      status: prevSessionRaw?.status || 'waiting',
                      expected: prevSessionRaw?.expected ?? 0,
                      found: prevSessionRaw?.found || 0,
                      missing: prevSessionRaw?.missing || [],
                      ...prevSessionRaw,
                      fg_reported_at: u.created_at || nowIso,
                      fg_reported_by: u.fg_name || updated.photographer
                    }
                  };
                }
                updated = {
                  ...updated,
                  fg_workflow: mergeWorkflow(updated.fg_workflow, nextRawPatch),
                  updated_at: nowIso
                };
              } else if (u.action === 'mark_photo_session' && updated.status === 'confirmed') {
                updated = { ...updated, status: 'photo_session', updated_at: nowIso };
              } else if (
                u.action === 'mark_jpg_uploaded' &&
                (updated.status === 'confirmed' || updated.status === 'photo_session' || sessionId)
              ) {
                const nextSessions =
                  sessionId && Array.isArray(updated.sessions)
                    ? updated.sessions.map(s => (s.id === sessionId ? { ...s, file_uploaded: true } : s))
                    : updated.sessions;
                const enteringGallery =
                  updated.status === 'confirmed' || updated.status === 'photo_session';
                const targetTotal = updated.total_price || updated.package_price;
                const remaining = Math.max(0, targetTotal - updated.paid_amount);
                const invoiceNo = buildInvoiceNumber(updated);
                const todayStr = nowIso.split('T')[0];

                if (enteringGallery && updated.payment_status !== 'PAID' && remaining > 0) {
                  autoSettledTxs.push({
                    id: `tx-auto-${Date.now()}-${updated.id}`,
                    date: todayStr,
                    client_id: updated.id,
                    client_name: updated.client_name,
                    order_id: updated.order_id,
                    type: 'Final Payment',
                    amount: remaining,
                    payment_method: 'Automatic Final Payment (03 Photo Gallery)',
                    status: 'verified',
                    admin_notes: `Automatic final payment when the photographer reports JPGs sent · Invoice ${invoiceNo}`,
                    created_at: nowIso
                  });
                }

                updated = {
                  ...updated,
                  sessions: nextSessions,
                  status: enteringGallery ? 'file_uploaded' : updated.status,
                  file_uploaded: true,
                  ...(enteringGallery
                    ? {
                        paid_amount: targetTotal,
                        payment_status: 'PAID' as PaymentStatus,
                        invoice_number: invoiceNo,
                        invoice_issued_at: updated.invoice_issued_at || todayStr,
                        invoice_drive_status:
                          updated.invoice_drive_status === 'uploaded'
                            ? 'uploaded'
                            : 'pending_drive'
                      }
                    : {}),
                  updated_at: nowIso
                };
              }
            }
            return updated;
          })
        );

        if (autoSettledTxs.length > 0) {
          setTransactions(prev => [...autoSettledTxs, ...prev]);
        }

        void deleteProcessedQueueDocs(
          'fg_updates',
          pending.map(p => p.id)
        );

        rawReports.forEach(u => {
          const { clientId } = parseFgTarget(u.client_id);
          const target = clientsRef.current.find(c => c.id === clientId);
          addLog({
            action: 'Photographer Reported RAW Uploaded',
            event_type: 'portal_action',
            details: `${u.fg_name || 'Photographer Team'} marked the chosen RAW files for ${
              target?.client_name || clientId
            } as uploaded. The system is matching the RAW folder with the edit list.`,
            order_id: target?.order_id,
            client_id: clientId,
            client_name: target?.client_name,
            actor: u.fg_name || 'Photographer Portal'
          });
        });
        if (rawReports.length > 0) requestAutomationRun(1500);
      }
    });

    return () => unsub();
  }, [isAdminAuthenticated, isCloudAdminReady, hasHydrated]);

  // Sync any local mutations back to Express cache & Cloud Supabase (debounced 250ms)
  const hasPendingLocalWriteRef = useRef(false);

  useEffect(() => {
    if (!isAdminAuthenticated || !hasHydratedFromServerRef.current) return;
    if (skipNextServerSyncRef.current) {
      skipNextServerSyncRef.current = false;
      return;
    }

    const snapshot = {
      clients,
      requests,
      transactions,
      packages,
      addons,
      logs,
      notifications,
      selectedYear,
      photographers,
      photographerProfiles,
      messageTemplates,
      driveConfig
    };

    hasPendingLocalWriteRef.current = true;
    const seq = ++syncSeqRef.current;
    setSyncStatus(isCloudAdminReady ? 'saving' : 'local_only');

    const timer = window.setTimeout(() => {
      const serverPromise = pushStateToServer(snapshot);
      const cloudPromise: Promise<void> = isCloudAdminReady
        ? (async () => {
            // Kunci papan FG belum didapat: coba lagi; data lain tetap disimpan walau papan FG belum siap
            if (!fgBoardHashRef.current) {
              fgBoardHashRef.current = await getFgBoardHashFromServer();
              setFgBoardKeyMissing(!fgBoardHashRef.current);
            }
            await syncSnapshotToSupabase(snapshot, knownSupabaseRef.current, fgBoardHashRef.current);
          })()
        : Promise.resolve();

      void Promise.allSettled([serverPromise, cloudPromise]).then(([, cloud]) => {
        // Abaikan hasil lama jika sudah ada perubahan yang lebih baru
        if (seq !== syncSeqRef.current) return;

        if (!isCloudAdminReady) {
          hasPendingLocalWriteRef.current = false;
          setSyncStatus('local_only');
          return;
        }
        if (cloud.status === 'rejected') {
          const reason: unknown = cloud.reason;
          setSyncStatus('error');
          setSyncError(reason instanceof Error ? reason.message.slice(0, 160) : 'Failed to save to Supabase');
          if (syncRetryTimerRef.current) window.clearTimeout(syncRetryTimerRef.current);
          syncRetryTimerRef.current = window.setTimeout(() => setSyncRetryTick(t => t + 1), 6000);
          return;
        }
        hasPendingLocalWriteRef.current = false;
        setSyncStatus('saved');
        setSyncError('');
        setLastSyncedAt(Date.now());
      });
    }, 250);

    return () => window.clearTimeout(timer);
  }, [
    isAdminAuthenticated,
    isCloudAdminReady,
    clients,
    requests,
    transactions,
    packages,
    addons,
    logs,
    notifications,
    selectedYear,
    photographers,
    photographerProfiles,
    messageTemplates,
    driveConfig,
    pushStateToServer,
    syncRetryTick
  ]);

  // Coba simpan ulang saat internet kembali, dan bersihkan timer saat keluar
  useEffect(() => {
    const onOnline = () => setSyncRetryTick(t => t + 1);
    window.addEventListener('online', onOnline);
    return () => {
      window.removeEventListener('online', onOnline);
      if (syncRetryTimerRef.current) window.clearTimeout(syncRetryTimerRef.current);
    };
  }, []);

  // Keep Admin dashboard synced with server cache (focus + 20s poll)
  useEffect(() => {
    if (!isAdminAuthenticated) return;

    const handleSyncCheck = () => {
      if (document.visibilityState !== 'visible' || hasPendingLocalWriteRef.current) return;
      void refreshFromServer();
    };

    window.addEventListener('focus', handleSyncCheck);
    document.addEventListener('visibilitychange', handleSyncCheck);
    const intervalId = window.setInterval(handleSyncCheck, 20000);

    return () => {
      window.removeEventListener('focus', handleSyncCheck);
      document.removeEventListener('visibilitychange', handleSyncCheck);
      window.clearInterval(intervalId);
    };
  }, [isAdminAuthenticated, refreshFromServer]);

  // Auto-close Final Access and move to 07 Completed once 7 days expire
  useEffect(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const expiredClients = clients.filter(c => {
      if (c.status !== 'final_access' || !c.final_access_expires_at) return false;
      const expiry = new Date(c.final_access_expires_at);
      expiry.setHours(0, 0, 0, 0);
      return expiry.getTime() <= today.getTime();
    });

    if (expiredClients.length > 0) {
      const expiredIds = new Set(expiredClients.map(c => c.id));
      const nowIso = new Date().toISOString();
      setClients(prev =>
        prev.map(c =>
          expiredIds.has(c.id)
            ? { ...c, status: 'completed', updated_at: nowIso }
            : c
        )
      );
      expiredClients.forEach(c => {
        addLog({
          action: 'State Transition',
          event_type: 'state_transition',
          from_status: 'final_access',
          to_status: 'completed',
          details: '7-day Final Delivery access ended — status automatically moved to 07 Completed for client review',
          order_id: c.order_id,
          client_id: c.id,
          client_name: c.client_name,
          actor: 'Automatic System'
        });
      });
    }
  }, [clients]);

  // Helper to log structured audit events with second-precision timestamp & Admin User ID
  const addLog = (input: AuditLogInput) => {
    const now = new Date();
    const formattedTime = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(
      2,
      '0'
    )}-${String(now.getDate()).padStart(2, '0')} ${String(now.getHours()).padStart(
      2,
      '0'
    )}:${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`;

    const newLog: ActivityLogItem = {
      id: `act-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: formattedTime,
      actor: input.actor || activeAdmin.name,
      admin_user_id: input.admin_user_id || activeAdmin.id,
      event_type: input.event_type || 'data_update',
      from_status: input.from_status,
      to_status: input.to_status,
      action: input.action,
      details: input.details,
      order_id: input.order_id,
      client_id: input.client_id,
      client_name: input.client_name,
      changed_fields: input.changed_fields
    };

    setLogs(prev => [newLog, ...prev]);
  };

  // ==========================================================================
  // Otomatisasi FG: Google Calendar, cek folder RAW, ulang kunci folder Drive
  // ==========================================================================
  const [fgAutomationStatus, setFgAutomationStatus] = useState<{
    running: boolean;
    lastRunAt: string | null;
    authExpired: boolean;
    calendarScopeMissing: boolean;
    calendarError: string | null;
  }>({
    running: false,
    lastRunAt: null,
    authExpired: false,
    calendarScopeMissing: false,
    calendarError: null
  });
  const forceRawCheckIdsRef = useRef<Set<string>>(new Set());
  const automationRunningRef = useRef(false);
  const automationRerunRef = useRef(false);
  const automationTimerRef = useRef<number | null>(null);
  const profilesRef = useRef<PhotographerProfiles>(photographerProfiles);
  profilesRef.current = photographerProfiles;
  const addonsRef = useRef<AddOnItem[]>(addons);
  addonsRef.current = addons;
  const messageTemplatesRef = useRef<MessageTemplates>(messageTemplates);
  messageTemplatesRef.current = messageTemplates;
  const automationEnabledRef = useRef(false);
  automationEnabledRef.current = isAdminAuthenticated && isDriveConnected;

  const patchClientWorkflow = (
    clientId: string,
    patch?: Partial<FgWorkflowState>,
    remove?: Array<keyof FgWorkflowState>
  ) => {
    setClients(prev =>
      prev.map(c =>
        c.id === clientId ? { ...c, fg_workflow: mergeWorkflow(c.fg_workflow, patch, remove) } : c
      )
    );
  };

  /** Catat hasil penguncian folder; bila gagal, tandai untuk dicoba ulang otomatis. */
  const handleDriveLockResult = (
    client: ClientBooking,
    lockRes: { ok: boolean; errorMessage?: string }
  ) => {
    if (lockRes.ok) {
      addLog({
        action: 'Drive Folder Permissions Updated',
        event_type: 'data_update',
        details:
          'JPG, Edited Photos, and Announcement subfolders locked to Everyone Viewer (View Only); RAW subfolder remains Editor.',
        order_id: client.order_id,
        client_id: client.id,
        client_name: client.client_name
      });
      return;
    }
    patchClientWorkflow(client.id, { drive_lock_pending: true });
    addLog({
      action: 'Drive Folder Lock Pending',
      event_type: 'data_update',
      details: `Failed to lock the JPG/Edited/Announcement subfolders ${client.client_name}: ${
        lockRes.errorMessage || 'Google Drive is not connected'
      }. The system retries automatically when Google is connected.`,
      order_id: client.order_id,
      client_id: client.id,
      client_name: client.client_name,
      actor: 'Automatic System'
    });
  };

  const executeAutomationRun = async () => {
    if (!automationEnabledRef.current || !getDriveAccessToken()) return;
    if (!hasHydratedFromServerRef.current) {
      // Tunggu data dari database selesai dimuat agar tidak bekerja dengan data lama
      requestAutomationRun(5000);
      return;
    }
    if (automationRunningRef.current) {
      automationRerunRef.current = true;
      return;
    }
    automationRunningRef.current = true;
    setFgAutomationStatus(prev => ({ ...prev, running: true }));
    const forced = new Set(forceRawCheckIdsRef.current);
    forceRawCheckIdsRef.current.clear();
    try {
      const result = await runFgAutomation(
        clientsRef.current,
        {
          origin: window.location.origin,
          addons: addonsRef.current,
          profiles: profilesRef.current,
          today: todayForAutomation(),
          fgH1Template: messageTemplatesRef.current.fg_h1_client_reminder
        },
        { forceRawCheckIds: forced }
      );

      if (result.results.length > 0) {
        const byId = new Map(result.results.map(r => [r.clientId, r]));
        setClients(prev =>
          prev.map(c => {
            const r = byId.get(c.id);
            if (!r || (!r.workflowPatch && !r.workflowRemove)) return c;
            return { ...c, fg_workflow: mergeWorkflow(c.fg_workflow, r.workflowPatch, r.workflowRemove) };
          })
        );
        result.results.forEach(r => {
          const target = clientsRef.current.find(c => c.id === r.clientId);
          r.logs.forEach(l =>
            addLog({
              action: l.action,
              event_type: 'data_update',
              details: l.details,
              order_id: target?.order_id,
              client_id: r.clientId,
              client_name: target?.client_name,
              actor: 'Automatic System'
            })
          );
        });
      }

      // Klien yang gagal diproses karena token habis tetap dicoba lagi pada putaran berikutnya
      if (result.authExpired) forced.forEach(id => forceRawCheckIdsRef.current.add(id));

      setFgAutomationStatus({
        running: false,
        lastRunAt: result.ranAt,
        authExpired: result.authExpired,
        calendarScopeMissing: result.calendarScopeMissing,
        calendarError: result.calendarError || null
      });
    } catch (err) {
      console.error('FG automation error:', err);
      setFgAutomationStatus(prev => ({
        ...prev,
        running: false,
        calendarError: err instanceof Error ? err.message : 'Photographer automation failed to run.'
      }));
    } finally {
      automationRunningRef.current = false;
      if (automationRerunRef.current) {
        automationRerunRef.current = false;
        requestAutomationRun(3000);
      }
    }
  };

  /** Jadwalkan satu putaran otomatisasi (digabung bila dipanggil berkali-kali). */
  const requestAutomationRun = (delayMs = 4000) => {
    if (automationTimerRef.current) window.clearTimeout(automationTimerRef.current);
    automationTimerRef.current = window.setTimeout(() => {
      automationTimerRef.current = null;
      void executeAutomationRunRef.current();
    }, delayMs);
  };
  const executeAutomationRunRef = useRef(executeAutomationRun);
  executeAutomationRunRef.current = executeAutomationRun;

  // Tanda tangan data yang memengaruhi Calendar/RAW; berubah -> jalankan otomatisasi
  const automationSignature = JSON.stringify([
    photographerProfiles,
    messageTemplates.fg_h1_client_reminder || '',
    clients.map(c => [
      c.id,
      c.status,
      c.photographer,
      c.photo_date,
      c.session_time,
      c.client_name,
      c.campus,
      c.photo_location,
      c.phone,
      c.instagram,
      c.notes,
      c.package_name,
      c.edit_quota,
      c.selected_addons,
      c.drive_folder_url,
      c.drive_raw_folder_url,
      buildPhotoListSig(c.selected_photo_ids),
      c.fg_workflow?.selection_revision || 0,
      c.fg_workflow?.raw?.status,
      c.fg_workflow?.raw?.fg_reported_at,
      Boolean(c.fg_workflow?.drive_lock_pending),
      (c.sessions || []).map(s => [
        s.id,
        s.photographer,
        s.session_time,
        s.package_name,
        s.photo_location,
        s.drive_jpg_subfolder_url,
        s.drive_raw_subfolder_url
      ])
    ])
  ]);

  useEffect(() => {
    if (!isAdminAuthenticated || !isDriveConnected) return;
    requestAutomationRun(4000);
  }, [automationSignature, isAdminAuthenticated, isDriveConnected]);

  // Saat Google Drive baru terhubung kembali, otomatis buatkan folder asli untuk klien confirmed yang masih memakai link placeholder (analogi-placeholder-...)
  const autoProvisionedDriveIdsRef = useRef<Set<string>>(new Set());
  const driveProvisionInFlightRef = useRef<Map<string, ReturnType<typeof createStructuredClientDriveFolders>>>(new Map());
  useEffect(() => {
    if (!isAdminAuthenticated || !isDriveConnected || !hasHydratedFromServerRef.current) return;
    const pendingClients = clients.filter(
      c =>
        c.status !== 'cancelled' &&
        isPlaceholderDriveFolder(c.drive_folder_url) &&
        (c.drive_folder_id || '').startsWith('folder_') &&
        !autoProvisionedDriveIdsRef.current.has(c.id)
    );
    if (pendingClients.length === 0) return;

    pendingClients.forEach(c => autoProvisionedDriveIdsRef.current.add(c.id));
    let cancelled = false;
    void (async () => {
      for (const c of pendingClients) {
        if (cancelled || !getDriveAccessToken()) break;
        await provisionClientDriveFolder(c.id, c);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [isAdminAuthenticated, isDriveConnected, clients]);

  // Saat Google Drive terhubung, otomatis buat & unggah Invoice PDF untuk klien LUNAS yang masih menunggu koneksi Drive (termasuk yang dipicu dari Portal FG saat masuk 03 Photo Gallery)
  const autoInvoicedClientIdsRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (!isAdminAuthenticated || !isDriveConnected || !hasHydratedFromServerRef.current) return;
    const pendingInvoiceClients = clients.filter(
      c =>
        c.status !== 'cancelled' &&
        c.payment_status === 'PAID' &&
        c.invoice_drive_status === 'pending_drive' &&
        !c.invoice_drive_file_id &&
        Boolean(c.drive_folder_url) &&
        !isPlaceholderDriveFolder(c.drive_folder_url) &&
        !autoInvoicedClientIdsRef.current.has(c.id)
    );
    if (pendingInvoiceClients.length === 0) return;

    pendingInvoiceClients.forEach(c => autoInvoicedClientIdsRef.current.add(c.id));
    let cancelled = false;
    void (async () => {
      for (const c of pendingInvoiceClients) {
        if (cancelled || !getDriveAccessToken()) break;
        await sendInvoiceToClientDrive(c.id, c, transactionsRef.current);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [isAdminAuthenticated, isDriveConnected, clients]);

  // Putaran berkala tiap 15 menit selama web admin terbuka (cek RAW & geser tugas RAW ke hari ini)
  useEffect(() => {
    if (!isAdminAuthenticated || !isDriveConnected) return;
    const id = window.setInterval(() => requestAutomationRun(0), 15 * 60 * 1000);
    return () => window.clearInterval(id);
  }, [isAdminAuthenticated, isDriveConnected]);

  // Auto-transisi 01 Booking Confirmed -> 02 Photo Session tepat saat tanggal & jam mulai sesi tiba (WIB)
  useEffect(() => {
    if (!isAdminAuthenticated) return;
    const checkAutoStartSessions = () => {
      if (!hasHydratedFromServerRef.current) return;
      const nowMs = Date.now();
      const dueClients = clientsRef.current.filter(c => shouldAutoStartPhotoSession(c, nowMs));
      if (dueClients.length === 0) return;

      const dueIds = new Set(dueClients.map(c => c.id));
      const nowIso = new Date(nowMs).toISOString();
      setClients(prev =>
        prev.map(c =>
          dueIds.has(c.id) && c.status === 'confirmed'
            ? { ...c, status: 'photo_session', updated_at: nowIso }
            : c
        )
      );
      dueClients.forEach(c => {
        addLog({
          action: 'Auto-Start Photo Session',
          event_type: 'state_transition',
          from_status: 'confirmed',
          to_status: 'photo_session',
          details: `Status ${c.client_name} moved to 02 Photo Session automatically per the session schedule (${c.photo_date}${c.session_time ? ` · ${c.session_time} WIB` : ''}).`,
          order_id: c.order_id,
          client_id: c.id,
          client_name: c.client_name,
          actor: 'Automatic System'
        });
      });
    };

    const initTimer = window.setTimeout(checkAutoStartSessions, 1500);
    const intervalId = window.setInterval(checkAutoStartSessions, 60 * 1000);
    return () => {
      window.clearTimeout(initTimer);
      window.clearInterval(intervalId);
    };
  }, [isAdminAuthenticated, clients.length]);

  // Hapus acara Calendar milik klien yang sudah dihapus (dicoba ulang bila sebelumnya gagal)
  const queueCalendarDeletion = (targets: ClientBooking[]) => {
    const withEvents = targets.filter(c => c.fg_workflow?.gcal_session || c.fg_workflow?.gcal_raw);
    if (withEvents.length === 0) return;
    withEvents.forEach(c => {
      void deleteClientCalendarEvents(c).then(ok => {
        if (ok) return;
        const pendingList = safeStorageParse<ClientBooking[]>(STORAGE_KEYS.GCAL_PENDING_DELETES, []);
        const slim = {
          id: c.id,
          fg_workflow: { gcal_session: c.fg_workflow?.gcal_session, gcal_raw: c.fg_workflow?.gcal_raw }
        } as ClientBooking;
        localStorage.setItem(
          STORAGE_KEYS.GCAL_PENDING_DELETES,
          JSON.stringify([...pendingList.filter(p => p.id !== c.id), slim].slice(-200))
        );
      });
    });
  };

  useEffect(() => {
    if (!isAdminAuthenticated || !isDriveConnected) return;
    const pendingList = safeStorageParse<ClientBooking[]>(STORAGE_KEYS.GCAL_PENDING_DELETES, []);
    if (!Array.isArray(pendingList) || pendingList.length === 0) return;
    void (async () => {
      const remaining: ClientBooking[] = [];
      for (const item of pendingList) {
        if (!(await deleteClientCalendarEvents(item))) remaining.push(item);
      }
      localStorage.setItem(STORAGE_KEYS.GCAL_PENDING_DELETES, JSON.stringify(remaining));
    })();
  }, [isAdminAuthenticated, isDriveConnected]);

  // Notifikasi admin: RAW belum lengkap lewat H+1 setelah klien setor list edit
  useEffect(() => {
    if (!isAdminAuthenticated) return;
    const today = todayForAutomation();
    const overdue = clients.filter(c => {
      if (!isRawTaskActive(c) || !c.selection_submitted_at) return false;
      const submitted = c.selection_submitted_at.slice(0, 10);
      return /^\d{4}-\d{2}-\d{2}$/.test(submitted) && diffDaysIso(submitted, today) >= 1;
    });
    const overdueIds = new Set(overdue.map(c => `notif-raw-${c.id}`));
    setNotifications(prev => {
      const existingIds = new Set(prev.map(n => n.id));
      const fresh: SystemNotification[] = overdue
        .filter(c => !existingIds.has(`notif-raw-${c.id}`))
        .map(c => {
          const raw = c.fg_workflow?.raw;
          const total = raw?.expected || c.selected_photo_ids?.length || 0;
          return {
            id: `notif-raw-${c.id}`,
            type: 'raw_pending' as const,
            title: `RAW Incomplete · ${c.client_name}`,
            message: `${c.photographer || 'FG'} hasn't uploaded all chosen RAW files (${raw?.found || 0}/${total}). Open the client details to remind the photographer on WhatsApp.`,
            timestamp: new Date().toISOString(),
            read: false,
            order_id: c.order_id,
            client_id: c.id
          };
        });
      // Notifikasi RAW yang sudah selesai dihapus agar lonceng tetap bersih
      const cleaned = prev.filter(n => n.type !== 'raw_pending' || overdueIds.has(n.id));
      if (fresh.length === 0 && cleaned.length === prev.length) return prev;
      return [...fresh, ...cleaned].slice(0, 100);
    });
  }, [clients, isAdminAuthenticated]);

  /** Admin menandai RAW lengkap secara manual (mis. nama file sempat diganti FG). */
  const markRawCompleteManually = (clientId: string) => {
    const target = clients.find(c => c.id === clientId);
    if (!target) return;
    const nowIso = new Date().toISOString();
    const prevRaw = target.fg_workflow?.raw;
    const expected = prevRaw?.expected || target.selected_photo_ids?.length || 0;
    patchClientWorkflow(clientId, {
      raw: {
        ...(prevRaw || { found: 0, missing: [] }),
        status: 'complete',
        expected,
        found: expected,
        missing: [],
        checked_at: prevRaw?.checked_at || nowIso,
        completed_at: nowIso,
        completed_by: 'manual',
        error: undefined
      }
    });
    addLog({
      action: 'RAW Marked Complete (Manual)',
      event_type: 'data_update',
      details: `The admin marked the chosen RAW files for ${target.client_name} as complete manually.`,
      order_id: target.order_id,
      client_id: target.id,
      client_name: target.client_name
    });
  };

  /** Cek folder RAW & sinkron Calendar sekarang (tombol admin). */
  const runFgAutomationNow = (clientId?: string) => {
    if (clientId) forceRawCheckIdsRef.current.add(clientId);
    else clients.filter(isRawTaskActive).forEach(c => forceRawCheckIdsRef.current.add(c.id));
    requestAutomationRun(0);
  };

  // 1. Confirm Booking Request into Main Database & Auto-Create Structured Google Drive Folder
  const confirmBookingRequest = (requestId: string) => {
    const req = requests.find(r => r.id === requestId);
    if (!req) return null;

    // Jika klien memesan >1 sesi di tanggal yang sama (group_id & photo_date sama), gabungkan jadi 1 ID & 1 PIN!
    const sameDayGroup =
      req.group_id && req.photo_date
        ? requests
            .filter(
              r =>
                r.group_id === req.group_id &&
                r.photo_date === req.photo_date &&
                r.status !== 'expired' &&
                r.status !== 'confirmed'
            )
            .sort((a, b) => (a.session_no || 0) - (b.session_no || 0))
        : [req];
    const targetReqs = sameDayGroup.length > 1 ? sameDayGroup : [req];
    const isMultiSession = targetReqs.length > 1;

    // Tahun database mengikuti tahun tanggal foto klien (otomatis membuat bagian tahun baru bila belum ada)
    const photoYear = req.photo_date ? Number(String(req.photo_date).slice(0, 4)) : NaN;
    const targetYear =
      Number.isInteger(photoYear) && photoYear >= 2000 && photoYear <= 2100 ? photoYear : selectedYear;
    const yearClients = clients.filter(c => c.booking_year === targetYear);
    // Nomor urut = nomor tertinggi + 1 (bukan jumlah klien), agar tidak bentrok bila ada klien yang dihapus
    const maxSeq = yearClients.reduce((m, c) => {
      const fromId = parseInt(c.client_id_display || '', 10);
      return Math.max(m, Number.isFinite(fromId) ? fromId : 0, c.booking_sequence || 0);
    }, 0);
    if (targetYear !== selectedYear) setSelectedYear(targetYear);
    const bookingDateStr = new Date().toISOString().split('T')[0];
    // Order ID tidak boleh sama dengan klien/transaksi mana pun (termasuk klien yang pernah dihapus)
    const usedOrderIds = new Set([...clients.map(c => c.order_id), ...transactions.map(t => t.order_id)]);
    let nextSeq = maxSeq + 1;
    while (usedOrderIds.has(generateBookingId(nextSeq, bookingDateStr)) && nextSeq < maxSeq + 1000) {
      nextSeq += 1;
    }
    const newOrderId = generateBookingId(nextSeq, bookingDateStr);
    const pin = generateRandomPin();
    const client3DigitId = String(nextSeq).padStart(3, '0');

    const resolvePkg = (r: BookingRequest) =>
      packages.find(p => p.id === r.package_id) || {
        name: r.package_name,
        price: r.package_price || 325000,
        edit_quota: 30
      };

    const sessionItems: ClientSessionItem[] | undefined = isMultiSession
      ? targetReqs.map((r, idx) => {
          const rPkg = resolvePkg(r);
          const rAddonQuota = (r.selected_addons || []).reduce((sum, addonName) => {
            const matched = addons.find(a => a.name === addonName);
            return sum + (matched?.edit_quota_addition || 0);
          }, 0);
          return {
            id: `s${idx + 1}`,
            session_no: idx + 1,
            package_id: r.package_id,
            package_name: r.package_name,
            package_price: rPkg.price,
            edit_quota: rPkg.edit_quota + rAddonQuota,
            selected_addons: r.selected_addons || [],
            session_time: r.session_time || '10:00 - 11:30',
            photo_location: r.photo_location || `Campus ${r.campus}`,
            photographer: 'Unassigned',
            notes: r.notes || '',
            file_uploaded: false
          };
        })
      : undefined;

    const primaryPkg = resolvePkg(req);
    const extraAddonQuota = (req.selected_addons || []).reduce((sum, addonName) => {
      const matched = addons.find(a => a.name === addonName);
      return sum + (matched?.edit_quota_addition || 0);
    }, 0);

    const combinedPackageName = isMultiSession
      ? targetReqs.map(r => r.package_name).join(' + ')
      : req.package_name;
    const combinedPackagePrice = isMultiSession
      ? targetReqs.reduce((s, r) => s + resolvePkg(r).price, 0)
      : primaryPkg.price;
    const combinedTotalPrice = isMultiSession
      ? targetReqs.reduce((s, r) => s + (r.total_price || resolvePkg(r).price), 0)
      : req.total_price || primaryPkg.price;
    const combinedEditQuota = isMultiSession && sessionItems
      ? sessionItems.reduce((s, item) => s + item.edit_quota, 0)
      : primaryPkg.edit_quota + extraAddonQuota;
    const combinedAddons = Array.from(
      new Set(targetReqs.flatMap(r => r.selected_addons || []))
    );
    const combinedSessionTime = isMultiSession
      ? targetReqs.map(r => r.session_time || '10:00 - 11:30').join(' & ')
      : req.session_time || '10:00 - 11:30';
    const combinedLocation = isMultiSession
      ? Array.from(new Set(targetReqs.map(r => r.photo_location || `Campus ${r.campus}`))).join(' / ')
      : req.photo_location || `Campus ${req.campus}`;
    const combinedNotes = isMultiSession
      ? targetReqs
          .map((r, idx) => (r.notes ? `Session ${idx + 1}: ${r.notes}` : ''))
          .filter(Boolean)
          .join(' | ')
      : req.notes || '';

    // Email dari form reservasi (sesi mana pun dalam grup yang mengisinya)
    const requestEmail =
      targetReqs.map(r => (r.email || '').trim().toLowerCase()).find(e => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) ||
      '';

    const draftForPath: ClientBooking = {
      id: `c-${Date.now()}`,
      order_id: newOrderId,
      client_id_display: client3DigitId,
      booking_year: targetYear,
      booking_sequence: nextSeq,
      status: 'confirmed',
      booking_date: bookingDateStr,
      photo_date: req.photo_date || '',
      session_time: combinedSessionTime,
      region_id: req.region,
      package_id: req.package_id,
      package_name: combinedPackageName,
      package_price: combinedPackagePrice,
      total_price: combinedTotalPrice,
      selected_addons: combinedAddons,
      client_name: req.client_name,
      campus: req.campus,
      photo_location: combinedLocation,
      photographer: 'Unassigned',
      phone: req.phone,
      instagram: req.instagram || '',
      ...(requestEmail ? { email: requestEmail, fg_workflow: { _client_email: requestEmail } } : {}),
      payment_status: 'DP',
      paid_amount: 100000,
      file_uploaded: false,
      selection_submitted: false,
      editing_finished: false,
      notes: combinedNotes,
      drive_folder_url: `https://drive.google.com/drive/folders/analogi-placeholder-${encodeURIComponent(
        req.client_name
      )}`,
      drive_folder_id: `folder_${newOrderId}`,
      edit_quota: combinedEditQuota,
      portal_pin_hash: `hash_${pin}`,
      portal_pin_display: pin,
      unique_token: `token_${Math.random().toString(36).substring(2, 10)}`,
      sessions: sessionItems,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    };

    const pathParts = buildClientDrivePathParts(draftForPath);
    const newClient: ClientBooking = {
      ...draftForPath,
      drive_folder_path: pathParts.fullPath
    };

    const dpTx: Transaction = {
      id: `tx-${Date.now()}`,
      date: bookingDateStr,
      client_id: newClient.id,
      client_name: newClient.client_name,
      order_id: newOrderId,
      type: 'DP',
      amount: 100000,
      payment_method: 'Bank Transfer (Verified)',
      status: 'verified',
      admin_notes: isMultiSession
        ? `Combined booking deposit (${targetReqs.length} sessions on the same day) verified automatically`
        : 'Initial booking deposit verified automatically on confirmation',
      created_at: new Date().toISOString()
    };

    const removedReqIds = new Set(targetReqs.map(r => r.id));
    const removedReqList = Array.from(removedReqIds);
    removedReqList.forEach(id => {
      processedCloudReqIdsRef.current.add(id);
      knownSupabaseRef.current.requests.delete(id);
    });
    void deleteProcessedQueueDocs('booking_requests', removedReqList);

    setClients(prev => [newClient, ...prev]);
    setRequests(prev => prev.filter(r => !removedReqIds.has(r.id)));
    setTransactions(prev => [dpTx, ...prev]);

    addLog({
      action: 'State Transition',
      event_type: 'state_transition',
      from_status: 'booking_request',
      to_status: 'confirmed',
      details: isMultiSession
        ? `Status changed from ${targetReqs.length} Booking Requests (same day) became 1 Booking Confirmed (Portal PIN: ${pin})`
        : `Status changed from Booking Request to Booking Confirmed (PIN Portal: ${pin})`,
      order_id: newOrderId,
      client_id: newClient.id,
      client_name: newClient.client_name
    });

    // Automatically create structured Google Drive folder & mirror Announcement on Booking Confirmed
    autoProvisionedDriveIdsRef.current.add(newClient.id);
    const drivePromise = provisionClientDriveFolder(newClient.id, newClient);

    // Email "Booking Dikonfirmasi" otomatis bila klien mengisi email di form
    const emailPromise: Promise<EmailNotificationLog | null> = requestEmail
      ? sendClientStageEmail(newClient.id, 'booking_confirmed', newClient)
      : Promise.resolve(null);

    return { client: newClient, drivePromise, emailPromise };
  };

  // 1b. Reject & Delete Booking Request (immediately removes from Supabase booking_requests + persists guard + logs reason)
  const rejectBookingRequest = (requestId: string, reason?: string) => {
    const req = requests.find(r => r.id === requestId);
    const cleanReason = (reason || '').trim();

    processedCloudReqIdsRef.current.add(requestId);
    knownSupabaseRef.current.requests.delete(requestId);
    try {
      const raw = localStorage.getItem('bestari_rejected_request_ids_v1');
      const arr: string[] = raw ? JSON.parse(raw) : [];
      if (!arr.includes(requestId)) {
        localStorage.setItem('bestari_rejected_request_ids_v1', JSON.stringify([...arr.slice(-199), requestId]));
      }
    } catch {
      /* ignore storage error */
    }
    void deleteProcessedQueueDocs('booking_requests', [requestId]);

    setRequests(prev => prev.filter(r => r.id !== requestId));

    addLog({
      action: 'Booking Request Ditolak',
      event_type: 'state_transition',
      from_status: 'booking_request',
      to_status: 'cancelled',
      details: cleanReason
        ? `Booking request from ${req?.client_name || requestId}${req?.campus ? ` (${req.campus})` : ''} was rejected. Reason: ${cleanReason}`
        : `Booking request from ${req?.client_name || requestId}${req?.campus ? ` (${req.campus})` : ''} was rejected and removed from the queue.`,
      client_name: req?.client_name
    });
  };

  // 2. Update Client Details & Track Every State Transition Cleanly
  const moveClientDriveFolderIfNeeded = useCallback(
    async (clientId: string, targetClient: ClientBooking) => {
      if (!targetClient.drive_folder_url || isPlaceholderDriveFolder(targetClient.drive_folder_url)) {
        return;
      }

      const res = await moveClientDriveFolderToDatePath({
        client: targetClient,
        mainDriveUrl: driveConfig.main_drive_url
      });

      if (res.ok) {
        const nowIso = new Date().toISOString();
        setClients(prev =>
          prev.map(c => {
            if (c.id !== clientId) return c;
            const nextWf = { ...(c.fg_workflow || {}) };
            delete nextWf.drive_move_pending;
            return {
              ...c,
              drive_folder_path: res.fullPath || c.drive_folder_path,
              drive_folder_url: res.clientFolderUrl || c.drive_folder_url,
              fg_workflow: Object.keys(nextWf).length > 0 ? nextWf : undefined,
              updated_at: nowIso
            };
          })
        );

        if (res.moved) {
          addLog({
            action: 'Drive Folder Moved',
            event_type: 'data_update',
            details: `Drive folder ${targetClient.client_name} (with JPG, Edited Photos, RAW, and Announcement) moved automatically to ${res.fullPath}. The folder link stays the same.`,
            order_id: targetClient.order_id,
            client_id: targetClient.id,
            client_name: targetClient.client_name
          });
        }
      } else if (res.reason === 'no_token' || res.reason === 'api_error') {
        setClients(prev =>
          prev.map(c =>
            c.id === clientId
              ? {
                  ...c,
                  fg_workflow: { ...(c.fg_workflow || {}), drive_move_pending: true }
                }
              : c
          )
        );
      }
    },
    [driveConfig.main_drive_url]
  );

  // Otomatis coba ulang pemindahan folder Drive yang sempat tertunda begitu admin menghubungkan Google Drive
  useEffect(() => {
    if (!isDriveConnected) return;
    const pendingMoves = clientsRef.current.filter(c => c.fg_workflow?.drive_move_pending);
    if (pendingMoves.length === 0) return;
    pendingMoves.forEach(c => {
      void moveClientDriveFolderIfNeeded(c.id, c);
    });
  }, [isDriveConnected, moveClientDriveFolderIfNeeded]);

  const sendClientStageEmail = useCallback(
    async (
      clientId: string,
      stage: ClientEmailStage,
      overrideClient?: ClientBooking
    ): Promise<EmailNotificationLog | null> => {
      const target = overrideClient || clientsRef.current.find(c => c.id === clientId);
      if (!target) return null;

      const resolvedEmail = (target.email || target.fg_workflow?._client_email || '').trim();
      if (!resolvedEmail) {
        const skippedLog: EmailNotificationLog = {
          stage,
          status: 'skipped',
          sent_at: new Date().toISOString(),
          error: 'Client email is not set.'
        };
        setClients(prev =>
          prev.map(c =>
            c.id === clientId
              ? {
                  ...c,
                  fg_workflow: {
                    ...(c.fg_workflow || {}),
                    email_logs: {
                      ...(c.fg_workflow?.email_logs || {}),
                      [stage]: skippedLog
                    }
                  }
                }
              : c
          )
        );
        return skippedLog;
      }

      try {
        let authHeaders: Record<string, string> = { 'Content-Type': 'application/json' };
        if (supabase) {
          const { data } = await supabase.auth.getSession();
          if (data.session?.access_token) {
            authHeaders = {
              ...authHeaders,
              Authorization: `Bearer ${data.session.access_token}`
            };
          }
        }
        const portalUrl =
          typeof window !== 'undefined'
            ? target.client_id_display
              ? `${window.location.origin}/?client_id=${encodeURIComponent(target.client_id_display)}`
              : `${window.location.origin}/?portal=1`
            : undefined;
        const res = await fetch('/api/admin/send-client-email', {
          method: 'POST',
          headers: authHeaders,
          credentials: 'include',
          body: JSON.stringify({
            stage,
            client: { ...target, email: resolvedEmail },
            adminWhatsapp: messageTemplates.admin_whatsapp,
            portalUrl
          })
        });
        const payload = (await res.json().catch(() => null)) as {
          ok?: boolean;
          log?: EmailNotificationLog;
          error?: string;
        } | null;

        const log: EmailNotificationLog = payload?.log || {
          stage,
          status: res.ok ? 'sent' : 'failed',
          to: resolvedEmail,
          sent_at: new Date().toISOString(),
          error: res.ok ? undefined : payload?.error || `HTTP ${res.status}`
        };

        setClients(prev =>
          prev.map(c =>
            c.id === clientId
              ? {
                  ...c,
                  fg_workflow: {
                    ...(c.fg_workflow || {}),
                    email_logs: {
                      ...(c.fg_workflow?.email_logs || {}),
                      [stage]: log
                    }
                  }
                }
              : c
          )
        );
        return log;
      } catch (err) {
        const failedLog: EmailNotificationLog = {
          stage,
          status: 'failed',
          to: resolvedEmail,
          sent_at: new Date().toISOString(),
          error: err instanceof Error ? err.message : 'Failed to contact email server.'
        };
        setClients(prev =>
          prev.map(c =>
            c.id === clientId
              ? {
                  ...c,
                  fg_workflow: {
                    ...(c.fg_workflow || {}),
                    email_logs: {
                      ...(c.fg_workflow?.email_logs || {}),
                      [stage]: failedLog
                    }
                  }
                }
              : c
          )
        );
        return failedLog;
      }
    },
    [messageTemplates.admin_whatsapp]
  );

  const updateClient = (
    clientId: string,
    updates: Partial<ClientBooking>,
    auditMeta?: { actor?: string; adminUserId?: string }
  ) => {
    const existingClient = clients.find(c => c.id === clientId);
    if (!existingClient) return;

    const nowIso = new Date().toISOString();
    const hadPreviousSelection = Boolean(
      existingClient.selection_submitted_at ||
        (Array.isArray(existingClient.selected_photo_ids) &&
          existingClient.selected_photo_ids.length > 0)
    );
    const photoListChanged =
      updates.selected_photo_ids !== undefined &&
      buildPhotoListSig(updates.selected_photo_ids) !==
        buildPhotoListSig(existingClient.selected_photo_ids);
    const isRefinalizeAfterReopen =
      hadPreviousSelection &&
      existingClient.status === 'selection_pending' &&
      updates.status === 'editing';

    let effectiveUpdates: Partial<ClientBooking> = updates;
    if (photoListChanged || isRefinalizeAfterReopen) {
      const baseWf = updates.fg_workflow ?? existingClient.fg_workflow;
      const nextWf = mergeWorkflow(
        baseWf,
        hadPreviousSelection
          ? { selection_revision: (baseWf?.selection_revision || 0) + 1 }
          : undefined,
        ['raw', 'raw_sessions']
      );
      effectiveUpdates = {
        ...updates,
        fg_workflow: Object.keys(nextWf).length > 0 ? nextWf : undefined
      };
      forceRawCheckIdsRef.current.add(clientId);
    }

    // Tahun database mengikuti tahun tanggal foto. Bila admin mengoreksi tanggal ke tahun lain
    // (mis. klien salah isi 2026 padahal 2027), klien ikut pindah ke tahun yang benar.
    const movedYear = yearFromPhotoDate(updates.photo_date);
    if (
      updates.photo_date !== undefined &&
      updates.booking_year === undefined &&
      movedYear !== null &&
      movedYear !== existingClient.booking_year
    ) {
      effectiveUpdates = { ...effectiveUpdates, booking_year: movedYear };
    }

    const mergedClient: ClientBooking = {
      ...existingClient,
      ...effectiveUpdates,
      updated_at: nowIso
    };
    const shouldMoveDrive =
      Boolean(mergedClient.drive_folder_url) &&
      !isPlaceholderDriveFolder(mergedClient.drive_folder_url) &&
      ((updates.photo_date !== undefined && updates.photo_date !== existingClient.photo_date) ||
        (updates.client_name !== undefined && updates.client_name !== existingClient.client_name) ||
        (updates.campus !== undefined && updates.campus !== existingClient.campus));

    const nextDrivePath = shouldMoveDrive
      ? buildClientDrivePathParts(mergedClient).fullPath
      : mergedClient.drive_folder_path;

    setClients(prev =>
      prev.map(c =>
        c.id === clientId
          ? {
              ...c,
              ...effectiveUpdates,
              ...(shouldMoveDrive ? { drive_folder_path: nextDrivePath } : {}),
              updated_at: nowIso
            }
          : c
      )
    );

    if (
      effectiveUpdates.booking_year !== undefined &&
      effectiveUpdates.booking_year !== existingClient.booking_year
    ) {
      addLog({
        action: 'Client Moved to Another Year',
        event_type: 'data_update',
        details: `${existingClient.client_name} moved from ${existingClient.booking_year} to ${effectiveUpdates.booking_year} after the photo date was changed.`,
        order_id: existingClient.order_id,
        client_id: existingClient.id,
        client_name: existingClient.client_name
      });
      setSelectedYear(effectiveUpdates.booking_year);
    }


    if (shouldMoveDrive) {
      void moveClientDriveFolderIfNeeded(clientId, {
        ...mergedClient,
        drive_folder_path: nextDrivePath
      });
    }

    if (
      Array.isArray(mergedClient.sessions) &&
      mergedClient.sessions.length > 1 &&
      mergedClient.sessions.some(s => !s.drive_jpg_subfolder_url || !s.drive_raw_subfolder_url) &&
      getDriveAccessToken()
    ) {
      void ensureMultiSessionDriveSubfolders(mergedClient).then(subs => {
        if (!subs.length) return;
        setClients(prev =>
          prev.map(c => {
            if (c.id !== clientId || !Array.isArray(c.sessions)) return c;
            return {
              ...c,
              sessions: c.sessions.map(s => {
                const hit = subs.find(x => x.sessionNo === s.session_no);
                if (!hit) return s;
                return {
                  ...s,
                  drive_jpg_subfolder_id: hit.jpgId,
                  drive_jpg_subfolder_url: hit.jpgUrl,
                  drive_raw_subfolder_id: hit.rawId,
                  drive_raw_subfolder_url: hit.rawUrl
                };
              }),
              updated_at: new Date().toISOString()
            };
          })
        );
      });
    }

    // Saat masuk ke 03 Photo Gallery, otomatis ubah izin JPG, Edited Photos, & Announcement jadi Viewer (RAW tetap Editor)
    // Sekaligus otomatis tandai LUNAS & buat/kirim Invoice PDF ke Google Drive klien (aturan vendor: masuk 03 pasti sudah lunas)
    if (updates.status === 'file_uploaded' && existingClient.status !== 'file_uploaded') {
      void lockClientGallerySubfoldersToViewer({
        ...existingClient,
        ...updates
      }).then(lockRes => {
        if (!lockRes.ok) {
          handleDriveLockResult(existingClient, lockRes);
        } else {
          addLog({
            action: 'Drive Folder Permissions Updated',
            event_type: 'data_update',
            details:
              'JPG, Edited Photos, and Announcement subfolders locked to Everyone Viewer (View Only); RAW subfolder remains Editor.',
            order_id: existingClient.order_id,
            client_id: existingClient.id,
            client_name: existingClient.client_name
          });
        }
      });

      const todayStr = nowIso.split('T')[0];
      const targetTotal = mergedClient.total_price || mergedClient.package_price;
      const remaining = Math.max(0, targetTotal - mergedClient.paid_amount);
      const invoiceNo = buildInvoiceNumber(mergedClient);

      let nextTransactions = transactions;
      if (mergedClient.payment_status !== 'PAID') {
        if (remaining > 0) {
          const autoTx: Transaction = {
            id: `tx-auto-${Date.now()}-${existingClient.id}`,
            date: todayStr,
            client_id: existingClient.id,
            client_name: mergedClient.client_name,
            order_id: mergedClient.order_id,
            type: 'Final Payment',
            amount: remaining,
            payment_method: 'Automatic Final Payment (03 Photo Gallery)',
            status: 'verified',
            admin_notes: `Automatic final payment on entering 03 Photo Gallery · Invoice ${invoiceNo}`,
            created_at: nowIso
          };
          nextTransactions = [autoTx, ...transactions];
          setTransactions(nextTransactions);
        }

        setClients(prev =>
          prev.map(c =>
            c.id === clientId
              ? {
                  ...c,
                  paid_amount: targetTotal,
                  payment_status: 'PAID' as PaymentStatus,
                  invoice_number: invoiceNo,
                  invoice_issued_at: c.invoice_issued_at || todayStr,
                  invoice_drive_status:
                    c.invoice_drive_status === 'uploaded' ? 'uploaded' : 'pending_drive',
                  updated_at: nowIso
                }
              : c
          )
        );

        addLog({
          action: 'Automatic Final Payment (03 Photo Gallery)',
          event_type: 'payment',
          details: `Entered stage 03 Photo Gallery: payment for ${mergedClient.client_name} marked PAID automatically (balance Rp ${remaining.toLocaleString('id-ID')}) & Invoice ${invoiceNo} issued.`,
          order_id: mergedClient.order_id,
          client_id: existingClient.id,
          client_name: mergedClient.client_name
        });
      }

      if (
        mergedClient.invoice_drive_status !== 'uploaded' &&
        !mergedClient.invoice_drive_file_id
      ) {
        const settledClient: ClientBooking = {
          ...mergedClient,
          paid_amount: targetTotal,
          payment_status: 'PAID' as PaymentStatus,
          invoice_number: invoiceNo,
          invoice_issued_at: mergedClient.invoice_issued_at || todayStr,
          invoice_drive_status: 'pending_drive',
          updated_at: nowIso
        };
        autoInvoicedClientIdsRef.current.add(clientId);
        void sendInvoiceToClientDrive(clientId, settledClient, nextTransactions);
      }
    }

    const hasStatusChange =
      Boolean(updates.status) && updates.status !== existingClient.status;

    const changedFieldLabels: string[] = [];
    (Object.keys(FIELD_LABELS) as Array<keyof ClientBooking>).forEach(field => {
      if (field in updates) {
        const oldVal = JSON.stringify(existingClient[field] ?? '');
        const newVal = JSON.stringify(updates[field] ?? '');
        if (oldVal !== newVal) {
          changedFieldLabels.push(FIELD_LABELS[field as string]);
        }
      }
    });

    if (hasStatusChange && updates.status) {
      const fromLabel = getAuditStatusLabel(existingClient.status);
      const toLabel = getAuditStatusLabel(updates.status);
      const extraSuffix =
        updates.status === 'selection_submitted' && updates.selected_photos_count
          ? ` (${updates.selected_photos_count} photos submitted by client)`
          : '';

      addLog({
        action: 'State Transition',
        event_type: 'state_transition',
        from_status: existingClient.status,
        to_status: updates.status,
        details: `Status changed from ${fromLabel} to ${toLabel}${extraSuffix}`,
        order_id: existingClient.order_id,
        client_id: existingClient.id,
        client_name: existingClient.client_name,
        actor: auditMeta?.actor,
        admin_user_id: auditMeta?.adminUserId,
        changed_fields: changedFieldLabels.length > 0 ? changedFieldLabels : undefined
      });

      if (
        updates.status === 'selection_submitted' ||
        (updates.status === 'editing' && auditMeta?.actor === 'Client Portal')
      ) {
        const selectionNotif: SystemNotification = {
          id: `notif-${Date.now()}`,
          type: 'selection_pending',
          title: 'Photo Selection Received',
          message: `${existingClient.client_name} (${existingClient.order_id}) submitted ${
            updates.selected_photos_count || existingClient.edit_quota
          } selected photos and moved straight to stage 05 Editing.`,
          timestamp: nowIso,
          read: false,
          order_id: existingClient.order_id,
          client_id: existingClient.id
        };
        setNotifications(prev => [selectionNotif, ...prev]);
      }
    }

    const hasFeedbackChange =
      (updates.feedback_rating !== undefined && updates.feedback_rating !== existingClient.feedback_rating) ||
      (updates.feedback_comment !== undefined && updates.feedback_comment !== existingClient.feedback_comment) ||
      (updates.feedback_skipped !== undefined && updates.feedback_skipped !== existingClient.feedback_skipped);

    if (hasFeedbackChange) {
      const assignedFg =
        existingClient.photographer &&
        existingClient.photographer.trim() !== '' &&
        existingClient.photographer !== 'Unassigned'
          ? existingClient.photographer
          : null;

      let feedbackDetails = 'Client updated their optional review.';
      if (updates.feedback_skipped && !updates.feedback_rating) {
        feedbackDetails = 'Client chose to skip the rating/review (Optional)';
      } else if (typeof updates.feedback_rating === 'number' && updates.feedback_rating > 0) {
        const fgNote = assignedFg
          ? ` (Counted toward Overall Studio & Photographer Performance: ${assignedFg})`
          : ' (Counted toward Overall Studio; photographer not assigned)';
        feedbackDetails = `Client gave a rating of ${updates.feedback_rating}/5 stars${fgNote}${
          updates.feedback_comment ? ` — "${updates.feedback_comment}"` : ''
        }`;
      } else if (updates.feedback_comment) {
        feedbackDetails = `Client submitted feedback without a star rating: "${updates.feedback_comment}"`;
      }

      addLog({
        action: updates.feedback_skipped && !updates.feedback_rating ? 'Review Skipped (Optional)' : 'Client Feedback Submitted',
        event_type: 'portal_action',
        details: feedbackDetails,
        order_id: existingClient.order_id,
        client_id: existingClient.id,
        client_name: existingClient.client_name,
        actor: auditMeta?.actor || 'Client Portal',
        admin_user_id: auditMeta?.adminUserId || `CLIENT-${existingClient.client_id_display}`,
        changed_fields: changedFieldLabels
      });
      return;
    }

    if (!hasStatusChange && changedFieldLabels.length > 0) {
      addLog({
        action: 'Client Data Updated',
        event_type: 'data_update',
        details: `Updated ${changedFieldLabels.join(', ')} for ${existingClient.client_name}`,
        order_id: existingClient.order_id,
        client_id: existingClient.id,
        client_name: existingClient.client_name,
        actor: auditMeta?.actor,
        admin_user_id: auditMeta?.adminUserId,
        changed_fields: changedFieldLabels
      });
    }
  };

  const submitClientChangeRequest = (
    clientId: string,
    proposed: ClientChangeRequestProposal,
    reason?: string
  ) => {
    const existingClient = clients.find(c => c.id === clientId);
    if (!existingClient) return;
    const nowIso = new Date().toISOString();
    const changeReq: ClientChangeRequest = {
      id: `creq-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      status: 'pending',
      requested_at: nowIso,
      reason: (reason || '').trim() || undefined,
      proposed,
      previous: {
        photo_date: existingClient.photo_date,
        session_time: existingClient.session_time,
        campus: existingClient.campus,
        photo_location: existingClient.photo_location,
        package_name: existingClient.package_name,
        notes: existingClient.notes
      }
    };

    setClients(prev =>
      prev.map(c =>
        c.id === clientId
          ? {
              ...c,
              fg_workflow: {
                ...(c.fg_workflow || {}),
                change_request: changeReq
              },
              updated_at: nowIso
            }
          : c
      )
    );

    setNotifications(prev => [
      {
        id: `notif-edit-${changeReq.id}`,
        type: 'upcoming_session' as const,
        title: `Change Request · ${existingClient.client_name}`,
        message: `${existingClient.client_name} requested a schedule/details change via the Client Portal. Please review and approve or decline.`,
        timestamp: nowIso,
        read: false,
        order_id: existingClient.order_id,
        client_id: existingClient.id
      },
      ...prev
    ].slice(0, 100));

    addLog({
      action: 'Client Change Request',
      event_type: 'portal_action',
      details: `${existingClient.client_name} requested a details change via the Client Portal${
        changeReq.reason ? ` (${changeReq.reason})` : ''
      }. Waiting for admin review.`,
      order_id: existingClient.order_id,
      client_id: existingClient.id,
      client_name: existingClient.client_name,
      actor: 'Client Portal',
      admin_user_id: `CLIENT-${existingClient.client_id_display}`
    });
  };

  const approveClientChangeRequest = (clientId: string, adminNote?: string) => {
    const existingClient = clients.find(c => c.id === clientId);
    const req = existingClient?.fg_workflow?.change_request;
    if (!existingClient || !req || req.status !== 'pending') return;

    const nowIso = new Date().toISOString();
    const updates: Partial<ClientBooking> = {};
    const p = req.proposed || {};

    if (p.photo_date && p.photo_date !== existingClient.photo_date) {
      updates.photo_date = p.photo_date;
      const parsedYear = Number(p.photo_date.slice(0, 4));
      if (Number.isFinite(parsedYear) && parsedYear >= 2024) {
        updates.booking_year = parsedYear;
      }
    }
    if (p.session_time && p.session_time !== existingClient.session_time) {
      updates.session_time = p.session_time;
    }
    if (p.campus && p.campus !== existingClient.campus) {
      updates.campus = p.campus;
    }
    if (p.photo_location !== undefined && p.photo_location !== existingClient.photo_location) {
      updates.photo_location = p.photo_location;
    }
    if (p.notes !== undefined && p.notes !== existingClient.notes) {
      updates.notes = p.notes;
    }
    if (p.package_name && p.package_name !== existingClient.package_name) {
      updates.package_name = p.package_name;
      const matchedPkg = packages.find(
        pkg => pkg.name.toLowerCase() === p.package_name!.toLowerCase()
      );
      if (matchedPkg) {
        const addonTotal = (existingClient.selected_addons || []).reduce((sum, aid) => {
          const found = addons.find(a => a.id === aid);
          return sum + (found ? found.price : 0);
        }, 0);
        const addonExtraEdits = (existingClient.selected_addons || []).reduce((sum, aid) => {
          const found = addons.find(a => a.id === aid);
          return sum + (found?.edit_quota_addition || 0);
        }, 0);
        updates.package_price = matchedPkg.price;
        updates.total_price = matchedPkg.price + addonTotal;
        updates.edit_quota = matchedPkg.edit_quota + addonExtraEdits;
      }
    }

    updates.fg_workflow = {
      ...(existingClient.fg_workflow || {}),
      change_request: {
        ...req,
        status: 'approved',
        reviewed_at: nowIso,
        admin_note: (adminNote || '').trim() || undefined
      }
    };

    updateClient(clientId, updates);

    addLog({
      action: 'Client Change Approved',
      event_type: 'data_update',
      details: `The admin approved the change request for ${existingClient.client_name}${
        adminNote?.trim() ? ` · Note: ${adminNote.trim()}` : ''
      }.`,
      order_id: existingClient.order_id,
      client_id: existingClient.id,
      client_name: existingClient.client_name
    });
  };

  const rejectClientChangeRequest = (clientId: string, adminNote?: string) => {
    const existingClient = clients.find(c => c.id === clientId);
    const req = existingClient?.fg_workflow?.change_request;
    if (!existingClient || !req || req.status !== 'pending') return;

    const nowIso = new Date().toISOString();
    setClients(prev =>
      prev.map(c =>
        c.id === clientId
          ? {
              ...c,
              fg_workflow: {
                ...(c.fg_workflow || {}),
                change_request: {
                  ...req,
                  status: 'rejected',
                  reviewed_at: nowIso,
                  admin_note: (adminNote || '').trim() || undefined
                }
              },
              updated_at: nowIso
            }
          : c
      )
    );

    addLog({
      action: 'Client Change Declined',
      event_type: 'data_update',
      details: `The admin declined the change request for ${existingClient.client_name}${
        adminNote?.trim() ? ` · Reason: ${adminNote.trim()}` : ''
      }.`,
      order_id: existingClient.order_id,
      client_id: existingClient.id,
      client_name: existingClient.client_name
    });
  };

  // 3. Single-Click "EDITING SELESAI & BUKA FINAL ACCESS" (7 hari kalender)
  const finishEditingAndOpenFinalAccess = (clientId: string) => {
    const client = clients.find(c => c.id === clientId);
    if (!client) return;

    const expiresDate = new Date();
    expiresDate.setDate(expiresDate.getDate() + 7);
    const expiresStr = expiresDate.toISOString().split('T')[0];

    const previousStatus = client.status;

    setClients(prev =>
      prev.map(c => {
        if (c.id === clientId) {
          return {
            ...c,
            status: 'final_access',
            editing_finished: true,
            final_access_expires_at: expiresStr,
            updated_at: new Date().toISOString()
          };
        }
        return c;
      })
    );

    addLog({
      action: 'State Transition',
      event_type: 'state_transition',
      from_status: previousStatus,
      to_status: 'final_access',
      details: `Status changed from ${getAuditStatusLabel(previousStatus)} to Final Access (Access active for 7 days until ${expiresStr})`,
      order_id: client.order_id,
      client_id: client.id,
      client_name: client.client_name
    });
  };

  // 3c. Delete Client from Main Database
  const deleteClient = (clientId: string) => {
    const target = clients.find(c => c.id === clientId);
    if (!target) return;

    queueCalendarDeletion([target]);
    setClients(prev => prev.filter(c => c.id !== clientId));
    setTransactions(prev => prev.filter(t => !isTransactionOfClient(t, target)));
    setNotifications(prev =>
      prev.filter(n => n.client_id !== clientId && n.order_id !== target.order_id)
    );

    addLog({
      action: 'Delete Client',
      event_type: 'data_update',
      details: `Deleted client data ${target.client_name} (${target.order_id}) from the Main Database`,
      order_id: target.order_id,
      client_id: target.id,
      client_name: target.client_name
    });
  };

  // 3d. Bulk Delete Clients from Main Database (satu kali proses + satu catatan log)
  const bulkDeleteClients = (clientIds: string[]): number => {
    const idSet = new Set(clientIds);
    const targets = clients.filter(c => idSet.has(c.id));
    if (targets.length === 0) return 0;
    const orderIdSet = new Set(targets.map(c => c.order_id));

    queueCalendarDeletion(targets);
    setClients(prev => prev.filter(c => !idSet.has(c.id)));
    setTransactions(prev => prev.filter(t => !targets.some(c => isTransactionOfClient(t, c))));
    setNotifications(prev =>
      prev.filter(
        n => !(n.client_id && idSet.has(n.client_id)) && !(n.order_id && orderIdSet.has(n.order_id))
      )
    );

    const names = targets
      .slice(0, 10)
      .map(c => `${c.client_name} (${c.order_id})`)
      .join(', ');
    addLog({
      action: 'Bulk Client Deletion',
      event_type: 'data_update',
      details: `Deleted ${targets.length} clients from the Main Database: ${names}${
        targets.length > 10 ? `, and ${targets.length - 10} other clients` : ''
      }`
    });

    return targets.length;
  };

  // Google Drive Connect / Disconnect actions
  const connectGoogleDrive = async (options: { force?: boolean } = {}): Promise<boolean> => {
    setIsConnectingDrive(true);
    setDriveAuthError(null);
    try {
      const res = await googleDriveSignIn({ force: options.force === true });
      if (res) {
        setDriveUser(res.user);
        setIsDriveConnected(true);
        return true;
      }
      return false;
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Failed to connect the Google Drive account.';
      setDriveAuthError(msg);
      return false;
    } finally {
      setIsConnectingDrive(false);
    }
  };

  const disconnectGoogleDrive = async () => {
    await googleDriveSignOut();
    setDriveUser(null);
    setIsDriveConnected(false);
  };

  // Generate PDF Invoice & upload directly to client's existing Google Drive folder
  const sendInvoiceToClientDrive = async (
    clientId: string,
    overrideClient?: ClientBooking,
    overrideTransactions?: Transaction[]
  ) => {
    const targetClient = overrideClient || clients.find(c => c.id === clientId);
    if (!targetClient) return { ok: false, errorMessage: 'Client not found.' };

    const txSource = overrideTransactions || transactions;
    const pdfBlob = generateInvoicePdfBlob(targetClient, txSource, addons);
    const fileName = buildInvoiceFileName(targetClient);
    const result = await uploadInvoicePdfToDriveFolder({
      folderUrl: targetClient.drive_folder_url,
      fileName,
      pdfBlob
    });

    const nowIso = new Date().toISOString();

    if (result.ok) {
      setClients(prev =>
        prev.map(c =>
          c.id === clientId
            ? {
                ...c,
                invoice_number: targetClient.invoice_number || buildInvoiceNumber(targetClient),
                invoice_issued_at:
                  targetClient.invoice_issued_at || nowIso.split('T')[0],
                invoice_drive_status: 'uploaded',
                invoice_drive_file_id: result.fileId,
                invoice_drive_file_url: result.webViewLink,
                invoice_drive_error: undefined,
                updated_at: nowIso
              }
            : c
        )
      );

      addLog({
        action: 'Invoice Sent to Google Drive',
        event_type: 'payment',
        details: `Invoice ${buildInvoiceNumber(targetClient)} (${fileName}) automatically created and uploaded to the Drive folder ${targetClient.client_name}`,
        order_id: targetClient.order_id,
        client_id: targetClient.id,
        client_name: targetClient.client_name
      });
    } else {
      const statusToSet = result.reason === 'no_token' ? 'pending_drive' : 'error';
      setClients(prev =>
        prev.map(c =>
          c.id === clientId
            ? {
                ...c,
                invoice_number: targetClient.invoice_number || buildInvoiceNumber(targetClient),
                invoice_issued_at:
                  targetClient.invoice_issued_at || nowIso.split('T')[0],
                invoice_drive_status: statusToSet,
                invoice_drive_error: result.errorMessage,
                updated_at: nowIso
              }
            : c
        )
      );

      addLog({
        action:
          result.reason === 'no_token'
            ? 'Invoice Created (Waiting for Drive Connection)'
            : 'Invoice Created (Not Uploaded to Drive)',
        event_type: 'payment',
        details: `Invoice ${buildInvoiceNumber(targetClient)} ready. ${result.errorMessage || ''}`,
        order_id: targetClient.order_id,
        client_id: targetClient.id,
        client_name: targetClient.client_name
      });
    }

    return result;
  };

  // Provision structured client folder: Main Drive / Year / Month / Date / Name Graduation // Campus -> [JPG, Edited Photos, Announcement (mirrored), RAW]
  const provisionClientDriveFolder = async (
    clientId: string,
    overrideClient?: ClientBooking
  ) => {
    const targetClient = overrideClient || clients.find(c => c.id === clientId);
    if (!targetClient) {
      return { ok: false, errorMessage: 'Client not found.' };
    }

    // Satu klien hanya boleh diproses sekali dalam satu waktu (cegah folder Drive dobel)
    autoProvisionedDriveIdsRef.current.add(clientId);
    const inFlight = driveProvisionInFlightRef.current.get(clientId);
    if (inFlight) return inFlight;
    const provisionTask = createStructuredClientDriveFolders({
      client: targetClient,
      mainDriveUrl: driveConfig.main_drive_url,
      announcementTemplateUrl: driveConfig.announcement_template_url
    });
    driveProvisionInFlightRef.current.set(clientId, provisionTask);
    let res: Awaited<typeof provisionTask>;
    try {
      res = await provisionTask;
    } finally {
      driveProvisionInFlightRef.current.delete(clientId);
    }
    // Belum terhubung ke Drive: biarkan sinkron otomatis mencoba lagi setelah Drive tersambung
    if (!res.ok && res.reason === 'no_token') {
      autoProvisionedDriveIdsRef.current.delete(clientId);
    }

    const nowIso = new Date().toISOString();
    if (res.ok && res.clientFolderUrl) {
      setClients(prev =>
        prev.map(c => {
          if (c.id !== clientId) return c;
          const nextSessions =
            Array.isArray(c.sessions) && res.sessionSubfolders?.length
              ? c.sessions.map(s => {
                  const sub = res.sessionSubfolders?.find(x => x.sessionNo === s.session_no);
                  if (!sub) return s;
                  return {
                    ...s,
                    drive_jpg_subfolder_id: sub.jpgId,
                    drive_jpg_subfolder_url: sub.jpgUrl,
                    drive_raw_subfolder_id: sub.rawId,
                    drive_raw_subfolder_url: sub.rawUrl
                  };
                })
              : c.sessions;
          return {
            ...c,
            drive_folder_url: res.clientFolderUrl,
            drive_folder_id: res.clientFolderId,
            drive_jpg_folder_url: res.jpgFolderUrl,
            drive_edited_folder_url: res.editedFolderUrl,
            drive_announcement_folder_url: res.announcementFolderUrl,
            drive_raw_folder_url: res.rawFolderUrl,
            drive_folder_path: res.fullPath,
            drive_announcement_mirrored_count: res.mirroredCount,
            sessions: nextSessions,
            updated_at: nowIso
          };
        })
      );

      addLog({
        action: 'Client Drive Folder Created Automatically',
        event_type: 'data_update',
        details: `Folder structure "${res.fullPath}" (JPG, Edited Photos, Announcement, RAW + ${res.mirroredCount ?? 0} announcement files) created automatically on Booking Confirmed.`,
        order_id: targetClient.order_id,
        client_id: targetClient.id,
        client_name: targetClient.client_name,
        changed_fields: ['Link Drive']
      });
    } else if (res.reason !== 'no_token') {
      addLog({
        action: 'Automatic Drive Folder Creation Failed',
        event_type: 'data_update',
        details: `Failed to create the Drive folder for ${targetClient.client_name}: ${res.errorMessage || 'Check the Drive connection.'}`,
        order_id: targetClient.order_id,
        client_id: targetClient.id,
        client_name: targetClient.client_name
      });
    }

    return res;
  };

  const updateDriveConfig = (updates: Partial<DriveConfigSettings>) => {
    setDriveConfig(prev => ({
      main_drive_url: updates.main_drive_url?.trim() || prev.main_drive_url,
      announcement_template_url:
        updates.announcement_template_url?.trim() || prev.announcement_template_url
    }));
    addLog({
      action: 'Google Drive Settings Updated',
      event_type: 'data_update',
      details: 'Updated the Main Drive link & Announcement template folder.'
    });
  };

  const resetDriveConfig = () => {
    setDriveConfig(DEFAULT_DRIVE_CONFIG);
  };

  // 3b. Verify Full Payment ("Verifikasi Pelunasan (Tandai LUNAS)") + Auto-generate & send Invoice
  const verifyFullPayment = async (clientId: string) => {
    const client = clients.find(c => c.id === clientId);
    if (!client) return null;

    const now = new Date();
    const todayStr = now.toISOString().split('T')[0];
    const nowIso = now.toISOString();
    const targetTotal = client.total_price || client.package_price;
    const remaining = Math.max(0, targetTotal - client.paid_amount);
    const invoiceNo = buildInvoiceNumber(client);

    let nextTransactions = transactions;
    if (remaining > 0) {
      const fullTx: Transaction = {
        id: `tx-${Date.now()}`,
        date: todayStr,
        client_id: client.id,
        client_name: client.client_name,
        order_id: client.order_id,
        type: 'Final Payment',
        amount: remaining,
        payment_method: `Transfer ${BRAND.bank.name} (Verified)`,
        status: 'verified',
        admin_notes: `Final payment verified by Admin · Invoice ${invoiceNo}`,
        created_at: nowIso
      };
      nextTransactions = [fullTx, ...transactions];
      setTransactions(nextTransactions);
    }

    const updatedClient: ClientBooking = {
      ...client,
      paid_amount: targetTotal,
      payment_status: 'PAID' as PaymentStatus,
      invoice_number: invoiceNo,
      invoice_issued_at: client.invoice_issued_at || todayStr,
      invoice_drive_status: client.invoice_drive_status || 'pending_drive',
      updated_at: nowIso
    };

    setClients(prev => prev.map(c => (c.id === clientId ? updatedClient : c)));

    addLog({
      action: 'Verify Final Payment (PAID)',
      event_type: 'payment',
      details: `Final payment of Rp ${remaining.toLocaleString('id-ID')} verified (PAID) & Invoice ${invoiceNo} issued for ${client.client_name}`,
      order_id: client.order_id,
      client_id: client.id,
      client_name: client.client_name
    });

    const driveResult = await sendInvoiceToClientDrive(
      clientId,
      updatedClient,
      nextTransactions
    );
    return { client: updatedClient, driveResult };
  };

  // 3d. Bulk Verify Full Payment + Auto-generate & send Invoices
  const bulkVerifyFullPayment = async (clientIds: string[]) => {
    const idSet = new Set(clientIds);
    const targets = clients.filter(c => idSet.has(c.id));
    if (targets.length === 0) {
      return { totalProcessed: 0, uploadedCount: 0, pendingDriveCount: 0, errorCount: 0 };
    }

    const now = new Date();
    const todayStr = now.toISOString().split('T')[0];
    const nowIso = now.toISOString();

    const newTxs: Transaction[] = [];
    const updatedMap = new Map<string, ClientBooking>();

    targets.forEach((c, idx) => {
      const targetTotal = c.total_price || c.package_price;
      const remaining = Math.max(0, targetTotal - c.paid_amount);
      const invoiceNo = buildInvoiceNumber(c);

      if (remaining > 0) {
        newTxs.push({
          id: `tx-${Date.now()}-${idx}`,
          date: todayStr,
          client_id: c.id,
          client_name: c.client_name,
          order_id: c.order_id,
          type: 'Final Payment',
          amount: remaining,
          payment_method: `Transfer ${BRAND.bank.name} (Verified)`,
          status: 'verified',
          admin_notes: `Bulk final payment verification · Invoice ${invoiceNo}`,
          created_at: nowIso
        });
      }

      updatedMap.set(c.id, {
        ...c,
        paid_amount: targetTotal,
        payment_status: 'PAID' as PaymentStatus,
        invoice_number: invoiceNo,
        invoice_issued_at: c.invoice_issued_at || todayStr,
        invoice_drive_status: c.invoice_drive_status || 'pending_drive',
        updated_at: nowIso
      });
    });

    const nextTransactions = newTxs.length > 0 ? [...newTxs, ...transactions] : transactions;
    if (newTxs.length > 0) {
      setTransactions(nextTransactions);
    }

    setClients(prev => prev.map(c => updatedMap.get(c.id) || c));

    addLog({
      action: 'Bulk Final Payment Verification',
      event_type: 'payment',
      details: `Verified final payment (PAID) & created invoices for ${targets.length} selected clients.`,
      changed_fields: ['Payment Status', 'Invoice']
    });

    let uploadedCount = 0;
    let pendingDriveCount = 0;
    let errorCount = 0;

    for (const updated of updatedMap.values()) {
      const res = await sendInvoiceToClientDrive(updated.id, updated, nextTransactions);
      if (res.ok) {
        uploadedCount += 1;
      } else if (res.reason === 'no_token') {
        pendingDriveCount += 1;
      } else {
        errorCount += 1;
      }
    }

    return {
      totalProcessed: targets.length,
      uploadedCount,
      pendingDriveCount,
      errorCount
    };
  };

  // 3e. Bulk Workflow Stage Transition (High-Season Batch Action)
  const bulkUpdateWorkflowStatus = (
    clientIds: string[],
    targetStatus: 'photo_session' | 'file_uploaded' | 'selection_pending' | 'final_access' | 'completed'
  ) => {
    const idSet = new Set(clientIds);
    const targets = clients.filter(c => idSet.has(c.id));
    if (targets.length === 0) return 0;

    const now = new Date();
    const nowIso = now.toISOString();
    const todayStr = nowIso.split('T')[0];

    const selectionDeadline = new Date();
    selectionDeadline.setDate(selectionDeadline.getDate() + 5);
    const selectionDeadlineStr = selectionDeadline.toISOString().split('T')[0];

    const finalExpires = new Date();
    finalExpires.setDate(finalExpires.getDate() + 7);
    const finalExpiresStr = finalExpires.toISOString().split('T')[0];

    const autoTxs: Transaction[] = [];
    const settledMap = new Map<string, ClientBooking>();

    if (targetStatus === 'file_uploaded') {
      targets.forEach((c, idx) => {
        const targetTotal = c.total_price || c.package_price;
        const remaining = Math.max(0, targetTotal - c.paid_amount);
        const invoiceNo = buildInvoiceNumber(c);
        if (c.payment_status !== 'PAID' && remaining > 0) {
          autoTxs.push({
            id: `tx-auto-bulk-${Date.now()}-${idx}`,
            date: todayStr,
            client_id: c.id,
            client_name: c.client_name,
            order_id: c.order_id,
            type: 'Final Payment',
            amount: remaining,
            payment_method: 'Automatic Final Payment (03 Photo Gallery)',
            status: 'verified',
            admin_notes: `Automatic final payment on bulk update to 03 Photo Gallery · Invoice ${invoiceNo}`,
            created_at: nowIso
          });
        }
        settledMap.set(c.id, {
          ...c,
          status: 'file_uploaded',
          file_uploaded: true,
          paid_amount: targetTotal,
          payment_status: 'PAID' as PaymentStatus,
          invoice_number: invoiceNo,
          invoice_issued_at: c.invoice_issued_at || todayStr,
          invoice_drive_status:
            c.invoice_drive_status === 'uploaded' ? 'uploaded' : 'pending_drive',
          updated_at: nowIso
        });
      });
    }

    const nextTransactions = autoTxs.length > 0 ? [...autoTxs, ...transactions] : transactions;
    if (autoTxs.length > 0) {
      setTransactions(nextTransactions);
    }

    setClients(prev =>
      prev.map(c => {
        if (!idSet.has(c.id)) return c;
        if (targetStatus === 'file_uploaded') {
          return settledMap.get(c.id) || c;
        }
        const patch: Partial<ClientBooking> = {
          status: targetStatus,
          updated_at: nowIso
        };
        if (targetStatus === 'selection_pending') {
          patch.file_uploaded = true;
          patch.selection_deadline = c.selection_deadline || selectionDeadlineStr;
        } else if (targetStatus === 'final_access') {
          patch.editing_finished = true;
          patch.final_access_expires_at = c.final_access_expires_at || finalExpiresStr;
        }
        return { ...c, ...patch };
      })
    );

    if (targetStatus === 'file_uploaded') {
      targets.forEach(c => {
        void lockClientGallerySubfoldersToViewer(c).then(lockRes =>
          handleDriveLockResult(c, lockRes)
        );
        const settled = settledMap.get(c.id);
        if (settled && c.invoice_drive_status !== 'uploaded' && !c.invoice_drive_file_id) {
          autoInvoicedClientIdsRef.current.add(c.id);
          void sendInvoiceToClientDrive(c.id, settled, nextTransactions);
        }
      });
    }

    const toLabel = getAuditStatusLabel(targetStatus);
    addLog({
      action: `Bulk Update → ${toLabel}`,
      event_type: 'state_transition',
      to_status: targetStatus,
      details: `Updated stage of ${targets.length} selected clients to ${toLabel}.`
    });

    return targets.length;
  };

  // 3f. Bulk Assign Photographer (FG)
  const bulkAssignPhotographer = (clientIds: string[], photographerName: string) => {
    const idSet = new Set(clientIds);
    const cleanedFg = photographerName.trim();
    if (!cleanedFg) return 0;

    const targets = clients.filter(c => idSet.has(c.id));
    if (targets.length === 0) return 0;

    const nowIso = new Date().toISOString();
    setClients(prev =>
      prev.map(c =>
        idSet.has(c.id) ? { ...c, photographer: cleanedFg, updated_at: nowIso } : c
      )
    );

    addLog({
      action: 'Bulk Photographer Assignment',
      event_type: 'data_update',
      details: `Assigned photographer ${cleanedFg} to ${targets.length} selected clients.`,
      changed_fields: ['Photographer']
    });

    return targets.length;
  };

  /** Hapus transaksi milik klien yang sudah tidak ada (sisa penghapusan klien versi lama). */
  const removeOrphanTransactions = (): number => {
    const orphans = findOrphanTransactions(transactions, clients);
    if (orphans.length === 0) return 0;
    const orphanIds = new Set(orphans.map(t => t.id));
    setTransactions(prev => prev.filter(t => !orphanIds.has(t.id)));
    const total = orphans.reduce((sum, t) => sum + Number(t.amount || 0), 0);
    addLog({
      action: 'Clean Up Deleted Clients\' Transactions',
      event_type: 'payment',
      details: `Deleted ${orphans.length} transactions (total Rp ${total.toLocaleString('id-ID')}) belonging to deleted clients: ${orphans
        .slice(0, 10)
        .map(t => `${t.type} ${t.client_name} (${t.order_id})`)
        .join(', ')}`
    });
    return orphans.length;
  };

  // 4. Record New Transaction
  const addTransaction = (newTx: Omit<Transaction, 'id' | 'created_at'>) => {
    const fullTx: Transaction = {
      ...newTx,
      id: `tx-${Date.now()}`,
      created_at: new Date().toISOString()
    };
    setTransactions(prev => [fullTx, ...prev]);

    const client = clients.find(
      c => c.id === newTx.client_id || c.order_id === newTx.order_id
    );

    if (newTx.status === 'verified' && client) {
      const clientTxTotal =
        transactions
          .filter(
            t =>
              isTransactionOfClient(t, client) &&
              t.status === 'verified'
          )
          .reduce((sum, t) => sum + t.amount, 0) + newTx.amount;

      const targetTotal = client.total_price || client.package_price;
      const isLunas = clientTxTotal >= targetTotal;
      const todayStr = new Date().toISOString().split('T')[0];
      const invoiceNo = buildInvoiceNumber(client);
      setClients(prev =>
        prev.map(c => {
          if (c.id === client.id) {
            return {
              ...c,
              paid_amount: clientTxTotal,
              payment_status: isLunas ? ('PAID' as PaymentStatus) : ('DP' as PaymentStatus),
              ...(isLunas
                ? {
                    invoice_number: c.invoice_number || invoiceNo,
                    invoice_issued_at: c.invoice_issued_at || todayStr,
                    invoice_drive_status: c.invoice_drive_status || 'pending_drive'
                  }
                : {})
            };
          }
          return c;
        })
      );
    }

    if (newTx.status === 'pending') {
      const paymentNotif: SystemNotification = {
        id: `notif-${Date.now()}`,
        type: 'payment_pending',
        title: 'Payment Awaiting Verification',
        message: `Transaction ${newTx.type} of Rp ${newTx.amount.toLocaleString('id-ID')} of ${newTx.client_name} needs verification.`,
        timestamp: new Date().toISOString(),
        read: false,
        order_id: newTx.order_id,
        client_id: client?.id
      };
      setNotifications(prev => [paymentNotif, ...prev]);
    }

    addLog({
      action: 'Record Transaction',
      event_type: 'payment',
      details: `Transaction ${newTx.type} of Rp ${newTx.amount.toLocaleString('id-ID')} to ${newTx.client_name}`,
      order_id: newTx.order_id,
      client_id: client?.id,
      client_name: newTx.client_name
    });
  };

  // 5. Add New Booking Request
  const addBookingRequest = (
    formData: Omit<BookingRequest, 'id' | 'created_at' | 'expires_at' | 'dp_verified' | 'status'>
  ) => {
    const now = new Date();
    const expires = new Date();
    expires.setDate(now.getDate() + 3);

    const newReq: BookingRequest = {
      ...formData,
      id: `req-${Date.now()}`,
      status: 'new',
      created_at: now.toISOString(),
      expires_at: expires.toISOString(),
      dp_verified: false,
      warning_duplicate: clients.some(c => c.phone === formData.phone)
    };

    setRequests(prev => [newReq, ...prev]);

    const newNotif: SystemNotification = {
      id: `notif-${Date.now()}`,
      type: 'booking_request',
      title: 'New Booking Request',
      message: `${formData.client_name} (${formData.package_name} - ${formData.campus}) is waiting for Rp 100.000 deposit confirmation.`,
      timestamp: now.toISOString(),
      read: false
    };
    setNotifications(prev => [newNotif, ...prev]);

    addLog({
      action: 'Booking Request Received',
      event_type: 'booking',
      details: `New booking request from ${formData.client_name} (${formData.campus})`
    });
    return newReq;
  };

  const markNotificationRead = (notifId: string) => {
    setNotifications(prev =>
      prev.map(n => (n.id === notifId ? { ...n, read: true } : n))
    );
  };

  const markAllNotificationsRead = () => {
    setNotifications(prev => prev.map(n => ({ ...n, read: true })));
  };

  const deleteNotification = (notifId: string) => {
    setNotifications(prev => prev.filter(n => n.id !== notifId));
  };

  const clearAllNotifications = () => {
    setNotifications([]);
  };

  // 6. Settings CRUD: Photographers, Packages, Message Templates
  const addPhotographer = (name: string, profile?: PhotographerProfile): boolean => {
    const cleaned = name.trim();
    if (!cleaned) return false;
    if (photographers.some(fg => fg.toLowerCase() === cleaned.toLowerCase())) return false;
    setPhotographers(prev => [...prev, cleaned]);
    if (profile) {
      setPhotographerProfiles(prev => ({ ...prev, [cleaned]: cleanProfile(profile) }));
    }
    addLog({
      action: 'Add Photographer',
      event_type: 'data_update',
      details: `Added a new photographer to the official list: ${cleaned}`
    });
    return true;
  };

  const updatePhotographer = (oldName: string, newName: string): boolean => {
    const cleaned = newName.trim();
    if (!cleaned) return false;
    if (
      oldName.toLowerCase() !== cleaned.toLowerCase() &&
      photographers.some(fg => fg.toLowerCase() === cleaned.toLowerCase())
    ) {
      return false;
    }
    setPhotographers(prev => prev.map(fg => (fg === oldName ? cleaned : fg)));
    setPhotographerProfiles(prev => {
      if (oldName === cleaned || !prev[oldName]) return prev;
      const next = { ...prev, [cleaned]: prev[oldName] };
      delete next[oldName];
      return next;
    });
    setClients(prev =>
      prev.map(c => (c.photographer === oldName ? { ...c, photographer: cleaned } : c))
    );
    addLog({
      action: 'Edit Photographer Name',
      event_type: 'data_update',
      details: `Renamed photographer ${oldName} to ${cleaned}`
    });
    return true;
  };

  const cleanProfile = (
    profile: PhotographerProfile,
    fallbackPayouts?: FreelancePayoutItem[],
    fallbackPassword?: string
  ): PhotographerProfile => {
    const feePerHour = Math.max(0, Math.round(Number(profile.fee_per_hour || 0)));
    const halfMode: 'percent_50' | 'fixed' | undefined =
      feePerHour > 0 ? (profile.half_hour_mode === 'fixed' ? 'fixed' : 'percent_50') : undefined;
    const halfFixed =
      halfMode === 'fixed' ? Math.max(0, Math.round(Number(profile.fee_half_hour_fixed || 0))) : undefined;
    const payouts = profile.payouts !== undefined ? profile.payouts : fallbackPayouts;
    const rawPass =
      profile.portal_password !== undefined
        ? profile.portal_password
        : profile.password !== undefined
        ? profile.password
        : fallbackPassword;
    const cleanPass = (rawPass || '').trim() || undefined;
    return {
      nickname: profile.nickname?.trim() || undefined,
      email: profile.email?.trim().toLowerCase() || undefined,
      whatsapp: profile.whatsapp?.trim() || undefined,
      portal_password: cleanPass,
      calendar_enabled: Boolean(profile.calendar_enabled && profile.email?.trim()),
      fee_per_hour: feePerHour > 0 ? feePerHour : undefined,
      half_hour_mode: halfMode,
      fee_half_hour_fixed: halfFixed && halfFixed > 0 ? halfFixed : undefined,
      payouts: Array.isArray(payouts) && payouts.length > 0 ? payouts : undefined
    };
  };

  const updatePhotographerProfile = (name: string, profile: PhotographerProfile) => {
    const prevProfile = photographerProfiles[name] || {};
    const prevPassword = (prevProfile.portal_password || prevProfile.password || '').trim() || undefined;
    const next = cleanProfile(profile, prevProfile.payouts, prevPassword);
    setPhotographerProfiles(prev => ({ ...prev, [name]: next }));
    if (
      prevProfile.nickname !== next.nickname ||
      prevProfile.email !== next.email ||
      Boolean(prevProfile.calendar_enabled) !== Boolean(next.calendar_enabled) ||
      prevProfile.whatsapp !== next.whatsapp ||
      prevPassword !== next.portal_password ||
      Number(prevProfile.fee_per_hour || 0) !== Number(next.fee_per_hour || 0) ||
      prevProfile.half_hour_mode !== next.half_hour_mode ||
      Number(prevProfile.fee_half_hour_fixed || 0) !== Number(next.fee_half_hour_fixed || 0)
    ) {
      addLog({
        action: 'Photographer Contact Updated',
        event_type: 'data_update',
        details: `Updated ${name}: email ${next.email || '-'}, fee/hour ${
          next.fee_per_hour ? `Rp ${next.fee_per_hour.toLocaleString('id-ID')}` : 'Owner/Rp 0'
        }, Google Calendar ${next.calendar_enabled ? 'on' : 'off'}.`
      });
    }
  };

  const addFreelancePayout = (
    fgName: string,
    payout: Omit<FreelancePayoutItem, 'id' | 'created_at'>
  ) => {
    const amount = Math.max(0, Math.round(Number(payout.amount || 0)));
    if (!fgName.trim() || amount <= 0) return;
    const item: FreelancePayoutItem = {
      ...payout,
      amount,
      id: `fp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      created_at: new Date().toISOString()
    };
    setPhotographerProfiles(prev => {
      const existing = prev[fgName] || {};
      const nextPayouts = [item, ...(existing.payouts || [])];
      return {
        ...prev,
        [fgName]: { ...existing, payouts: nextPayouts }
      };
    });
    addLog({
      action: 'Freelance Payment Recorded',
      event_type: 'payment',
      details: `Freelance fee transfer to ${fgName} of Rp ${amount.toLocaleString('id-ID')} (${
        payout.payment_method || 'Bank Transfer'
      })${payout.notes ? ` · ${payout.notes}` : ''}.`
    });
  };

  const deleteFreelancePayout = (fgName: string, payoutId: string) => {
    setPhotographerProfiles(prev => {
      const existing = prev[fgName];
      if (!existing?.payouts) return prev;
      const nextPayouts = existing.payouts.filter(p => p.id !== payoutId);
      return {
        ...prev,
        [fgName]: {
          ...existing,
          payouts: nextPayouts.length > 0 ? nextPayouts : undefined
        }
      };
    });
    addLog({
      action: 'Delete Freelance Payment Record',
      event_type: 'payment',
      details: `Deleted 1 freelance transfer record for ${fgName}.`
    });
  };

  const deletePhotographer = (name: string) => {
    setPhotographers(prev => prev.filter(fg => fg !== name));
    setPhotographerProfiles(prev => {
      if (!prev[name]) return prev;
      const next = { ...prev };
      delete next[name];
      return next;
    });
    addLog({
      action: 'Delete Photographer',
      event_type: 'data_update',
      details: `Removed photographer ${name} from the selection list`
    });
  };

  const addPackage = (pkg: Omit<PackagePlan, 'id'>): PackagePlan => {
    const prefix = pkg.region === 'malang' ? 'mlg' : 'sby';
    const newPkg: PackagePlan = {
      ...pkg,
      id: `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`
    };
    setPackages(prev => [...prev, newPkg]);
    addLog({
      action: 'Add New Package',
      event_type: 'data_update',
      details: `Added new package "${newPkg.name}" (${newPkg.region.toUpperCase()}): Rp ${newPkg.price.toLocaleString('id-ID')} · ${newPkg.edit_quota} Edited Photos`
    });
    return newPkg;
  };

  const updatePackage = (pkgId: string, updates: Partial<PackagePlan>) => {
    const target = packages.find(p => p.id === pkgId);
    if (!target) return;
    setPackages(prev =>
      prev.map(p => (p.id === pkgId ? { ...p, ...updates } : p))
    );
    addLog({
      action: 'Package Price / Details Updated',
      event_type: 'data_update',
      details: `Updated package ${updates.name ?? target.name} (${target.region.toUpperCase()}): Rp ${(updates.price ?? target.price).toLocaleString('id-ID')} · ${updates.edit_quota ?? target.edit_quota} Photos`
    });
  };

  const deletePackage = (pkgId: string) => {
    const target = packages.find(p => p.id === pkgId);
    if (!target) return;
    setPackages(prev => prev.filter(p => p.id !== pkgId));
    addLog({
      action: 'Delete Package',
      event_type: 'data_update',
      details: `Deleted package "${target.name}" (${target.region.toUpperCase()}) from the package list`
    });
  };

  const reorderPackages = (region: 'malang' | 'surabaya', orderedIds: string[]) => {
    setPackages(prev => {
      const regionPkgs = prev.filter(p => p.region === region);
      const otherPkgs = prev.filter(p => p.region !== region);
      const byId = new Map(regionPkgs.map(p => [p.id, p]));
      const reordered: PackagePlan[] = [];
      for (const id of orderedIds) {
        const found = byId.get(id);
        if (found) {
          reordered.push(found);
          byId.delete(id);
        }
      }
      // Sertakan sisa paket bila ada
      for (const rem of byId.values()) reordered.push(rem);
      return region === 'malang' ? [...reordered, ...otherPkgs] : [...otherPkgs, ...reordered];
    });
  };

  const addAddon = (addon: Omit<AddOnItem, 'id'>): AddOnItem => {
    const newAddon: AddOnItem = {
      ...addon,
      id: `addon-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`
    };
    setAddons(prev => [...prev, newAddon]);
    addLog({
      action: 'Add New Add-on',
      event_type: 'data_update',
      details: `Added add-on "${newAddon.name}": Rp ${newAddon.price.toLocaleString('id-ID')}${
        newAddon.edit_quota_addition ? ` (+${newAddon.edit_quota_addition} Edited Photos)` : ''
      }`
    });
    return newAddon;
  };

  const updateAddon = (addonId: string, updates: Partial<AddOnItem>) => {
    const target = addons.find(a => a.id === addonId);
    if (!target) return;
    setAddons(prev =>
      prev.map(a => (a.id === addonId ? { ...a, ...updates } : a))
    );
    addLog({
      action: 'Add-on Details Updated',
      event_type: 'data_update',
      details: `Updated add-on "${updates.name ?? target.name}": Rp ${(updates.price ?? target.price).toLocaleString('id-ID')}`
    });
  };

  const deleteAddon = (addonId: string) => {
    const target = addons.find(a => a.id === addonId);
    if (!target) return;
    setAddons(prev => prev.filter(a => a.id !== addonId));
    addLog({
      action: 'Delete Add-on',
      event_type: 'data_update',
      details: `Deleted add-on "${target.name}" from the service list`
    });
  };

  const updateMessageTemplates = (updates: Partial<MessageTemplates>) => {
    setMessageTemplates(prev => ({ ...prev, ...updates }));
    addLog({
      action: 'Update Message Template',
      event_type: 'data_update',
      details: 'Updated WhatsApp communication / client confirmation message templates'
    });
  };

  const resetMessageTemplates = () => {
    // Reset hanya mengembalikan teks template; nomor WhatsApp admin tetap dipertahankan.
    setMessageTemplates(prev => ({ ...DEFAULT_MESSAGE_TEMPLATES, admin_whatsapp: prev.admin_whatsapp }));
    addLog({
      action: 'Reset Message Template',
      event_type: 'data_update',
      details: 'Restored all message templates to the Analogi Pict default format'
    });
  };

  // 7. Reset Data back to factory defaults
  const resetToFactoryDefaults = () => {
    localStorage.clear();
    localStorage.setItem(STORAGE_KEYS.SAMPLE_25_SEEDED, 'true');
    setClients(INITIAL_CLIENTS);
    setRequests(INITIAL_REQUESTS);
    setTransactions(INITIAL_TRANSACTIONS);
    setPackages(INITIAL_PACKAGES);
    setAddons(INITIAL_ADDONS);
    setLogs(INITIAL_ACTIVITY_LOGS);
    setNotifications(INITIAL_NOTIFICATIONS);
    setPhotographers(DEFAULT_PHOTOGRAPHERS);
    setMessageTemplates(DEFAULT_MESSAGE_TEMPLATES);
    setDriveConfig(DEFAULT_DRIVE_CONFIG);
    setSelectedYear(new Date().getFullYear());
  };
  const ingestLocalRequest = (req: BookingRequest) => {
    setRequests(prev => (prev.some(r => r.id === req.id) ? prev : [req, ...prev]));
  };
  const clearAllOperationalData = () => {
    setClients([]);
    setRequests([]);
    setTransactions([]);
    setNotifications([]);
    setLogs([
      {
        id: `log-${Date.now()}`,
        timestamp: new Date().toISOString().replace('T', ' ').slice(0, 19),
        action: 'Clear All Data',
        actor: activeAdmin.name,
        admin_user_id: activeAdmin.id,
        event_type: 'data_update',
        details: 'All client, booking request, transaction, and notification data was cleared.'
      }
    ]);
  };

  // 8. Import / Restore Backup JSON (Phase 2)
  const importBackupPayload = (rawBackup: any): { ok: boolean; message: string } => {
    const payload = rawBackup?.data && typeof rawBackup.data === 'object' ? rawBackup.data : rawBackup;
    if (!payload || !Array.isArray(payload.clients) || !Array.isArray(payload.packages)) {
      return {
        ok: false,
        message: 'Invalid backup file format. Make sure you use a JSON file exported from Analogi Pict.'
      };
    }

    const nextClients = payload.clients as ClientBooking[];
    const nextRequests = Array.isArray(payload.requests) ? (payload.requests as BookingRequest[]) : [];
    const nextTransactions = Array.isArray(payload.transactions)
      ? (payload.transactions as Transaction[])
      : [];
    const nextPackages = payload.packages as PackagePlan[];
    const nextAddons = Array.isArray(payload.addons) ? (payload.addons as AddOnItem[]) : addons;
    const nextLogs = Array.isArray(payload.logs) ? (payload.logs as ActivityLogItem[]) : logs;
    const nextPhotographers =
      Array.isArray(payload.photographers) && payload.photographers.length > 0
        ? (payload.photographers as string[])
        : photographers;
    const nextProfiles: PhotographerProfiles =
      payload.photographerProfiles && typeof payload.photographerProfiles === 'object'
        ? (payload.photographerProfiles as PhotographerProfiles)
        : photographerProfiles;
    const nextTemplates =
      payload.messageTemplates && typeof payload.messageTemplates === 'object'
        ? upgradeMessageTemplates(payload.messageTemplates as Partial<MessageTemplates>)
        : messageTemplates;
    const nextDriveConfig =
      payload.driveConfig && typeof payload.driveConfig === 'object'
        ? {
            main_drive_url: payload.driveConfig.main_drive_url || DEFAULT_MAIN_DRIVE_URL,
            announcement_template_url:
              payload.driveConfig.announcement_template_url || DEFAULT_ANNOUNCEMENT_TEMPLATE_URL
          }
        : driveConfig;

    setClients(nextClients);
    setRequests(nextRequests);
    setTransactions(nextTransactions);
    setPackages(nextPackages);
    setAddons(nextAddons);
    setPhotographers(nextPhotographers);
    setPhotographerProfiles(nextProfiles);
    setMessageTemplates(nextTemplates);
    setDriveConfig(nextDriveConfig);
    setLogs([
      {
        id: `log-${Date.now()}`,
        timestamp: new Date().toISOString(),
        action: 'Restore Backup JSON',
        actor: activeAdmin.name,
        admin_user_id: activeAdmin.id,
        event_type: 'data_update',
        details: `Successfully restored ${nextClients.length} client records and ${nextTransactions.length} transactions from the JSON backup file.`
      },
      ...nextLogs
    ]);

    return {
      ok: true,
      message: `Backup restored: ${nextClients.length} clients & ${nextTransactions.length} transactions.`
    };
  };

  // Perbaikan sekali jalan: klien yang tanggal fotonya sudah di tahun lain tetapi masih tercatat
  // di tahun lama (data sebelum perbaikan ini) dipindah ke tahun tanggal fotonya.
  useEffect(() => {
    if (!hasHydrated) return;
    const mismatched = clients.filter(c => {
      const y = yearFromPhotoDate(c.photo_date);
      return y !== null && y !== c.booking_year;
    });
    if (mismatched.length === 0) return;
    const nowIso = new Date().toISOString();
    setClients(prev =>
      prev.map(c => {
        const y = yearFromPhotoDate(c.photo_date);
        return y !== null && y !== c.booking_year ? { ...c, booking_year: y, updated_at: nowIso } : c;
      })
    );
  }, [clients, hasHydrated]);

  // =====================================================================
  // Email otomatis ke klien (4 email). Email "Booking Dikonfirmasi" dikirim langsung
  // dari confirmBookingRequest; tiga lainnya dipicu dari perubahan status apa pun
  // jalurnya: tombol admin, Portal FG, Portal Klien, update massal.
  //   1. Pengingat pelunasan  : H-1 jam 12.00 WIB (utama lewat Vercel Cron;
  //                             di sini sebagai cadangan, mis. booking mendadak)
  //   2. Foto siap dipilih    : saat masuk 03 Photo Gallery
  //   3. Hasil edit siap      : saat masuk 06 Final Access
  // Tiap email hanya terkirim otomatis sekali (lihat email_logs).
  // =====================================================================
  const lastStatusRef = useRef<Map<string, ClientBooking['status']>>(new Map());
  const autoEmailInFlightRef = useRef<Set<string>>(new Set());
  const [autoEmailTick, setAutoEmailTick] = useState(0);
  useEffect(() => {
    const t = window.setInterval(() => setAutoEmailTick(n => n + 1), 5 * 60 * 1000);
    return () => window.clearInterval(t);
  }, []);
  useEffect(() => {
    if (!hasHydrated || !isAdminAuthenticated) return;
    const seen = lastStatusRef.current;
    const firstRun = seen.size === 0;
    const nowMs = Date.now();
    const todayWib = new Date(nowMs + 7 * 3600 * 1000).toISOString().slice(0, 10);

    const trySend = (c: ClientBooking, stage: ClientEmailStage) => {
      const key = `${c.id}:${stage}`;
      if (autoEmailInFlightRef.current.has(key)) return;
      if (c.fg_workflow?.email_logs?.[stage]?.status === 'sent') return;
      const email = (c.email || c.fg_workflow?._client_email || '').trim();
      if (!email) return;
      autoEmailInFlightRef.current.add(key);
      void sendClientStageEmail(c.id, stage, c);
    };

    clients.forEach(c => {
      const prev = seen.get(c.id);
      seen.set(c.id, c.status);

      // Cadangan pengingat pelunasan: sudah lewat H-1 jam 12.00 WIB, sesi belum lewat
      if (
        c.status === 'confirmed' &&
        c.payment_status !== 'PAID' &&
        !c.fg_workflow?.payment_proof &&
        /^\d{4}-\d{2}-\d{2}/.test(c.photo_date || '')
      ) {
        const photoDay = c.photo_date.slice(0, 10);
        const [y, m, d] = photoDay.split('-').map(Number);
        // Cron Vercel (paket Hobby) jalan kapan saja antara 12.00-12.59 WIB; cadangan dari
        // browser admin baru aktif 13.15 WIB agar tidak mendahului cron server
        const reminderAtMs = Date.UTC(y, m - 1, d - 1, 6, 15, 0);
        if (nowMs >= reminderAtMs && photoDay >= todayWib) trySend(c, 'pelunasan');
      }

      if (firstRun || prev === undefined || prev === c.status) return;
      const enteredGallery =
        c.status === 'file_uploaded' ||
        (c.status === 'selection_pending' && (prev === 'confirmed' || prev === 'photo_session'));
      if (enteredGallery) trySend(c, 'foto_siap');
      if (c.status === 'final_access') trySend(c, 'edit_selesai');
    });
  }, [clients, hasHydrated, isAdminAuthenticated, autoEmailTick]);

  return {
    syncStatus,
    syncError,
    lastSyncedAt,
    retrySync: () => setSyncRetryTick(t => t + 1),
    selectedYear,
    setSelectedYear,
    activeAdmin,
    clients,
    requests,
    transactions,
    packages,
    addons,
    logs,
    notifications,
    photographers,
    photographerProfiles,
    updatePhotographerProfile,
    addFreelancePayout,
    deleteFreelancePayout,
    fgAutomationStatus,
    fgBoardKeyMissing,
    runFgAutomationNow,
    markRawCompleteManually,
    messageTemplates,
    driveConfig,
    driveUser,
    isDriveConnected,
    isConnectingDrive,
    driveAuthError,
    clearDriveAuthError: () => setDriveAuthError(null),
    connectGoogleDrive,
    disconnectGoogleDrive,
    sendInvoiceToClientDrive,
    provisionClientDriveFolder,
    updateDriveConfig,
    resetDriveConfig,
    getClientDrivePathPreview: buildClientDrivePathParts,
    markNotificationRead,
    markAllNotificationsRead,
    deleteNotification,
    clearAllNotifications,
    confirmBookingRequest,
    rejectBookingRequest,
    updateClient,
    sendClientStageEmail,
    submitClientChangeRequest,
    approveClientChangeRequest,
    rejectClientChangeRequest,
    deleteClient,
    finishEditingAndOpenFinalAccess,
    verifyFullPayment,
    bulkVerifyFullPayment,
    bulkUpdateWorkflowStatus,
    bulkAssignPhotographer,
    bulkDeleteClients,
    addTransaction,
    removeOrphanTransactions,
    addBookingRequest,
    addPhotographer,
    updatePhotographer,
    deletePhotographer,
    addPackage,
    updatePackage,
    deletePackage,
    reorderPackages,
    addAddon,
    updateAddon,
    deleteAddon,
    updateMessageTemplates,
    resetMessageTemplates,
    resetToFactoryDefaults,
    clearAllOperationalData,
    ingestLocalRequest,
    importBackupPayload,
    refreshFromServer,
    setClients,
    setRequests
  };
}
