import React, { useState, useEffect } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { ExternalLink, Copy, Check, CheckCircle2, AlertCircle, Shield, TrendingUp, FileCheck } from 'lucide-react';
import { fetchAllReservations, Beds24Reservation } from '@/lib/beds24';
import { useAuth } from '@/contexts/AuthContext';

import { BackofficeHeader } from '@/components/backoffice/BackofficeHeader';

type ReservationFilter = 'all' | 'Direct' | 'OTA' | 'signed_contracts' | 'revenue_year';

const VALID_FILTERS: ReservationFilter[] = ['all', 'Direct', 'OTA', 'signed_contracts', 'revenue_year'];

export default function BackofficeReservations() {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const [reservations, setReservations] = useState<Beds24Reservation[]>([]);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const rawFilter = searchParams.get('filter') as ReservationFilter | null;
  const filterSource: ReservationFilter =
    rawFilter && VALID_FILTERS.includes(rawFilter) ? rawFilter : 'all';

  const setFilterSource = (next: ReservationFilter) => {
    if (next === 'all') {
      setSearchParams({});
    } else {
      setSearchParams({ filter: next });
    }
  };

  useEffect(() => {
    fetchAllReservations().then(setReservations);
  }, []);

  const currentYear = new Date().getFullYear();

  const directCount = reservations.filter((r) => r.source === 'Direct').length;
  const otaCount = reservations.filter((r) => r.source !== 'Direct').length;
  const signedContractsCount = reservations.filter((r) => r.contractSigned).length;
  const revenueYearReservations = reservations.filter((r) => {
    if (!r.checkIn) return false;
    return new Date(r.checkIn).getFullYear() === currentYear && r.status !== 'cancelled';
  });
  const annualProjectedRevenue = revenueYearReservations.reduce(
    (sum, r) => sum + (r.totalAmount || 0),
    0
  );
  const formattedRevenue = new Intl.NumberFormat('fr-FR', {
    style: 'currency',
    currency: 'EUR',
    maximumFractionDigits: 0,
  }).format(annualProjectedRevenue);

  const filtered = reservations.filter((r) => {
    if (filterSource === 'all') return true;
    if (filterSource === 'Direct') return r.source === 'Direct';
    if (filterSource === 'OTA') return r.source !== 'Direct';
    if (filterSource === 'signed_contracts') return Boolean(r.contractSigned);
    if (filterSource === 'revenue_year') {
      if (!r.checkIn) return false;
      return new Date(r.checkIn).getFullYear() === currentYear && r.status !== 'cancelled';
    }
    return true;
  });

  const copyGuestLink = (bookingId: string) => {
    const url = `${window.location.origin}/guest/${bookingId}`;
    navigator.clipboard.writeText(url);
    setCopiedId(bookingId);
    setTimeout(() => setCopiedId(null), 2000);
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 font-sans antialiased">
      {/* Top Header & Navigation Banner */}
      <BackofficeHeader activeTab="reservations" />

      <div className="max-w-7xl mx-auto p-6 space-y-6">

        {/* Filter buttons */}
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            onClick={() => setFilterSource('all')}
            className={filterSource === 'all' ? 'bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-xl shadow-sm' : 'bg-white hover:bg-slate-100 border border-slate-200 text-slate-600 text-xs font-medium rounded-xl'}
          >
            Toutes ({reservations.length})
          </Button>
          <Button
            size="sm"
            onClick={() => setFilterSource('Direct')}
            className={filterSource === 'Direct' ? 'bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-xl shadow-sm' : 'bg-white hover:bg-slate-100 border border-slate-200 text-slate-600 text-xs font-medium rounded-xl'}
          >
            Directes ({directCount})
          </Button>
          <Button
            size="sm"
            onClick={() => setFilterSource('OTA')}
            className={filterSource === 'OTA' ? 'bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-xl shadow-sm' : 'bg-white hover:bg-slate-100 border border-slate-200 text-slate-600 text-xs font-medium rounded-xl'}
          >
            Plateformes OTA ({otaCount})
          </Button>
          <Button
            size="sm"
            onClick={() => setFilterSource('signed_contracts')}
            className={filterSource === 'signed_contracts' ? 'bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-xl shadow-sm' : 'bg-white hover:bg-emerald-50 border border-slate-200 text-slate-600 text-xs font-medium rounded-xl'}
          >
            <FileCheck className="w-3.5 h-3.5 mr-1" /> Contrats Signés ({signedContractsCount})
          </Button>
          <Button
            size="sm"
            onClick={() => setFilterSource('revenue_year')}
            className={filterSource === 'revenue_year' ? 'bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-xl shadow-sm' : 'bg-white hover:bg-emerald-50 border border-slate-200 text-slate-600 text-xs font-medium rounded-xl'}
          >
            <TrendingUp className="w-3.5 h-3.5 mr-1" /> CA Prévu {currentYear} ({revenueYearReservations.length})
          </Button>
        </div>

        {/* Contextual Summary Banner when filtering by Revenue Year */}
        {filterSource === 'revenue_year' && (
          <Card className="bg-emerald-50/70 border-emerald-200 shadow-sm rounded-2xl">
            <CardContent className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-3">
                <div className="p-2.5 bg-emerald-100 text-emerald-700 rounded-xl">
                  <TrendingUp className="w-5 h-5" />
                </div>
                <div>
                  <p className="text-xs font-bold uppercase tracking-wider text-emerald-800">
                    Détail du Chiffre d&apos;Affaires Prévu — {currentYear}
                  </p>
                  <p className="text-xs text-emerald-700">
                    {revenueYearReservations.length} séjour(s) confirmé(s) sur l&apos;année civile {currentYear} (hors annulations)
                  </p>
                </div>
              </div>
              <p className="text-2xl font-extrabold text-emerald-700">
                {user?.role === 'concierge' ? '•••• €' : formattedRevenue}
              </p>
            </CardContent>
          </Card>
        )}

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
                  onClick={() => setFilterSource('all')}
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
                      {res.contractSigned ? (
                        <span className="inline-flex items-center gap-1 text-emerald-700 font-bold bg-emerald-50 px-2 py-0.5 rounded-full text-[11px] border border-emerald-200">
                          <CheckCircle2 className="w-3 h-3 text-emerald-600" /> Contrat Signé
                        </span>
                      ) : res.requiresContract ? (
                        <span className="inline-flex items-center gap-1 text-red-700 font-bold bg-red-50 px-2 py-0.5 rounded-full text-[11px] border border-red-200">
                          <AlertCircle className="w-3 h-3 text-red-600" /> Contrat Requis
                        </span>
                      ) : null}
                      {res.depositStatus === 'authorized' && (
                        <span className="inline-flex items-center gap-1 text-amber-700 font-bold bg-amber-50 px-2 py-0.5 rounded-full text-[11px] border border-amber-200">
                          <Shield className="w-3 h-3 text-amber-600" /> Caution Swikly Active{user?.role !== 'concierge' ? ` (${res.depositAmount} €)` : ''}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500 font-medium">
                      ID Beds24 : <span className="font-mono text-indigo-600 font-bold">{res.bookingId}</span> | {res.guestEmail} | {res.guestPhone}
                    </p>
                    <p className="text-xs text-slate-700 font-medium">
                      Période du séjour : <strong className="text-slate-900">{res.checkIn}</strong> au <strong className="text-slate-900">{res.checkOut}</strong> ({res.numberOfGuests} personnes{user?.role !== 'concierge' ? ` - ${res.totalAmount} €` : ''})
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
