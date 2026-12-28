import { runDriveBackup, getLastBackupAt, getBackupFolderUrl } from '../../services/driveBackup';
import { ChatbotFaqLogPanel } from './ChatbotFaqLogPanel';
import React, { useState, useEffect } from 'react';
import {
  Settings,
  Package,
  Layers,
  Clock,
  MessageSquare,
  Download,
  RotateCcw,
  Check,
  Shield,
  Camera,
  Edit3,
  Plus,
  Trash2,
  Save,
  X,
  FolderOpen,
  Folder,
  ChevronRight,
  ChevronDown,
  ArrowLeft,
  ExternalLink,
  AlertTriangle,
  FileText,
  Upload,
  Phone,
  GripVertical,
  ArrowUp,
  ArrowDown,
  Palette
} from 'lucide-react';
import {
  PackagePlan,
  AddOnItem,
  Region,
  MessageTemplates,
  DriveConfigSettings,
  PhotographerProfile,
  PhotographerProfiles
} from '../../types';
import { formatRupiah } from '../../utils/formatters';
import { GoogleDriveButton } from '../common/GoogleDriveButton';
import { PhotographerTeamPanel, type FgAutomationStatusView } from './PhotographerTeamPanel';
import {
  DEFAULT_ADMIN_WHATSAPP,
  formatWhatsappDisplay,
  isValidWhatsapp,
  normalizeWhatsapp
} from '../../utils/adminContact';
import { buildWhatsAppLink } from '../../utils/formatters';
import { DEFAULT_FG_H1_TEMPLATE } from '../../utils/fgMessages';
import { BRAND, CUSTOM_IMAGE_SPECS } from '../../config/brand';
import { ImageCropUploader } from './ImageCropUploader';

interface SettingsViewProps {
  packages: PackagePlan[];
  addons: AddOnItem[];
  photographers: string[];
  photographerProfiles: PhotographerProfiles;
  fgAutomationStatus: FgAutomationStatusView;
  messageTemplates: MessageTemplates;
  driveConfig: DriveConfigSettings;
  isDriveConnected: boolean;
  driveUserEmail?: string | null;
  isConnectingDrive?: boolean;
  driveAuthError?: string | null;
  selectedYear: number;
  onAddPackage: (pkg: Omit<PackagePlan, 'id'>) => PackagePlan;
  onUpdatePackage: (pkgId: string, updates: Partial<PackagePlan>) => void;
  onDeletePackage: (pkgId: string) => void;
  onReorderPackages?: (region: Region, orderedIds: string[]) => void;
  onAddAddon: (addon: Omit<AddOnItem, 'id'>) => AddOnItem;
  onUpdateAddon: (addonId: string, updates: Partial<AddOnItem>) => void;
  onDeleteAddon: (addonId: string) => void;
  onAddPhotographer: (name: string, profile?: PhotographerProfile) => boolean;
  onUpdatePhotographer: (oldName: string, newName: string) => boolean;
  onUpdatePhotographerProfile: (name: string, profile: PhotographerProfile) => void;
  onDeletePhotographer: (name: string) => void;
  onRegeneratePortalPassword?: (name: string) => string;
  onEnsurePortalPasswords?: () => number;
  onReconnectGoogle: () => void;
  onClearAllData?: () => void;
  onRunFgAutomationNow: () => void;
  onUpdateMessageTemplates: (updates: Partial<MessageTemplates>) => void;
  onResetMessageTemplates: () => void;
  onUpdateDriveConfig: (updates: Partial<DriveConfigSettings>) => void;
  onResetDriveConfig: () => void;
  onDriveSignIn: () => void;
  onDriveSignOut: () => void;
  onResetToDefaults: () => void;
  onImportBackup?: (rawBackup: any) => { ok: boolean; message: string };
  fullDataPayload: any;
}

type SettingsFolderId =
  | 'packages'
  | 'addons'
  | 'photographers'
  | 'rules'
  | 'templates'
  | 'whatsapp'
  | 'backup'
  | 'drive';

