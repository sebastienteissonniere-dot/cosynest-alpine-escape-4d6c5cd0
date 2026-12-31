import React, { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { ClipboardCheck, CheckCircle2, Shield, ShieldCheck } from 'lucide-react';
import { fetchAllReservations, Beds24Reservation, updateReservationState } from '@/lib/beds24';
import { useAuth } from '@/contexts/AuthContext';

export default function BackofficeInventories() {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const [reservations, setReservations] = useState<Beds24Reservation[]>([]);

  const filterMode = searchParams.get('filter') === 'authorized_deposits' ? 'authorized_deposits' : 'all';

  const setFilterMode = (mode: 'all' | 'authorized_deposits') => {
    if (mode === 'all') {
      setSearchParams({});
    } else {
      setSearchParams({ filter: 'authorized_deposits' });
    }
  };

  useEffect(() => {
    fetchAllReservations().then(setReservations);
  }, []);

  const handleReleaseDeposit = (bookingId: string) => {
    updateReservationState(bookingId, { depositStatus: 'released' }).then(() => {
      fetchAllReservations().then(setReservations);
    });
  };

  const authorizedCount = reservations.filter((r) => r.depositStatus === 'authorized').length;

  const sortedReservations = [...reservations]
    .filter((r) => (filterMode === 'authorized_deposits' ? r.depositStatus === 'authorized' : true))
    .sort((a, b) => new Date(a.checkIn).getTime() - new Date(b.checkIn).getTime());

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 font-sans antialiased p-6">
      <div className="max-w-7xl mx-auto space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 pb-4">
          <div>
            <h1 className="text-xl font-bold text-slate-900 tracking-tight">Gestion des États des Lieux & Cautions Swikly</h1>
            <p className="text-xs text-slate-500 font-medium">Inspection conciergerie, photos de réserves & restitution des cautions Swikly</p>
          </div>
          <Link to="/backoffice/dashboard">
            <Button size="sm" variant="outline" className="border-slate-300 text-slate-700 hover:bg-slate-100 text-xs font-semibold rounded-xl">
              ← Retour Dashboard
            </Button>
          </Link>
        </div>

        {/* Filter Pills */}
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            onClick={() => setFilterMode('all')}
            className={filterMode === 'all' ? 'bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-xl shadow-sm' : 'bg-white hover:bg-slate-100 border border-slate-200 text-slate-600 text-xs font-medium rounded-xl'}
          >
            Tous les séjours ({reservations.length})
          </Button>
          <Button
            size="sm"
            onClick={() => setFilterMode('authorized_deposits')}
            className={filterMode === 'authorized_deposits' ? 'bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold rounded-xl shadow-sm' : 'bg-white hover:bg-amber-50 border border-slate-200 text-slate-600 text-xs font-medium rounded-xl'}
          >
            <Shield className="w-3.5 h-3.5 mr-1" /> Cautions Swikly bloquées ({authorizedCount})
          </Button>
        </div>

        <div className="space-y-4">
          {sortedReservations.length === 0 ? (
            <Card className="bg-white border-slate-200/80 shadow-sm rounded-2xl">
              <CardContent className="p-8 text-center space-y-3">
                <p className="text-sm font-medium text-slate-600">
                  Aucune caution Swikly bloquée en cours.
                </p>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setFilterMode('all')}
                  className="rounded-xl text-xs font-semibold"
                >
                  Afficher tous les séjours
                </Button>
              </CardContent>
            </Card>
          ) : (
            sortedReservations.map((res) => (
              <Card key={res.bookingId} className="bg-white border-slate-200/80 shadow-sm rounded-2xl overflow-hidden">
                <CardHeader className="py-4 px-6 border-b border-slate-100 bg-slate-50/50">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <ClipboardCheck className="w-5 h-5 text-indigo-600 flex-shrink-0" />
                      <Badge variant="outline" className="border-indigo-200 text-indigo-700 bg-indigo-50 font-semibold text-xs">
                        Séjour du {res.checkIn} au {res.checkOut}
                      </Badge>
                    </div>
                    <div className="flex items-center gap-2">
                      <CardTitle className="text-base font-bold text-slate-900">{res.guestName}</CardTitle>
                      <span className="text-xs text-slate-400 font-mono">({res.bookingId})</span>
                    </div>
                  </div>
                </CardHeader>

                <CardContent className="p-5 space-y-4">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {/* état des lieux d'entrée */}
                    <div className="bg-slate-50 p-4 rounded-xl border border-slate-200/80 space-y-2">
                      <h4 className="text-xs font-bold text-slate-800 flex items-center justify-between">
                        <span>État des Lieux d'Entrée</span>
                        {res.checkInInventoryDone ? (
                          <span className="text-emerald-700 font-bold flex items-center gap-1"><CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" /> Validé par le voyageur</span>
                        ) : (
                          <span className="text-amber-600 font-semibold">En attente d'arrivée</span>
                        )}
                      </h4>
                      <p className="text-[11px] text-slate-500 font-medium">
                        Vérification du Jacuzzi, Sauna, mobilier séjour, râteliers skis et chambres.
                      </p>
                    </div>

                    {/* état des lieux de sortie */}
                    <div className="bg-slate-50 p-4 rounded-xl border border-slate-200/80 space-y-2">
                      <h4 className="text-xs font-bold text-slate-800 flex items-center justify-between">
                        <span>État des Lieux de Sortie</span>
                        {res.checkOutInventoryDone ? (
                          <span className="text-emerald-700 font-bold flex items-center gap-1"><CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" /> Contrôle Concierge OK</span>
                        ) : (
                          <span className="text-slate-400 font-medium">En attente de départ</span>
                        )}
                      </h4>
                      <p className="text-[11px] text-slate-500 font-medium">
                        Inspection post-départ comparée à l'état initial.
                      </p>
                    </div>
                  </div>

                  {/* Gestion Caution */}
                  <div className="flex items-center justify-between bg-slate-100/70 p-3.5 rounded-xl border border-slate-200 text-xs font-medium">
                    <div>
                      <span className="text-slate-600">Statut Caution{user?.role !== 'concierge' ? ` (${res.depositAmount} €)` : ''} : </span>
                      <strong className={res.depositStatus === 'authorized' ? 'text-amber-700 font-bold' : 'text-emerald-700 font-bold'}>
                        {res.depositStatus === 'authorized'
                          ? 'Empreinte Active (Swikly)'
                          : res.depositStatus === 'pending'
                            ? 'En attente de dépôt'
                            : 'Caution Libérée'}
                      </strong>
                    </div>

                    {res.depositStatus === 'authorized' && (
                      <Button
                        size="sm"
                        onClick={() => handleReleaseDeposit(res.bookingId)}
                        className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-xl shadow-sm"
                      >
                        <ShieldCheck className="w-3.5 h-3.5 mr-1" /> Libérer la caution
                      </Button>
                    )}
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
