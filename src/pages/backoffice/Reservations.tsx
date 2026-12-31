import React, { useState, useEffect } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import {
  ExternalLink,
  Copy,
  Check,
  CheckCircle2,
  AlertCircle,
  Shield,
  TrendingUp,
  FileCheck,
  Building2,
  Globe,
} from 'lucide-react';
import { fetchAllReservations, Beds24Reservation } from '@/lib/beds24';
import { useAuth } from '@/contexts/AuthContext';

import { BackofficeHeader } from '@/components/backoffice/BackofficeHeader';

type ScopeFilter = 'all' | 'signed_contracts' | 'revenue_year';
type SourceFilter = 'all' | 'Direct' | 'OTA';

const VALID_SCOPES: ScopeFilter[] = ['all', 'signed_contracts', 'revenue_year'];
const VALID_SOURCES: SourceFilter[] = ['all', 'Direct', 'OTA'];

const formatEur = (amount: number) =>
  new Intl.NumberFormat('fr-FR', {
    style: 'currency',
    currency: 'EUR',
    maximumFractionDigits: 0,
  }).format(amount);

const getNightsCount = (checkIn?: string, checkOut?: string): number => {
  if (!checkIn || !checkOut) return 0;
  const start = new Date(`${checkIn}T00:00:00Z`).getTime();
  const end = new Date(`${checkOut}T00:00:00Z`).getTime();
  if (Number.isNaN(start) || Number.isNaN(end)) return 0;
  const diff = Math.round((end - start) / (1000 * 60 * 60 * 24));
  return diff > 0 ? diff : 0;
};

const computeRevenueStats = (list: Beds24Reservation[]) => {
  const valid = list.filter((r) => r.status !== 'cancelled');
  const revenue = valid.reduce((sum, r) => sum + (r.totalAmount || 0), 0);
  const nights = valid.reduce((sum, r) => sum + getNightsCount(r.checkIn, r.checkOut), 0);
  const avgPerNight = nights > 0 ? Math.round(revenue / nights) : 0;
  return { revenue, nights, avgPerNight };
};

