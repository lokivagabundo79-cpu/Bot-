'use strict';
const crypto=require('node:crypto');
const {db}=require('../kurogram-next/database');
db.exec(`CREATE TABLE IF NOT EXISTS nexora_phone_games(guild_id TEXT NOT NULL,user_id TEXT NOT NULL,game TEXT NOT NULL,data TEXT NOT NULL,updated_at INTEGER NOT NULL,PRIMARY KEY(guild_id,user_id,game));
CREATE TABLE IF NOT EXISTS nexora_phone_games_scores(guild_id TEXT NOT NULL,user_id TEXT NOT NULL,game TEXT NOT NULL,best INTEGER NOT NULL DEFAULT 0,wins INTEGER NOT NULL DEFAULT 0,losses INTEGER NOT NULL DEFAULT 0,played INTEGER NOT NULL DEFAULT 0,PRIMARY KEY(guild_id,user_id,game));
CREATE TABLE IF NOT EXISTS nexora_phone_games_matches(id TEXT PRIMARY KEY,guild_id TEXT NOT NULL,host_id TEXT NOT NULL,guest_id TEXT NOT NULL,board TEXT NOT NULL,status TEXT NOT NULL,turn_id TEXT NOT NULL,winner_id TEXT,updated_at INTEGER NOT NULL);`);
const games=['2048','snake','mines','ttt'];
const pick=n=>crypto.randomInt(n);
const blank=()=>Array(16).fill(0);
function spawn(board){const slots=board.map((x,i)=>x?-1:i).filter(x=>x>=0);if(slots.length)board[slots[pick(slots.length)]]=pick(10)?2:4;}
function fresh(game){if(game==='2048'){const board=blank();spawn(board);spawn(board);return {board,score:0,over:false};}if(game==='snake')return {snake:[{x:3,y:3},{x:2,y:3}],food:{x:5,y:5},direction:'right',score:0,over:false};if(game==='mines'){const bombs=[];while(bombs.length<9){const v=pick(36);if(!bombs.includes(v))bombs.push(v);}return {bombs,revealed:[],flags:[],score:0,over:false,won:false};}return {board:Array(9).fill(''),score:0,over:false,won:false,turn:'X'};}
function winner(b){for(const [a,c,d] of [[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]])if(b[a]&&b[a]===b[c]&&b[a]===b[d])return b[a];return b.every(Boolean)?'draw':null;}
function move2048(s,dir){if(s.over)return;const old=s.board.join(',');for(let line=0;line<4;line++){let idx=Array.from({length:4},(_,i)=>dir==='left'||dir==='right'?line*4+i:i*4+line);if(dir==='right'||dir==='down')idx.reverse();const nums=idx.map(i=>s.board[i]).filter(Boolean),out=[];for(let i=0;i<nums.length;i++){if(nums[i]===nums[i+1]){out.push(nums[i]*2);s.score+=nums[i]*2;i++;}else out.push(nums[i]);}idx.forEach((i,j)=>s.board[i]=out[j]||0);}if(s.board.join(',')!==old)spawn(s.board);s.over=!s.board.some(x=>!x)&&![0,1,2,3].some(r=>[0,1,2].some(c=>s.board[r*4+c]===s.board[r*4+c+1]))&&![0,1,2].some(r=>[0,1,2,3].some(c=>s.board[r*4+c]===s.board[(r+1)*4+c]));}
function moveSnake(s,dir){if(s.over)return;const directions={up:[0,-1],down:[0,1],left:[-1,0],right:[1,0]};if(!directions[dir])throw Error('Direção inválida');const opposite={up:'down',down:'up',left:'right',right:'left'};if(s.snake.length>1&&dir===opposite[s.direction])dir=s.direction;const [dx,dy]=directions[dir],head={x:s.snake[0].x+dx,y:s.snake[0].y+dy};const eats=head.x===s.food.x&&head.y===s.food.y;const body=eats?s.snake:s.snake.slice(0,-1);if(head.x<0||head.y<0||head.x>=8||head.y>=8||body.some(p=>p.x===head.x&&p.y===head.y)){s.over=true;return;}s.snake.unshift(head);if(eats){s.score+=10;const free=[];for(let y=0;y<8;y++)for(let x=0;x<8;x++)if(!s.snake.some(p=>p.x===x&&p.y===y))free.push({x,y});if(free.length)s.food=free[pick(free.length)];else s.over=true;}else s.snake.pop();s.direction=dir;}
function moveMines(s,cell,flag){if(s.over)return;if(!Number.isInteger(cell)||cell<0||cell>=36)throw Error('Casa inválida');if(s.revealed.includes(cell))return;if(flag){s.flags=s.flags.includes(cell)?s.flags.filter(v=>v!==cell):[...s.flags,cell];return;}if(s.flags.includes(cell))return;
// A primeira casa aberta nunca pode ser uma bomba; preservar as nove bombas.
if(s.revealed.length===0 && s.bombs.includes(cell)) {
  const available=Array.from({length:36},(_,i)=>i).filter(i=>!s.bombs.includes(i));
  const replacement=available[pick(available.length)];
  s.bombs=s.bombs.map(i=>i===cell?replacement:i);
}
if(s.bombs.includes(cell)){s.over=true;s.won=false;return;}const q=[cell];while(q.length){const p=q.pop();if(s.revealed.includes(p)||s.bombs.includes(p)||s.flags.includes(p))continue;s.revealed.push(p);if(count(s,p)===0){const x=p%6,y=Math.floor(p/6);for(let oy=-1;oy<=1;oy++)for(let ox=-1;ox<=1;ox++)if(x+ox>=0&&x+ox<6&&y+oy>=0&&y+oy<6)q.push((y+oy)*6+x+ox);}}s.score=s.revealed.length*10;if(s.revealed.length===27){s.over=true;s.won=true;}}
function count(s,p){const x=p%6,y=Math.floor(p/6);return s.bombs.filter(v=>Math.abs(v%6-x)<=1&&Math.abs(Math.floor(v/6)-y)<=1).length;}
function publicState(game,s){if(game!=='mines')return s;const {bombs,...rest}=s;return {...rest,numbers:Object.fromEntries(s.revealed.map(p=>[p,count(s,p)])),...(s.over?{bombs}: {})};}
const load=db.prepare('SELECT data FROM nexora_phone_games WHERE guild_id=? AND user_id=? AND game=?');
const save=db.prepare('INSERT INTO nexora_phone_games(guild_id,user_id,game,data,updated_at) VALUES(?,?,?,?,?) ON CONFLICT(guild_id,user_id,game) DO UPDATE SET data=excluded.data,updated_at=excluded.updated_at');
function state(g,u,gam){const row=load.get(g,u,gam);return row?JSON.parse(row.data):null;}
// A primeira visualização precisa ser persistida: refresh não deve sortear outra partida.
function ensureState(g,u,gam){let value=state(g,u,gam);if(value)return value;value=fresh(gam);save.run(g,u,gam,JSON.stringify(value),Date.now());return value;}
function record(g,u,game,s,wasOver){if(!s.over||wasOver)return;db.prepare('INSERT INTO nexora_phone_games_scores(guild_id,user_id,game,best,wins,losses,played) VALUES(?,?,?,?,?,?,1) ON CONFLICT(guild_id,user_id,game) DO UPDATE SET best=MAX(best,excluded.best),wins=wins+excluded.wins,losses=losses+excluded.losses,played=played+1').run(g,u,game,s.score||0,s.won?1:0,s.won||s.draw?0:1);}
function output(g,u,game,s){return {ok:true,game,state:publicState(game,s),stats:db.prepare('SELECT best,wins,losses,played FROM nexora_phone_games_scores WHERE guild_id=? AND user_id=? AND game=?').get(g,u,game)||{best:0,wins:0,losses:0,played:0}};}
function handle(g,u,method,path,body){if(path==='/api/phone/games/overview'&&method==='GET'){return {ok:true,stats:db.prepare('SELECT game,best,wins,losses,played FROM nexora_phone_games_scores WHERE guild_id=? AND user_id=?').all(g,u),rankings:db.prepare('SELECT game,user_id AS userId,best,wins FROM nexora_phone_games_scores WHERE guild_id=? ORDER BY best DESC LIMIT 300').all(g),matches:db.prepare("SELECT id,host_id AS hostId,guest_id AS guestId,status,turn_id AS turnId,winner_id AS winnerId,board FROM nexora_phone_games_matches WHERE guild_id=? AND (host_id=? OR guest_id=?) ORDER BY updated_at DESC LIMIT 10").all(g,u,u).map(m=>({...m,board:JSON.parse(m.board)}))};}
 const name=path.match(/^\/api\/phone\/games\/(2048|snake|mines|ttt)$/)?.[1];if(name){if(method==='GET'){const s=ensureState(g,u,name);return output(g,u,name,s);}if(method==='POST'){if(body.action!=='restart'&&body.action!=='move')throw Error('Ação inválida');let s=body.action==='restart'?fresh(name):ensureState(g,u,name);const oldOver=s.over;if(body.action==='move'){if(name==='2048'){if(!['up','down','left','right'].includes(body.direction))throw Error('Direção inválida');move2048(s,body.direction);}if(name==='snake')moveSnake(s,body.direction);if(name==='mines')moveMines(s,body.cell,body.flag===true);if(name==='ttt'){const n=body.cell;if(!Number.isInteger(n)||n<0||n>8||s.board[n]||s.over)throw Error('Jogada inválida');s.board[n]='X';let w=winner(s.board);if(!w){const choices=s.board.map((x,i)=>x?-1:i).filter(i=>i>=0);s.board[choices[pick(choices.length)]]='O';w=winner(s.board);}if(w){s.over=true;s.won=w==='X';s.draw=w==='draw';s.score=s.won?100:w==='draw'?40:0;}}}record(g,u,name,s,oldOver);save.run(g,u,name,JSON.stringify(s),Date.now());return output(g,u,name,s);}}
 const match=path.match(/^\/api\/phone\/games\/match(?:\/([a-f0-9-]{36}))?$/);
 if (match) {
   if(method==='POST' && !match[1]) {
     const guest=String(body.guestId||'');
     if(!/^\d{15,22}$/.test(guest)||guest===u)throw Error('Escolha outro jogador válido.');
     const id=crypto.randomUUID();
     db.prepare('INSERT INTO nexora_phone_games_matches VALUES(?,?,?,?,?,?,?,?,?)')
       .run(id,g,u,guest,JSON.stringify(Array(9).fill('')),'pending',u,null,Date.now());
     return {ok:true,id};
   }
   if(!match[1])return null;
   const loadMatch=db.prepare('SELECT * FROM nexora_phone_games_matches WHERE id=? AND guild_id=?');
   const m=loadMatch.get(match[1],g);
   if(!m||![m.host_id,m.guest_id].includes(u))throw Error('Partida não encontrada.');
   if(method==='GET')return {ok:true,match:{id:m.id,hostId:m.host_id,guestId:m.guest_id,
     board:JSON.parse(m.board),status:m.status,turnId:m.turn_id,winnerId:m.winner_id}};
   if(method==='POST') {
     const write=db.prepare('UPDATE nexora_phone_games_matches SET board=?,status=?,turn_id=?,winner_id=?,updated_at=? WHERE id=?');
     const score=db.prepare(`INSERT INTO nexora_phone_games_scores(guild_id,user_id,game,best,wins,losses,played)
       VALUES(?,?,?, ?,?,?,1) ON CONFLICT(guild_id,user_id,game) DO UPDATE SET
       best=MAX(best,excluded.best),wins=wins+excluded.wins,
       losses=losses+excluded.losses,played=played+1`);
     // Movimento + pontuação juntos: não duplicar resultados em retry ou após restart.
     return db.transaction(()=>{
       const current=loadMatch.get(match[1],g);
       if(!current || ![current.host_id,current.guest_id].includes(u))throw Error('Partida não encontrada.');
       let {status,turn_id:turn,winner_id:w}=current;
       const board=JSON.parse(current.board);
       if(body.action==='accept' && u===current.guest_id && status==='pending')status='playing';
       else if(body.action==='decline' && u===current.guest_id && status==='pending')status='declined';
       else if(body.action==='move' && status==='playing' && turn===u){
         const n=body.cell;
         if(!Number.isInteger(n)||n<0||n>8||board[n])throw Error('Jogada inválida');
         board[n]=u===current.host_id?'X':'O';
         const outcome=winner(board);
         if(outcome){
           status='finished';w=outcome==='draw'?'draw':u;
           const isDraw=outcome==='draw';
           score.run(g,current.host_id,'ttt',isDraw?0:outcome==='X'?100:0,
             isDraw?0:outcome==='X'?1:0,isDraw?0:outcome==='O'?1:0);
           score.run(g,current.guest_id,'ttt',isDraw?0:outcome==='O'?100:0,
             isDraw?0:outcome==='O'?1:0,isDraw?0:outcome==='X'?1:0);
         } else turn=u===current.host_id?current.guest_id:current.host_id;
       } else throw Error('Ação não permitida.');
       write.run(JSON.stringify(board),status,turn,w,Date.now(),current.id);
       return {ok:true};
     })();
   }
 }
 return null;}
module.exports={handle};
