import React, { useState } from 'react';
import {
  Inbox,
  Clock,
  Phone,
  CheckCircle2,
  Calendar,
  Sparkles,
  Plus,
  AlertTriangle,
  ExternalLink,
  MessageSquare,
  ShieldCheck,
  Copy,
  Check,
  FolderOpen,
  Loader2
} from 'lucide-react';
import { BookingRequest, PackagePlan, Region, ClientBooking, MessageTemplates } from '../../types';
import type { ProvisionClientDriveResult } from '../../services/googleDriveAuth';
import { GoogleDriveButton } from '../common/GoogleDriveButton';
import {
  formatRupiah,
  formatDateIndo,
  buildWhatsAppLink,
  renderMessageTemplate
} from '../../utils/formatters';

interface BookingRequestsViewProps {
  requests: BookingRequest[];
  packages: PackagePlan[];
  messageTemplates: MessageTemplates;
  selectedYear: number;
  isDriveConnected: boolean;
  driveUserEmail?: string | null;
  isConnectingDrive?: boolean;
  driveAuthError?: string | null;
  onDriveSignIn: () => Promise<boolean>;
  onDriveSignOut: () => void;
  onProvisionClientDriveFolder: (
    clientId: string,
    overrideClient?: ClientBooking
  ) => Promise<ProvisionClientDriveResult>;
  onConfirmRequest: (
    requestId: string
  ) => { client: ClientBooking; drivePromise: Promise<ProvisionClientDriveResult> } | null;
  onOpenNewBookingModal: () => void;
}

