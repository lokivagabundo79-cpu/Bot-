'use strict';
// Nexora News Studio — PNG editorial poster sent as an ordinary Discord attachment.
// Never embed external HTML, JS, or remote SVG. The cover is decoded into pixels by sharp.
const fs = require('node:fs/promises');
const path = require('node:path');

const WIDTH = 1200, HEIGHT = 1000;
const IMAGE_LIMIT = 8 * 1024 * 1024;
const ACCEPTED_HOSTS = new Set([
  'i.pinimg.com','cdn.discordapp.com','media.discordapp.net','images.unsplash.com',
  'images.pexels.com','i.imgur.com','pbs.twimg.com','media.tenor.com',
  'images-ext-1.discordapp.net','images-ext-2.discordapp.net',
  'cdn.discordapp.net','cdn.discord.com','media.discord.com'
]);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
const text = v => String(v ?? '').replace(/[\u0000-\u001f\u007f-\u009f]/g,' ').replace(/\s+/g,' ').trim();
function fitLines(value, limit, maxLines) {
  const words = text(value).split(' ').filter(Boolean); const lines=[];let current='';
  for(const word of words){
    const proposal = current ? `${current} ${word}` : word;
    if(proposal.length>limit && current){lines.push(current);current=word;}else current=proposal;
    if(current.length>limit){ while(current.length>limit && lines.length<maxLines){lines.push(current.slice(0,limit-1)+'…');current=current.slice(limit);} }
    if(lines.length>=maxLines){current='';break;}
  }
  if(current && lines.length<maxLines)lines.push(current);
  if(words.join(' ').length>lines.join(' ').length && lines.length)lines[lines.length-1]=lines[lines.length-1].replace(/[.\s…]+$/,'').slice(0,limit-1)+'…';
  return lines;
}
function safeFilePath(guildId,url,dataDir){
  const input = new URL(url);
  const match=input.pathname.match(/^\/api\/public\/news-media\/(\d{15,22})\/([a-zA-Z0-9_-]+\.(?:png|jpg|jpeg|webp|gif))$/);
  if(!match||match[1]!==String(guildId))return null;
  return path.join(dataDir,'news-media',String(guildId),match[2]);
}
async function getCoverBytes(url, guildId, dataDir, download=fetch){
  if(!url)return null;
  let parsed;try{parsed=new URL(url);}catch{throw Error('URL de capa inválida.');}
  if(parsed.protocol!=='https:'||parsed.username||parsed.password)throw Error('A capa deve usar HTTPS.');
  const local=safeFilePath(guildId,url,dataDir);
  if(local){
    const stats=await fs.stat(local).catch(()=>null);
    if(!stats?.isFile()||stats.size>IMAGE_LIMIT)throw Error('Imagem do jornal não encontrada na Altare. Reenvie a capa.');
    return fs.readFile(local);
  }
  // No open redirect, private IP or arbitrary host: avoid SSRF on the bot host.
  const host=parsed.hostname.toLowerCase();
  if(!ACCEPTED_HOSTS.has(host))throw Error('Para publicar a capa como arte, envie a foto pelo próprio News Studio (recomendado), ou use uma imagem do Discord, Pinterest, Unsplash ou Imgur.');
  const response=await download(url,{signal:AbortSignal.timeout(9000),redirect:'error',headers:{'accept':'image/png,image/jpeg,image/webp,image/gif','user-agent':'NexoraNewsStudio/1.0'}});
  if(!response.ok)throw Error(`Não foi possível obter a imagem da capa (HTTP ${response.status}).`);
  const len=Number(response.headers?.get('content-length')||0);
  if(len>IMAGE_LIMIT)throw Error('A imagem de capa é muito grande. Use um arquivo de até 4 MB.');
  const type=(response.headers?.get('content-type')||'').toLowerCase();
  if(type && !/^image\/(png|jpeg|webp|gif)/.test(type))throw Error('O link de capa não aponta para uma imagem.');
  const chunks=[];let total=0;
  for await (const piece of response.body){total+=piece.byteLength;if(total>IMAGE_LIMIT)throw Error('Capa excedeu 8 MB no download.');chunks.push(Buffer.from(piece));}
  return Buffer.concat(chunks,total);
}
function svgPoster(item,guildName){
  const title=fitLines(String(item.title||'NOTÍCIA'),23,2);
  const subtitle=fitLines(String(item.subtitle||item.body||''),50,2);
  const brand=text(guildName||'NEXORA').slice(0,20).toUpperCase();
  const category=text(item.template_key==='breaking'?'ÚLTIMA HORA':item.category||'NOTÍCIA').slice(0,24).toUpperCase();
  const header=title.map((v,i)=>`<tspan x="84" dy="${i?87:0}">${esc(v)}</tspan>`).join('');
  const desc=subtitle.map((v,i)=>`<tspan x="85" dy="${i?44:0}">${esc(v)}</tspan>`).join('');
  const headlineY=570-(title.length-1)*84;
  const date=new Date().toLocaleDateString('pt-BR',{timeZone:'America/Sao_Paulo'});
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}">
  <defs><linearGradient id="heroShade" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#07080e" stop-opacity=".65"/><stop offset=".35" stop-color="#101016" stop-opacity=".04"/><stop offset=".67" stop-color="#080810" stop-opacity=".24"/><stop offset="1" stop-color="#060810" stop-opacity=".97"/></linearGradient>
  <linearGradient id="bottom" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#222329"/><stop offset="1" stop-color="#101117"/></linearGradient></defs>
  <rect width="1200" height="770" fill="url(#heroShade)"/>
  <path d="M0 0 H24 L0 280Z" fill="#e51c4c" opacity=".6"/>
  <rect x="0" y="770" width="1200" height="230" fill="url(#bottom)"/>
  <rect x="65" y="71" width="9" height="80" fill="#fa2351" rx="4"/>
  <text x="96" y="111" fill="#ffffff" font-family="DejaVu Sans, Arial, sans-serif" font-weight="900" font-size="38">${esc(brand)} <tspan fill="#ff305b">NEWS</tspan></text>
  <text x="98" y="144" fill="#f7e9f0" letter-spacing="5" font-size="17" font-family="DejaVu Sans,Arial,sans-serif">JORNAL OFICIAL DO SERVIDOR</text>
  <rect x="83" y="${headlineY-138}" width="270" height="45" rx="3" fill="#f21745"/>
  <text x="104" y="${headlineY-107}" fill="white" font-family="DejaVu Sans,Arial,sans-serif" font-size="22" font-weight="bold">${esc(category)}</text>
  <text x="80" y="${headlineY}" fill="#fff" font-family="DejaVu Sans,Arial,sans-serif" font-size="75" font-weight="900" paint-order="stroke fill" stroke="#08080b" stroke-opacity=".25" stroke-width="3">${header}</text>
  <rect x="85" y="${headlineY+23}" width="240" height="7" rx="3" fill="#ff1d4c"/>
  <rect x="80" y="797" width="8" height="128" rx="4" fill="#f22155"/>
  <text x="116" y="846" fill="#ffffff" font-family="DejaVu Sans,Arial,sans-serif" font-weight="bold" font-size="44">${esc(text(item.title).slice(0,43))}</text>
  <text x="116" y="891" fill="#e3e3e7" font-family="DejaVu Sans,Arial,sans-serif" font-size="24">${desc}</text>
  <text x="84" y="972" fill="#ded4df" font-family="DejaVu Sans,Arial,sans-serif" font-size="19">${esc(brand)} NEWS  •  ${date}   •   ${esc(category)}</text>
  <rect x="20" y="20" width="1160" height="960" rx="20" fill="none" stroke="#ee426a" stroke-opacity=".33" stroke-width="3"/>
  </svg>`);
}
async function renderEditorialCard({article,guild,dataDir,sharpImpl,download}){
  const sharp=sharpImpl||require('sharp');
  const cover=await getCoverBytes(article.cover_url,guild.id,dataDir,download);
  let image;
  try{
    image=cover?await sharp(cover,{limitInputPixels:30_000_000}).rotate().resize(WIDTH,770,{fit:'cover',position:'attention'}).png().toBuffer():null;
  }catch{throw Error('A capa não pôde ser convertida em arte. Reenvie a imagem em JPG, PNG ou WEBP.');}
  const background=await sharp({create:{width:WIDTH,height:HEIGHT,channels:4,background:'#16131d'}}).png().toBuffer();
  const overlay=svgPoster(article,guild.name);
  return sharp(background).composite([...(image?[{input:image,left:0,top:0}]:[]),{input:overlay,left:0,top:0}]).png({compressionLevel:8}).toBuffer();
}
function safeDiscordText(v,max=240){return text(v).replace(/@/g,'＠').replace(/[\\*_`~|<>]/g,' ').slice(0,max);}
function postCaption(article){
  const title=safeDiscordText(article.title,135);
  const summary=safeDiscordText(article.subtitle||article.body,190);
  return `📰 **${title}**${summary?`\n${summary}`:''}`;
}
module.exports={renderEditorialCard,getCoverBytes,svgPoster,postCaption,fitLines};
