import { DiscordSDK } from '@discord/embedded-app-sdk';
import './style.css';
import {gamesUI,gamesHTML} from './games.js';

// Nexora Phone 6.70 — interoperable with the existing Kurogram database and Discord Activity.
const app=document.querySelector('#app');
const state={page:'home',session:'',guildId:'',sdk:null,user:null,phone:null,guild:null,theme:'violet',
 feedMode:'recent',posts:[],gallery:[],saved:[],contacts:[],chats:[],convo:[],other:null,
 mediaIndex:{},searchResults:[],comments:[],commentPost:null,notes:[],editingNote:null,
 agenda:[],organizations:[],notifications:[],share:{owned:[],invited:[]},viewProfile:null,error:'',loading:false};
const esc=(v='')=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const safeUrl=value=>{try{const url=new URL(String(value||''));return url.protocol==='https:'?url.href:'';}catch{return '';}};
const stamp=value=>{let n=Number(value);if(!Number.isFinite(n))return '';if(n<1e11)n*=1000;return new Date(n).toLocaleDateString('pt-BR',{day:'2-digit',month:'short'});};
const dateTime=value=>{const n=Number(value);return Number.isFinite(n)?new Date(n).toLocaleString('pt-BR',{dateStyle:'short',timeStyle:'short'}):'';};
const time=()=>new Date().toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'});
const icons={
 gamepad:'<rect x="2" y="7" width="20" height="12" rx="6"/><path d="M7 10v6M4 13h6M16 11h.01M19 14h.01"/>',
 share:'<rect x="2" y="3" width="20" height="15" rx="2"/><path d="M8 21h8M12 18v3M8 10l4-4 4 4M12 6v8"/>',
 camera:'<rect x="3" y="6" width="18" height="14" rx="3"/><path d="M8 6l1.6-2h4.8L16 6"/><circle cx="12" cy="13" r="4"/>',
 message:'<path d="M20 11.5a7.5 7.5 0 0 1-7.5 7.5H5l-2 2v-9.5a7.5 7.5 0 0 1 7.5-7.5h2A7.5 7.5 0 0 1 20 11.5Z"/><path d="M7 11h10"/>',
 users:'<circle cx="9" cy="8" r="3"/><path d="M3 20v-2a6 6 0 0 1 12 0v2H3ZM17 5a3 3 0 0 1 0 6M17 15a5 5 0 0 1 4 5"/>',
 gallery:'<rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m4 18 5-5 4 4 3-3 4 4"/>',
 settings:'<circle cx="12" cy="12" r="3"/><path d="m9.8 2 4.4 0 .7 2.7 2 1 2.5-.9 2.2 3.8-2.1 1.8v2.3l2.1 1.8-2.2 3.8-2.5-.9-2 1-.7 2.7H9.8l-.7-2.7-2-1-2.5.9-2.2-3.8 2.1-1.8v-2.3L2.4 8.6l2.2-3.8 2.5.9 2-1z"/>',
 person:'<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
 search:'<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/>',
 info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7h.01"/>',
 notes:'<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 8h8M8 12h8M8 16h5"/>',
 calendar:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4M17 3v4M3 10h18"/>',
 org:'<path d="m12 2 9 5-9 5-9-5 9-5ZM3 12l9 5 9-5M3 17l9 5 9-5"/>',
 bell:'<path d="M18 8a6 6 0 0 0-12 0c0 7-3 8-3 9h18c0-1-3-2-3-9ZM10 21h4"/>',
 bookmark:'<path d="M5 3h14v18l-7-4-7 4V3Z"/>',
 heart:'<path d="M20.8 8.5c0 4.2-8.8 10.5-8.8 10.5S3.2 12.7 3.2 8.5a4.6 4.6 0 0 1 8.8-1.8 4.6 4.6 0 0 1 8.8 1.8Z"/>',
 play:'<path d="m8 5 12 7-12 7V5Z"/>',
 back:'<path d="m15 18-6-6 6-6"/>',
 refresh:'<path d="M20 7v5h-5M4 17v-5h5"/><path d="M5 9a8 8 0 0 1 14-2l1 5M4 12l1 5a8 8 0 0 0 14-2"/>',
 plus:'<path d="M12 5v14M5 12h14"/>',
 trash:'<path d="M4 7h16M10 3h4M6 7l1 14h10l1-14M10 11v7M14 11v7"/>'};
