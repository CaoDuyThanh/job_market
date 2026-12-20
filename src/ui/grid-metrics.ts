export function gridAxisPitch(templateTracks: string, autoTrack: string, gap: string): number {
  const firstTrack = Number.parseFloat(templateTracks.trim().split(/\s+/)[0] ?? '');
  const fallbackTrack = Number.parseFloat(autoTrack);
  const trackSize = Number.isFinite(firstTrack) && firstTrack > 0 ? firstTrack : fallbackTrack;
  const gapSize = Number.parseFloat(gap);
  return Math.max(1, (Number.isFinite(trackSize) && trackSize > 0 ? trackSize : 1) + (Number.isFinite(gapSize) && gapSize > 0 ? gapSize : 0));
}

export function gridStepsFromPointer(delta: number, pitch: number): number {
  return Math.round(delta / Math.max(1, pitch));
}
