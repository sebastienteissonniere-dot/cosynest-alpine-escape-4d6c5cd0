import React, { useEffect, useRef, useState } from 'react';
import { Card, CardHeader, CardTitle, CardContent, CardFooter } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { FileText, CheckCircle2, ShieldCheck, Download, Edit3, Trash2, Loader2 } from 'lucide-react';
import { Beds24Reservation } from '@/lib/beds24';
import {
  ContractTemplate,
  getContractTemplate,
  fetchContractTemplateFromServer,
  openPrintableContract,
  submitSignedContract,
  formatGuestFullAddress,
} from '@/lib/contracts';

interface ContractSignerProps {
  reservation: Beds24Reservation;
  onSigned: (signedAt: string, signatureDataUrl?: string, ipAddress?: string) => void;
}

export const ContractSigner: React.FC<ContractSignerProps> = ({ reservation, onSigned }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [isDrawing, setIsDrawing] = useState(false);
  const [hasSignature, setHasSignature] = useState(false);
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [signed, setSigned] = useState(reservation.contractSigned);
  const [signedTimestamp, setSignedTimestamp] = useState<string | null>(reservation.contractSignedAt || null);
  const [signatureData, setSignatureData] = useState<string | undefined>(reservation.contractSignatureData);
  const [signerIp, setSignerIp] = useState<string | undefined>(reservation.contractSignerIp);
  const [template, setTemplate] = useState<ContractTemplate>(() => getContractTemplate());

  useEffect(() => {
    fetchContractTemplateFromServer().then(setTemplate);
  }, []);

  const guestFullAddress = formatGuestFullAddress(reservation);

  const startDrawing = (e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    setIsDrawing(true);
    const rect = canvas.getBoundingClientRect();
    const clientX = 'touches' in e ? e.touches[0].clientX : e.clientX;
    const clientY = 'touches' in e ? e.touches[0].clientY : e.clientY;

    ctx.beginPath();
    ctx.moveTo(clientX - rect.left, clientY - rect.top);
  };

  const draw = (e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>) => {
    if (!isDrawing) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const rect = canvas.getBoundingClientRect();
    const clientX = 'touches' in e ? e.touches[0].clientX : e.clientX;
    const clientY = 'touches' in e ? e.touches[0].clientY : e.clientY;

    ctx.strokeStyle = '#9B6B43'; // Warm alpine brown stroke
    ctx.lineWidth = 2.5;
    ctx.lineCap = 'round';
    ctx.lineTo(clientX - rect.left, clientY - rect.top);
    ctx.stroke();

    if (!hasSignature) setHasSignature(true);
  };

  const stopDrawing = () => {
    setIsDrawing(false);
  };

  const clearCanvas = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    setHasSignature(false);
  };

  const handleSign = async () => {
    if (!hasSignature || !acceptedTerms || submitting) return;
    setSubmitting(true);
    try {
      const dataUrl = canvasRef.current ? canvasRef.current.toDataURL('image/png') : '';
      const result = await submitSignedContract({
        bookingId: reservation.bookingId,
        guestName: reservation.guestName,
        signatureDataUrl: dataUrl,
      });

      setSigned(true);
      setSignedTimestamp(result.signedAt);
      if (dataUrl) setSignatureData(dataUrl);
      if (result.ipAddress) setSignerIp(result.ipAddress);
      onSigned(result.signedAt, dataUrl || undefined, result.ipAddress);
    } finally {
      setSubmitting(false);
    }
  };

  if (signed) {
    return (
      <Card className="bg-emerald-50/80 border-emerald-200 text-emerald-950 rounded-2xl shadow-sm">
        <CardHeader className="flex flex-row items-center gap-3 pb-2">
          <CheckCircle2 className="w-8 h-8 text-emerald-600 flex-shrink-0" />
          <div>
            <CardTitle className="text-base font-serif font-bold text-emerald-900">
              Contrat de Location Signé Électroniquement
            </CardTitle>
            <p className="text-xs text-emerald-700 font-medium">
              Horodaté le {signedTimestamp ? new Date(signedTimestamp).toLocaleString('fr-FR') : 'Récemment'}
            </p>
          </div>
        </CardHeader>
        <CardContent className="space-y-3 text-xs text-emerald-800 pt-1">
          <div className="p-3 bg-white/90 rounded-xl border border-emerald-200 space-y-1 text-xs shadow-xs">
            <p><span className="font-bold text-emerald-900">Locataire :</span> {reservation.guestName}</p>
            {guestFullAddress && (
              <p><span className="font-bold text-emerald-900">Adresse :</span> {guestFullAddress}</p>
            )}
            <p><span className="font-bold text-emerald-900">Période :</span> Du {reservation.checkIn} au {reservation.checkOut}</p>
            <p><span className="font-bold text-emerald-900">Montant total :</span> {reservation.totalAmount} €</p>
            <p><span className="font-bold text-emerald-900">Statut eIDAS :</span> Valide & Archivé</p>
            {signatureData && (
              <div className="pt-2">
                <img
                  src={signatureData}
                  alt="Votre signature électronique"
                  className="max-h-16 border border-emerald-100 rounded-lg bg-white p-1"
                />
              </div>
            )}
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() =>
              openPrintableContract(
                {
                  ...reservation,
                  contractSigned: true,
                  contractSignedAt: signedTimestamp || reservation.contractSignedAt,
                  contractSignatureData: signatureData || reservation.contractSignatureData,
                  contractSignerIp: signerIp || reservation.contractSignerIp,
                },
                template
              )
            }
            className="w-full border-emerald-300 bg-white text-emerald-800 hover:bg-emerald-100 font-semibold rounded-xl text-xs"
          >
            <Download className="w-4 h-4 mr-2 text-emerald-600" /> Télécharger mon contrat PDF
          </Button>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="bg-white border-amber-900/10 text-amber-950 rounded-2xl shadow-sm">
      <CardHeader className="pb-3 border-b border-amber-900/10">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <FileText className="w-5 h-5 text-[#9B6B43]" />
            <CardTitle className="text-base font-serif font-bold text-amber-950">Contrat de Location Saisonnière Directe</CardTitle>
          </div>
          <span className="text-[11px] font-bold font-serif text-amber-900 bg-amber-100/80 px-2.5 py-0.5 rounded-full border border-amber-300/60">
            Direct Booking
          </span>
        </div>
      </CardHeader>

      <CardContent className="space-y-4 pt-4">
        {/* Termes du contrat */}
        <div className="bg-amber-50/50 p-3.5 rounded-xl border border-amber-900/10 text-xs text-amber-900/80 max-h-48 overflow-y-auto space-y-2 leading-relaxed">
          <p className="font-bold text-[#9B6B43] font-serif">CONTRAT DE LOCATION DE VACANCES - {template.propertyName.toUpperCase()}</p>
          <p>
            Entre <strong>{template.landlordName}</strong> ({template.propertyAddress}) et le locataire principal <strong>{reservation.guestName}</strong> ({reservation.guestEmail}{guestFullAddress ? ` — ${guestFullAddress}` : ''}), pour le séjour du <strong>{reservation.checkIn}</strong> ({template.checkInTime}) au <strong>{reservation.checkOut}</strong> ({template.checkOutTime}) ({reservation.numberOfGuests} personnes).
          </p>
          {template.clauses.map((clause) => (
            <React.Fragment key={clause.id}>
              <p className="font-bold text-amber-950">{clause.title} :</p>
              <p>{clause.body}</p>
            </React.Fragment>
          ))}
        </div>

        {/* Case à cocher d'acceptation */}
        <div className="flex items-start space-x-3 pt-1">
          <Checkbox
            id="terms"
            checked={acceptedTerms}
            onCheckedChange={(checked) => setAcceptedTerms(!!checked)}
            className="mt-0.5 border-amber-900/30 data-[state=checked]:bg-[#9B6B43] data-[state=checked]:border-[#9B6B43]"
          />
          <label htmlFor="terms" className="text-xs text-amber-950 font-medium leading-snug cursor-pointer">
            J'ai lu et j'accepte les conditions du contrat de location ainsi que le règlement intérieur du Chalet CosyNest.
          </label>
        </div>

        {/* Pad de signature */}
        <div className="space-y-2">
          <div className="flex justify-between items-center text-xs text-amber-900/70 font-medium">
            <span className="flex items-center gap-1"><Edit3 className="w-3.5 h-3.5 text-[#9B6B43]" /> Signer dans l'encadré :</span>
            {hasSignature && (
              <button type="button" onClick={clearCanvas} className="text-rose-700 hover:text-rose-800 flex items-center gap-1 text-[11px] font-semibold">
                <Trash2 className="w-3 h-3" /> Effacer
              </button>
            )}
          </div>
          <div className="border border-amber-900/15 rounded-xl overflow-hidden bg-amber-50/30">
            <canvas
              ref={canvasRef}
              width={340}
              height={120}
              className="w-full h-28 touch-none cursor-crosshair"
              onMouseDown={startDrawing}
              onMouseMove={draw}
              onMouseUp={stopDrawing}
              onMouseLeave={stopDrawing}
              onTouchStart={startDrawing}
              onTouchMove={draw}
              onTouchEnd={stopDrawing}
            />
          </div>
        </div>
      </CardContent>

      <CardFooter className="pt-1 pb-4">
        <Button
          onClick={handleSign}
          disabled={!hasSignature || !acceptedTerms || submitting}
          className="w-full bg-[#9B6B43] hover:bg-[#855a38] text-white font-serif font-semibold text-xs py-3 rounded-xl shadow-md shadow-[#9B6B43]/20"
        >
          {submitting ? (
            <>
              <Loader2 className="w-4 h-4 mr-2 animate-spin" /> Enregistrement sécurisé...
            </>
          ) : (
            <>
              <ShieldCheck className="w-4 h-4 mr-2" /> Valider et Signer le Contrat
            </>
          )}
        </Button>
      </CardFooter>
    </Card>
  );
};
