/** Divide um arquivo em duas metades do mesmo tipo; null quando não dá para dividir. */
export interface DocumentSplitter {
  split(
    bytes: Uint8Array,
    filename: string,
  ): Promise<[Uint8Array, Uint8Array] | null>;
}
