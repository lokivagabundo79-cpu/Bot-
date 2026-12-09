'use strict';
(()=>{
  const guildId = new URLSearchParams(location.search).get('guildId') || location.pathname.split('/')[2] || '';
  const base = `/api/whitelist/${encodeURIComponent(guildId)}`;
  const $ = id => document.getElementById(id);
  const tokenKey = 'nexora_whitelist_session';
  const draftKey = `nexora_wl_${guildId}`;
  let token = sessionStorage.getItem(tokenKey) || '';
  let config, step=0, answers={}, groups=[], currentApp=null, selected=null, list=[], canReview=false, canConfigure=false, tab='apply';
  const params=new URLSearchParams(location.search);
  const incoming=location.hash.match(/^#session=([^&]+)/);
  if(incoming){ token=decodeURIComponent(incoming[1]); sessionStorage.setItem(tokenKey,token); history.replaceState(null,'',location.pathname+location.search); }
  const el=(tag,text,cl)=>{const node=document.createElement(tag);if(text!=null)node.textContent=text;if(cl)node.className=cl;return node};
  const field=(parent,label,value,opts={})=>{
    const wrap=el('label'); const title=el('span',label);wrap.append(title);
    const input=el(opts.textarea?'textarea':'input');input.value=value||'';input.placeholder=opts.hint||'';
    if(!opts.textarea) input.type='text';if(opts.max)input.maxLength=opts.max;
    if(opts.onInput)input.addEventListener('input',()=>opts.onInput(input.value));
    wrap.append(input);parent.append(wrap);return input;
  };
  function show(id,on=true){$(id).classList.toggle('hidden',!on)}
  function notify(message,kind=''){const n=$('toast');n.textContent=message;n.className='notice '+kind;show('toast',true);window.scrollTo({top:0,behavior:'smooth'});}
  async function api(route,options={}) {
    const headers={'content-type':'application/json'};
    if(token)headers.authorization=`Bearer ${token}`;
    const r=await fetch(route,{...options,headers:{...headers,...(options.headers||{})}});
    const body=await r.json().catch(()=>({error:'Erro ao ler resposta do servidor.'}));
    if(!r.ok)throw Error(body.error||'Não foi possível concluir.');
    return body;
  }
  function login(){location.href=`/api/auth/discord?mode=whitelist&guildId=${encodeURIComponent(guildId)}&tab=${encodeURIComponent(tab)}`;}
  function renderNav(){for(const b of document.querySelectorAll('[data-tab]')){b.classList.toggle('active',b.dataset.tab===tab);}for(const id of ['apply','queue','config'])show(id,id===tab);$('pageHeading').textContent=({apply:'Faça sua whitelist',queue:'Analisar fichas',config:'Configurar whitelist'})[tab];}
  async function setTab(which){if(which==='queue'&&!canReview)return;if(which==='config'&&!canConfigure)return;tab=which;const linkParams=new URLSearchParams(location.search);linkParams.set('tab',tab);if(location.pathname.endsWith('/whitelist.html'))linkParams.set('guildId',guildId);history.replaceState(null,'',`${location.pathname}?${linkParams.toString()}`);renderNav();try{if(which==='queue')await loadQueue();if(which==='config')renderConfig()}catch(e){notify(e.message,'error')}}
  function loadDraft(){try { const data=JSON.parse(localStorage.getItem(draftKey)||'{}');return data&&typeof data==='object'&&!Array.isArray(data)?data:{} }catch{return {}}}
  function saveDraft(){try{localStorage.setItem(draftKey,JSON.stringify(answers))}catch{}}
  function prepareGroups(){const q=config.questions;const standard=q.length===6&&['name','age','roblox','class','personality','lore'].every(id=>q.some(x=>x.id===id));if(standard){groups=[q.filter(x=>['name','age','roblox','class'].includes(x.id)),q.filter(x=>x.id==='personality'),q.filter(x=>x.id==='lore')];return;}const each=Math.ceil(q.length/Math.min(3,q.length));groups=[];for(let i=0;i<q.length;i+=each)groups.push(q.slice(i,i+each));}
  function renderWizard(){prepareGroups();step=Math.max(0,Math.min(step,groups.length-1));$('stepHeading').textContent=`Etapa ${step+1} de ${groups.length}`;$('progressFill').style.width=`${(step+1)*100/groups.length}%`;
    $('questionFields').replaceChildren();for(const q of groups[step]){const wrap=el('div',null,'field');const label=el('label',q.label+(q.required?' *':''));wrap.append(label);if(q.hint)wrap.append(el('p','💡 '+q.hint));const input=el(q.type==='textarea'?'textarea':'input');if(q.type!=='textarea')input.type='text';input.value=answers[q.id]||'';input.maxLength=q.max;input.placeholder=q.hint||'Sua resposta';input.addEventListener('input',()=>{answers[q.id]=input.value;saveDraft()});wrap.append(input);wrap.append(el('small',`Máximo: ${q.max} caracteres`,'soft'));$('questionFields').append(wrap)}show('back',step>0);$('next').textContent=step===groups.length-1?'✅ Enviar para análise':'Continuar →';}
  function validatePage(){for(const q of groups[step]){const value=String(answers[q.id]||'').trim();if(q.required&&!value){notify(`Preencha: ${q.label}`,'error');return false;}if(value.length>q.max){notify(`Resposta muito longa: ${q.label}`,'error');return false;}}return true;}
  async function next(){if(!validatePage())return;if(step<groups.length-1){step++;renderWizard();return;}const btn=$('next');btn.disabled=true;try{const result=await api(base+'/me',{method:'POST',body:JSON.stringify({answers})});currentApp=result.application;localStorage.removeItem(draftKey);showApplication();notify('Sua whitelist foi enviada! Agora a Staff vai analisar.','good')}catch(e){notify(e.message,'error')}finally{btn.disabled=false}}
  function showApplication(){show('needLogin',!token);show('applicationBox',false);show('currentStatus',false);if(!token)return;
    if(currentApp){show('currentStatus',true);const card=$('currentStatus');card.replaceChildren();const titles={waiting:'⏳ Sua ficha está aguardando análise',review:'✏️ A Staff pediu uma correção',approved:'✅ Você foi aprovado!',rejected:'❌ Sua ficha foi recusada'};card.append(el('h3',titles[currentApp.status]||'Sua whitelist'));card.append(el('p',currentApp.decision_reason||'Acompanhe por aqui. Você não precisa enviar de novo enquanto estiver em análise.'));
      if(currentApp.source==='discord' && currentApp.thread_id){const link=el('a','📜 Abrir minha ficha no Discord','thread-link');link.href=`https://discord.com/channels/${guildId}/${currentApp.thread_id}`;link.target='_blank';link.rel='noopener noreferrer';card.append(link)}
      if(currentApp.source==='discord')return;
      if(['review','rejected'].includes(currentApp.status)){const b=el('button','📝 Corrigir e enviar novamente','primary');b.addEventListener('click',()=>{answers={...currentApp.answers};step=0;show('currentStatus',false);show('applicationBox',true);renderWizard()});card.append(b)}return;}
    if(config.enabled){show('applicationBox',true);answers=loadDraft();renderWizard();}else{show('currentStatus',true);$('currentStatus').replaceChildren(el('p','O servidor não está recebendo fichas no momento.'));}
  }
  function renderSettingsPublic(){ $('serverName').textContent=config.guildName||'Servidor';$('wlTitle').textContent=config.title;$('wlIntro').textContent=config.introduction;$('wlInstructions').textContent=config.instructions;}
  const sourceLabels={site:'🌐 Site',discord:'💬 Discord'};
  const statusLabels={waiting:'Aguardando',review:'Correção',approved:'Aprovada',rejected:'Recusada'};
  function forumLink(application){return `https://discord.com/channels/${guildId}/${application.thread_id}`;}
  async function loadQueue(){
    const container=$('applications');container.replaceChildren(el('p','Carregando fichas...','soft'));
    const result=await api(base+'/applications?status='+encodeURIComponent($('filter').value));
    list=result.applications||[];
    $('stats').replaceChildren();
    for(const [status,label] of [['waiting','Aguardando'],['review','Correção'],['approved','Aprovadas'],['rejected','Recusadas']]){
      const box=el('div',null,'stat');box.append(el('b',String(result.stats?.[status]||0)),el('span',label));$('stats').append(box);
    }
    container.replaceChildren();
    if(!list.length){
      container.append(el('p','Nenhuma ficha com esse status.','soft'));
      container.append(el('p','Agora aparecem aqui tanto as inscrições feitas no site quanto as fichas preenchidas pelo botão do Discord. Se o jogador já enviou e continua vazio, confira se o bot está usando o banco de dados persistente correto.','small soft'));
    }
    for(const a of list){
      const row=el('div',null,'entry');const info=el('div',null,'entry-info');
      const heading=el('div',null,'entry-heading');heading.append(el('b',a.username||a.answers?.name||'Jogador'),el('span',sourceLabels[a.source]||'Ficha','source-badge'));
      info.append(heading,el('small',`${statusLabels[a.status]||a.status} • ${new Date(a.updated_at).toLocaleString('pt-BR')} • ${a.user_id}`));
      const actions=el('div',null,'entry-actions');
      if(a.source==='discord'&&a.thread_id){const link=el('a','Abrir no Discord','thread-link');link.href=forumLink(a);link.target='_blank';link.rel='noopener noreferrer';actions.append(link);}
      const b=el('button','Ver respostas','ghost');b.addEventListener('click',()=>view(a));actions.append(b);
      row.append(info,actions);container.append(row);
    }
    show('reviewDetail',false);
  }
  function view(a){
    selected=a;show('reviewDetail',true);$('detailTitle').textContent=`Ficha de ${a.username}`;
    $('reviewReason').value=a.decision_reason||'';const out=$('detailAnswers');out.replaceChildren();
    out.append(el('p',`${sourceLabels[a.source]||'Ficha'} • ${statusLabels[a.status]||a.status}`,'soft'));
    if(a.source==='discord'&&a.thread_id){const link=el('a','↗ Ver postagem original no Discord','thread-link');link.href=forumLink(a);link.target='_blank';link.rel='noopener noreferrer';out.append(link);}
    for(const q of (a.questions||[])){const box=el('div',null,'answer');box.append(el('b',q.label),el('p',a.answers?.[q.id]||'—'));out.append(box);}
    for(const id of ['approve','askChanges','reject'])$(id).disabled=a.status!=='waiting';
    $('reviewDetail').scrollIntoView({behavior:'smooth',block:'start'});
  }
  async function decide(status){
    if(!selected)return;const reason=$('reviewReason').value.trim();
    if(status!=='approved'&&reason.length<5)return notify('Explique o motivo para o jogador (pelo menos 5 caracteres).','error');
    if(!confirm(`Confirma ${status==='approved'?'a aprovação':status==='review'?'o pedido de alteração':'a recusa'} desta ficha?`))return;
    for(const id of ['approve','askChanges','reject'])$(id).disabled=true;
    try{
      const route=selected.source==='discord'
        ?`${base}/applications/discord/${encodeURIComponent(selected.thread_id)}/decision`
        :`${base}/applications/${encodeURIComponent(selected.user_id)}/decision`;
      await api(route,{method:'POST',body:JSON.stringify({status,reason,expectedUpdatedAt:selected.updated_at})});
      notify('Decisão registrada e sincronizada com o Discord.','good');await loadQueue();
    }catch(e){notify(e.message,'error');for(const id of ['approve','askChanges','reject'])$(id).disabled=false;}
  }
  function renderConfig(){if(!config)return;$('enabled').checked=config.enabled;$('title').value=config.title;$('introduction').value=config.introduction;$('instructions').value=config.instructions;$('approvalMessage').value=config.approvalMessage;renderQuestionsEditor()}
  function renderQuestionsEditor(){const container=$('questionEditor');container.replaceChildren();config.questions.forEach((q,i)=>{const block=el('div',null,'question-edit');const heading=el('div',null,'row between');heading.append(el('b',`Pergunta ${i+1}`));const actions=el('div',null,'row');for(const [title,offset] of [['↑',-1],['↓',1]]){const b=el('button',title,'ghost');b.title='Mudar ordem';b.disabled=i+offset<0||i+offset>=config.questions.length;b.addEventListener('click',()=>{const arr=config.questions;[arr[i],arr[i+offset]]=[arr[i+offset],arr[i]];renderQuestionsEditor()});actions.append(b)}const del=el('button','Excluir','danger');del.disabled=config.questions.length<=1;del.addEventListener('click',()=>{config.questions.splice(i,1);renderQuestionsEditor()});actions.append(del);heading.append(actions);block.append(heading);field(block,'O que perguntar?',q.label,{onInput:v=>q.label=v,max:140});field(block,'Exemplo e ajuda',q.hint,{onInput:v=>q.hint=v,max:240});const opts=el('div',null,'compact');const label=el('label','Obrigatória');const checked=el('input');checked.type='checkbox';checked.checked=q.required;checked.addEventListener('change',()=>q.required=checked.checked);label.prepend(checked);opts.append(label);const select=el('select');for(const [value,text] of [['text','Resposta curta'],['textarea','Resposta longa']]){const o=el('option',text);o.value=value;select.append(o)}select.value=q.type;select.addEventListener('change',()=>{q.type=select.value;q.max=q.type==='text'?140:4000});opts.append(select);block.append(opts);container.append(block)})}
  async function saveConfig(){const next={enabled:$('enabled').checked,title:$('title').value,introduction:$('introduction').value,instructions:$('instructions').value,approvalMessage:$('approvalMessage').value,questions:config.questions};const btn=$('saveConfig');btn.disabled=true;try{const result=await api(base+'/settings',{method:'PATCH',body:JSON.stringify(next)});config={...config,...result.settings};renderSettingsPublic();renderConfig();notify('Whitelist atualizada para este servidor!','good')}catch(e){notify(e.message,'error')}finally{btn.disabled=false}}
  async function init(){if(!/^\d{15,22}$/.test(guildId))return notify('Link da whitelist inválido.','error');
    $('login').addEventListener('click',login);$('loginMain').addEventListener('click',login);$('logout').addEventListener('click',()=>{token='';sessionStorage.removeItem(tokenKey);location.reload()});$('back').addEventListener('click',()=>{step=Math.max(0,step-1);renderWizard()});$('next').addEventListener('click',next);$('filter').addEventListener('change',loadQueue);$('refreshQueue').addEventListener('click',loadQueue);$('approve').addEventListener('click',()=>decide('approved'));$('askChanges').addEventListener('click',()=>decide('review'));$('reject').addEventListener('click',()=>decide('rejected'));$('saveConfig').addEventListener('click',saveConfig);
    $('addQuestion').addEventListener('click',()=>{if(config.questions.length>=12)return notify('Máximo de 12 perguntas.','error');config.questions.push({id:'q'+Date.now().toString(36),label:'Nova pergunta',hint:'Explique o que responder aqui.',type:'textarea',required:true,max:4000});renderQuestionsEditor()});for(const b of document.querySelectorAll('[data-tab]'))b.addEventListener('click',()=>setTab(b.dataset.tab));
    try{const result=await api('/api/public/whitelist/'+guildId);config={...result.settings,guildName:result.guild.name};renderSettingsPublic();if(token){try{const [me,access]=await Promise.all([api(base+'/me'),api(base+'/access')]);currentApp=me.application;canReview=access.canReview;canConfigure=access.canConfigure;$('username').textContent=me.user.username;show('login',false);show('logout',true);for(const b of document.querySelectorAll('.admin-only')){if(b.dataset.tab==='queue')b.classList.toggle('hidden',!canReview);else b.classList.toggle('hidden',!canConfigure)}}catch(e){if(e.message.includes('Sessão inválida')||e.message.includes('expirada')){token='';sessionStorage.removeItem(tokenKey)}else notify(e.message,'error')}}showApplication();const requested=params.get('tab');await setTab(['queue','config'].includes(requested)?requested:'apply');}catch(e){notify(e.message,'error')}
  }
  init();
})();
