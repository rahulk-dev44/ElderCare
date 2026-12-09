const API_VERSION = process.env.WHATSAPP_API_VERSION || 'v23.0';

function isConfigured() {
  return Boolean(process.env.WHATSAPP_ACCESS_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID && process.env.WHATSAPP_TEMPLATE_NAME);
}

function clean(value, fallback = 'Not provided') {
  const text = String(value ?? '').trim();
  return text || fallback;
}

function formatScheduledAt(value) {
  const text = String(value || '').replace('T', ' ');
  return text.length >= 16 ? text.slice(0, 16) : clean(text);
}

function templatePayload(alert) {
  const baseUrl = (process.env.APP_BASE_URL || 'http://localhost:5173').replace(/\/$/, '');
  return {
    messaging_product: 'whatsapp',
    recipient_type: 'individual',
    to: alert.recipient_number,
    type: 'template',
    template: {
      name: process.env.WHATSAPP_TEMPLATE_NAME,
      language: { code: process.env.WHATSAPP_TEMPLATE_LANGUAGE || 'en' },
      components: [{
        type: 'body',
        parameters: [
          { type: 'text', text: clean(alert.caregiver_name) },
          { type: 'text', text: clean(alert.resident_name) },
          { type: 'text', text: `${clean(alert.medicine_name)} · ${clean(alert.dosage)} · ${alert.quantity_per_dose || 1} ${clean(alert.unit, 'unit')}` },
          { type: 'text', text: formatScheduledAt(alert.scheduled_at) },
          { type: 'text', text: `Instructions: ${clean(alert.instructions)}; Allergies: ${clean(alert.allergies)}; Care details: ${clean(alert.resident_details)}` },
          { type: 'text', text: `${baseUrl}/caregiver/today` },
        ],
      }],
    },
  };
}

async function sendMedicationAlert(alert) {
  if (!isConfigured()) throw new Error('WhatsApp is not configured');
  const response = await fetch(`https://graph.facebook.com/${API_VERSION}/${process.env.WHATSAPP_PHONE_NUMBER_ID}/messages`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${process.env.WHATSAPP_ACCESS_TOKEN}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(templatePayload(alert)),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = data.error?.message || `WhatsApp API returned ${response.status}`;
    throw new Error(message.slice(0, 500));
  }
  return data.messages?.[0]?.id || null;
}

module.exports = { isConfigured, sendMedicationAlert, templatePayload };
