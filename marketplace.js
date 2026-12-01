const API='https://osopgsqmlhwujatflogv.supabase.co',KEY='sb_publishable_dTYMxBXizdTMOaYp5u79Yw_VkYEDZgN';let session=null;try{session=JSON.parse(sessionStorage.getItem('fixam.session')||'null')}catch{}function saveSession(s){session=s;try{if(s)sessionStorage.setItem('fixam.session',JSON.stringify(s));else sessionStorage.removeItem('fixam.session')}catch{}}async function signOut(){try{if(session)await req('/auth/v1/logout','POST')}catch{}finally{saveSession(null);showHome()}}const modal=document.getElementById('modal'),content=document.getElementById('content');const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));let sessionRefresh;
async function refreshSession() {
  if (!session?.expires_at || session.expires_at > Date.now()/1000+60) return;
  if (!sessionRefresh) {
    const previous = session;
    sessionRefresh = req('/auth/v1/token?grant_type=refresh_token','POST',{refresh_token:previous.refresh_token})
      .then(result=>{if (session === previous) saveSession(result)})
      .catch(()=>{if (session === previous) saveSession(null);throw Error('Session expired. Please sign in again.')})
      .finally(()=>{sessionRefresh = null});
  }
  await sessionRefresh;
}
async function req(path,method='GET',body,overrideToken){if(!path.startsWith('/auth/'))await refreshSession();const accessToken=overrideToken===undefined?session?.access_token:overrideToken;const r=await fetch(API+path,{method,headers:{apikey:KEY,...(accessToken?{Authorization:'Bearer '+accessToken}:{}),'Content-Type':'application/json',Prefer:'return=representation'},...(body?{body:JSON.stringify(body)}:{})});const raw=await r.text();const d=raw?JSON.parse(raw):null;if(!r.ok)throw Object.assign(Error(d?.message||d?.msg||d?.error_description||'Request failed'),{status:r.status,code:d?.error_code||d?.code});return d}function show(html){content.innerHTML=html;if(!modal.open)modal.showModal()}function form(html,fn){show('<form>'+html+'<button>Continue</button></form><p role="alert" id="error"></p>');content.querySelector('form').onsubmit=async e=>{e.preventDefault();const b=e.target.querySelector('button:last-of-type');b.disabled=true;try{await fn(Object.fromEntries(new FormData(e.target)))}catch(err){const el=document.getElementById('error');if(el)el.textContent=err.message}finally{b.disabled=false}}}function registrationPhone(value) {
  const number = value.trim().replace(/[\s().-]/g, '');
  if (/^0[235]\d{8}$/.test(number)) return '+233'+number.slice(1);
  if (/^\+233[235]\d{8}$/.test(number)) return number;
  if (!number.startsWith('+233') && /^\+[1-9]\d{7,14}$/.test(number)) return number;
  throw Error('Enter a phone number in Ghana format (024 123 4567) or with its international country code.');
}

async function login(next = board) {
  show('<p id="authLoading" role="status">Loading sign-in options…</p>');
  const loading = document.getElementById('authLoading');
  const settings = await req('/auth/v1/settings').catch(()=>null);
  if (!loading.isConnected || !modal.open) return;
  if (settings?.external?.phone) phoneLogin(next);
  else emailLogin(next);
}

function phoneLogin(next) {
  form('<h2>Welcome to FixAm</h2><label for="smsMode">Action</label>'+
    '<select id="smsMode" name="mode"><option value="signup">Create account</option><option value="login">Sign in</option></select>'+
    '<label for="smsPhone">Phone number</label><input id="smsPhone" name="phone" type="tel" autocomplete="tel" maxlength="25" required placeholder="024 123 4567">'+
    '<div id="smsEmailField"><label for="smsEmail">Contact email (optional)</label><input id="smsEmail" name="email" type="email" autocomplete="email"></div>'+
    '<button type="button" id="useEmail">Sign in with email instead</button>', async data => {
      const phone = registrationPhone(data.phone);
      const signup = data.mode === 'signup';
      const email = data.email?.trim();
      const request = {phone,channel:'sms',create_user:signup};
      if (signup && email) request.data = {contact_email:email};
      await req('/auth/v1/otp','POST',request);
      enterSmsCode(next,request);
    });
  document.getElementById('smsMode').onchange = event => {
    const signup = event.target.value === 'signup';
    document.getElementById('smsEmailField').hidden = !signup;
    document.getElementById('smsEmail').disabled = !signup;
  };
  document.getElementById('useEmail').onclick = () => emailLogin(next,true);
}

function enterSmsCode(next, request) {
  form('<h2>Enter your confirmation code</h2><p>We sent an SMS to '+esc(request.phone)+'.</p>'+
    '<label for="smsCode">Code</label><input id="smsCode" name="code" autocomplete="one-time-code" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" required>'+
    '<button type="button" id="changePhone">Change number</button> '+
    '<button type="button" id="resendSms" disabled>Resend code</button>', async data => {
      const verified = await req('/auth/v1/verify','POST',{type:'sms',phone:request.phone,token:data.code});
      if (!verified?.access_token) throw Error('The code did not sign you in. Please try again.');
      saveSession(verified);
      await ready(next);
    });
  const resend = document.getElementById('resendSms');
  const allowResend = () => setTimeout(()=>{resend.disabled = false},60000);
  allowResend();
  resend.onclick = async () => {
    resend.disabled = true;
    const error = document.getElementById('error');
    error.textContent = '';
    try {
      await req('/auth/v1/otp','POST',request);
      if (resend.isConnected) error.textContent = 'A new code was sent.';
      allowResend();
    } catch (e) {
      if (resend.isConnected) error.textContent = e.message;
      resend.disabled = false;
    }
  };
  document.getElementById('changePhone').onclick = () => phoneLogin(next);
}

function emailLogin(next, signInOnly = false) {
  form('<h2>Welcome to FixAm</h2>'+(signInOnly ? '<input type="hidden" id="authMode" name="mode" value="login"><button type="button" id="useSms">Use phone number</button>' :
    '<label for="authMode">Action</label><select id="authMode" name="mode"><option value="login">Sign in</option><option value="signup">Create account</option></select>')+
    '<label for="authEmail">Email</label><input id="authEmail" name="email" type="email" autocomplete="email" required>'+
    '<label for="authPassword">Password</label><input id="authPassword" name="password" type="password" minlength="8" required><button type="button" id="forgotPassword">Forgot password?</button><button type="button" onclick="openHelpFromModal()">Help &amp; Support</button>'+
    '<div id="registrationPhoneField" hidden><label for="authPhone">Phone number</label>'+
    '<input id="authPhone" name="phone" type="tel" autocomplete="tel" inputmode="tel" maxlength="25" placeholder="024 123 4567 or +233 24 123 4567" disabled></div>',
    async data => {
      const credentials = {email:data.email,password:data.password};
      const signup = data.mode === 'signup';
      if (signup) credentials.data = {contact_phone:registrationPhone(data.phone)};
      saveSession(await req(signup?'/auth/v1/signup':'/auth/v1/token?grant_type=password','POST',credentials));
      if (!session?.access_token) {
        saveSession(null);
        show('<h2>Check your email</h2><p>Confirm your account, then sign in.</p><button id="confirmSignIn">Sign in</button>');
        document.getElementById('confirmSignIn').onclick = () => login(next);
        return;
      }
      await ready(next);
    });
  const mode = document.getElementById('authMode');
  const phone = document.getElementById('authPhone');
  const password = document.getElementById('authPassword');
  const updateMode = () => {
    const signup = mode.value === 'signup';
    document.getElementById('registrationPhoneField').hidden = !signup;
    phone.disabled = !signup;
    phone.required = signup;
    password.autocomplete = signup ? 'new-password' : 'current-password';
    document.getElementById('forgotPassword').hidden = signup;
  };
  mode.onchange = updateMode;
  document.getElementById('forgotPassword').onclick = () => requestPasswordReset(next,document.getElementById('authEmail').value);
  if (signInOnly) document.getElementById('useSms').onclick = () => phoneLogin(next);
  updateMode();
}
function requestPasswordReset(next = board, email = '') {
  form('<h2>Reset your password</h2>'+
    '<label for="resetEmail">Email address</label><input id="resetEmail" name="email" type="email" autocomplete="email" required value="'+esc(email)+'">'+
    '<button type="button" id="resetSignIn">Back to sign in</button>',async data=>{
      try {
        await req('/auth/v1/recover','POST',{email:data.email.trim()},null);
      } catch (error) {
        if (error.code !== 'user_not_found') {
          throw Error(error.status === 429 ? 'Please wait a few minutes before requesting another link.'
            : 'FixAm could not send a reset link right now. Please try again later.');
        }
      }
      show('<h2>Check your email</h2><p>If there’s a FixAm account for this address, you’ll receive a password reset link.</p>'+
        '<button type="button" id="resetSignIn">Back to sign in</button>');
      document.getElementById('resetSignIn').onclick = () => login(next);
    });
  document.getElementById('resetSignIn').onclick = () => login(next);
  content.querySelector('button:last-of-type').textContent = 'Send reset link';
}

