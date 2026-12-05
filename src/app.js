(() => {
  const form = document.querySelector('#loginForm');
  const message = document.querySelector('#message');
  const button = document.querySelector('#signInButton');
  const password = document.querySelector('#password');
  const forgotButton = document.querySelector('#forgotPassword');
  const config = window.BASITODA_CONFIG || {};
  const rules = window.BASITODA_RULES;
  const membershipIssue = new URLSearchParams(window.location.search).get('membership');
  if (Object.hasOwn(rules.memberAccessMessages, membershipIssue)) {
    message.textContent = rules.memberAccessMessages[membershipIssue];
  }
  document.querySelector('#year').textContent = new Date().getFullYear();
  if ('serviceWorker' in navigator) window.addEventListener('load', () => navigator.serviceWorker.register('./service-worker.js').catch(() => {}));

  const installButton = document.querySelector('#installBASITODA');
  const installHelp = document.querySelector('#installHelp');
  let installPrompt;
  let installed = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  const openedFromFile = window.location.protocol === 'file:';
  const liveInstallLink = document.querySelector('#installBASITODALive');
  installButton.hidden = installed || openedFromFile;
  liveInstallLink.hidden = !openedFromFile;

  function showInstallHelp() {
    if (!installHelp.open) installHelp.showModal();
  }

  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault();
    if (!installed) {
      installPrompt = event;
      installButton.textContent = 'Install BASITODA';
    }
  });

  installButton.addEventListener('click', async () => {
    if (!installPrompt) {
      showInstallHelp();
      return;
    }

    installButton.textContent = 'Installation help';
    const prompt = installPrompt;
    installPrompt = null;
    try {
      const result = (await prompt.prompt()) || (await prompt.userChoice);
      if (!installed && result?.outcome !== 'accepted') showInstallHelp();
    } catch {
      if (!installed) showInstallHelp();
    }
  });

  window.addEventListener('appinstalled', () => {
    installed = true;
    installPrompt = null;
    installButton.hidden = true;
    if (installHelp.open) installHelp.close();
  });

  function makeClient() {
    if (!window.supabase || !config.supabaseUrl || config.supabaseUrl.includes('YOUR_PROJECT_REF') || !config.supabaseAnonKey || config.supabaseAnonKey.includes('YOUR_SUPABASE_')) throw new Error('Supabase is not connected. Check src/supabase-config.js.');
    return window.supabase.createClient(config.supabaseUrl, config.supabaseAnonKey);
  }

  document.querySelector('#togglePassword').addEventListener('click', event => {
    const visible = password.type === 'text';
    password.type = visible ? 'password' : 'text';
    event.currentTarget.textContent = visible ? 'Show' : 'Hide';
    event.currentTarget.setAttribute('aria-label', visible ? 'Show password' : 'Hide password');
  });

  forgotButton.addEventListener('click', async () => {
    message.className = 'message';
    const email = form.elements.email.value.trim();
    if (!email) { message.textContent = 'Enter your email address first.'; form.elements.email.focus(); return; }
    forgotButton.disabled = true;
    try {
      const client = makeClient();
      const currentDirectory = window.location.origin + window.location.pathname.replace(/[^/]*$/, '');
      const redirectBase = String(config.siteUrl || currentDirectory).replace(/\/+$/, '');
      const redirectTo = `${redirectBase}/reset-password.html`;
      const result = await client.auth.resetPasswordForEmail(email, { redirectTo });
      message.className = result.error ? 'message' : 'message success';
      message.textContent = result.error ? result.error.message : 'If this email has an account, a password reset link will be sent. Check your inbox.';
    } catch (error) {
      message.textContent = error.message || 'Could not reach Supabase. Check the connection.';
    } finally { forgotButton.disabled = false; }
  });

  form.addEventListener('submit', async event => {
    event.preventDefault();
    message.className = 'message'; message.textContent = '';
    const email = form.elements.email.value.trim();
    if (!email || !password.value) { message.textContent = 'Enter your email address and password.'; return; }
    button.disabled = true; button.textContent = 'Signing in…';
    try {
      const client = makeClient();
      const auth = await client.auth.signInWithPassword({ email: email, password: password.value });
      if (auth.error) throw auth.error;
      const result = await client.from('profiles').select('role,account_status').eq('user_id', auth.data.user.id).maybeSingle();
      if (result.error) throw result.error;
      const profile = result.data;
      if (!profile || !['admin','task_force','member'].includes(profile.role)) { await client.auth.signOut(); throw new Error('Your BASITODA account role is missing. Contact the system administrator.'); }
      if (profile.account_status !== 'approved') {
        await client.auth.signOut();
        message.textContent = profile.account_status === 'pending' ? 'Your registration is waiting for Admin approval.' : 'This account is not approved for access. Contact the Admin.';
        return;
      }
      if (profile.role === 'member') {
        const member = await client.from('members').select('member_date').eq('auth_user_id', auth.data.user.id).maybeSingle();
        const issue = member.error ? 'unverified' : rules.memberAccessIssue(member.data?.member_date);
        if (issue) {
          await client.auth.signOut();
          message.textContent = rules.memberAccessMessages[issue];
          return;
        }
      }
      window.location.assign('./dashboard.html');
    } catch (error) {
      message.textContent = error.message === 'Invalid login credentials' ? 'The email or password is incorrect.' : (error.message || 'Unable to sign in. Check your connection.');
    } finally { button.disabled = false; button.innerHTML = 'Sign in <span aria-hidden="true">→</span>'; }
  });
})();
