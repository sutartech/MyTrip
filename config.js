/* Optional: paste your deployed Google Apps Script /exec URL below.
   If left blank, the dashboard will ask the administrator to connect it. */
window.MYTRIP_CONFIG = {
  API_URL: "https://script.google.com/macros/s/AKfycbzDdCneuvynJBVG6rvUQ0Lmm7WgpCfz6Rhzp1gvQ-7zPmD92HL86qZERI1PsGn7-95X1w/exec",
  TESTING_FEEDBACK_URL: "https://script.google.com/macros/s/AKfycbyKSBKoFabAXXxmt8RV-P0nE-gsYfuqKa1A6ZLi9EWidqbQ1XTUyijJOrDzxcI3An9n/exec", // App Testing Manager deployed /exec URL (not the MyTrip backend)
  APP_NAME: "MyTrip",
  DEFAULT_CURRENCY: "INR"
};

// Load only for an invited tester. The main app and Quick Expense stay independent.
if (typeof document !== 'undefined' && typeof location !== 'undefined' && !/quick-expense/i.test(location.pathname)) {
  let dailyInvite = /^#st-test=[a-f0-9]{64}$/.test(location.hash);
  try { dailyInvite ||= !!sessionStorage.getItem('st.daily.mytrip'); } catch {}
  if (dailyInvite) {
    const daily = document.createElement('script');
    if (/^#st-test=[a-f0-9]{64}$/.test(location.hash)) {
      try {
        sessionStorage.setItem('st.daily.mytrip', location.hash.slice(9));
        history.replaceState(history.state, '', location.pathname + location.search);
      } catch {}
    }
    daily.dataset.app = 'mytrip';
    daily.dataset.endpoint = window.MYTRIP_CONFIG.TESTING_FEEDBACK_URL;
    daily.src = './SutarTech-Daily.js?v=1';
    const startDaily = () => setTimeout(() => document.head.append(daily), 0);
    if (document.readyState === 'complete') startDaily();
    else window.addEventListener('load', startDaily, { once: true });
  }
}