export const BookingRequestsView: React.FC<BookingRequestsViewProps> = ({
  requests,
  packages,
  messageTemplates,
  selectedYear,
  isDriveConnected,
  driveUserEmail,
  isConnectingDrive = false,
  driveAuthError,
  onDriveSignIn,
  onDriveSignOut,
  onProvisionClientDriveFolder,
  onConfirmRequest,
  onOpenNewBookingModal
}) => {
  const [filterStatus, setFilterStatus] = useState<string>('all');
  const [showCopyToast, setShowCopyToast] = useState(false);
  const [copiedPublicFormUrl, setCopiedPublicFormUrl] = useState(false);
  const [confirmedSuccessModal, setConfirmedSuccessModal] = useState<{
    client: ClientBooking;
    order_id: string;
    client_id_display: string;
    pin: string;
    client_name: string;
    phone: string;
    portal_url: string;
    driveStatus: 'creating' | 'created' | 'needs_auth' | 'error';
    drivePath: string;
    driveUrl?: string;
    jpgUrl?: string;
    editedUrl?: string;
    announcementUrl?: string;
    mirroredCount?: number;
    driveError?: string;
  } | null>(null);

  const filteredRequests = requests.filter(r => {
    if (filterStatus === 'all') return true;
    return r.status === filterStatus;
  });

  const applyDriveResultToModal = (clientId: string, res: ProvisionClientDriveResult) => {
    setConfirmedSuccessModal(prev => {
      if (!prev || prev.client.id !== clientId) return prev;
      if (res.ok && res.clientFolderUrl) {
        return {
          ...prev,
          driveStatus: 'created',
          drivePath: res.fullPath || prev.drivePath,
          driveUrl: res.clientFolderUrl,
          jpgUrl: res.jpgFolderUrl,
          editedUrl: res.editedFolderUrl,
          announcementUrl: res.announcementFolderUrl,
          mirroredCount: res.mirroredCount
        };
      }
      return {
        ...prev,
        driveStatus: res.reason === 'no_token' ? 'needs_auth' : 'error',
        driveError: res.errorMessage
      };
    });
  };

  const handleConfirmAndCreateBooking = (req: BookingRequest) => {
    const result = onConfirmRequest(req.id);
    if (!result) return;

    const { client: newClient, drivePromise } = result;
    const orderId = newClient.order_id || 'AP001-120127';
    const matches = orderId.match(/^[A-Z]+(\d{3})/i);
    const id3Digit = matches ? matches[1] : newClient.client_id_display || '001';
    const pinCode = newClient.portal_pin_display || '1201';
    const portalUrl = `${window.location.origin}?client_id=${id3Digit}`;

    setConfirmedSuccessModal({
      client: newClient,
      order_id: orderId,
      client_id_display: id3Digit,
      pin: pinCode,
      client_name: newClient.client_name,
      phone: newClient.phone,
      portal_url: portalUrl,
      driveStatus: 'creating',
      drivePath: newClient.drive_folder_path || ''
    });

    drivePromise.then(res => {
      applyDriveResultToModal(newClient.id, res);
    });
  };

  const handleConnectAndCreateDriveFolder = async () => {
    if (!confirmedSuccessModal) return;
    const targetClient = confirmedSuccessModal.client;

    if (!isDriveConnected) {
      const signedIn = await onDriveSignIn();
      if (!signedIn) return;
    }

    setConfirmedSuccessModal(prev =>
      prev && prev.client.id === targetClient.id
        ? { ...prev, driveStatus: 'creating', driveError: undefined }
        : prev
    );

    const res = await onProvisionClientDriveFolder(targetClient.id, targetClient);
    applyDriveResultToModal(targetClient.id, res);
  };

  const handleCopyConfirmationMessage = async () => {
    if (!confirmedSuccessModal) return;

    const confirmationText = renderMessageTemplate(
      messageTemplates.booking_confirmed_copy,
      {
        client_name: confirmedSuccessModal.client_name,
        portal_url: confirmedSuccessModal.portal_url,
        client_id: confirmedSuccessModal.client_id_display,
        pin: confirmedSuccessModal.pin,
        order_id: confirmedSuccessModal.order_id
      }
    );

    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(confirmationText);
      } else {
        throw new Error('Clipboard fallback');
      }
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = confirmationText;
      textarea.setAttribute('readonly', '');
      textarea.style.position = 'fixed';
      textarea.style.left = '-9999px';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
    }

    setShowCopyToast(true);
    setTimeout(() => setShowCopyToast(false), 3000);
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Top Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-5 bg-white/84 backdrop-blur-xl border border-[#CFE3FA] rounded-2xl">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Inbox className="w-5 h-5 text-[#1458BA]" />
            <h2 className="text-base font-bold text-[#0E2440]">
              Booking Requests Queue ({requests.length})
            </h2>
          </div>
          <p className="text-xs text-[#435E7E]">
            Prospective client data comes in through the reservation form. Requests are valid for 3 calendar days before auto-expiring if the deposit has not been verified.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <GoogleDriveButton
            isConnected={isDriveConnected}
            userEmail={driveUserEmail}
            isConnecting={isConnectingDrive}
            onSignIn={() => {
              void onDriveSignIn();
            }}
            onSignOut={onDriveSignOut}
            compact
          />

          <button
            type="button"
            onClick={async () => {
              const url = `${window.location.origin}?book=1`;
              try {
                await navigator.clipboard.writeText(url);
              } catch {
                // Ignore clipboard denial
              }
              setCopiedPublicFormUrl(true);
              setTimeout(() => setCopiedPublicFormUrl(false), 2500);
            }}
            className="flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold text-[#1458BA] bg-[#F4F9FF] hover:bg-[#EAF4FF] border border-[#CFE3FA] rounded-xl transition-all shrink-0"
          >
            {copiedPublicFormUrl ? (
              <Check className="w-3.5 h-3.5 text-emerald-600" />
            ) : (
              <Copy className="w-3.5 h-3.5 text-[#1458BA]" />
            )}
            <span>{copiedPublicFormUrl ? 'Form Link Copied!' : 'Copy Public Form Link'}</span>
          </button>

          <button
            onClick={onOpenNewBookingModal}
            className="flex items-center gap-2 px-4 py-2.5 text-xs font-bold text-[#FFFFFF] bg-[#1C73E8] hover:bg-[#4BA3F7] rounded-xl transition-all shadow-md active:scale-95 shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>Fill In New Reservation Form</span>
          </button>
        </div>
      </div>

      {driveAuthError && (
        <div className="p-3.5 bg-rose-50 border border-rose-200 rounded-xl flex items-start gap-2 text-xs text-rose-700">
          <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
          <span>{driveAuthError}</span>
        </div>
      )}

      {/* Requests List */}
      {filteredRequests.length === 0 ? (
        <div className="p-12 text-center bg-white/84 backdrop-blur-xl border border-[#CFE3FA] rounded-2xl space-y-3">
          <CheckCircle2 className="w-8 h-8 text-[#1458BA] mx-auto opacity-70" />
          <h3 className="text-sm font-bold text-[#0E2440]">
            No pending requests in the queue.
          </h3>
          <p className="text-xs text-[#6C86A6] max-w-md mx-auto">
            All prospective graduates have been confirmed as official bookings in the Main Database.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredRequests.map(req => {
            const waTemplate = renderMessageTemplate(messageTemplates.dp_followup, {
              client_name: req.client_name,
              package_name: req.package_name,
              campus: req.campus,
              total_price: formatRupiah(req.total_price || req.package_price)
            });
            const waLink = buildWhatsAppLink(req.phone, waTemplate);

            return (
              <div
                key={req.id}
                className="bg-white/84 backdrop-blur-xl border border-[#CFE3FA] rounded-2xl p-5 flex flex-col justify-between hover:border-[#1C73E8]/40 transition-colors space-y-4"
              >
                {/* Header & Badges */}
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-[11px] font-mono uppercase font-bold text-[#1458BA] bg-[#1C73E8]/15 px-2 py-0.5 rounded border border-[#1C73E8]/30">
                      Region {req.region}
                    </span>
                    <span className="text-[11px] font-mono text-amber-600 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded flex items-center gap-1">
                      <Clock className="w-3 h-3" />
                      <span>Exp: {formatDateIndo(req.expires_at)}</span>
                    </span>
                  </div>

                  <h3 className="text-sm font-bold text-[#0E2440]">{req.client_name}</h3>
                  <div className="text-xs text-[#435E7E] space-y-1">
                    <div className="flex items-center justify-between">
                      <p className="font-medium text-[#1458BA]">
                        {req.package_name}
                        {req.session_total && req.session_total > 1 && (
                          <span className="ml-2 px-1.5 py-0.5 rounded-md bg-[#1C73E8]/15 border border-[#1C73E8]/40 text-[10px] font-mono font-bold text-[#1458BA]">
                            Session {req.session_no}/{req.session_total}
                          </span>
                        )}
                      </p>
                      <span className="font-mono font-bold text-[#1458BA]">
                        {formatRupiah(req.total_price || req.package_price)}
                      </span>
                    </div>
                    <p>{req.campus}</p>
                    {req.selected_addons && req.selected_addons.length > 0 && (
                      <p className="text-[11px] text-emerald-600">
                        + {req.selected_addons.join(', ')}
                      </p>
                    )}
                    {req.photo_date && (
                      <p className="font-mono text-[11px] text-[#6C86A6]">
                        Photo Plan: {formatDateIndo(req.photo_date)} ({req.session_time || 'Flexible time'})
                      </p>
                    )}
                  </div>

                  {req.notes && (
                    <p className="text-xs text-[#6C86A6] italic bg-[#EAF4FF] p-2 rounded-lg border border-[#CFE3FA]/50">
                      "{req.notes}"
                    </p>
                  )}
                </div>

                {/* WhatsApp & DP Verification Flow (Section 8.2) */}
                <div className="space-y-2 pt-2 border-t border-[#CFE3FA]">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-[#6C86A6]">Status DP Rp100.000:</span>
                    <span className="font-bold text-amber-600">Awaiting Verification</span>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    {/* 1. Hubungi WhatsApp */}
                    <a
                      href={waLink}
                      target="_blank"
                      rel="noreferrer"
                      className="py-2 px-3 text-xs font-medium text-emerald-600 bg-emerald-50 hover:bg-emerald-50 border border-emerald-200 rounded-xl transition-colors flex items-center justify-center gap-1.5"
                    >
                      <Phone className="w-3.5 h-3.5" />
                      <span>WhatsApp Client</span>
                    </a>

                    {/* 2. Konfirmasi & Buat Booking Button (Section 8.2 step 6) */}
                    <button
                      onClick={() => handleConfirmAndCreateBooking(req)}
                      className="py-2 px-3 text-xs font-bold text-[#FFFFFF] bg-[#1C73E8] hover:bg-[#4BA3F7] rounded-xl transition-colors flex items-center justify-center gap-1.5 shadow-sm active:scale-95"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Confirm Booking</span>
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Confirmation Success Modal */}
      {confirmedSuccessModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#3A2631]/40 backdrop-blur-sm p-4">
          <div className="bg-white/84 backdrop-blur-xl border border-[#1C73E8]/50 rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl animate-in zoom-in-95 duration-150">
            <div className="w-12 h-12 rounded-full bg-[#1C73E8]/20 border border-[#1C73E8]/40 flex items-center justify-center text-[#1458BA] mx-auto">
              <Sparkles className="w-6 h-6" />
            </div>

            <div className="text-center space-y-1">
              <h3 className="text-base font-bold text-[#0E2440]">
                Official Booking Created!
              </h3>
              <p className="text-xs text-[#435E7E]">
                The system automatically created the Booking ID, Client Portal PIN, unique access token, and registered the Google Drive folder.
              </p>
            </div>

            <div className="p-4 bg-[#F4F9FF] border border-[#CFE3FA] rounded-xl space-y-2.5 text-xs">
              <div className="flex justify-between items-center pb-2 border-b border-[#CFE3FA]/50">
                <span className="text-[#6C86A6]">Booking Number (Invoice):</span>
                <span className="font-mono font-bold text-[#1458BA]">
                  {confirmedSuccessModal.order_id}
                </span>
              </div>
              <div className="flex justify-between items-center pb-2 border-b border-[#CFE3FA]/50">
                <span className="text-[#6C86A6]">Client Name:</span>
                <span className="font-semibold text-[#0E2440]">
                  {confirmedSuccessModal.client_name}
                </span>
              </div>
              <div className="flex justify-between items-center pb-2 border-b border-[#CFE3FA]/50">
                <div>
                  <span className="text-[#6C86A6] block">Client Portal ID (3 Digits):</span>
                  <span className="text-[10px] text-[#1458BA]">Used for login</span>
                </div>
                <span className="font-mono text-base font-extrabold text-[#1458BA] bg-[#1C73E8]/15 px-2.5 py-0.5 rounded border border-[#1C73E8]/30">
                  {confirmedSuccessModal.client_id_display}
                </span>
              </div>
              <div className="flex justify-between items-center pb-2 border-b border-[#CFE3FA]/50">
                <div>
                  <span className="text-[#6C86A6] block">Access PIN (5 random digits):</span>
                  <span className="text-[10px] text-emerald-600">Random 5-digit PIN, generated automatically</span>
                </div>
                <span className="font-mono text-base font-extrabold text-emerald-600 bg-emerald-50 px-2.5 py-0.5 rounded border border-emerald-200">
                  {confirmedSuccessModal.pin}
                </span>
              </div>
              <div className="pt-1">
                <span className="text-[#6C86A6] block text-[11px]">Graduate Portal Link:</span>
                <span className="font-mono text-[11px] text-[#435E7E] break-all block mt-0.5">
                  {confirmedSuccessModal.portal_url}
                </span>
              </div>
            </div>

            {/* Automatic Google Drive Folder Provisioning Status */}
            <div className="p-3.5 bg-[#F4F9FF] border border-[#CFE3FA] rounded-xl space-y-2.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-[#1458BA] flex items-center gap-1.5">
                  <FolderOpen className="w-4 h-4 text-[#1458BA]" />
                  <span>Client Google Drive Folder</span>
                </span>
                {confirmedSuccessModal.driveStatus === 'creating' && (
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#1458BA]">
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Creating folder...</span>
                  </span>
                )}
                {confirmedSuccessModal.driveStatus === 'created' && (
                  <span className="px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-600 text-[10px] font-bold">
                    Created Automatically
                  </span>
                )}
                {(confirmedSuccessModal.driveStatus === 'needs_auth' ||
                  confirmedSuccessModal.driveStatus === 'error') && (
                  <span className="px-2 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-600 text-[10px] font-bold">
                    Waiting for Drive Connection
                  </span>
                )}
              </div>

              <div className="font-mono text-[10px] text-[#435E7E] break-all">
                {confirmedSuccessModal.drivePath}
              </div>

              {confirmedSuccessModal.driveStatus === 'created' && confirmedSuccessModal.driveUrl && (
                <div className="space-y-2 pt-1">
                  <div className="grid grid-cols-3 gap-1.5 text-[10px]">
                    <a
                      href={confirmedSuccessModal.jpgUrl || confirmedSuccessModal.driveUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="px-2 py-1 rounded bg-white/84 backdrop-blur-xl hover:bg-[#EAF4FF] border border-[#CFE3FA] text-[#0E2440] flex items-center justify-between gap-1 truncate"
                    >
                      <span className="truncate font-semibold">JPG</span>
                      <ExternalLink className="w-2.5 h-2.5 text-[#1458BA] shrink-0" />
                    </a>
                    <a
                      href={confirmedSuccessModal.editedUrl || confirmedSuccessModal.driveUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="px-2 py-1 rounded bg-white/84 backdrop-blur-xl hover:bg-[#EAF4FF] border border-[#CFE3FA] text-[#0E2440] flex items-center justify-between gap-1 truncate"
                    >
                      <span className="truncate font-semibold">Edited Files</span>
                      <ExternalLink className="w-2.5 h-2.5 text-[#1458BA] shrink-0" />
                    </a>
                    <a
                      href={confirmedSuccessModal.announcementUrl || confirmedSuccessModal.driveUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="px-2 py-1 rounded bg-white/84 backdrop-blur-xl hover:bg-[#EAF4FF] border border-[#CFE3FA] text-[#0E2440] flex items-center justify-between gap-1 truncate"
                    >
                      <span className="truncate font-semibold">
                        Announcement ({confirmedSuccessModal.mirroredCount ?? 0})
                      </span>
                      <ExternalLink className="w-2.5 h-2.5 text-[#1458BA] shrink-0" />
                    </a>
                  </div>

                  <a
                    href={confirmedSuccessModal.driveUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="w-full py-2 px-3 rounded-lg bg-emerald-50 hover:bg-emerald-50 border border-emerald-200 text-emerald-600 font-semibold flex items-center justify-center gap-1.5"
                  >
                    <span>Open Client Drive Folder</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>
              )}

              {(confirmedSuccessModal.driveStatus === 'needs_auth' ||
                confirmedSuccessModal.driveStatus === 'error') && (
                <div className="space-y-2 pt-1">
                  <p className="text-[11px] text-amber-600 leading-relaxed">
                    {confirmedSuccessModal.driveError ||
                      'Connect Google Drive so the system immediately creates the client folder + JPG, Edited Files, and Announcement subfolders.'}
                  </p>
                  <button
                    type="button"
                    onClick={handleConnectAndCreateDriveFolder}
                    disabled={isConnectingDrive}
                    className="w-full py-2 px-3 rounded-lg bg-[#EAF4FF] hover:bg-[#DCEEFF] border border-[#1C73E8]/50 text-[#1458BA] font-bold flex items-center justify-center gap-1.5 transition-colors"
                  >
                    {isConnectingDrive ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-[#1458BA]" />
                    ) : (
                      <FolderOpen className="w-3.5 h-3.5 text-[#1458BA]" />
                    )}
                    <span>
                      {isDriveConnected
                        ? 'Try Creating Drive Folder Now'
                        : 'Connect Google Drive & Create Folder Now'}
                    </span>
                  </button>
                </div>
              )}
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              <button
                type="button"
                onClick={handleCopyConfirmationMessage}
                className="flex-1 py-3 px-4 text-xs font-extrabold text-[#1458BA] bg-[#1C73E8] hover:bg-[#F9CAD8] active:scale-[0.98] rounded-xl transition-all shadow-[0_6px_20px_-6px_rgba(217, 87, 127,0.55)] text-center flex items-center justify-center gap-2 cursor-pointer"
              >
                {showCopyToast ? (
                  <Check className="w-3.5 h-3.5 text-[#FFFFFF]" />
                ) : (
                  <Copy className="w-3.5 h-3.5 text-[#FFFFFF]" />
                )}
                <span>Copy Confirmation Text</span>
              </button>

              <button
                type="button"
                onClick={() => setConfirmedSuccessModal(null)}
                className="py-3 px-4 text-xs font-semibold text-[#0E2440] bg-[#EAF4FF] hover:bg-[#DCEEFF] border border-[#CFE3FA] rounded-xl transition-colors"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Copy Feedback Toast */}
      {showCopyToast && (
        <div
          role="status"
          className="fixed bottom-6 left-1/2 -translate-x-1/2 z-[60] px-4 py-2.5 rounded-xl bg-white/84 backdrop-blur-xl border border-[#1C73E8]/60 shadow-2xl flex items-center gap-2 text-xs font-semibold text-[#0E2440] animate-in fade-in slide-in-from-bottom-2 duration-150"
        >
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>Confirmation text copied!</span>
        </div>
      )}
    </div>
  );
};
