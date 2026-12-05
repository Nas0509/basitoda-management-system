// Shared membership rules used by Admin, Member, and Officer interfaces.
(() => {
  const manilaCalendar = new Intl.DateTimeFormat('en', {
    timeZone: 'Asia/Manila', year: 'numeric', month: '2-digit', day: '2-digit'
  });

  const memberAccessMessages = Object.freeze({
    expired: 'Your BASITODA membership has expired. Please contact the BASITODA Admin to renew your membership before signing in.',
    unverified: 'We could not verify your membership validity. Please contact the BASITODA Admin for help signing in.'
  });

  function memberAccessIssue(memberDate, now = new Date()) {
    if (!memberDate) return 'unverified';
    const expiry = new Date(memberDate + 'T00:00:00Z');
    if (!Number.isFinite(expiry.getTime())) return 'unverified';
    expiry.setUTCFullYear(expiry.getUTCFullYear() + 1);

    const parts = Object.fromEntries(manilaCalendar.formatToParts(now).map(part => [part.type, part.value]));
    const today = [parts.year, parts.month, parts.day].join('-');
    return today > expiry.toISOString().slice(0, 10) ? 'expired' : null;
  }

  window.BASITODA_RULES = Object.freeze({
    annualActiveButawThreshold: 800,
    memberAccessIssue,
    memberAccessMessages
  });
})();