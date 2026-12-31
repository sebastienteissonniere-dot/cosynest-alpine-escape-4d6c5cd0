import { Beds24Reservation } from './beds24';

export interface ContractClause {
  id: string;
  title: string;
  body: string;
}

export interface ContractTemplate {
  landlordName: string;
  landlordAddress: string;
  landlordEmail: string;
  propertyName: string;
  propertyAddress: string;
  checkInTime: string;
  checkOutTime: string;
  clauses: ContractClause[];
}

const CONTRACT_TEMPLATE_KEY = 'cosynest_contract_template_v1';

export const DEFAULT_CONTRACT_TEMPLATE: ContractTemplate = {
  landlordName: 'CosyNest SARL',
  landlordAddress: 'Vars 2000 — Hautes-Alpes, France',
  landlordEmail: 'contact@chaletcosynest.fr',
  propertyName: 'Chalet CosyNest',
  propertyAddress: 'Vars 2000, 05560 Vars, Hautes-Alpes',
  checkInTime: '16h00',
  checkOutTime: '10h00',
  clauses: [
    {
      id: 'usage',
      title: '1. Usage du bien',
      body: "Le logement est destiné exclusivement à l'usage de villégiature privée. Le nombre maximal d'occupants indiqué sur la réservation doit être strictement respecté. Les fêtes et événements non autorisés sont strictement interdits.",
    },
    {
      id: 'wellness',
      title: '2. Sauna & Salle Fitness',
      body: "L'utilisation de l'espace bien-être (sauna et salle de sport) se fait sous la responsabilité des occupants. Les enfants doivent rester sous la surveillance constante d'un adulte.",
    },
    {
      id: 'rules',
      title: '3. Règlement intérieur',
      body: "Chalet strictement non-fumeur à l'intérieur. Les animaux ne sont admis qu'après accord écrit préalable du propriétaire. Le calme du voisinage doit être respecté après 22h00.",
    },
    {
      id: 'deposit',
      title: '4. Dépôt de garantie (Caution Swikly)',
      body: "Une empreinte bancaire sécurisée via Swikly (sans débit immédiat) est exigée avant l'entrée dans les lieux. Elle est libérée après l'état des lieux de sortie conforme.",
    },
  ],
};

export function getContractTemplate(): ContractTemplate {
  try {
    const raw = localStorage.getItem(CONTRACT_TEMPLATE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && Array.isArray(parsed.clauses)) {
        return { ...DEFAULT_CONTRACT_TEMPLATE, ...parsed };
      }
    }
  } catch (err) {
    console.warn('Impossible de lire le modèle de contrat local:', err);
  }
  return DEFAULT_CONTRACT_TEMPLATE;
}

export function saveContractTemplate(template: ContractTemplate): void {
  try {
    localStorage.setItem(CONTRACT_TEMPLATE_KEY, JSON.stringify(template));
  } catch (err) {
    console.error('Erreur sauvegarde modèle de contrat:', err);
  }
}

export function resetContractTemplate(): ContractTemplate {
  try {
    localStorage.removeItem(CONTRACT_TEMPLATE_KEY);
  } catch (err) {
    console.warn('Erreur réinitialisation modèle:', err);
  }
  return DEFAULT_CONTRACT_TEMPLATE;
}

export async function fetchContractTemplateFromServer(): Promise<ContractTemplate> {
  try {
    const res = await fetch('/api/contracts.php?action=get_template');
    if (res.ok) {
      const data = await res.json();
      if (data.status === 'success' && data.template && Array.isArray(data.template.clauses)) {
        const merged = { ...DEFAULT_CONTRACT_TEMPLATE, ...data.template };
        saveContractTemplate(merged);
        return merged;
      }
    }
  } catch (err) {
    console.warn('Fallback modèle de contrat local:', err);
  }
  return getContractTemplate();
}

function getBackofficeAuthHeaders(): Record<string, string> {
  try {
    const token = localStorage.getItem('cosynest_backoffice_token');
    if (token) {
      return {
        Authorization: `Bearer ${token}`,
        'X-Admin-Token': token,
      };
    }
  } catch {
    // ignore storage errors
  }
  return {};
}

export async function saveContractTemplateToServer(template: ContractTemplate): Promise<boolean> {
  saveContractTemplate(template);
  try {
    const res = await fetch('/api/contracts.php', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        ...getBackofficeAuthHeaders(),
      },
      body: JSON.stringify({ action: 'save_template', template }),
    });
    if (res.ok) {
      const data = await res.json();
      return data.status === 'success';
    }
  } catch (err) {
    console.warn('Sauvegarde serveur modèle de contrat échouée (local OK):', err);
  }
  return false;
}

export interface PmsWebhookConfig {
  webhookUrl: string;
  guestPortalPattern: string;
}

