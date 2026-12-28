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
    question: 'Bagaimana cara memilih foto yang ingin diedit di portal ini?',
    answer:
      'Setelah fotografer mengunggah galeri pratinjau (Tahap 03 Galeri Foto), kamu bisa langsung geser tombol "Mulai memilih foto" tanpa menunggu persetujuan admin, atau unduh semua foto mentah lewat "Unduh Semua" / "Buka Drive". Pilih foto favorit sesuai kuota paketmu, lalu kirim lewat "Kirim Daftar Edit". Statusmu otomatis pindah ke Tahap 05 Proses Edit.',
    highlight: 'Pemilihan foto paling lambat H+5 setelah galeri pratinjau dibagikan.'
  },
  {
    id: 'faq-kuota-foto',
    category: 'seleksi',
    question: 'Bisa edit foto lebih banyak dari kuota paket?',
    answer:
      'Bisa! Untuk mengedit lebih banyak foto dari kuota paket, pesan add-on "Extra Edit" ke Admin Analogi Pict lewat WhatsApp sebelum atau saat tahap pemilihan foto. Admin akan memperbarui kuota editmu di sistem.'
  },
  {
    id: 'faq-revisi',
    category: 'editing_revisi',
    question: 'Apa ketentuan revisi foto hasil edit?',
    answer:
      'Revisi mencakup penyesuaian kecil seperti exposure, warna, crop, atau sentuhan detail ringan agar sesuai gaya color grading Analogi Pict. Mengganti foto yang sudah dipilih setelah masuk antrean edit tidak termasuk revisi standar. Ajukan revisi paling lambat 2x24 jam setelah hasil akhir dikirim.',
    highlight: 'Maksimal 1 kali revisi kecil per pengiriman hasil akhir.'
  },
  {
    id: 'faq-batas-editing',
    category: 'editing_revisi',
    question: 'Berapa lama proses edit foto wisudaku?',
    answer:
      'Proses edit paling lama H+10 hari kalender setelah pilihan fotomu masuk ke Tahap 05 Proses Edit. Hitung mundur sisa harinya bisa dilihat langsung di halaman Tahap 05 portal ini.',
    highlight: 'Waktu edit: maksimal 10 hari kalender (bisa lebih cepat, tergantung antrean).'
  },
  {
    id: 'faq-cara-unduh',
    category: 'unduh_file',
    question: 'Bagaimana cara mengunduh foto hasil edit dan file mentah (JPG)?',
    answer:
      'Setelah editing selesai, portal pindah ke Tahap 06 Hasil Akhir. Geser tombol "Geser untuk mengunduh semua file" untuk membuka Google Drive, lalu unduh subfolder JPG dan Foto Edit dalam resolusi penuh tanpa kompresi. Setelah selesai, tekan "Sudah diunduh, beri ulasan" untuk lanjut ke Tahap 07.'
  },
  {
    id: 'faq-penyimpanan-hapus',
    category: 'unduh_file',
    question: 'Berapa lama file fotoku disimpan di Google Drive Analogi Pict sebelum dihapus?',
    answer:
      'Link unduhan di Tahap 06 Hasil Akhir aktif selama 7 hari kalender setelah editing selesai. Setelah 7 hari, akses unduhan otomatis ditutup, file di folder Google Drive bisa dihapus untuk menghemat penyimpanan, dan portal pindah ke Tahap 07. Segera unduh dan simpan salinanmu sendiri ya.',
    highlight: 'Penting: unduh dan simpan subfolder JPG & Foto Edit sebelum batas 7 hari berakhir!'
  },
  {
    id: 'faq-login-pin',
    category: 'portal_jadwal',
    question: 'Bagaimana cara masuk kalau lupa ID Klien atau PIN akses?',
    answer:
      'Masuk dengan ID Klien 3 angka (contoh 001 atau Order ID AP001-120127) dan PIN akses 5 angka yang dikirim admin lewat WhatsApp atau email. Kalau lupa atau kesulitan masuk, hubungi Admin Analogi Pict lewat WhatsApp untuk minta data akses portalmu lagi.'
  },
  {
    id: 'faq-reschedule-pelunasan',
    category: 'portal_jadwal',
    question: 'Apa ketentuan ganti jadwal dan pelunasan?',
    answer:
      `Perubahan tanggal atau jam sesi bisa diajukan paling lambat H-7 sebelum sesi foto, selama slot fotografer pengganti tersedia. Sisa pembayaran paket dilunasi paling lambat H-1 sebelum sesi ke rekening resmi ${BANK_LINE}, lalu bukti transfernya diunggah di Portal Klien.`
  }
];

const CATEGORIES: Array<{ id: 'all' | FaqItem['category']; label: string; icon: React.ElementType }> = [
  { id: 'all', label: 'Semua Topik', icon: HelpCircle },
  { id: 'seleksi', label: 'Pilih Foto', icon: Sliders },
  { id: 'editing_revisi', label: 'Editing & Revisi', icon: Clock },
  { id: 'unduh_file', label: 'Unduh & Simpan File', icon: HardDrive },
  { id: 'portal_jadwal', label: 'Portal & Jadwal', icon: ShieldCheck }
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
    ? `Halo Admin Analogi Pict, saya ${clientName}${
        orderId ? ` (${orderId})` : ''
      } butuh bantuan soal Portal Klien.`
    : 'Halo Admin Analogi Pict, saya butuh bantuan menggunakan Portal Klien.';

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
          <p className="font-['Playfair_Display'] italic text-xs text-[#1458BA]">Pusat Bantuan</p>
          <h2 className="font-['Playfair_Display'] text-base sm:text-lg font-bold text-[#0E2440] leading-snug">
            Pertanyaan yang Sering Diajukan
          </h2>
        </div>
        <a
          href={waSupportUrl}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center justify-center gap-1.5 min-h-[36px] px-3 rounded-full text-[11.5px] font-semibold text-[#0E2440] bg-white hover:bg-[#EAF4FF] transition-colors shrink-0"
        >
          <MessageCircle className="w-3.5 h-3.5" />
          <span>Tanya Admin</span>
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
            placeholder="Cari pertanyaan (contoh: pilih foto, revisi, hapus file, unduh, PIN)..."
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
            Topik tidak ditemukan. Coba kata kunci lain atau hubungi admin lewat WhatsApp.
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
          Gulir ke bawah untuk pertanyaan lainnya ({filteredFaqs.length} topik)
        </div>
      )}
    </section>
  );
};