function invalidRecoveryLink() {
  show('<h2>Email link unavailable</h2><p>This link is invalid or has expired.</p>'+
    '<button type="button" onclick="requestPasswordReset()">Request password reset</button> '+
    '<button type="button" onclick="login()">Sign in</button>');
}

async function handlePasswordRecovery() {
  const params = new URLSearchParams(window.location.hash.slice(1));
  const recovery = params.get('type') === 'recovery';
  const authError = params.has('error') && params.has('error_code');
  if (!recovery && !authError) return;
  const recoveryToken = params.get('access_token');
  // Remove authentication data from the address bar before displaying any UI.
  history.replaceState(history.state,'',location.pathname+location.search);
  if (authError || !recoveryToken) return invalidRecoveryLink();

  show('<p id="recoveryLoading" role="status">Checking reset link…</p>');
  const loading = document.getElementById('recoveryLoading');
  let user;
  try { user = await req('/auth/v1/user','GET',undefined,recoveryToken); }
  catch {
    if (loading.isConnected && modal.open) invalidRecoveryLink();
    return;
  }
  if (!loading.isConnected || !modal.open) return;
  form('<h2>Set a new password</h2><p>Resetting password for '+esc(user.email)+'.</p>'+
    '<label for="newPassword">New password</label><input id="newPassword" name="password" type="password" autocomplete="new-password" minlength="8" required>'+
    '<label for="confirmPassword">Confirm new password</label><input id="confirmPassword" name="confirm_password" type="password" autocomplete="new-password" minlength="8" required>',
    async data=>{
      if (data.password.length < 8) throw Error('Use at least eight characters.');
      if (data.password !== data.confirm_password) throw Error('Passwords do not match.');
      try {
        await req('/auth/v1/user','PUT',{password:data.password},recoveryToken);
      } catch (error) {
        if (error.status === 401 || error.status === 403 && ['session_not_found','bad_jwt'].includes(error.code)) {
          invalidRecoveryLink();
          return;
        }
        throw error;
      }
      saveSession(null);
      show('<h2>Password updated</h2><p>Sign in with your new password.</p><button type="button" onclick="login()">Sign in</button>');
      // End the recovery session without delaying the success message.
      void req('/auth/v1/logout?scope=local','POST',undefined,recoveryToken).catch(()=>{});
    });
  content.querySelector('button:last-of-type').textContent = 'Save new password';
}

async function ready(next){if(!session?.access_token)return login(next);try{const p=await req('/rest/v1/profiles?id=eq.'+session.user.id);if(!p.length)return form('<h2>Complete profile</h2><label>Name</label><input name="display_name" required><label>City</label><input name="city" maxlength="100" required>',async d=>{await req('/rest/v1/profiles','POST',{...d,id:session.user.id});await next()});await next()}catch(e){show('<p>'+esc(e.message)+'</p><button onclick="saveSession(null);login()">Sign in again</button>')}}const serviceCatalogue = {
  plumbing: ['Plumbing', ['Leak or blockage','Installation','Water supply','Other']],
  electrical: ['Electrical', ['Power fault','Wiring','Lighting installation','Other']],
  construction: ['General construction', ['New construction','Renovation','Repairs','Other']],
  appliances: ['Appliance repair', ['Diagnosis','Repair','Installation','Other']],
  painting: ['Painting', ['Interior','Exterior','Both','Other']],
  cleaning: ['Cleaning', ['Regular cleaning','Deep cleaning','Move-in or move-out','Other']],
  delivery: ['Delivery', ['Parcel','Furniture','Shopping','Other']],
  it: ['Digital & IT', ['Computer repair','Network setup','Software support','Other']],
  beauty: ['Beauty services', ['Hair','Makeup','Nails','Other']],
  auto: ['Auto repair', ['Diagnostics','Maintenance','Repair','Other']],
  tutoring: ['Tutoring', ['School subjects','Exam preparation','Skills training','Other']],
  property: ['Property maintenance', ['Inspection','Maintenance','Repairs','Other']],
  fashion: ['Fashion design', ['Custom clothing','Alterations','Bridal or occasion wear','Other']],
  events: ['Event planning & decor', ['Event planning','Event decor','Funeral arrangements','Other']],
  movers: ['Movers', ['House move','Office move','Packing and unpacking','Other']],
  handyman: ['Handyman services', ['Furniture assembly','Mounting and installation','Minor repairs','Other']],
  carpentry: ['Carpentry', ['Custom furniture','Doors and frames','Cabinetry and shelving','Woodwork repairs','Other']],
  masonry: ['Masonry', ['Blockwork and bricklaying','Plastering and rendering','Wall repairs','Other']],
  tiling: ['Tiling', ['Floor tiles','Wall tiles','Tile replacement','Regrouting','Other']],
  makeup: ['Makeup artistry', ['Bridal makeup','Event makeup','Makeup lessons','Other']],
  'phone-repair': ['Phone repair', ['Screen replacement','Battery replacement','Charging port repair','Diagnostics','Other']],
  'shoe-repair': ['Shoe repair', ['Sole replacement','Heel repair','Stitching and patching','Shoe restoration','Other']]
};
const serviceGroups = {
  building: {label:'Construction & renovation', photo:2, trades:['construction','masonry','tiling','carpentry','painting']},
  home: {label:'Home services & repairs', photo:0, trades:['plumbing','electrical','appliances','handyman','cleaning','property']},
  moving: {label:'Moving & delivery', photo:14, trades:['movers','delivery']},
  personal: {label:'Beauty & personal care', photo:8, trades:['beauty','makeup']},
  events: {label:'Events', photo:13, trades:['events']},
  fashion: {label:'Fashion', photo:12, trades:['fashion','shoe-repair']},
  auto: {label:'Automotive', photo:9, trades:['auto']},
  tech: {label:'Digital & IT', photo:7, trades:['it','phone-repair']},
  learning: {label:'Education', photo:10, trades:['tutoring']}
};
const categoryLabel = slug => Object.hasOwn(serviceCatalogue, slug) ? serviceCatalogue[slug][0] : slug;
const tradeOption = slug => '<option value="'+slug+'">'+esc(categoryLabel(slug))+'</option>';
const opts = Object.values(serviceGroups).map(({label,trades}) =>
  '<optgroup label="'+esc(label)+'">'+trades.map(tradeOption).join('')+'</optgroup>').join('');
const serviceQuestions = Object.fromEntries(Object.entries(serviceCatalogue).map(([slug,[,questions]]) => [slug,questions]));
const tradesFor = profile => [profile.category,...(profile.additional_trades || [])].filter(Boolean);
const tradeLabels = profile => tradesFor(profile).map(categoryLabel).join(', ');

// Photo indices refer to the original four-by-four image sheet.
for (const [group,{label,photo:index}] of Object.entries(serviceGroups)) {
  const tile = document.createElement('button');
  tile.type = 'button';
  tile.className = 'tile';
  tile.dataset.category = group;
  const photo = document.createElement('span');
  photo.className = 'tile-photo';
  photo.setAttribute('aria-hidden','true');
  photo.style.setProperty('--photo-x', (index % 4)*100/3+'%');
  photo.style.setProperty('--photo-y', Math.floor(index/4)*100/3+'%');
  const name = document.createElement('span');
  name.className = 'tile-name';
  name.textContent = label;
  tile.append(photo,name);
  tile.onclick = () => browseTrades(group);
  document.getElementById('categories').append(tile);
}

function browseTrades(group) {
  const {label,trades} = serviceGroups[group];
  show('<h2>'+esc(label)+'</h2><div class="trade-list">'+trades.map(trade=>
    '<button type="button" data-trade="'+trade+'"><strong>'+esc(categoryLabel(trade))+'</strong><span>'+
    serviceQuestions[trade].slice(0,2).map(esc).join(' · ')+'</span></button>').join('')+'</div>');
  for (const button of content.querySelectorAll('[data-trade]')) {
    button.onclick = () => ready(() => post({group,trade:button.dataset.trade}));
  }
}

