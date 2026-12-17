/* Optional: paste your deployed Google Apps Script /exec URL below.
   If left blank, the dashboard will ask the administrator to connect it. */
window.MYTRIP_CONFIG = {
  API_URL: "https://script.google.com/macros/s/AKfycbzDdCneuvynJBVG6rvUQ0Lmm7WgpCfz6Rhzp1gvQ-7zPmD92HL86qZERI1PsGn7-95X1w/exec",
  TESTING_FEEDBACK_URL: "https://script.google.com/macros/s/AKfycbyKSBKoFabAXXxmt8RV-P0nE-gsYfuqKa1A6ZLi9EWidqbQ1XTUyijJOrDzxcI3An9n/exec", // App Testing Manager deployed /exec URL (not the MyTrip backend)
  APP_NAME: "MyTrip",
  DEFAULT_CURRENCY: "INR"
};

// Shared testing settings. Tracking starts only after a tester connects and agrees.
if (typeof document !== 'undefined' && !/quick-expense/i.test(location.pathname)) {
  const startTesting = () => {
    const script = document.createElement('script');
    script.dataset.app = 'mytrip';
    script.dataset.endpoint = window.MYTRIP_CONFIG.TESTING_FEEDBACK_URL;
    script.src = './SutarTech-Usage.js?v=2';
    document.head.append(script);
  };
  if (document.readyState === 'complete') startTesting();
  else window.addEventListener('load', startTesting, {once: true});
}
