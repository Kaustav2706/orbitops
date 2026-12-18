import { StrKey } from '@stellar/stellar-sdk';
import { z } from 'zod';

export function isValidStellarPublicKey(address: string): boolean {
  return StrKey.isValidEd25519PublicKey(address.trim());
}

export const stellarPublicKeySchema = z.string().trim().refine(isValidStellarPublicKey, {
  message: 'Invalid Stellar Ed25519 public key (must start with G and pass StrKey checksum)',
});