function checkContact(s){if(/[\w.+-]+@[\w.-]+\.[a-z]{2,}/i.test(s)||/(?:https?:\/\/|www\.|wa\.me\/|t\.me\/|whatsapp\.com|telegram\.me)/i.test(s)||/(?:^|[^\d])(?:\+?233[\s().-]*|0)[235][\s().-]*\d(?:[\s().-]*\d){7}(?!\d)/.test(s))throw Error('Please remove phone numbers, email addresses or external links and keep communication inside FixAm.');}
function post({group,trade} = {}) {
  form('<h2>Request a service</h2><p>Keep private contact details and exact addresses out of your public request.</p>'+
    '<label for="requestGroup">Category</label><select id="requestGroup" required><option value="">Choose a category</option>'+
    Object.entries(serviceGroups).map(([key,value])=>'<option value="'+key+'">'+esc(value.label)+'</option>').join('')+'</select>'+
    '<label for="requestCategory">Trade or service</label><select name="category" id="requestCategory" required></select>'+
    '<img id="requestTradePhoto" class="request-trade-photo" alt="" hidden>'+
    '<label for="requestType">Specific job</label><select name="workType" id="requestType" required></select>'+
    '<label>When do you need it?</label><select name="urgency"><option>Flexible</option><option>Today</option><option>This week</option><option>Within a month</option></select>'+
    '<label>Region</label><select name="region" required>'+regionOptions()+'</select><label>Town or city</label><input name="city" maxlength="75" required>'+
    '<label>Short title</label><input name="title" maxlength="120" required><label>Estimated budget (GHS)</label><input name="budget" type="number" min="1" step=".01" required>'+
    '<label>Additional details</label><textarea name="description" maxlength="1600" required></textarea>'+
    '<label>Preferred completion date (optional)</label><input name="deadline" type="date">', async data => {
      const {deadline,workType,urgency,region,...job} = data;
      if (!Object.hasOwn(serviceQuestions,job.category) || !serviceQuestions[job.category].includes(workType)) throw Error('Choose a valid trade and specific job.');
      if (!job.city.trim()) throw Error('Enter a town or city.');
      checkContact(job.title+' '+job.description+' '+job.city);
      const budget = Number(job.budget);
      if (!Number.isFinite(budget) || budget <= 0) throw Error('Enter a valid budget.');
      await req('/rest/v1/jobs','POST',{...job,region,city:job.city.trim()+', '+region,
        description:'Service type: '+workType+'\nTiming: '+urgency+'\n'+job.description+(deadline?'\nPreferred completion: '+deadline:''),
        budget,customer_id:session.user.id});
      await board({requestPosted:true});
    });
  const groupField = document.getElementById('requestGroup');
  const tradeField = document.getElementById('requestCategory');
  const jobField = document.getElementById('requestType');
  const photo = document.getElementById('requestTradePhoto');
  const updateJobs = () => {
    const trade = tradeField.value;
    const choices = serviceQuestions[trade] || [];
    photo.hidden = trade !== 'carpentry' && trade !== 'masonry';
    if (!photo.hidden) photo.src = trade+'.webp';
    jobField.disabled = !choices.length;
    jobField.innerHTML = '<option value="">Choose a specific job</option>'+
      choices.map(value=>'<option>'+esc(value)+'</option>').join('');
  };
  const updateTrades = selected => {
    const trades = serviceGroups[groupField.value]?.trades || [];
    tradeField.disabled = !trades.length;
    tradeField.innerHTML = '<option value="">Choose a trade or service</option>'+trades.map(tradeOption).join('');
    if (trades.includes(selected)) tradeField.value = selected;
    else if (trades.length === 1) tradeField.value = trades[0];
    updateJobs();
  };
  groupField.value = group || Object.keys(serviceGroups).find(key=>serviceGroups[key].trades.includes(trade)) || '';
  groupField.onchange = () => updateTrades();
  tradeField.onchange = updateJobs;
  updateTrades(trade);
}
const ghanaRegions = ['Greater Accra','Ashanti','Central','Eastern','Western','Western North','Volta','Oti','Northern','Savannah','North East','Upper East','Upper West','Bono','Bono East','Ahafo'];
const regionOptions = selected => ghanaRegions.map(region =>
  '<option'+(region === selected ? ' selected' : '')+'>'+esc(region)+'</option>').join('');
const normalizeTown = town => town.trim().replace(/\s+/g, ' ').toLowerCase();

function jobLocation(job) {
  const parts = job.city.split(',');
  const suffix = parts.at(-1).trim();
  const legacyRegion = parts.length > 1 && ghanaRegions.includes(suffix) ? suffix : '';
  return { region: job.region || legacyRegion, town: legacyRegion ? parts.slice(0, -1).join(',').trim() : job.city };
}

function coversLocation(profile, region, town = '') {
  if (!region || profile.service_region !== region) return false;
  return !normalizeTown(town) || !profile.service_towns.length ||
    profile.service_towns.some(area => normalizeTown(area) === normalizeTown(town));
}

function providerTitle(profile) {
  return profile.business_name || (categoryLabel(profile.category)+' professional');
}

function coverageLabel(profile) {
  if (!profile.service_region) return 'Coverage not specified';
  return profile.service_region+' · '+(profile.service_towns.join(', ') || 'Entire region');
}

const myProfessional = async () => (await req('/rest/v1/professionals?user_id=eq.'+session.user.id))[0];
const myVerification = async () => (await req('/rest/v1/verification_requests?worker_id=eq.'+session.user.id+'&order=submitted_at.desc&limit=1'))[0];

async function pro() {
  try {
    const [profile, request] = await Promise.all([myProfessional(), myVerification()]);
    const locked = profile?.verified || request?.status === 'pending';
    form('<h2>'+ (profile ? 'Edit professional profile' : 'Become a FixAm professional')+'</h2>'+
      '<p>Set up your public service profile. Professional approval is required before sending quotations.</p>'+
      (locked ? '<p>Profile type, company name and trades are locked during and after review.</p>' : '')+
      '<label for="providerType">Profile type</label><select id="providerType" name="provider_type" required '+(locked?'disabled':'')+'>'+
      '<option value="individual">Individual professional</option><option value="company" '+(profile?.provider_type==='company'?'selected':'')+'>Company</option></select>'+
      '<div id="companyField"><label for="companyName">Public company name</label><input id="companyName" name="business_name" maxlength="120" value="'+esc(profile?.business_name)+'" '+(locked?'disabled':'')+'></div>'+
      '<label for="professionalCategory">Primary trade</label><select id="professionalCategory" name="category" required '+(locked?'disabled':'')+'>'+opts+'</select>'+
      '<details id="extraTrades"><summary>Additional trades</summary><p>Choose up to four additional trades.</p>'+
      Object.entries(serviceCatalogue).map(([slug,[label]])=>'<label><input type="checkbox" value="'+slug+'" '+
        (profile?.additional_trades?.includes(slug)?'checked ':'')+(locked?'disabled':'')+'> '+esc(label)+'</label>').join('')+'</details>'+
      '<label for="professionalBio">Experience</label><textarea id="professionalBio" name="bio" maxlength="1600" required>'+esc(profile?.bio)+'</textarea>'+
      '<label for="coverageRegion">Service region</label><select id="coverageRegion" name="service_region" required><option value="">Choose a Ghana region</option>'+regionOptions(profile?.service_region)+'</select>'+
      '<label for="coverageTowns">Towns or cities served</label><textarea id="coverageTowns" name="service_towns" maxlength="1150" placeholder="Separate towns with commas or new lines">'+esc(profile?.service_towns.join(', '))+'</textarea>'+
      '<p>Leave the towns blank if you serve the entire selected region.</p>', async data => {
      const towns = [...new Map(data.service_towns.split(/[,\n]/).map(town => town.trim().replace(/\s+/g, ' '))
        .filter(Boolean).map(town => [normalizeTown(town), town])).values()];
      if (towns.length > 15 || towns.some(town => town.length > 75)) throw Error('Enter up to 15 towns, with up to 75 characters per town.');
      if (!data.bio.trim()) throw Error('Describe your experience.');
      const updates = {bio:data.bio.trim(), service_region:data.service_region, service_towns:towns};
      if (!locked) {
        const business = data.provider_type === 'company' ? data.business_name.trim() : null;
        if (data.provider_type === 'company' && !business) throw Error('Enter your company name.');
        const additional_trades = [...document.querySelectorAll('#extraTrades input:checked')].map(input=>input.value)
          .filter(trade=>trade !== data.category);
        if (additional_trades.length > 4) throw Error('Choose up to four additional trades.');
        Object.assign(updates, {category:data.category, additional_trades, provider_type:data.provider_type, business_name:business});
      }
      checkContact([updates.bio, updates.business_name, ...towns].join(' '));
      await req('/rest/v1/professionals'+(profile?'?user_id=eq.'+session.user.id:''), profile?'PATCH':'POST',
        profile ? updates : {...updates,user_id:session.user.id});
      await verification();
    });
    const type = document.getElementById('providerType');
    const updateCompany = () => {
      const company = type.value === 'company';
      document.getElementById('companyField').hidden = !company;
      document.getElementById('companyName').required = company;
    };
    if (profile?.category) document.getElementById('professionalCategory').value = profile.category;
    type.onchange = updateCompany;
    updateCompany();
  } catch (e) { show('<p role="alert">'+esc(e.message)+'</p><button onclick="ready(board)">Dashboard</button>'); }
}

