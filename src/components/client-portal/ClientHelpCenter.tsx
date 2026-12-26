import React, { useState } from 'react';
import {
  HelpCircle,
  ChevronDown,
  Camera,
  Sliders,
  Clock,
  Download,
  HardDrive,
  ShieldCheck,
  MessageCircle,
  Search
} from 'lucide-react';
import { buildWhatsAppLink } from '../../utils/formatters';
import { useAdminWhatsapp } from '../../utils/adminContact';

import { BRAND, BANK_LINE } from '../../config/brand';

interface FaqItem {
  id: string;
  category: 'seleksi' | 'editing_revisi' | 'unduh_file' | 'portal_jadwal';
  question: string;
  answer: string;
  highlight?: string;
}

const CLIENT_FAQ_ITEMS: FaqItem[] = [
  {
    id: 'faq-pilih-foto',
    category: 'seleksi',
    question: 'How do I choose photos to be edited in this portal?',
    answer:
      'After the photographer uploads the preview gallery (Stage 03 Photo Gallery), you can click "Let\'s Choose" right away without waiting for Admin approval, or download all raw photos via "Download All" / "Open Drive Link". Choose your favorite photos up to your package quota, then click "Submit Edit List" — your status automatically moves to Stage 05 Editing Process.',
    highlight: 'Clients must finish selecting photos within D+5 after the preview gallery is shared.'
  },
  {
    id: 'faq-kuota-foto',
    category: 'seleksi',
    question: 'Can I have more photos edited beyond my package quota?',
    answer:
      'Of course! To edit more photos than your package quota, you can order the "Extra Edit" add-on through the Analogi Pict Admin via WhatsApp before or during the selection stage. The admin will update your edit quota in the system.'
  },
  {
    id: 'faq-revisi',
    category: 'editing_revisi',
    question: 'What are the revision terms for edited photos?',
    answer:
      'Revisions cover minor adjustments such as exposure, color tone, cropping, or light detail touch-ups so they match the Analogi Pict color grading style. Replacing photos already selected after they enter the editing queue is not a standard revision. Submit revision requests within 2x24 hours after the final results are delivered.',
    highlight: 'Maximum 1 minor revision per final delivery.'
  },
  {
    id: 'faq-batas-editing',
    category: 'editing_revisi',
    question: 'How long does editing my graduation photos take?',
    answer:
      'Editing takes a maximum of D+10 calendar days after your photo selection is finalized by the Admin in Stage 05 Editing Process. You can see the countdown of remaining days directly on the Stage 05 page of this portal.',
    highlight: 'Editing SLA: Maximum 10 calendar days (or faster depending on the queue).'
  },
  {
    id: 'faq-cara-unduh',
    category: 'unduh_file',
    question: 'How do I download my edited photos and raw files (JPG)?',
    answer:
      'When editing is done, the portal moves to Stage 06 Final Delivery. Slide the "Download all files" button to open Google Drive and download the JPG and Edited Photos subfolders at full resolution with no compression. When you\'re done, click "Downloaded, leave a review" to move to Stage 07.'
  },
  {
    id: 'faq-penyimpanan-hapus',
    category: 'unduh_file',
    question: 'How long are my photo files kept in the Analogi Pict Google Drive before deletion?',
    answer:
      'Download links in Stage 06 Final Delivery stay active for 7 calendar days after editing is completed. After 7 days, download access closes automatically, files in the Google Drive folder may be deleted to save storage, and the portal moves to Stage 07 Review. Please download & back up your own copy right away.',
    highlight: 'Important: Download and back up the JPG & Edited Files subfolders before the 7-day limit ends!'
  },
  {
    id: 'faq-login-pin',
    category: 'portal_jadwal',
    question: 'How do I sign in if I forget my Client ID or access PIN?',
    answer:
      'Sign in using your 3-digit Client ID (e.g. 001 or Order ID AP001-120127) and the 5-digit access PIN sent by the admin via WhatsApp. If you forget it or have trouble signing in, contact the Analogi Pict Admin via WhatsApp to get your portal access details again.'
  },
  {
    id: 'faq-reschedule-pelunasan',
    category: 'portal_jadwal',
    question: 'What are the rescheduling and final payment terms?',
    answer:
      `Schedule or session time changes can be requested up to D-7 before the photo session, as long as a replacement photographer slot is available. The remaining package balance must be paid no later than D-1 before the session to the official account ${BANK_LINE}.`
  }
];

const CATEGORIES: Array<{ id: 'all' | FaqItem['category']; label: string; icon: React.ElementType }> = [
  { id: 'all', label: 'All Topics', icon: HelpCircle },
  { id: 'seleksi', label: 'Choosing Photos', icon: Sliders },
  { id: 'editing_revisi', label: 'Editing & Revisions', icon: Clock },
  { id: 'unduh_file', label: 'Download & Save Files', icon: HardDrive },
  { id: 'portal_jadwal', label: 'Portal & Schedule', icon: ShieldCheck }
];

interface ClientHelpCenterProps {
  clientName?: string;
  orderId?: string;
  compact?: boolean;
}

