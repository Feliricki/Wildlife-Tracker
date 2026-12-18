/** Where a piece of remotely loaded data is: not asked for yet, on its way, here, or failed. */
export type LoadState = 'idle' | 'loading' | 'loaded' | 'error';
