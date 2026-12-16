import React, { useState } from 'react';
import { HelpCircle, ChevronDown, MessageCircle } from 'lucide-react';
import { buildWhatsAppLink } from '../../utils/formatters';
import { useAdminWhatsapp } from '../../utils/adminContact';

import { BRAND, BANK_LINE } from '../../config/brand';

interface BookingFaqItem {
  id: string;
  question: string;
  answer: string;
  highlight?: string;
}

const BOOKING_FAQ: BookingFaqItem[] = [
  {
    id: 'bf-multi',
    question: 'Can I book more than one session, e.g. morning and afternoon?',
    answer:
      'Yes. Click "Add Session" at the top of the form, then fill in the package, date, time, and location for each session. For example, Aurora at 06:00–07:00 and Aurora at 16:00–17:00. Each session is recorded as a separate booking, and the admin will confirm the details via WhatsApp.',
    highlight: 'Session times on the same day must not overlap.'
  },
  {
    id: 'bf-alur',
    question: 'What happens after I submit the form?',
    answer:
      'Your details enter the admin queue. The admin will contact you via WhatsApp to confirm the schedule and share the deposit payment details. Your slot is held for 3 calendar days until the deposit is verified.'
  },
  {
    id: 'bf-dp',
    question: 'How much is the deposit and where do I transfer it?',
    answer:
      `The schedule-locking deposit is Rp 100.000, transferred to ${BANK_LINE}. After transferring, send the proof of payment directly to the admin via WhatsApp.`
  },
  {
    id: 'bf-lokasi',
    question: 'Why do I need to fill in the photo location?',
    answer:
      'The photo location isn\'t always the same as your campus. You may choose a spot outside campus. With a clear location and spot, the photographer won\'t go to the wrong place and there\'s no miscommunication on the day.'
  },
  {
    id: 'bf-jam',
    question: 'How should I write the session time?',
    answer:
      'Write the start and end time range, e.g. 08:30 - 10:00. The admin uses this to schedule photographers, so choose the time you really want.'
  },
  {
    id: 'bf-edit',
    question: 'What does "Edit Quota" mean in a package?',
    answer:
      'The edit quota is the number of photos from your session that the Analogi Pict team will professionally edit. To edit more, choose the Extra Edit add-on when filling in the form or ask the admin.'
  },
  {
    id: 'bf-ubah',
    question: 'Can I change my schedule after booking?',
    answer:
      'Changes can be requested up to D-7 before the session day, as long as a replacement photographer slot is available. Contact the admin via WhatsApp to request a change.'
  }
];

export const BookingFaq: React.FC = () => {
  const adminWa = useAdminWhatsapp();
  const [open, setOpen] = useState<string>('');
  const [expanded, setExpanded] = useState(false);
  const wa = buildWhatsAppLink(
    adminWa,
    'Hello Analogi Pict Admin, I\'d like to ask something before filling in the booking form.'
  );

  return (
    <section
      id="booking-faq"
      className="mt-8 p-5 sm:p-6 bg-white/84 backdrop-blur-xl border border-[#CFE3FA] rounded-2xl space-y-4"
    >
      <button
        type="button"
        aria-expanded={expanded}
        onClick={() => setExpanded(v => !v)}
        className="w-full flex items-center justify-between gap-3 text-left"
      >
        <span className="inline-flex items-center gap-1.5 text-sm font-bold text-[#0E2440]">
          <HelpCircle className="w-4 h-4 text-[#1458BA]" />
          Frequently asked questions
        </span>
        <ChevronDown
          className={`w-4 h-4 text-[#1458BA] shrink-0 transition-transform duration-300 ${
            expanded ? 'rotate-180' : ''
          }`}
        />
      </button>

      {expanded && (
      <>
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[#CFE3FA]">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#1C73E8]/15 border border-[#1C73E8]/30 text-[11px] font-semibold text-[#1458BA]">
            <HelpCircle className="w-3.5 h-3.5 text-[#1458BA]" />
            <span>FAQ Booking</span>
          </div>
          <h2 className="text-base font-bold text-[#0E2440]">Frequently asked questions</h2>
        </div>
        <a
          href={wa}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold text-[#FFFFFF] bg-[#1C73E8] hover:bg-[#4BA3F7] shrink-0"
        >
          <MessageCircle className="w-4 h-4" />
          <span>Ask Admin on WhatsApp</span>
        </a>
      </div>

      <div className="space-y-2.5">
        {BOOKING_FAQ.map(item => {
          const isOpen = open === item.id;
          return (
            <div
              key={item.id}
              className={`rounded-xl border transition-colors ${
                isOpen ? 'bg-[#F4F9FF] border-[#1C73E8]/50' : 'bg-[#F4F9FF]/90 border-[#CFE3FA]'
              }`}
            >
              <button
                type="button"
                aria-expanded={isOpen}
                onClick={() => setOpen(isOpen ? '' : item.id)}
                className="w-full px-4 py-3.5 text-left flex items-center justify-between gap-3"
              >
                <span className="text-xs sm:text-sm font-bold text-[#0E2440]">{item.question}</span>
                <ChevronDown
                  className={`w-4 h-4 text-[#1458BA] shrink-0 transition-transform duration-300 ${
                    isOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>
              <div
                className={`grid transition-[grid-template-rows] duration-300 ease-out ${
                  isOpen ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'
                }`}
              >
                <div className="overflow-hidden">
                  <div className="px-4 pb-4 pt-1 border-t border-[#CFE3FA]/70 space-y-2.5 text-xs">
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
        })}
      </div>
      </>
      )}
    </section>
  );
};
