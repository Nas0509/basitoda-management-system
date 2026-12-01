(() => {
  const targets = new Set(['registrationForm', 'memberForm', 'memberChangeRequestForm']);

  function isTargetField(field) {
    if (!field.form || !targets.has(field.form.id)) return false;
    if (field.form.id === 'registrationForm' && !field.closest('.application-grid')) return false;
    return field instanceof HTMLTextAreaElement ||
      (field instanceof HTMLInputElement && ['text', 'tel'].includes(field.type));
  }

  function uppercase(field) {
    if (!isTargetField(field)) return;
    const start = field.selectionStart;
    const end = field.selectionEnd;
    const value = field.value.toUpperCase();
    if (field.value === value) return;
    field.value = value;
    if (start !== null && end !== null) field.setSelectionRange(start, end);
  }

  document.addEventListener('input', event => uppercase(event.target));
  document.addEventListener('submit', event => {
    if (!targets.has(event.target.id)) return;
    event.target.querySelectorAll('input[type="text"], input[type="tel"], textarea').forEach(uppercase);
  }, true);
})();
