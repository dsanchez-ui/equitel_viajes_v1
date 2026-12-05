/**
 * #A141 — Documento de identidad de usuarios y pasajeros (pedido de Laura, 4-dic-2026).
 *
 * Quien no tiene cédula colombiana (un extranjero) se registra con su número de pasaporte, que puede tener
 * letras. Quien tiene cédula puede tener además su número de pasaporte guardado (opcional), que solo ve el
 * área de compras, como la fecha de nacimiento.
 *
 * ⚠️ Gemelo de `server/Code.gs`:
 *   normalizeDocId          ↔ _sanitizeCedula_
 *   docIdHasLetters         ↔ _docIdHasLetters_
 *   validatePassportNumber  ↔ _validatePassportNumber_
 *   validateOptionalPassport ↔ _validateOptionalPassport_
 * `tools/check-document-rules.cjs` compara los dos lados: cambiar uno sin el otro hace fallar `npm run verify`.
 */

export type DocType = 'CC' | 'PASAPORTE';

export const PASSPORT_MIN_LENGTH = 5;
export const PASSPORT_MAX_LENGTH = 20;

/**
 * El documento como se guarda y se compara: mayúsculas, solo letras y números, 30 como máximo.
 * Con una cédula da lo mismo que antes de #A141 («1.234.567» → «1234567»).
 */
export function normalizeDocId(raw: unknown): string {
  if (raw === null || raw === undefined) return '';
  return String(raw).toUpperCase().replace(/[^0-9A-Z]+/g, '').substring(0, 30);
}

/** Un documento con letras solo puede ser un pasaporte: ninguna cédula colombiana las tiene. */
export function docIdHasLetters(raw: unknown): boolean {
  return /[A-Z]/.test(normalizeDocId(raw));
}

/** Número de pasaporte OBLIGATORIO: entre 5 y 20 letras o números, con al menos un número. */
export function validatePassportNumber(raw: unknown): { ok: boolean; value: string; error?: string } {
  const original = String(raw === null || raw === undefined ? '' : raw).trim();
  const value = normalizeDocId(original);
  if (!value) return { ok: false, value: '', error: 'Escriba el número de pasaporte.' };
  if (value.length < PASSPORT_MIN_LENGTH || value.length > PASSPORT_MAX_LENGTH || !/[0-9]/.test(value)) {
    return {
      ok: false,
      value,
      error: '"' + original + '" no es un número de pasaporte válido. Escríbalo como aparece en el pasaporte: de 5 a 20 letras y números.',
    };
  }
  return { ok: true, value };
}

/** Número de pasaporte OPCIONAL: vacío es válido; si se escribe, las mismas reglas. */
export function validateOptionalPassport(raw: unknown): { ok: boolean; value: string; error?: string } {
  const original = String(raw === null || raw === undefined ? '' : raw).trim();
  if (!original) return { ok: true, value: '' };
  return validatePassportNumber(original);
}

/** Tipo de documento de un pasajero: el que trae la solicitud o, si tiene letras, pasaporte. */
export function passengerDocType(p: { idNumber?: string; idType?: string } | null | undefined): DocType {
  if (!p) return 'CC';
  return p.idType === 'PASAPORTE' || docIdHasLetters(p.idNumber) ? 'PASAPORTE' : 'CC';
}

/** Rótulo corto delante del número: «CC» o «Pasaporte». */
export function docTypeLabel(t: DocType | string | undefined): string {
  return t === 'PASAPORTE' ? 'Pasaporte' : 'CC';
}
