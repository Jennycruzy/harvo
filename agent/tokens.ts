/** Token-2022 extensions that do not change how a transfer or swap behaves. */
const HARMLESS_EXTENSIONS = new Set([
  "metadataPointer",
  "tokenMetadata",
  "mintCloseAuthority",
  "groupPointer",
  "groupMemberPointer",
  "tokenGroup",
  "tokenGroupMember",
]);

/** Extensions that make a round trip unsafe or unworkable (seen failing on mainnet or by design). */
export function unsupportedExtensions(extensions: string[]): string[] {
  return extensions.filter((e) => !HARMLESS_EXTENSIONS.has(e));
}

export const token2022Supported = (extensions: string[]): boolean => unsupportedExtensions(extensions).length === 0;