async function customerVerification() {
  try {
    await refreshSession();
    const user = await req('/auth/v1/user');
    const phone = user.phone ? '<p>Sign-in phone: '+esc(user.phone.startsWith('+') ? user.phone : '+'+user.phone)+
      (user.phone_confirmed_at ? ' · Confirmed' : ' · Confirmation pending')+'</p>' : '';
    const email = user.email ? '<p>Email: '+esc(user.email)+
      (user.email_confirmed_at ? ' · Confirmed' : ' · Confirmation pending')+'</p>' : '';
    const contact = user.user_metadata?.contact_phone || '';
    show('<h2>Contact &amp; verification</h2>'+phone+email+
      '<p>Private contact number: '+(contact ? esc(contact) : 'Not added')+'</p>'+
      '<button id="editContactPhone">'+(contact ? 'Update phone number' : 'Add phone number')+'</button> '+
      '<button onclick="ready(board)">Dashboard</button>');
    document.getElementById('editContactPhone').onclick = () => editContactPhone(contact);
  } catch (e) { show('<p role="alert">'+esc(e.message)+'</p><button onclick="ready(board)">Dashboard</button>'); }
}

function editContactPhone(current) {
  form('<h2>Private contact number</h2>'+
    '<label for="contactPhone">Phone number</label><input id="contactPhone" name="phone" type="tel" autocomplete="tel" maxlength="25" required value="'+esc(current)+'">'+
    '<button type="button" onclick="customerVerification()">Cancel</button>', async data => {
      const contact_phone = registrationPhone(data.phone);
      await refreshSession();
      await req('/auth/v1/user','PUT',{data:{contact_phone}});
      await customerVerification();
    });
  content.querySelector('button:last-of-type').textContent = 'Save phone number';
}

function jobStatusLabel(job, isCustomer) {
  if (job.safety_hold) return 'On hold for safety review';
  if (job.status === 'open') return isCustomer ? 'Open for quotes' : 'Open';
  if (job.status === 'assigned') return 'Professional hired';
  if (job.status === 'completed') return 'Completed';
  return job.status;
}

const dashboard = document.getElementById('dashboard');
const landing = document.getElementById('landing');

function showHome() {
  modal.close();
  dashboard.hidden = true;
  dashboard.replaceChildren();
  landing.hidden = false;
  window.scrollTo(0, 0);
}

async function board({requestPosted = false} = {}) {
  try {
    const userId = session.user.id;
    const [jobs, assignments, professional, profiles, roles] = await Promise.all([
      req('/rest/v1/jobs?order=created_at.desc&limit=100'),
      req('/rest/v1/assignments?worker_id=eq.'+userId),
      myProfessional(),
      req('/rest/v1/profiles?id=eq.'+userId+'&select=display_name'),
      req('/rest/v1/rpc/dashboard_staff_roles','POST',{})
    ]);
    if (session?.user.id !== userId) return;
    const staff = roles.verification_admin || roles.safety_admin;
    const assigned = new Set(assignments.map(assignment => assignment.job_id));
    const firstName = profiles[0]?.display_name?.trim().split(/\s+/)[0];
    const status = professional?.verified ? 'Approved' : professional ? 'Approval required' : 'Profile setup';
    const progress = professional?.verified ? 'You can send quotes for open jobs.'
      : professional ? 'Check your application and submit any required documents.'
      : 'Add your skills and service area to get started.';
    const returning = !dashboard.hidden;
    const filterIds = ['searchJobs','filterCategory','filterScope'];
    const filterValues = requestPosted ? ['', '', 'mine'] : filterIds.map(id => document.getElementById(id)?.value);
    dashboard.innerHTML = `
      <div class="dash-bar">
        <div class="dash-wrap dash-top">
          <div class="dash-brand">
            <img src="logo.svg" width="38" height="38" alt=""> FixAm
          </div>
          <div class="dash-actions">
            <button type="button" onclick="showHome()" class="dash-quiet">Home</button>
            <details class="dash-account">
              <summary>Account</summary>
              <div class="dash-menu">
                <button type="button" onclick="customerVerification()">Contact &amp; verification</button>
                <button type="button" onclick="customerIdentity()">Customer ID verification</button>
                ${roles.safety_admin ? '' : '<button type="button" onclick="safetyReports()">Trust &amp; Safety</button>'}
                <button type="button" onclick="signOut()">Sign out</button>
              </div>
            </details>
          </div>
        </div>
      </div>
      <main class="dash-wrap dash-main" aria-label="FixAm dashboard">
        <section class="dash-welcome">
          <div><h1 id="dashHeading" tabindex="-1">${firstName ? 'Welcome, '+esc(firstName) : 'Welcome to FixAm'}</h1>
          <p>${staff ? 'Open your review tools below.' : 'Find local help or manage the services you offer.'}</p></div>
          ${staff ? '' : '<button type="button" class="dash-primary" onclick="post()">Request a service</button>'}
        </section>
        <div class="dash-cards">
          ${staff ? `
          ${roles.verification_admin ? `<section class="dash-card">
            <h2>Identity verification</h2>
            <p>Review customer and provider applications.</p>
            <button type="button" class="dash-secondary" onclick="adminReview()">Review portal</button> <button type="button" class="dash-secondary" onclick="supportTickets(true)">Support inbox</button>
          </section>` : ''}
          ${roles.safety_admin ? `<section class="dash-card">
            <h2>Trust &amp; Safety</h2>
            <p>Review reports and manage holds and suspensions.</p>
            <button type="button" class="dash-secondary" onclick="safetyReports()">Safety queue</button>
          </section>` : ''}` : `
          <section class="dash-card">
            <h2>Find a professional</h2>
            <p>Browse approved providers and filter by service, region and town.</p>
            <div class="dash-actions">
              <button type="button" class="dash-secondary" onclick="directory()">Browse professionals</button>
            </div>
          </section>
          <section class="dash-card">
            <div class="dash-card-heading"><h2>Offer services</h2><span class="dash-status">${status}</span></div>
            <p>${progress}</p>
            <div class="dash-actions">
              <button type="button" class="dash-secondary" onclick="pro()">${professional ? 'Edit profile' : 'Become a professional'}</button>
              ${professional ? '<button type="button" class="dash-quiet" onclick="verification()">Professional verification</button><button type="button" class="dash-quiet" onclick="portfolio()">Portfolio</button>' : ''}
            </div>
          </section>`}
        </div>
        <section class="dash-card dash-jobs" aria-labelledby="jobHeading">
          ${requestPosted ? '<p id="requestPosted" class="notice" role="status" tabindex="-1">Request posted. You can track it under My requests.</p>' : ''}
          <div class="dash-card-heading"><h2 id="jobHeading">Jobs</h2><span id="jobCount" role="status"></span></div>
          <div class="dash-filters">
            <div><label for="searchJobs">Search jobs</label><input id="searchJobs" placeholder="Job title or town"></div>
            <div><label for="filterCategory">Category</label><select id="filterCategory"><option value="">All trades</option>${opts}</select></div>
            <div><label for="filterScope">View</label><select id="filterScope">
              <option value="all">All accessible jobs</option><option value="mine">My requests</option>
              <option value="assigned">My assigned work</option><option value="open">Open jobs</option>
              ${professional?.service_region ? '<option value="coverage">Open jobs in my service area</option>' : ''}
            </select></div>
          </div>
          <div id="jobResults"></div>
        </section>
      </main>`;
    function renderJobs() {
      const search = document.getElementById('searchJobs').value.toLowerCase().trim();
      const category = document.getElementById('filterCategory').value;
      const view = document.getElementById('filterScope').value;
      const inView = {
        all: () => true,
        mine: job => job.customer_id === userId,
        assigned: job => assigned.has(job.id),
        open: job => job.status === 'open',
        coverage: job => {
          const {region,town} = jobLocation(job);
          return professional && job.status === 'open' && job.customer_id !== userId
            && tradesFor(professional).includes(job.category) && coversLocation(professional,region,town);
        }
      };
      const rows = jobs.filter(job => (!category || job.category === category)
        && (!search || (job.title+' '+job.city).toLowerCase().includes(search)) && inView[view](job));
      document.getElementById('jobCount').textContent = rows.length+' '+(rows.length === 1 ? 'job' : 'jobs');
      document.getElementById('jobResults').innerHTML = rows.map(job => `
        <article class="dash-job">
          <div><h3>${esc(job.title)}</h3><p>${esc(job.city)} · GHS ${esc(job.budget ?? '—')} · ${esc(jobStatusLabel(job,job.customer_id === userId))}</p></div>
          <button type="button" class="dash-secondary" data-job-id="${esc(job.id)}">View job</button>
        </article>`).join('') || '<p class="dash-empty">No jobs match these filters.</p>';
    }
    for (const [index, id] of filterIds.entries()) {
      const field = document.getElementById(id);
      const value = filterValues[index];
      if (value !== undefined && (!field.options || [...field.options].some(option => option.value === value))) field.value = value;
      field.oninput = renderJobs;
    }
    document.getElementById('jobResults').onclick = event => {
      const button = event.target.closest('[data-job-id]');
      if (button) taskDetail(button.dataset.jobId);
    };
    renderJobs();
    if (modal.open) modal.close();
    landing.hidden = true;
    dashboard.hidden = false;
    if (requestPosted) document.getElementById('requestPosted').focus();
    else {
      if (!returning) window.scrollTo(0, 0);
      document.getElementById('dashHeading').focus({preventScroll:true});
    }
  } catch (e) {
    const status = requestPosted ? '<p role="status">Your request was posted.</p>' : '';
    const retry = requestPosted ? 'board({requestPosted:true})' : 'ready(board)';
    show(status+'<p role="alert">'+esc(e.message)+'</p><button onclick="'+retry+'">Retry loading jobs</button>');
  }
}
const evidenceBucket = '/storage/v1/object';
const evidenceFolder = request => (request.customer_id || request.worker_id)+'/'+request.id;
const evidenceTypes = profile => profile.provider_type === 'company'
  ? {identity:'Authorized representative’s government-issued ID', registration:'Company registration document'}
  : {identity:'Government-issued ID'};
