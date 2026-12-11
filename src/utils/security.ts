import { STORAGE_KEY } from './storage';

const MANAGER_PIN_HASH_KEY = `${STORAGE_KEY}_manager_pin_hash`;
const PBKDF2_PREFIX = 'pbkdf2$';
const PBKDF2_ITERATIONS = 100_000;

const bytesToHex = (bytes: Uint8Array): string =>
  Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');

const hexToBytes = (hex: string): Uint8Array => {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
};

export const sha256Hex = async (text: string): Promise<string> => {
  const data = new TextEncoder().encode(text);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  return bytesToHex(new Uint8Array(hashBuffer));
};

const pbkdf2Hex = async (secret: string, saltBytes: Uint8Array): Promise<string> => {
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const derived = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: saltBytes as BufferSource,
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  );
  return bytesToHex(new Uint8Array(derived));
};

// Hash legacy para acceso local offline de respaldo (recomendado: Firebase Auth Email/Contraseña)
const EXPECTED_LOCAL_HASH =
  '9c333c87423f9a647f079634346c6bb95604f6d0d66676b8b893aac46aa82b5a';

// Hash inicial del PIN de Encargado (cambiar desde Ajustes/Backup al primer acceso)
const DEFAULT_PIN_HASH =
  '46635b56d3c7f0b7bb26adae2a1692debbfd145d4a0986a9137fe91e73e70360';

export const hasCustomManagerPin = (): boolean => {
  try {
    return Boolean(localStorage.getItem(MANAGER_PIN_HASH_KEY));
  } catch {
    return false;
  }
};

export const verifyLocalAccessPassword = async (input: string): Promise<boolean> => {
  const normalized = input.trim().toLowerCase();
  const digest = await sha256Hex(normalized);
  return digest === EXPECTED_LOCAL_HASH;
};

export const verifyManagerPin = async (pin: string): Promise<boolean> => {
  const clean = pin.trim();
  if (!/^\d{4}$/.test(clean)) return false;

  let savedHash: string | null = null;
  try {
    savedHash = localStorage.getItem(MANAGER_PIN_HASH_KEY);
  } catch {
    savedHash = null;
  }

  if (savedHash && savedHash.startsWith(PBKDF2_PREFIX)) {
    const parts = savedHash.split('$');
    if (parts.length !== 3) return false;
    const [, saltHex, expectedHex] = parts;
    const derived = await pbkdf2Hex(clean, hexToBytes(saltHex));
    return derived === expectedHex;
  }

  const digest = await sha256Hex(clean);
  return digest === (savedHash || DEFAULT_PIN_HASH);
};

export const isValidPersonalPin = (pin: string): boolean =>
  /^\d{4,6}$/.test(pin.trim());

export const hashPinPbkdf2 = async (pin: string): Promise<string | null> => {
  const clean = pin.trim();
  if (!isValidPersonalPin(clean)) return null;
  try {
    const salt = new Uint8Array(16);
    crypto.getRandomValues(salt);
    const derived = await pbkdf2Hex(clean, salt);
    return `${PBKDF2_PREFIX}${bytesToHex(salt)}$${derived}`;
  } catch {
    try {
      return await sha256Hex(clean);
    } catch {
      return null;
    }
  }
};

export const verifyPinAgainstHash = async (
  pin: string,
  savedHash: string
): Promise<boolean> => {
  const clean = pin.trim();
  if (!isValidPersonalPin(clean) || !savedHash) return false;

  if (savedHash.startsWith(PBKDF2_PREFIX)) {
    const parts = savedHash.split('$');
    if (parts.length !== 3) return false;
    const [, saltHex, expectedHex] = parts;
    const derived = await pbkdf2Hex(clean, hexToBytes(saltHex));
    return derived === expectedHex;
  }

  const digest = await sha256Hex(clean);
  return digest === savedHash;
};

export const updateManagerPin = async (newPin: string): Promise<boolean> => {
  const clean = newPin.trim();
  if (!/^\d{4}$/.test(clean)) return false;
  const hashed = await hashPinPbkdf2(clean);
  if (!hashed) return false;
  try {
    localStorage.setItem(MANAGER_PIN_HASH_KEY, hashed);
    return true;
  } catch {
    return false;
  }
};
