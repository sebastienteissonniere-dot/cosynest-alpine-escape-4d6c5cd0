import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  Calendar,
  FileCheck,
  Shield,
  Key,
  LogOut,
  ExternalLink,
  RefreshCw,
  Building2,
  CheckCircle2,
  AlertCircle,
  ArrowUpRight,
  ChevronRight,
  TrendingUp,
  Users,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { fetchAllReservations, Beds24Reservation } from '@/lib/beds24';

import { BackofficeHeader } from '@/components/backoffice/BackofficeHeader';

export default function BackofficeDashboard() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [reservations, setReservations] = useState<Beds24Reservation[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const loadReservations = async () => {
    setRefreshing(true);
    try {
      const data = await fetchAllReservations();
      setReservations(data);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadReservations();
  }, []);

  const currentYear = new Date().getFullYear();

  const directBookings = reservations.filter((r) => r.source === 'Direct');
  const signedContracts = directBookings.filter((r) => r.contractSigned);
  const authorizedDeposits = reservations.filter((r) => r.depositStatus === 'authorized');

  // Chiffre d'affaires prévu et prix moyen par nuit sur l'année civile en cours
  const getNightsCount = (checkIn?: string, checkOut?: string) => {
    if (!checkIn || !checkOut) return 0;
    const start = new Date(`${checkIn}T00:00:00Z`).getTime();
    const end = new Date(`${checkOut}T00:00:00Z`).getTime();
    if (Number.isNaN(start) || Number.isNaN(end)) return 0;
    const diff = Math.round((end - start) / (1000 * 60 * 60 * 24));
    return diff > 0 ? diff : 0;
  };

  const annualRevenueBookings = reservations.filter((r) => {
    if (!r.checkIn) return false;
    const stayYear = new Date(r.checkIn).getFullYear();
    return stayYear === currentYear && r.status !== 'cancelled';
  });

  const annualProjectedRevenue = annualRevenueBookings.reduce(
    (sum, r) => sum + (r.totalAmount || 0),
    0
  );
  const annualProjectedNights = annualRevenueBookings.reduce(
    (sum, r) => sum + getNightsCount(r.checkIn, r.checkOut),
    0
  );
  const avgPricePerNight =
    annualProjectedNights > 0 ? Math.round(annualProjectedRevenue / annualProjectedNights) : 0;

  const formatEur = (amount: number) =>
    new Intl.NumberFormat('fr-FR', {
      style: 'currency',
      currency: 'EUR',
      maximumFractionDigits: 0,
    }).format(amount);

  const formattedRevenue = formatEur(annualProjectedRevenue);
  const formattedAvgNight = formatEur(avgPricePerNight);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 font-sans antialiased">
      {/* Top Header & Navigation Banner */}
      <BackofficeHeader activeTab="dashboard" />

      {/* Main Container */}
      <div className="max-w-7xl mx-auto p-6 space-y-6">

        {/* ChargeAutomation Metrics KPI Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
          <Link
            to="/backoffice/reservations?filter=revenue_year"
            className="group block rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
            aria-label={`Voir le détail du CA prévu ${currentYear}`}
          >
            <Card className="h-full bg-white border-slate-200/80 shadow-sm rounded-2xl border-l-4 border-l-emerald-600 cursor-pointer transition-all duration-200 group-hover:shadow-md group-hover:-translate-y-0.5 group-hover:border-emerald-300">
              <CardContent className="p-5 flex items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">CA Prévu ({currentYear})</p>
                  <p className="text-2xl font-extrabold text-emerald-600 mt-1">
                    {user?.role === 'concierge' ? '•••• €' : formattedRevenue}
                  </p>
                  <p className="text-[11px] text-emerald-700 font-semibold mt-1 inline-flex items-center gap-0.5">
                    <span>
                      {annualProjectedNights > 0
                        ? `Moy. ${user?.role === 'concierge' ? '••• €' : formattedAvgNight} / nuit`
                        : 'Année civile en cours'}
                    </span>
                    <ChevronRight className="w-3 h-3 opacity-60 transition-transform group-hover:translate-x-0.5 group-hover:opacity-100" />
                  </p>
                </div>
                <div className="p-3 bg-emerald-50 text-emerald-600 rounded-2xl border border-emerald-100 group-hover:bg-emerald-100/70 transition-colors">
                  <TrendingUp className="w-6 h-6" />
                </div>
              </CardContent>
            </Card>
          </Link>

          <Link
            to="/backoffice/reservations"
            className="group block rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
            aria-label="Voir le détail des réservations"
          >
            <Card className="h-full bg-white border-slate-200/80 shadow-sm rounded-2xl cursor-pointer transition-all duration-200 group-hover:shadow-md group-hover:-translate-y-0.5 group-hover:border-indigo-300">
              <CardContent className="p-5 flex items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Réservations</p>
                  <p className="text-3xl font-extrabold text-slate-900 mt-1">{reservations.length}</p>
                  <p className="text-[11px] text-indigo-600 font-semibold mt-1 inline-flex items-center gap-0.5">
                    <span>{directBookings.length} Directes • {reservations.length - directBookings.length} OTA</span>
                    <ChevronRight className="w-3 h-3 opacity-60 transition-transform group-hover:translate-x-0.5 group-hover:opacity-100" />
                  </p>
                </div>
                <div className="p-3 bg-indigo-50 text-indigo-600 rounded-2xl border border-indigo-100 group-hover:bg-indigo-100/70 transition-colors">
                  <Calendar className="w-6 h-6" />
                </div>
              </CardContent>
            </Card>
          </Link>

          <Link
            to="/backoffice/contracts?filter=signed"
            className="group block rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
            aria-label="Voir le détail des contrats signés"
          >
            <Card className="h-full bg-white border-slate-200/80 shadow-sm rounded-2xl cursor-pointer transition-all duration-200 group-hover:shadow-md group-hover:-translate-y-0.5 group-hover:border-emerald-300">
              <CardContent className="p-5 flex items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Contrats Signés</p>
                  <p className="text-3xl font-extrabold text-emerald-600 mt-1">{signedContracts.length}</p>
                  <p className="text-[11px] text-emerald-700 font-semibold mt-1 inline-flex items-center gap-0.5">
                    <span>{signedContracts.length} / {directBookings.length} directs signés</span>
                    <ChevronRight className="w-3 h-3 opacity-60 transition-transform group-hover:translate-x-0.5 group-hover:opacity-100" />
                  </p>
                </div>
                <div className="p-3 bg-emerald-50 text-emerald-600 rounded-2xl border border-emerald-100 group-hover:bg-emerald-100/70 transition-colors">
                  <FileCheck className="w-6 h-6" />
                </div>
              </CardContent>
            </Card>
          </Link>

          <Link
            to="/backoffice/inventories?filter=authorized_deposits"
            className="group block rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500"
            aria-label="Voir le détail des cautions Swikly"
          >
            <Card className="h-full bg-white border-slate-200/80 shadow-sm rounded-2xl cursor-pointer transition-all duration-200 group-hover:shadow-md group-hover:-translate-y-0.5 group-hover:border-amber-300">
              <CardContent className="p-5 flex items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Cautions Swikly</p>
                  <p className="text-3xl font-extrabold text-amber-600 mt-1">{authorizedDeposits.length}</p>
                  <p className="text-[11px] text-amber-700 font-semibold mt-1 inline-flex items-center gap-0.5">
                    <span>Empreintes bloquées</span>
                    <ChevronRight className="w-3 h-3 opacity-60 transition-transform group-hover:translate-x-0.5 group-hover:opacity-100" />
                  </p>
                </div>
                <div className="p-3 bg-amber-50 text-amber-600 rounded-2xl border border-amber-100 group-hover:bg-amber-100/70 transition-colors">
                  <Shield className="w-6 h-6" />
                </div>
              </CardContent>
            </Card>
          </Link>

          <Link
            to="/backoffice/igloohome-keys"
            className="group block rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
            aria-label="Voir le détail des codes Igloohome"
          >
            <Card className="h-full bg-white border-slate-200/80 shadow-sm rounded-2xl cursor-pointer transition-all duration-200 group-hover:shadow-md group-hover:-translate-y-0.5 group-hover:border-sky-300">
              <CardContent className="p-5 flex items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Boîte à clés Igloohome</p>
                  <p className="text-3xl font-extrabold text-sky-600 mt-1">{reservations.length}</p>
                  <p className="text-[11px] text-sky-700 font-semibold mt-1 inline-flex items-center gap-0.5">
                    <span>Codes OTP extérieurs</span>
                    <ChevronRight className="w-3 h-3 opacity-60 transition-transform group-hover:translate-x-0.5 group-hover:opacity-100" />
                  </p>
                </div>
                <div className="p-3 bg-sky-50 text-sky-600 rounded-2xl border border-sky-100 group-hover:bg-sky-100/70 transition-colors">
                  <Key className="w-6 h-6" />
                </div>
              </CardContent>
            </Card>
          </Link>
        </div>

        {/* Live Reservation Table ChargeAutomation style */}
        <Card className="bg-white border-slate-200/80 shadow-sm rounded-2xl overflow-hidden">
          <CardHeader className="flex flex-row items-center justify-between py-4 px-6 border-b border-slate-100 bg-slate-50/50">
            <CardTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Building2 className="w-4 h-4 text-indigo-600" /> Suivi Automatisé des Séjours
            </CardTitle>
            <Button
              size="sm"
              variant="outline"
              onClick={loadReservations}
              disabled={refreshing}
              className="border-slate-300 text-slate-700 text-xs font-semibold rounded-xl bg-white"
            >
              <RefreshCw className={`w-3.5 h-3.5 mr-1 text-indigo-600 ${refreshing ? 'animate-spin' : ''}`} /> Actualiser
            </Button>
          </CardHeader>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-slate-700">
                <thead className="bg-slate-50 text-slate-500 border-b border-slate-200 uppercase text-[10px] font-bold tracking-wider">
                  <tr>
                    <th className="py-3 px-4">Client</th>
                    <th className="py-3 px-4">Source</th>
                    <th className="py-3 px-4">Dates Séjour</th>
                    <th className="py-3 px-4">Contrat</th>
                    <th className="py-3 px-4">Identité</th>
                    <th className="py-3 px-4">Caution Swikly</th>
                    <th className="py-3 px-4">Boîte à clés (OTP)</th>
                    <th className="py-3 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {reservations.map((r) => (
                    <tr key={r.bookingId} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3.5 px-4 font-bold text-slate-900">
                        {r.guestName}
                        <span className="block text-[10px] font-medium text-slate-400">{r.bookingId}</span>
                      </td>
                      <td className="py-3.5 px-4">
                        <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                          r.source === 'Direct'
                            ? 'bg-indigo-50 text-indigo-700 border border-indigo-200'
                            : 'bg-amber-50 text-amber-700 border border-amber-200'
                        }`}>
                          {r.source}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-slate-600 font-medium">
                        {r.checkIn} ➔ {r.checkOut}
                      </td>
                      <td className="py-3.5 px-4">
                        {r.source !== 'Direct' ? (
                          <span className="text-slate-400 font-medium">Sans contrat (OTA)</span>
                        ) : r.contractSigned ? (
                          <span className="inline-flex items-center gap-1 text-emerald-700 font-bold bg-emerald-50 px-2 py-0.5 rounded-full text-[11px] border border-emerald-200">
                            <CheckCircle2 className="w-3 h-3 text-emerald-600" /> Signé
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-red-700 font-bold bg-red-50 px-2 py-0.5 rounded-full text-[11px] border border-red-200">
                            <AlertCircle className="w-3 h-3 text-red-600" /> Requis
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 px-4">
                        {r.identityVerified ? (
                          <span className="inline-flex items-center gap-1 text-emerald-700 font-bold bg-emerald-50 px-2 py-0.5 rounded-full text-[11px] border border-emerald-200">
                            ✓ Gemini IA
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-amber-700 font-bold bg-amber-50 px-2 py-0.5 rounded-full text-[11px] border border-amber-200">
                            En attente
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 px-4">
                        {r.depositStatus === 'authorized' ? (
                          <span className="inline-flex items-center gap-1 text-emerald-700 font-bold bg-emerald-50 px-2 py-0.5 rounded-full text-[11px] border border-emerald-200">
                            ✓ {user?.role === 'concierge' ? 'Empreinte Active' : `${r.depositAmount} €`}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-amber-700 font-bold bg-amber-50 px-2 py-0.5 rounded-full text-[11px] border border-amber-200">
                            {user?.role === 'concierge' ? 'En attente' : `${r.depositAmount} €`}
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 font-mono text-indigo-700 font-extrabold text-sm">
                        {r.igloohomePinCode || 'Généré'}
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        <Link to={`/guest/${r.bookingId}`} target="_blank">
                          <Button size="sm" variant="ghost" className="text-indigo-600 hover:text-indigo-700 hover:bg-indigo-50 text-xs font-semibold py-1 h-7 rounded-lg">
                            Portail Guest <ArrowUpRight className="w-3.5 h-3.5 ml-1" />
                          </Button>
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
