import { ConfigService } from '@nestjs/config';
import * as crypto from 'crypto';

const ALGORITHM = 'aes-256-gcm';

function getEncryptionKey(config: ConfigService): Buffer {
  const key = config.get<string>('encryption.key');
  if (!key || !/^[0-9a-f]{64}$/i.test(key)) {
    throw new Error('ENCRYPTION_KEY must be configured as 64 hexadecimal characters');
  }
  return Buffer.from(key, 'hex');
}

export function encryptHeaders(
  headers: Record<string, string>,
  config: ConfigService,
): Record<string, string> {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv(ALGORITHM, getEncryptionKey(config), iv);
  const encrypted = Buffer.concat([
    cipher.update(JSON.stringify(headers), 'utf8'),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  return {
    __encrypted: `${iv.toString('base64')}:${tag.toString('base64')}:${encrypted.toString('base64')}`,
  };
}

export function decryptHeaders(
  stored: Record<string, string>,
  config: ConfigService,
): Record<string, string> {
  if (!stored?.__encrypted) return stored;

  const parts = stored.__encrypted.split(':');
  if (parts.length !== 3) throw new Error('Stored header data is invalid');
  const [ivB64, tagB64, encryptedB64] = parts;
  const decipher = crypto.createDecipheriv(
    ALGORITHM,
    getEncryptionKey(config),
    Buffer.from(ivB64, 'base64'),
  );
  decipher.setAuthTag(Buffer.from(tagB64, 'base64'));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(encryptedB64, 'base64')),
    decipher.final(),
  ]);
  return JSON.parse(decrypted.toString('utf8'));
}
