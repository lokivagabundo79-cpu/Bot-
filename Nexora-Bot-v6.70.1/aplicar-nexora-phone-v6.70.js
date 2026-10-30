'use strict';
// Nexora Phone v6.70.0 — safe patch installer, runs from your existing bot folder.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const root=process.cwd(),dir=__dirname;
const allowed={
  "systems/web/server.js": [
    "2d4709b367dd3d0434b9765d3aa3e55b33b2b5ccd4e4d08d3362038880a74a4c",
    "c8dcb3856b57e0c7ce471ba8646fb3e63512e74adcc50a348564d14981f6bd1a"
  ],
  "systems/web/phone-routes.js": [
    "da615dfdb35139b256738925c42b82b9f1ceb8b1f199e6ffcdde37b7cdc84d15",
    "e557f966da3cf6c0490794ca095ae04da6ca188a6950f6880a713165dd0ea520"
  ],
  "systems/web/phone-activity/src/main.js": [
    "226435ca6e0350af70e6199a82329fd77cf1f7c61e03948e1034b00585639730"
  ],
  "systems/web/phone-activity/src/style.css": [
    "8551f38d2cdf8b73c409d4e2b20955caa7c44073938e0ba557510816d0e39975"
  ],
  "package.json": [
    "e322fd97bf833afc654f6b1fff563b67c095f2d9b0f4e9504377f824cdfdbd6f"
  ],
  "package-lock.json": [
    "aa4861deb0088638b9cb53bbf05c343da535dce84a728475745d1673292073ac"
  ],
  "config/product.js": [
    "53bcd59862a9ca4b2450a7fac2abdc551b6361aa0ee47b75ec5431f99bf80ebf"
  ],
  ".gitignore": [
    "4f73b92222dc38184448ebb5ee4f3ce6161bda312515629fe17d7622f4ad45f5"
  ]
};
const expected={
  "systems/web/server.js": "eb73c61a44aa833913910575a0281d7415f441dfe5f95b813f68827865beaff6",
  "systems/web/phone-routes.js": "e13251f7c6e65ecf9487e00df310c39fa7c51e1afdebd68abd72bd257061ddb2",
  "systems/web/phone-activity/src/main.js": "6f91b9ea126166cd4415ae5e61b2664f08b803a8ad78bd5d0a6ce71a38d6102a",
  "systems/web/phone-activity/src/style.css": "d06210aa545d08393443a0e7e3ef2ea66d0c1b2c67789b44cdc25514bb5f0268",
  "package.json": "32aa2bc5dfb7d9b721a66078fcf3e1e0c138c33f70a9e9c5c29698ae3e71ad21",
  "package-lock.json": "4d6c8f7eec41c2ce2eae7c8ebb3face79019667891e5d94e83dd396ea7885380",
  "config/product.js": "4c86154d70ac5c7fd130a2c80ba9a69efe2e33175bee5c00b3dede90b5d83e49",
  ".gitignore": "40a484fc5f43fe45adc023c6ff9b1b12de7f98e242d97a316204b47ab2f9eaf7",
  "scripts/validate-phone-v670.js": "4cfa133a36cd5da1444a42acadb009bbd1660affcecaf2d5521eb07c53984359",
  "CHANGELOG-NEXORA-PHONE-v6.70.0.md": "70e29bc50046866a44eae934a557ae1f43a8fe8189002e2ccb542126f95b72e4"
};
const changed=Object.keys(allowed);
const added=["scripts/validate-phone-v670.js", "CHANGELOG-NEXORA-PHONE-v6.70.0.md"];
const sum=p=>crypto.createHash('sha256').update(fs.readFileSync(p,'utf8').replace(/\r\n/g,'\n')).digest('hex');
if(!fs.existsSync(path.join(root,'commands/celular.js'))||!fs.existsSync(path.join(root,'systems/web/server.js'))){console.error('Execute dentro de Nexora-Bot-Atual.');process.exit(1);}
let issues=[];let pending=[];
for(const rel of [...changed,...added]){
 const target=path.join(root,rel),source=path.join(dir,'update-files',rel);
 if(!fs.existsSync(source)){issues.push(rel+' - ausente no pacote');continue;}
 if(sum(source)!==expected[rel]){issues.push(rel+' - falha de integridade do pacote');continue;}
 if(fs.existsSync(target)){
  const hash=sum(target);
  if(hash===expected[rel])continue;
  if(!allowed[rel]?.includes(hash)){issues.push(rel+' - alterado fora da base v6.62.0; preserve suas alterações');continue;}
 }else if(allowed[rel]){issues.push(rel+' - arquivo original não encontrado');continue;}
 pending.push(rel);
}
console.log('Nexora Phone v6.70.0 | análise de segurança');
console.log(pending.length+' arquivos pendentes de atualização.');
if(issues.length){console.error('PARADO — não foi modificado nenhum arquivo.');for(const issue of issues)console.error('  '+issue);console.error('Use a versão completa apenas em pasta separada e compare alterações locais.');process.exit(1);}
if(!process.argv.includes('--apply')){console.log('Verificação concluída. Para instalar: node aplicar-nexora-phone-v6.70.js --apply');process.exit(0);}
if(!pending.length){console.log('Já está atualizado.');process.exit(0);}
const stamp=new Date().toISOString().replace(/[:.]/g,'-');const backup=path.join(root,'.nexora-backups','phone-6.70-'+stamp);
for(const rel of pending){const old=path.join(root,rel),target=path.join(backup,rel);if(fs.existsSync(old)){fs.mkdirSync(path.dirname(target),{recursive:true});fs.copyFileSync(old,target);}}
try{
 for(const rel of pending){const target=path.join(root,rel),source=path.join(dir,'update-files',rel);fs.mkdirSync(path.dirname(target),{recursive:true});fs.copyFileSync(source,target);console.log('Atualizado: '+rel);}
 console.log('Backups: '+backup);console.log('Próximo: npm run validate:phone && npm run build:phone');
}catch(err){console.error('Instalação interrompida:',err.message,'| Backups em '+backup);process.exitCode=1;}
