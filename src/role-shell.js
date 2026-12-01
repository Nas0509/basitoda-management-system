(() => {
  let confirmDialog;
  function getConfirmDialog() {
    if (confirmDialog) return confirmDialog;
    confirmDialog = document.createElement('dialog');
    confirmDialog.className = 'role-confirm-dialog';
    confirmDialog.setAttribute('aria-labelledby', 'roleConfirmTitle');
    confirmDialog.innerHTML = '<div class="role-confirm-icon" aria-hidden="true">?</div><h2 id="roleConfirmTitle">Are you sure?</h2><p id="roleConfirmMessage"></p><div class="role-confirm-actions"><button type="button" class="secondary-action" data-confirm-cancel>Cancel</button><button type="button" class="primary-action" data-confirm-accept>Continue</button></div>';
    document.body.append(confirmDialog);
    return confirmDialog;
  }
  window.confirmRoleAction = ({ title = 'Are you sure?', message = 'Do you want to continue?', confirmLabel = 'Continue', danger = false } = {}) => {
    const dialog = getConfirmDialog();
    dialog.querySelector('#roleConfirmTitle').textContent = title;
    dialog.querySelector('#roleConfirmMessage').textContent = message;
    const accept = dialog.querySelector('[data-confirm-accept]');
    accept.textContent = confirmLabel;
    accept.classList.toggle('danger', danger);
    return new Promise(resolve => {
      let answered = false;
      const finish = value => { if (answered) return; answered = true; dialog.close(); resolve(value); };
      dialog.querySelector('[data-confirm-cancel]').onclick = () => finish(false);
      accept.onclick = () => finish(true);
      dialog.oncancel = event => { event.preventDefault(); finish(false); };
      dialog.showModal();
    });
  };
  window.showRoleNotice = (message, type = 'success') => {
    let region = document.querySelector('#roleNoticeRegion');
    if (!region) { region = document.createElement('div'); region.id = 'roleNoticeRegion'; region.className = 'role-notice-region'; region.setAttribute('aria-live', 'polite'); region.setAttribute('aria-atomic', 'true'); document.body.append(region); }
    const notice = document.createElement('div'); notice.className = 'role-notice ' + type; notice.textContent = message; region.append(notice);
    requestAnimationFrame(() => notice.classList.add('visible'));
    window.setTimeout(() => { notice.classList.remove('visible'); window.setTimeout(() => notice.remove(), 220); }, 4800);
  };

  window.initRoleShell = ({ client, email = '', name = 'Account', caption = 'Account' }) => {
    window.BASITODA_CLIENT = client;
    const profileEmail = document.querySelector('#roleProfileEmail');
    if (!profileEmail) return;
    const profileName = document.querySelector('#roleProfileName');
    const avatar = document.querySelector('#roleAvatar');
    profileEmail.textContent = email || 'Signed-in account';
    profileName.textContent = name;
    document.querySelector('#roleProfileMenu small').textContent = caption;
    avatar.textContent = name.split(/\s+/).map(part => part[0]).join('').slice(0, 2).toUpperCase();
    const dateLabel = document.querySelector('#roleHeaderToday');
    if (dateLabel) dateLabel.textContent = new Intl.DateTimeFormat('en-PH', { timeZone: 'Asia/Manila', month: 'short', day: 'numeric', year: 'numeric' }).format(new Date());

    const sidebar = document.querySelector('.role-sidebar');
    const navPanel = document.querySelector('#roleSidebarContent');
    const menuToggle = document.querySelector('#roleMobileToggle');
    const profileMenu = document.querySelector('#roleProfileMenu');
    const profileToggle = document.querySelector('#roleProfileToggle');
    const popover = document.querySelector('#roleProfilePopover');
    if (profileMenu.dataset.initialized === 'true') return;
    profileMenu.dataset.initialized = 'true';
    const mobile = window.matchMedia('(max-width: 600px)');
    const setNavigation = open => {
      navPanel.hidden = mobile.matches && !open;
      menuToggle.setAttribute('aria-expanded', String(mobile.matches && open));
      menuToggle.setAttribute('aria-label', open ? 'Close navigation menu' : 'Open navigation menu');
      if (!open) { profileToggle.setAttribute('aria-expanded', 'false'); popover.hidden = true; }
    };
    setNavigation(false);
    menuToggle.addEventListener('click', () => setNavigation(navPanel.hidden));
    mobile.addEventListener('change', () => setNavigation(!mobile.matches));
    document.querySelectorAll('.role-sidebar-nav a').forEach(link => {
      if (new URL(link.href).pathname === location.pathname) link.setAttribute('aria-current', 'page');
      link.addEventListener('click', () => setNavigation(false));
    });
    document.querySelectorAll('[data-role-view]').forEach(button => button.addEventListener('click', () => {
      const view = button.dataset.roleView;
      document.querySelectorAll('[data-role-panel]').forEach(panel => {
        const active = panel.dataset.rolePanel === view;
        panel.hidden = !active;
        panel.classList.toggle('hidden', !active);
        panel.classList.toggle('active', active);
      });
      document.querySelectorAll('.role-sidebar-nav [data-role-view]').forEach(item => {
        if (item.dataset.roleView === view) item.setAttribute('aria-current', 'page');
        else item.removeAttribute('aria-current');
      });
      setNavigation(false);
      window.dispatchEvent(new CustomEvent('roleviewchange', { detail: view }));
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }));
    const initialView = location.hash.slice(1);
    const initialButton = document.querySelector(`[data-role-view="${initialView}"]`);
    if (initialButton && initialView) initialButton.click();
    profileToggle.addEventListener('click', () => {
      const open = profileToggle.getAttribute('aria-expanded') !== 'true';
      profileToggle.setAttribute('aria-expanded', String(open));
      popover.hidden = !open;
    });
    document.addEventListener('click', event => {
      if (!profileMenu.contains(event.target)) { profileToggle.setAttribute('aria-expanded', 'false'); popover.hidden = true; }
      if (mobile.matches && !sidebar.contains(event.target)) setNavigation(false);
    });
    document.addEventListener('keydown', event => {
      if (event.key !== 'Escape') return;
      profileToggle.setAttribute('aria-expanded', 'false'); popover.hidden = true;
      if (mobile.matches && !navPanel.hidden) { setNavigation(false); menuToggle.focus(); }
    });
    document.querySelector('#roleLogout').addEventListener('click', async () => {
      const confirmed = await window.confirmRoleAction({ title: 'Sign out?', message: 'Are you sure you want to sign out of your BASITODA account?', confirmLabel: 'Sign out', danger: true });
      if (!confirmed) return;
      await window.BASITODA_CLIENT.auth.signOut();
      location.replace('./index.html');
    });
  };
})();
