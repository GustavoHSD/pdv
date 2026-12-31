const VALID_GTIN_LENGTHS = new Set([8, 12, 13, 14]);

/** Validates GS1 GTIN-8, GTIN-12 (UPC-A), GTIN-13 (EAN-13), or GTIN-14 check digit. */
export function isValidGtin(code: string): boolean {
  if (!VALID_GTIN_LENGTHS.has(code.length) || !/^\d+$/.test(code)) {
    return false;
  }

  let sum = 0;
  for (let i = code.length - 2, pos = 0; i >= 0; i--, pos++) {
    sum += Number(code[i]) * (pos % 2 === 0 ? 3 : 1);
  }
  const expected = (10 - (sum % 10)) % 10;
  return expected === Number(code[code.length - 1]);
}
