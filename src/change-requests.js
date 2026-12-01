(() => {
  const config=window.BASITODA_CONFIG||{};let client;
  const message=document.querySelector('#changePageMessage'),list=document.querySelector('#changeRequestsList');
  const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  async function init(){
    if(!window.supabase||!config.supabaseUrl||!config.supabaseAnonKey){message.textContent='Supabase is not configured.';return;}
    client=window.supabase.createClient(config.supabaseUrl,config.supabaseAnonKey);
    const auth=await client.auth.getUser();if(!auth.data.user){location.replace('./index.html');return;}
    const profile=await client.from('profiles').select('role,account_status').eq('user_id',auth.data.user.id).maybeSingle();
    if(profile.error||profile.data?.role!=='admin'||profile.data?.account_status!=='approved'){location.replace('./dashboard.html');return;}
    document.querySelector('#roleApp').classList.remove('hidden');
    window.initRoleShell({client,email:auth.data.user.email||'',name:auth.data.user.user_metadata?.full_name||'Admin',caption:'Administrator'});
    await load();
  }
  async function load(){
    message.textContent='Loading requests…';list.replaceChildren();
    const result=await client.from('member_change_requests').select('id,member_id,user_id,proposed_changes,status,requested_at,review_note,members(id_number,first_name,last_name)').eq('status','pending').order('requested_at',{ascending:true});
    if(result.error){message.textContent='Could not load requests. Confirm Migration 10 is applied.';return;}
    if(!result.data?.length){message.textContent='No pending member change requests.';return;}
    message.textContent=result.data.length+' request'+(result.data.length===1?'':'s')+' waiting for review.';
    for(const request of result.data){
      const card=document.createElement('article');card.className='change-request-card';
      const member=request.members||{};const pairs=Object.entries(request.proposed_changes||{}).map(([key,value])=>`<div><span>${esc(key.replaceAll('_',' '))}</span><strong>${esc(value)}</strong></div>`).join('');
      card.innerHTML=`<header><div><h2>${esc([member.first_name,member.last_name].filter(Boolean).join(' ')||'Member')}</h2><p>ID ${esc(member.id_number||'—')} · Requested ${new Date(request.requested_at).toLocaleString()}</p></div><span class="change-pending">PENDING</span></header><div class="change-diff">${pairs}</div><label class="change-note-label">Admin note (optional)<textarea rows="2" maxlength="500" placeholder="Add a note for the member"></textarea></label><div class="change-request-actions"><button class="approve-change" type="button">Approve changes</button><button class="reject-change" type="button">Decline</button></div><p class="change-card-message" role="status"></p>`;
      const cardMessage=card.querySelector('.change-card-message');
      async function review(approve,button){const action=approve?'approve':'decline';const confirmed=await window.confirmRoleAction({title:approve?'Approve this change request?':'Decline this change request?',message:`Are you sure you want to ${action} the profile changes requested by ${[member.first_name,member.last_name].filter(Boolean).join(' ')||'this member'}?`,confirmLabel:approve?'Approve changes':'Decline request',danger:!approve});if(!confirmed)return;button.disabled=true;cardMessage.textContent='Saving decision…';const response=await client.rpc('admin_review_member_change_request',{p_request_id:request.id,p_approve:approve,p_review_note:card.querySelector('textarea').value.trim()||null});if(response.error){cardMessage.textContent='Could not save: '+response.error.message;button.disabled=false;window.showRoleNotice('The change request could not be updated. Please try again.','error');return;}card.remove();const remaining=list.querySelectorAll('.change-request-card').length;message.textContent=remaining?remaining+' request(s) still waiting for review.':'All requests have been reviewed.';window.showRoleNotice(`Profile change request ${approve?'approved':'declined'} successfully.`);}
      card.querySelector('.approve-change').addEventListener('click',event=>review(true,event.currentTarget));card.querySelector('.reject-change').addEventListener('click',event=>review(false,event.currentTarget));list.append(card);
    }
  }
  init().catch(error=>{message.textContent='Could not load change requests: '+(error.message||'Please retry.');});
})();
