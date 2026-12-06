(() => {
  if (location.origin !== 'https://ghostinthemodels.com' ||
      navigator.globalPrivacyControl === true ||
      navigator.doNotTrack === '1' ||
      navigator.webdriver) return;

  const collector = new URL('https://ghostinthemodels.goatcounter.com/count');
  collector.searchParams.set('p', location.pathname);
  fetch(collector, {
    mode: 'no-cors',
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    keepalive: true
  }).catch(() => {});
})();
