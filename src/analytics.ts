/** Initialize optional Google Analytics without sending the page query or fragment. */
export function initializeAnalytics(measurementId: string | undefined): void {
  if (!measurementId || !/^G-[A-Z0-9]+$/.test(measurementId)) return;

  const analyticsWindow = window as Window & { dataLayer?: unknown[]; gtag?: (...args: unknown[]) => void };
  analyticsWindow.dataLayer = analyticsWindow.dataLayer || [];
  analyticsWindow.gtag = function () { analyticsWindow.dataLayer!.push(arguments); };
  analyticsWindow.gtag('js', new Date());
  analyticsWindow.gtag('config', measurementId, {
    page_location: window.location.origin + window.location.pathname,
  });

  const script = document.createElement('script');
  script.async = true;
  script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(measurementId)}`;
  document.head.append(script);
}
