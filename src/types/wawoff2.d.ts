/** wawoff2 ships no types: the one call the build makes, a WOFF2 file unpacked to the font inside it. */
declare module 'wawoff2' {
  export function decompress(woff2: Uint8Array): Promise<Uint8Array>;
}
