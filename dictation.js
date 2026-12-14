(() => {
  const token='__PREVIEW_TOKEN__';
  let recorder, stream, timer, chunks=[], target, thread, pending=false, hostSetup=null, pulseTimer, started=0, recordingCaret=null, panelAnchor=null, targetChanged=false;
  const controls=new Map(), savedCarets=new WeakMap();
  let micState='idle';
  const warmKey='or-handy-warm';
  let warmMode='off', lastTiming=null;
  try{
    const stored=localStorage.getItem(warmKey);
    if(stored==='1'||stored==='idle')warmMode='idle';
    if(stored==='always')warmMode='always';
  }catch{}
  const query='[contenteditable="true"][role="textbox"]:not([aria-readonly="true"]), textarea:not(:disabled):not([readonly])';
  const style=document.createElement('style');
  style.textContent=`
    /* Upstream v0.2.32 positions this portaled popup at z-50, below the mobile rail (z-80).
       Boost the usage popup, not the entire portal or desktop overlay stack. */
    body:has(.mobile-rail-dialog[data-open]) .z-50[data-side][role="presentation"]:has(> [role="dialog"].w-80.shadow-menu[aria-label]) { z-index:90; }
    .workspace-mobile-nav .workspace-side-chats[data-or-side-picker] > button:nth-child(2) { display:none; }
    .workspace-mobile-nav .workspace-side-chats [data-side-chat-result] { min-height:44px; touch-action:manipulation; }
    button[aria-label="OpenResearch"][aria-haspopup="dialog"] > span:first-child:has(> svg[viewBox="0 0 100 100"]) {
      background: center / contain no-repeat url('/openresearch-favicon-v1.png'); border-radius:3px; }
    button[aria-label="OpenResearch"][aria-haspopup="dialog"] > span:first-child > svg[viewBox="0 0 100 100"] {
      visibility:hidden; }
    .or-handy-trigger.or-handy-trigger { display:inline-flex; align-items:center; justify-content:center;
      position:relative; padding:0; flex:0 0 32px; width:32px; height:32px; color:var(--subtext,#777);
      border:0; border-radius:8px; background:transparent; touch-action:manipulation; }
    .or-handy-trigger.or-handy-trigger:hover { color:var(--foreground,#444); background:var(--accent,rgba(128,128,128,.13)); }
    .or-handy-trigger.or-handy-trigger:focus-visible { outline:2px solid currentColor; outline-offset:2px; }
    .or-handy-trigger[data-state="recording"] { visibility:hidden; }
    .or-handy-trigger[data-state="working"] svg { animation:or-handy-spin .8s linear infinite; }
    @keyframes or-handy-spin { to { transform:rotate(360deg); } }
    @media (pointer:coarse) {
      .or-handy-trigger.or-handy-trigger { flex-basis:44px; width:44px; height:44px; }
      .or-handy-panel .or-handy-action { min-width:44px; min-height:44px; }
      .or-handy-panel[data-mode="recording"] { padding-block:0; }
    }
    @media (prefers-reduced-motion:reduce) { .or-handy-trigger[data-state="working"] svg { animation:none; } }
    .or-handy-panel { box-sizing:border-box; min-width:0; flex:0 0 auto; display:grid; gap:8px;
      padding:8px 10px; margin:0; border-top:1px solid var(--border,#ddd);
      color:var(--text,inherit); background:transparent; }
    .or-handy-panel[hidden], .or-handy-panel [hidden] { display:none!important; }
    .or-handy-clock { visibility:visible; font-variant-numeric:tabular-nums; font-size:12px; color:var(--subtext,inherit); margin-inline-end:auto; }
    .or-handy-clock[hidden] { display:none!important; }
    .or-handy-head,.or-handy-actions { display:flex; align-items:center; gap:8px; justify-content:space-between; }
    .or-handy-head { font-size:12px; font-weight:600; }
    .or-handy-status { min-width:0; overflow-wrap:anywhere; font-size:12px; line-height:1.4; color:var(--subtext,inherit); }
    .or-handy-panel[data-mode="recording"], .or-handy-panel[data-mode="working"] { padding:4px 12px; min-height:33px; }
    .or-handy-panel[data-mode="recording"] .or-handy-status::before { content:""; display:inline-block;
      width:7px; height:7px; margin-right:7px; border-radius:50%; background:var(--destructive,#d64b54); vertical-align:1px; }
    .or-handy-input { box-sizing:border-box; min-height:52px; width:100%; resize:vertical;
      border:1px solid var(--border,#ddd); border-radius:7px; background:var(--background,transparent);
      padding:7px 8px; color:inherit; font:inherit; font-size:16px; }
    .or-handy-action { flex-shrink:0; border:0; border-radius:6px; padding:5px 8px; background:transparent;
      color:inherit; font:inherit; font-size:12px; }
    .or-handy-record-action { display:inline-grid; place-items:center; width:32px; height:32px;
      border-radius:50%; color:var(--text,inherit); padding:0; }
    .or-handy-finish { background:var(--surface,#eee); }
    @media (pointer:coarse) {
      .or-handy-panel .or-handy-record-action { width:44px; height:44px; }
    }
    .or-handy-insert { background:var(--surface,#eee); font-weight:600; }
    .or-handy-close { margin-inline-start:auto; color:var(--subtext,inherit); }
    .or-handy-setup { display:grid; gap:8px; }
    .or-handy-setup-actions { display:flex; flex-wrap:wrap; gap:6px; }
    .or-handy-command { min-height:44px; resize:none; font-family:ui-monospace,monospace; font-size:12px; }
    .or-handy-action:hover { background:var(--accent,rgba(128,128,128,.13)); }
    .or-handy-close { margin-inline-start:auto; }
    [data-or-dictation-update] { position:relative; }
    [data-or-dictation-update]::after { content:""; position:absolute; width:6px; height:6px;
      right:2px; top:2px; border-radius:50%; background:#477bfa; pointer-events:none; }
    .or-handy-integration [hidden] { display:none!important; }
    .or-handy-setup-link { margin-inline-start:auto; text-decoration:underline; }
    .or-handy-setup-notice { padding-block:8px; }
    .or-handy-warm { display:flex; align-items:center; justify-content:space-between; gap:12px;
      min-height:44px; font-size:13px; cursor:pointer; }
    .or-handy-warm select { max-width:60%; min-height:36px; padding:3px 6px; color:inherit;
      background:var(--background,transparent); border:1px solid var(--border,#aaa); border-radius:7px; font-size:16px; }
    @media (pointer:coarse) { .or-handy-warm select { min-height:44px; } }
    .or-handy-pref { display:grid; gap:2px; }
    .settings-view .or-handy-integration { margin-bottom:24px; }
    .settings-view .or-handy-integration > h2 { margin:0 0 6px; font-size:20px; line-height:28px; }
    .settings-view .or-handy-integration > .or-handy-integration-desc {
      margin:4px 0 12px; font-size:14px; line-height:20px; color:var(--text,inherit); }
    .or-handy-version { display:inline-block; vertical-align:middle; margin-inline-start:8px;
      border:1px solid var(--border,#ddd); border-radius:999px; padding:0 7px;
      color:var(--subtext,#737373); line-height:18px; font-size:11px; font-weight:500; }
    .or-handy-updates { border-top:1px solid var(--border,#ddd); margin-top:12px; padding-top:12px; }
    .settings-view .or-handy-updates > h3 { margin:0 0 4px; font-size:14px; line-height:20px; font-weight:600; }
    .or-handy-updates .or-handy-warm { min-height:36px; }
    @media (pointer:coarse) { .or-handy-updates .or-handy-warm { min-height:44px; } }
    .or-handy-integration-card { border:1px solid var(--border,#ddd);
      border-radius:10px; padding:10px 16px 14px; }
    .or-handy-integration .or-handy-setup-actions { margin-top:8px; }
    .or-handy-integration .or-handy-action { border:1px solid var(--border,#aaa);
      background:var(--background,transparent); min-height:32px; text-decoration:none; }
    .or-handy-updates .or-handy-setup-actions > .or-handy-action:not([hidden]) {
      display:inline-flex; align-items:center; justify-content:center; box-sizing:border-box;
      max-width:100%; line-height:1.25; text-align:center; white-space:normal; }
    .or-handy-integration .or-handy-action:hover { background:var(--accent,rgba(128,128,128,.13)); }
    @media (pointer:coarse) { .or-handy-integration .or-handy-action { min-height:44px; } }
  `;
  document.head.append(style);
  // Reuse OpenResearch's existing picker and session-selection handlers.
  // Its tiny mobile dropdown is beside a much larger button that otherwise starts a new chat.
  function sideChatPickers(){
    for(const group of document.querySelectorAll('.workspace-mobile-nav .workspace-side-chats')){
      const [main,picker]=group.children;
      if(!main?.matches('button')||!picker?.matches('button[aria-haspopup="dialog"][aria-expanded]')){
        if(group.hasAttribute('data-or-side-picker')){
          group.removeAttribute('data-or-side-picker');
          main?.removeAttribute('aria-haspopup');main?.removeAttribute('aria-expanded');
        }
        continue;
      }
      group.setAttribute('data-or-side-picker','');
      main.setAttribute('aria-haspopup','dialog');
      const expanded=picker.getAttribute('aria-expanded');
      if(main.getAttribute('aria-expanded')!==expanded)main.setAttribute('aria-expanded',expanded);
    }
  }
  const mobilePickerGroup='.workspace-mobile-nav .workspace-side-chats[data-or-side-picker]';
  document.addEventListener('click',e=>{
    const group=e.target instanceof Element&&e.target.closest(mobilePickerGroup);
    if(!group||!group.firstElementChild.contains(e.target))return;
    const picker=group.children[1];
    if(!picker?.matches('button[aria-haspopup="dialog"]'))return;
    e.preventDefault();e.stopPropagation();
    if(picker.getAttribute('aria-expanded')!=='true')picker.click();
  },true);
  document.addEventListener('mousedown',e=>{
    // Prevent WebKit from blurring the search field and closing the picker before the row click.
    // Native clicks still perform selection, and keyboard focus and scrolling are unchanged.
    if(e.button===0&&e.target instanceof Element&&e.target.closest(
      '.workspace-mobile-nav .workspace-side-chats [role="dialog"] button'))e.preventDefault();
  },true);
  new MutationObserver(sideChatPickers).observe(document.body,{childList:true,subtree:true,
    attributes:true,attributeFilter:['aria-expanded']});
  sideChatPickers();

  const status=document.createElement('span');status.className='or-handy-status';status.setAttribute('role','status');
  const icons={
    idle:'<rect x="9" y="3" width="6" height="12" rx="3"/><path d="M5 10v2a7 7 0 0 0 14 0v-2M12 19v3"/>',
    recording:'<rect x="7" y="7" width="10" height="10" rx="2" fill="currentColor" stroke="none"/>',
    working:'<path d="M21 12a9 9 0 1 1-9-9"/>'
  };
  function updateMicButton(button,state,active){
    const label={idle:'Start Handy dictation',recording:'Recording with Handy',working:'Transcribing with Handy'}[state];
    if(button.dataset.state!==state){
      button.dataset.state=state;button.title=label;button.setAttribute('aria-label',label);
      button.innerHTML='<svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">'+icons[state]+'</svg>';
    }
    button.disabled=micState!=='idle';
    if(active&&state==='recording')button.setAttribute('aria-hidden','true');else button.removeAttribute('aria-hidden');
  }
  function setState(state){
    micState=state;
    for(const {button,input} of controls.values()){
      const active=input===panelAnchor;
      updateMicButton(button,active?state:'idle',active);
    }
  }
  const wrap=document.createElement('div');wrap.className='or-handy-panel';wrap.hidden=true;
  const head=document.createElement('div');head.className='or-handy-head';
  const title=document.createElement('span');title.textContent='Handy dictation';
  const close=document.createElement('button');close.type='button';close.textContent='Close';close.className='or-handy-action or-handy-close';
  head.append(title,close);
  const actions=document.createElement('div');actions.className='or-handy-actions';
  const insert=document.createElement('button');insert.type='button';insert.textContent='Insert into draft';insert.hidden=true;insert.className='or-handy-action or-handy-insert';
  const transcript=document.createElement('textarea');transcript.className='or-handy-input';
  transcript.setAttribute('aria-label','Review Handy transcript');transcript.rows=2;transcript.hidden=true;
  const setup=document.createElement('div');setup.className='or-handy-setup';setup.hidden=true;
  const instructions=document.createElement('span');instructions.className='or-handy-status';
  const command=document.createElement('textarea');command.className='or-handy-input or-handy-command';
  command.setAttribute('aria-label','Handy Mac setup command');command.rows=2;command.readOnly=true;
  const setupActions=document.createElement('div');setupActions.className='or-handy-setup-actions';
  const setupButton=(label)=>{
    const el=document.createElement('button');el.type='button';el.textContent=label;el.className='or-handy-action';return el;
  };
  const setupMessage=document.createElement('span');setupMessage.className='or-handy-status';
  setupMessage.setAttribute('role','status');
  const setupLink=document.createElement('a');setupLink.textContent='Set up dictation';
  setupLink.className='or-handy-action or-handy-setup-link';setupLink.hidden=true;
  setupLink.addEventListener('click',e=>{
    const settings=document.querySelector('button[aria-label="Settings"]');
    if(setupLink.getAttribute('href')!=='#' || !settings)return;
    e.preventDefault();settings.click();
  });
  const copy=setupButton('Copy command');
  const recheck=setupButton('Check again');
  setupActions.append(copy,recheck);setup.append(instructions,command,setupActions,setupMessage);
  const prefs=document.createElement('div');prefs.className='or-handy-pref';prefs.hidden=true;
  const versionInfo=document.createElement('span');versionInfo.className='or-handy-version';versionInfo.hidden=true;
  const modelInfo=document.createElement('div');modelInfo.className='or-handy-status';
  modelInfo.textContent='Checking speech model…';
  prefs.append(modelInfo,setup);
  function updateModelInfo(state){
    const labels={'not-loaded':'Not loaded',loading:'Loading',warm:'Warm',transcribing:'Transcribing'};
    const text=(state.modelLabel||'Parakeet TDT 0.6B v3')+' · '+(!state.ready?'Setup needed':labels[state.modelState]||'Ready');
    if(modelInfo.textContent!==text)modelInfo.textContent=text;
  }
  const microphoneKey='or-dictation-microphone';
  let microphone='', microphoneRefresh=0;
  try{microphone=localStorage.getItem(microphoneKey)||'';}catch{}
  const microphoneLabel=document.createElement('label');microphoneLabel.className='or-handy-warm';
  microphoneLabel.textContent='Microphone';
  const microphoneSelect=document.createElement('select');
  const microphoneHelp=document.createElement('span');microphoneHelp.className='or-handy-status';
  microphoneHelp.id='or-handy-microphone-help';
  microphoneSelect.setAttribute('aria-describedby',microphoneHelp.id);
  const option=(name,id)=>{const el=document.createElement('option');el.textContent=name;el.value=id;return el;};
  microphoneLabel.append(microphoneSelect);
  const lastMic=document.createElement('span');lastMic.className='or-handy-status';lastMic.hidden=true;
  const audioModeLabel=document.createElement('label');audioModeLabel.className='or-handy-warm';
  audioModeLabel.textContent='Turn off browser echo cancellation';
  const audioMode=document.createElement('input');audioMode.type='checkbox';
  const audioModeKey='or-dictation-no-echo-cancellation';
  try{audioMode.checked=localStorage.getItem(audioModeKey)==='1';}catch{}
  audioMode.addEventListener('change',()=>{try{localStorage.setItem(audioModeKey,audioMode.checked?'1':'0');}catch{}});
  const audioModeHelp=document.createElement('span');audioModeHelp.className='or-handy-status';
  audioModeHelp.id='or-handy-audio-mode-help';
  audioModeHelp.textContent='Try this if starting dictation lowers or distorts your music. It may pick up more sound from speakers.';
  audioMode.setAttribute('aria-describedby',audioModeHelp.id);
  audioModeLabel.append(audioMode);
  prefs.append(microphoneLabel,microphoneHelp,lastMic,audioModeLabel,audioModeHelp);
  function showActualInput(label,settings,matches){
    const observed=label||'Device name not reported by browser';
    const processing=typeof settings.echoCancellation==='boolean'
      ? ' · Echo cancellation '+(settings.echoCancellation?'on':'off') : '';
    lastMic.textContent=(matches?'Last mic reported by browser: ':'Unexpected input reported: ')+observed+processing;
    lastMic.hidden=false;
  }
  async function refreshMicrophones(){
    const generation=++microphoneRefresh;
    let inputs=[];
    try {
      inputs=(await navigator.mediaDevices.enumerateDevices())
        .filter(d=>d.kind==='audioinput'&&d.deviceId&&d.deviceId!=='default'&&d.deviceId!=='communications');
    }catch{}
    if(generation!==microphoneRefresh)return;
    microphoneSelect.replaceChildren(option('System default',''));
    const found=new Set();
    for(const d of inputs){
      if(found.has(d.deviceId))continue;
      found.add(d.deviceId);microphoneSelect.append(option(d.label||'Microphone '+found.size,d.deviceId));
    }
    if(microphone&&!found.has(microphone))microphoneSelect.append(option('Selected microphone (unavailable)',microphone));
    microphoneSelect.value=microphone;
    microphoneHelp.textContent=microphone&&!found.has(microphone)
      ? 'Reconnect the selected microphone or choose System default before recording.'
      : !navigator.mediaDevices?.enumerateDevices
      ? 'This browser does not expose microphone choices.'
      : !inputs.some(d=>d.label)
      ? 'After you allow microphone access during a dictation, return here to see available device names.'
      : 'Uses a microphone on this device. This choice is saved in this browser.';
  }
  microphoneSelect.addEventListener('change',()=>{
    microphone=microphoneSelect.value;
    try{localStorage.setItem(microphoneKey,microphone);}catch{}
    void refreshMicrophones();
  });
  navigator.mediaDevices?.addEventListener?.('devicechange',()=>{if(prefs.isConnected)void refreshMicrophones();});
  const warmLabel=document.createElement('label');warmLabel.className='or-handy-warm';warmLabel.textContent='Keep model warm';
  const warmToggle=document.createElement('select');
  for(const [value,label] of [['off','Off'],['idle','2 minutes'],['always','Until turned off']]){
    const option=document.createElement('option');option.value=value;option.textContent=label;warmToggle.append(option);
  }
  warmToggle.value=warmMode;
  const warmHint=()=>({
    off:'Loads the model for each recording.',
    idle:'Releases memory after 2 minutes idle.',
    always:'Keeps the model in memory after the first recording, until you turn it off or the preview restarts.'
  })[warmMode];
  const warmHelp=document.createElement('span');warmHelp.className='or-handy-status';warmHelp.id='or-handy-warm-help';
  warmToggle.setAttribute('aria-describedby',warmHelp.id);
  const timingHelp=document.createElement('span');timingHelp.className='or-handy-status';timingHelp.hidden=true;
  warmLabel.append(warmToggle);prefs.append(warmLabel,warmHelp,timingHelp);
  const ms=n=>n>=1000?(n/1000).toFixed(2)+' s':Math.round(n)+' ms';
  const updateRow=document.createElement('div');updateRow.className='or-handy-setup-actions';
  const updateButton=setupButton('Check for updates');
  const installUpdateButton=setupButton('Download and verify update');installUpdateButton.hidden=true;
  const restartUpdateButton=setupButton('Restart add-on to install');restartUpdateButton.hidden=true;
  let restartRequested=false;
  const updateStatus=document.createElement('span');updateStatus.className='or-handy-status';
  updateStatus.setAttribute('role','status');
  const releaseLink=document.createElement('a');releaseLink.className='or-handy-action';releaseLink.target='_blank';
  releaseLink.rel='noopener noreferrer';releaseLink.hidden=true;
  const updateLabel=document.createElement('label');updateLabel.className='or-handy-warm';
  updateLabel.textContent='Check for add-on updates daily';
  const autoUpdate=document.createElement('input');autoUpdate.type='checkbox';autoUpdate.disabled=true;
  const installLabel=document.createElement('label');installLabel.className='or-handy-warm';
  installLabel.textContent='Install verified updates on next start';
  const autoInstall=document.createElement('input');autoInstall.type='checkbox';autoInstall.disabled=true;
  const installHelp=document.createElement('span');installHelp.className='or-handy-status';
  installHelp.id='or-handy-auto-help';autoInstall.setAttribute('aria-describedby',installHelp.id);
  const oldDailyKey='or-dictation-check-daily';
  let changingUpdates=false, dailyEnabled=false, migrated=false;
  function syncUpdatePrefs(state,force=false){
    if(changingUpdates&&!force)return;
    dailyEnabled=Boolean(state.dailyCheck);
    autoUpdate.checked=dailyEnabled;
    autoUpdate.disabled=changingUpdates;
    autoInstall.checked=Boolean(state.autoInstall);
    autoInstall.disabled=!state.autoSupported;
    installHelp.textContent=state.autoSupported
      ? 'Shared across devices on this installation. Verified updates wait for the next add-on start.'
      : 'Launch the add-on with its Start command to use automatic installation.';
  }
  function sendUpdatePreference(kind,on){
    return fetch('/__handy/auto-update',{method:'POST',headers:{'X-Preview-Token':token,
      'X-Preview-Update-Setting':kind,'X-Preview-Auto':on?'on':'off'}}).then(async r=>{
      const d=await r.json();
      if(!r.ok)throw Error(d.error);
      return d;
    });
  }
  async function changeUpdatePref(kind,on){
    if(changingUpdates)return;
    changingUpdates=true;autoUpdate.disabled=true;autoInstall.disabled=true;
    try{
      const d=await sendUpdatePreference(kind,on);
      syncUpdatePrefs(d,true);
      if(on)void checkForUpdates(true);
    }catch(e){
      const current=await checkHost().catch(()=>null);
      if(current)syncUpdatePrefs(current,true);
      else {(kind==='daily'?autoUpdate:autoInstall).checked=!on;}
      updateStatus.textContent=e.message;
    }finally{changingUpdates=false;autoUpdate.disabled=false;}
  }
  autoUpdate.addEventListener('change',()=>{void changeUpdatePref('daily',autoUpdate.checked);});
  autoInstall.addEventListener('change',()=>{void changeUpdatePref('install',autoInstall.checked);});
  const updates=document.createElement('section');updates.className='or-handy-updates';updates.setAttribute('aria-labelledby','or-handy-updates-title');
  const updatesTitle=document.createElement('h3');updatesTitle.id='or-handy-updates-title';updatesTitle.textContent='Updates';
  const updatesHelp=document.createElement('div');updatesHelp.className='or-handy-status';
  updatesHelp.textContent='These preferences apply to every browser connected to this Mac. Daily checks run while the page is open.';
  installLabel.append(autoInstall);
  updateLabel.append(autoUpdate);
  updateRow.append(updateButton,installUpdateButton,restartUpdateButton,releaseLink);
  updates.append(updatesTitle,updatesHelp,updateLabel,installLabel,installHelp,updateRow,updateStatus);prefs.append(updates);
  let updateAvailable=false;
  function mountUpdateBadge(){
    const badge=document.querySelector('button[aria-label="Settings"]');
    if(badge)badge.toggleAttribute('data-or-dictation-update',updateAvailable);
  }
  async function checkForUpdates(manual=false,install=false){
    if(updateButton.disabled||restartRequested)return;
    updateButton.disabled=true;installUpdateButton.disabled=true;restartUpdateButton.disabled=true;
    if(manual){
      releaseLink.hidden=true;installUpdateButton.hidden=true;restartUpdateButton.hidden=true;
      updateStatus.textContent=install?'Downloading and verifying…':'Checking GitHub…';
    }
    try{
      const r=await fetch('/__handy/check-update',{method:'POST',headers:{'X-Preview-Token':token,'X-Preview-Check':install?'install':manual?'manual':'daily'}});
      const result=await r.json();if(!r.ok)throw Error(result.error);
      syncUpdatePrefs(result);
      if(result.skipped)return;
      if(result.unavailable){
        if(manual){
          const checks=[result.apiStatus&&'API '+result.apiStatus,result.webStatus&&'release page '+result.webStatus].filter(Boolean);
          updateStatus.textContent='Installed '+result.version+'. Could not check GitHub'
            +(checks.length?' ('+checks.join(', ')+').':'. Open the release page to check manually.');
          releaseLink.textContent='Open releases';releaseLink.href=result.releases;releaseLink.hidden=false;
        }
      }else if(result.update){
        updateAvailable=true;mountUpdateBadge();
        const queued=result.queued===result.latest;
        updateStatus.textContent=queued
          ? 'Version '+result.latest+' is verified and ready. '+(result.restartSupported
            ? 'You can restart the add-on now.' : 'Restart the launcher on the Mac to install it.')
          : (result.autoError||'Version '+result.latest+' is available (installed: '+result.version+').');
        installUpdateButton.hidden=queued||!result.restartSupported;
        restartUpdateButton.hidden=!queued||!result.restartSupported;
        releaseLink.textContent='View on GitHub';releaseLink.href=result.releaseUrl;releaseLink.hidden=false;
      }else{
        updateAvailable=false;mountUpdateBadge();
        updateStatus.textContent=manual?'Up to date: '+result.version+'.':'';
        releaseLink.hidden=true;installUpdateButton.hidden=true;restartUpdateButton.hidden=true;
      }
    }catch(e){if(manual)updateStatus.textContent=e.message||'Could not check for updates.';}
    finally{updateButton.disabled=false;installUpdateButton.disabled=false;restartUpdateButton.disabled=false;}
  }
  async function checkIfDue(){
    if(document.hidden)return;
    try{
      const state=await checkHost();
      syncUpdatePrefs(state);
      if(dailyEnabled)void checkForUpdates();
    }catch{}
  }
  updateButton.addEventListener('click',()=>{void checkForUpdates(true);});
  installUpdateButton.addEventListener('click',()=>{void checkForUpdates(true,true);});
  restartUpdateButton.addEventListener('click',async()=>{
    if(restartRequested||restartUpdateButton.disabled)return;
    restartRequested=true;restartUpdateButton.disabled=true;updateButton.disabled=true;
    try{
      const r=await fetch('/__handy/restart-update',{method:'POST',headers:{'X-Preview-Token':token}});
      const d=await r.json();if(!r.ok)throw Error(d.error);
      updateStatus.textContent='Restart requested for v'+d.version+'. The add-on waits for dictation to finish. Refresh this page after it restarts.';
    }catch(e){
      restartRequested=false;restartUpdateButton.disabled=false;updateButton.disabled=false;
      updateStatus.textContent=e.message||'Could not restart the add-on.';
    }
  });
  void checkIfDue();
  const updateTimer=setInterval(checkIfDue,60*60*1000);
  window.addEventListener('pagehide',e=>{if(!e.persisted)clearInterval(updateTimer);},{once:true});
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)void checkIfDue();});
  async function refreshPrefs(){
    void refreshMicrophones();
    warmToggle.disabled=true;warmHelp.textContent='Checking the Mac…';
    timingHelp.hidden=!lastTiming;
    if(lastTiming){
      const {total, prepareMs, transcribeMs, macMs, backend}=lastTiming;
      const label={handy:'regular',warm:'warm','warm-start':'model starting','handy-fallback':'regular fallback'}[backend]||'';
      timingHelp.textContent='Last dictation: '+ms(total)+' total · '+ms(Math.max(0,total-macMs))+
        ' phone / connection · '+ms(prepareMs)+' audio prep · '+ms(transcribeMs)+' transcription ('+label+').';
    }
    try{
      const state=await checkHost();
      const {warmAvailable}=state;
      updateModelInfo(state);
      versionInfo.hidden=!state.addonVersion;
      versionInfo.textContent=state.addonVersion?'v'+state.addonVersion:'';
      setup.hidden=state.ready;
      syncUpdatePrefs(state);
      if(!state.ready){
        instructions.textContent='Missing: '+state.missing.join(', ')+'. Run this once in Terminal on the Mac, then check again.';
        command.value=state.setupCommand;
      }
      warmToggle.value=warmAvailable?warmMode:'off';
      warmToggle.disabled=!warmAvailable;
      warmHelp.textContent=warmAvailable ? warmHint() :
        'Warm mode is not installed on this Mac. Regular dictation is unchanged.';
    }catch(e){warmHelp.textContent=e.message;}
  }
  warmToggle.addEventListener('change',async()=>{
    warmMode=warmToggle.value;
    try{localStorage.setItem(warmKey,warmMode);}catch{}
    warmHelp.textContent=warmHint();
    try{
      const r=await fetch('/__handy/warm-mode',{method:'POST',headers:{'X-Preview-Token':token,'X-Preview-Warm':warmMode}});
      if(!r.ok)throw Error();
    }catch{warmHelp.textContent='Preference saved here, but the Mac did not acknowledge the change. Try selecting it again when connected.';}
  });
  const clock=document.createElement('span');clock.className='or-handy-clock';clock.setAttribute('aria-hidden','true');clock.hidden=true;
  const recordingButton=(label,svg,cls)=>{
    const el=setupButton(label);el.classList.add('or-handy-record-action');
    if(cls)el.classList.add(cls);
    el.title=label;el.setAttribute('aria-label',label);
    el.innerHTML='<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round">'+svg+'</svg>';
    return el;
  };
  const cancel=recordingButton('Cancel recording and discard audio','<path d="M6 6l12 12M18 6L6 18"/>');
  const finish=recordingButton('Stop recording and transcribe',icons.recording,'or-handy-finish');
  cancel.addEventListener('click',()=>{
    if(recorder?.state!=='recording')return;
    recorder.onstop=null;recorder.ondataavailable=null;recorder.onerror=null;
    recorder.stop();recorder=null;chunks=[];release();endCapture();
    pending=false;close.disabled=false;setState('idle');panel('hidden');
  });
  let stoppedAt=0;
  const stopRecording=()=>{if(recorder?.state==='recording'){stoppedAt=performance.now();recorder.stop();}};
  finish.addEventListener('click',stopRecording);
  actions.append(cancel,status,clock,setupLink,insert,finish);wrap.append(head,transcript,actions);
  function panel(mode){
    wrap.dataset.mode=mode;wrap.hidden=mode==='hidden';
    head.hidden=mode!=='review';
    setupLink.hidden=mode!=='setup';
    clock.hidden=mode!=='recording';cancel.hidden=clock.hidden;finish.hidden=clock.hidden;
    if(mode!=='review'){transcript.hidden=true;insert.hidden=true;}
  }
  panel('hidden');
  function showSetup(){
    const project=location.pathname.match(/^\/projects\/[^/]+/);
    setupLink.href=project?project[0]+'/settings/integrations#dictation-addon':'#';
    panel('setup');status.textContent='Dictation needs setup on the Mac.';
  }
  async function checkHost(){
    const r=await fetch('/__handy/status',{headers:{'X-Preview-Token':token},cache:'no-store'});
    if(!r.ok)throw Error('Could not check the Mac setup. Refresh this page and retry.');
    hostSetup=await r.json();
    if(!migrated){
      migrated=true;
      try{
        if(!hostSetup.prefsInitialized && localStorage.getItem(oldDailyKey)==='1'){
          hostSetup={...hostSetup,...await sendUpdatePreference('migrate',true)};
        }
        localStorage.removeItem(oldDailyKey);
      }catch{}
    }
    return hostSetup;
  }
  function showReady(){
    panel('notice');title.textContent='Handy dictation';status.textContent='Ready. Tap the mic to record.';
  }
  copy.addEventListener('click',async()=>{
    try{await navigator.clipboard.writeText(command.value);setupMessage.textContent='Copied the Mac setup command.';}
    catch{command.focus();command.select();setupMessage.textContent='Select and copy the command above.';}
  });
  recheck.addEventListener('click',async()=>{
    recheck.disabled=true;setupMessage.textContent='Checking the Mac…';
    try{await refreshPrefs();setupMessage.textContent=hostSetup?.ready?'Ready to dictate.':'';}
    catch(e){setupMessage.textContent=e.message;}
    finally{recheck.disabled=false;}
  });
  void checkHost().catch(()=>{});
  close.addEventListener('click',()=>{if(!pending){panel('hidden');transcript.value='';}});
  function composers(){
    // Main and side chats are both chat panes. Ignore unrelated text boxes
    // (settings, search, message edits, forms and the transcript review box).
    return [...document.querySelectorAll('.chat-pane .composer-input')].flatMap(input=>{
      const attach=input.querySelector('button.composer-attach,button[aria-label="Attach files"]');
      const el=input.querySelector(query);
      return attach&&el&&el.getClientRects().length&&!el.closest('[inert],[hidden],[aria-hidden="true"]')
        ? [{input,attach,el}] : [];
    });
  }
  function contextOf(el){
    const heading=el.closest('.chat-pane')?.firstElementChild;
    const titles=[...(heading?.querySelectorAll('[title]')||[])].map(n=>n.getAttribute('title'));
    return {url:location.href, heading, title:JSON.stringify(titles)};
  }
  function sameTarget(){
    if(!target?.isConnected||!thread||targetChanged||!composers().some(c=>c.el===target))return false;
    const now=contextOf(target);
    return now.url===thread.url&&now.heading===thread.heading&&now.title===thread.title;
  }
  const linesOf = el => el.matches('.cm-content')
    ? [...el.children].filter(child=>child.classList.contains('cm-line')) : [el];
  const textNodes = root => {
    const walk=document.createTreeWalker(root,NodeFilter.SHOW_TEXT,{
      acceptNode:node=>node.parentElement?.closest('.cm-placeholder,[contenteditable="false"]')
        ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT
    });
    const nodes=[]; while(walk.nextNode())nodes.push(walk.currentNode);
    return nodes;
  };
  const plain = root => textNodes(root).map(n=>n.data).join('');
  const readDraft = el => el instanceof HTMLTextAreaElement?el.value:linesOf(el).map(plain).join('\n');
  function currentCaret(el){
    const text=readDraft(el);
    if(el instanceof HTMLTextAreaElement){
      if(document.activeElement!==el)return null;
      return {el,text,offset:el.selectionDirection==='backward'?el.selectionStart:el.selectionEnd};
    }
    const sel=window.getSelection();
    const node=sel?.focusNode;
    if(!node || !el.contains(node))return null;
    const lines=linesOf(el);
    if(node===el){
      const following=el.childNodes[sel.focusOffset];
      const index=lines.indexOf(following);
      if(index>=0)return {el,text,offset:lines.slice(0,index).reduce((n,l)=>n+plain(l).length+1,0)};
      if(sel.focusOffset===el.childNodes.length)return {el,text,offset:text.length};
      return null;
    }
    const idx=lines.findIndex(l=>l.contains(node));
    if(idx<0)return null;
    try{
      const range=document.createRange();
      range.selectNodeContents(lines[idx]);range.setEnd(node,sel.focusOffset);
      const prefix=range.cloneContents();
      prefix.querySelectorAll('.cm-placeholder,[contenteditable="false"]').forEach(n=>n.remove());
      const offset=lines.slice(0,idx).reduce((n,l)=>n+plain(l).length+1,0)+(prefix.textContent||'').length;
      return {el,text,offset:Math.min(offset,text.length)};
    }catch{return null;}
  }
  function noteCaret(el){
    if(!el)return;
    const c=currentCaret(el);
    if(c){
      savedCarets.set(el,c);
      if(pending&&el===target&&sameTarget())recordingCaret=c;
    }
  }
  function noteFocusedCaret(){
    const focused=document.activeElement;
    if(focused&&controls.has(focused))noteCaret(focused);
  }
  document.addEventListener('selectionchange',noteFocusedCaret);
  document.addEventListener('input',noteFocusedCaret);
  // Side chat tabs can change without a full page navigation. When someone
  // clicks outside the target while recording, never guess where to insert.
  document.addEventListener('pointerdown',event=>{
    if(!pending||!target?.closest('[data-side-chat]'))return;
    const node=event.target;
    if(node instanceof Element && !target.contains(node) && !wrap.contains(node) &&
       !controls.get(target)?.button.contains(node))targetChanged=true;
  },true);
  function restoreCaret(el,offset){
    el.focus({preventScroll:true});
    if(el instanceof HTMLTextAreaElement){el.setSelectionRange(offset,offset);return true;}
    const sel=window.getSelection();
    if(!sel)return false;
    const range=document.createRange(), lines=linesOf(el);
    let remaining=offset;
    for(const line of lines){
      const nodes=textNodes(line), len=nodes.reduce((n,v)=>n+v.length,0);
      if(remaining>len){remaining-=len+1;continue;}
      let local=remaining;
      for(const node of nodes){
        if(local<=node.length){range.setStart(node,local);range.collapse(true);sel.removeAllRanges();sel.addRange(range);return true;}
        local-=node.length;
      }
      range.setStart(line,0);range.collapse(true);sel.removeAllRanges();sel.addRange(range);return true;
    }
    return false;
  }
  function insertDraft(text) {
    if(!sameTarget())return false;
    const before=readDraft(target);
    const caret=recordingCaret || savedCarets.get(target);
    if(caret?.el===target && caret.text!==before)return false;
    const offset=caret?.el===target?caret.offset:before.length;
    const left=before.slice(0,offset), right=before.slice(offset);
    // Join words naturally without moving or replacing existing draft text.
    const prefix=left && !/[\s([{“‘]$/u.test(left) && !/^[,.;:!?)}\]”’]/u.test(text)?' ':'';
    const suffix=right && !/^[\s,.;:!?)}\]”’]/u.test(right) && !/\s$/u.test(text)?' ':'';
    const addition=prefix+text+suffix;
    const expected=left+addition+right;
    if(!restoreCaret(target,offset))return false;
    try{document.execCommand('insertText',false,addition);}catch{}
    const after=readDraft(target);
    if(after!==before)return after===expected;
    try {
      const transfer=new DataTransfer();
      transfer.setData('text/plain',addition);
      target.dispatchEvent(new ClipboardEvent('paste',{bubbles:true,cancelable:true,clipboardData:transfer}));
    } catch {}
    return readDraft(target)===expected;
  }
  function showTranscriptFallback(text) {
    panel('review');title.textContent='Transcript';transcript.value=text;transcript.hidden=false;insert.hidden=false;
    status.textContent='Could not insert automatically.';
  }
  const integrationsCard=document.createElement('section');
  integrationsCard.className='or-handy-integration settings-stack-section';integrationsCard.id='dictation-addon';
  const integrationsTitle=document.createElement('h2');integrationsTitle.textContent='Dictation add-on';integrationsTitle.append(versionInfo);
  const integrationsDesc=document.createElement('p');
  integrationsDesc.className='or-handy-integration-desc';
  integrationsDesc.textContent='Local speech-to-text for the browser. These settings are separate from OpenResearch app updates.';
  const integrationsBody=document.createElement('div');integrationsBody.className='or-handy-integration-card';
  integrationsCard.append(integrationsTitle,integrationsDesc,integrationsBody);

  function mountIntegration(){
    const stack=/^\/projects\/[^/]+\/settings\/integrations\/?$/.test(location.pathname)
      ? document.querySelector('.settings-view .settings-stack') : null;
    if(stack){
      if(integrationsCard.parentElement!==stack){
        integrationsBody.append(prefs);prefs.hidden=false;
        stack.prepend(integrationsCard);
        void refreshPrefs();
        if(location.hash==='#dictation-addon')integrationsCard.scrollIntoView({block:'start'});
      }
    }else if(integrationsCard.isConnected){
      integrationsCard.remove();
    }
  }
  const statusTimer=setInterval(()=>{
    if(integrationsCard.isConnected && !document.hidden)void checkHost().then(s=>{updateModelInfo(s);syncUpdatePrefs(s);},()=>{});
  },4000);
  window.addEventListener('pagehide',()=>clearInterval(statusTimer),{once:true});
  function mount(){
    mountIntegration();mountUpdateBadge();
    const visible=composers();
    const editors=new Set(visible.map(c=>c.el));
    for(const [el,{button}] of controls)if(!editors.has(el)){button.remove();controls.delete(el);}
    for(const {input,attach,el} of visible){
      let control=controls.get(el);
      if(!control){
        const button=document.createElement('button');button.type='button';
        button.className=[...attach.classList].filter(c=>c!=='composer-attach').join(' ')+' or-handy-trigger';
        button.addEventListener('pointerdown',()=>noteCaret(el));
        button.addEventListener('click',()=>void startDictation(el,input));
        control={button,input};controls.set(el,control);
        updateMicButton(button,input===panelAnchor?micState:'idle',input===panelAnchor);
      }
      const anchor=attach.parentElement.tagName==='SPAN'?attach.parentElement:attach;
      if(anchor.nextElementSibling!==control.button)anchor.after(control.button);
    }
    if(!wrap.hidden&&!wrap.isConnected&&visible[0])visible[0].input.after(wrap);
  }
  new MutationObserver(mount).observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:['inert','hidden','aria-hidden','aria-readonly','disabled','contenteditable']});
  mount();
  let captureId=null,captureHeartbeat;
  async function sendCapture(action,id){
    const r=await fetch('/__handy/capture',{method:'POST',keepalive:action==='end',headers:{
      'X-Preview-Token':token,'X-Preview-Capture':action,'X-Preview-Capture-Id':id
    }});
    if(!r.ok)throw Error((await r.json().catch(()=>null))?.error||'Could not reserve the microphone.');
  }
  async function beginCapture(){
    if(!hostSetup?.restartSupported)return;
    const id=crypto.randomUUID();
    await sendCapture('start',id);
    captureId=id;
    captureHeartbeat=setInterval(()=>void sendCapture('renew',id).catch(()=>{}),20000);
  }
  function endCapture(){
    clearInterval(captureHeartbeat);
    const id=captureId;captureId=null;
    if(id)void sendCapture('end',id).catch(()=>{});
  }
  function release(){clearTimeout(timer);clearInterval(pulseTimer);stream?.getTracks().forEach(t=>t.stop());stream=null;}
  window.addEventListener('pagehide',()=>{if(recorder?.state==='recording'){recorder.onstop=null;recorder.stop();}release();endCapture();});
  async function startDictation(el,input){
    if(pending||!controls.has(el))return;
    panelAnchor=input;input.after(wrap);
    panel('notice');
    if(!hostSetup){
      pending=true;status.textContent='Checking the Mac…';
      try{const state=await checkHost();if(state.ready)showReady();else showSetup(state);}
      catch(e){status.textContent=e.message;}
      finally{pending=false;}
      return;
    }
    if(!hostSetup.ready){showSetup(hostSetup);return;}
    title.textContent='Handy dictation';
    if(!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder==='undefined'){
      status.textContent='Microphone unavailable in this browser. Try Safari.';return;
    }
    target=el;thread=contextOf(target);targetChanged=false;
    const liveCaret=target?currentCaret(target):null;
    recordingCaret=liveCaret||savedCarets.get(target)||null;
    pending=true;insert.hidden=true;transcript.hidden=true;status.textContent='';
    if(!target){pending=false;status.textContent='Open an OpenResearch prompt first.';return;}
    panel('hidden');
    try{await beginCapture();}
    catch(e){
      pending=false;setState('idle');panel('notice');status.textContent=e.message;return;
    }
    try{
      const requestedMic=microphone;
      const audio={};
      if(requestedMic)audio.deviceId={exact:requestedMic};
      if(audioMode.checked)audio.echoCancellation=false;
      stream=await navigator.mediaDevices.getUserMedia({audio:Object.keys(audio).length?audio:true,video:false});
      const track=stream.getAudioTracks()[0];
      const actual=track?.getSettings?.()||{};
      const matches=!requestedMic||!actual.deviceId||actual.deviceId===requestedMic;
      showActualInput(track?.label,actual,matches);
      if(!track||!matches){
        release();endCapture();pending=false;setState('idle');panel('notice');
        status.textContent='The browser did not open the selected microphone. Check the microphone setting and try again.';
        return;
      }
      const mime=['audio/mp4','audio/webm;codecs=opus','audio/webm'].find(m=>MediaRecorder.isTypeSupported(m));
      recorder=new MediaRecorder(stream,mime?{mimeType:mime}:undefined);chunks=[];
      recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};
      recorder.onerror=()=>{release();endCapture();pending=false;close.disabled=false;setState('idle');panel('notice');status.textContent='Recording failed.';};
      recorder.onstop=async()=>{
        release();setState('working');panel('working');status.textContent='Transcribing…';
        try{
          const clip=new Blob(chunks,{type:recorder.mimeType||mime||'audio/mp4'});
          const r=await fetch('/__handy/transcribe',{method:'POST',headers:{'X-Preview-Token':token,'X-Preview-Warm':warmMode,...(captureId?{'X-Preview-Capture-Id':captureId}:{})},body:clip});
          const d=await r.json();
          if(r.status===503&&Array.isArray(d.missing)){hostSetup=d;showSetup(d);return;}
          if(!r.ok)throw Error(d.error);
          const text=d.text.trim();
          if(insertDraft(text)) {panel('hidden');transcript.value='';}
          else showTranscriptFallback(text);
          if(d.timing)lastTiming={...d.timing,backend:d.backend,total:performance.now()-(stoppedAt||performance.now())};
        }catch(e){panel('notice');status.textContent=e.message||'Could not transcribe.';}
        finally{endCapture();chunks=[];pending=false;close.disabled=false;setState('idle');}
      };
      stoppedAt=0;recorder.start();timer=setTimeout(stopRecording,60000);
      setState('recording');close.disabled=true;panel('recording');started=Date.now();
      status.textContent='Recording';clock.textContent='0:00';
      pulseTimer=setInterval(()=>{const sec=Math.floor((Date.now()-started)/1000);
        clock.textContent=Math.floor(sec/60)+':'+String(sec%60).padStart(2,'0');},1000);
    }catch(e){release();endCapture();pending=false;close.disabled=false;setState('idle');panel('notice');status.textContent=e.name==='NotAllowedError'?'Allow microphone access for this page in your browser.':microphone&&['NotFoundError','OverconstrainedError','NotReadableError'].includes(e.name)?'The selected microphone is unavailable. Reconnect it or choose another under Settings → Integrations → Dictation add-on.':'Could not start the microphone.';}
  }
  insert.addEventListener('click',()=>{
    if(!sameTarget()){status.textContent='Prompt changed. Copy the text instead.';return;}
    const text=transcript.value.trim();if(!text)return;
    const moved=target?currentCaret(target):null; if(moved)recordingCaret=moved;
    if(!insertDraft(text)){status.textContent='Copy the text instead.';return;}
    panel('hidden');transcript.value='';
  });
})();
