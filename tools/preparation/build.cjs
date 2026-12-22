'use strict';
// Generate a gallery-only entrance. Never rewrite anything in the Baidu ZIP or release directory.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const digest = b => crypto.createHash('sha256').update(b).digest('hex');
function replace(text,from,to){
  if(!text.includes(from) || text.indexOf(from)!==text.lastIndexOf(from))
    throw Error('Check the updated game template: '+from.slice(0,80));
  return text.replace(from,()=>to);
}
function build(dir,version) {
  if(path.basename(dir)!=='windbell-riders'||!/^release-[a-f0-9]{16}$/.test(version)) throw Error('Wrong game directory');
  const root=path.join(dir,version);
  const asset=f=>fs.readFileSync(path.join(root,f));
  const src=f=>asset(f).toString('utf8');
  const template=f=>fs.readFileSync(path.join(__dirname,f),'utf8').replace(/\r\n/g,'\n');
  const payload=['build/course.wasm','build/course.data'].map(file=>{
    const data=asset(file);
    return {file,bytes:data.length,hash:digest(data)};
  });
  let html=src('index.html');
  let css=src('touch.css');
  // These backgrounds can first appear well after launch. Keep them local even with no HTTP cache.
  for(const name of ['courier.jpg','pass.jpg']) {
    const needle='url("./'+name+'")';
    if(!css.includes(needle)) throw Error('Review game artwork: '+name);
    const variable='--gallery-'+name.split('.')[0];
    css=':root{'+variable+':url("data:image/jpeg;base64,'+asset(name).toString('base64')+'")}\n'+
      css.split(needle).join('var('+variable+')');
  }
  if(/url\((?!["']?data:)/i.test(css))throw Error('Unexpected deferred CSS dependency');
  html=replace(html,'<link rel="preload" as="image" href="./courier.jpg">','');
  html=replace(html,'href="./icon.png"','href="data:image/png;base64,'+asset('icon.png').toString('base64')+'"');
  html=replace(html,'<link rel="stylesheet" href="./touch.css">','<style>'+css+'</style>');
  const loader=src('course-loader.js');
  const start=loader.indexOf('  function readAsset(path) {');
  const end=loader.indexOf('  function mountCourse(',start);
  if(start<0 || end<0 || !payload.every(x=>loader.includes("readAsset('./"+x.file+"')")))
    throw Error('Review the game loader before publishing.');
  const localLoader=loader.slice(0,start)+
    '  function readAsset(path) { return Promise.resolve(takePrepared(path.slice(2))); }\n'+
    loader.slice(end);
  html=replace(html,'<script defer src="./course-loader.js"></script>','');
  // Preserve the order of the real deferred scripts and wait for them before signalling readiness.
  html=html.replace(/<script defer src="\.\/([^"]+)"><\/script>/g,(_,file)=>{
    if(!/^[a-z0-9_-]+(?:\/[a-z0-9_-]+)*[.a-z0-9_-]*\.js$/.test(file)||file.includes('..'))throw Error('Unknown runtime dependency');
    asset(file);
    return '<script defer src="./'+version+'/'+file+'"></script>';
  });
  html=replace(html,'<body>','<body class="preparing">\n'+template('progress.html'));
  const js=template('prepare.js').replace('/* FILES */ []',JSON.stringify(payload))
    .replace('/* RELEASE */ ""',JSON.stringify(version)).replace('/* LOCAL LOADER */',()=>localLoader);
  if(/<\/script/i.test(js))throw Error('Unexpected inline script boundary');
  html=replace(html,'</body>','<script>\n'+js+'\n</script>\n</body>');
  fs.writeFileSync(path.join(dir,'index.html'),html);
  return digest(html).slice(0,16);
}
module.exports=build;
if(require.main===module) console.log(build(path.resolve(process.argv[2]),process.argv[3]));