export const ClientHelpCenter: React.FC<ClientHelpCenterProps> = ({
  clientName,
  orderId,
  compact = false
}) => {
  const [activeCategory, setActiveCategory] = useState<'all' | FaqItem['category']>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [openFaqId, setOpenFaqId] = useState<string>('');

  const filteredFaqs = CLIENT_FAQ_ITEMS.filter(item => {
    const matchesCat = activeCategory === 'all' || item.category === activeCategory;
    if (!matchesCat) return false;
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      item.question.toLowerCase().includes(q) ||
      item.answer.toLowerCase().includes(q) ||
      (item.highlight && item.highlight.toLowerCase().includes(q))
    );
  });

  const waSupportMessage = clientName
    ? `Hello Analogi Pict Admin, I am ${clientName}${
        orderId ? ` (${orderId})` : ''
      } and I need help with the Client Portal.`
    : 'Hello Analogi Pict Admin, I need help using the Client Portal.';

  const adminWa = useAdminWhatsapp();
  const waSupportUrl = buildWhatsAppLink(adminWa, waSupportMessage);

  return (
    <section
      id="client-help-center"
      className={`bg-[#F4F9FF] border border-[#CFE3FA] rounded-[22px] shadow-[0_2px_12px_rgba(24,20,16,0.04)] overflow-hidden text-left ${
        compact ? 'p-4' : 'p-5 sm:p-6'
      }`}
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-3 pb-3 border-b border-[#CFE3FA]">
        <div className="min-w-0">
          <p className="font-['Playfair_Display'] italic text-xs text-[#1458BA]">Help Center</p>
          <h2 className="font-['Playfair_Display'] text-base sm:text-lg font-bold text-[#0E2440] leading-snug">
            Frequently Asked Questions
          </h2>
        </div>
        <a
          href={waSupportUrl}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center justify-center gap-1.5 min-h-[36px] px-3 rounded-full text-[11.5px] font-semibold text-[#0E2440] bg-white hover:bg-[#EAF4FF] transition-colors shrink-0"
        >
          <MessageCircle className="w-3.5 h-3.5" />
          <span>Ask Admin</span>
        </a>
      </div>

      {/* Compact Search & Category Filter */}
      <div className="py-3 space-y-2.5">
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-[#6C86A6] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            placeholder="Search questions (e.g. choose photos, revision, delete files, download, PIN)..."
            className="w-full min-h-[38px] pl-9 pr-3 py-1.5 bg-[#F4F9FF] border border-[#CFE3FA] rounded-full text-xs text-[#0E2440] placeholder-[#435E7E] focus:outline-none focus:border-[#1C73E8] transition-colors"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {CATEGORIES.map(cat => {
            const Icon = cat.icon;
            const isActive = activeCategory === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setActiveCategory(cat.id)}
                className={`px-3 py-1.5 rounded-full text-[11px] font-semibold flex items-center gap-1.5 transition-colors border cursor-pointer ${
                  isActive
                    ? 'bg-white text-[#0E2440] border-[#CFE3FA]'
                    : 'bg-[#F4F9FF] text-[#435E7E] hover:bg-[#DCEEFF] hover:text-white border-[#CFE3FA]'
                }`}
              >
                <Icon className="w-3 h-3" />
                <span>{cat.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Fixed-Height Scrollable Accordion FAQ List with Right Scrollbar */}
      <div
        className={`portal-faq-scroll overflow-y-auto pr-2 space-y-2 ${
          compact ? 'max-h-[215px]' : 'max-h-[320px]'
        }`}
      >
        {filteredFaqs.length === 0 ? (
          <div className="p-5 bg-[#F4F9FF] border border-[#CFE3FA] rounded-[16px] text-center text-xs text-[#6C86A6]">
            No matching topic. Try other keywords or contact the admin on WhatsApp.
          </div>
        ) : (
          filteredFaqs.map(item => {
            const isOpen = openFaqId === item.id;
            return (
              <div
                key={item.id}
                className={`rounded-[16px] border transition-colors ${
                  isOpen
                    ? 'bg-[#F4F9FF] border-[#1C73E8]/55 shadow-xs'
                    : 'bg-[#F4F9FF] border-[#CFE3FA] hover:border-[#1C73E8]'
                }`}
              >
                <button
                  type="button"
                  aria-expanded={isOpen}
                  onClick={() => setOpenFaqId(isOpen ? '' : item.id)}
                  className="w-full px-3.5 py-3 text-left flex items-center justify-between gap-2.5 cursor-pointer"
                >
                  <span className="text-[12.5px] sm:text-[13px] font-semibold text-[#0E2440] leading-snug">
                    {item.question}
                  </span>
                  <ChevronDown
                    className={`w-4 h-4 shrink-0 transition-transform duration-200 ${
                      isOpen ? 'rotate-180 text-[#1458BA]' : 'text-[#6C86A6]'
                    }`}
                  />
                </button>

                <div
                  className={`grid transition-[grid-template-rows] duration-250 ease-out ${
                    isOpen ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'
                  }`}
                >
                  <div className="overflow-hidden">
                    <div className="px-3.5 pb-3.5 pt-2 border-t border-[#CFE3FA] space-y-2 text-xs">
                      <p className="text-[#435E7E] leading-relaxed">{item.answer}</p>
                      {item.highlight && (
                        <div className="px-3 py-2 rounded-xl bg-[#1C73E8]/10 border border-[#1C73E8]/30 text-[#1458BA] font-medium">
                          {item.highlight}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Subtle Scroll Hint Footer */}
      {filteredFaqs.length > 3 && (
        <div className="pt-2.5 text-center text-[11px] text-[#435E7E]">
          Scroll down to see more questions ({filteredFaqs.length} topics)
        </div>
      )}
    </section>
  );
};
