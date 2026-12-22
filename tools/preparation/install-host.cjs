'use strict';
// Build an ignored site/app.js, or reversibly integrate an existing site-owned copy.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const sha=s=>crypto.createHash('sha256').update(s).digest('hex');
function integrate(source,undo=false,profile='preview'){
  const eol=source.includes('\r\n')?'\r\n':'\n';
  const read=name=>fs.readFileSync(path.join(__dirname,name),'utf8').trimEnd().replace(/\r?\n/g,eol);
  const player=profile==='mobile' ? read('../preview/mobile.js') :
    read('../preview/player.js').replace('/* PLAYER_TEMPLATE */ ""',()=>
      JSON.stringify('<style>'+read('../preview/player.css')+'</style>'+read('../preview/player.html')));
  const rail=player+eol+read('rail.js');
  const marker='  // Preload only an opted-in, authenticated Windbell release.';
  if(!undo && source.includes(marker)){
    if(!source.includes(rail))throw Error('Review the installed gallery integration');
    return source;
  }
  function hook(anchor,insert,before=true){
    const merged=before?insert+eol+anchor:anchor+eol+insert;
    const from=undo?merged:anchor,to=undo?anchor:merged;
    if(!source.includes(from)||source.indexOf(from)!==source.lastIndexOf(from))throw Error('Review host anchor '+anchor);
    source=source.replace(from,()=>to);
  }
  function replaceOnce(oldText,newText){
    const [from,to]=undo?[newText,oldText]:[oldText,newText];
    if(!source.includes(from)||source.indexOf(from)!==source.lastIndexOf(from))throw Error('Review gallery text');
    source=source.replace(from,()=>to);
  }
  if(profile==='preview')replaceOnce('运行 publish-zip.ps1 -Push 即可秒速上架到此处','新游戏发布后会出现在这里');
  hook('  function logoutAndLock() {','    galleryPack.lock();',false);
  hook('    if (!silent) {','    galleryPack.select(games[selectedIdx], activeEl);');
  hook('    recordRecentPlay(g.id);','    if (galleryPack.request(g)) return;');
  hook('    SFX.launch();','    if (galleryPack.show(g) || portraitPlayer.open(g)) return;',false);
  hook('    selectTile(startIdx, false, true);','    portraitPlayer.route();',false);
  hook('  function detectCenteredTile() {','    if (galleryPack.busy()) return;',false);
  hook('  function openModal(el) {','    galleryPack.modalOpened();',false);
  hook('    openModal(modalDetail);','    galleryPack.update();',false);
  hook("    if (screenHome.classList.contains('is-hidden')) return;",'    if (galleryPack.playing()) return;');
  hook("    launchCurtain.classList.remove('is-visible');",'    if (galleryPack.playing()) return;');
  hook("  applyTheme(lsGet(THEME_LS_KEY) || 'dark');",rail+eol);
  return source;
}
// Build a separate public shell without changing the working local gallery or publishing games.
function buildMobile(source){
  const base=integrate(source,true);
  if(integrate(base)!==source)throw Error('Local gallery does not match the installed preview');
  const result=integrate(base,false,'mobile');
  if(integrate(result,true,'mobile')!==base)throw Error('Mobile round-trip mismatch');
  new (require('node:vm').Script)(result,{filename:'app.js'});
  return result;
}
module.exports=integrate;
module.exports.buildMobile=buildMobile;
if(require.main===module){
  const file=path.resolve(__dirname,'../../site/app.js');
  const mode=process.argv[2], undo=mode==='--remove';
  if(mode==='--build'){
    const base=fs.readFileSync(path.join(__dirname,'gallery.js'),'utf8');
    const result=integrate(base);
    if(integrate(result,true)!==base)throw Error('Gallery round-trip mismatch');
    new (require('node:vm').Script)(result,{filename:'app.js'});
    fs.writeFileSync(file,result);
    return;
  }
  const orig=fs.readFileSync(file,'utf8');
  if(mode==='--mobile'){
    if(!process.argv[3])throw Error('Specify an output file outside site/');
    const result=buildMobile(orig);
    // Never replace a live script, the local studio or an earlier build.
    const outfile=path.resolve(process.argv[3]);
    const rel=path.relative(path.dirname(file),outfile);
    if(!path.isAbsolute(rel) && !rel.startsWith('..'+path.sep))throw Error('Write the candidate outside site/');
    fs.writeFileSync(outfile,result,{flag:'wx'});
    console.log(sha(result));
    return;
  }
  if(!['--check','--install','--remove'].includes(mode))throw Error('Specify --check, --install or --remove');
  if(process.argv[3] && process.argv[3].toLowerCase()!==sha(orig))throw Error('Host has changed');
  const result=integrate(orig,undo);
  if(result!==orig && integrate(result,!undo)!==orig)throw Error('Round-trip mismatch');
  new (require('node:vm').Script)(result,{filename:'app.js'});
  if(mode!=='--check' && result!==orig)fs.writeFileSync(file,result);
  console.log(sha(result));
}
