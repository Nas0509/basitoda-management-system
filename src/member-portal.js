(() => {
  const config=window.BASITODA_CONFIG||{},rules=window.BASITODA_RULES,ACTIVE_MEMBER_THRESHOLD=rules.annualActiveButawThreshold;let client,user,member;
  const $=selector=>document.querySelector(selector);
  function showError(error){$('#loadingTitle').textContent='Could not load your account';$('#loadingMessage').textContent=error?.message||'Check your connection and try again.';$('#loadingCard').classList.remove('hidden');}
  const localDate=()=>{const now=new Date();return new Date(now.getTime()-now.getTimezoneOffset()*60000).toISOString().slice(0,10);};
  function setProfilePhoto(url){const preview=$('#memberPhotoPreview'),idPhoto=$('#memberIdPhoto'),empty=$('#memberPhotoEmpty'),placeholder=$('#memberIdPhotoLabel');if(!url){preview.hidden=true;idPhoto.hidden=true;empty.hidden=false;placeholder.classList.remove('hidden');return;}preview.onload=()=>{preview.hidden=false;empty.hidden=true;};preview.onerror=()=>{preview.hidden=true;empty.hidden=false;};idPhoto.onload=()=>{idPhoto.hidden=false;placeholder.classList.add('hidden');};idPhoto.onerror=()=>{idPhoto.hidden=true;placeholder.classList.remove('hidden');};preview.hidden=false;idPhoto.hidden=false;preview.src=url;idPhoto.src=url;}
  const memberViews=['overview','account','id','butaw','requests'];
  function setMemberView(view,updateHash=true){if(!memberViews.includes(view))view='overview';document.querySelectorAll('[data-member-panel]').forEach(panel=>{const active=panel.dataset.memberPanel===view;panel.hidden=!active;panel.classList.toggle('hidden',!active);panel.classList.toggle('active',active);});document.querySelectorAll('.member-sidebar-nav [data-member-view]').forEach(button=>{if(button.dataset.memberView===view)button.setAttribute('aria-current','page');else button.removeAttribute('aria-current');});if(updateHash&&location.hash!=='#'+view)history.replaceState(null,'','#'+view);}
  function initNavigation(){document.querySelectorAll('[data-member-view]').forEach(button=>button.addEventListener('click',()=>{setMemberView(button.dataset.memberView);if(window.matchMedia('(max-width: 600px)').matches)window.scrollTo(0,0);}));window.addEventListener('hashchange',()=>setMemberView(location.hash.slice(1)||'overview',false));setMemberView(location.hash.slice(1)||'overview',false);}
  function initMobileMenu() {
    const sidebar = $('.member-sidebar');
    const panel = $('#memberSidebarContent');
    const toggle = $('#memberMobileMenuToggle');
    const profileToggle = $('#memberProfileToggle');
    const profilePopover = $('#memberProfilePopover');
    const media = window.matchMedia('(max-width: 600px)');

    function setOpen(open) {
      panel.hidden = media.matches && !open;
      toggle.setAttribute('aria-expanded', String(media.matches && open));
      toggle.setAttribute('aria-label', media.matches && open ? 'Close navigation menu' : 'Open navigation menu');
      if (!open) {
        profileToggle.setAttribute('aria-expanded', 'false');
        profilePopover.hidden = true;
      }
    }

    setOpen(false);
    toggle.addEventListener('click', () => setOpen(panel.hidden));
    sidebar.querySelectorAll('[data-member-view]').forEach(button => {
      button.addEventListener('click', () => { if (media.matches) setOpen(false); });
    });
    document.addEventListener('click', event => {
      if (media.matches && !sidebar.contains(event.target)) setOpen(false);
    });
    document.addEventListener('keydown', event => {
      if (!media.matches || event.key !== 'Escape' || panel.hidden || !profilePopover.hidden) return;
      setOpen(false);
      toggle.focus();
    });
    media.addEventListener('change', () => setOpen(false));
  }
  function initProfileMenu(){const menu=$('#memberProfileMenu'),toggle=$('#memberProfileToggle'),popover=$('#memberProfilePopover');function setOpen(open){toggle.setAttribute('aria-expanded',String(open));popover.hidden=!open;}toggle.addEventListener('click',()=>setOpen(toggle.getAttribute('aria-expanded')!=='true'));document.addEventListener('click',event=>{if(!menu.contains(event.target))setOpen(false);});document.addEventListener('keydown',event=>{if(event.key==='Escape'&&toggle.getAttribute('aria-expanded')==='true'){setOpen(false);toggle.focus();}});$('#memberLogout').addEventListener('click',async()=>{const confirmed=await window.confirmRoleAction({title:'Sign out?',message:'Are you sure you want to sign out of your BASITODA account?',confirmLabel:'Sign out',danger:true});if(!confirmed)return;await client.auth.signOut();location.replace('./index.html');});}
  async function renderMember(){
    $('#memberWelcome').textContent='Welcome, '+(member.first_name||'Member');$('#memberRecordMessage').textContent='Your profile is linked to your BASITODA member record.';
    const values=[['Member number',member.id_number],['Member since',member.member_date?new Date(member.member_date+'T00:00:00').toLocaleDateString():'—'],['Full name',[member.first_name,member.middle_initial,member.last_name].filter(Boolean).join(' ')],['License',member.license_number],['Contact',member.contact_number],['Address',member.address],['Assigned terminal',member.area],['Account email',user.email]];
    const details=$('#memberRecordDetails');details.replaceChildren();for(const [label,value]of values){const item=document.createElement('div');item.className='member-info-item';const term=document.createElement('span');term.textContent=label;const text=document.createElement('strong');text.textContent=value||'—';item.append(term,text);details.append(item);}
    const year=new Date().getFullYear(),paid=Number(member.butaw_year)===year?Number(member.butaw_paid_amount||0):0,active=paid>=ACTIVE_MEMBER_THRESHOLD;
    const fullName=[member.first_name,member.middle_initial,member.last_name].filter(Boolean).join(' ')||'BASITODA Member';    $('#memberSidebarName').textContent=fullName;$('#memberSidebarInitials').textContent=fullName.split(/\s+/).filter(Boolean).slice(0,2).map(part=>part[0]).join('').toUpperCase()||'M';
    const titleCase=value=>String(value||'').trim().toLocaleLowerCase().replace(/(^|[\s'-])([a-z])/g,(_,separator,letter)=>separator+letter.toLocaleUpperCase());
    const lastName=titleCase(member.last_name),firstName=titleCase(member.first_name),middleInitial=String(member.middle_initial||'').trim().replace(/\./g,'').charAt(0).toLocaleUpperCase();
    const idDisplayName=[lastName?(firstName?lastName+', '+firstName:lastName):firstName,middleInitial?middleInitial+'.':''].filter(Boolean).join(' ');
    $('#memberIdName').textContent=idDisplayName||'BASITODA Member';$('#memberIdNumber').textContent=member.id_number||'Not assigned';$('#memberIdArea').textContent=member.area||'Not assigned';$('#memberIdBodyNumber').textContent=member.body_number||'—';$('#memberIdBackBodyNumber').textContent=member.body_number||'—';$('#memberIdPosition').textContent=member.member_position||'BASITODA MEMBER';$('#memberIdBackPosition').textContent=member.member_position||'—';$('#memberIdBackArea').textContent=member.area||'—';$('#memberIdBackNumber').textContent=member.id_number||'—';$('#memberIdAddress').textContent=member.address||'—';$('#memberIdContact').textContent=member.contact_number||'—';$('#memberIdLicense').textContent=member.license_number||'—';
    const issuedDate=member.member_date?new Date(member.member_date+'T00:00:00'):new Date();const expiryDate=new Date(issuedDate);expiryDate.setFullYear(expiryDate.getFullYear()+1);
    $('#memberIdIssued').textContent=issuedDate.toLocaleDateString();$('#memberIdValid').textContent=expiryDate.toLocaleDateString();
    const qr=$('#memberIdQr');qr.replaceChildren();if(member.id_number&&window.QRCode)new QRCode(qr,{text:JSON.stringify({id_number:member.id_number}),width:108,height:108,correctLevel:QRCode.CorrectLevel.M});
    if(member.photo_path){const signed=await client.storage.from('member-photos').createSignedUrl(member.photo_path,3600);setProfilePhoto(signed.data?.signedUrl||'');}else setProfilePhoto('');
    $('#membershipBadge').textContent=active?'Active member':'Inactive member';$('#membershipBadge').className='membership-badge '+(active?'active':'inactive');$('#memberButawTotal').textContent='PHP '+paid;$('#memberButawRemaining').textContent=active?'Active; daily payments continue':'PHP '+(ACTIVE_MEMBER_THRESHOLD-paid)+' to active status';$('#memberButawBar').style.width=Math.min(100,paid/ACTIVE_MEMBER_THRESHOLD*100)+'%';$('.member-butaw-track').setAttribute('aria-valuenow',String(Math.min(ACTIVE_MEMBER_THRESHOLD,paid)));
    $('#overviewToday').textContent=new Date(localDate()+'T00:00:00').toLocaleDateString(undefined,{month:'short',day:'numeric',year:'numeric'});
    $('#overviewMembershipStatus').textContent=active?'Active':'Inactive';const statusCard=$('#overviewMembershipStatus').closest('article');statusCard.classList.toggle('status-active',active);statusCard.classList.toggle('status-inactive',!active);$('#overviewButawTotal').textContent='PHP '+paid;$('#overviewButawRemaining').textContent='PHP '+Math.max(0,ACTIVE_MEMBER_THRESHOLD-paid);$('#overviewMemberSince').textContent=member.member_date?new Date(member.member_date+'T00:00:00').toLocaleDateString():'—';    await Promise.all([loadPayments(),loadChangeRequests()]);
  }
  async function loadPayments(){const target=$('#memberPaymentHistory');target.replaceChildren();const result=await client.from('member_butaw_payments').select('amount_pesos,payment_date,receipt_reference').eq('member_id',member.id).order('payment_date',{ascending:false}).limit(20);if(result.error){target.textContent='Payment history unavailable.';return;}if(!result.data?.length){target.textContent='No payments recorded yet.';return;}const list=document.createElement('ul');for(const payment of result.data){const li=document.createElement('li');li.textContent=payment.payment_date+' · PHP '+payment.amount_pesos+(payment.receipt_reference?' · Receipt '+payment.receipt_reference:'');list.append(li);}target.append(list);}
  async function loadChangeRequests(){const target=$('#memberChangeHistory');target.replaceChildren();const result=await client.from('member_change_requests').select('status,review_note,requested_at').eq('member_id',member.id).order('requested_at',{ascending:false}).limit(10);if(result.error){target.textContent='Request status is unavailable.';return;}if(!result.data?.length){target.textContent='No profile change requests yet.';return;}const list=document.createElement('ul');for(const request of result.data){const li=document.createElement('li');li.textContent=request.status.toUpperCase()+' · '+new Date(request.requested_at).toLocaleDateString()+(request.review_note?' · '+request.review_note:'');list.append(li);}target.append(list);}
  async function uploadPhoto(event){event.preventDefault();const input=$('#memberPhotoFile'),file=input.files[0],message=$('#memberPhotoMessage'),button=$('#uploadMemberPhoto');if(!file||!member)return;if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>5*1024*1024){message.textContent='Choose a JPG, PNG, or WEBP photo up to 5 MB.';return;}const ext={'image/jpeg':'jpg','image/png':'png','image/webp':'webp'}[file.type],path=user.id+'/profile.'+ext;button.disabled=true;button.textContent='Uploading…';const upload=await client.storage.from('member-photos').upload(path,file,{upsert:true,contentType:file.type});if(upload.error){message.textContent='Upload failed: '+upload.error.message;button.disabled=false;button.textContent='Upload picture';return;}const linked=await client.rpc('set_my_member_photo',{p_photo_path:path});if(linked.error){message.textContent='Photo uploaded but could not be linked: '+linked.error.message;button.disabled=false;button.textContent='Upload picture';return;}if(member.photo_path&&member.photo_path!==path)await client.storage.from('member-photos').remove([member.photo_path]);member.photo_path=path;const signed=await client.storage.from('member-photos').createSignedUrl(path,3600);setProfilePhoto(signed.data?.signedUrl||'');message.textContent='Profile photo saved.';button.disabled=false;button.textContent='Update picture';input.value='';}
  async function submitChange(event){event.preventDefault();const form=event.currentTarget,message=$('#memberChangeMessage');if(!member){message.textContent='Your linked member record is not available.';return;}const proposed={};for(const key of ['first_name','last_name','middle_initial','license_number','address','contact_number','area']){const value=form.elements.namedItem(key).value.trim();if(value&&value!==String(member[key]||''))proposed[key]=value;}if(!Object.keys(proposed).length){message.textContent='Enter at least one change that differs from your current details.';return;}const result=await client.from('member_change_requests').insert({member_id:member.id,user_id:user.id,proposed_changes:proposed});if(result.error){message.textContent='Request could not be sent: '+result.error.message;return;}form.reset();message.textContent='Sent to Admin for review.';window.showRoleNotice('Your profile change request was sent successfully.');await loadChangeRequests();}
  async function init() {
    if (!window.supabase || !config.supabaseUrl || !config.supabaseAnonKey) {
      throw new Error('Supabase is not configured.');
    }
    client = window.supabase.createClient(config.supabaseUrl, config.supabaseAnonKey);
    const auth = await client.auth.getUser();
    user = auth.data.user;
    if (auth.error || !user) { location.replace('./index.html'); return; }

    const profile = await client.from('profiles').select('role,account_status')
      .eq('user_id', user.id).maybeSingle();
    if (profile.error || profile.data?.account_status !== 'approved') {
      await client.auth.signOut();
      location.replace('./index.html');
      return;
    }
    if (profile.data.role !== 'member') { location.replace('./dashboard.html'); return; }

    const record = await client.from('members')
      .select('id,member_date,id_number,first_name,middle_initial,last_name,body_number,member_position,license_number,address,contact_number,area,butaw_year,butaw_paid_amount,photo_path')
      .eq('auth_user_id', user.id).maybeSingle();
    const issue = record.error ? 'unverified' : rules.memberAccessIssue(record.data?.member_date);
    if (issue) {
      await client.auth.signOut();
      location.replace('./index.html?membership=' + issue);
      return;
    }

    member = record.data;
    initNavigation();
    initMobileMenu();
    $('#memberEmail').textContent = user.email || '';
    initProfileMenu();
    $('#memberPhotoForm').addEventListener('submit', uploadPhoto);
    $('#memberChangeRequestForm').addEventListener('submit', submitChange);
    $('#loadingCard').classList.add('hidden');
    $('#memberMain').classList.remove('hidden');
    await renderMember();
  }

  window.addEventListener('pageshow', event => {
    if (event.persisted) location.reload();
  });
  init().catch(showError);
})();
