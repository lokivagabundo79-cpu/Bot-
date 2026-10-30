const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
const pkg=require(path.join(root,'package.json'));
const product=require(path.join(root,'config/product'));
const errors=[]; const assert=(v,m)=>{if(!v)errors.push(m)};
const semverTuple=v=>String(v||'').split('.').map(n=>Number(n)||0).slice(0,3);
const semverGte=(a,b)=>{const A=semverTuple(a),B=semverTuple(b);for(let i=0;i<3;i++){if((A[i]||0)>(B[i]||0))return true;if((A[i]||0)<(B[i]||0))return false;}return true;};
assert(String(pkg.version)===String(product.version),`package ${pkg.version} != product ${product.version}`);
assert(/^\d+\.\d+\.\d+$/.test(String(product.siteVersion||'')),'PRODUCT.siteVersion inválido/ausente.');
const siteCandidates=[process.env.NEXORA_SITE_ROOT,path.resolve(root,'../site'),...fs.readdirSync(path.resolve(root,'..'),{withFileTypes:true}).filter(e=>e.isDirectory()&&e.name.startsWith('Nexora-Site-')).map(e=>path.resolve(root,'..',e.name))].filter(Boolean);
const site=siteCandidates.find(p=>fs.existsSync(path.join(p,'version.json')));
if(site){
 const version=JSON.parse(fs.readFileSync(path.join(site,'version.json'),'utf8'));
 assert(String(version.site)===String(product.siteVersion),`Site ${version.site} != PRODUCT.siteVersion ${product.siteVersion}`);
 assert(semverGte(pkg.version,version.botRequired),`Bot ${pkg.version} é inferior ao mínimo exigido pelo Site (${version.botRequired}).`);
 for(const page of ['dashboard.html','painel.html']){
  const html=fs.readFileSync(path.join(site,page),'utf8');
  assert(html.includes(`dashboard-v${product.siteVersion}.js`),`${page} referencia JS de build diferente.`);
  assert(html.includes(`style-v${product.siteVersion}.css`),`${page} referencia CSS de build diferente.`);
 }
 const worker=fs.readFileSync(path.join(site,'_worker.js'),'utf8');
 assert(worker.includes(`SITE_BUILD = '${product.siteVersion}'`),'_worker.js com SITE_BUILD divergente.');
 assert(worker.includes(`BOT_REQUIRED = '${version.botRequired}'`),'_worker.js com BOT_REQUIRED divergente do version.json.');
 const server=fs.readFileSync(path.join(root,'systems/web/server.js'),'utf8');
 assert(!/painel\?v=\d+\.\d+\.\d+#session=/.test(server),'OAuth ainda contém versão fixa do painel.');
 const staleAssets=fs.readdirSync(path.join(site,'assets')).filter(n=>/^dashboard-v\d+\.\d+\.\d+\.js$/.test(n)&&n!==`dashboard-v${product.siteVersion}.js`);
 if(staleAssets.length) console.log(`ℹ️ Assets históricos presentes: ${staleAssets.length}. Não são referenciados pela release atual.`);
}
if(errors.length){console.error('❌ Consistência de release falhou:\n - '+errors.join('\n - '));process.exit(1)}
console.log(`✅ Release consistente: Bot v${pkg.version} ↔ Site v${product.siteVersion}.`);
