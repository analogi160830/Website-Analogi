import React, { useState, useMemo } from 'react';
import {
  BarChart3,
  Sparkles,
  Camera,
  Award,
  RefreshCw,
  Star,
  Trophy,
  Users,
  MessageSquare
} from 'lucide-react';
import { ClientBooking, Transaction } from '../../types';
import { formatRupiah } from '../../utils/formatters';
import { supabase } from '../../lib/supabase';
import { CountUp } from '../common/CountUp';
import { FavoriteHours } from './FavoriteHours';

interface AnalyticsViewProps {
  clients: ClientBooking[];
  transactions: Transaction[];
  photographers?: string[];
  selectedYear: number;
}

interface PhotographerRankRow {
  name: string;
  sessions: number;
  completedUpload: number;
  ratedCount: number;
  ratingSum: number;
  avgRating: number;
}

export const AnalyticsView: React.FC<AnalyticsViewProps> = ({
  clients,
  photographers = [],
  selectedYear
}) => {
  const [isGeneratingAi, setIsGeneratingAi] = useState(false);
  const [aiInsightReport, setAiInsightReport] = useState<string | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiModelLabel, setAiModelLabel] = useState<string>('Gemini AI');

  const yearClients = useMemo(
    () => clients.filter(c => c.booking_year === selectedYear),
    [clients, selectedYear]
  );

  const totalRevenue = yearClients.reduce(
    (sum, c) => sum + (c.total_price || c.package_price),
    0
  );
  const avgOrderValue = totalRevenue / Math.max(1, yearClients.length);
  const completedCount = yearClients.filter(
    c => c.status === 'completed' || c.status === 'final_access'
  ).length;

  // Overall Vendor Star Rating (only clients who voluntarily submitted 1-5 stars)
  const ratedClients = useMemo(
    () => yearClients.filter(c => typeof c.feedback_rating === 'number' && c.feedback_rating > 0),
    [yearClients]
  );

  const overallVendorAvg = useMemo(() => {
    if (ratedClients.length === 0) return 0;
    const sum = ratedClients.reduce((acc, c) => acc + (c.feedback_rating || 0), 0);
    return sum / ratedClients.length;
  }, [ratedClients]);

  const starDistribution = useMemo(() => {
    const counts: Record<number, number> = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
    ratedClients.forEach(c => {
      const r = Math.round(c.feedback_rating || 0);
      if (r >= 1 && r <= 5) counts[r] += 1;
    });
    return counts;
  }, [ratedClients]);

  // Package distribution (sorted descending)
  const packageEntries = useMemo(() => {
    const stats: Record<string, number> = {};
    yearClients.forEach(c => {
      stats[c.package_name] = (stats[c.package_name] || 0) + 1;
    });
    return Object.entries(stats).sort((a, b) => b[1] - a[1]);
  }, [yearClients]);

  // Campus distribution (sorted descending)
  const campusEntries = useMemo(() => {
    const stats: Record<string, number> = {};
    yearClients.forEach(c => {
      stats[c.campus] = (stats[c.campus] || 0) + 1;
    });
    return Object.entries(stats).sort((a, b) => b[1] - a[1]);
  }, [yearClients]);

  // Unassigned FG counter
  const unassignedFgCount = useMemo(
    () =>
      yearClients.filter(
        c => !c.photographer || c.photographer.trim() === '' || c.photographer === 'Unassigned'
      ).length,
    [yearClients]
  );

  // Photographer Leaderboard & Performance Aggregation
  const fgLeaderboard = useMemo<PhotographerRankRow[]>(() => {
    const map: Record<string, PhotographerRankRow> = {};

    // Seed official photographers first so every team member is tracked
    photographers.forEach(fg => {
      const clean = fg.trim();
      if (!clean || clean === 'Unassigned') return;
      map[clean] = {
        name: clean,
        sessions: 0,
        completedUpload: 0,
        ratedCount: 0,
        ratingSum: 0,
        avgRating: 0
      };
    });

    yearClients.forEach(c => {
      const fgName = (c.photographer || '').trim();
      if (!fgName || fgName === 'Unassigned') return;

      if (!map[fgName]) {
        map[fgName] = {
          name: fgName,
          sessions: 0,
          completedUpload: 0,
          ratedCount: 0,
          ratingSum: 0,
          avgRating: 0
        };
      }

      map[fgName].sessions += 1;
      if (c.file_uploaded) {
        map[fgName].completedUpload += 1;
      }
      if (typeof c.feedback_rating === 'number' && c.feedback_rating > 0) {
        map[fgName].ratedCount += 1;
        map[fgName].ratingSum += c.feedback_rating;
      }
    });

    return Object.values(map)
      .map(row => ({
        ...row,
        avgRating: row.ratedCount > 0 ? row.ratingSum / row.ratedCount : 0
      }))
      .sort((a, b) => {
        // Photographers with ratings rank above those without ratings yet
        const aHas = a.ratedCount > 0 ? 1 : 0;
        const bHas = b.ratedCount > 0 ? 1 : 0;
        if (bHas !== aHas) return bHas - aHas;
        if (b.avgRating !== a.avgRating) return b.avgRating - a.avgRating;
        if (b.ratedCount !== a.ratedCount) return b.ratedCount - a.ratedCount;
        if (b.sessions !== a.sessions) return b.sessions - a.sessions;
        return a.name.localeCompare(b.name);
      });
  }, [yearClients, photographers]);

  // On-demand Server-Side Gemini AI Insights generator
  const handleGenerateAiInsights = async () => {
    setIsGeneratingAi(true);
    setAiError(null);

    try {
      const todayIso =
        selectedYear === 2027 && new Date().getFullYear() < 2027
          ? '2027-02-12'
          : new Date().toISOString().split('T')[0];

      const editingOverdueCount = yearClients.filter(
        c => c.status === 'editing' && c.editing_deadline && c.editing_deadline < todayIso
      ).length;

      const outstandingClients = yearClients.filter(
        c => c.status !== 'cancelled' && c.payment_status !== 'PAID'
      );
      const outstandingAmount = outstandingClients.reduce(
        (sum, c) => sum + Math.max(0, (c.total_price || c.package_price) - c.paid_amount),
        0
      );

      const recentReviews = yearClients
        .filter(c => (c.feedback_rating && c.feedback_rating > 0) || c.feedback_comment)
        .slice(0, 8)
        .map(c => ({
          clientName: c.client_name,
          campus: c.campus,
          photographer: c.photographer || 'Unassigned',
          rating: c.feedback_rating,
          comment: c.feedback_comment
        }));

      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (supabase) {
        const { data: sessionData } = await supabase.auth.getSession();
        const accessToken = sessionData?.session?.access_token;
        if (accessToken) {
          headers.Authorization = `Bearer ${accessToken}`;
        }
      }

      const res = await fetch('/api/ai/insights', {
        method: 'POST',
        headers,
        credentials: 'include',
        body: JSON.stringify({
          selectedYear,
          totalClients: yearClients.length,
          totalRevenue,
          avgOrderValue,
          completedCount,
          unassignedFgCount,
          editingOverdueCount,
          outstandingCount: outstandingClients.length,
          outstandingAmount,
          ratedCount: ratedClients.length,
          overallVendorAvg,
          topPackages: packageEntries.slice(0, 6).map(([name, count]) => ({ name, count })),
          topCampuses: campusEntries.slice(0, 6).map(([name, count]) => ({ name, count })),
          leaderboard: fgLeaderboard.slice(0, 8),
          recentReviews
        })
      });

      const data = (await res.json().catch(() => null)) as {
        report?: string;
        model?: string;
        error?: string;
      } | null;

      if (!res.ok || !data?.report) {
        throw new Error(
          data?.error || `Failed to generate AI Insights (HTTP ${res.status}).`
        );
      }

      setAiInsightReport(data.report);
      setAiModelLabel(data.model ? `Gemini · ${data.model}` : 'Gemini AI');
    } catch (err) {
      setAiError(
        err instanceof Error
          ? err.message
          : 'Failed to connect to the Gemini AI server.'
      );
    } finally {
      setIsGeneratingAi(false);
    }
  };

  return (
    <div className="space-y-5 sm:space-y-6 max-w-7xl mx-auto">
      {/* 1. Top Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3.5 sm:gap-4 p-4 sm:p-5 bg-white border border-[#CFE3FA] rounded-2xl">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <BarChart3 className="w-5 h-5 text-[#1458BA]" />
            <h2 className="text-sm sm:text-base font-bold text-[#0E2440]">
              Business Analytics &amp; Production Performance
            </h2>
          </div>
          <p className="text-xs text-[#435E7E]">
            Studio satisfaction summary, photographer leaderboard, package trends &amp; campus distribution.
          </p>
        </div>

        <button
          type="button"
          onClick={handleGenerateAiInsights}
          disabled={isGeneratingAi}
          className="w-full sm:w-auto min-h-[44px] sm:min-h-0 flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-bold text-[#0E2440] bg-gradient-to-r from-[#4BA3F7] to-[#1C73E8] hover:from-[#4BA3F7] hover:to-[#1C73E8] rounded-xl transition-all shadow-md active:scale-95 disabled:opacity-50 shrink-0"
        >
          {isGeneratingAi ? (
            <RefreshCw className="w-4 h-4 animate-spin" />
          ) : (
            <Sparkles className="w-4 h-4 text-[#0E2440]" />
          )}
          <span>{isGeneratingAi ? 'Analyzing the data with AI...' : 'Generate AI Insights'}</span>
        </button>
      </div>

      {/* AI Error Banner if Gemini API fails or key missing */}
      {aiError && (
        <div className="p-4 bg-rose-50/95 border border-rose-200 rounded-2xl text-xs text-rose-700 leading-relaxed">
          <strong className="block text-rose-600 mb-1">AI Insights Could Not Run</strong>
          <span>{aiError}</span>
        </div>
      )}

      {/* AI Insights Card if generated */}
      {aiInsightReport && (
        <div className="p-4 sm:p-6 bg-gradient-to-br from-[#F4F9FF] to-[#F4F9FF] border border-[#1C73E8]/40 rounded-2xl space-y-3 animate-in fade-in slide-in-from-top-2 duration-200">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#1458BA]" />
              <h3 className="text-sm font-bold text-[#0E2440] uppercase tracking-wide">
                Analogi Pict Operational AI Insights
              </h3>
            </div>
            <span className="text-[11px] font-mono text-[#1458BA]">
              {aiModelLabel} · Period Data {selectedYear}
            </span>
          </div>
          <div className="text-xs sm:text-[13px] text-[#435E7E] leading-relaxed space-y-2 border-t border-[#CFE3FA] pt-3">
            {aiInsightReport}
          </div>
        </div>
      )}

      {/* 2. Business Analytics KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 sm:gap-4">
        <div className="p-3.5 sm:p-4 bg-white border border-[#CFE3FA] rounded-xl space-y-1">
          <span className="text-[11px] text-[#6C86A6] uppercase font-semibold">Total Bookings</span>
          <div className="text-2xl font-extrabold text-[#0E2440] font-tabular"><CountUp value={yearClients.length} /></div>
          <span className="text-[10px] text-[#1458BA]">Year {selectedYear}</span>
        </div>

        <div className="p-3.5 sm:p-4 bg-white border border-[#CFE3FA] rounded-xl space-y-1">
          <span className="text-[11px] text-[#6C86A6] uppercase font-semibold">Total Revenue</span>
          <div className="text-base sm:text-xl font-extrabold text-emerald-600 font-tabular truncate">
            <CountUp value={totalRevenue} format="rupiah" />
          </div>
          <span className="text-[10px] text-[#435E7E]">Gross booking value</span>
        </div>

        <div className="p-3.5 sm:p-4 bg-white border border-[#CFE3FA] rounded-xl space-y-1">
          <span className="text-[11px] text-[#6C86A6] uppercase font-semibold">Average Order Value</span>
          <div className="text-base sm:text-xl font-extrabold text-[#1458BA] font-tabular truncate">
            <CountUp value={avgOrderValue} format="rupiah" />
          </div>
          <span className="text-[10px] text-[#435E7E]">Average per client</span>
        </div>

        <div className="p-3.5 sm:p-4 bg-white border border-[#CFE3FA] rounded-xl space-y-1">
          <span className="text-[11px] text-[#6C86A6] uppercase font-semibold">Completed Bookings</span>
          <div className="text-2xl font-extrabold text-[#0E2440] font-tabular"><CountUp value={completedCount} /></div>
          <span className="text-[10px] text-emerald-600 font-medium">Final access / completed</span>
        </div>

        <div className="col-span-2 lg:col-span-1 p-3.5 sm:p-4 bg-gradient-to-br from-[#F4F9FF] to-[#F4F9FF] border border-[#1C73E8]/40 rounded-xl space-y-1">
          <span className="text-[11px] text-[#1458BA] uppercase font-semibold flex items-center gap-1">
            <Star className="w-3.5 h-3.5 fill-[#1C73E8] text-[#1458BA]" />
            <span>Rating Overall Vendor</span>
          </span>
          <div className="text-2xl font-extrabold text-[#1458BA] font-tabular flex items-baseline gap-1.5">
            <span>{ratedClients.length > 0 ? <CountUp value={overallVendorAvg} format="decimal" decimals={1} /> : '-'}</span>
            <span className="text-xs font-mono text-[#435E7E]">/ 5.0</span>
          </div>
          <span className="text-[10px] text-[#435E7E]">
            {ratedClients.length > 0
              ? `From ${ratedClients.length} client ratings (optional)`
              : 'Waiting for optional client ratings'}
          </span>
        </div>
      </div>

      {/* Jam favorit klien */}
      <FavoriteHours times={yearClients.map(c => c.session_time)} year={selectedYear} />

      {/* 3. PAPAN PERINGKAT FG (RATING TERTINGGI) & REKAP RATING VENDOR */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-6">
        {/* Papan Peringkat FG */}
        <div className="lg:col-span-2 p-4 sm:p-5 bg-white border border-[#CFE3FA] rounded-2xl space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-[#CFE3FA]">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-[#1C73E8]/15 border border-[#1C73E8]/35 flex items-center justify-center text-[#1458BA]">
                <Trophy className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-xs font-bold text-[#0E2440] uppercase tracking-wide">
                  Photographer Leaderboard (Highest Rated)
                </h3>
                <p className="text-[11px] text-[#435E7E]">
                  Ranked by average client star rating (Stage 7) &amp; total clients handled by each photographer.
                </p>
              </div>
            </div>
            {unassignedFgCount > 0 && (
              <span className="px-2.5 py-1 rounded-lg bg-amber-50 border border-amber-200 text-[11px] text-amber-600 font-mono shrink-0">
                {unassignedFgCount} clients without a photographer
              </span>
            )}
          </div>

          {fgLeaderboard.length === 0 ? (
            <div className="py-10 text-center text-xs text-[#6C86A6]">
              No photographer has been assigned to clients in {selectedYear}.
            </div>
          ) : (
            <>
              {/* Mobile Cards (iPhone 14 Pro, zero horizontal scroll) */}
              <div className="md:hidden space-y-2.5">
                {fgLeaderboard.map((fg, idx) => {
                  const rank = idx + 1;
                  const rankBadgeClass =
                    rank === 1
                      ? 'bg-[#1C73E8]/20 text-[#1458BA] border-[#1C73E8]/60'
                      : rank === 2
                      ? 'bg-slate-400/15 text-[#435E7E] border-slate-400/40'
                      : rank === 3
                      ? 'bg-amber-700/20 text-amber-600 border-amber-600/40'
                      : 'bg-white text-[#435E7E] border-[#CFE3FA]';

                  return (
                    <div
                      key={fg.name}
                      className="p-3.5 bg-white border border-[#CFE3FA] rounded-xl space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md font-mono font-bold text-[11px] border shrink-0 ${rankBadgeClass}`}
                          >
                            {rank <= 3 && <Trophy className="w-3 h-3" />}
                            <span>#{rank}</span>
                          </span>
                          <span className="font-bold text-sm text-[#0E2440] truncate">
                            {fg.name}
                          </span>
                        </div>
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white border border-[#CFE3FA] font-mono text-[11px] font-bold text-[#0E2440] shrink-0">
                          <Users className="w-3 h-3 text-[#1458BA]" />
                          {fg.sessions}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        {fg.ratedCount > 0 ? (
                          <div className="flex items-center gap-1.5">
                            <Star className="w-3.5 h-3.5 fill-[#1C73E8] text-[#1458BA]" />
                            <span className="font-mono font-bold text-[#1458BA]">
                              {fg.avgRating.toFixed(1)}
                            </span>
                            <span className="text-[11px] text-[#435E7E]">
                              ({fg.ratedCount} reviews)
                            </span>
                          </div>
                        ) : (
                          <span className="text-[11px] text-[#435E7E] italic">
                            No client ratings yet
                          </span>
                        )}

                        <span className="text-[11px] font-mono text-emerald-600 font-semibold">
                          Upload: {fg.completedUpload} / {fg.sessions}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Desktop Table */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-[#F4F9FF] border-b border-[#CFE3FA] text-[#6C86A6] uppercase tracking-wider text-[10px]">
                      <th className="py-2.5 px-3">Rank</th>
                      <th className="py-2.5 px-3">Photographer Name</th>
                      <th className="py-2.5 px-3">Average Rating</th>
                      <th className="py-2.5 px-3 text-center">Clients Handled</th>
                      <th className="py-2.5 px-3 text-right">Gallery Uploads</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#CFE3FA]/50">
                    {fgLeaderboard.map((fg, idx) => {
                      const rank = idx + 1;
                      const rankBadgeClass =
                        rank === 1
                          ? 'bg-[#1C73E8]/20 text-[#1458BA] border-[#1C73E8]/60'
                          : rank === 2
                          ? 'bg-slate-400/15 text-[#435E7E] border-slate-400/40'
                          : rank === 3
                          ? 'bg-amber-700/20 text-amber-600 border-amber-600/40'
                          : 'bg-white text-[#435E7E] border-[#CFE3FA]';

                      return (
                        <tr key={fg.name} className="hover:bg-[#EAF4FF]/60 transition-colors">
                          <td className="py-3 px-3">
                            <span
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md font-mono font-bold text-[11px] border ${rankBadgeClass}`}
                            >
                              {rank <= 3 && <Trophy className="w-3 h-3" />}
                              <span>#{rank}</span>
                            </span>
                          </td>
                          <td className="py-3 px-3">
                            <span className="font-bold text-[#0E2440] block">{fg.name}</span>
                          </td>
                          <td className="py-3 px-3">
                            {fg.ratedCount > 0 ? (
                              <div className="flex items-center gap-2">
                                <div className="flex items-center gap-0.5">
                                  {[1, 2, 3, 4, 5].map(s => (
                                    <Star
                                      key={s}
                                      className={`w-3.5 h-3.5 ${
                                        s <= Math.round(fg.avgRating)
                                          ? 'fill-[#1C73E8] text-[#1458BA]'
                                          : 'text-[#0E2440]'
                                      }`}
                                    />
                                  ))}
                                </div>
                                <span className="font-mono font-bold text-[#1458BA]">
                                  {fg.avgRating.toFixed(1)}
                                </span>
                                <span className="text-[10px] text-[#435E7E]">
                                  ({fg.ratedCount} reviews)
                                </span>
                              </div>
                            ) : (
                              <span className="text-[11px] text-[#435E7E] italic">
                                No client ratings yet
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-3 text-center">
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#F4F9FF] border border-[#CFE3FA] font-mono font-bold text-[#0E2440]">
                              <Users className="w-3 h-3 text-[#1458BA]" />
                              <span>{fg.sessions} Client</span>
                            </span>
                          </td>
                          <td className="py-3 px-3 text-right font-mono text-emerald-600 font-semibold">
                            {fg.completedUpload} / {fg.sessions}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>

        {/* Rekapan Rating Overall Vendor + Ulasan Terbaru */}
        <div className="p-4 sm:p-5 bg-white border border-[#CFE3FA] rounded-2xl space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-[#CFE3FA]">
            <h3 className="text-xs font-bold text-[#0E2440] uppercase tracking-wide flex items-center gap-2">
              <Star className="w-4 h-4 text-[#1458BA] fill-[#1C73E8]" />
              <span>Studio Star Ratings</span>
            </h3>
            <span className="text-[11px] font-mono text-[#435E7E]">
              {ratedClients.length} Review
            </span>
          </div>

          <div className="p-4 bg-[#F4F9FF] border border-[#CFE3FA] rounded-xl flex items-center justify-between gap-4">
            <div>
              <div className="text-3xl font-extrabold text-[#1458BA] font-mono leading-none">
                {ratedClients.length > 0 ? overallVendorAvg.toFixed(1) : '0.0'}
              </div>
              <div className="flex items-center gap-0.5 mt-1.5">
                {[1, 2, 3, 4, 5].map(s => (
                  <Star
                    key={s}
                    className={`w-3.5 h-3.5 ${
                      s <= Math.round(overallVendorAvg)
                        ? 'fill-[#1C73E8] text-[#1458BA]'
                        : 'text-[#0E2440]'
                    }`}
                  />
                ))}
              </div>
              <span className="text-[10px] text-[#6C86A6] block mt-1">
                Analogi Pict average score ({selectedYear})
              </span>
            </div>

            <div className="flex-1 space-y-1.5 text-[10px]">
              {[5, 4, 3, 2, 1].map(starVal => {
                const count = starDistribution[starVal] || 0;
                const pct = ratedClients.length > 0 ? Math.round((count / ratedClients.length) * 100) : 0;
                return (
                  <div key={starVal} className="flex items-center gap-2">
                    <span className="font-mono text-[#435E7E] w-6 shrink-0">{starVal}★</span>
                    <div className="flex-1 h-1.5 bg-[#EAF4FF] rounded-full overflow-hidden">
                      <div
                        className="h-full bg-[#1C73E8] rounded-full transition-all"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <span className="font-mono text-[#6C86A6] w-5 text-right">{count}</span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Ulasan Klien Terbaru */}
          <div className="space-y-2">
            <span className="text-[11px] font-semibold text-[#435E7E] uppercase tracking-wider flex items-center gap-1.5">
              <MessageSquare className="w-3.5 h-3.5 text-[#1458BA]" />
              <span>Latest Reviews</span>
            </span>
            {ratedClients.length === 0 ? (
              <p className="text-[11px] text-[#6C86A6] p-3 bg-[#F4F9FF] border border-[#CFE3FA] rounded-xl">
                No star ratings have been submitted by clients in Stage 07 yet. Ratings are optional and automatically count toward the studio and the assigned photographer.
              </p>
            ) : (
              <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                {ratedClients.slice(0, 5).map(rc => (
                  <div
                    key={rc.id}
                    className="p-3 bg-[#F4F9FF] border border-[#CFE3FA] rounded-xl space-y-1 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-[#0E2440] truncate">{rc.client_name}</span>
                      <span className="font-mono text-[11px] font-bold text-[#1458BA] shrink-0">
                        {rc.feedback_rating}★
                      </span>
                    </div>
                    <div className="text-[10px] text-[#435E7E]">
                      FG:{' '}
                      <span className="text-[#1458BA] font-medium">
                        {rc.photographer?.trim() && rc.photographer !== 'Unassigned'
                          ? rc.photographer
                          : 'Not Set'}
                      </span>
                    </div>
                    {rc.feedback_comment && (
                      <p className="text-[11px] text-[#435E7E] italic">"{rc.feedback_comment}"</p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* 4. Breakdown: Popular Packages & Popular Campuses */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-6">
        {/* Popular Packages */}
        <div className="p-4 sm:p-5 bg-white border border-[#CFE3FA] rounded-2xl space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-[#CFE3FA]">
            <h3 className="text-xs font-bold text-[#0E2440] uppercase tracking-wide">
              Most Popular Packages
            </h3>
            <span className="text-[11px] text-[#435E7E]">Year {selectedYear}</span>
          </div>

          <div className="space-y-3">
            {packageEntries.map(([pkgName, count]) => {
              const pct = Math.round((count / Math.max(1, yearClients.length)) * 100);
              return (
                <div key={pkgName} className="space-y-1 text-xs">
                  <div className="flex justify-between text-[#0E2440]">
                    <span className="font-medium truncate">{pkgName}</span>
                    <span className="font-mono text-[#1458BA] font-semibold">
                      {count} Clients ({pct}%)
                    </span>
                  </div>
                  <div className="w-full h-1.5 bg-[#F4F9FF] rounded-full overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-[#4BA3F7] to-[#1C73E8] rounded-full"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Popular Campuses */}
        <div className="p-4 sm:p-5 bg-white border border-[#CFE3FA] rounded-2xl space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-[#CFE3FA]">
            <h3 className="text-xs font-bold text-[#0E2440] uppercase tracking-wide">
              Top Campuses
            </h3>
            <span className="text-[11px] text-[#435E7E]">Regional Distribution</span>
          </div>

          <div className="space-y-3">
            {campusEntries.map(([campusName, count]) => {
              const pct = Math.round((count / Math.max(1, yearClients.length)) * 100);
              return (
                <div key={campusName} className="space-y-1 text-xs">
                  <div className="flex justify-between text-[#0E2440]">
                    <span className="font-medium truncate">{campusName}</span>
                    <span className="font-mono text-emerald-600 font-semibold shrink-0">{count} Sessions</span>
                  </div>
                  <div className="w-full h-1.5 bg-[#F4F9FF] rounded-full overflow-hidden">
                    <div
                      className="h-full bg-emerald-500 rounded-full"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* 5. Ringkasan Kartu Performa Tim Fotografer */}
      {fgLeaderboard.length > 0 && (
        <div className="p-4 sm:p-5 bg-white border border-[#CFE3FA] rounded-2xl space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-[#CFE3FA]">
            <div className="flex items-center gap-2">
              <Camera className="w-4 h-4 text-[#1458BA] shrink-0" />
              <h3 className="text-xs font-bold text-[#0E2440] uppercase tracking-wide">
                Photographer Team Workload Summary
              </h3>
            </div>
            <span className="text-[11px] text-[#435E7E] shrink-0">Internal Admin Monitoring</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {fgLeaderboard.map(fg => (
              <div
                key={fg.name}
                className="p-4 bg-[#EAF4FF] border border-[#CFE3FA] rounded-xl space-y-2"
              >
                <div className="flex items-center justify-between">
                  <span className="font-bold text-xs text-[#0E2440]">{fg.name}</span>
                  <Award className="w-3.5 h-3.5 text-[#1458BA]" />
                </div>
                <div className="text-xs text-[#435E7E] space-y-1">
                  <div className="flex justify-between">
                    <span>Clients Handled:</span>
                    <span className="font-mono text-[#0E2440] font-bold">{fg.sessions} Client</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Average Rating:</span>
                    <span className="font-mono text-[#1458BA] font-bold">
                      {fg.ratedCount > 0 ? `${fg.avgRating.toFixed(1)} / 5.0` : 'None yet'}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span>Successful Uploads:</span>
                    <span className="font-mono text-emerald-600 font-bold">{fg.completedUpload}</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