const icon=(name,size=23)=>`<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${icons[name]||icons.info}</svg>`;
const avatar=user=>`<span class="avatar">${safeUrl(user?.avatarUrl)?`<img src="${esc(safeUrl(user.avatarUrl))}" alt="" loading="lazy" referrerpolicy="no-referrer">`:`<b>${esc((user?.displayName||user?.username||'N').slice(0,1).toUpperCase())}</b>`}</span>`;
const errorHtml=()=>state.error?`<div class="alert" role="alert">${esc(state.error)}</div>`:'';
const busy=()=>`<div class="skeleton"><span></span><span></span><span></span></div>`;
function showToast(msg){document.querySelector('.toast')?.remove();const el=document.createElement('div');el.className='toast';el.setAttribute('role','status');el.textContent=msg;document.querySelector('.phone')?.append(el);setTimeout(()=>el.remove(),3100);}
async function api(path,method='GET',body){
 const q=path.includes('?')?'&':'?';const response=await fetch(`/api/phone/${path}${q}guildId=${encodeURIComponent(state.guildId)}`,{
 method,headers:{Authorization:`Bearer ${state.session}`,'Content-Type':'application/json'},...(body!==undefined?{body:JSON.stringify(body)}:{}),cache:'no-store'});
 let data;try{data=await response.json();}catch{throw Error('Servidor indisponível. Tente de novo.');}
 if(!response.ok||!data.ok)throw Error(data.error||`Erro ${response.status}`);return data;
}
function appTile(id,name,page,color){return `<button class="app" data-page="${esc(page)}" aria-label="Abrir ${esc(name)}"><span class="app-icon ${color||id}">${icon(id)}</span><span class="app-label">${esc(name)}</span></button>`;}
function home(){return `<section class="home"><div class="hero"><span class="hero-intro">NEXORA PHONE</span><div class="clock">${time()}</div><div class="date">${esc(new Date().toLocaleDateString('pt-BR',{weekday:'long',day:'numeric',month:'long'}))}</div><small>${esc(state.guild?.name||'Seu servidor')}</small></div>
 <div class="homesub">Seus aplicativos <button data-page="notifications" title="Notificações">${icon('bell',19)}</button></div><div class="apps">
 ${appTile('camera','Kurogram','feed')}${appTile('message','Mensagens','messages')}${appTile('users','Contatos','contacts')}${appTile('gallery','Galeria','gallery')}
 ${appTile('bell','Avisos','notifications')}${appTile('org','Organizações','organizations')}${appTile('calendar','Agenda','agenda')}${appTile('notes','Notas','notes')}
 ${appTile('gamepad','Jogos','games')}${appTile('share','Tela','share')}${appTile('bookmark','Salvos','saved')}${appTile('search','Explorar','directory')}${appTile('person','Meu perfil','profile')}${appTile('settings','Ajustes','settings')}
 </div><div class="home-spacer"></div><div class="dock">${appTile('camera','Kurogram','feed')}${appTile('message','Mensagens','messages')}${appTile('calendar','Agenda','agenda')}${appTile('settings','Ajustes','settings')}</div></section>`;}
