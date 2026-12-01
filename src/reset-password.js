(() => {
  const config=window.BASITODA_CONFIG||{};
  const message=document.querySelector('#resetMessage');
  const form=document.querySelector('#resetForm');
  const back=document.querySelector('#backToLogin');
  const button=document.querySelector('#savePassword');
  if(!window.supabase||!config.supabaseUrl||config.supabaseUrl.includes('YOUR_PROJECT_REF')||!config.supabaseAnonKey||config.supabaseAnonKey.includes('YOUR_SUPABASE_')){message.textContent='Supabase is not configured.';back.classList.remove('hidden');return;}
  const client=window.supabase.createClient(config.supabaseUrl,config.supabaseAnonKey,{auth:{detectSessionInUrl:false}});
  let recoveryReady=false;
  function showForm(){recoveryReady=true;message.textContent='Enter a new password for your BASITODA account.';form.classList.remove('hidden');back.classList.add('hidden');}
  function showError(text){message.textContent=text;back.classList.remove('hidden');}
  client.auth.onAuthStateChange((event,session)=>{if(event==='PASSWORD_RECOVERY'||(event==='SIGNED_IN'&&session))showForm();});
  async function establishRecoverySession(){
    const query=new URLSearchParams(location.search);
    const hash=new URLSearchParams(location.hash.replace(/^#/,''));
    const errorDescription=query.get('error_description')||hash.get('error_description');
    if(errorDescription)throw new Error(errorDescription);
    const code=query.get('code');
    if(code){const {error}=await client.auth.exchangeCodeForSession(code);if(error)throw error;history.replaceState({},document.title,location.pathname);showForm();return;}
    const tokenHash=query.get('token_hash')||hash.get('token_hash');
    const otpType=query.get('type')||hash.get('type');
    if(tokenHash&&otpType==='recovery'){const {error}=await client.auth.verifyOtp({token_hash:tokenHash,type:'recovery'});if(error)throw error;history.replaceState({},document.title,location.pathname);showForm();return;}
    const accessToken=hash.get('access_token');
    const refreshToken=hash.get('refresh_token');
    if(accessToken&&refreshToken){const {error}=await client.auth.setSession({access_token:accessToken,refresh_token:refreshToken});if(error)throw error;history.replaceState({},document.title,location.pathname);showForm();return;}
    const {data,error}=await client.auth.getSession();
    if(error)throw error;
    if(data.session)showForm();
    else setTimeout(()=>{if(!recoveryReady)showError('No valid recovery link was received. Return to sign-in and request a fresh link.');},5000);
  }
  establishRecoverySession().catch(error=>showError(error.message||'This recovery link is invalid or expired. Request a new one.'));
  form.addEventListener('submit',async event=>{
    event.preventDefault();
    const next=document.querySelector('#newPassword').value;
    const confirm=document.querySelector('#confirmPassword').value;
    if(next.length<8){message.textContent='Use at least 8 characters.';return;}
    if(next!==confirm){message.textContent='The passwords do not match.';return;}
    button.disabled=true;button.textContent='Saving…';
    const {error}=await client.auth.updateUser({password:next});
    if(error){message.textContent=error.message;button.disabled=false;button.textContent='Save new password';return;}
    await client.auth.signOut();form.classList.add('hidden');back.classList.remove('hidden');message.textContent='Password changed. Return to sign in with your new password.';
  });
})();
