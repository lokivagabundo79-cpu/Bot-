const fs=require('node:fs');const path=require('node:path');const root=path.resolve(__dirname,'..');
function read(file){return fs.readFileSync(path.join(root,file),'utf8');}
function expect(text,re,msg){if(!re.test(text)){console.error('❌ '+msg);process.exitCode=1;}}
const command=read('commands/denuncia.js');const modules=read('config/modules.js');const permissions=read('systems/permissions/catalog.js');const server=read('systems/web/server.js');const installer=read('utils/server-installer.js');const index=read('index.js');
expect(command,/CREATE TABLE IF NOT EXISTS player_reports/,'tabela player_reports ausente');
expect(command,/CREATE TABLE IF NOT EXISTS report_evidence/,'tabela report_evidence ausente');
expect(command,/setCustomId\("report:new"\)/,'painel público de denúncias ausente');
expect(command,/report:request:/,'ação Pedir evidência ausente');
expect(command,/report:procedent:/,'ação Procedente ausente');
expect(command,/report:improcedent:/,'ação Improcedente ausente');
expect(command,/report:punish:/,'integração com punições ausente');
expect(command,/punishmentSystem\.createPunishment/,'denúncia não cria punição vinculada');
expect(modules,/key:\s*["']reports["']/,'módulo reports ausente');
expect(modules,/denuncia:\s*["']reports["']/,'/denuncia não associado ao módulo reports');
expect(permissions,/reports\.manage/,'permissão reports.manage ausente');
expect(server,/\/api\/guild\/:guildId\/reports/,'API de denúncias ausente');
expect(installer,/key:\s*["']reports_panel["']/,'canal do painel de denúncias ausente');
expect(installer,/key:\s*["']reports_forum["']/,'fórum de denúncias ausente');
expect(index,/\[\["report:"\],\s*"denuncia"\]/,'roteamento de componentes de denúncias ausente');
if(!process.exitCode)console.log('✅ Denúncias: painel, fórum, evidências, decisões e punições vinculadas validados.');