const documentTypes = ['image/jpeg','image/png','application/pdf'];

async function evidenceFiles(request) {
  const files = await req(evidenceBucket+'/list/identity-documents','POST',{prefix:evidenceFolder(request),limit:100});
  return new Set(files.map(file => file.name));
}

async function evidenceFile(request, name, file) {
  await refreshSession();
  const response = await fetch(API+evidenceBucket+(file?'/identity-documents/':'/authenticated/identity-documents/')+evidenceFolder(request)+'/'+name, {
    method:file ? 'POST' : 'GET',
    headers:{apikey:KEY,Authorization:'Bearer '+session.access_token,
      ...(file ? {'Content-Type':file.type,'x-upsert':'false'} : {})},
    ...(file ? {body:file} : {})
  });
  if (!response.ok) {
    const error = await response.json().catch(()=>null);
    throw Error(error?.message || 'Could not access the evidence file.');
  }
  return file ? undefined : response.blob();
}

async function myCustomerIdentity() {
  const [request] = await req('/rest/v1/customer_verifications?customer_id=eq.'+session.user.id+'&order=submitted_at.desc&limit=1');
  return request;
}

async function customerIdentity(jobId) {
  const back = jobId
    ? `<button type="button" onclick="taskDetail('${esc(jobId)}')">Back to request</button>`
    : '<button type="button" onclick="ready(board)">Dashboard</button>';
  try {
    const request = await myCustomerIdentity();
    const heading = '<h2>Customer ID verification</h2>';
    if (request?.status === 'approved') {
      show(heading+'<p>Verified. You can accept quotes and hire providers.</p>'+back);
    } else if (request?.status === 'pending') {
      if ((await evidenceFiles(request)).has('customer-identity')) {
        show(heading+'<p>Your document is ready for review. Check back here for the decision.</p>'+back);
        return;
      }
      form(heading+'<p>Upload a Ghana Card or passport. Only you and authorized FixAm reviewers can access the document.</p>'+
        '<label for="customerIdFile">ID document (PDF, JPEG or PNG, up to 10 MB)</label>'+
        '<input id="customerIdFile" type="file" name="identity" accept=".pdf,.jpg,.jpeg,.png" required>'+
        '<label><input type="checkbox" required> I agree to share my ID with authorized FixAm reviewers.</label>'+back,async data=>{
          const file = data.identity;
          if (!file?.size || file.size > 10485760 || !documentTypes.includes(file.type)) throw Error('Choose a PDF, JPEG or PNG file of up to 10 MB.');
          if (!(await evidenceFiles(request)).has('customer-identity')) await evidenceFile(request,'customer-identity',file);
          await customerIdentity(jobId);
        });
    } else {
      form(heading+(request?.status==='declined'?'<p>Declined. '+esc(request.decision_note)+'</p>':'')+
        '<p>Verify your identity once before accepting your first quote. You can still post requests and receive quotes while you wait.</p>'+back,async ()=>{
          try {
            await req('/rest/v1/customer_verifications','POST',{customer_id:session.user.id});
          } catch (error) {
            if (!['pending','approved'].includes((await myCustomerIdentity())?.status)) throw error;
          }
          await customerIdentity(jobId);
        });
    }
  } catch (error) { show('<p role="alert">'+esc(error.message)+'</p>'+back); }
}

async function verification() {
  try {
    const [profile, request] = await Promise.all([myProfessional(),myVerification()]);
    const back = '<button type="button" onclick="ready(board)">Dashboard</button>';
    if (!profile?.service_region && !profile?.verified) {
      show('<h2>Professional verification</h2><p>Complete your professional profile and service coverage first.</p>'+
        '<button onclick="pro()">Open professional profile</button>'+back);
      return;
    }
    if (profile.verified) {
      show('<h2>Professional verification</h2><p>Approved. You can submit quotations.</p>'+back);
      return;
    }
    if (request?.status === 'pending') {
      const files = await evidenceFiles(request);
      const remaining = Object.entries(evidenceTypes(profile)).filter(([name]) => !files.has(name));
      if (!remaining.length) {
        show('<h2>Professional verification</h2><p>Pending review. The required evidence has been received.</p>'+back);
        return;
      }
      form('<h2>Professional verification</h2><p>Awaiting evidence. Upload only the documents listed below. Access is restricted to your account and authorized reviewers.</p>'+
        '<p>Accepted formats are PDF, JPEG and PNG, with up to 10 MB per file.</p>'+
        remaining.map(([name,label])=>'<label for="file-'+name+'">'+esc(label)+'</label><input id="file-'+name+'" type="file" name="'+name+'" accept=".pdf,.jpg,.jpeg,.png" required>').join('')+
        '<label><input type="checkbox" required> I agree to share these documents with authorized FixAm reviewers for professional verification.</label>'+back,async data=>{
        for (const [name] of remaining) {
          const file = data[name];
          if (!file?.size || file.size > 10485760 || !documentTypes.includes(file.type)) throw Error('Choose a PDF, JPEG or PNG file of up to 10 MB.');
        }
        const uploaded = await evidenceFiles(request);
        for (const [name] of remaining) {
          if (!uploaded.has(name)) await evidenceFile(request,name,data[name]);
        }
        await verification();
      });
      return;
    }
    form('<h2>Professional verification</h2>'+
      (request?.status==='declined'?'<p>Declined. '+esc(request.decision_note)+'</p>':'<p>Review has not been requested.</p>')+
      '<p>Verify your phone number or email, then start a review request. You will be asked for '+Object.values(evidenceTypes(profile)).map(esc).join(' and ')+'.</p>'+back,
      async ()=>{
        try {
          await req('/rest/v1/verification_requests','POST',{worker_id:session.user.id});
        } catch (e) {
          if ((await myVerification())?.status !== 'pending') throw e;
        }
        await verification();
      });
  } catch (e) { show('<p role="alert">'+esc(e.message)+'</p><button onclick="ready(board)">Dashboard</button>'); }
}
function customerQuoteVerification(status) {
  switch (status) {
    case 'approved': return null;
    case 'pending': return ['Verification pending. Check whether your ID is ready for review.', 'Check verification'];
    case 'declined': return ['Your ID review was declined. Check the decision before submitting again.', 'Review decision'];
    default: return ['Verify your identity before accepting a quote.', 'Verify my identity'];
  }
}