export const SettingsView: React.FC<SettingsViewProps> = ({
  packages,
  addons,
  photographers,
  photographerProfiles,
  fgAutomationStatus,
  messageTemplates,
  driveConfig,
  isDriveConnected,
  driveUserEmail,
  isConnectingDrive = false,
  driveAuthError,
  selectedYear,
  onAddPackage,
  onUpdatePackage,
  onDeletePackage,
  onReorderPackages,
  onAddAddon,
  onUpdateAddon,
  onDeleteAddon,
  onAddPhotographer,
  onUpdatePhotographer,
  onUpdatePhotographerProfile,
  onDeletePhotographer,
  onRegeneratePortalPassword,
  onEnsurePortalPasswords,
  onReconnectGoogle,
  onRunFgAutomationNow,
  onUpdateMessageTemplates,
  onResetMessageTemplates,
  onUpdateDriveConfig,
  onResetDriveConfig,
  onDriveSignIn,
  onDriveSignOut,
  onResetToDefaults,
  onClearAllData,
  onImportBackup,
  fullDataPayload
}) => {
  // Folder-based navigation: null = ringkas root directory
  const [activeFolder, setActiveFolder] = useState<SettingsFolderId | null>(null);

  const [activeRegion, setActiveRegion] = useState<Region>('malang');
  const [downloadSuccess, setDownloadSuccess] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [importStatus, setImportStatus] = useState<{ ok: boolean; message: string } | null>(null);

  // Package edit & create states
  const [editingPkgId, setEditingPkgId] = useState<string | null>(null);
  const [pkgNameInput, setPkgNameInput] = useState<string>('');
  const [pkgPriceInput, setPkgPriceInput] = useState<string>('');
  const [pkgQuotaInput, setPkgQuotaInput] = useState<string>('');
  const [pkgDescInput, setPkgDescInput] = useState<string>('');
  const [pkgSavedId, setPkgSavedId] = useState<string | null>(null);
  const [confirmDeletePkgId, setConfirmDeletePkgId] = useState<string | null>(null);

  const [isCreatingPkg, setIsCreatingPkg] = useState(false);
  const [newPkgName, setNewPkgName] = useState('');
  const [newPkgRegion, setNewPkgRegion] = useState<Region>('malang');
  const [newPkgPrice, setNewPkgPrice] = useState('350000');
  const [newPkgQuota, setNewPkgQuota] = useState('25');
  const [newPkgDesc, setNewPkgDesc] = useState('');
  const [pkgFormError, setPkgFormError] = useState('');
  const [dragPkgId, setDragPkgId] = useState<string | null>(null);
  const [dragOverPkgId, setDragOverPkgId] = useState<string | null>(null);

  // Add-on edit & create states
  const [editingAddonId, setEditingAddonId] = useState<string | null>(null);
  const [addonNameInput, setAddonNameInput] = useState<string>('');
  const [addonPriceInput, setAddonPriceInput] = useState<string>('');
  const [addonQuotaInput, setAddonQuotaInput] = useState<string>('0');
  const [addonApprovalInput, setAddonApprovalInput] = useState<boolean>(false);
  const [addonDescInput, setAddonDescInput] = useState<string>('');
  const [addonSavedId, setAddonSavedId] = useState<string | null>(null);
  const [confirmDeleteAddonId, setConfirmDeleteAddonId] = useState<string | null>(null);

  const [isCreatingAddon, setIsCreatingAddon] = useState(false);
  const [newAddonName, setNewAddonName] = useState('');
  const [newAddonPrice, setNewAddonPrice] = useState('50000');
  const [newAddonQuota, setNewAddonQuota] = useState('0');
  const [newAddonApproval, setNewAddonApproval] = useState(false);
  const [newAddonDesc, setNewAddonDesc] = useState('');
  const [addonFormError, setAddonFormError] = useState('');

  // Photographer management states

  // Message templates draft state & active sub-template selector
  const [templateDraft, setTemplateDraft] = useState<MessageTemplates>(messageTemplates);
  const [templateSavedToast, setTemplateSavedToast] = useState(false);
  const [activeTemplateKey, setActiveTemplateKey] = useState<
    'dp_followup' | 'booking_confirmed_copy' | 'pelunasan_fg_reminder' | 'pelunasan_fg_reminder'
  >('dp_followup');

  const [taglineDraft, setTaglineDraft] = useState<string>(
    messageTemplates.brand_tagline || BRAND.tagline
  );
  const [logoDraft, setLogoDraft] = useState<string>(messageTemplates.brand_logo_image || '');
  const [heroDraft, setHeroDraft] = useState<string>(messageTemplates.brand_hero_image || '');
  const [customSavedToast, setCustomSavedToast] = useState(false);

  useEffect(() => {
    setTaglineDraft(messageTemplates.brand_tagline || BRAND.tagline);
    setLogoDraft(messageTemplates.brand_logo_image || '');
    setHeroDraft(messageTemplates.brand_hero_image || '');
  }, [
    messageTemplates.brand_tagline,
    messageTemplates.brand_logo_image,
    messageTemplates.brand_hero_image
  ]);

  const handleSaveBrandCustomization = () => {
    const cleanedTagline = taglineDraft.trim();
    onUpdateMessageTemplates({
      brand_tagline: cleanedTagline && cleanedTagline !== BRAND.tagline ? cleanedTagline : '',
      brand_logo_image: logoDraft,
      brand_hero_image: heroDraft
    });
    setCustomSavedToast(true);
    setTimeout(() => setCustomSavedToast(false), 2500);
  };

  const handleResetBrandCustomization = () => {
    setTaglineDraft(BRAND.tagline);
    setLogoDraft('');
    setHeroDraft('');
    onUpdateMessageTemplates({
      brand_tagline: '',
      brand_logo_image: '',
      brand_hero_image: ''
    });
    setCustomSavedToast(true);
    setTimeout(() => setCustomSavedToast(false), 2500);
  };
  // Google Drive config draft state & blueprint collapse toggle
  const [waDraft, setWaDraft] = useState<string>(
    messageTemplates.admin_whatsapp || DEFAULT_ADMIN_WHATSAPP
  );
  const [waSavedToast, setWaSavedToast] = useState(false);
  useEffect(() => {
    setWaDraft(messageTemplates.admin_whatsapp || DEFAULT_ADMIN_WHATSAPP);
  }, [messageTemplates.admin_whatsapp]);
  const waIsValid = isValidWhatsapp(waDraft);
  const waIsSaved = normalizeWhatsapp(waDraft) === (messageTemplates.admin_whatsapp || '');
  const handleSaveWa = () => {
    if (!waIsValid) return;
    onUpdateMessageTemplates({ admin_whatsapp: normalizeWhatsapp(waDraft) });
    setWaSavedToast(true);
    setTimeout(() => setWaSavedToast(false), 2500);
  };
  const [driveConfigDraft, setDriveConfigDraft] = useState<DriveConfigSettings>(driveConfig);
  const [driveSavedToast, setDriveSavedToast] = useState(false);
  const [showDriveBlueprint, setShowDriveBlueprint] = useState(false);

  useEffect(() => {
    setTemplateDraft(messageTemplates);
  }, [messageTemplates]);

  useEffect(() => {
    setDriveConfigDraft(driveConfig);
  }, [driveConfig]);

  const regionPackages = packages.filter(p => p.region === activeRegion);

  const folders: Array<{
    id: SettingsFolderId;
    title: string;
    meta: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    {
      id: 'packages',
      title: 'Photography Packages',
      meta: `${packages.length} packages · Malang & Surabaya`,
      icon: Package
    },
    {
      id: 'addons',
      title: 'Add-on Services',
      meta: `${addons.length} add-on services`,
      icon: Layers
    },
    {
      id: 'photographers',
      title: 'Photographer Team',
      meta: `${photographers.length} active photographers`,
      icon: Camera
    },
    {
      id: 'rules',
      title: 'SLA & Operational Rules',
      meta: '4 automatic deadlines',
      icon: Clock
    },
    {
      id: 'templates',
      title: 'WhatsApp Message Templates',
      meta: '3 ready-to-use templates',
      icon: MessageSquare
    },
    {
      id: 'whatsapp',
      title: 'Admin Customization',
      meta: 'Logo, tagline, home photo & WhatsApp',
      icon: Palette
    },
    {
      id: 'drive',
      title: 'Google Drive & Folders',
      meta: `${isDriveConnected ? 'Connected' : 'Not connected'} · Root & Mirror`,
      icon: FolderOpen
    },
    {
      id: 'backup',
      title: 'Backup, Panduan & Reset',
      meta: 'JSON, PDF Panduan & Factory Reset',
      icon: Shield
    }
  ];

  const activeFolderMeta = folders.find(f => f.id === activeFolder);

  const [driveBackupBusy, setDriveBackupBusy] = useState(false);
  const [driveBackupMsg, setDriveBackupMsg] = useState<{ ok: boolean; message: string } | null>(null);
  const handleDriveBackupNow = async () => {
    setDriveBackupBusy(true);
    setDriveBackupMsg(null);
    const r = await runDriveBackup(fullDataPayload);
    setDriveBackupMsg(r);
    setDriveBackupBusy(false);
  };
  const lastDriveBackup = getLastBackupAt();

  const handleExportBackup = () => {
    const backupData = {
      export_version: '2027.1',
      generated_at: new Date().toISOString(),
      business: 'ANALOGI PICT (#YouDidItLetsFrameIt)',
      data: fullDataPayload
    };

    const blob = new Blob([JSON.stringify(backupData, null, 2)], {
      type: 'application/json'
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `bestari_graduation_backup_${selectedYear}_${Date.now()}.json`;
    link.click();
    URL.revokeObjectURL(url);

    setDownloadSuccess(true);
    setTimeout(() => setDownloadSuccess(false), 3000);
  };

  const handleImportFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !onImportBackup) return;

    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || '{}'));
        const result = onImportBackup(parsed);
        setImportStatus(result);
        setTimeout(() => setImportStatus(null), 4000);
      } catch {
        setImportStatus({ ok: false, message: 'The JSON file is corrupt or unreadable.' });
        setTimeout(() => setImportStatus(null), 4000);
      }
    };
    reader.readAsText(file);
  };

  const handleStartEditPackage = (pkg: PackagePlan) => {
    setEditingPkgId(pkg.id);
    setConfirmDeletePkgId(null);
    setPkgFormError('');
    setPkgNameInput(pkg.name);
    setPkgPriceInput(String(pkg.price));
    setPkgQuotaInput(String(pkg.edit_quota));
    setPkgDescInput(pkg.description);
  };

  const handleSavePackage = (pkgId: string) => {
    const cleanedName = pkgNameInput.trim();
    if (!cleanedName) {
      setPkgFormError('Package name cannot be empty.');
      return;
    }
    const parsedPrice = Math.max(0, Number(pkgPriceInput) || 0);
    const parsedQuota = Math.max(0, Number(pkgQuotaInput) || 0);
    onUpdatePackage(pkgId, {
      name: cleanedName,
      price: parsedPrice,
      edit_quota: parsedQuota,
      description: pkgDescInput.trim()
    });
    setPkgFormError('');
    setEditingPkgId(null);
    setPkgSavedId(pkgId);
    setTimeout(() => setPkgSavedId(null), 2000);
  };

  const handleCreatePackageSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedName = newPkgName.trim();
    if (!cleanedName) {
      setPkgFormError('New package name is required.');
      return;
    }
    const created = onAddPackage({
      region: newPkgRegion,
      year: selectedYear,
      name: cleanedName,
      price: Math.max(0, Number(newPkgPrice) || 0),
      edit_quota: Math.max(0, Number(newPkgQuota) || 0),
      description:
        newPkgDesc.trim() || `${Math.max(0, Number(newPkgQuota) || 0)} edited photos, graduation session`,
      is_active: true
    });
    setActiveRegion(newPkgRegion);
    setIsCreatingPkg(false);
    setNewPkgName('');
    setNewPkgPrice('350000');
    setNewPkgQuota('25');
    setNewPkgDesc('');
    setPkgFormError('');
    setPkgSavedId(created.id);
    setTimeout(() => setPkgSavedId(null), 2000);
  };

  const handleStartEditAddon = (add: AddOnItem) => {
    setEditingAddonId(add.id);
    setConfirmDeleteAddonId(null);
    setAddonFormError('');
    setAddonNameInput(add.name);
    setAddonPriceInput(String(add.price));
    setAddonQuotaInput(String(add.edit_quota_addition ?? 0));
    setAddonApprovalInput(Boolean(add.requires_approval));
    setAddonDescInput(add.description);
  };

  const handleSaveAddon = (addonId: string) => {
    const cleanedName = addonNameInput.trim();
    if (!cleanedName) {
      setAddonFormError('Add-on name cannot be empty.');
      return;
    }
    const parsedPrice = Math.max(0, Number(addonPriceInput) || 0);
    const parsedQuota = Math.max(0, Number(addonQuotaInput) || 0);
    onUpdateAddon(addonId, {
      name: cleanedName,
      price: parsedPrice,
      edit_quota_addition: parsedQuota > 0 ? parsedQuota : 0,
      requires_approval: addonApprovalInput,
      description: addonDescInput.trim()
    });
    setAddonFormError('');
    setEditingAddonId(null);
    setAddonSavedId(addonId);
    setTimeout(() => setAddonSavedId(null), 2000);
  };

  const handleCreateAddonSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedName = newAddonName.trim();
    if (!cleanedName) {
      setAddonFormError('New add-on name is required.');
      return;
    }
    const parsedQuota = Math.max(0, Number(newAddonQuota) || 0);
    const created = onAddAddon({
      name: cleanedName,
      price: Math.max(0, Number(newAddonPrice) || 0),
      edit_quota_addition: parsedQuota > 0 ? parsedQuota : 0,
      requires_approval: newAddonApproval,
      description: newAddonDesc.trim() || 'Additional Analogi Pict graduation photo session service.'
    });
    setIsCreatingAddon(false);
    setNewAddonName('');
    setNewAddonPrice('50000');
    setNewAddonQuota('0');
    setNewAddonApproval(false);
    setNewAddonDesc('');
    setAddonFormError('');
    setAddonSavedId(created.id);
    setTimeout(() => setAddonSavedId(null), 2000);
  };


  const handleSaveTemplates = () => {
    onUpdateMessageTemplates(templateDraft);
    setTemplateSavedToast(true);
    setTimeout(() => setTemplateSavedToast(false), 2500);
  };

  const handleSaveDriveConfig = (e: React.FormEvent) => {
    e.preventDefault();
    onUpdateDriveConfig(driveConfigDraft);
    setDriveSavedToast(true);
    setTimeout(() => setDriveSavedToast(false), 2500);
  };

  return (
    <div className="space-y-5 max-w-6xl mx-auto">
      {/* Compact Top Bar */}
      <div className="p-4 sm:p-5 bg-white/84 backdrop-blur-xl border border-[#CFE3FA] rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Settings className="w-4 h-4 text-[#1458BA]" />
            <h2 className="text-base font-bold text-[#0E2440]">
              System Settings
            </h2>
          </div>
          <p className="text-xs text-[#435E7E]">
            Choose a configuration folder below to manage packages, team, templates, or the Drive connection.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">

          <button
            type="button"
            onClick={handleExportBackup}
            className="min-h-[44px] sm:min-h-0 flex items-center justify-center gap-1.5 sm:gap-2 px-3 sm:px-3.5 py-2 text-xs font-bold text-white bg-[#1C73E8] hover:bg-[#1458BA] rounded-xl shadow-md whitespace-nowrap shrink-0"
          >
            {downloadSuccess ? <Check className="w-3.5 h-3.5" /> : <Download className="w-3.5 h-3.5" />}
            <span className="truncate">{downloadSuccess ? 'Terunduh' : 'Export Backup'}</span>
          </button>
        </div>
      </div>

      {/* LEVEL 1: Ringkas Subfolder Directory */}
      {activeFolder === null ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {folders.map(folder => {
            const Icon = folder.icon;
            return (
              <button
                key={folder.id}
                type="button"
                onClick={() => setActiveFolder(folder.id)}
                className="group p-4 bg-white/84 backdrop-blur-xl hover:bg-[#EAF4FF] border border-[#CFE3FA] hover:border-[#1C73E8]/50 rounded-2xl text-left flex items-center justify-between gap-3 transition-colors"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-[#F4F9FF] border border-[#CFE3FA] group-hover:border-[#1C73E8]/40 flex items-center justify-center shrink-0 relative">
                    <Folder className="w-4 h-4 text-[#1458BA]/80 group-hover:hidden" />
                    <Icon className="w-4 h-4 text-[#1458BA] hidden group-hover:block" />
                  </div>
                  <div className="min-w-0 space-y-0.5">
                    <h3 className="text-sm font-semibold text-[#0E2440] truncate">
                      {folder.title}
                    </h3>
                    <p className="text-xs text-[#435E7E] truncate tabular-nums">
                      {folder.meta}
                    </p>
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-[#435E7E] group-hover:text-[#1C73E8] shrink-0" />
              </button>
            );
          })}
        </div>
      ) : (
        /* LEVEL 2: Opened Subfolder View with Breadcrumb */
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2.5 sm:gap-3 px-3.5 sm:px-4 py-2.5 sm:py-3 bg-white border border-[#CFE3FA] rounded-xl">
            <div className="flex items-center gap-2.5 text-xs">
              <button
                type="button"
                onClick={() => setActiveFolder(null)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/84 backdrop-blur-xl hover:bg-[#EAF4FF] text-[#1458BA] border border-[#CFE3FA] font-semibold whitespace-nowrap shrink-0"
              >
                <ArrowLeft className="w-3.5 h-3.5 text-[#1458BA]" />
                <span>All Folders</span>
              </button>
              <span className="text-[#435E7E]">/</span>
              <span className="font-bold text-[#0E2440] truncate">
                {activeFolderMeta?.title}
              </span>
            </div>

            <span className="text-xs text-[#435E7E] tabular-nums">
              {activeFolderMeta?.meta}
            </span>
          </div>

          {/* Subfolder 1: Package Management (Compact List Rows) */}
          {activeFolder === 'packages' && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-1 p-1 bg-white/84 backdrop-blur-xl border border-[#CFE3FA] rounded-xl">
                  {(['malang', 'surabaya'] as Region[]).map(r => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => {
                        setActiveRegion(r);
                        setEditingPkgId(null);
                        setConfirmDeletePkgId(null);
                      }}
                      className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold uppercase tracking-wider whitespace-nowrap ${
                        activeRegion === r
                          ? 'bg-[#1C73E8] text-white'
                          : 'text-[#435E7E] hover:text-[#0E2440]'
                      }`}
                    >
                      {r}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setNewPkgRegion(activeRegion);
                    setPkgFormError('');
                    setIsCreatingPkg(!isCreatingPkg);
                  }}
                  className="px-3.5 py-2 rounded-xl text-xs font-bold text-[#FFFFFF] bg-[#1C73E8] hover:bg-[#EAF4FF] flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  {isCreatingPkg ? <X className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
                  <span>{isCreatingPkg ? 'Close Form' : 'New Package'}</span>
                </button>
              </div>

              {pkgFormError && (
                <div className="p-3 bg-rose-50 border border-rose-200 text-rose-600 rounded-xl text-xs">
                  {pkgFormError}
                </div>
              )}

              {isCreatingPkg && (
                <form
                  onSubmit={handleCreatePackageSubmit}
                  className="p-4 bg-white/84 backdrop-blur-xl border border-[#1C73E8]/50 rounded-2xl space-y-3 text-xs"
                >
                  <div className="flex items-center justify-between border-b border-[#CFE3FA] pb-2">
                    <span className="font-bold text-sm text-[#1458BA]">
                      Add New Photography Package
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setIsCreatingPkg(false);
                        setPkgFormError('');
                      }}
                      className="text-[#435E7E] hover:text-[#0E2440] p-1"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    <div className="space-y-1">
                      <label className="text-[#435E7E] font-semibold block">Package Name *</label>
                      <input
                        type="text"
                        placeholder="e.g. Signature Gold"
                        value={newPkgName}
                        onChange={e => setNewPkgName(e.target.value)}
                        required
                        className="w-full px-3 py-2 bg-[#F4F9FF] border border-[#CFE3FA] rounded-lg text-[#0E2440] focus:outline-none focus:border-[#1C73E8]"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="text-[#435E7E] font-semibold block">Region</label>
                      <select
                        value={newPkgRegion}
                        onChange={e => setNewPkgRegion(e.target.value as Region)}
                        className="w-full px-3 py-2 bg-[#F4F9FF] border border-[#CFE3FA] rounded-lg text-[#0E2440] focus:outline-none focus:border-[#1C73E8]"
                      >
                        <option value="malang">Malang</option>
                        <option value="surabaya">Surabaya</option>
                      </select>
                    </div>

                    <div className="space-y-1">
                      <label className="text-[#435E7E] font-semibold block">Price (Rp)</label>
                      <input
                        type="number"
                        min={0}
                        step={5000}
                        value={newPkgPrice}
                        onChange={e => setNewPkgPrice(e.target.value)}
                        className="w-full px-3 py-2 bg-[#F4F9FF] border border-[#CFE3FA] rounded-lg text-[#0E2440] font-mono focus:outline-none focus:border-[#1C73E8]"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="text-[#435E7E] font-semibold block">Edit Quota</label>
                      <input
                        type="number"
                        min={0}
                        value={newPkgQuota}
                        onChange={e => setNewPkgQuota(e.target.value)}
                        className="w-full px-3 py-2 bg-[#F4F9FF] border border-[#CFE3FA] rounded-lg text-[#0E2440] font-mono focus:outline-none focus:border-[#1C73E8]"
                      />
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label className="text-[#435E7E] font-semibold block">Description</label>
                    <input
                      type="text"
                      placeholder="e.g. 25 edited photos, raw JPG preview, 1.5-hour session"
                      value={newPkgDesc}
                      onChange={e => setNewPkgDesc(e.target.value)}
                      className="w-full px-3 py-2 bg-[#F4F9FF] border border-[#CFE3FA] rounded-lg text-[#0E2440] focus:outline-none focus:border-[#1C73E8]"
                    />
                  </div>

                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setIsCreatingPkg(false);
                        setPkgFormError('');
                      }}
                      className="px-3.5 py-2 rounded-xl text-[#435E7E] bg-[#F4F9FF] border border-[#CFE3FA]"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="px-4 py-2 rounded-xl font-bold text-[#FFFFFF] bg-[#1C73E8] hover:bg-[#EAF4FF] flex items-center gap-1.5"
                    >
                      <Save className="w-3.5 h-3.5" />
                      <span>Save Package</span>
                    </button>
                  </div>
                </form>
              )}

              {regionPackages.length === 0 ? (
                <div className="p-8 bg-white/84 backdrop-blur-xl border border-[#CFE3FA] rounded-xl text-center text-xs text-[#435E7E]">
                  No packages yet for region {activeRegion.toUpperCase()}.
                </div>
              ) : (
                <div className="space-y-2">
                  {onReorderPackages && regionPackages.length > 1 && (
                    <div className="flex items-center gap-1.5 text-[11px] text-[#435E7E] px-1">
                      <GripVertical className="w-3.5 h-3.5 text-[#1458BA] shrink-0" />
                      <span>
                        Drag packages up/down (or use the arrow buttons) to set their order in <strong className="text-[#1458BA]">the Reservation Form</strong>.
                      </span>
                    </div>
                  )}
                  <div className="bg-white/84 backdrop-blur-xl border border-[#CFE3FA] rounded-2xl divide-y divide-[#CFE3FA] overflow-hidden">
                    {regionPackages.map((pkg, pkgIdx) => {
                      const isEditing = editingPkgId === pkg.id;
                      const isJustSaved = pkgSavedId === pkg.id;
                      const isConfirmingDelete = confirmDeletePkgId === pkg.id;
                      const isDragging = dragPkgId === pkg.id;
                      const isDragTarget = dragOverPkgId === pkg.id && dragPkgId && dragPkgId !== pkg.id;

                      const applyOrder = (fromIdx: number, toIdx: number) => {
                        if (!onReorderPackages) return;
                        if (fromIdx < 0 || toIdx < 0 || fromIdx === toIdx || toIdx >= regionPackages.length) return;
                        const ids = regionPackages.map(p => p.id);
                        const [moved] = ids.splice(fromIdx, 1);
                        ids.splice(toIdx, 0, moved);
                        onReorderPackages(activeRegion, ids);
                      };

                      return (
                        <div
                          key={pkg.id}
                          draggable={Boolean(onReorderPackages && !isEditing)}
                          onDragStart={e => {
                            if (isEditing) return;
                            setDragPkgId(pkg.id);
                            e.dataTransfer.effectAllowed = 'move';
                            try {
                              e.dataTransfer.setData('text/plain', pkg.id);
                            } catch {
                              // abaikan
                            }
                          }}
                          onDragOver={e => {
                            if (!dragPkgId || dragPkgId === pkg.id) return;
                            e.preventDefault();
                            e.dataTransfer.dropEffect = 'move';
                            if (dragOverPkgId !== pkg.id) setDragOverPkgId(pkg.id);
                          }}
                          onDragLeave={() => {
                            if (dragOverPkgId === pkg.id) setDragOverPkgId(null);
                          }}
                          onDrop={e => {
                            e.preventDefault();
                            const sourceId = dragPkgId || e.dataTransfer.getData('text/plain');
                            setDragPkgId(null);
                            setDragOverPkgId(null);
                            if (!sourceId || sourceId === pkg.id) return;
                            const fromIdx = regionPackages.findIndex(p => p.id === sourceId);
                            const toIdx = pkgIdx;
                            applyOrder(fromIdx, toIdx);
                          }}
                          onDragEnd={() => {
                            setDragPkgId(null);
                            setDragOverPkgId(null);
                          }}
                          className={`p-4 text-xs transition-colors ${
                            isDragging
                              ? 'opacity-45 bg-white'
                              : isDragTarget
                              ? 'bg-[#1C73E8]/12 border-t-2 border-t-[#1C73E8]'
                              : 'hover:bg-[#EAF4FF]/40'
                          }`}
                        >
                          {isEditing ? (
                            <div className="space-y-3">
                              <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                                <input
                                  type="text"
                                  value={pkgNameInput}
                                  onChange={e => setPkgNameInput(e.target.value)}
                                  placeholder="Package Name"
                                  className="px-3 py-2 bg-[#F4F9FF] border border-[#CFE3FA] rounded-lg text-[#0E2440] font-semibold focus:outline-none focus:border-[#1C73E8]"
                                />
                                <input
                                  type="number"
                                  min={0}
                                  step={5000}
                                  value={pkgPriceInput}
                                  onChange={e => setPkgPriceInput(e.target.value)}
                                  placeholder="Price (Rp)"
                                  className="px-3 py-2 bg-[#F4F9FF] border border-[#CFE3FA] rounded-lg text-[#0E2440] font-mono focus:outline-none focus:border-[#1C73E8]"
                                />
                                <input
                                  type="number"
                                  min={0}
                                  value={pkgQuotaInput}
                                  onChange={e => setPkgQuotaInput(e.target.value)}
                                  placeholder="Edit Quota"
                                  className="px-3 py-2 bg-[#F4F9FF] border border-[#CFE3FA] rounded-lg text-[#0E2440] font-mono focus:outline-none focus:border-[#1C73E8]"
                                />
                                <input
                                  type="text"
                                  value={pkgDescInput}
                                  onChange={e => setPkgDescInput(e.target.value)}
                                  placeholder="Short description"
                                  className="px-3 py-2 bg-[#F4F9FF] border border-[#CFE3FA] rounded-lg text-[#0E2440] focus:outline-none focus:border-[#1C73E8]"
                                />
                              </div>
                              <div className="flex items-center justify-end gap-2">
                                <button
                                  type="button"
                                  onClick={() => setEditingPkgId(null)}
                                  className="px-3 py-1.5 rounded-lg text-[#435E7E] bg-[#F4F9FF] border border-[#CFE3FA]"
                                >
                                  Cancel
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleSavePackage(pkg.id)}
                                  className="px-3 py-1.5 rounded-lg font-bold text-[#FFFFFF] bg-[#1C73E8] hover:bg-[#EAF4FF] flex items-center gap-1"
                                >
                                  <Save className="w-3.5 h-3.5" />
                                  <span>Save</span>
                                </button>
                              </div>
                            </div>
                          ) : (
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                              <div className="flex items-start gap-2.5 min-w-0">
                                {onReorderPackages && (
                                  <div
                                    className="mt-0.5 flex items-center gap-1 text-[#6C86A6] hover:text-[#1C73E8] cursor-grab active:cursor-grabbing select-none shrink-0"
                                    title="Drag to reorder packages"
                                  >
                                    <GripVertical className="w-4 h-4" />
                                    <span className="font-mono text-[11px] tabular-nums text-[#1458BA]/80">
                                      {String(pkgIdx + 1).padStart(2, '0')}
                                    </span>
                                  </div>
                                )}
                                <div className="min-w-0 space-y-0.5">
                                  <div className="flex items-center gap-2.5 flex-wrap">
                                    <span className="font-bold text-sm text-[#0E2440]">
                                      {pkg.name}
                                    </span>
                                    <span className="text-[#6C86A6]">·</span>
                                    <span className="text-[#1458BA] font-mono tabular-nums">
                                      {pkg.edit_quota} Edited Photos
                                    </span>
                                    {isJustSaved && (
                                      <>
                                        <span className="text-[#6C86A6]">·</span>
                                        <span className="text-emerald-600 font-semibold flex items-center gap-1">
                                          <Check className="w-3 h-3" />
                                          Saved
                                        </span>
                                      </>
                                    )}
                                  </div>
                                  <p className="text-[#435E7E] truncate max-w-2xl">
                                    {pkg.description}
                                  </p>
                                </div>
                              </div>

                              <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                                <span className="font-bold text-sm text-[#0E2440] font-tabular">
                                  {formatRupiah(pkg.price)}
                                </span>

                                {onReorderPackages && regionPackages.length > 1 && !isConfirmingDelete && (
                                  <div className="flex items-center gap-1">
                                    <button
                                      type="button"
                                      disabled={pkgIdx === 0}
                                      onClick={() => applyOrder(pkgIdx, pkgIdx - 1)}
                                      className="p-1.5 rounded-lg bg-white hover:bg-[#EAF4FF] disabled:opacity-30 text-[#435E7E] hover:text-[#1C73E8] border border-[#CFE3FA]"
                                      title="Move up"
                                      aria-label={`Move ${pkg.name} up`}
                                    >
                                      <ArrowUp className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      disabled={pkgIdx === regionPackages.length - 1}
                                      onClick={() => applyOrder(pkgIdx, pkgIdx + 1)}
                                      className="p-1.5 rounded-lg bg-white hover:bg-[#EAF4FF] disabled:opacity-30 text-[#435E7E] hover:text-[#1C73E8] border border-[#CFE3FA]"
                                      title="Move down"
                                      aria-label={`Move ${pkg.name} down`}
                                    >
                                      <ArrowDown className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                )}

                                {isConfirmingDelete ? (
                                  <div className="flex items-center gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        onDeletePackage(pkg.id);
                                        setConfirmDeletePkgId(null);
                                      }}
                                      className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-bold"
                                    >
                                      Delete
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeletePkgId(null)}
                                      className="px-2.5 py-1 rounded-lg bg-[#F4F9FF] text-[#435E7E] border border-[#CFE3FA]"
                                    >
                                      Cancel
                                    </button>
                                  </div>
                                ) : (
                                  <div className="flex items-center gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => handleStartEditPackage(pkg)}
                                      className="px-2.5 py-1.5 rounded-lg bg-[#EAF4FF] hover:bg-[#DCEEFF] text-[#1458BA] border border-[#CFE3FA] font-semibold flex items-center gap-1 whitespace-nowrap"
                                    >
                                      <Edit3 className="w-3 h-3 text-[#1458BA]" />
                                      <span>Edit</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeletePkgId(pkg.id)}
                                      className="p-1.5 rounded-lg bg-[#F4F9FF] hover:bg-rose-50 text-[#435E7E] hover:text-rose-600 border border-[#CFE3FA]"
                                      title="Delete package"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                )}
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Subfolder 2: Add-on Management (Compact List Rows) */}
          {activeFolder === 'addons' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-3">
                <span className="text-xs text-[#435E7E]">
                  {addons.length} add-on services registered
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setAddonFormError('');
                    setIsCreatingAddon(!isCreatingAddon);
                  }}
                  className="px-3.5 py-2 rounded-xl text-xs font-bold text-[#FFFFFF] bg-[#1C73E8] hover:bg-[#EAF4FF] flex items-center gap-1.5 whitespace-nowrap"
                >
                  {isCreatingAddon ? <X className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
                  <span>{isCreatingAddon ? 'Close Form' : 'New Add-on'}</span>
                </button>
              </div>

              {addonFormError && (
                <div className="p-3 bg-rose-50 border border-rose-200 text-rose-600 rounded-xl text-xs">
                  {addonFormError}
                </div>
              )}

              {isCreatingAddon && (
                <form
                  onSubmit={handleCreateAddonSubmit}
                  className="p-4 bg-white/84 backdrop-blur-xl border border-[#1C73E8]/50 rounded-2xl space-y-3 text-xs"
                >
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="space-y-1">
                      <label className="text-[#435E7E] font-semibold block">Add-on Name *</label>
                      <input
                        type="text"
                        placeholder="e.g. Extra Edit 10 Photos"
                        value={newAddonName}
                        onChange={e => setNewAddonName(e.target.value)}
                        required
                        className="w-full px-3 py-2 bg-[#F4F9FF] border border-[#CFE3FA] rounded-lg text-[#0E2440] focus:outline-none focus:border-[#1C73E8]"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[#435E7E] font-semibold block">Price (Rp)</label>
                      <input
                        type="number"
                        min={0}
                        step={5000}
                        value={newAddonPrice}
                        onChange={e => setNewAddonPrice(e.target.value)}
                        className="w-full px-3 py-2 bg-[#F4F9FF] border border-[#CFE3FA] rounded-lg text-[#0E2440] font-mono focus:outline-none focus:border-[#1C73E8]"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[#435E7E] font-semibold block">Extra Edits</label>
                      <input
                        type="number"
                        min={0}
                        value={newAddonQuota}
                        onChange={e => setNewAddonQuota(e.target.value)}
                        className="w-full px-3 py-2 bg-[#F4F9FF] border border-[#CFE3FA] rounded-lg text-[#0E2440] font-mono focus:outline-none focus:border-[#1C73E8]"
                      />
                    </div>
                  </div>
                  <input
                    type="text"
                    placeholder="Add-on description..."
                    value={newAddonDesc}
                    onChange={e => setNewAddonDesc(e.target.value)}
                    className="w-full px-3 py-2 bg-[#F4F9FF] border border-[#CFE3FA] rounded-lg text-[#0E2440] focus:outline-none focus:border-[#1C73E8]"
                  />
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <label className="flex items-center gap-2 text-[#1458BA] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={newAddonApproval}
                        onChange={e => setNewAddonApproval(e.target.checked)}
                        className="rounded bg-[#F4F9FF] border-[#CFE3FA] text-[#1458BA]"
                      />
                      <span>Requires photographer/editor confirmation before activation</span>
                    </label>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setIsCreatingAddon(false);
                          setAddonFormError('');
                        }}
                        className="px-3 py-1.5 rounded-lg text-[#435E7E] bg-[#F4F9FF] border border-[#CFE3FA]"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        className="px-4 py-1.5 rounded-lg font-bold text-[#FFFFFF] bg-[#1C73E8] hover:bg-[#EAF4FF] flex items-center gap-1"
                      >
                        <Save className="w-3.5 h-3.5" />
                        <span>Save Add-on</span>
                      </button>
                    </div>
                  </div>
                </form>
              )}

              <div className="bg-white/84 backdrop-blur-xl border border-[#CFE3FA] rounded-2xl divide-y divide-[#CFE3FA] overflow-hidden">
                {addons.map(add => {
                  const isEditing = editingAddonId === add.id;
                  const isJustSaved = addonSavedId === add.id;
                  const isConfirmingDelete = confirmDeleteAddonId === add.id;

                  return (
                    <div key={add.id} className="p-4 text-xs">
                      {isEditing ? (
                        <div className="space-y-3">
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                            <input
                              type="text"
                              value={addonNameInput}
                              onChange={e => setAddonNameInput(e.target.value)}
                              className="px-3 py-2 bg-[#F4F9FF] border border-[#CFE3FA] rounded-lg text-[#0E2440] font-semibold focus:outline-none focus:border-[#1C73E8]"
                            />
                            <input
                              type="number"
                              min={0}
                              step={5000}
                              value={addonPriceInput}
                              onChange={e => setAddonPriceInput(e.target.value)}
                              className="px-3 py-2 bg-[#F4F9FF] border border-[#CFE3FA] rounded-lg text-[#0E2440] font-mono focus:outline-none focus:border-[#1C73E8]"
                            />
                            <input
                              type="number"
                              min={0}
                              value={addonQuotaInput}
                              onChange={e => setAddonQuotaInput(e.target.value)}
                              className="px-3 py-2 bg-[#F4F9FF] border border-[#CFE3FA] rounded-lg text-[#0E2440] font-mono focus:outline-none focus:border-[#1C73E8]"
                            />
                          </div>
                          <input
                            type="text"
                            value={addonDescInput}
                            onChange={e => setAddonDescInput(e.target.value)}
                            className="w-full px-3 py-2 bg-[#F4F9FF] border border-[#CFE3FA] rounded-lg text-[#0E2440] focus:outline-none focus:border-[#1C73E8]"
                          />
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <label className="flex items-center gap-2 text-[#1458BA] cursor-pointer">
                              <input
                                type="checkbox"
                                checked={addonApprovalInput}
                                onChange={e => setAddonApprovalInput(e.target.checked)}
                                className="rounded bg-[#F4F9FF] border-[#CFE3FA] text-[#1458BA]"
                              />
                              <span>Requires photographer/editor confirmation</span>
                            </label>
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => setEditingAddonId(null)}
                                className="px-3 py-1.5 rounded-lg text-[#435E7E] bg-[#F4F9FF] border border-[#CFE3FA]"
                              >
                                Cancel
                              </button>
                              <button
                                type="button"
                                onClick={() => handleSaveAddon(add.id)}
                                className="px-3 py-1.5 rounded-lg font-bold text-[#FFFFFF] bg-[#1C73E8] hover:bg-[#EAF4FF] flex items-center gap-1"
                              >
                                <Save className="w-3.5 h-3.5" />
                                <span>Save</span>
                              </button>
                            </div>
                          </div>
                        </div>
                      ) : (
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                          <div className="min-w-0 space-y-0.5">
                            <div className="flex items-center gap-2.5 flex-wrap">
                              <span className="font-bold text-sm text-[#0E2440]">{add.name}</span>
                              {(add.edit_quota_addition ?? 0) > 0 && (
                                <>
                                  <span className="text-[#6C86A6]">·</span>
                                  <span className="text-[#1458BA] font-mono tabular-nums">
                                    +{add.edit_quota_addition} Edited Photos
                                  </span>
                                </>
                              )}
                              <span className="text-[#6C86A6]">·</span>
                              <span className="text-[#435E7E]">
                                {add.requires_approval ? 'Requires approval' : 'Auto active'}
                              </span>
                              {isJustSaved && (
                                <>
                                  <span className="text-[#6C86A6]">·</span>
                                  <span className="text-emerald-600 font-semibold">Saved</span>
                                </>
                              )}
                            </div>
                            <p className="text-[#435E7E] truncate max-w-2xl">{add.description}</p>
                          </div>

                          <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                            <span className="font-bold text-sm text-emerald-600 font-tabular">
                              {formatRupiah(add.price)}
                            </span>

                            {isConfirmingDelete ? (
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    onDeleteAddon(add.id);
                                    setConfirmDeleteAddonId(null);
                                  }}
                                  className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-bold"
                                >
                                  Delete
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteAddonId(null)}
                                  className="px-2.5 py-1 rounded-lg bg-[#F4F9FF] text-[#435E7E] border border-[#CFE3FA]"
                                >
                                  Cancel
                                </button>
                              </div>
                            ) : (
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => handleStartEditAddon(add)}
                                  className="px-2.5 py-1.5 rounded-lg bg-[#EAF4FF] hover:bg-[#DCEEFF] text-[#1458BA] border border-[#CFE3FA] font-semibold flex items-center gap-1 whitespace-nowrap"
                                >
                                  <Edit3 className="w-3 h-3 text-[#1458BA]" />
                                  <span>Edit</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteAddonId(add.id)}
                                  className="p-1.5 rounded-lg bg-[#F4F9FF] hover:bg-rose-50 text-[#435E7E] hover:text-rose-600 border border-[#CFE3FA]"
                                  title="Delete add-on"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Subfolder 3: Tim Fotografer */}
          {activeFolder === 'photographers' && (
            <PhotographerTeamPanel
              photographers={photographers}
              profiles={photographerProfiles}
              isDriveConnected={isDriveConnected}
              driveUserEmail={driveUserEmail}
              automationStatus={fgAutomationStatus}
              onAddPhotographer={onAddPhotographer}
              onUpdatePhotographer={onUpdatePhotographer}
              onUpdatePhotographerProfile={onUpdatePhotographerProfile}
              onDeletePhotographer={onDeletePhotographer}
              onReconnectGoogle={onReconnectGoogle}
              onRunAutomationNow={onRunFgAutomationNow}
            />
          )}

          {/* Subfolder 4: Operational Rules */}
          {activeFolder === 'rules' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs">
              <div className="p-4 bg-white/84 backdrop-blur-xl border border-[#CFE3FA] rounded-xl space-y-1">
                <span className="font-bold text-[#1458BA] block">
                  1. Booking Request Expiry (3 Days)
                </span>
                <p className="text-[#435E7E] leading-relaxed">
                  Valid for 3 days after the form is submitted. Expires automatically if the Rp100.000 deposit is not verified.
                </p>
              </div>
              <div className="p-4 bg-white/84 backdrop-blur-xl border border-[#CFE3FA] rounded-xl space-y-1">
                <span className="font-bold text-[#1458BA] block">
                  2. Client Selection Deadline (Max D+5)
                </span>
                <p className="text-[#435E7E] leading-relaxed">
                  Clients choose photos to edit, up to their package quota, within D+5 after raw photos are available.
                </p>
              </div>
              <div className="p-4 bg-white/84 backdrop-blur-xl border border-[#CFE3FA] rounded-xl space-y-1">
                <span className="font-bold text-[#1458BA] block">
                  3. Photo Editing Deadline (Max D+10)
                </span>
                <p className="text-[#435E7E] leading-relaxed">
                  Counted from when the client submits their selection. The portal shows a live countdown.
                </p>
              </div>
              <div className="p-4 bg-white/84 backdrop-blur-xl border border-[#CFE3FA] rounded-xl space-y-1">
                <span className="font-bold text-[#1458BA] block">
                  4. Final Access Expiration (7 Calendar Days)
                </span>
                <p className="text-[#435E7E] leading-relaxed">
                  Download access is active for 7 calendar days before closing automatically and moving to 07 Completed.
                </p>
              </div>
            </div>
          )}

          {/* Subfolder: Admin Customization (Brand Appearance + Admin WhatsApp) */}
          {activeFolder === 'whatsapp' && (
            <div className="space-y-4 text-xs">
              {/* Card 1: Brand Appearance */}
              <div className="p-5 bg-white/84 backdrop-blur-xl border border-[#CFE3FA] rounded-2xl space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#CFE3FA] pb-3">
                  <div className="space-y-1">
                    <h3 className="text-sm font-bold text-[#0E2440]">Brand Appearance</h3>
                    <p className="text-[#435E7E] leading-relaxed">
                      Ubah logo vendor, tagline, dan foto placeholder utama di halaman Home. Gambar otomatis di-crop &amp; dikompres agar website tetap ringan.
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={handleResetBrandCustomization}
                      className="px-3 py-2 rounded-xl bg-[#EAF4FF] hover:bg-[#DCEEFF] text-[#435E7E] hover:text-[#0E2440] border border-[#CFE3FA] font-medium flex items-center gap-1.5"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Reset Default</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleSaveBrandCustomization}
                      className="px-4 py-2 rounded-xl bg-[#1C73E8] hover:bg-[#4BA3F7] text-[#FFFFFF] font-bold flex items-center gap-1.5"
                    >
                      {customSavedToast ? <Check className="w-3.5 h-3.5" /> : <Save className="w-3.5 h-3.5" />}
                      <span>{customSavedToast ? 'Saved!' : 'Save Customization'}</span>
                    </button>
                  </div>
                </div>

                {/* Tagline */}
                <div className="space-y-1.5">
                  <label htmlFor="brand-tagline-input" className="text-[#435E7E] font-semibold block">
                    Tagline Vendor
                  </label>
                  <input
                    id="brand-tagline-input"
                    type="text"
                    value={taglineDraft}
                    onChange={e => setTaglineDraft(e.target.value)}
                    placeholder={BRAND.tagline}
                    className="w-full sm:max-w-md px-3.5 py-2.5 rounded-xl bg-[#F4F9FF] border border-[#CFE3FA] text-[#0E2440] text-sm focus:outline-none focus:border-[#1C73E8]"
                  />
                  <p className="text-[11px] text-[#8A7480]">
                    Tampil di bawah nama brand pada Sidebar dan header halaman Home.
                  </p>
                </div>

                {/* Logo Vendor */}
                <ImageCropUploader
                  label="Logo Vendor"
                  description="Rasio 1:1 (persegi). Otomatis dikompres ke ukuran optimal 256×256 px."
                  value={logoDraft}
                  defaultImage={BRAND.images.logo}
                  aspect={CUSTOM_IMAGE_SPECS.logo.aspect}
                  maxWidth={CUSTOM_IMAGE_SPECS.logo.maxWidth}
                  maxHeight={CUSTOM_IMAGE_SPECS.logo.maxHeight}
                  mimeType={CUSTOM_IMAGE_SPECS.logo.mimeType}
                  quality={CUSTOM_IMAGE_SPECS.logo.quality}
                  previewShape="square"
                  onChange={setLogoDraft}
                />

                {/* Foto Placeholder Home */}
                <ImageCropUploader
                  label="Foto Placeholder Home"
                  description="Foto utama di kolase halaman depan. Rasio 16:9, otomatis dikompres ke 1280×720 px."
                  value={heroDraft}
                  defaultImage={BRAND.images.hero}
                  aspect={CUSTOM_IMAGE_SPECS.hero.aspect}
                  maxWidth={CUSTOM_IMAGE_SPECS.hero.maxWidth}
                  maxHeight={CUSTOM_IMAGE_SPECS.hero.maxHeight}
                  mimeType={CUSTOM_IMAGE_SPECS.hero.mimeType}
                  quality={CUSTOM_IMAGE_SPECS.hero.quality}
                  previewShape="wide"
                  onChange={setHeroDraft}
                />
              </div>

              {/* Card 2: Admin WhatsApp Number */}
              <div className="p-5 bg-white/84 backdrop-blur-xl border border-[#CFE3FA] rounded-2xl space-y-4">
                <div className="space-y-1">
                  <h3 className="text-sm font-bold text-[#0E2440]">Admin WhatsApp Number</h3>
                  <p className="text-[#435E7E] leading-relaxed">
                    This one number is used by every "Contact Admin" button: booking form, FAQ, Client Portal, and confirmation messages. Change it here, no code changes needed.
                  </p>
                </div>
                {!messageTemplates.admin_whatsapp && (
                  <div className="px-3 py-2 rounded-xl bg-amber-100 border border-amber-300 text-amber-600 flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>
                      Number not set. WhatsApp buttons currently use the sample number{' '}
                      {formatWhatsappDisplay(DEFAULT_ADMIN_WHATSAPP)}. Enter your real number and save.
                    </span>
                  </div>
                )}
                <div className="space-y-1.5">
                  <label htmlFor="admin-wa-input" className="text-[#435E7E] font-semibold block">
                    WhatsApp number (format 08xx or +62xx)
                  </label>
                  <input
                    id="admin-wa-input"
                    type="tel"
                    inputMode="tel"
                    value={waDraft}
                    onChange={e => setWaDraft(e.target.value)}
                    placeholder="0812-3456-7890"
                    className={`w-full sm:max-w-sm px-3 py-2.5 rounded-xl bg-[#EAF4FF] border text-[#0E2440] font-mono text-sm focus:outline-none focus:border-[#1C73E8] ${
                      waDraft && !waIsValid ? 'border-red-300' : 'border-[#CFE3FA]'
                    }`}
                  />
                  {waDraft && !waIsValid && (
                    <p className="text-red-600">
                      Invalid number. Use an Indonesian mobile number, e.g. 081234567890.
                    </p>
                  )}
                  {waIsValid && (
                    <p className="text-[#435E7E]">
                      Will appear as <span className="text-[#1458BA] font-mono">{formatWhatsappDisplay(waDraft)}</span>
                      {' '}and opens wa.me/62{normalizeWhatsapp(waDraft).slice(1)}
                    </p>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleSaveWa}
                    disabled={!waIsValid || (waIsSaved && !waSavedToast)}
                    className="px-4 py-2 rounded-xl bg-[#1C73E8] hover:bg-[#4BA3F7] disabled:opacity-40 disabled:cursor-not-allowed text-[#FFFFFF] font-bold flex items-center gap-1.5"
                  >
                    {waSavedToast ? <Check className="w-3.5 h-3.5" /> : <Save className="w-3.5 h-3.5" />}
                    <span>{waSavedToast ? 'Saved!' : 'Save number'}</span>
                  </button>
                  <a
                    href={waIsValid ? buildWhatsAppLink(waDraft, 'Testing the Analogi Pict admin number.') : undefined}
                    target="_blank"
                    rel="noreferrer"
                    aria-disabled={!waIsValid}
                    className={`px-4 py-2 rounded-xl border border-[#CFE3FA] font-medium flex items-center gap-1.5 ${
                      waIsValid
                        ? 'bg-[#EAF4FF] hover:bg-[#DCEEFF] text-[#0E2440]'
                        : 'opacity-40 pointer-events-none text-[#435E7E]'
                    }`}
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Test open WhatsApp</span>
                  </a>
                </div>
              </div>
            </div>
          )}

          {/* Subfolder 5: Message Templates (Focused 1-at-a-time Editor) */}
          {activeFolder === 'templates' && (
            <div className="p-5 bg-white/84 backdrop-blur-xl border border-[#CFE3FA] rounded-2xl space-y-4 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#CFE3FA]">
                <div className="flex flex-wrap items-center gap-1 p-1 bg-[#F4F9FF] border border-[#CFE3FA] rounded-xl">
                  {[
                    { id: 'dp_followup', label: '1. Follow Up DP' },
                    { id: 'booking_confirmed_copy', label: '1. Follow Up DP' },
                    { id: 'pelunasan_fg_reminder', label: '2. Portal Confirmation' },
                    { id: 'pelunasan_fg_reminder', label: '3. Final Payment & Photographer' }
                  ].map(item => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setActiveTemplateKey(item.id as any)}
                      className={`px-3 py-1.5 rounded-lg font-semibold whitespace-nowrap ${
                        activeTemplateKey === item.id
                          ? 'bg-[#1C73E8] text-white'
                          : 'text-[#435E7E] hover:text-[#0E2440]'
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={onResetMessageTemplates}
                    className="px-3 py-2 rounded-xl bg-[#EAF4FF] hover:bg-[#DCEEFF] text-[#435E7E] hover:text-[#0E2440] border border-[#CFE3FA] font-medium flex items-center gap-1.5"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Reset Default</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveTemplates}
                    className="px-4 py-2 rounded-xl bg-[#1C73E8] hover:bg-[#EAF4FF] text-[#FFFFFF] font-bold flex items-center gap-1.5"
                  >
                    {templateSavedToast ? <Check className="w-3.5 h-3.5" /> : <Save className="w-3.5 h-3.5" />}
                    <span>{templateSavedToast ? 'Saved!' : 'Save'}</span>
                  </button>
                </div>
              </div>

              {activeTemplateKey === 'dp_followup' && (
                <div className="space-y-2">
                  <div className="text-[11px] font-mono text-[#435E7E]">
                    Variables: {'{client_name}'}, {'{package_name}'}, {'{campus}'}, {'{total_price}'}
                  </div>
                  <textarea
                    rows={8}
                    value={templateDraft.dp_followup}
                    onChange={e => setTemplateDraft({ ...templateDraft, dp_followup: e.target.value })}
                    className="w-full p-3.5 bg-[#F4F9FF] border border-[#CFE3FA] rounded-xl font-mono text-[11px] text-[#0E2440] leading-relaxed focus:outline-none focus:border-[#1C73E8]"
                  />
                </div>
              )}

              {activeTemplateKey === 'booking_confirmed_copy' && (
                <div className="space-y-2">
                  <div className="text-[11px] font-mono text-[#435E7E]">
                    Variables: {'{client_name}'}, {'{portal_url}'}, {'{client_id}'}, {'{pin}'}, {'{order_id}'}
                  </div>
                  <textarea
                    rows={12}
                    value={templateDraft.booking_confirmed_copy}
                    onChange={e =>
                      setTemplateDraft({ ...templateDraft, booking_confirmed_copy: e.target.value })
                    }
                    className="w-full p-3.5 bg-[#F4F9FF] border border-[#CFE3FA] rounded-xl font-mono text-[11px] text-[#0E2440] leading-relaxed focus:outline-none focus:border-[#1C73E8]"
                  />
                </div>
              )}

              {activeTemplateKey === 'pelunasan_fg_reminder' && (
                <div className="space-y-2">
                  <div className="text-[11px] font-mono text-[#435E7E]">
                    Variables: {'{client_name}'}, {'{photo_date}'}, {'{session_time}'}, {'{photo_location}'},{' '}
                    {'{photographer}'}, {'{remaining_balance}'}, {'{order_id}'}, {'{campus}'}
                  </div>
                  <textarea
                    rows={7}
                    value={templateDraft.pelunasan_fg_reminder}
                    onChange={e =>
                      setTemplateDraft({ ...templateDraft, pelunasan_fg_reminder: e.target.value })
                    }
                    className="w-full p-3.5 bg-[#F4F9FF] border border-[#CFE3FA] rounded-xl font-mono text-[11px] text-[#0E2440] leading-relaxed focus:outline-none focus:border-[#1C73E8]"
                  />
                </div>
              )}

              {activeTemplateKey === 'pelunasan_fg_reminder' && (
                <div className="space-y-2">
                  <p className="text-[11px] text-[#435E7E]">
                    This text fills in the <span className="text-[#1458BA] font-semibold">D-1 client chat</span> link in the photographer's Google Calendar invite.
                  </p>
                  <div className="text-[11px] font-mono text-[#435E7E]">
                    Variables: {'{client_name}'}, {'{fg_name}'}, {'{photo_date}'}, {'{session_time}'},{' '}
                    {'{campus}'}, {'{photo_location}'}, {'{package_name}'}, {'{order_id}'}
                  </div>
                  <textarea
                    rows={7}
                    value={templateDraft.fg_h1_client_reminder ?? DEFAULT_FG_H1_TEMPLATE}
                    onChange={e =>
                      setTemplateDraft({ ...templateDraft, fg_h1_client_reminder: e.target.value })
                    }
                    className="w-full p-3.5 bg-[#F4F9FF] border border-[#CFE3FA] rounded-xl font-mono text-[11px] text-[#0E2440] leading-relaxed focus:outline-none focus:border-[#1C73E8]"
                  />
                </div>
              )}
            </div>
          )}

          {/* Subfolder 6: Backup, Panduan & Reset */}
          {activeFolder === 'backup' && (
            <div className="bg-white/84 backdrop-blur-xl border border-[#CFE3FA] rounded-2xl divide-y divide-[#CFE3FA] text-xs">

              <div className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h4 className="font-bold text-sm text-[#0E2440]">JSON Backup Archive</h4>
                  <p className="text-[#435E7E] mt-0.5">
                    Download all client, transaction, package, template, and audit log data.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleExportBackup}
                  className="px-4 py-2 font-bold text-[#FFFFFF] bg-[#1C73E8] hover:bg-[#EAF4FF] rounded-xl flex items-center gap-2 whitespace-nowrap shrink-0"
                >
                  <Download className="w-4 h-4" />
                  <span>Download JSON</span>
                </button>
              </div>

              <div className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1">
                  <h4 className="font-bold text-sm text-[#0E2440]">Weekly Backup to Google Drive</h4>
                  <p className="text-[#435E7E]">
                    Automatic every 7 days when you open the app with Google Drive connected. Saves CSV &amp; JSON files with the backup date in the file name.
                  </p>
                  <p className="text-[#1458BA] font-mono">
                    Last:{' '}
                    {lastDriveBackup
                      ? lastDriveBackup.toLocaleString('id-ID', { dateStyle: 'long', timeStyle: 'short' })
                      : 'never on this device'}
                  </p>
                  {driveBackupMsg && (
                    <p className={`font-semibold ${driveBackupMsg.ok ? 'text-emerald-600' : 'text-rose-600'}`}>
                      {driveBackupMsg.message}
                    </p>
                  )}
                </div>
                <div className="flex gap-2 shrink-0">
                  <a
                    href={getBackupFolderUrl()}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3 py-2 font-bold text-[#1458BA] bg-[#EAF4FF] hover:bg-[#DCEEFF] border border-[#1C73E8]/40 rounded-xl flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <ExternalLink className="w-4 h-4 text-[#1458BA]" />
                    <span>Open Folder</span>
                  </a>
                  <button
                    type="button"
                    disabled={driveBackupBusy}
                    onClick={handleDriveBackupNow}
                    className="px-4 py-2 font-bold text-[#FFFFFF] bg-[#1C73E8] hover:bg-[#DCEEFF] rounded-xl flex items-center gap-2 whitespace-nowrap disabled:opacity-60"
                  >
                    <Upload className="w-4 h-4" />
                    <span>{driveBackupBusy ? 'Uploading...' : 'Back Up Now'}</span>
                  </button>
                </div>
              </div>

              {onImportBackup && (
                <div className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-1">
                    <h4 className="font-bold text-sm text-[#0E2440]">Restore Backup JSON</h4>
                    <p className="text-[#435E7E]">
                      Restore a previous JSON archive into the database.
                    </p>
                    {importStatus && (
                      <p
                        className={`font-semibold ${
                          importStatus.ok ? 'text-emerald-600' : 'text-rose-600'
                        }`}
                      >
                        {importStatus.message}
                      </p>
                    )}
                  </div>
                  <label className="btn-interactive cursor-pointer px-4 py-2 font-bold text-[#1458BA] bg-[#EAF4FF] hover:bg-[#DCEEFF] border border-[#1C73E8]/40 rounded-xl flex items-center gap-2 whitespace-nowrap shrink-0">
                    <Upload className="w-4 h-4 text-[#1458BA]" />
                    <span>Import JSON</span>
                    <input
                      type="file"
                      accept="application/json,.json"
                      onChange={handleImportFileChange}
                      className="hidden"
                    />
                  </label>
                </div>
              )}

              <div className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h4 className="font-bold text-sm text-[#0E2440]">Reset Sample Data</h4>
                  <p className="text-[#435E7E] mt-0.5">
                    Restore the database to the original sample data.
                  </p>
                </div>
                {confirmReset ? (
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        onResetToDefaults();
                        setConfirmReset(false);
                      }}
                      className="px-3.5 py-2 font-bold text-white bg-rose-600 hover:bg-rose-500 rounded-xl"
                    >
                      Yes, Reset Now
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmReset(false)}
                      className="px-3.5 py-2 font-medium text-[#435E7E] hover:text-[#0E2440] bg-[#EAF4FF] border border-[#CFE3FA] rounded-xl"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmReset(true)}
                    className="px-4 py-2 font-medium text-[#435E7E] hover:text-rose-600 bg-[#EAF4FF] hover:bg-rose-50 border border-[#CFE3FA] rounded-xl flex items-center gap-2 whitespace-nowrap shrink-0"
                  >
                    <RotateCcw className="w-4 h-4" />
                    <span>Reset Sample Data</span>
                  </button>
                )}
              </div>
              {onClearAllData && (
                <div className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h4 className="font-bold text-sm text-[#0E2440]">Clear All Data (Start Fresh)</h4>
                    <p className="text-[#435E7E] mt-0.5">
                      Deletes every client, booking request, transaction, and notification (including the
                      sample data). Packages, add-ons, photographers, templates, and Drive settings are kept.
                      Download a JSON backup first if you need one.
                    </p>
                  </div>
                  {confirmClear ? (
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          onClearAllData();
                          setConfirmClear(false);
                        }}
                        className="px-3.5 py-2 font-bold text-white bg-rose-600 hover:bg-rose-500 rounded-xl"
                      >
                        Yes, Delete Everything
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmClear(false)}
                        className="px-3.5 py-2 font-medium text-[#435E7E] hover:text-[#0E2440] bg-[#EAF4FF] border border-[#CFE3FA] rounded-xl"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmClear(true)}
                      className="px-4 py-2 font-medium text-rose-600 bg-[#EAF4FF] hover:bg-rose-50 border border-rose-200 rounded-xl flex items-center gap-2 whitespace-nowrap shrink-0"
                    >
                      <Trash2 className="w-4 h-4" />
                      <span>Clear All Data</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Subfolder 7: Google Drive & Folder */}
          {activeFolder === 'drive' && (
            <div className="p-5 bg-white/84 backdrop-blur-xl border border-[#CFE3FA] rounded-2xl space-y-4 text-xs">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#CFE3FA]">
                <div>
                  <h3 className="text-sm font-bold text-[#0E2440]">
                    Google Drive Account &amp; Root Folder Connection
                  </h3>
                  <p className="text-[#435E7E] mt-0.5">
                    Client folders and Announcement contents are created automatically when a booking is confirmed.
                  </p>
                </div>
                <GoogleDriveButton
                  isConnected={isDriveConnected}
                  userEmail={driveUserEmail}
                  isConnecting={isConnectingDrive}
                  onSignIn={onDriveSignIn}
                  onSignOut={onDriveSignOut}
                />
              </div>

              {driveAuthError && (
                <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl flex items-start gap-2 text-rose-700">
                  <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <span>{driveAuthError}</span>
                </div>
              )}

              <form onSubmit={handleSaveDriveConfig} className="space-y-3.5">
                <div className="space-y-1">
                  <label className="text-[#1458BA] font-bold block">
                    Link Main Drive Root
                  </label>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="url"
                      required
                      value={driveConfigDraft.main_drive_url}
                      onChange={e =>
                        setDriveConfigDraft({ ...driveConfigDraft, main_drive_url: e.target.value })
                      }
                      className="flex-1 px-3 py-2 bg-[#F4F9FF] border border-[#CFE3FA] rounded-xl text-[#0E2440] font-mono focus:outline-none focus:border-[#1C73E8]"
                    />
                    <a
                      href={driveConfigDraft.main_drive_url}
                      target="_blank"
                      rel="noreferrer"
                      className="px-3.5 py-2 rounded-xl bg-[#EAF4FF] hover:bg-[#DCEEFF] border border-[#CFE3FA] text-[#1458BA] font-semibold flex items-center justify-center gap-1.5 shrink-0"
                    >
                      <span>Open</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="text-[#1458BA] font-bold block">
                    Announcement Template Folder Link
                  </label>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="url"
                      required
                      value={driveConfigDraft.announcement_template_url}
                      onChange={e =>
                        setDriveConfigDraft({
                          ...driveConfigDraft,
                          announcement_template_url: e.target.value
                        })
                      }
                      className="flex-1 px-3 py-2 bg-[#F4F9FF] border border-[#CFE3FA] rounded-xl text-[#0E2440] font-mono focus:outline-none focus:border-[#1C73E8]"
                    />
                    <a
                      href={driveConfigDraft.announcement_template_url}
                      target="_blank"
                      rel="noreferrer"
                      className="px-3.5 py-2 rounded-xl bg-[#EAF4FF] hover:bg-[#DCEEFF] border border-[#CFE3FA] text-[#1458BA] font-semibold flex items-center justify-center gap-1.5 shrink-0"
                    >
                      <span>Open</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setShowDriveBlueprint(prev => !prev)}
                    className="px-3 py-2 rounded-xl bg-[#F4F9FF] hover:bg-[#EAF4FF] text-[#435E7E] hover:text-[#0E2440] border border-[#CFE3FA] flex items-center gap-1.5"
                  >
                    <ChevronDown
                      className={`w-3.5 h-3.5 transition-transform ${
                        showDriveBlueprint ? 'rotate-180' : ''
                      }`}
                    />
                    <span>Folder Structure Blueprint</span>
                  </button>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={onResetDriveConfig}
                      className="px-3 py-2 rounded-xl bg-[#EAF4FF] hover:bg-[#DCEEFF] text-[#435E7E] hover:text-[#0E2440] border border-[#CFE3FA] font-medium flex items-center gap-1.5"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Reset Default</span>
                    </button>
                    <button
                      type="submit"
                      className="px-4 py-2 rounded-xl bg-[#1C73E8] hover:bg-[#EAF4FF] text-[#FFFFFF] font-bold flex items-center gap-1.5"
                    >
                      {driveSavedToast ? <Check className="w-3.5 h-3.5" /> : <Save className="w-3.5 h-3.5" />}
                      <span>{driveSavedToast ? 'Saved!' : 'Save'}</span>
                    </button>
                  </div>
                </div>
              </form>

              {showDriveBlueprint && (
                <div className="p-3.5 bg-[#F4F9FF] border border-[#CFE3FA] rounded-xl font-mono text-[11px] text-[#1458BA] space-y-1">
                  <div>Main Drive Root</div>
                  <div className="pl-4">└─ 2027 / 2. February / 08 February / Graduate Name // Campus</div>
                  <div className="pl-8 text-[#0E2440]">├─ JPG</div>
                  <div className="pl-8 text-[#0E2440]">├─ Edited Files</div>
                  <div className="pl-8 text-emerald-600">└─ Announcement (Auto-mirror template)</div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Client Portal Hybrid Chatbot & FAQ Doubt Log */}
      <ChatbotFaqLogPanel />
    </div>
  );
};
