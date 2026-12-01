(() => {
  const config = window.BASITODA_CONFIG || {};
  const form = document.querySelector('#registrationForm');
  const panels = Array.from(document.querySelectorAll('[data-step-panel]'));
  const indicators = Array.from(document.querySelectorAll('[data-go-step]'));
  const message = document.querySelector('#registrationMessage');
  const previous = document.querySelector('#previousStep');
  const next = document.querySelector('#nextStep');
  const submit = document.querySelector('#submitApplication');
  const count = document.querySelector('#stepCount');
  const success = document.querySelector('#applicationSuccess');
  const stepNames = ['Personal information','Address and contact','Operator / vehicle information','License and account'];
  let current = 0;
  if ('serviceWorker' in navigator) window.addEventListener('load', () => navigator.serviceWorker.register('./service-worker.js').catch(() => {}));

  function showStep(index, shouldScroll = true) {
    current = index;
    panels.forEach((panel, i) => panel.classList.toggle('hidden', i !== current));
    indicators.forEach((item, i) => {
      item.classList.toggle('current', i === current);
      item.classList.toggle('complete', i < current);
      if (i === current) item.setAttribute('aria-current','step'); else item.removeAttribute('aria-current');
      item.disabled = i >= current;
    });
    count.textContent = 'Step ' + (current + 1) + ' of ' + panels.length + ' · ' + stepNames[current];
    previous.classList.toggle('hidden', current === 0);
    next.classList.toggle('hidden', current === panels.length - 1);
    submit.classList.toggle('hidden', current !== panels.length - 1);
    message.textContent = '';
    if (shouldScroll) document.querySelector('.registration-card').scrollIntoView({ behavior:'smooth', block:'start' });
  }

  function validateCurrentStep() {
    const required = Array.from(panels[current].querySelectorAll('[required]'));
    const invalid = required.find(field => !field.checkValidity());
    if (invalid) { invalid.reportValidity(); return false; }
    return true;
  }

  next.addEventListener('click', () => { if (validateCurrentStep()) showStep(Math.min(current + 1, panels.length - 1)); });
  previous.addEventListener('click', () => showStep(Math.max(current - 1, 0)));
  indicators.forEach((item, i) => item.addEventListener('click', () => { if (i < current) showStep(i); }));

  function buildApplication() {
    const names = 'applicant_type last_name first_name middle_name member_id area age birth_date birth_place precinct_number civil_status weight height dialect education_attainment spouse_name spouse_age siblings_children current_address provincial_address contact_number employment_office employment_position monthly_income sidecar_number motorcycle_type model_year motor_serial_number chassis_number certificate_registration_number plate_number official_receipt_number last_registration_date license_type license_number restriction_code license_issued_renewed license_expiration_date'.split(' ');
    const data = {};
    names.forEach(name => { const field = form.elements.namedItem(name); data[name] = field ? field.value.trim() : ''; });
    data.privacy_consent = form.elements.namedItem('privacy_consent').checked;
    return data;
  }

  form.addEventListener('submit', async event => {
    event.preventDefault();
    message.textContent = '';
    if (!validateCurrentStep()) return;
    const password = form.elements.password.value;
    if (password.length < 8) { message.textContent = 'Use a password with at least 8 characters.'; form.elements.password.focus(); return; }
    if (!window.supabase || !config.supabaseUrl || config.supabaseUrl.includes('YOUR_PROJECT_REF') || !config.supabaseAnonKey || config.supabaseAnonKey.includes('YOUR_SUPABASE_')) { message.textContent = 'Supabase is not configured. Check src/supabase-config.js.'; return; }
    submit.disabled = true; submit.textContent = 'Submitting…';
    try {
      const application = buildApplication();
      const fullName = [application.first_name, application.middle_name, application.last_name].filter(Boolean).join(' ');
      const client = window.supabase.createClient(config.supabaseUrl, config.supabaseAnonKey);
      const result = await client.auth.signUp({
        email: form.elements.email.value.trim(),
        password: password,
        options: { data: { full_name: fullName, requested_member_id: application.member_id, registration: application } }
      });
      if (result.error) throw result.error;
      if (result.data.session) await client.auth.signOut();
      form.classList.add('hidden');
      document.querySelector('.stepper').classList.add('hidden');
      count.classList.add('hidden');
      message.classList.add('hidden');
      document.querySelector('.application-heading').classList.add('hidden');
      success.classList.remove('hidden');
      document.querySelector('.registration-intro').classList.add('hidden');
    } catch (error) {
      message.textContent = error.message || 'Could not submit the application. Check your connection and try again.';
      submit.disabled = false; submit.innerHTML = 'Submit application <span aria-hidden="true">→</span>';
    }
  });

  showStep(0, false);
})();