async function taskDetail(id) {
  try {
    if (!/^[0-9a-f-]{36}$/i.test(id)) throw Error('Invalid task');
    const [job] = await req('/rest/v1/jobs?id=eq.'+id);
    if (!job) throw Error('Task unavailable');
    const owner = job.customer_id === session.user.id;
    const [offers, assignments, professional] = await Promise.all([
      req('/rest/v1/offers?job_id=eq.'+id),
      req('/rest/v1/assignments?job_id=eq.'+id),
      owner ? null : myProfessional()
    ]);
    const open = job.status === 'open' && !job.safety_hold;
    const assignment = assignments[0];
    const verificationPrompt = owner && open && offers.length
      ? customerQuoteVerification((await myCustomerIdentity())?.status) : null;
    const budget = job.budget === null ? 'Budget not specified' : 'Budget: GHS '+esc(job.budget);
    let html = `<h2>${esc(job.title)}</h2>
      <p><strong>${esc(jobStatusLabel(job,owner))}</strong> · ${esc(job.city)} · ${budget}</p>
      <p>${esc(job.description).replace(/\r?\n/g,'<br>')}</p>
      <button onclick="ready(board)">Back to tasks</button>`;
    if (owner && open && jobLocation(job).region) {
      html += ' <button id="taskProfessionals">Find professionals for this task</button>';
    }
    if (job.safety_hold) html += '<p class="notice">This request is paused. You can still report a problem.</p>';
    if (assignment || owner) html += ` <button onclick="newSupportTicket('${id}')">Get help with this request</button>`;
    if (assignment || !owner) html += ` <button onclick="reportSafety('${id}')">Report a problem</button>`;
    if (assignment) {
      if (!owner && assignment.customer_identity_verified) html += '<p><strong>Verified customer</strong></p>';
      html += `<h3>Booking</h3><p>Agreed price: GHS ${esc(assignment.agreed_price)}</p>
        <button onclick="chatTask('${id}')">Private messages</button>`;
      if (owner && job.status === 'assigned' && !job.safety_hold) {
        html += ` <button onclick="finishTask('${id}')">Mark completed</button>`;
      }
      if (owner && job.status === 'completed' && !job.safety_hold) {
        const [review] = await req('/rest/v1/reviews?job_id=eq.'+id);
        html += review ? '<p>Review submitted: '+esc(review.rating)+'/5</p>'
          : ` <button onclick="reviewTask('${id}','${esc(assignment.worker_id)}')">Leave a review</button>`;
      }
    }
    html += '<h3>Quotes'+(owner ? ' ('+offers.length+')' : '')+'</h3>';
    if (owner && open && !offers.length) html += '<p>No quotes yet. Check back here to compare and accept a quote.</p>';
    if (verificationPrompt) {
      const [message, action] = verificationPrompt;
      html += `<div class="notice"><p>${message}</p><button onclick="customerIdentity('${id}')">${action}</button></div>`;
    }
    for (const offer of offers) {
      html += `<div class="job">GHS ${esc(offer.price)}<p>${esc(offer.message)}</p>`;
      if (owner && open && !verificationPrompt) html += `<button onclick="acceptQuote('${esc(offer.id)}','${id}')">Accept quotation</button>`;
      if (owner) html += ` <button onclick="reportSafety('${id}','${esc(offer.id)}')">Report quote</button>`;
      html += '</div>';
    }
    if (!owner && open && professional?.verified && !offers.length) {
      html += `<button onclick="quote('${id}')">Submit quotation</button>`;
    }
    show(html);
    const match = document.getElementById('taskProfessionals');
    if (match) match.onclick = () => directory(job);
  } catch (e) {
    show('<p role="alert">'+esc(e.message)+'</p><button onclick="ready(board)">Back to tasks</button>');
  }
}
function quote(id){form('<h2>Submit quotation</h2><p>Include labour, materials and expected duration. Keep all job communication inside FixAm. Do not include phone numbers, email addresses or external messaging links.</p><label>Total proposed price (GHS)</label><input name="price" type="number" min="1" step=".01" required><label>Proposal</label><textarea name="message" maxlength="2000" required></textarea>',async d=>{if(!d.message.trim())throw Error('Enter a proposal.');checkContact(d.message);if(!Number.isFinite(Number(d.price))||Number(d.price)<=0)throw Error('Enter a valid price.');await req('/rest/v1/offers','POST',{job_id:id,worker_id:session.user.id,price:Number(d.price),message:d.message});await taskDetail(id)})}
async function acceptQuote(offer,id){if(!confirm('Accept this quotation and assign the task? This does not transfer any money.'))return;try{await req('/rest/v1/rpc/accept_offer','POST',{p_offer:offer});await taskDetail(id)}catch(e){alert(e.message)}}
async function finishTask(id){if(!confirm('Confirm that you have inspected the work and are satisfied it is complete?'))return;try{await req('/rest/v1/rpc/complete_job','POST',{p_job:id});await taskDetail(id)}catch(e){alert(e.message)}}

async function chatTask(id){try{const messages=await req('/rest/v1/messages?job_id=eq.'+id+'&order=created_at.desc&limit=200');form('<h2>Private FixAm messages</h2><button type="button" onclick="callPreview(\''+id+'\')">Voice call device test</button><p class="notice">For your safety, keep job discussions, agreements and progress updates inside FixAm. Never share passwords, verification codes or banking credentials. Avoid moving conversations to WhatsApp or other external channels.</p><button type="button" onclick="taskDetail(\''+id+'\')">Back to task</button><button type="button" onclick="chatTask(\''+id+'\')">Refresh</button><div id="chatHistory">'+messages.reverse().map(m=>'<div class="job"><strong>'+(m.sender_id===session.user.id?'You':'Other participant')+'</strong><p>'+esc(m.body)+'</p><small>'+esc(new Date(m.created_at).toLocaleString())+'</small></div>').join('')+'</div><p id="chatRefreshStatus" role="status"></p><label>Message</label><textarea name="body" maxlength="2000" required></textarea>',async d=>{if(!d.body.trim())throw Error('Enter a message');await req('/rest/v1/messages','POST',{job_id:id,sender_id:session.user.id,body:d.body.trim()});await chatTask(id)});const history=document.getElementById('chatHistory');const status=document.getElementById('chatRefreshStatus');let busy=false;const timer=setInterval(async()=>{if(!history.isConnected||!modal.open||!session){clearInterval(timer);return}if(busy||document.hidden)return;busy=true;try{const rows=await req('/rest/v1/messages?job_id=eq.'+encodeURIComponent(id)+'&order=created_at.desc&limit=200');if(!history.isConnected||!session)return;history.innerHTML=rows.reverse().map(m=>'<div class="job"><strong>'+(m.sender_id===session.user.id?'You':'Other participant')+'</strong><p>'+esc(m.body)+'</p><small>'+esc(new Date(m.created_at).toLocaleString())+'</small></div>').join('');status.textContent=''}catch(e){if(status.isConnected)status.textContent='Automatic refresh unavailable. Try Refresh.'}finally{busy=false}},5000)}catch(e){show('<p>'+esc(e.message)+'</p><button onclick="taskDetail(\''+id+'\')">Back</button>')}}
function reviewTask(id,worker){form('<h2>Review completed work</h2><label>Rating</label><select name="rating"><option value="5">5 — Excellent</option><option value="4">4 — Good</option><option value="3">3 — Fair</option><option value="2">2 — Poor</option><option value="1">1 — Very poor</option></select><label>Review</label><textarea name="body" maxlength="2000" required></textarea>',async d=>{await req('/rest/v1/reviews','POST',{job_id:id,customer_id:session.user.id,worker_id:worker,rating:Number(d.rating),body:d.body});await taskDetail(id)})}