export async function fetchPmsWebhookConfig(): Promise<PmsWebhookConfig | null> {
  try {
    const res = await fetch('/api/contracts.php?action=webhook_config', {
      headers: {
        Accept: 'application/json',
        ...getBackofficeAuthHeaders(),
      },
    });
    if (res.ok) {
      const data = await res.json();
      if (data.status === 'success' && data.webhookUrl) {
        return {
          webhookUrl: data.webhookUrl,
          guestPortalPattern: data.guestPortalPattern || 'https://chaletcosynest.fr/guest/[BOOKID]',
        };
      }
    }
  } catch (err) {
    console.warn('Impossible de récupérer la config webhook PMS:', err);
  }
  return null;
}

export interface SignedContractResponse {
  signedAt: string;
  ipAddress?: string;
  archivedOnServer: boolean;
}

export async function submitSignedContract(params: {
  bookingId: string;
  guestName: string;
  signatureDataUrl: string;
}): Promise<SignedContractResponse> {
  const fallbackIso = new Date().toISOString();
  try {
    const res = await fetch('/api/contracts.php', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        action: 'sign_contract',
        bookingId: params.bookingId,
        guestName: params.guestName,
        signatureDataUrl: params.signatureDataUrl,
      }),
    });
    if (res.ok) {
      const data = await res.json();
      if (data.status === 'success') {
        return {
          signedAt: data.signedAt || fallbackIso,
          ipAddress: data.ipAddress,
          archivedOnServer: true,
        };
      }
    }
  } catch (err) {
    console.warn('Archivage serveur signature indisponible:', err);
  }
  return { signedAt: fallbackIso, archivedOnServer: false };
}

