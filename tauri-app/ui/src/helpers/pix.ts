function crc16(str: string): string {
  let crc = 0xFFFF;
  for (let c = 0; c < str.length; c++) {
    crc ^= str.charCodeAt(c) << 8;
    for (let i = 0; i < 8; i++) {
      if (crc & 0x8000) {
        crc = (crc << 1) ^ 0x1021;
      } else {
        crc = crc << 1;
      }
    }
  }
  let hex = (crc & 0xFFFF).toString(16).toUpperCase();
  return hex.padStart(4, "0");
}

function isValidCPF(cpf: string): boolean {
  if (cpf.length !== 11 || /^(\d)\1{10}$/.test(cpf)) return false;
  let sum = 0;
  for (let i = 0; i < 9; i++) {
    sum += parseInt(cpf.charAt(i), 10) * (10 - i);
  }
  let rev = 11 - (sum % 11);
  if (rev === 10 || rev === 11) rev = 0;
  if (rev !== parseInt(cpf.charAt(9), 10)) return false;
  
  sum = 0;
  for (let i = 0; i < 10; i++) {
    sum += parseInt(cpf.charAt(i), 10) * (11 - i);
  }
  rev = 11 - (sum % 11);
  if (rev === 10 || rev === 11) rev = 0;
  if (rev !== parseInt(cpf.charAt(10), 10)) return false;
  
  return true;
}

export function normalizePixKey(key: string): string {
  const trimmed = key.trim();

  // 1. Email key: typically contains '@' and has a domain.
  if (trimmed.includes("@")) {
    return trimmed;
  }

  // 2. Random key (Chave aleatória): usually a UUID (36 chars with 4 hyphens)
  // or a 32-char hex string (UUID without hyphens).
  const uuidRegex = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;
  const uuidNoHyphensRegex = /^[0-9a-fA-F]{32}$/;
  if (uuidRegex.test(trimmed) || uuidNoHyphensRegex.test(trimmed)) {
    return trimmed.toLowerCase();
  }

  // 3. Remove all non-digits to analyze numbers
  const digitsOnly = trimmed.replace(/\D/g, "");

  // 4. Check if it's a CPF (11 digits and is a valid CPF)
  if (digitsOnly.length === 11) {
    if (isValidCPF(digitsOnly)) {
      return digitsOnly;
    }
  }

  // 5. Check if it's a CNPJ (14 digits)
  if (digitsOnly.length === 14) {
    return digitsOnly;
  }

  // 6. Check if it's a phone number (telefone)
  if (trimmed.startsWith("+")) {
    const phoneDigits = trimmed.slice(1).replace(/\D/g, "");
    return `+${phoneDigits}`;
  }

  if (digitsOnly.length === 12 || digitsOnly.length === 13) {
    if (digitsOnly.startsWith("55")) {
      return `+${digitsOnly}`;
    }
  }

  if (digitsOnly.length === 10 || digitsOnly.length === 11) {
    return `+55${digitsOnly}`;
  }

  return digitsOnly || trimmed;
}

export function generatePixPayload(key: string, name: string, city: string, amount: number): string {
  const normKey = normalizePixKey(key);
  // Tag 00: Payload Format Indicator (01)
  let payload = "000201";
  
  // Tag 26: Merchant Account Info (Pix)
  // Sub-tag 00: GUI (br.gov.bcb.pix)
  let sub00 = "0014br.gov.bcb.pix";
  // Sub-tag 01: Pix Key
  let sub01 = `01${normKey.length.toString().padStart(2, "0")}${normKey}`;
  let merchantInfo = `${sub00}${sub01}`;
  payload += `26${merchantInfo.length.toString().padStart(2, "0")}${merchantInfo}`;
  
  // Tag 52: Merchant Category Code (0000)
  payload += "52040000";
  
  // Tag 53: Currency BRL (986)
  payload += "5303986";
  
  // Tag 54: Amount (e.g., "12.34")
  let amountStr = (amount / 100).toFixed(2);
  payload += `54${amountStr.length.toString().padStart(2, "0")}${amountStr}`;
  
  // Tag 58: Country Code (BR)
  payload += "5802BR";
  
  // Tag 59: Merchant Name
  let nameClean = name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().slice(0, 25);
  payload += `59${nameClean.length.toString().padStart(2, "0")}${nameClean}`;
  
  // Tag 60: Merchant City
  let cityClean = city.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().slice(0, 15);
  payload += `60${cityClean.length.toString().padStart(2, "0")}${cityClean}`;
  
  // Tag 62: Additional Data Field Template
  let sub05 = "0507FUSOPOS";
  payload += `62${sub05.length.toString().padStart(2, "0")}${sub05}`;
  
  // Tag 63: CRC16 Header (6304)
  payload += "6304";
  let checksum = crc16(payload);
  return payload + checksum;
}