export default function BackofficeReservations() {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const [reservations, setReservations] = useState<Beds24Reservation[]>([]);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Parse scope & source from URL (supports legacy ?filter=Direct / ?filter=OTA too)
  const rawFilter = searchParams.get('filter');
  const rawSource = searchParams.get('source');

  const scopeFilter: ScopeFilter =
    rawFilter && VALID_SCOPES.includes(rawFilter as ScopeFilter)
      ? (rawFilter as ScopeFilter)
      : 'all';

  const sourceFilter: SourceFilter =
    rawSource && VALID_SOURCES.includes(rawSource as SourceFilter)
      ? (rawSource as SourceFilter)
      : rawFilter === 'Direct' || rawFilter === 'OTA'
        ? rawFilter
        : 'all';

  const updateFilters = (nextScope: ScopeFilter, nextSource: SourceFilter) => {
    const params: Record<string, string> = {};
    if (nextScope !== 'all') params.filter = nextScope;
    if (nextSource !== 'all') params.source = nextSource;
    setSearchParams(params);
  };

  useEffect(() => {
    fetchAllReservations().then(setReservations);
  }, []);

  const currentYear = new Date().getFullYear();

  const isInRevenueYear = (r: Beds24Reservation) => {
    if (!r.checkIn) return false;
    return new Date(r.checkIn).getFullYear() === currentYear && r.status !== 'cancelled';
  };

  const revenueYearAll = reservations.filter(isInRevenueYear);
  const revenueYearDirect = revenueYearAll.filter((r) => r.source === 'Direct');
  const revenueYearOta = revenueYearAll.filter((r) => r.source !== 'Direct');

  const statsAllYear = computeRevenueStats(revenueYearAll);
  const statsDirectYear = computeRevenueStats(revenueYearDirect);
  const statsOtaYear = computeRevenueStats(revenueYearOta);

  const totalRevenueYear = statsAllYear.revenue;
  const directRevenueYear = statsDirectYear.revenue;
  const otaRevenueYear = statsOtaYear.revenue;

  const directSharePct = totalRevenueYear > 0 ? Math.round((directRevenueYear / totalRevenueYear) * 100) : 0;
  const otaSharePct = totalRevenueYear > 0 ? Math.round((otaRevenueYear / totalRevenueYear) * 100) : 0;

  // Apply scope first to compute source counts matching current scope
  const scopedReservations = reservations.filter((r) => {
    if (scopeFilter === 'signed_contracts') return r.source === 'Direct' && Boolean(r.contractSigned);
    if (scopeFilter === 'revenue_year') return isInRevenueYear(r);
    return true;
  });

  const scopedDirectCount = scopedReservations.filter((r) => r.source === 'Direct').length;
  const scopedOtaCount = scopedReservations.filter((r) => r.source !== 'Direct').length;
  const signedContractsCount = reservations.filter((r) => r.source === 'Direct' && r.contractSigned).length;

  const filtered = scopedReservations.filter((r) => {
    if (sourceFilter === 'Direct') return r.source === 'Direct';
    if (sourceFilter === 'OTA') return r.source !== 'Direct';
    return true;
  });

  const filteredStats = computeRevenueStats(filtered);
  const filteredRevenue = filteredStats.revenue;

  const copyGuestLink = (bookingId: string) => {
    const url = `${window.location.origin}/guest/${bookingId}`;
    navigator.clipboard.writeText(url);
    setCopiedId(bookingId);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const isConcierge = user?.role === 'concierge';

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 font-sans antialiased">
      {/* Top Header & Navigation Banner */}
      <BackofficeHeader activeTab="reservations" />

      <div className="max-w-7xl mx-auto p-6 space-y-6">

        {/* CA Prévu par source (Total / Direct / OTA) */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <button
            type="button"
            onClick={() => updateFilters('revenue_year', 'all')}
            className={`text-left rounded-2xl transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 ${
              scopeFilter === 'revenue_year' && sourceFilter === 'all'
                ? 'ring-2 ring-emerald-500 shadow-md'
                : 'hover:shadow-md hover:-translate-y-0.5'
            }`}
          >
            <Card className="h-full bg-white border-slate-200/80 shadow-sm rounded-2xl border-l-4 border-l-emerald-600">
              <CardContent className="p-5 flex items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                    CA Prévu Total ({currentYear})
                  </p>
                  <p className="text-2xl font-extrabold text-emerald-600 mt-1">
                    {isConcierge ? '•••• €' : formatEur(totalRevenueYear)}
                  </p>
                  <p className="text-[11px] text-emerald-700 font-semibold mt-1">
                    {revenueYearAll.length} séjour(s) • {statsAllYear.nights} nuit(s)
                  </p>
                  <p className="text-[11px] text-slate-600 font-medium mt-0.5">
                    Prix moyen :{' '}
                    <strong className="text-emerald-700">
                      {isConcierge ? '••• €' : formatEur(statsAllYear.avgPerNight)} / nuit
                    </strong>
                  </p>
                </div>
                <div className="p-3 bg-emerald-50 text-emerald-600 rounded-2xl border border-emerald-100">
                  <TrendingUp className="w-6 h-6" />
                </div>
              </CardContent>
            </Card>
          </button>

          <button
            type="button"
            onClick={() => updateFilters('revenue_year', 'Direct')}
            className={`text-left rounded-2xl transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
              scopeFilter === 'revenue_year' && sourceFilter === 'Direct'
                ? 'ring-2 ring-indigo-500 shadow-md'
                : 'hover:shadow-md hover:-translate-y-0.5'
            }`}
          >
            <Card className="h-full bg-white border-slate-200/80 shadow-sm rounded-2xl border-l-4 border-l-indigo-600">
              <CardContent className="p-5 flex items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                    CA Prévu — Direct ({currentYear})
                  </p>
                  <p className="text-2xl font-extrabold text-indigo-600 mt-1">
                    {isConcierge ? '•••• €' : formatEur(directRevenueYear)}
                  </p>
                  <p className="text-[11px] text-indigo-700 font-semibold mt-1">
                    {revenueYearDirect.length} séjour(s) • {directSharePct}% du CA
                  </p>
                  <p className="text-[11px] text-slate-600 font-medium mt-0.5">
                    Prix moyen :{' '}
                    <strong className="text-indigo-700">
                      {isConcierge ? '••• €' : formatEur(statsDirectYear.avgPerNight)} / nuit
                    </strong>{' '}
                    ({statsDirectYear.nights} nuits)
                  </p>
                </div>
                <div className="p-3 bg-indigo-50 text-indigo-600 rounded-2xl border border-indigo-100">
                  <Building2 className="w-6 h-6" />
                </div>
              </CardContent>
            </Card>
          </button>

          <button
            type="button"
            onClick={() => updateFilters('revenue_year', 'OTA')}
            className={`text-left rounded-2xl transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 ${
              scopeFilter === 'revenue_year' && sourceFilter === 'OTA'
                ? 'ring-2 ring-amber-500 shadow-md'
                : 'hover:shadow-md hover:-translate-y-0.5'
            }`}
          >
            <Card className="h-full bg-white border-slate-200/80 shadow-sm rounded-2xl border-l-4 border-l-amber-500">
              <CardContent className="p-5 flex items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                    CA Prévu — OTA ({currentYear})
                  </p>
                  <p className="text-2xl font-extrabold text-amber-600 mt-1">
                    {isConcierge ? '•••• €' : formatEur(otaRevenueYear)}
                  </p>
                  <p className="text-[11px] text-amber-700 font-semibold mt-1">
                    {revenueYearOta.length} séjour(s) • {otaSharePct}% du CA (Airbnb / Booking)
                  </p>
                  <p className="text-[11px] text-slate-600 font-medium mt-0.5">
                    Prix moyen :{' '}
                    <strong className="text-amber-700">
                      {isConcierge ? '••• €' : formatEur(statsOtaYear.avgPerNight)} / nuit
                    </strong>{' '}
                    ({statsOtaYear.nights} nuits)
                  </p>
                </div>
                <div className="p-3 bg-amber-50 text-amber-600 rounded-2xl border border-amber-100">
                  <Globe className="w-6 h-6" />
                </div>
              </CardContent>
            </Card>
          </button>
        </div>

        {/* Filter Controls: Scope + Source */}
        <div className="bg-white p-3.5 rounded-2xl border border-slate-200/80 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mr-1">Vue :</span>
            <Button
              size="sm"
              onClick={() => updateFilters('all', sourceFilter)}
              className={scopeFilter === 'all' ? 'bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-xl shadow-sm' : 'bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-600 text-xs font-medium rounded-xl'}
            >
              Toutes ({reservations.length})
            </Button>
            <Button
              size="sm"
              onClick={() => updateFilters('revenue_year', sourceFilter)}
              className={scopeFilter === 'revenue_year' ? 'bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-xl shadow-sm' : 'bg-slate-50 hover:bg-emerald-50 border border-slate-200 text-slate-600 text-xs font-medium rounded-xl'}
            >
              <TrendingUp className="w-3.5 h-3.5 mr-1" /> CA Prévu {currentYear} ({revenueYearAll.length})
            </Button>
            <Button
              size="sm"
              onClick={() => updateFilters('signed_contracts', sourceFilter)}
              className={scopeFilter === 'signed_contracts' ? 'bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-xl shadow-sm' : 'bg-slate-50 hover:bg-emerald-50 border border-slate-200 text-slate-600 text-xs font-medium rounded-xl'}
            >
              <FileCheck className="w-3.5 h-3.5 mr-1" /> Contrats Signés ({signedContractsCount})
            </Button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mr-1">Source :</span>
            <Button
              size="sm"
              onClick={() => updateFilters(scopeFilter, 'all')}
              className={sourceFilter === 'all' ? 'bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-xl shadow-sm' : 'bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-600 text-xs font-medium rounded-xl'}
            >
              Toutes ({scopedReservations.length})
            </Button>
            <Button
              size="sm"
              onClick={() => updateFilters(scopeFilter, 'Direct')}
              className={sourceFilter === 'Direct' ? 'bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-xl shadow-sm' : 'bg-slate-50 hover:bg-indigo-50 border border-slate-200 text-slate-600 text-xs font-medium rounded-xl'}
            >
              Directes ({scopedDirectCount})
            </Button>
            <Button
              size="sm"
              onClick={() => updateFilters(scopeFilter, 'OTA')}
              className={sourceFilter === 'OTA' ? 'bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold rounded-xl shadow-sm' : 'bg-slate-50 hover:bg-amber-50 border border-slate-200 text-slate-600 text-xs font-medium rounded-xl'}
            >
              OTA ({scopedOtaCount})
            </Button>
          </div>
        </div>

        {/* Active selection total bar */}
        <div className="flex items-center justify-between text-xs text-slate-600 px-1">
          <span>
            <strong className="text-slate-900">{filtered.length}</strong> réservation(s) affichée(s)
            {sourceFilter !== 'all' ? ` • Source : ${sourceFilter === 'Direct' ? 'Directe' : 'OTA'}` : ''}
            {scopeFilter === 'revenue_year' ? ` • Année ${currentYear}` : ''}
            {scopeFilter === 'signed_contracts' ? ' • Contrats signés' : ''}
          </span>
          <span className="font-bold text-slate-900">
            Total sélection :{' '}
            <span className="text-emerald-700">{isConcierge ? '•••• €' : formatEur(filteredRevenue)}</span>
            {filteredStats.nights > 0 && (
              <span className="text-slate-500 font-medium ml-2">
                • Moy.{' '}
                <strong className="text-slate-800">
                  {isConcierge ? '••• €' : formatEur(filteredStats.avgPerNight)} / nuit
                </strong>{' '}
                ({filteredStats.nights} nuits)
              </span>
            )}
          </span>
        </div>

        {/* Reservation List */}
        <div className="space-y-4">
          {filtered.length === 0 ? (
            <Card className="bg-white border-slate-200/80 shadow-sm rounded-2xl">
              <CardContent className="p-8 text-center space-y-3">
                <p className="text-sm font-medium text-slate-600">
                  Aucune réservation ne correspond à ce filtre pour le moment.
                </p>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => updateFilters('all', 'all')}
                  className="rounded-xl text-xs font-semibold"
                >
                  Afficher toutes les réservations
                </Button>
              </CardContent>
            </Card>
          ) : (
            filtered.map((res) => (
              <Card key={res.bookingId} className="bg-white border-slate-200/80 shadow-sm rounded-2xl overflow-hidden">
                <CardContent className="p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-base font-bold text-slate-900">{res.guestName}</h3>
                      <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                        res.source === 'Direct'
                          ? 'bg-indigo-50 text-indigo-700 border border-indigo-200'
                          : 'bg-amber-50 text-amber-700 border border-amber-200'
                      }`}>
                        {res.source}
                      </span>
                      {res.source === 'Direct' ? (
                        res.contractSigned ? (
                          <span className="inline-flex items-center gap-1 text-emerald-700 font-bold bg-emerald-50 px-2 py-0.5 rounded-full text-[11px] border border-emerald-200">
                            <CheckCircle2 className="w-3 h-3 text-emerald-600" /> Contrat Signé
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-red-700 font-bold bg-red-50 px-2 py-0.5 rounded-full text-[11px] border border-red-200">
                            <AlertCircle className="w-3 h-3 text-red-600" /> Contrat Requis
                          </span>
                        )
                      ) : null}
                      {res.depositStatus === 'authorized' && (
                        <span className="inline-flex items-center gap-1 text-amber-700 font-bold bg-amber-50 px-2 py-0.5 rounded-full text-[11px] border border-amber-200">
                          <Shield className="w-3 h-3 text-amber-600" /> Caution Swikly Active{!isConcierge ? ` (${res.depositAmount} €)` : ''}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500 font-medium">
                      Réf. : <span className="font-mono text-indigo-600 font-bold">{res.bookingId}</span> | {res.guestEmail} | {res.guestPhone}
                    </p>
                    <p className="text-xs text-slate-700 font-medium">
                      {(() => {
                        const nights = getNightsCount(res.checkIn, res.checkOut);
                        const perNight = nights > 0 ? Math.round((res.totalAmount || 0) / nights) : 0;
                        return (
                          <>
                            Période du séjour : <strong className="text-slate-900">{res.checkIn}</strong> au{' '}
                            <strong className="text-slate-900">{res.checkOut}</strong>
                            {nights > 0 ? ` (${nights} nuits` : ' ('}
                            {nights > 0 ? ', ' : ''}
                            {res.numberOfGuests} personnes
                            {!isConcierge
                              ? ` - ${formatEur(res.totalAmount || 0)}${nights > 0 ? ` soit ${formatEur(perNight)}/nuit` : ''}`
                              : ''}
                            )
                          </>
                        );
                      })()}
                    </p>
                  </div>

                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => copyGuestLink(res.bookingId)}
                      className="border-slate-300 text-slate-700 hover:bg-slate-50 text-xs font-semibold rounded-xl"
                    >
                      {copiedId === res.bookingId ? (
                        <span className="flex items-center text-emerald-600 font-bold"><Check className="w-3.5 h-3.5 mr-1" /> Lien Copié</span>
                      ) : (
                        <span className="flex items-center"><Copy className="w-3.5 h-3.5 mr-1 text-indigo-600" /> Copier Lien Guest App</span>
                      )}
                    </Button>

                    <Link to={`/guest/${res.bookingId}`} target="_blank">
                      <Button size="sm" className="bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-xs rounded-xl shadow-md shadow-indigo-600/20 w-full">
                        <ExternalLink className="w-3.5 h-3.5 mr-1" /> Ouvrir Portail Client PWA
                      </Button>
                    </Link>
                  </div>
                </CardContent>
              </Card>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
