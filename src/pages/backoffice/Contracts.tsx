import React, { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  FileText,
  FileCheck,
  Clock,
  Globe,
  Search,
  Copy,
  Check,
  Mail,
  Printer,
  CheckCircle2,
  AlertCircle,
  ExternalLink,
  Settings2,
  RotateCcw,
  Plus,
  Trash2,
  Loader2,
  X,
} from 'lucide-react';
import {
  fetchAllReservations,
  updateReservationState,
  Beds24Reservation,
} from '@/lib/beds24';
import {
  ContractTemplate,
  getContractTemplate,
  saveContractTemplate,
  resetContractTemplate,
  openPrintableContract,
} from '@/lib/contracts';
import { useAuth } from '@/contexts/AuthContext';
import { BackofficeHeader } from '@/components/backoffice/BackofficeHeader';

type ContractFilter = 'all' | 'pending' | 'signed' | 'direct' | 'ota';
const VALID_FILTERS: ContractFilter[] = ['all', 'pending', 'signed', 'direct', 'ota'];

const formatEur = (amount: number) =>
  new Intl.NumberFormat('fr-FR', {
    style: 'currency',
    currency: 'EUR',
    maximumFractionDigits: 0,
  }).format(amount);

export default function BackofficeContracts() {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const [reservations, setReservations] = useState<Beds24Reservation[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [sendingReminderId, setSendingReminderId] = useState<string | null>(null);
  const [reminderFeedback, setReminderFeedback] = useState<{ id: string; type: 'success' | 'error'; text: string } | null>(null);
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  // Contract template editor modal state
  const [template, setTemplate] = useState<ContractTemplate>(() => getContractTemplate());
  const [showTemplateModal, setShowTemplateModal] = useState(false);
  const [draftTemplate, setDraftTemplate] = useState<ContractTemplate>(() => getContractTemplate());
  const [templateSavedToast, setTemplateSavedToast] = useState(false);

  // Preview modal state
  const [previewReservation, setPreviewReservation] = useState<Beds24Reservation | null>(null);

  const rawFilter = searchParams.get('filter') as ContractFilter | null;
  const activeFilter: ContractFilter =
    rawFilter && VALID_FILTERS.includes(rawFilter) ? rawFilter : 'all';

  const setActiveFilter = (next: ContractFilter) => {
    if (next === 'all') {
      setSearchParams({});
    } else {
      setSearchParams({ filter: next });
    }
  };

  const loadReservations = () => {
    fetchAllReservations().then(setReservations);
  };

  useEffect(() => {
    loadReservations();
  }, []);

  const isConcierge = user?.role === 'concierge';

  const pendingContracts = reservations.filter((r) => r.requiresContract && !r.contractSigned);
  const signedContracts = reservations.filter((r) => r.contractSigned);
  const directContracts = reservations.filter((r) => r.requiresContract);
  const otaContracts = reservations.filter((r) => !r.requiresContract);

  const filtered = reservations.filter((r) => {
    const q = searchTerm.trim().toLowerCase();
    if (q) {
      const match =
        (r.guestName || '').toLowerCase().includes(q) ||
        (r.guestEmail || '').toLowerCase().includes(q) ||
        (r.bookingId || '').toLowerCase().includes(q);
      if (!match) return false;
    }

    if (activeFilter === 'pending') return r.requiresContract && !r.contractSigned;
    if (activeFilter === 'signed') return Boolean(r.contractSigned);
    if (activeFilter === 'direct') return Boolean(r.requiresContract);
    if (activeFilter === 'ota') return !r.requiresContract;
    return true;
  });

  const copySignLink = (bookingId: string) => {
    const url = `${window.location.origin}/guest/${bookingId}`;
    navigator.clipboard.writeText(url);
    setCopiedId(bookingId);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const handleToggleSigned = async (res: Beds24Reservation) => {
    setUpdatingId(res.bookingId);
    try {
      const nextSigned = !res.contractSigned;
      await updateReservationState(res.bookingId, {
        contractSigned: nextSigned,
        contractSignedAt: nextSigned ? new Date().toISOString() : undefined,
      });
      loadReservations();
    } finally {
      setUpdatingId(null);
    }
  };

  const handleSendReminder = async (res: Beds24Reservation) => {
    if (!res.guestEmail) {
      setReminderFeedback({
        id: res.bookingId,
        type: 'error',
        text: "Aucune adresse e-mail renseignée pour ce locataire.",
      });
      return;
    }

    setSendingReminderId(res.bookingId);
    setReminderFeedback(null);

    try {
      const response = await fetch('/api/crm.php', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          action: 'send_contract_reminder',
          email: res.guestEmail,
          guestName: res.guestName,
          bookingId: res.bookingId,
          checkIn: res.checkIn,
          checkOut: res.checkOut,
        }),
      });

      const data = await response.json().catch(() => null);
      if (response.ok && data?.status === 'success' && data?.sent) {
        setReminderFeedback({
          id: res.bookingId,
          type: 'success',
          text: `Relance envoyée à ${res.guestEmail}`,
        });
      } else {
        setReminderFeedback({
          id: res.bookingId,
          type: 'error',
          text: data?.error || "Impossible d'envoyer la relance par e-mail.",
        });
      }
    } catch {
      setReminderFeedback({
        id: res.bookingId,
        type: 'error',
        text: "Erreur réseau lors de l'envoi de la relance.",
      });
    } finally {
      setSendingReminderId(null);
    }
  };

  const handleOpenTemplateModal = () => {
    setDraftTemplate(JSON.parse(JSON.stringify(template)));
    setShowTemplateModal(true);
  };

  const handleSaveTemplate = () => {
    saveContractTemplate(draftTemplate);
    setTemplate(draftTemplate);
    setShowTemplateModal(false);
    setTemplateSavedToast(true);
    setTimeout(() => setTemplateSavedToast(false), 3000);
  };

  const handleResetTemplate = () => {
    const def = resetContractTemplate();
    setDraftTemplate(JSON.parse(JSON.stringify(def)));
    setTemplate(def);
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 font-sans antialiased">
      <BackofficeHeader
        activeTab="contracts"
        rightElement={
          !isConcierge ? (
            <Button
              size="sm"
              variant="outline"
              onClick={handleOpenTemplateModal}
              className="border-slate-300 text-slate-700 hover:bg-slate-50 text-xs font-semibold rounded-xl"
            >
              <Settings2 className="w-3.5 h-3.5 mr-1.5 text-indigo-600" /> Modèle de contrat
            </Button>
          ) : undefined
        }
      />

      <div className="max-w-7xl mx-auto p-6 space-y-6">
        {templateSavedToast && (
          <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            Modèle de contrat de location enregistré avec succès.
          </div>
        )}

        {/* 4 Clickable KPI Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <button
            type="button"
            onClick={() => setActiveFilter('all')}
            className={`text-left rounded-2xl transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
              activeFilter === 'all' ? 'ring-2 ring-indigo-500 shadow-md' : 'hover:shadow-md hover:-translate-y-0.5'
            }`}
          >
            <Card className="h-full bg-white border-slate-200/80 shadow-sm rounded-2xl">
              <CardContent className="p-5 flex items-center justify-between">
                <div>
                  <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Tous les séjours</p>
                  <p className="text-3xl font-extrabold text-slate-900 mt-1">{reservations.length}</p>
                  <p className="text-[11px] text-slate-500 font-semibold mt-1">
                    {directContracts.length} directs • {otaContracts.length} OTA
                  </p>
                </div>
                <div className="p-3 bg-indigo-50 text-indigo-600 rounded-2xl border border-indigo-100">
                  <FileText className="w-6 h-6" />
                </div>
              </CardContent>
            </Card>
          </button>

          <button
            type="button"
            onClick={() => setActiveFilter('signed')}
            className={`text-left rounded-2xl transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 ${
              activeFilter === 'signed' ? 'ring-2 ring-emerald-500 shadow-md' : 'hover:shadow-md hover:-translate-y-0.5'
            }`}
          >
            <Card className="h-full bg-white border-slate-200/80 shadow-sm rounded-2xl border-l-4 border-l-emerald-600">
              <CardContent className="p-5 flex items-center justify-between">
                <div>
                  <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Contrats Signés</p>
                  <p className="text-3xl font-extrabold text-emerald-600 mt-1">{signedContracts.length}</p>
                  <p className="text-[11px] text-emerald-700 font-semibold mt-1">Conformité eIDAS PDF</p>
                </div>
                <div className="p-3 bg-emerald-50 text-emerald-600 rounded-2xl border border-emerald-100">
                  <FileCheck className="w-6 h-6" />
                </div>
              </CardContent>
            </Card>
          </button>

          <button
            type="button"
            onClick={() => setActiveFilter('pending')}
            className={`text-left rounded-2xl transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 ${
              activeFilter === 'pending' ? 'ring-2 ring-rose-500 shadow-md' : 'hover:shadow-md hover:-translate-y-0.5'
            }`}
          >
            <Card className="h-full bg-white border-slate-200/80 shadow-sm rounded-2xl border-l-4 border-l-rose-500">
              <CardContent className="p-5 flex items-center justify-between">
                <div>
                  <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">En attente</p>
                  <p className="text-3xl font-extrabold text-rose-600 mt-1">{pendingContracts.length}</p>
                  <p className="text-[11px] text-rose-700 font-semibold mt-1">Signature directe requise</p>
                </div>
                <div className="p-3 bg-rose-50 text-rose-600 rounded-2xl border border-rose-100">
                  <Clock className="w-6 h-6" />
                </div>
              </CardContent>
            </Card>
          </button>

          <button
            type="button"
            onClick={() => setActiveFilter('ota')}
            className={`text-left rounded-2xl transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 ${
              activeFilter === 'ota' ? 'ring-2 ring-amber-500 shadow-md' : 'hover:shadow-md hover:-translate-y-0.5'
            }`}
          >
            <Card className="h-full bg-white border-slate-200/80 shadow-sm rounded-2xl">
              <CardContent className="p-5 flex items-center justify-between">
                <div>
                  <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Couverts OTA</p>
                  <p className="text-3xl font-extrabold text-amber-600 mt-1">{otaContracts.length}</p>
                  <p className="text-[11px] text-amber-700 font-semibold mt-1">CGV Airbnb / Booking</p>
                </div>
                <div className="p-3 bg-amber-50 text-amber-600 rounded-2xl border border-amber-100">
                  <Globe className="w-6 h-6" />
                </div>
              </CardContent>
            </Card>
          </button>
        </div>

        {/* Search & Filter Bar */}
        <div className="bg-white p-3.5 rounded-2xl border border-slate-200/80 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              onClick={() => setActiveFilter('all')}
              className={activeFilter === 'all' ? 'bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-xl' : 'bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-600 text-xs font-medium rounded-xl'}
            >
              Tous ({reservations.length})
            </Button>
            <Button
              size="sm"
              onClick={() => setActiveFilter('pending')}
              className={activeFilter === 'pending' ? 'bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold rounded-xl' : 'bg-slate-50 hover:bg-rose-50 border border-slate-200 text-slate-600 text-xs font-medium rounded-xl'}
            >
              En attente ({pendingContracts.length})
            </Button>
            <Button
              size="sm"
              onClick={() => setActiveFilter('signed')}
              className={activeFilter === 'signed' ? 'bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-xl' : 'bg-slate-50 hover:bg-emerald-50 border border-slate-200 text-slate-600 text-xs font-medium rounded-xl'}
            >
              Signés ({signedContracts.length})
            </Button>
            <Button
              size="sm"
              onClick={() => setActiveFilter('direct')}
              className={activeFilter === 'direct' ? 'bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-xl' : 'bg-slate-50 hover:bg-indigo-50 border border-slate-200 text-slate-600 text-xs font-medium rounded-xl'}
            >
              Directs ({directContracts.length})
            </Button>
            <Button
              size="sm"
              onClick={() => setActiveFilter('ota')}
              className={activeFilter === 'ota' ? 'bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold rounded-xl' : 'bg-slate-50 hover:bg-amber-50 border border-slate-200 text-slate-600 text-xs font-medium rounded-xl'}
            >
              OTA ({otaContracts.length})
            </Button>
          </div>

          <div className="relative w-full lg:w-72">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <Input
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Rechercher un client, email ou réf..."
              className="pl-9 h-9 text-xs rounded-xl border-slate-200"
            />
          </div>
        </div>

        {/* Contracts List */}
        <div className="space-y-4">
          {filtered.length === 0 ? (
            <Card className="bg-white border-slate-200/80 shadow-sm rounded-2xl">
              <CardContent className="p-8 text-center space-y-3">
                <p className="text-sm font-medium text-slate-600">
                  Aucun contrat ne correspond à cette sélection.
                </p>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setActiveFilter('all');
                    setSearchTerm('');
                  }}
                  className="rounded-xl text-xs font-semibold"
                >
                  Réinitialiser les filtres
                </Button>
              </CardContent>
            </Card>
          ) : (
            filtered.map((res) => {
              const feedback = reminderFeedback?.id === res.bookingId ? reminderFeedback : null;
              return (
                <Card key={res.bookingId} className="bg-white border-slate-200/80 shadow-sm rounded-2xl overflow-hidden">
                  <CardContent className="p-5 space-y-3">
                    <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-base font-bold text-slate-900">{res.guestName}</h3>
                          <span
                            className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                              res.source === 'Direct'
                                ? 'bg-indigo-50 text-indigo-700 border border-indigo-200'
                                : 'bg-amber-50 text-amber-700 border border-amber-200'
                            }`}
                          >
                            {res.source}
                          </span>
                          {res.contractSigned ? (
                            <span className="inline-flex items-center gap-1 text-emerald-700 font-bold bg-emerald-50 px-2.5 py-0.5 rounded-full text-[11px] border border-emerald-200">
                              <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                              {res.requiresContract ? 'Signé eIDAS' : 'Couvert CGV OTA'}
                            </span>
                          ) : res.requiresContract ? (
                            <span className="inline-flex items-center gap-1 text-rose-700 font-bold bg-rose-50 px-2.5 py-0.5 rounded-full text-[11px] border border-rose-200">
                              <AlertCircle className="w-3 h-3 text-rose-600" /> Signature requise
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-slate-600 font-semibold bg-slate-100 px-2.5 py-0.5 rounded-full text-[11px] border border-slate-200">
                              OTA (Inclus)
                            </span>
                          )}
                        </div>

                        <p className="text-xs text-slate-500 font-medium">
                          Réf. : <span className="font-mono text-indigo-600 font-bold">{res.bookingId}</span>
                          {res.guestEmail ? ` | ${res.guestEmail}` : ''}
                          {res.guestPhone ? ` | ${res.guestPhone}` : ''}
                        </p>

                        <p className="text-xs text-slate-700 font-medium">
                          Séjour du <strong className="text-slate-900">{res.checkIn}</strong> au{' '}
                          <strong className="text-slate-900">{res.checkOut}</strong> ({res.numberOfGuests} pers.
                          {!isConcierge ? ` • ${formatEur(res.totalAmount || 0)} • Caution ${formatEur(res.depositAmount || 0)}` : ''})
                        </p>

                        {res.contractSigned && res.contractSignedAt && (
                          <p className="text-[11px] text-emerald-700 font-medium">
                            Horodatage signature : {new Date(res.contractSignedAt).toLocaleString('fr-FR')}
                          </p>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => setPreviewReservation(res)}
                          className="border-slate-300 text-slate-700 hover:bg-slate-50 text-xs font-semibold rounded-xl"
                        >
                          <FileText className="w-3.5 h-3.5 mr-1 text-indigo-600" /> Aperçu
                        </Button>

                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => openPrintableContract(res, template, isConcierge)}
                          className="border-slate-300 text-slate-700 hover:bg-slate-50 text-xs font-semibold rounded-xl"
                        >
                          <Printer className="w-3.5 h-3.5 mr-1 text-slate-600" /> PDF
                        </Button>

                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => copySignLink(res.bookingId)}
                          className="border-slate-300 text-slate-700 hover:bg-slate-50 text-xs font-semibold rounded-xl"
                        >
                          {copiedId === res.bookingId ? (
                            <span className="flex items-center text-emerald-600 font-bold">
                              <Check className="w-3.5 h-3.5 mr-1" /> Lien copié
                            </span>
                          ) : (
                            <span className="flex items-center">
                              <Copy className="w-3.5 h-3.5 mr-1 text-indigo-600" /> Lien signature
                            </span>
                          )}
                        </Button>

                        {res.requiresContract && !res.contractSigned && (
                          <Button
                            size="sm"
                            onClick={() => handleSendReminder(res)}
                            disabled={sendingReminderId === res.bookingId}
                            className="bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold rounded-xl shadow-sm"
                          >
                            {sendingReminderId === res.bookingId ? (
                              <>
                                <Loader2 className="w-3.5 h-3.5 mr-1 animate-spin" /> Envoi...
                              </>
                            ) : (
                              <>
                                <Mail className="w-3.5 h-3.5 mr-1" /> Relancer par e-mail
                              </>
                            )}
                          </Button>
                        )}

                        {!isConcierge && res.requiresContract && (
                          <Button
                            size="sm"
                            variant={res.contractSigned ? 'ghost' : 'default'}
                            disabled={updatingId === res.bookingId}
                            onClick={() => handleToggleSigned(res)}
                            className={
                              res.contractSigned
                                ? 'text-slate-500 hover:text-rose-600 hover:bg-rose-50 text-xs font-semibold rounded-xl'
                                : 'bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-xl shadow-sm'
                            }
                          >
                            {res.contractSigned ? 'Remettre en attente' : 'Marquer signé'}
                          </Button>
                        )}

                        <Link to={`/guest/${res.bookingId}`} target="_blank">
                          <Button size="sm" variant="ghost" className="text-indigo-600 hover:bg-indigo-50 text-xs font-semibold rounded-xl">
                            <ExternalLink className="w-3.5 h-3.5" />
                          </Button>
                        </Link>
                      </div>
                    </div>

                    {feedback && (
                      <div
                        className={`p-2.5 rounded-xl text-xs font-semibold flex items-center gap-2 ${
                          feedback.type === 'success'
                            ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                            : 'bg-rose-50 text-rose-800 border border-rose-200'
                        }`}
                      >
                        {feedback.type === 'success' ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                        ) : (
                          <AlertCircle className="w-4 h-4 text-rose-600" />
                        )}
                        <span>{feedback.text}</span>
                      </div>
                    )}
                  </CardContent>
                </Card>
              );
            })
          )}
        </div>
      </div>

      {/* Modal: Contract Preview */}
      {previewReservation && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <Card className="w-full max-w-2xl max-h-[90vh] flex flex-col bg-white rounded-2xl shadow-2xl overflow-hidden">
            <CardHeader className="py-4 px-6 border-b border-slate-200 flex flex-row items-center justify-between">
              <div>
                <CardTitle className="text-base font-bold text-slate-900">
                  Contrat de Location — {previewReservation.guestName}
                </CardTitle>
                <p className="text-xs text-slate-500">
                  Réf. {previewReservation.bookingId} • Du {previewReservation.checkIn} au {previewReservation.checkOut}
                </p>
              </div>
              <Button size="icon" variant="ghost" onClick={() => setPreviewReservation(null)} className="rounded-xl">
                <X className="w-4 h-4" />
              </Button>
            </CardHeader>
            <CardContent className="p-6 overflow-y-auto space-y-4 text-xs text-slate-700 leading-relaxed">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200 space-y-1">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Bailleur</p>
                  <p className="font-bold text-slate-900">{template.landlordName}</p>
                  <p>{template.propertyName} — {template.propertyAddress}</p>
                  <p>{template.landlordEmail}</p>
                </div>
                <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200 space-y-1">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Locataire</p>
                  <p className="font-bold text-slate-900">{previewReservation.guestName}</p>
                  <p>{previewReservation.guestEmail || 'Email non renseigné'}</p>
                  <p>{previewReservation.guestPhone || 'Téléphone non renseigné'}</p>
                </div>
              </div>

              <div className="bg-amber-50/70 p-3.5 rounded-xl border border-amber-200 grid grid-cols-2 gap-2 text-xs">
                <div><strong>Arrivée :</strong> {previewReservation.checkIn} ({template.checkInTime})</div>
                <div><strong>Départ :</strong> {previewReservation.checkOut} ({template.checkOutTime})</div>
                <div><strong>Voyageurs :</strong> {previewReservation.numberOfGuests} personne(s)</div>
                <div><strong>Montant :</strong> {isConcierge ? '•••• €' : formatEur(previewReservation.totalAmount || 0)}</div>
                <div><strong>Caution Swikly :</strong> {isConcierge ? '•••• €' : formatEur(previewReservation.depositAmount || 0)}</div>
                <div>
                  <strong>Statut :</strong>{' '}
                  {previewReservation.contractSigned ? 'Signé / Valide' : 'En attente de signature'}
                </div>
              </div>

              <div className="space-y-3">
                {template.clauses.map((clause) => (
                  <div key={clause.id} className="space-y-1">
                    <h4 className="font-bold text-slate-900">{clause.title}</h4>
                    <p className="text-slate-600">{clause.body}</p>
                  </div>
                ))}
              </div>
            </CardContent>
            <div className="p-4 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-2">
              <Button size="sm" variant="outline" onClick={() => setPreviewReservation(null)} className="rounded-xl text-xs">
                Fermer
              </Button>
              <Button
                size="sm"
                onClick={() => openPrintableContract(previewReservation, template, isConcierge)}
                className="bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-semibold"
              >
                <Printer className="w-3.5 h-3.5 mr-1.5" /> Imprimer / Enregistrer en PDF
              </Button>
            </div>
          </Card>
        </div>
      )}

      {/* Modal: Edit Contract Template */}
      {showTemplateModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <Card className="w-full max-w-2xl max-h-[90vh] flex flex-col bg-white rounded-2xl shadow-2xl overflow-hidden">
            <CardHeader className="py-4 px-6 border-b border-slate-200 flex flex-row items-center justify-between">
              <div>
                <CardTitle className="text-base font-bold text-slate-900">
                  Modèle de Contrat de Location Saisonnière
                </CardTitle>
                <p className="text-xs text-slate-500">
                  Personnalisez les informations bailleur et les clauses utilisées sur les contrats et PDF.
                </p>
              </div>
              <Button size="icon" variant="ghost" onClick={() => setShowTemplateModal(false)} className="rounded-xl">
                <X className="w-4 h-4" />
              </Button>
            </CardHeader>

            <CardContent className="p-6 overflow-y-auto space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-700">Nom du bailleur / Société</label>
                  <Input
                    value={draftTemplate.landlordName}
                    onChange={(e) => setDraftTemplate({ ...draftTemplate, landlordName: e.target.value })}
                    className="h-9 text-xs rounded-xl"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-700">E-mail de contact</label>
                  <Input
                    value={draftTemplate.landlordEmail}
                    onChange={(e) => setDraftTemplate({ ...draftTemplate, landlordEmail: e.target.value })}
                    className="h-9 text-xs rounded-xl"
                  />
                </div>
                <div className="space-y-1 sm:col-span-2">
                  <label className="text-xs font-semibold text-slate-700">Adresse du bien</label>
                  <Input
                    value={draftTemplate.propertyAddress}
                    onChange={(e) => setDraftTemplate({ ...draftTemplate, propertyAddress: e.target.value })}
                    className="h-9 text-xs rounded-xl"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-700">Heure d&apos;arrivée</label>
                  <Input
                    value={draftTemplate.checkInTime}
                    onChange={(e) => setDraftTemplate({ ...draftTemplate, checkInTime: e.target.value })}
                    className="h-9 text-xs rounded-xl"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-700">Heure de départ</label>
                  <Input
                    value={draftTemplate.checkOutTime}
                    onChange={(e) => setDraftTemplate({ ...draftTemplate, checkOutTime: e.target.value })}
                    className="h-9 text-xs rounded-xl"
                  />
                </div>
              </div>

              <div className="space-y-3 pt-2 border-t border-slate-100">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">Clauses du contrat</h4>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      setDraftTemplate({
                        ...draftTemplate,
                        clauses: [
                          ...draftTemplate.clauses,
                          {
                            id: `clause-${Date.now()}`,
                            title: `${draftTemplate.clauses.length + 1}. Nouvelle clause`,
                            body: '',
                          },
                        ],
                      })
                    }
                    className="h-7 text-xs rounded-lg"
                  >
                    <Plus className="w-3.5 h-3.5 mr-1" /> Ajouter une clause
                  </Button>
                </div>

                {draftTemplate.clauses.map((clause, index) => (
                  <div key={clause.id} className="p-3 bg-slate-50 rounded-xl border border-slate-200 space-y-2">
                    <div className="flex items-center gap-2">
                      <Input
                        value={clause.title}
                        onChange={(e) => {
                          const next = [...draftTemplate.clauses];
                          next[index] = { ...next[index], title: e.target.value };
                          setDraftTemplate({ ...draftTemplate, clauses: next });
                        }}
                        className="h-8 text-xs font-semibold rounded-lg bg-white"
                      />
                      <Button
                        size="icon"
                        variant="ghost"
                        onClick={() => {
                          const next = draftTemplate.clauses.filter((_, i) => i !== index);
                          setDraftTemplate({ ...draftTemplate, clauses: next });
                        }}
                        className="h-8 w-8 text-slate-400 hover:text-rose-600 rounded-lg flex-shrink-0"
                        aria-label="Supprimer la clause"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </Button>
                    </div>
                    <textarea
                      value={clause.body}
                      onChange={(e) => {
                        const next = [...draftTemplate.clauses];
                        next[index] = { ...next[index], body: e.target.value };
                        setDraftTemplate({ ...draftTemplate, clauses: next });
                      }}
                      rows={3}
                      className="w-full rounded-lg border border-slate-200 bg-white p-2.5 text-xs text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>
                ))}
              </div>
            </CardContent>

            <div className="p-4 border-t border-slate-200 bg-slate-50 flex items-center justify-between gap-2">
              <Button
                size="sm"
                variant="ghost"
                onClick={handleResetTemplate}
                className="text-slate-500 hover:text-slate-800 text-xs rounded-xl"
              >
                <RotateCcw className="w-3.5 h-3.5 mr-1" /> Réinitialiser par défaut
              </Button>
              <div className="flex items-center gap-2">
                <Button size="sm" variant="outline" onClick={() => setShowTemplateModal(false)} className="rounded-xl text-xs">
                  Annuler
                </Button>
                <Button
                  size="sm"
                  onClick={handleSaveTemplate}
                  className="bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-semibold"
                >
                  Enregistrer le modèle
                </Button>
              </div>
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}
