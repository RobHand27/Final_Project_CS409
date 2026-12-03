    const platforms=[
      {id:'canvas',name:'Canvas',abbr:'CV',host:'canvas.illinois.edu'},
      {id:'prairielearn',name:'PrairieLearn',abbr:'PL',host:'us.prairielearn.com'},
      {id:'gradescope',name:'Gradescope',abbr:'GS',host:'gradescope.com'}
    ];
    const currentDate=new Date();
    currentDate.setHours(0,0,0,0);
    let visibleDate=new Date(currentDate);
    let currentView='month';
    let onboardingName='';
    const connectedPlatforms=new Set();

    function renderSignUp(mode='signup'){
      document.getElementById('onboarding').hidden=false;
      document.getElementById('app').hidden=true;
      const isLogin=mode==='login';
      document.getElementById('onboarding').innerHTML=`
        <main class="onboarding-page">
          <section class="auth-intro">
            <div class="auth-brand"><span class="brand-mark">D</span><strong>Duely</strong></div>
            <h1>Every assignment from every platform, on one calendar.</h1>
            <ul>
              <li>Connect Canvas, PrairieLearn, and Gradescope once.</li>
              <li>See every due date in one place, and jump straight to the assignment.</li>
              <li>Get suggestions for which days to work on what.</li>
            </ul>
            <div class="auth-art" aria-hidden="true">
              <div class="art-platform art-canvas">CV</div><div class="art-platform art-pl">PL</div><div class="art-platform art-gs">GS</div>
              <div class="art-lines"></div><div class="art-calendar"><span>Duely calendar</span><div></div><div></div><div></div></div>
            </div>
          </section>
          <section class="auth-main">
            <div class="auth-card">
              <div class="auth-tabs" role="tablist">
                <button type="button" class="${isLogin?'':'active'}" data-auth-mode="signup">Sign up</button>
                <button type="button" class="${isLogin?'active':''}" data-auth-mode="login">Log in</button>
              </div>
              <form id="accountForm" novalidate>
                ${isLogin?`
                  <label>Email
                    <input name="email" type="email" autocomplete="email" placeholder="you@illinois.edu" required>
                  </label>
                  <label>Password
                    <input name="password" type="password" autocomplete="current-password" required>
                  </label>
                  <p class="form-hint">Log in is a visual prototype and is not connected to an account service.</p>
                  <p class="form-error" id="formError" role="alert"></p>
                  <button class="primary auth-submit" type="submit">Log in</button>
                `:`
                  <label>Name
                    <input name="name" type="text" autocomplete="name" placeholder="Your name" required>
                  </label>
                  <label>Illinois email
                    <input name="email" type="email" autocomplete="email" placeholder="you@illinois.edu" required>
                  </label>
                  <p class="form-hint">Use your @illinois.edu address.</p>
                  <label>Password
                    <input name="password" type="password" autocomplete="new-password" minlength="8" required>
                  </label>
                  <p class="form-hint">At least 8 characters.</p>
                  <label>Confirm password
                    <input name="confirmPassword" type="password" autocomplete="new-password" minlength="8" required>
                  </label>
                  <p class="form-error" id="formError" role="alert"></p>
                  <button class="primary auth-submit" type="submit">Create account</button>
                  <p class="prototype-note">Prototype only: your details are validated locally and are not saved or sent.</p>
                `}
              </form>
            </div>
          </section>
        </main>`;

      document.querySelectorAll('[data-auth-mode]').forEach(button=>{
        button.onclick=()=>renderSignUp(button.dataset.authMode);
      });
      document.getElementById('accountForm').onsubmit=event=>{
        event.preventDefault();
        const form=event.currentTarget;
        const email=form.elements.email.value.trim();
        if(isLogin){
          document.getElementById('formError').textContent='';
          if(form.reportValidity()){
            document.getElementById('formError').textContent='Log in is not connected to an account service in this prototype.';
          }
          return;
        }
        const error=document.getElementById('formError');
        error.textContent='';
        if(!form.reportValidity()) return;
        if(!/^[^@\s]+@illinois\.edu$/i.test(email)){
          error.textContent='Please use your @illinois.edu email address.';
          form.elements.email.focus();
          return;
        }
        if(form.elements.password.value!==form.elements.confirmPassword.value){
          error.textContent='Passwords do not match.';
          form.elements.confirmPassword.focus();
          return;
        }
        onboardingName=form.elements.name.value.trim();
        renderPlatformSetup(true);
      };
    }

    function renderPlatformSetup(isOnboarding){
      const container=document.getElementById('onboarding');
      container.hidden=!isOnboarding;
      document.getElementById('app').hidden=isOnboarding;
      const greetingName=onboardingName ? `, <span id="connectName"></span>` : '';
      container.innerHTML=`
        <main class="platform-setup ${isOnboarding?'onboarding-setup':''}">
          ${isOnboarding?`<div class="setup-progress"><span class="complete">✓ &nbsp; Create account</span><span class="progress-line"></span><strong>2 &nbsp; Connect platforms</strong><span class="progress-line"></span><span>3 &nbsp; Your calendar</span></div>`:''}
          <h1>Where are your assignments${greetingName}?</h1>
          <p class="setup-intro">Connect each platform your courses use. Duely only reads assignment names, due dates and descriptions. You can add or remove platforms later.</p>
          <div class="platform-cards">
            ${platforms.map(platform=>{
              const connected=connectedPlatforms.has(platform.id);
              return `<article class="setup-platform-card">
                <div class="platform-card-heading"><span class="platform-icon">${platform.abbr}</span><div><h2>${platform.name}</h2><p>${platform.host}</p></div></div>
                <p>Assignment names, due dates and descriptions. Read-only.</p>
                <div class="platform-card-actions">
                  <span class="connection-status ${connected?'connected':''}">${connected?'Connected (demo)':'Not connected'}</span>
                  <button type="button" class="${connected?'secondary':'primary'}" data-setup-platform="${platform.id}">${connected?'Disconnect':`Connect ${platform.name}`}</button>
                </div>
              </article>`;
            }).join('')}
          </div>
          <div class="setup-footer">
            <span>${connectedPlatforms.size} of ${platforms.length} connected</span>
            ${isOnboarding?'<button class="text-button" type="button" id="skipSetup">Skip for now</button>':''}
            <button class="primary continue-button" type="button" id="continueSetup" ${connectedPlatforms.size===0?'disabled':''}>Continue to my calendar →</button>
          </div>
          <p class="prototype-note setup-note">Connections are simulated in this prototype; no external sign-in or data transfer occurs.</p>
        </main>`;

      if(onboardingName){
        container.querySelector('#connectName').textContent=onboardingName.split(/\\s+/)[0];
      }
      container.querySelectorAll('[data-setup-platform]').forEach(button=>{
        button.onclick=()=>{
          const platform=platforms.find(item=>item.id===button.dataset.setupPlatform);
          if(connectedPlatforms.has(platform.id)){
            confirmDisconnect(platform,isOnboarding);
          }else{
            requestPlatformConnection(platform,isOnboarding);
          }
        };
      });
      document.getElementById('continueSetup').onclick=showCalendar;
      const skipButton=document.getElementById('skipSetup');
      if(skipButton) skipButton.onclick=showCalendar;
    }

    function requestPlatformConnection(platform,isOnboarding){
      openModal(
        `Connect ${platform.name}`,
        'This prototype simulates a connection. It will not open an external sign-in or transfer data.',
        'Connect in demo',
        ()=>{
          connectedPlatforms.add(platform.id);
          if(isOnboarding) renderPlatformSetup(true);
          else renderConnections();
        }
      );
    }

    function confirmDisconnect(platform,isOnboarding){
      openModal(
        `Disconnect ${platform.name}?`,
        'This only removes the simulated connection in this prototype.',
        'Disconnect',
        ()=>{
          connectedPlatforms.delete(platform.id);
          if(isOnboarding) renderPlatformSetup(true);
          else renderConnections();
        }
      );
    }

    function showCalendar(){
      document.getElementById('onboarding').hidden=true;
      document.getElementById('app').hidden=false;
      setPage('calendar');
    }

    function formatDate(date,options){
      return date.toLocaleDateString(undefined,options);
    }

    function sameDate(first,second){
      return first.getFullYear()===second.getFullYear()
        && first.getMonth()===second.getMonth()
        && first.getDate()===second.getDate();
    }

    function startOfWeek(date){
      const start=new Date(date);
      start.setDate(start.getDate()-start.getDay());
      return start;
    }

    function renderMonth(){
      const first=new Date(visibleDate.getFullYear(),visibleDate.getMonth(),1);
      const gridStart=new Date(first);
      gridStart.setDate(first.getDate()-first.getDay());
      let html='<div class="month-grid">';
      ['SUN','MON','TUE','WED','THU','FRI','SAT'].forEach(day=>html+=`<div class="weekday">${day}</div>`);
      for(let index=0;index<42;index++){
        const date=new Date(gridStart);
        date.setDate(gridStart.getDate()+index);
        const classes=[
          'day',
          date.getMonth()!==visibleDate.getMonth()?'out':'',
          sameDate(date,currentDate)?'today':''
        ].filter(Boolean).join(' ');
        html+=`<div class="${classes}"><div class="day-num">${date.getDate()}</div></div>`;
      }
      html+='</div>';
      document.getElementById('content').innerHTML=`<div class="calendar-shell">${html}</div>`;
      document.getElementById('pageTitle').textContent=formatDate(visibleDate,{month:'long',year:'numeric'});
    }

    function renderWeek(){
      const firstDay=startOfWeek(visibleDate);
      let html='<div class="week-grid">';
      for(let index=0;index<7;index++){
        const date=new Date(firstDay);
        date.setDate(firstDay.getDate()+index);
        html+=`<div class="week-col"><h4>${formatDate(date,{weekday:'short',month:'short',day:'numeric'})}</h4></div>`;
      }
      html+='</div>';
      document.getElementById('content').innerHTML=`<div class="calendar-shell">${html}</div>`;
      const lastDay=new Date(firstDay);
      lastDay.setDate(firstDay.getDate()+6);
      document.getElementById('pageTitle').textContent=`${formatDate(firstDay,{month:'short',day:'numeric'})} – ${formatDate(lastDay,{month:'short',day:'numeric',year:'numeric'})}`;
    }

    function renderList(){
      document.getElementById('content').innerHTML='<div class="list-view"><div class="empty-state"><h3>No assignments yet</h3><p>Connect a platform to see your upcoming assignments here.</p></div></div>';
      document.getElementById('pageTitle').textContent=formatDate(visibleDate,{weekday:'long',month:'short',day:'numeric',year:'numeric'});
    }

    function renderCalendar(){
      document.getElementById('dateControls').hidden=false;
      document.getElementById('viewSeg').hidden=false;
      if(currentView==='month') renderMonth();
      if(currentView==='week') renderWeek();
      if(currentView==='list') renderList();
    }

    function renderStudy(){
      document.getElementById('dateControls').hidden=true;
      document.getElementById('viewSeg').hidden=true;
      document.getElementById('pageTitle').textContent='Study plan';
      document.getElementById('content').innerHTML='<div class="list-view"><div class="empty-state"><h3>No assignments to plan yet</h3><p>Connect a platform or import a syllabus to start building a study plan.</p></div></div>';
    }

    function renderConnections(){
      document.getElementById('dateControls').hidden=true;
      document.getElementById('viewSeg').hidden=true;
      document.getElementById('pageTitle').textContent='Connections';
      document.getElementById('content').innerHTML=`<div class="connections-grid">
        ${platforms.map(platform=>{
          const connected=connectedPlatforms.has(platform.id);
          return `<div class="connection-card"><h3>${platform.name}</h3><p>${connected?'Connected in demo mode.':'Connect to sync your assignments.'}</p><button class="${connected?'secondary':'primary'}" style="width:100%" data-platform="${platform.id}">${connected?'Disconnect':'Connect'}</button></div>`;
        }).join('')}
        <div class="connection-card"><h3>Import syllabus</h3><p>Add dates from a syllabus to your calendar.</p><button class="secondary" id="importBtn" style="width:100%">Import syllabus</button></div>
      </div>`;
      document.querySelectorAll('[data-platform]').forEach(button=>{
        const platform=platforms.find(item=>item.id===button.dataset.platform);
        button.onclick=()=>connectedPlatforms.has(platform.id)
          ?confirmDisconnect(platform,false)
          :requestPlatformConnection(platform,false);
      });
      document.getElementById('importBtn').onclick=()=>openModal('Import syllabus','Syllabus date detection is not connected in this prototype.');
    }

    function openModal(title,text,confirmText,onConfirm){
      const modal=document.getElementById('modal');
      modal.innerHTML=`<h3>${title}</h3><p>${text}</p><div class="modal-actions ${confirmText?'has-confirm':''}"><button class="secondary" id="closeModal">${confirmText?'Cancel':'Close'}</button>${confirmText?`<button class="primary" id="confirmModal">${confirmText}</button>`:''}</div>`;
      document.getElementById('overlay').classList.add('open');
      document.getElementById('closeModal').onclick=()=>document.getElementById('overlay').classList.remove('open');
      const confirmButton=document.getElementById('confirmModal');
      if(confirmButton){
        confirmButton.onclick=()=>{
          document.getElementById('overlay').classList.remove('open');
          onConfirm();
        };
      }
    }

    function setPage(page){
      document.querySelectorAll('.nav button').forEach(button=>button.classList.toggle('active',button.dataset.page===page));
      document.getElementById('sidebar').classList.remove('open');
      if(page==='calendar') renderCalendar();
      if(page==='study') renderStudy();
      if(page==='connections') renderConnections();
    }

    function moveDate(direction){
      if(currentView==='month'){
        visibleDate.setDate(1);
        visibleDate.setMonth(visibleDate.getMonth()+direction);
      }else if(currentView==='week'){
        visibleDate.setDate(visibleDate.getDate()+7*direction);
      }else{
        visibleDate.setDate(visibleDate.getDate()+direction);
      }
      renderCalendar();
    }

    document.querySelectorAll('.nav button').forEach(button=>button.onclick=()=>setPage(button.dataset.page));
    document.querySelectorAll('#viewSeg button').forEach(button=>button.onclick=()=>{
      currentView=button.dataset.view;
      document.querySelectorAll('#viewSeg button').forEach(view=>view.classList.toggle('active',view===button));
      renderCalendar();
    });
    document.getElementById('prevDate').onclick=()=>moveDate(-1);
    document.getElementById('nextDate').onclick=()=>moveDate(1);
    document.getElementById('todayBtn').onclick=()=>{
      visibleDate=new Date(currentDate);
      renderCalendar();
    };
    document.getElementById('menuBtn').onclick=()=>document.getElementById('sidebar').classList.toggle('open');
    document.getElementById('overlay').onclick=event=>{if(event.target.id==='overlay')event.currentTarget.classList.remove('open')};
    renderSignUp();
