(() => {
  const config = window.BASITODA_CONFIG || {};
  const ACTIVE_MEMBER_THRESHOLD = window.BASITODA_RULES.annualActiveButawThreshold;
  const PAGE_SIZE = 25;
  let client;
  let page = 0;
  let total = 0;
  let searchTimer;
  let membersRequest = 0;
  let editingMember = null;
  let paymentMember = null;
  let historyMemberId;
  let historyRequest = 0;

  const loadingCard = document.querySelector('#loadingCard');
  const loadingTitle = document.querySelector('#loadingTitle');
  const loadingMessage = document.querySelector('#loadingMessage');
  const adminApp = document.querySelector('#adminApp');
  const memberRows = document.querySelector('#memberRows');
  const memberSearch = document.querySelector('#memberSearch');
  const memberTerminal = document.querySelector('#memberTerminal');
  const memberStatus = document.querySelector('#memberStatus');
  const memberPaymentPeriod = document.querySelector('#memberPaymentPeriod');
  const memberPaymentDate = document.querySelector('#memberPaymentDate');
  const memberPaymentDateField = document.querySelector('#memberPaymentDateField');
  const memberPaymentRange = document.querySelector('#memberPaymentRange');
  const memberTableScroll = document.querySelector('#tableScroll');
  const memberMessage = document.querySelector('#memberMessage');
  const emptyMembers = document.querySelector('#emptyMembers');
  const historyDialog = document.querySelector('#historyDialog');
  const historyRows = document.querySelector('#historyRows');
  const historyButtons = document.querySelectorAll('[data-history-type]');
  const dialog = document.querySelector('#memberDialog');
  const form = document.querySelector('#memberForm');
  const dialogMessage = document.querySelector('#dialogMessage');
  const paymentDialog = document.querySelector('#paymentDialog');
  const paymentForm = document.querySelector('#paymentForm');
  const paymentMessage = document.querySelector('#paymentMessage');

  function showLoadError(text) {
    loadingTitle.textContent = 'Could not load your account';
    loadingMessage.textContent = text;
    adminApp.classList.add('hidden');
    loadingCard.classList.remove('hidden');
  }

  function textCell(value, label) {
    const cell = document.createElement('td');
    cell.textContent = value === null || value === undefined || value === '' ? '—' : String(value);
    if (label) cell.dataset.label = label;
    return cell;
  }

  function addActionButton(label, className, handler) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = className;
    button.textContent = label;
    button.addEventListener('click', handler);
    return button;
  }

  function currentYearButaw(member, year) {
    return Number(member.butaw_year) === year ? Number(member.butaw_paid_amount || 0) : 0;
  }

  function membershipLabel(paid) {
    return paid >= ACTIVE_MEMBER_THRESHOLD ? 'Active' : 'Inactive';
  }

  function filteredButaw(member, filters) {
    if (!filters.period) return currentYearButaw(member, filters.year);
    return (member.member_butaw_payments || []).reduce(
      (total, payment) => total + Number(payment.amount_pesos), 0
    );
  }

  function butawColumnLabel(filters) {
    if (!filters.period) return 'Butaw collected this year';
    return filters.period.start === filters.period.end ? 'Butaw paid that day' : 'Butaw paid that week';
  }

  function renderMember(member, filters) {
    const row = document.createElement('tr');
    row.append(
      textCell(member.area, 'Sector'),
      textCell(member.id_number, 'ID number'),
      textCell(member.last_name, 'Last name'),
      textCell(member.first_name, 'First name'),
      textCell(member.middle_initial, 'MI'),
      textCell(member.license_number, 'License'),
      textCell(member.address, 'Address'),
      textCell(member.contact_number, 'Contact'),
      textCell(member.member_date, 'Date')
    );
    const paidThisYear = currentYearButaw(member, filters.year);
    const paymentCell = document.createElement('td');
    paymentCell.textContent = 'PHP ' + filteredButaw(member, filters) + ' collected';
    paymentCell.dataset.label = butawColumnLabel(filters);
    const statusCell = document.createElement('td');
    statusCell.dataset.label = 'Status';
    const badge = document.createElement('span');
    badge.className = 'membership-badge ' + (paidThisYear >= ACTIVE_MEMBER_THRESHOLD ? 'active' : 'inactive');
    badge.textContent = membershipLabel(paidThisYear);
    statusCell.append(badge);
    row.append(paymentCell, statusCell);
    const actions = document.createElement('td');
    actions.className = 'row-actions';
    actions.dataset.label = 'Actions';
    const menuButton = document.createElement('button');
    menuButton.type = 'button';
    menuButton.className = 'row-action-trigger';
    menuButton.textContent = '⋯';
    menuButton.setAttribute('aria-label', 'Open actions for ' + [member.first_name, member.last_name].filter(Boolean).join(' '));
    menuButton.setAttribute('aria-haspopup', 'menu');
    menuButton.setAttribute('aria-expanded', 'false');
    const menu = document.createElement('div');
    menu.className = 'member-row-action-menu';
    menu.setAttribute('popover', 'auto');
    menu.setAttribute('role', 'menu');
    const menuActions = [
      ['Payments', 'payment-button', () => openPaymentDialog(member)],
      ['Edit', 'edit-button', () => openEditor(member)],
      ['History', 'history-button', () => openHistory(member)],
      ['Print ID', 'print-id-button', () => openMemberId(member)]
    ];
    menuActions.forEach(([label, className, action]) => {
      const button = addActionButton(label, 'row-button ' + className, action);
      button.setAttribute('role', 'menuitem');
      button.addEventListener('click', () => menu.hidePopover());
      menu.append(button);
    });
    menu.addEventListener('toggle', event => menuButton.setAttribute('aria-expanded', String(event.newState === 'open')));
    menuButton.addEventListener('click', () => {
      if (menu.matches(':popover-open')) { menu.hidePopover(); return; }
      const rect = menuButton.getBoundingClientRect();
      const menuWidth = 180;
      const menuHeight = 176;
      const left = Math.max(8, Math.min(rect.right - menuWidth, window.innerWidth - menuWidth - 8));
      const below = rect.bottom + 6;
      const top = below + menuHeight <= window.innerHeight - 8 ? below : Math.max(8, rect.top - menuHeight - 6);
      menu.style.left = left + 'px';
      menu.style.top = top + 'px';
      menu.showPopover();
    });
    actions.append(menuButton, menu);
    row.append(actions);
    return row;
  }

  async function loadAdminAnalytics() {
    const result = await client.rpc('admin_member_analytics');
    if (result.error) { document.querySelector('#memberMessage').textContent = 'Analytics unavailable. Apply the latest BASITODA database migration.'; return; }
    const row = result.data?.[0]; if (!row) return;
    document.querySelector('#analyticsTotal').textContent = Number(row.total_members).toLocaleString();
    document.querySelector('#analyticsActive').textContent = Number(row.active_members).toLocaleString();
    document.querySelector('#analyticsInactive').textContent = Number(row.inactive_members).toLocaleString();
    document.querySelector('#analyticsCollections').textContent = 'PHP ' + Number(row.current_year_collections).toLocaleString();
  }

  async function loadChangeRequestCount() {
    const result = await client.from('member_change_requests').select('id', { count: 'exact', head: true }).eq('status','pending');
    if (!result.error) { const count=result.count ? '(' + result.count + ')' : ''; document.querySelector('#changeRequestCount').textContent=count; document.querySelector('#sidebarChangeCount').textContent=count; }
  }

  function xmlEscape(value) {
    return String(value ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&apos;');
  }
  async function loadCollectorNames(payments) {
    const ids = [...new Set(payments.map(payment => payment.recorded_by).filter(Boolean))];
    const names = new Map();
    for (let offset = 0; offset < ids.length; offset += 50) {
      const { data } = await client.from('access_requests').select('user_id,full_name,email')
        .in('user_id', ids.slice(offset, offset + 50));
      for (const account of data || []) {
        const name = account.full_name?.trim() || account.email?.trim();
        if (name) names.set(account.user_id, name);
      }
    }
    return names;
  }

  function collectorLabel(payment, names) {
    if (!payment.recorded_by) return 'Collector unavailable';
    return names.get(payment.recorded_by) || 'Account ID: ' + payment.recorded_by;
  }

  function paymentCollectorDetails(payment, names) {
    return 'Collected by: ' + collectorLabel(payment, names)
      + (payment.receipt_reference ? ' · Receipt: ' + payment.receipt_reference : '');
  }

  async function exportMembersToExcel() {
    const button = document.querySelector('#exportMembersButton');
    button.disabled = true; button.textContent = 'Preparing…';
    try {
      const filters = readMemberFilters();
      const all = [];
      const batchSize = 500;
      let offset = 0;
      while (true) {
        const result = await memberQuery(
          'member_date,body_number,id_number,last_name,first_name,middle_initial,license_number,address,member_position,contact_number,area,butaw_year,butaw_paid_amount',
          filters
        ).range(offset, offset + batchSize - 1);
        if (result.error) throw result.error;
        all.push(...(result.data || []));
        if (!result.data || result.data.length < batchSize) break;
        offset += batchSize;
      }
      const headers = ['DATE','BODY #','I.D. #','LAST NAME','FIRST NAME','M.I.','LICENSE #','ADDRESSES','POSITION','CONTACT NO.','SECTOR',butawColumnLabel(filters).toUpperCase(),'STATUS'];
      const collectorNames = filters.period
        ? await loadCollectorNames(all.flatMap(member => member.member_butaw_payments || []))
        : new Map();
      if (filters.period) headers.push('BUTAW PAYMENT DATES', 'COLLECTED BY');
      const rows = all.map(member => {
        const date = member.member_date ? new Date(member.member_date + 'T00:00:00').toLocaleDateString('en-US',{month:'long',day:'numeric',year:'numeric'}) : '';
        const paid = currentYearButaw(member, filters.year);
        const values = [date,member.body_number,member.id_number,member.last_name,member.first_name,member.middle_initial,member.license_number,member.address,member.member_position,member.contact_number,member.area,filteredButaw(member, filters),membershipLabel(paid)];
        if (filters.period) {
          const payments = member.member_butaw_payments || [];
          values.push(
            [...new Set(payments.map(payment => payment.payment_date))].sort().join(', '),
            [...new Set(payments.map(payment => collectorLabel(payment, collectorNames)))].join(', ')
          );
        }
        return values;
      });
      const xmlRows = [headers, ...rows].map(row => '<Row>' + row.map(value => '<Cell><Data ss:Type="String">' + xmlEscape(value) + '</Data></Cell>').join('') + '</Row>').join('');
      const workbook = '<?xml version="1.0"?><Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"><Worksheet ss:Name="BASITODA Members"><Table><Column ss:Width="105"/><Column ss:Width="70"/><Column ss:Width="65"/><Column ss:Width="130"/><Column ss:Width="130"/><Column ss:Width="45"/><Column ss:Width="100"/><Column ss:Width="260"/><Column ss:Width="110"/><Column ss:Width="115"/><Column ss:Width="90"/><Column ss:Width="185"/><Column ss:Width="85"/>' + (filters.period ? '<Column ss:Width="200"/><Column ss:Width="230"/>' : '') + xmlRows + '</Table></Worksheet></Workbook>';
      const blob = new Blob([workbook], { type: 'application/vnd.ms-excel;charset=utf-8' });
      const url = URL.createObjectURL(blob); const link = document.createElement('a');
      const rangeName = filters.period ? filters.period.start + (filters.period.start === filters.period.end ? '' : '_to_' + filters.period.end) : filters.year;
      link.href = url; link.download = 'BASITODA-member-masterlist-' + rangeName + '.xls'; link.click(); URL.revokeObjectURL(url);
      memberMessage.textContent = 'Downloaded ' + all.length + ' member records as an Excel spreadsheet.';
    } catch (error) { memberMessage.className = 'table-message table-error'; memberMessage.textContent = 'Could not export the masterlist: ' + (error.message || 'Check your connection.'); }
    button.disabled = false; button.textContent = 'Download Excel';
  }

  const butawAuditFields = new Set(['updated_at', 'butaw_paid_amount', 'butaw_year', 'membership_status']);

  async function loadRecordChanges(memberId, request) {
    const changes = [];
    const batchSize = 100;
    for (let offset = 0; changes.length < 50; offset += batchSize) {
      const result = await client.from('member_record_history')
        .select('action,old_data,new_data,changed_by,changed_at')
        .eq('member_id', memberId).order('changed_at', { ascending: false })
        .order('id', { ascending: false }).range(offset, offset + batchSize - 1);
      if (request !== historyRequest) return [];
      if (result.error) throw result.error;
      for (const entry of result.data) {
        const before = entry.old_data || {};
        const after = entry.new_data || {};
        const fields = [...new Set([...Object.keys(before), ...Object.keys(after)])].filter(
          key => !butawAuditFields.has(key) && JSON.stringify(before[key]) !== JSON.stringify(after[key])
        );
        if (entry.action === 'deleted' || fields.length) changes.push({ entry, before, after, fields });
      }
      if (result.data.length < batchSize) break;
    }
    return changes.slice(0, 50);
  }

  function historyCard(title, detail) {
    const card = document.createElement('article');
    card.className = 'history-entry';
    const heading = document.createElement('strong');
    heading.textContent = title;
    card.append(heading);
    if (detail) {
      const description = document.createElement('p');
      description.textContent = detail;
      card.append(description);
    }
    return card;
  }

  function renderRecordChange({ entry, before, after, fields }) {
    const action = entry.action === 'deleted' ? 'Record deleted' : 'Record updated';
    const title = action + ' · ' + new Date(entry.changed_at).toLocaleString();
    const card = historyCard(title, entry.changed_by ? 'Updated by an authorized BASITODA account' : 'System update');
    if (fields.length) {
      const list = document.createElement('ul');
      for (const field of fields) {
        const row = document.createElement('li');
        const label = field === 'area' ? 'Sector' : field.replaceAll('_', ' ');
        row.textContent = label + ': ' + String(before[field] ?? '—') + ' → ' + String(after[field] ?? '—');
        list.append(row);
      }
      card.append(list);
    }
    return card;
  }

  async function showMemberHistory(type) {
    const request = ++historyRequest;
    const memberId = historyMemberId;
    historyButtons.forEach(button => button.setAttribute('aria-pressed', String(button.dataset.historyType === type)));
    historyRows.textContent = 'Loading history…';
    historyRows.scrollTop = 0;

    try {
      let cards;
      let empty;
      if (type === 'butaw') {
        const result = await client.from('member_butaw_payments')
          .select('amount_pesos,payment_date,receipt_reference,recorded_by').eq('member_id', memberId)
          .order('payment_date', { ascending: false }).order('id', { ascending: false }).limit(50);
        if (result.error) throw result.error;
        if (request !== historyRequest || !historyDialog.open) return;
        const payments = result.data || [];
        const names = await loadCollectorNames(payments);
        cards = payments.map(payment => historyCard(
          'PHP ' + payment.amount_pesos + ' · ' + new Date(payment.payment_date + 'T00:00:00').toLocaleDateString(),
          paymentCollectorDetails(payment, names)
        ));
        empty = 'No butaw payments have been recorded yet.';
      } else {
        const changes = await loadRecordChanges(memberId, request);
        cards = changes.map(renderRecordChange);
        empty = 'No record updates have been logged yet.';
      }
      if (request !== historyRequest || !historyDialog.open) return;
      historyRows.replaceChildren(...cards);
      if (!cards.length) historyRows.textContent = empty;
    } catch (error) {
      if (request === historyRequest && historyDialog.open) historyRows.textContent = 'Could not load history: ' + (error.message || 'Check your connection.');
    }
  }

  function openHistory(member) {
    historyMemberId = member.id;
    document.querySelector('#historyMemberName').textContent =
      [member.first_name, member.last_name].filter(Boolean).join(' ') + ' · ID ' + (member.id_number || 'Not assigned');
    historyDialog.showModal();
    showMemberHistory('records');
  }

  async function openMemberId(member) {
    const dialog=document.querySelector('#memberIdDialog');
    dialog.querySelector('.member-id-sheet').dataset.terminal = (member.area || '').trim();
    const titleCase=value=>String(value||'').trim().toLocaleLowerCase().replace(/(^|[\s'-])([a-z])/g,(_,separator,letter)=>separator+letter.toLocaleUpperCase());
    const lastName=titleCase(member.last_name),firstName=titleCase(member.first_name),middleInitial=String(member.middle_initial||'').trim().replace(/\./g,'').charAt(0).toLocaleUpperCase();
    const displayName=[firstName,middleInitial?middleInitial+'.':'',lastName].filter(Boolean).join(' ');
    document.querySelector('#printIdName').textContent=displayName||'BASITODA Member';
    document.querySelector('#printIdNumber').textContent=member.id_number||'ID not assigned';
    document.querySelector('#printIdBodyNumber').textContent=member.body_number||'—';
    document.querySelector('#printIdPosition').textContent=member.member_position||'BASITODA MEMBER';
    document.querySelector('#printIdAddress').textContent=member.address||'—';
    const issuedDate=member.member_date?new Date(member.member_date+'T00:00:00'):new Date();const expiryDate=new Date(issuedDate);expiryDate.setFullYear(expiryDate.getFullYear()+1);
    document.querySelector('#printIdIssued').textContent=issuedDate.toLocaleDateString();
    document.querySelector('#printIdValid').textContent=expiryDate.toLocaleDateString();
    const photo=document.querySelector('#printIdPhoto');photo.removeAttribute('src');
    if(member.photo_path){const signed=await client.storage.from('member-photos').createSignedUrl(member.photo_path,900);if(signed.data?.signedUrl)photo.src=signed.data.signedUrl;}
    document.querySelector('#printIdPhotoLabel').classList.toggle('hidden',Boolean(photo.getAttribute('src')));
    const qr=document.querySelector('#printIdQr');qr.replaceChildren();
    if(window.QRCode&&member.id_number)new QRCode(qr,{text:JSON.stringify({id_number:member.id_number}),width:108,height:108,correctLevel:QRCode.CorrectLevel.M});
    const printButton=document.querySelector('#printMemberIdButton');printButton.disabled=!member.id_number;printButton.title=member.id_number?'Print this member ID':'Assign a member number before printing.';
    if(photo.getAttribute('src')){try{await photo.decode();}catch{}}
    dialog.showModal();
  }  function printMemberId() {
    if(!document.querySelector('#printIdNumber').textContent||document.querySelector('#printIdNumber').textContent==='ID not assigned')return;
    window.print();
  }
  function updatePager() {
    const summary = document.querySelector('#pageSummary');
    const previous = document.querySelector('#previousPage');
    const next = document.querySelector('#nextPage');
    const start = total ? page * PAGE_SIZE + 1 : 0;
    const end = Math.min((page + 1) * PAGE_SIZE, total);
    summary.textContent = total ? 'Showing ' + start + '–' + end + ' of ' + total : '0 members';
    previous.disabled = page === 0;
    next.disabled = (page + 1) * PAGE_SIZE >= total;
  }

  function paymentDateRange(mode, date) {
    if (!mode || !date) return null;
    if (mode === 'day') return { start: date, end: date };
    const monday = new Date(date + 'T00:00:00Z');
    monday.setUTCDate(monday.getUTCDate() - (monday.getUTCDay() + 6) % 7);
    const sunday = new Date(monday);
    sunday.setUTCDate(monday.getUTCDate() + 6);
    return { start: monday.toISOString().slice(0, 10), end: sunday.toISOString().slice(0, 10) };
  }

  function readMemberFilters() {
    return {
      search: memberSearch.value.trim().replace(/[^a-z0-9\s-]/gi, ' ').replace(/\s+/g, ' ').trim(),
      terminal: memberTerminal.value,
      status: memberStatus.value,
      year: new Date().getFullYear(),
      period: paymentDateRange(memberPaymentPeriod.value, memberPaymentDate.value)
    };
  }

  function memberQuery(columns, filters, options) {
    const payments = filters.period ? ',member_butaw_payments!inner(amount_pesos,payment_date,recorded_by)' : '';
    let query = client.from('members')
      .select(columns + payments, options)
      .order('butaw_year', { ascending: false, nullsFirst: false })
      .order('butaw_paid_amount', { ascending: false })
      .order('last_name', { ascending: true })
      .order('first_name', { ascending: true })
      .order('id', { ascending: true });

    if (filters.terminal) query = query.ilike('area', filters.terminal);
    if (filters.period) {
      query = query.gte('member_butaw_payments.payment_date', filters.period.start)
        .lte('member_butaw_payments.payment_date', filters.period.end);
    }

    const groups = [];
    if (filters.search) {
      const pattern = '*' + filters.search + '*';
      groups.push(['id_number', 'last_name', 'first_name', 'license_number', 'area']
        .map(field => field + '.ilike.' + pattern).join(','));
    }
    if (filters.status === 'active') {
      query = query.eq('butaw_year', filters.year).gte('butaw_paid_amount', ACTIVE_MEMBER_THRESHOLD);
    }
    if (filters.status === 'inactive') {
      groups.push([
        'butaw_year.is.null',
        'butaw_year.neq.' + filters.year,
        'butaw_paid_amount.is.null',
        'butaw_paid_amount.lt.' + ACTIVE_MEMBER_THRESHOLD
      ].join(','));
    }
    if (groups.length === 1) query = query.or(groups[0]);
    if (groups.length > 1) query = query.or('and(' + groups.map(group => 'or(' + group + ')').join(',') + ')');
    return query;
  }

  async function loadMembers() {
    if (memberTableScroll) memberTableScroll.scrollLeft = 0;
    const request = ++membersRequest;
    const filters = readMemberFilters();
    document.querySelector('#memberButawColumn').textContent = butawColumnLabel(filters);
    memberMessage.className = 'table-message';
    memberMessage.textContent = 'Loading member records…';
    emptyMembers.classList.add('hidden');
    memberRows.replaceChildren();

    const query = memberQuery(
      'id,member_date,id_number,last_name,first_name,middle_initial,body_number,member_position,license_number,address,contact_number,area,butaw_year,butaw_paid_amount,photo_path',
      filters,
      { count: 'exact' }
    ).range(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE - 1);

    const result = await query;
    if (request !== membersRequest) return;
    if (result.error) {
      memberMessage.className = 'table-message table-error';
      memberMessage.textContent = 'Could not load members: ' + result.error.message;
      total = 0;
      updatePager();
      return;
    }

    total = result.count || 0;
    (result.data || []).forEach(member => memberRows.append(renderMember(member, filters)));
    if (!total) {
      emptyMembers.textContent = filters.search || filters.terminal || filters.status || filters.period ? 'No members match these filters.' : 'No member records yet. Add a member to begin.';
      emptyMembers.classList.remove('hidden');
    }
    memberMessage.textContent = '';
    updatePager();
  }

  async function loadRequestCount() {
    const result = await client.from('access_requests').select('id', { count: 'exact', head: true }).eq('status', 'pending');
    if (!result.error) { const count=result.count ? '(' + result.count + ')' : ''; document.querySelector('#requestCount').textContent=count; document.querySelector('#sidebarRequestCount').textContent=count; }
  }

  function setFormValue(name, value) {
    const field = form.elements.namedItem(name);
    if (field instanceof HTMLSelectElement) {
      field.querySelectorAll('[data-legacy-option]').forEach(option => option.remove());
      if (value && !Array.from(field.options).some(option => option.value === value)) {
        const legacy = document.createElement('option');
        legacy.value = value;
        legacy.textContent = 'Existing value: ' + value;
        legacy.dataset.legacyOption = 'true';
        field.append(legacy);
      }
    }
    field.value = value || '';
  }

  function openEditor(member) {
    editingMember = member || null;
    form.reset();
    form.querySelectorAll('[data-legacy-option]').forEach(option => option.remove());
    dialogMessage.textContent = '';
    document.querySelector('#memberDialogTitle').textContent = member ? 'Edit member' : 'Add member';
    document.querySelector('#saveMemberButton').textContent = member ? 'Save changes' : 'Save member';
    if (member) {
      ['member_date','id_number','body_number','last_name','first_name','middle_initial','license_number','address','contact_number','area'].forEach(name => setFormValue(name, member[name]));
      setFormValue('position', member.member_position);
    }
    form.elements.body_number.readOnly = Boolean(member?.body_number);
    dialog.showModal();
    form.elements.namedItem('id_number').focus();
  }

  function closeEditor() {
    if (dialog.open) dialog.close();
  }

  async function saveMember(event) {
    event.preventDefault();
    dialogMessage.textContent = '';
    if (!form.reportValidity()) return;

    const payload = {
      member_date: form.elements.member_date.value || null,
      id_number: form.elements.id_number.value.trim() || null,
      body_number: form.elements.body_number.value.trim() || null,
      last_name: form.elements.last_name.value.trim(),
      first_name: form.elements.first_name.value.trim(),
      middle_initial: form.elements.middle_initial.value.trim() || null,
      member_position: form.elements.position.value.trim() || null,
      license_number: form.elements.license_number.value.trim() || null,
      address: form.elements.address.value.trim() || null,
      contact_number: form.elements.contact_number.value.trim() || null,
      area: form.elements.area.value.trim() || null,
      updated_at: new Date().toISOString()
    };

    const saveButton = document.querySelector('#saveMemberButton');
    saveButton.disabled = true;
    saveButton.textContent = 'Saving…';
    let result;
    if (editingMember) result = await client.from('members').update(payload).eq('id', editingMember.id);
    else result = await client.from('members').insert(payload);

    saveButton.disabled = false;
    saveButton.textContent = editingMember ? 'Save changes' : 'Save member';
    if (result.error) {
      dialogMessage.textContent = result.error.message;
      return;
    }
    closeEditor();
    await loadMembers();
  }

  async function deleteMember(member) {
    const fullName = [member.first_name, member.last_name].filter(Boolean).join(' ');
    if (!window.confirm('Delete the member record for ' + fullName + ' (ID ' + member.id_number + ')? This cannot be undone.')) return;
    memberMessage.className = 'table-message';
    memberMessage.textContent = 'Deleting member…';
    const result = await client.from('members').delete().eq('id', member.id);
    if (result.error) {
      memberMessage.className = 'table-message table-error';
      memberMessage.textContent = 'Could not delete member: ' + result.error.message;
      return;
    }
    if (memberRows.children.length === 1 && page > 0) page -= 1;
    await loadMembers();
  }


  function localDateValue() {
    const now = new Date();
    return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  }

  function updatePaymentSummary() {
    const units = Number(paymentForm.elements.amount_pesos.value || 0);
    document.querySelector('#paymentTotal').textContent = 'Payment received: PHP ' + units.toLocaleString();
  }

  async function loadPaymentHistory(member) {
    const target = document.querySelector('#paymentHistory');
    target.replaceChildren();
    const result = await client.from('member_butaw_payments').select('amount_pesos,payment_date,receipt_reference,recorded_by').eq('member_id', member.id).order('payment_date', { ascending: false }).limit(10);
    if (result.error) { const p = document.createElement('p'); p.textContent = 'Payment history is unavailable: ' + result.error.message; target.append(p); return; }
    if (!result.data.length) { const p = document.createElement('p'); p.textContent = 'No recorded payments yet.'; target.append(p); return; }
    const list = document.createElement('ul');
    const names = await loadCollectorNames(result.data);
    if (paymentMember !== member) return;
    for (const payment of result.data) {
      const item = document.createElement('li');
      item.textContent = payment.payment_date + ' · PHP ' + payment.amount_pesos + ' · ' + paymentCollectorDetails(payment, names);
      list.append(item);
    }
    target.append(list);
  }

  async function openPaymentDialog(member) {
    paymentMember = member;
    paymentForm.reset(); paymentMessage.textContent = '';
    document.querySelector('#paymentMemberName').textContent = `${member.first_name} ${member.last_name} · ID ${member.id_number}`;
    const currentYear = new Date().getFullYear();
    const paid = Number(member.butaw_year) === currentYear ? Number(member.butaw_paid_amount || 0) : 0;
    const remaining = Math.max(0, ACTIVE_MEMBER_THRESHOLD - paid);
    document.querySelector('#paymentProgressCount').textContent = 'PHP ' + paid + ' collected this year (' + currentYear + ')';
    document.querySelector('#paymentProgressAmount').textContent = remaining ? 'PHP ' + remaining + ' to active status · daily collections continue' : 'Active threshold reached · continue recording daily collections';
    document.querySelector('#paymentProgressBar').style.width = Math.min(100, paid / ACTIVE_MEMBER_THRESHOLD * 100) + '%';
    paymentForm.elements.amount_pesos.removeAttribute('max');
    paymentForm.elements.amount_pesos.disabled = false;
    paymentForm.elements.payment_date.value = localDateValue();
    updatePaymentSummary();
    const save = document.querySelector('#savePaymentButton');
    save.disabled = false;
    save.textContent = 'Save butaw';
    paymentDialog.showModal();
    await loadPaymentHistory(member);
  }

  async function savePayment(event) {
    event.preventDefault(); paymentMessage.textContent = '';
    if (!paymentForm.reportValidity() || !paymentMember) return;
    const button = document.querySelector('#savePaymentButton');
    button.disabled = true; button.textContent = 'Saving…';
    try {
      const result = await client.rpc('admin_record_member_butaw', {
        p_member_id: paymentMember.id,
        p_amount_pesos: Number(paymentForm.elements.amount_pesos.value),
        p_payment_date: paymentForm.elements.payment_date.value,
        p_receipt_reference: paymentForm.elements.receipt_reference.value.trim() || null
      });
      if (result.error) throw result.error;
    } catch (error) {
      paymentMessage.textContent = error.message || 'Could not save this payment. Check the connection and try again.';
      button.disabled = false; button.textContent = 'Save butaw'; return;
    }
    paymentDialog.close();
    await loadMembers();
  }

  function closePaymentDialog() { if (paymentDialog.open) paymentDialog.close(); }
  async function init() {
    if (!window.supabase || !config.supabaseUrl || !config.supabaseAnonKey) { showLoadError('Supabase is not configured. Check src/supabase-config.js.'); return; }
    client=window.supabase.createClient(config.supabaseUrl,config.supabaseAnonKey);
    const auth=await client.auth.getUser();
    if(auth.error||!auth.data.user){window.location.replace('./index.html');return;}
    const response=await client.from('profiles').select('role,account_status').eq('user_id',auth.data.user.id).maybeSingle();
    const profile=response.data;
    if(response.error||!profile||profile.account_status!=='approved'||!['admin','member','task_force'].includes(profile.role)){await client.auth.signOut();window.location.replace('./index.html');return;}
    if(profile.role==='member'){window.location.replace('./member-portal.html');return;}
    if(profile.role==='task_force'){window.location.replace('./task-force-portal.html');return;}
    loadingCard.classList.add('hidden');adminApp.classList.remove('hidden');
    window.initRoleShell({client,email:auth.data.user.email||'',name:auth.data.user.user_metadata?.full_name||'Admin',caption:'Administrator'});
    document.querySelector('#adminToday').textContent=new Intl.DateTimeFormat('en-PH',{timeZone:'Asia/Manila',month:'short',day:'numeric',year:'numeric'}).format(new Date());
    await Promise.all([loadMembers(),loadRequestCount(),loadChangeRequestCount(),loadAdminAnalytics()]);
  }
  document.querySelector('#exportMembersButton').addEventListener('click', exportMembersToExcel);
  document.querySelector('#closeMemberIdDialog').addEventListener('click',()=>document.querySelector('#memberIdDialog').close());
  document.querySelector('#closeMemberIdDialogButton').addEventListener('click',()=>document.querySelector('#memberIdDialog').close());
  document.querySelector('#printMemberIdButton').addEventListener('click',printMemberId);
  historyButtons.forEach(button => button.addEventListener('click', () => showMemberHistory(button.dataset.historyType)));
  document.querySelector('#closeHistoryDialog').addEventListener('click',()=>document.querySelector('#historyDialog').close());
  document.querySelector('#dismissHistoryDialog').addEventListener('click',()=>document.querySelector('#historyDialog').close());
  document.querySelector('#historyDialog').addEventListener('click',event=>{if(event.target===event.currentTarget)event.currentTarget.close();});
  document.querySelector('#newMemberButton').addEventListener('click', () => openEditor(null));
  document.querySelector('#closeDialogButton').addEventListener('click', closeEditor);
  document.querySelector('#cancelDialogButton').addEventListener('click', closeEditor);
  form.addEventListener('submit', saveMember); paymentForm.addEventListener('submit', savePayment);
  paymentForm.elements.amount_pesos.addEventListener('input', updatePaymentSummary);
  document.querySelector('#closePaymentDialog').addEventListener('click', closePaymentDialog);
  document.querySelector('#cancelPaymentDialog').addEventListener('click', closePaymentDialog);
  paymentDialog.addEventListener('click', event => { if (event.target === paymentDialog) closePaymentDialog(); });
  dialog.addEventListener('click', event => { if (event.target === dialog) closeEditor(); });
  document.querySelector('#previousPage').addEventListener('click', () => { if (page > 0) { page -= 1; loadMembers(); } });
  document.querySelector('#nextPage').addEventListener('click', () => { if ((page + 1) * PAGE_SIZE < total) { page += 1; loadMembers(); } });
  function updatePaymentPeriod() {
    const mode = memberPaymentPeriod.value;
    memberPaymentDateField.hidden = !mode;
    memberPaymentRange.hidden = !mode;
    if (mode && !memberPaymentDate.value) {
      memberPaymentDate.value = new Intl.DateTimeFormat('sv-SE', {
        timeZone: 'Asia/Manila', year: 'numeric', month: '2-digit', day: '2-digit'
      }).format(new Date());
    }
    const period = paymentDateRange(mode, memberPaymentDate.value);
    memberPaymentRange.textContent = !period ? '' : mode === 'day'
      ? 'Payments on ' + period.start
      : 'Monday to Sunday: ' + period.start + ' to ' + period.end;
    applyMemberFilters();
  }

  function applyMemberFilters() {
    clearTimeout(searchTimer);
    page = 0;
    loadMembers();
  }

  document.querySelector('#clearSearchButton').addEventListener('click', () => {
    memberSearch.value = '';
    memberTerminal.value = '';
    memberStatus.value = '';
    memberPaymentPeriod.value = '';
    memberPaymentDate.value = '';
    updatePaymentPeriod();
  });
  memberTerminal.addEventListener('change', applyMemberFilters);
  memberStatus.addEventListener('change', applyMemberFilters);
  memberPaymentPeriod.addEventListener('change', updatePaymentPeriod);
  memberPaymentDate.addEventListener('change', updatePaymentPeriod);
  memberSearch.addEventListener('input', () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(applyMemberFilters, 250);
  });
  init().catch(error => showLoadError(error.message || 'Unexpected error while loading your account.'));
})();
