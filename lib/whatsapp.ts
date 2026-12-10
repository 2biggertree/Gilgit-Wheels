/** wa.me link with a pre-filled message. Phone in E.164 (+92…). */
export function whatsappLink(phone: string, message: string) {
  return `https://wa.me/${phone.replace(/\D/g, "")}?text=${encodeURIComponent(message)}`;
}

export function telLink(phone: string) {
  return `tel:${phone.startsWith("+") ? phone : `+${phone}`}`;
}
