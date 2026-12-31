// Height of the anchor ad showing at the bottom of the screen, 0 without one.
// Set by plugins/ad-anchor.client.ts; the editor keeps its windows clear of it.
export const useAdBottom = () => useState('ad_bottom', () => 0)