export function formatGuestFullAddress(reservation: Beds24Reservation): string {
  const parts = [
    reservation.guestAddress,
    [reservation.guestPostcode, reservation.guestCity].filter(Boolean).join(' '),
    reservation.guestCountry,
  ]
    .map((p) => (p || '').trim())
    .filter(Boolean);
  return parts.join(', ');
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function openPrintableContract(
  reservation: Beds24Reservation,
  template: ContractTemplate = getContractTemplate(),
  hideAmounts = false
): void {
  const win = window.open('', '_blank', 'width=900,height=950');
  if (!win) {
    alert("Veuillez autoriser l'ouverture des fenêtres pop-up pour imprimer ou enregistrer le contrat en PDF.");
    return;
  }

  const formattedTotal = hideAmounts
    ? 'Confidentiel'
    : new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' }).format(
        reservation.totalAmount || 0
      );

  const formattedDeposit = hideAmounts
    ? 'Confidentiel'
    : new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' }).format(
        reservation.depositAmount || 0
      );

  const signedDate = reservation.contractSignedAt
    ? new Date(reservation.contractSignedAt).toLocaleString('fr-FR')
    : null;

  const statusLabel = reservation.contractSigned
    ? reservation.requiresContract
      ? `Signé électroniquement (eIDAS)${signedDate ? ` le ${signedDate}` : ''}`
      : 'Couvert par les CGV de la plateforme OTA'
    : 'En attente de signature du locataire';

  const guestAddressLine = formatGuestFullAddress(reservation);
  const signatureImgHtml =
    reservation.contractSignatureData &&
    reservation.contractSignatureData.startsWith('data:image/png;base64,')
      ? `<div style="margin-top:12px;"><img src="${reservation.contractSignatureData}" alt="Signature électronique du locataire" style="max-height:90px;max-width:260px;border:1px solid #e2e8f0;border-radius:6px;background:#fff;padding:6px;" /></div>`
      : '';

  const clausesHtml = template.clauses
    .map(
      (c) => `
      <div class="clause">
        <h3>${escapeHtml(c.title)}</h3>
        <p>${escapeHtml(c.body)}</p>
      </div>
    `
    )
    .join('');

  win.document.write(`<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="UTF-8" />
  <title>Contrat de Location - ${escapeHtml(reservation.bookingId)} - ${escapeHtml(reservation.guestName)}</title>
  <style>
    * { box-sizing: border-box; }
    body { font-family: Georgia, 'Times New Roman', serif; color: #1e293b; background: #f8fafc; margin: 0; padding: 32px; line-height: 1.55; }
    .page { max-width: 780px; margin: 0 auto; background: #ffffff; padding: 48px; border-radius: 12px; border: 1px solid #e2e8f0; }
    .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #9B6B43; padding-bottom: 18px; margin-bottom: 24px; }
    .brand h1 { margin: 0; font-size: 26px; color: #0f172a; }
    .brand p { margin: 4px 0 0; font-size: 12px; color: #64748b; font-family: -apple-system, BlinkMacSystemFont, sans-serif; }
    .ref { text-align: right; font-family: -apple-system, BlinkMacSystemFont, sans-serif; font-size: 12px; color: #475569; }
    .ref strong { display: block; font-size: 14px; color: #0f172a; }
    .title { text-align: center; font-size: 18px; letter-spacing: 0.04em; text-transform: uppercase; color: #9B6B43; margin: 0 0 24px; }
    .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin-bottom: 24px; }
    .box { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 14px 16px; font-family: -apple-system, BlinkMacSystemFont, sans-serif; font-size: 12.5px; }
    .box h2 { margin: 0 0 8px; font-size: 11px; text-transform: uppercase; letter-spacing: 0.06em; color: #64748b; }
    .box p { margin: 3px 0; }
    .summary { background: #fefce8; border: 1px solid #fde68a; border-radius: 8px; padding: 14px 18px; margin-bottom: 24px; font-family: -apple-system, BlinkMacSystemFont, sans-serif; font-size: 13px; display: grid; grid-template-columns: repeat(2, 1fr); gap: 8px 20px; }
    .clause { margin-bottom: 14px; }
    .clause h3 { margin: 0 0 4px; font-size: 13.5px; color: #0f172a; }
    .clause p { margin: 0; font-size: 12.5px; color: #334155; }
    .signature-box { margin-top: 28px; padding: 18px; border: 1px solid #cbd5e1; border-radius: 8px; background: #f8fafc; font-family: -apple-system, BlinkMacSystemFont, sans-serif; font-size: 12.5px; display: flex; justify-content: space-between; align-items: center; }
    .badge-signed { display: inline-block; padding: 4px 10px; border-radius: 999px; font-size: 11px; font-weight: 700; background: #dcfce7; color: #166534; border: 1px solid #86efac; }
    .badge-pending { display: inline-block; padding: 4px 10px; border-radius: 999px; font-size: 11px; font-weight: 700; background: #fef3c7; color: #92400e; border: 1px solid #fcd34d; }
    .actions { text-align: center; margin-top: 24px; }
    .print-btn { background: #4f46e5; color: #fff; border: none; padding: 10px 22px; border-radius: 8px; font-size: 13px; font-weight: 600; cursor: pointer; font-family: -apple-system, BlinkMacSystemFont, sans-serif; }
    @media print {
      body { background: #fff; padding: 0; }
      .page { border: none; padding: 20px; box-shadow: none; }
      .actions { display: none; }
    }
  </style>
</head>
<body>
  <div class="page">
    <div class="header">
      <div class="brand">
        <h1>${escapeHtml(template.propertyName)}</h1>
        <p>${escapeHtml(template.propertyAddress)}</p>
      </div>
      <div class="ref">
        <strong>Réf. ${escapeHtml(reservation.bookingId)}</strong>
        Source : ${escapeHtml(reservation.source)}<br />
        Édité le ${new Date().toLocaleDateString('fr-FR')}
      </div>
    </div>

    <h2 class="title">Contrat de Location Saisonnière</h2>

    <div class="grid">
      <div class="box">
        <h2>Bailleur</h2>
        <p><strong>${escapeHtml(template.landlordName)}</strong></p>
        <p>${escapeHtml(template.landlordAddress)}</p>
        <p>${escapeHtml(template.landlordEmail)}</p>
      </div>
      <div class="box">
        <h2>Locataire Principal</h2>
        <p><strong>${escapeHtml(reservation.guestName)}</strong></p>
        <p>${escapeHtml(reservation.guestEmail || 'Non renseigné')}</p>
        <p>${escapeHtml(reservation.guestPhone || 'Non renseigné')}</p>
        ${guestAddressLine ? `<p>${escapeHtml(guestAddressLine)}</p>` : ''}
      </div>
    </div>

    <div class="summary">
      <div><strong>Arrivée :</strong> ${escapeHtml(reservation.checkIn)} à partir de ${escapeHtml(template.checkInTime)}</div>
      <div><strong>Départ :</strong> ${escapeHtml(reservation.checkOut)} avant ${escapeHtml(template.checkOutTime)}</div>
      <div><strong>Voyageurs :</strong> ${reservation.numberOfGuests} personne(s)</div>
      <div><strong>Montant du séjour :</strong> ${escapeHtml(formattedTotal)}</div>
      <div><strong>Caution Swikly :</strong> ${escapeHtml(formattedDeposit)}</div>
      <div><strong>Statut réservation :</strong> ${escapeHtml(reservation.status)}</div>
    </div>

    ${clausesHtml}

    <div class="signature-box">
      <div>
        <strong>Statut de signature :</strong><br />
        <span>${escapeHtml(statusLabel)}</span>
        ${reservation.contractSignerIp ? `<br /><span style="font-size:11px;color:#64748b;">Preuve IP : ${escapeHtml(reservation.contractSignerIp)}</span>` : ''}
        ${signatureImgHtml}
      </div>
      <span class="${reservation.contractSigned ? 'badge-signed' : 'badge-pending'}">
        ${reservation.contractSigned ? 'VALIDE' : 'EN ATTENTE'}
      </span>
    </div>

    <div class="actions">
      <button class="print-btn" onclick="window.print()">Imprimer / Enregistrer en PDF</button>
    </div>
  </div>
</body>
</html>`);
  win.document.close();
}