async function portfolio(){try{const p=await req('/rest/v1/professionals?user_id=eq.'+session.user.id);if(!p.length){show('<h2>My portfolio</h2><p>Create a professional profile first.</p><button onclick="pro()">Create profile</button>');return}const rows=await req('/rest/v1/portfolios?worker_id=eq.'+session.user.id+'&order=created_at.desc');show('<h2>My portfolio</h2><p>Showcase your experience. Do not include customer names, addresses or private details.</p><button onclick="addPortfolio()">Add project</button><button onclick="ready(board)">Dashboard</button>'+rows.map(r=>'<div class="job"><strong>'+esc(r.title)+'</strong><p>'+esc(r.description)+'</p></div>').join(''))}catch(e){show('<p>'+esc(e.message)+'</p><button onclick="ready(board)">Back</button>')}}
function addPortfolio(){form('<h2>Add previous work</h2><label>Project title</label><input name="title" maxlength="120" required><label>Work completed</label><textarea name="description" maxlength="2000" required></textarea>',async d=>{await req('/rest/v1/portfolios','POST',{...d,worker_id:session.user.id});await portfolio()})}
async function directory(job){try{const rows=await req('/rest/v1/professionals?verified=eq.true&limit=100');const reviews=await req('/rest/v1/reviews?select=worker_id,rating&limit=1000');const stats=new Map();for(const r of reviews){const v=stats.get(r.worker_id)||{sum:0,count:0};v.sum+=Number(r.rating);v.count++;stats.set(r.worker_id,v)}show('<h2>Find a FixAm professional</h2><p>Compare approved service providers by category, experience and available completed-job reviews. Approval does not guarantee workmanship.</p><button onclick="ready(board)">Dashboard</button><label>Service category</label><select id="directoryCategory"><option value="">All trades</option>'+opts+'</select><label for="directoryRegion">Service region</label><select id="directoryRegion"><option value="">All regions</option>'+regionOptions()+'</select><label for="directoryTown">Town or city</label><input id="directoryTown" maxlength="75" placeholder="Choose a region first"><label>Search name, skills or experience</label><input id="directorySearch" placeholder="e.g. installation"><label>Sort by</label><select id="directorySort"><option value="default">Default</option><option value="rating">Highest reviewed rating</option><option value="count">Most reviews</option></select><p id="directoryCount" role="status"></p><div id="directoryResults"></div>');const render=()=>{const cat=document.getElementById('directoryCategory').value,q=document.getElementById('directorySearch').value.trim().toLowerCase(),sort=document.getElementById('directorySort').value;const region=document.getElementById('directoryRegion').value,town=document.getElementById('directoryTown').value;
const townInput=document.getElementById('directoryTown');
townInput.disabled=!region;
if(!region)townInput.value='';
const filtered=rows.filter(r=>(!cat||tradesFor(r).includes(cat))&&(!q||(providerTitle(r)+' '+tradeLabels(r)+' '+tradesFor(r).join(' ')+' '+(r.bio||'')).toLowerCase().includes(q))&&
  (!region||coversLocation(r,region,town)));const score=r=>{const v=stats.get(r.user_id);return v?v.sum/v.count:0};if(sort==='rating')filtered.sort((a,b)=>score(b)-score(a));if(sort==='count')filtered.sort((a,b)=>(stats.get(b.user_id)?.count||0)-(stats.get(a.user_id)?.count||0));document.getElementById('directoryCount').textContent=filtered.length+' matching professionals (up to 100 loaded)';document.getElementById('directoryResults').innerHTML=filtered.map(r=>'<div class="job"><strong>'+esc(providerTitle(r))+'</strong><p>Approved '+esc(r.provider_type)+' · '+esc(tradeLabels(r))+'</p><p>'+esc(coverageLabel(r))+'</p><p>'+esc(r.bio||'')+'</p><p>'+(stats.has(r.user_id)?score(r).toFixed(1)+' / 5 · '+stats.get(r.user_id).count+' loaded reviews':'No reviews in loaded results')+'</p><button onclick="professionalDetail(\''+esc(r.user_id)+'\')">View portfolio and reviews</button></div>').join('')||'<p>No matching approved professionals. Try another category or post a task.</p><button onclick="ready(post)">Post a task</button>'};if(job){
const {region,town}=jobLocation(job);
document.getElementById('directoryCategory').value=job.category;
document.getElementById('directoryRegion').value=region;
document.getElementById('directoryTown').value=region?town:'';
}
for(const id of ['directoryCategory','directorySearch','directorySort','directoryRegion','directoryTown'])document.getElementById(id).oninput=render;render()}catch(e){show('<p>'+esc(e.message)+'</p><button onclick="ready(board)">Back</button>')}}
async function professionalDetail(id){try{if(!/^[0-9a-f-]{36}$/i.test(id))throw Error('Invalid profile');const p=await req('/rest/v1/professionals?user_id=eq.'+id+'&verified=eq.true');if(!p.length)throw Error('Profile unavailable');const work=await req('/rest/v1/portfolios?worker_id=eq.'+id+'&order=created_at.desc');const reviews=await req('/rest/v1/reviews?worker_id=eq.'+id+'&order=created_at.desc');show('<h2>'+esc(providerTitle(p[0]))+'</h2><p>Approved '+esc(p[0].provider_type)+' · '+esc(tradeLabels(p[0]))+'</p><p>'+esc(coverageLabel(p[0]))+'</p><p>'+esc(p[0].bio)+'</p><button onclick="directory()">Back to professionals</button><h3>Previous work</h3>'+(work.map(r=>'<div class="job"><strong>'+esc(r.title)+'</strong><p>'+esc(r.description)+'</p></div>').join('')||'<p>No portfolio entries yet.</p>')+'<h3>Completed-job reviews</h3>'+(reviews.map(r=>'<div class="job"><strong>'+esc(r.rating)+'/5</strong><p>'+esc(r.body)+'</p></div>').join('')||'<p>No reviews yet.</p>'))}catch(e){show('<p>'+esc(e.message)+'</p><button onclick="directory()">Back</button>')}}


const safetyKinds = {suspected_fraud:'Suspected fraud',harassment:'Harassment',unsafe_work:'Unsafe work',other:'Other concern'};
const safetyActions = {hold:'Hold request or booking',release:'Release hold',suspend:'Suspend reported account',
  restore:'Restore reported account',close:'Close report',escalation_recorded:'Record external escalation'};

function reportSafety(jobId, offerId = null) {
  form('<h2>Report a problem</h2><p>For immediate danger in Ghana, call <a href="tel:191">191</a>.</p>'+
    '<label for="safetyKind">Concern</label><select id="safetyKind" name="kind" required>'+
    Object.entries(safetyKinds).map(([key,label])=>'<option value="'+key+'">'+esc(label)+'</option>').join('')+'</select>'+
    '<label for="safetyDetails">What happened?</label><textarea id="safetyDetails" name="details" maxlength="2000" required></textarea>'+
    '<p>Leave out ID numbers, passwords and payment details.</p><label><input name="urgent" type="checkbox"> Urgent</label>'+
    '<button type="button" id="reportBack">Back to request</button>',async data=>{
      await req('/rest/v1/rpc/report_safety_issue','POST',{
        p_job:jobId,p_offer:offerId,p_kind:data.kind,p_details:data.details,p_urgent:data.urgent==='on'
      });
      show('<h2>Report received</h2><p>FixAm will review your report. You can check its status under Trust &amp; Safety.</p>'+
        '<button type="button" id="reportBack">Back to request</button>');
      document.getElementById('reportBack').onclick=()=>taskDetail(jobId);
    });
  document.getElementById('reportBack').onclick=()=>taskDetail(jobId);
}

async function safetyReports() {
  try {
    const [admin,reports] = await Promise.all([
      req('/rest/v1/rpc/safety_access','POST',{}),
      req('/rest/v1/safety_reports?order=urgent.desc,created_at.desc&limit=100')
    ]);
    show('<h2>Trust &amp; Safety</h2><button onclick="ready(board)">Dashboard</button>'+
      '<h3>'+(admin?'Safety queue':'My reports')+'</h3>'+
      (reports.map(report=>'<article class="job"><strong>'+esc(safetyKinds[report.kind])+'</strong><p>'+
        (report.urgent?'Urgent · ':'')+(report.status==='open'?'Open':'Closed')+
        '</p><p>'+esc(report.details)+'</p>'+
        (admin?'<button type="button" data-safety-report="'+esc(report.id)+'">Open case</button>':'')+'</article>').join('')
        || '<p>No reports yet.</p>'));
    for (const button of content.querySelectorAll('[data-safety-report]')) {
      button.onclick=()=>openSafetyCase(button.dataset.safetyReport);
    }
  } catch (error) { show('<p role="alert">'+esc(error.message)+'</p><button onclick="ready(board)">Dashboard</button>'); }
}

