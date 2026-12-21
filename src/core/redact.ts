export type RedactionType = "EMAIL" | "PHONE" | "AADHAAR" | "UNCERTAIN_NUMBER";

// Patterns cover the supplied Indian identifiers. Keep longer, ambiguous digit
// runs local for manual inspection. Never return the matched values as metadata.
// Start only at the boundary of a potential address so a long unbroken
// string without an @ is scanned once.
const email = /(?<![\p{L}\p{N}._%+'-])[\p{L}\p{N}._%+'-]+@[\p{L}\p{N}.-]+\.[\p{L}]{2,}/gu;
const number = /(?<!\d)\+?\d(?:[\s().-]{0,3}\d){9,}(?!\d)/g;

export function redact(text: string) {
  const types = new Set<RedactionType>();
  function mask(type: RedactionType) {
    types.add(type);
    return "[" + type + "]";
  }

  const masked = text
    .replace(email, () => mask("EMAIL"))
    .replace(number, (value: string) => {
      const digits = value.replace(/\D/g, "");
      if (digits.length === 12) {
        // A grouped national ID can itself start with 91.
        const phone = /^\+91|^91[ .-]\d{5}[ .-]?\d{5}$/.test(value);
        return mask(phone ? "PHONE" : "AADHAAR");
      }
      if (digits.length === 10 || /^0\d{10}$/.test(digits)) return mask("PHONE");
      return mask("UNCERTAIN_NUMBER");
    });

  return { masked, types: [...types] };
}
