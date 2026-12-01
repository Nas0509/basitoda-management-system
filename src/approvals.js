(() => {
  const config = window.BASITODA_CONFIG || {};
  const list = document.querySelector('#requestList');
  const message = document.querySelector('#approvalMessage');
  const retryPanel = document.querySelector('#emailRetryPanel');
  const retryList = document.querySelector('#emailRetryList');
  const ready = window.supabase && config.supabaseUrl && !config.supabaseUrl.includes('YOUR_PROJECT_REF') && config.supabaseAnonKey && !config.supabaseAnonKey.includes('YOUR_SUPABASE_');
  if (!ready) { message.textContent = 'Connect Supabase before viewing Admin requests.'; return; }
  const client = window.supabase.createClient(config.supabaseUrl, config.supabaseAnonKey);
  const roleNames = { admin: 'Admin', task_force: 'Task Force', member: 'Member' };

  async function loadRequests() {
    message.textContent = 'Loading requests…';
    const { data: userData, error: userError } = await client.auth.getUser();
    if (userError || !userData.user) { window.location.replace('./index.html'); return; }
    const { data: profile, error: profileError } = await client.from('profiles').select('role, account_status').eq('user_id', userData.user.id).maybeSingle();
    if (profileError || !profile || profile.role !== 'admin' || profile.account_status !== 'approved') { window.location.replace('./dashboard.html'); return; }
    document.querySelector('#roleApp').classList.remove('hidden');
    window.initRoleShell({ client, email: userData.user.email || '', name: userData.user.user_metadata?.full_name || 'Admin', caption: 'Administrator' });
    const { data: requests, error } = await client.from('access_requests').select('id,email,full_name,requested_member_id,created_at,application_data').eq('status','pending').order('created_at',{ascending:true});
    if (error) { message.textContent = error.message; message.className = 'message error'; return; }
    await loadEmailRetries();
    list.replaceChildren();
    if (!requests.length) {
      message.textContent = '';
      const empty = document.createElement('p'); empty.className = 'empty-state'; empty.textContent = 'You are all caught up. There are no pending registrations.'; list.append(empty); return;
    }
    message.textContent = `${requests.length} registration${requests.length === 1 ? '' : 's'} waiting for review.`;
    requests.forEach(request => list.append(createCard(request)));
  }

  function buildDetails(request) {
    const details = document.createElement('details'); details.className = 'application-details';
    const summary = document.createElement('summary'); summary.textContent = 'View information sheet'; details.append(summary);
    const data = request.application_data || {}; const content = document.createElement('div'); content.className = 'application-details-content';
    const groups = [
      ['Applicant and personal information', [['applicant_type','Application for'],['last_name','Last name'],['first_name','First name'],['middle_name','Middle name'],['member_id','Member ID'],['area','Assigned terminal'],['age','Age'],['birth_date','Date of birth'],['birth_place','Place of birth'],['precinct_number','Precinct number'],['civil_status','Civil status'],['weight','Weight'],['height','Height'],['dialect','Dialect'],['education_attainment','Highest educational attainment'],['spouse_name','Name of spouse'],['spouse_age','Spouse age'],['siblings_children','Number of siblings/children']]],
      ['Address and contact', [['current_address','Current address'],['provincial_address','Provincial address'],['contact_number','Contact number'],['employment_office','Office'],['employment_position','Position'],['monthly_income','Income']]],
      ['Operator / vehicle', [['sidecar_number','Sidecar number'],['motorcycle_type','Type of motorcycle'],['model_year','Model year'],['motor_serial_number','Serial/motor number'],['chassis_number','Chassis number'],['certificate_registration_number','Certificate of registration number'],['plate_number','Plate number'],['official_receipt_number','Official receipt number'],['last_registration_date','Date of last registration']]],
      ['Driver / license', [['license_type',"Type of driver's license"],['license_number','License number'],['restriction_code','Restriction code'],['license_issued_renewed','Date issued/renewed'],['license_expiration_date','Expiration date']]]
    ];
    groups.forEach(groupData => {
      const filled = groupData[1].filter(pair => data[pair[0]] !== null && data[pair[0]] !== undefined && data[pair[0]] !== '' && data[pair[0]] !== false);
      if (!filled.length) return;
      const section = document.createElement('section'); section.className = 'application-detail-group';
      const title = document.createElement('h3'); title.textContent = groupData[0]; section.append(title);
      const list = document.createElement('dl');
      filled.forEach(pair => { const dt = document.createElement('dt'); dt.textContent = pair[1]; const dd = document.createElement('dd'); dd.textContent = data[pair[0]] === true ? 'Confirmed' : String(data[pair[0]]); list.append(dt,dd); });
      section.append(list); content.append(section);
    });
    if (!content.children.length) { const empty = document.createElement('p'); empty.textContent = 'This request has no saved information sheet.'; content.append(empty); }
    details.append(content); return details;
  }
  function createCard(request) {
    const card = document.createElement('article'); card.className = 'request-card';
    const main = document.createElement('div'); main.className = 'request-main';
    const identity = document.createElement('div');
    const name = document.createElement('h2'); name.textContent = request.full_name || 'New account';
    const email = document.createElement('p'); email.textContent = request.email;
    identity.append(name,email);
    const badge = document.createElement('span'); badge.className = 'pending-label'; badge.textContent = 'PENDING';
    main.append(identity,badge);
    const meta = document.createElement('p'); meta.className = 'request-meta';
    const applicantType = request.application_data?.applicant_type;
    const applicantLabel = applicantType === 'task_force' ? 'Task Force applicant' : applicantType ? `${applicantType === 'both' ? 'Operator and Driver' : applicantType[0].toUpperCase() + applicantType.slice(1)} applicant` : 'Applicant category not specified';
    meta.textContent = `${applicantLabel} · Member ID: ${request.requested_member_id || 'Not provided'} · Submitted ${new Date(request.created_at).toLocaleString()}`;
    const actions = document.createElement('div'); actions.className = 'request-actions';
    const select = document.createElement('select'); select.setAttribute('aria-label','Account role after approval');
    ['member','task_force'].forEach(role => { const option=document.createElement('option');option.value=role;option.textContent=roleNames[role];select.append(option); });
    if (applicantType === 'task_force') select.value = 'task_force';
    const approve=document.createElement('button');approve.className='approve-button';approve.textContent='Approve';approve.addEventListener('click',()=>review(request,select.value,true,approve,reject));
    const reject=document.createElement('button');reject.className='reject-button';reject.textContent='Decline';reject.addEventListener('click',()=>review(request,'member',false,approve,reject));
    actions.append(select,approve,reject);card.append(main,meta,buildDetails(request),actions);return card;
  }


  async function sendDecisionEmail(requestId) {
    const { error } = await client.functions.invoke('send-registration-decision-email', { body: { request_id: requestId } });
    if (error) throw error;
  }

  async function loadEmailRetries() {
    const { data, error } = await client.from('access_requests')
      .select('id,email,full_name,status,decision_email_status,decision_email_error,reviewed_at')
      .in('status', ['approved','rejected'])
      .in('decision_email_status', ['not_sent','failed'])
      .order('reviewed_at', { ascending: false }).limit(20);
    retryList.replaceChildren();
    if (error || !data?.length) { retryPanel.classList.add('hidden'); return; }
    retryPanel.classList.remove('hidden');
    data.forEach(item => {
      const card = document.createElement('article'); card.className = 'request-card email-retry-card';
      const summary = document.createElement('div');
      const title = document.createElement('h3'); title.textContent = item.full_name || 'Applicant';
      const email = document.createElement('p'); email.textContent = item.email;
      const state = document.createElement('p'); state.className = 'email-retry-error';
      state.textContent = item.decision_email_error || (item.status === 'approved' ? 'Approved' : 'Rejected') + ' — confirmation email not sent yet.';
      summary.append(title,email,state);
      const retry = document.createElement('button'); retry.className = 'retry-email-button'; retry.type = 'button'; retry.textContent = 'Retry email';
      retry.addEventListener('click', async () => {
        retry.disabled = true; retry.textContent = 'Sending…';
        try { await sendDecisionEmail(item.id); message.textContent = 'Confirmation email sent to ' + item.email + '.'; message.className = 'message success'; }
        catch (sendError) { message.textContent = sendError.message || 'Could not send the confirmation email. Check Supabase email setup.'; message.className = 'message error'; }
        await loadEmailRetries();
      });
      card.append(summary,retry); retryList.append(card);
    });
  }
  async function review(request, role, approve, approveButton, rejectButton) {
    const confirmed = await window.confirmRoleAction({title: approve ? 'Approve this request?' : 'Decline this request?',message: approve ? `Are you sure you want to approve ${request.full_name || 'this applicant'} as ${roleNames[role]}?` : `Are you sure you want to decline the request from ${request.full_name || 'this applicant'}?`,confirmLabel: approve ? 'Approve request' : 'Decline request',danger: !approve});
    if (!confirmed) return;
    message.className = 'message';
    approveButton.disabled = true; rejectButton.disabled = true;
    const { error } = await client.rpc('admin_review_access_request',{p_request_id:request.id,p_role:role,p_approve:approve});
    if (error) { message.textContent = error.message; message.className = 'message error'; approveButton.disabled=false; rejectButton.disabled=false; window.showRoleNotice('The request could not be updated. Please try again.', 'error'); return; }
    await loadRequests();
    try {
      await sendDecisionEmail(request.id);
      await loadEmailRetries();
      message.textContent = `Request ${approve ? 'approved' : 'declined'} and confirmation email sent.`;
      message.className = 'message success';
      window.showRoleNotice(`Request ${approve ? 'approved' : 'declined'} successfully. Notification email sent to ${request.email}.`);
    } catch (emailError) {
      message.textContent = `Request ${approve ? 'approved' : 'declined'}, but the confirmation email was not sent. ` + (emailError.message || 'Set up the email service, then retry below.');
      message.className = 'message error';
      window.showRoleNotice(`Request ${approve ? 'approved' : 'declined'} successfully. The notification email could not be sent.`, 'warning');
      await loadEmailRetries();
    }
  }
  loadRequests();
})();