function header(title,caption='',back='home'){return `<div class="navhead"><button class="back" data-page="${esc(back)}" aria-label="Voltar">${icon('back',21)}</button><div class="navtitle"><strong>${esc(title)}</strong>${caption?`<small>${esc(caption)}</small>`:''}</div><button class="back" data-action="reload" title="Atualizar">${icon('refresh',19)}</button></div>`;}
function postCard(post){
 const media=(post.media||[]).filter(m=>safeUrl(m.url));const idx=Math.min(state.mediaIndex[post.id]||0,Math.max(0,media.length-1));const m=media[idx];
 const url=post.channelId&&post.messageId?`https://discord.com/channels/${encodeURIComponent(state.guildId)}/${encodeURIComponent(post.channelId)}/${encodeURIComponent(post.messageId)}`:null;
 const isVideo=m&&(m.type==='video'||/\.(?:mp4|webm|mov)(?:[?#]|$)/i.test(m.url));
 const body=m?(isVideo?`<video class="post-media" controls preload="metadata" playsinline src="${esc(safeUrl(m.url))}"></video>`:`<img class="post-media" data-media-image="${post.id}" src="${esc(safeUrl(m.url))}" alt="Imagem publicada" loading="lazy" referrerpolicy="no-referrer">`):`<div class="post-media media-placeholder">Mídia indisponível</div>`;
 return `<article class="post" data-post-card="${post.id}"><div class="post-head">${avatar(post.owner)}<div class="post-identity"><div class="post-title">${esc(post.owner?.displayName||post.owner?.username||'Perfil')}</div><div class="muted">@${esc(post.owner?.username||'usuario')} · ${esc(stamp(post.createdAt))}</div></div></div>
 <div class="media-wrap" data-swipe-post="${post.id}">${body}</div>${media.length>1?`<div class="carousel-controls"><button data-action="slide" data-post="${post.id}" data-dir="-1" aria-label="Anterior">‹</button><span>${idx+1} / ${media.length}</span><button data-action="slide" data-post="${post.id}" data-dir="1" aria-label="Próxima">›</button></div><div class="carousel-dots">${media.map((_,n)=>`<i class="${n===idx?'selected':''}"></i>`).join('')}</div>`:''}
 <div class="post-actions"><button class="icon-btn ${post.liked?'liked':''}" data-action="like" data-post="${post.id}">${icon('heart',19)} ${Number(post.likes||0)}</button><button class="icon-btn" data-action="comments" data-post="${post.id}">${icon('message',18)} Comentar</button><button class="icon-btn ${post.saved?'active':''}" data-action="savepost" data-post="${post.id}" title="Salvar publicação">${icon('bookmark',19)}</button></div>
 ${post.caption?`<p class="post-caption">${esc(post.caption)}</p>`:''}${post.location?`<div class="post-place">⌖ ${esc(typeof post.location==='string'?post.location:post.location.label||'')}</div>`:''}
 ${url?`<a class="source-link" href="${esc(url)}" target="_blank" rel="noopener noreferrer">Ver publicação no Discord ↗</a>`:''}</article>`;
}
function feed(){return header('Kurogram','Seu universo, suas histórias')+`<div class="toolbar">${[['recent','Recentes'],['following','Seguindo'],['trending','Em alta']].map(([v,label])=>`<button class="segment ${state.feedMode===v?'active':''}" data-mode="${v}">${label}</button>`).join('')}</div>`+errorHtml()+(state.loading?busy():state.posts.length?state.posts.map(postCard).join(''):`<div class="empty">${icon('camera',29)}<p>Seu feed está vazio.</p>As publicações do Kurogram aparecem aqui.</div>`)+`<div class="hint">Para publicar, use /instagram publicar no Discord.</div>`;}
function gallery(){return header('Minha galeria','Publicações do seu Kurogram')+errorHtml()+(state.loading?busy():state.gallery.length?state.gallery.map(postCard).join(''):`<div class="empty">Ainda não há publicações na sua galeria.</div>`);}
function saved(){return header('Salvos','Publicações que você guardou')+errorHtml()+(state.loading?busy():state.saved.length?state.saved.map(postCard).join(''):`<div class="empty">Nenhuma publicação salva.</div>`);}
function comments(){const post=state.commentPost;return header('Comentários',post?`Publicação de @${post.owner?.username||'perfil'}`:'','feed')+errorHtml()+(state.loading?busy():state.comments.length?state.comments.map(c=>`<div class="comment">${avatar(c.owner)}<div><strong>${esc(c.owner.displayName||c.owner.username)}</strong><p>${esc(c.content)}</p><small>${esc(stamp(c.createdAt))}</small></div></div>`).join(''):`<div class="empty">Seja o primeiro a comentar.</div>`)+`<form id="comment-form" class="compose"><input class="input" name="content" maxlength="500" placeholder="Escreva um comentário" required/><button type="submit" class="primary">Enviar</button></form>`;}
function contactRow(u,actions=true){return `<div class="rowitem">${avatar(u)}<button class="clean" data-action="openchat" data-user="${esc(u.userId)}"><div class="rowlabel">${esc(u.displayName||u.username)}</div><div class="rowdesc">@${esc(u.username||'usuario')}${u.number?' · '+esc(u.number):''}</div></button>${actions?`<button class="segment" data-action="removecontact" data-user="${esc(u.userId)}" title="Excluir">×</button>`:''}</div>`;}
function contacts(){return header('Contatos',`${state.contacts.length} contatos salvos`)+`<div class="toolbar"><button class="primary" data-page="directory">${icon('plus',15)} Adicionar contato</button></div>`+errorHtml()+(state.loading?busy():state.contacts.length?state.contacts.map(u=>contactRow(u)).join(''):`<div class="empty">Seus contatos aparecerão aqui.<p>Busque alguém para começar.</p></div>`);}
function directory(){return header('Explorar','Encontre perfis Kurogram')+`<form class="inputbar" id="search-form"><input class="input" name="q" autocomplete="off" maxlength="50" placeholder="Nome ou @ de usuário" required/><button class="primary">Buscar</button></form>`+errorHtml()+(state.searchResults.length?state.searchResults.map(u=>`<div class="rowitem">${avatar(u)}<div class="person-row"><div class="rowlabel">${esc(u.displayName||u.username)}</div><div class="rowdesc">@${esc(u.username)}</div></div><button class="segment" data-action="viewprofile" data-user="${esc(u.userId)}">Perfil</button><button class="segment" data-action="addcontact" data-user="${esc(u.userId)}">Salvar</button></div>`).join(''):`<div class="hint">Pesquise personagens do seu servidor.</div>`);}
function otherprofile(){const p=state.viewProfile;if(!p)return header('Perfil')+'<div class="empty">Selecione um perfil para visualizar.</div>';return header('Perfil Kurogram','@'+(p.user?.username||'usuario'),'directory')+errorHtml()+`<div class="card profile-card">${avatar(p.user)}<strong>${esc(p.user?.displayName||p.user?.username||'Perfil')}</strong><span>@${esc(p.user?.username)}</span><div class="profile-stats"><span>${Number(p.followers||0)} seguidores</span><span>${Number(p.followingCount||0)} seguindo</span></div><p>${p.private?'Esta conta é privada.':esc(p.user?.bio||'Sem biografia.')}</p><button class="primary" data-action="followuser" data-user="${esc(p.user.userId)}">${p.following?'Seguindo • Deixar de seguir':'Seguir'}</button></div>`+(p.posts?.length?p.posts.map(postCard).join(''):'');}
function messages(){return header('Mensagens','Conversas vinculadas ao Kurogram')+`<div class="toolbar"><button class="primary" data-page="contacts">Nova conversa</button></div>`+errorHtml()+(state.loading?busy():state.chats.length?state.chats.map(c=>`<div class="rowitem">${avatar(c.user)}<button class="clean" data-action="openchat" data-user="${esc(c.user.userId)}"><div class="rowlabel">${esc(c.user.displayName||c.user.username)} ${c.unread?'<span class="unread-dot">●</span>':''}</div><div class="rowdesc">${esc(c.preview||'')} · ${esc(stamp(c.lastAt))}</div></button></div>`).join(''):`<div class="empty">Sem conversas por enquanto.</div>`);}
function conversation(){return header(state.other?.displayName||'Conversa',`@${state.other?.username||'usuario'}`,'messages')+errorHtml()+`<div class="conversation" id="chat-log">${state.convo.length?state.convo.map(m=>`<div class="bubble ${m.own?'own':''}">${esc(m.content)}<span class="bubbletime">${esc(dateTime(m.createdAt))}</span></div>`).join(''):`<div class="empty">Essa conversa ainda está vazia.</div>`}</div><form id="send-message" class="chat-compose"><input class="input" name="content" maxlength="1500" placeholder="Mensagem..." required/><button class="primary">Enviar</button></form>`;}
function notes(){return header('Notas','Seu espaço privado')+`<form id="note-form" class="card form-card"><strong>${state.editingNote?'Editar nota':'Nova nota'}</strong><input type="hidden" name="id" value="${esc(state.editingNote?.id||'')}"><input name="title" class="input" maxlength="80" placeholder="Título" value="${esc(state.editingNote?.title||'')}" required/><textarea name="content" class="textarea" maxlength="5000" rows="3" placeholder="Escreva aqui...">${esc(state.editingNote?.content||'')}</textarea><div class="button-row"><button class="primary">${state.editingNote?'Salvar alterações':'Criar nota'}</button>${state.editingNote?'<button type="button" class="segment" data-action="cancel-note">Cancelar</button>':''}</div></form>`+errorHtml()+(state.loading?busy():state.notes.length?state.notes.map(n=>`<div class="card note"><div><strong>${n.pinned?'✦ ':''}${esc(n.title)}</strong><p>${esc(n.content||'Sem conteúdo')}</p><small>${esc(stamp(n.updatedAt))}</small></div><div class="button-row"><button class="segment" data-action="editnote" data-id="${n.id}">Editar</button><button class="segment" data-action="pinnote" data-id="${n.id}">${n.pinned?'Desafixar':'Fixar'}</button><button class="segment danger" data-action="deletenote" data-id="${n.id}" aria-label="Excluir nota">${icon('trash',15)}</button></div></div>`).join(''):`<div class="empty">Crie sua primeira nota.</div>`);}
function agenda(){return header('Agenda','Eventos e compromissos do RP')+`<form id="agenda-form" class="card form-card"><strong>Novo compromisso pessoal</strong><input name="title" maxlength="100" class="input" placeholder="Nome do compromisso" required/><input name="date" type="datetime-local" class="input" required/><textarea name="details" maxlength="600" class="textarea" rows="2" placeholder="Detalhes (opcional)"></textarea><button class="primary">Adicionar à agenda</button></form>`+errorHtml()+(state.loading?busy():state.agenda.length?state.agenda.map(e=>`<div class="card event"><span class="pill">${e.source==='server'?'Evento do servidor':'Meu compromisso'}</span><strong>${esc(e.title)}</strong><small>${esc(dateTime(e.at))}</small><p>${esc(e.details||'')}</p>${e.source==='personal'?`<button class="segment danger" data-action="deleteevent" data-id="${e.id}">Remover</button>`:''}</div>`).join(''):`<div class="empty">Nenhum evento próximo cadastrado.</div>`);}
function organizations(){return header('Organizações','Diretamente da Dashboard')+errorHtml()+(state.loading?busy():state.organizations.length?state.organizations.map(o=>`<div class="card org"><div class="org-head">${safeUrl(o.logoUrl)?`<img class="org-logo" src="${esc(safeUrl(o.logoUrl))}" alt="">`:`<span class="org-logo">${icon('org',22)}</span>`}<div><strong>${esc(o.name)}</strong><small>${esc(o.type||'Organização')} · ${esc(o.status||'')}</small></div></div><p>${esc(o.description||'Sem descrição cadastrada.')}</p>${o.location?`<div class="subtitle">⌖ ${esc(o.location)}</div>`:''}<span class="pill">Recrutamento: ${esc(o.recruitment||'fechado')}</span></div>`).join(''):`<div class="empty">Nenhuma organização disponível para você.</div>`);}
function notifications(){return header('Notificações','Atividade real do Kurogram')+`<div class="toolbar"><button class="segment" data-action="readall">Marcar todas como lidas</button></div>`+errorHtml()+(state.loading?busy():state.notifications.length?state.notifications.map(n=>`<div class="rowitem notification ${n.read?'':'new'}">${avatar(n.actor)}<div class="person-row"><strong>${esc(n.actor?.displayName||'Kurogram')}</strong><div class="rowdesc">${esc(n.content||n.type||'Nova atividade')}</div><small>${esc(stamp(n.createdAt))}</small></div>${n.type==='share'?`<button class="segment" data-page="share">Ver sala</button>`:''}${!n.read?`<button class="segment" data-action="readnotify" data-id="${n.id}">Lida</button>`:''}</div>`).join(''):`<div class="empty">Tudo em dia! Sem notificações.</div>`);}
function settings(){return header('Ajustes','Personalize seu Nexora Phone')+`<div class="card"><div class="rowlabel">Número fictício ON-RP</div><h2 class="phone-number">${esc(state.phone?.number||'—')}</h2><p class="muted">Não é um telefone real.</p></div><div class="section-title">Aparência</div><div class="theme-grid">${[['violet','Violeta'],['sakura','Sakura'],['midnight','Noite']].map(([v,label])=>`<button class="theme-choice ${state.theme===v?'selected':''}" data-action="theme" data-theme="${v}"><span class="dot ${v}"></span>${label}</button>`).join('')}</div><p class="hint">Notas e agenda são particulares à sua conta neste servidor. Algumas informações do Kurogram seguem as permissões do seu perfil.</p>`;}

function share(){
 const owned=state.share.owned||[], invited=state.share.invited||[];
 const contactOptions=state.contacts.filter(c=>c.userId!==state.user?.userId).map(c=>`<option value="${esc(c.userId)}">${esc(c.displayName||c.username||'Contato')}</option>`).join('');
 return header('Compartilhar tela','Salas externas com seus contatos')+errorHtml()+`
 <div class="share-hero"><div class="share-hero-icon">${icon('share',32)}</div><strong>Mostre sua tela aos amigos</strong><p>Organize uma sala por aqui e abra a transmissão em um site externo. O vídeo não passa pelo Discord nem pelo Nexora.</p><span class="pill">Acesso pelo navegador</span></div>
 <form class="card form-card" id="share-create-form"><strong>Nova sala</strong><input class="input" name="title" maxlength="75" placeholder="Ex.: Mostrando meu jogo" required/><button type="submit" class="primary">${icon('plus',16)} Criar sala</button><small class="muted">Até 2 salas simultâneas; expiram no Nexora em 24 horas. O anfitrião precisa entrar no serviço externo.</small></form>
 <div class="section-title">Minhas salas · ${owned.length}</div>
 ${state.loading?busy():owned.length?owned.map(r=>`<div class="card share-room"><div class="share-row"><strong>${esc(r.title)}</strong><span class="pill">Organizador</span></div><small>Até ${esc(dateTime(r.expiresAt))} · ${Number(r.invitedCount)||0} convite(s)</small><div class="share-actions"><button class="primary" data-action="share-open" data-share-url="${esc(r.link)}">Abrir sala</button><button class="segment" data-action="share-copy" data-share-url="${esc(r.link)}">Copiar link</button></div><div class="share-link" title="Link da sala">${esc(r.link)}</div>${contactOptions?`<form class="share-invite" data-share-invite="${esc(r.id)}"><label>Convidar contato</label><select class="input" name="targetId" required><option value="">Escolha um contato</option>${contactOptions}</select><button class="primary" type="submit">Convidar</button></form>`:`<p class="muted">Adicione contatos no Phone para convidar pessoas.</p>`}<button class="segment share-close" data-action="share-close" data-share-id="${esc(r.id)}">Remover sala do Phone</button></div>`).join(''):`<div class="empty">Você ainda não criou nenhuma sala.</div>`}
 <div class="section-title">Convites recebidos · ${invited.length}</div>
 ${!state.loading&&(invited.length?invited.map(r=>`<div class="card share-room"><div class="share-row"><strong>${esc(r.title)}</strong><span class="pill">Convite</span></div><small>De ${esc(r.host?.displayName||r.host?.username||'Contato')} · até ${esc(dateTime(r.expiresAt))}</small><div class="share-actions"><button class="primary" data-action="share-open" data-share-url="${esc(r.link)}">Entrar na sala</button><button class="segment" data-action="share-copy" data-share-url="${esc(r.link)}">Copiar link</button></div></div>`).join(''):`<div class="empty">Nenhum convite recebido.</div>`)}
 <p class="hint">Privacidade: qualquer pessoa com o link poderá tentar entrar no serviço externo. Ative senha e sala de espera no provedor antes de compartilhar conteúdo sensível. Remover o convite aqui não encerra a transmissão externa.</p>`;
}
function profile(){return header('Meu perfil','Vinculado ao Kurogram')+`<div class="card profile-card">${avatar(state.user)}<strong>${esc(state.user?.displayName||state.user?.discordName||'Jogador')}</strong><span>@${esc(state.user?.username||'sem-perfil')}</span><p>${esc(state.user?.bio||'Configure seu perfil pelo Kurogram no Discord.')}</p><button class="primary" data-page="gallery">Minhas publicações</button></div>`;}
function about(){return header('Sobre','Nexora Phone v6.70')+`<div class="card"><strong>Seu RP em suas mãos</strong><p class="subtitle">Kurogram, conversas, organizações, calendário, notas e notificações integrados ao Nexora.</p><p class="muted">Não há chamadas telefônicas reais, dinheiro real nem localização física.</p></div>`;}
function render(keepScroll=false){
 const previous=keepScroll?document.querySelector('.phone-content')?.scrollTop||0:0;
 const screens={home,feed,gallery,saved,comments,contacts,directory,otherprofile,messages,conversation,notes,agenda,organizations,notifications,settings,profile,about,share,games:()=>header('Jogos','Nexora Arcade')+gamesHTML()};
 app.innerHTML=`<div class="phone" data-theme="${esc(state.theme)}"><div class="status"><span>${time()}</span><div class="island"></div><span class="sig">◆ ▴ ▣</span></div><main class="phone-content">${(screens[state.page]||home)()}</main><div class="bottom"><button class="homebar" data-page="home" aria-label="Tela inicial"></button></div></div>`;
 document.querySelector('.phone-content').scrollTop=previous;
 const log=document.querySelector('#chat-log');if(log)document.querySelector('.phone-content').scrollTop=document.querySelector('.phone-content').scrollHeight;
}
let navSeq=0;
async function openPage(page){
 const id=++navSeq;state.page=page;state.error='';state.loading=page!=='home';render();
 try{
  let r;
  if(page==='share'){const [s,c]=await Promise.all([api('share'),api('contacts')]);state.share=s;state.contacts=c.contacts;}
  if(page==='games'){const r=await api('games/overview');gamesUI.overview=r;gamesUI.viewer=state.user?.userId||state.user?.id;}
  if(page==='feed'){r=await api('feed?mode='+state.feedMode);state.posts=r.posts;}
  if(page==='gallery'){r=await api('gallery');state.gallery=r.posts;}
  if(page==='saved'){r=await api('saved');state.saved=r.posts;}
  if(page==='contacts'){r=await api('contacts');state.contacts=r.contacts;}
  if(page==='messages'){r=await api('inbox');state.chats=r.chats;}
  if(page==='conversation'&&state.other){r=await api('conversation/'+state.other.userId);state.convo=r.messages;state.other=r.other;}
  if(page==='comments'&&state.commentPost){r=await api(`posts/${state.commentPost.id}/comments`);state.comments=r.comments;}
  if(page==='notes'){r=await api('notes');state.notes=r.notes;}
  if(page==='agenda'){r=await api('agenda');state.agenda=r.events;}
  if(page==='organizations'){r=await api('organizations');state.organizations=r.organizations;}
  if(page==='notifications'){r=await api('notifications');state.notifications=r.notifications;}
  if(page==='otherprofile'&&state.viewProfile?.user?.userId){r=await api('profile/'+state.viewProfile.user.userId);state.viewProfile=r;}
 }catch(err){if(id===navSeq)state.error=err.message;}
 if(id===navSeq){state.loading=false;render();}
}
function findPost(id){return [...state.posts,...state.gallery,...state.saved].find(p=>Number(p.id)===Number(id));}
app.addEventListener('error',event=>{
 const el=event.target;
 if(el.tagName==='IMG'){
  const parent=el.parentElement;
  if(parent?.classList.contains('avatar')||parent?.classList.contains('org-head')){el.replaceWith(document.createTextNode('✦'));return;}
  const post=el.dataset.mediaImage;
  if(post){const box=document.createElement('div');box.className='post-media media-placeholder';box.innerHTML=`<span>Imagem indisponível ou link expirado</span><button class="segment" data-action="recover" data-post="${esc(post)}">Tentar recuperar</button>`;el.replaceWith(box);}
 }
 if(el.tagName==='VIDEO'){
  const box=document.createElement('div');box.className='post-media media-placeholder';box.textContent='Não foi possível reproduzir este vídeo. Use o link da publicação original.';el.replaceWith(box);
 }
},true);
let swipeStart=null;
app.addEventListener('touchstart',event=>{const wrap=event.target.closest('[data-swipe-post]');if(wrap)swipeStart={id:wrap.dataset.swipePost,x:event.touches[0].clientX,y:event.touches[0].clientY};},{passive:true});
app.addEventListener('touchend',event=>{if(!swipeStart)return;const dx=event.changedTouches[0].clientX-swipeStart.x,dy=event.changedTouches[0].clientY-swipeStart.y;if(Math.abs(dx)>45&&Math.abs(dx)>Math.abs(dy)*1.4){const post=findPost(swipeStart.id);if(post?.media?.length>1){const count=post.media.length;state.mediaIndex[post.id]=((state.mediaIndex[post.id]||0)+(dx<0?1:-1)+count)%count;render(true);}}swipeStart=null;},{passive:true});
app.addEventListener('click',async event=>{
 const el=event.target.closest('[data-action],[data-page],[data-mode],[data-game-tab],[data-game-open],[data-game-back],[data-game-dir],[data-game-cell],[data-game-restart],[data-game-flag],[data-game-match],[data-match-cell],[data-match-answer],[data-match-refresh]');if(!el)return;
 if(Object.keys(el.dataset).some(k=>k.startsWith('game')||k.startsWith('match'))){try{const d=el.dataset,u=gamesUI;if(d.gameTab){u.tab=d.gameTab;u.game=null;if(u.tab!=='games')u.overview=await api('games/overview');render();return;}if(d.gameOpen){u.game=d.gameOpen;u.detail=await api('games/'+u.game);render();return;}if(d.gameBack){u.game=null;render();return;}if(d.gameFlag){u.flag=!u.flag;render(true);return;}if(d.gameRestart||d.gameDir||d.gameCell!==undefined){u.detail=await api('games/'+u.game,'POST',d.gameRestart?{action:'restart'}:d.gameDir?{action:'move',direction:d.gameDir}:{action:'move',cell:Number(d.gameCell),flag:u.flag});render(true);return;}if(d.gameMatch){u.matchId=d.gameMatch;u.match=(await api('games/match/'+u.matchId)).match;render();return;}if(d.matchCell!==undefined||d.matchAnswer||d.matchRefresh){if(!d.matchRefresh)await api('games/match/'+u.matchId,'POST',d.matchAnswer?{action:d.matchAnswer}:{action:'move',cell:Number(d.matchCell)});u.match=(await api('games/match/'+u.matchId)).match;render(true);return;}}catch(error){showToast(error.message);return;}}
 const {page,action}=el.dataset;
 if(page)return openPage(page);
 if(el.dataset.mode){state.feedMode=el.dataset.mode;return openPage('feed');}
 try{
  if(action==='share-open'){
    const url=safeUrl(el.dataset.shareUrl);
    if(!url)throw Error('Link da reunião inválido.');
    // Outside the Discord Activity; no screen capture or video inside the embed.
    if(!state.sdk?.commands?.openExternalLink)throw Error('Seu Discord não permite abrir links por esta Activity. Copie o link.');
    const r=await state.sdk.commands.openExternalLink({url});
    if(r?.opened===false)showToast('Abertura cancelada. Você pode copiar o link.');
    return;
  }
  if(action==='share-copy'){
    const url=safeUrl(el.dataset.shareUrl);if(!url)throw Error('Link inválido.');
    if(!navigator.clipboard?.writeText)throw Error('Cópia não disponível. Selecione o link exibido.');
    await navigator.clipboard.writeText(url);showToast('Link copiado! Compartilhe somente com pessoas confiáveis.');return;
  }
  if(action==='share-close'){
    if(!confirm('Remover este convite do Nexora? Isso NÃO encerra a reunião externa.'))return;
    await api('share/'+encodeURIComponent(el.dataset.shareId),'DELETE');
    return openPage('share');
  }
  if(action==='reload')return openPage(state.page);
  if(action==='slide'){const p=findPost(el.dataset.post);if(!p)return;const count=p.media?.length||1;state.mediaIndex[p.id]=((state.mediaIndex[p.id]||0)+Number(el.dataset.dir)+count)%count;render(true);}
  if(action==='recover'){const r=await api(`posts/${el.dataset.post}/recover-media`,'POST',{});const p=findPost(el.dataset.post);if(p){p.media=r.media;state.mediaIndex[p.id]=0;}render(true);showToast('Mídia recuperada do Discord.');}
  if(action==='like'){el.disabled=true;const r=await api('like/'+el.dataset.post,'POST',{});for(const p of [...state.posts,...state.gallery,...state.saved])if(Number(p.id)===Number(el.dataset.post)){p.liked=r.liked;p.likes=r.likes;}render(true);}
  if(action==='savepost'){const p=findPost(el.dataset.post);if(!p)return;const r=await api('saved/'+p.id,p.saved?'DELETE':'POST',{});for(const x of [...state.posts,...state.gallery,...state.saved])if(x.id===p.id)x.saved=r.saved;if(state.page==='saved'&&!r.saved)return openPage('saved');render(true);showToast(r.saved?'Publicação salva.':'Publicação removida dos salvos.');}
  if(action==='comments'){state.commentPost=findPost(el.dataset.post);return openPage('comments');}
  if(action==='openchat'){const uid=el.dataset.user;state.other=[...state.contacts,...state.searchResults,...state.chats.map(c=>c.user)].find(x=>x.userId===uid)||{userId:uid};return openPage('conversation');}
  if(action==='viewprofile'){state.viewProfile={user:{userId:el.dataset.user}};return openPage('otherprofile');}
  if(action==='followuser'){const p=state.viewProfile;if(!p)return;const r=await api('profile/'+el.dataset.user+'/follow',p.following?'DELETE':'POST',{});if(r.requested){showToast('Solicitação enviada.');return;}return openPage('otherprofile');}
  if(action==='addcontact'){await api('contacts','POST',{targetId:el.dataset.user});showToast('Contato adicionado!');}
  if(action==='removecontact'){if(confirm('Excluir este contato?')){await api('contacts/'+el.dataset.user,'DELETE',{});return openPage('contacts');}}
  if(action==='theme'){const r=await api('settings','PATCH',{theme:el.dataset.theme});state.theme=r.theme;render(true);showToast('Tema alterado.');}
  if(action==='editnote'){state.editingNote=state.notes.find(n=>n.id===Number(el.dataset.id));render();}
  if(action==='cancel-note'){state.editingNote=null;render();}
  if(action==='pinnote'){const note=state.notes.find(n=>n.id===Number(el.dataset.id));await api('notes/'+note.id,'PATCH',{pinned:!note.pinned});return openPage('notes');}
  if(action==='deletenote'){if(confirm('Excluir esta nota?')){await api('notes/'+el.dataset.id,'DELETE');state.editingNote=null;return openPage('notes');}}
  if(action==='deleteevent'){if(confirm('Excluir compromisso pessoal?')){await api('agenda/'+el.dataset.id,'DELETE');return openPage('agenda');}}
  if(action==='readnotify'){await api('notifications/read','POST',{id:Number(el.dataset.id)});return openPage('notifications');}
  if(action==='readall'){await api('notifications/read','POST',{all:true});return openPage('notifications');}
 }catch(err){showToast(err.message);el.disabled=false;}
});
app.addEventListener('submit',async event=>{
 const form=event.target;if(form.id==='game-challenge'){event.preventDefault();try{const id=String(new FormData(form).get('guestId'));await api('games/match','POST',{guestId:id});showToast('Convite enviado!');}catch(error){showToast(error.message);}return;}const forms=['search-form','send-message','comment-form','note-form','agenda-form','share-create-form'];if(!forms.includes(form.id)&&!form.dataset.shareInvite)return;
 event.preventDefault();const data=new FormData(form),btn=form.querySelector('button[type="submit"], button:not([type])');if(btn)btn.disabled=true;
 try{
  if(form.id==='share-create-form'){
    await api('share','POST',{title:String(data.get('title')||'').trim()});
    showToast('Sala criada! Abra no navegador e entre como anfitrião.');return openPage('share');
  }
  if(form.dataset.shareInvite){
    const recipient=String(data.get('targetId')||'');if(!recipient)throw Error('Selecione um contato.');
    const r=await api('share/'+encodeURIComponent(form.dataset.shareInvite)+'/invite','POST',{targetId:recipient});
    showToast(r.invited?'Convite enviado! Seu amigo verá em Tela.':'Esse contato já foi convidado.');return openPage('share');
  }
  if(form.id==='search-form'){const r=await api('directory?q='+encodeURIComponent(String(data.get('q')||'')));state.searchResults=r.profiles;render(true);if(!r.profiles.length)showToast('Nenhum perfil encontrado.');}
  if(form.id==='send-message'){const content=String(data.get('content')||'').trim();if(content){await api('message','POST',{targetId:state.other.userId,content});return openPage('conversation');}}
  if(form.id==='comment-form'){const content=String(data.get('content')||'').trim();if(content){await api(`posts/${state.commentPost.id}/comments`,'POST',{content});return openPage('comments');}}
  if(form.id==='note-form'){const title=String(data.get('title')||'').trim(),content=String(data.get('content')||'');if(state.editingNote)await api('notes/'+state.editingNote.id,'PATCH',{title,content});else await api('notes','POST',{title,content});state.editingNote=null;return openPage('notes');}
  if(form.id==='agenda-form'){const at=new Date(String(data.get('date'))).getTime();await api('agenda','POST',{title:String(data.get('title')||''),details:String(data.get('details')||''),at});return openPage('agenda');}
 }catch(err){showToast(err.message);}finally{if(btn?.isConnected)btn.disabled=false;}
});
async function bootstrap(){
 try{
  const response=await fetch('/api/phone/config',{cache:'no-store'}),cfg=await response.json();
  if(!response.ok||!cfg.clientId)throw Error(cfg.error||'Configure CLIENT_ID no Railway.');
  const sdk=new DiscordSDK(cfg.clientId);state.sdk=sdk;await sdk.ready();
  const {code}=await sdk.commands.authorize({client_id:cfg.clientId,response_type:'code',state:'',prompt:'none',scope:['identify','applications.commands','guilds']});
  const tokenResponse=await fetch('/api/phone/token',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({code}),cache:'no-store'});
  const auth=await tokenResponse.json();if(!tokenResponse.ok||!auth.ok)throw Error(auth.error||'Falha ao autenticar.');
  await sdk.commands.authenticate({access_token:auth.access_token});state.session=auth.session;state.guildId=String(sdk.guildId||'');
  if(!/^\d{15,22}$/.test(state.guildId))throw Error('Abra o celular dentro de um servidor.');
  const result=await api('me');state.user=result.user;state.phone=result.phone;state.guild=result.guild;state.theme=result.phone.theme;render();
 }catch(err){app.innerHTML=`<div class="boot"><div class="boot-icon">✦</div><strong>Não foi possível abrir o Nexora Phone</strong><span>${esc(err?.message||'Erro desconhecido')}</span><span>Abra /celular no Discord. Se persistir, confira as configurações da Activity e os logs do Railway.</span></div>`;}
}
bootstrap();