async function openSafetyCase(id) {
  try {
    if (!await req('/rest/v1/rpc/safety_access','POST',{})) throw Error('Safety administrator required');
    const [reports,history] = await Promise.all([
      req('/rest/v1/safety_reports?id=eq.'+encodeURIComponent(id)),
      req('/rest/v1/safety_audit?report_id=eq.'+encodeURIComponent(id)+'&order=created_at.desc')
    ]);
    const [report] = reports;
    if (!report) throw Error('Report unavailable');
    form('<h2>'+esc(safetyKinds[report.kind])+'</h2><p>'+esc(report.details)+'</p>'+
      '<p>Request '+esc(report.job_id)+(report.offer_id?' · Quote '+esc(report.offer_id):'')+'</p>'+
      '<p>Reported account '+esc(report.reported_id)+'</p>'+
      '<label for="safetyAction">Action</label><select id="safetyAction" name="action" required><option value="">Choose an action</option>'+
      Object.entries(safetyActions).map(([key,label])=>'<option value="'+key+'">'+esc(label)+'</option>').join('')+'</select>'+
      '<label for="safetyReason">Reason or external reference</label><textarea id="safetyReason" name="reason" maxlength="1000" required></textarea>'+
      '<p>For cyber fraud, use Ghana’s Cyber Security Authority at <a href="tel:292">292</a>. For immediate danger, call Ghana Police at <a href="tel:191">191</a>. Recording an escalation logs your action in FixAm.</p>'+
      '<button type="button" onclick="safetyReports()">Back to reports</button>',async data=>{
        await req('/rest/v1/rpc/safety_decision','POST',{p_report:id,p_action:data.action,p_reason:data.reason});
        await openSafetyCase(id);
      });
    content.insertAdjacentHTML('beforeend','<h3>Audit history</h3>'+
      (history.map(entry=>'<article class="job"><strong>'+esc(safetyActions[entry.action])+'</strong><p>'+
        esc(entry.reason)+'</p><p>'+esc(entry.created_at)+' · '+esc(entry.actor_id)+'</p></article>').join('')||'<p>No actions recorded.</p>'));
  } catch (error) { show('<p role="alert">'+esc(error.message)+'</p><button onclick="safetyReports()">Back to reports</button>'); }
}

async function adminReview() {
  try {
    const queues = await Promise.all(['verification_requests','customer_verifications'].map(table =>
      req('/rest/v1/'+table+'?status=eq.pending&order=submitted_at.asc')));
    const rows = queues.flat().sort((a,b)=>a.submitted_at.localeCompare(b.submitted_at));
    show('<h2>Verification review portal</h2><p>Review the evidence before recording a decision.</p>'+
      '<button onclick="ready(board)">Dashboard</button>'+
      (rows.map(r=>'<div class="job"><p>'+(r.customer_id?'Customer ID':'Professional')+' request '+esc(r.id)+'</p><p>Submitted '+esc(r.submitted_at)+
        '</p><button onclick="inspectVerification(\''+esc(r.id)+'\','+Boolean(r.customer_id)+')">Review application</button></div>').join('')||
        '<p>No accessible pending requests.</p>'));
  } catch (e) { show('<p role="alert">'+esc(e.message)+'</p><button onclick="ready(board)">Dashboard</button>'); }
}

async function inspectVerification(id, customer = false) {
  try {
    const table = customer ? 'customer_verifications' : 'verification_requests';
    const [request] = await req('/rest/v1/'+table+'?id=eq.'+encodeURIComponent(id)+'&status=eq.pending');
    if (!request) throw Error('Pending request not found.');
    const [profiles,files] = await Promise.all([
      customer ? [] : req('/rest/v1/professionals?user_id=eq.'+request.worker_id), evidenceFiles(request)
    ]);
    const [profile] = profiles;
    if (!customer && !profile) throw Error('Professional profile unavailable.');
    const evidence = customer ? [['customer-identity','customer ID document']] : Object.entries(evidenceTypes(profile));
    const heading = customer ? '<h2>Customer ID verification</h2><p>Request '+esc(request.id)+'</p>'
      : '<h2>'+esc(providerTitle(profile))+'</h2><p>'+esc(profile.provider_type)+' · '+esc(tradeLabels(profile))+
        '</p><p>'+esc(coverageLabel(profile))+'</p><p>'+esc(profile.bio)+'</p>';
    show(heading+
      evidence.map(([name,label])=>files.has(name)?
        '<p><button id="evidence-'+name+'">Download '+esc(label)+'</button></p>':
        '<p>Awaiting '+esc(label)+'</p>').join('')+
      '<p id="downloadError" role="alert"></p><button id="decideVerification">Record decision</button>'+
      '<button onclick="adminReview()">Back to requests</button>');
    for (const [name] of evidence) {
      const button = document.getElementById('evidence-'+name);
      if (!button) continue;
      button.onclick = async () => {
        try {
          const blob = await evidenceFile(request,name);
          const extension = {'image/jpeg':'jpg','image/png':'png','application/pdf':'pdf'}[blob.type] || 'bin';
          const link = document.createElement('a');
          link.href = URL.createObjectURL(blob);
          link.download = name+'.'+extension;
          link.click();
          setTimeout(()=>URL.revokeObjectURL(link.href),30000);
        } catch (e) { document.getElementById('downloadError').textContent = e.message; }
      };
    }
    document.getElementById('decideVerification').onclick = ()=>reviewDecision(id,customer);
  } catch (e) { show('<p role="alert">'+esc(e.message)+'</p><button onclick="adminReview()">Back to requests</button>'); }
}
function reviewDecision(id,customer){form('<h2>Record verification decision</h2><label>Decision</label><select name="decision"><option value="decline">Decline</option><option value="approve">Approve</option></select><label>Reason (do not include sensitive personal data)</label><textarea name="note" maxlength="1000" required></textarea><label><input type="checkbox" name="checked" required> I have independently reviewed the evidence and am authorized to make this decision.</label>',async d=>{await req('/rest/v1/rpc/'+(customer?'review_customer_verification':'review_verification'),'POST',{p_request:id,p_approve:d.decision==='approve',p_note:d.note});await adminReview()})}

async function callPreview(id){
 try{
 const rows=await req('/rest/v1/assignments?job_id=eq.'+encodeURIComponent(id));
 if(!rows.length)throw Error('Calling is restricted to assigned job participants.');
 show('<h2>FixAm voice calling — device test</h2><p>Test your microphone before calling becomes available. This test does not contact the other participant or record audio.</p><button id="micTest">Test microphone</button><p id="micStatus" role="status"></p><button id="inviteCheck">Check test invitations</button><div id="inviteStatus" role="status"></div><button id="callBack">Back to messages</button>');
 document.getElementById('callBack').onclick=()=>chatTask(id);const invitePanel=document.getElementById('inviteStatus');let checking=false;const refreshInvites=async()=>{if(checking||!invitePanel.isConnected||!modal.open||!session)return;checking=true;try{await callInviteTest(id)}catch(e){if(invitePanel.isConnected)invitePanel.textContent=e.message}finally{checking=false}};document.getElementById('inviteCheck').onclick=refreshInvites;const inviteTimer=setInterval(()=>{if(!invitePanel.isConnected||!modal.open||!session){clearInterval(inviteTimer);return}if(!document.hidden)refreshInvites()},5000);refreshInvites();
 document.getElementById('micTest').onclick=async()=>{
 const status=document.getElementById('micStatus');
 let stream;
 try{if(!navigator.mediaDevices?.getUserMedia||!window.RTCPeerConnection)throw Error('Voice calling is not supported in this browser.');stream=await navigator.mediaDevices.getUserMedia({audio:true,video:false});status.textContent='Microphone access successful. No audio was transmitted.'}
 catch(e){status.textContent='Microphone test failed: '+e.message}
 finally{stream?.getTracks().forEach(t=>t.stop())}
 };
 }catch(e){show('<p>'+esc(e.message)+'</p>')}
}

async function callInviteTest(job){
 const user=session?.user?.id;
 if(!user)throw Error('Sign in first.');
 const path='/rest/v1/call_signals';
 const send=(call,kind)=>req(path,'POST',{job_id:job,call_id:call,sender_id:user,kind,payload:{}});
 const rows=await req(path+'?job_id=eq.'+encodeURIComponent(job)+'&created_at=gte.'+encodeURIComponent(new Date(Date.now()-60000).toISOString())+'&order=created_at.desc&limit=100');
 const incoming=rows.find(r=>r.kind==='invite'&&r.sender_id!==user&&!rows.some(x=>x.call_id===r.call_id&&['accept','decline','end'].includes(x.kind)));
 const status=document.getElementById('inviteStatus');
 if(!status)return;
 status.replaceChildren();
 const add=(label,fn)=>{const b=document.createElement('button');b.type='button';b.textContent=label;b.onclick=async()=>{b.disabled=true;try{await fn()}catch(e){status.textContent=e.message}finally{b.disabled=false}};status.append(b)};
 if(incoming){status.append('Incoming test invitation. No audio will be connected. ');for(const kind of ['accept','decline'])add(kind,async()=>{await send(incoming.call_id,kind);status.textContent='Test invitation '+kind+' recorded.'})}
 else{const own=rows.find(r=>r.kind==='invite'&&r.sender_id===user);if(own){const response=rows.find(r=>r.call_id===own.call_id&&r.sender_id!==user&&['accept','decline'].includes(r.kind));status.append(response?'Test response: '+response.kind:'Test invitation awaiting response.');}else add('Send test invitation',async()=>{await send(crypto.randomUUID(),'invite');status.textContent='Test invitation sent. Refresh to check response.'})}
}

void handlePasswordRecovery();
