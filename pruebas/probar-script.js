const fs=require('fs'); const vm=require('vm');
// Prueba el script de Google simulando Drive. Uso: node pruebas/probar-script.js
const src=fs.readFileSync(require('path').join(__dirname,'..','apps-script','Codigo.gs'),'utf8');
const store={}; let fid=0;
function carpeta(nombre,padre){const hijos=[],files=[];const o={id:'D'+(fid++),nombre,padre,hijos,files,
 setTrashed:()=>{if(padre){padre.hijos.splice(padre.hijos.indexOf(o),1)}},
 setName:n=>{nombre=n;o.nombre=n},moveTo:d=>{padre.hijos.splice(padre.hijos.indexOf(o),1);d.hijos.push(o);padre=d;o.padre=d},
 getId:()=>o.id,getName:()=>nombre,isTrashed:()=>false,getDateCreated:()=>new Date(),getUrl:()=>'u',
 getParents:()=>it(padre?[padre]:[]),getFolders:()=>it(hijos),getFoldersByName:n=>it(hijos.filter(h=>h.nombre===n)),
 createFolder:n=>{const c=carpeta(n,o);hijos.push(c);return c},getFiles:()=>it(files),getFilesByName:n=>it(files.filter(f=>f.getName()===n)),
 createFile:b=>{const f=archivo(b.n,o,b.len);files.push(f);return f}};todo[o.id]=o;return o}
function archivo(n,padre,len){let desc='';const o={id:'A'+(fid++),setDescription:d=>{desc=d},getDescription:()=>desc,getLastUpdated:()=>new Date(),getId:()=>o.id,getName:()=>n,getSize:()=>len,getMimeType:()=>'image/jpeg',
 getParents:()=>it([padre]),getThumbnail:()=>({getBytes:()=>[1,2]}),getBlob:()=>({getBytes:()=>[1,2,3]}),setTrashed:()=>{padre.files.splice(padre.files.indexOf(o),1)},
 moveTo:d=>{padre.files.splice(padre.files.indexOf(o),1);d.files.push(o);padre=d}};todo[o.id]=o;return o}
function it(a){let i=0;return{hasNext:()=>i<a.length,next:()=>a[i++]}}
const todo={}; const root=carpeta('root',null);
const ctx={console,JSON,String,Number,Date,Object,Array,Error,RegExp,encodeURIComponent,
 PropertiesService:{getScriptProperties:()=>({getProperty:k=>store[k]||null,setProperty:(k,v)=>store[k]=v,deleteProperty:k=>delete store[k]})},
 CacheService:{getScriptCache:()=>({get:()=>null,put:()=>{},remove:()=>{}})},
 LockService:{getScriptLock:()=>({waitLock:()=>{},releaseLock:()=>{}})},
 DriveApp:{getRootFolder:()=>root,createFolder:n=>root.createFolder(n),getFolderById:id=>todo[id],getFileById:id=>todo[id]},
 Utilities:{base64Decode:s=>s,newBlob:(b,t,n)=>({n,len:b.length}),base64Encode:b=>'xx'},
 ContentService:{createTextOutput:t=>({setMimeType:()=>JSON.parse(t)}),MimeType:{JSON:1}},
 ScriptApp:{getOAuthToken:()=>'t'},UrlFetchApp:{fetchAll:()=>{throw new Error('sin permiso')}},Logger:{log:()=>{}}};
vm.createContext(ctx); vm.runInContext(src,ctx);
const P=(o)=>ctx.doPost({postData:{contents:JSON.stringify({pin:'1234',...o})}});
let r;
const ok=(n,x)=>console.log((x.ok?'OK ':'XX ')+n,x.ok?'':x.error);
ok('ping',P({accion:'ping'}));
r=P({accion:'crearCarpeta',nombre:'2026-12 · Alturas/2026-12-05 Galería 3'});ok('crearCarpeta',r);
const cid=r.id;
r=P({accion:'subir',carpeta:'2026-12 · Alturas/2026-12-05 Galería 3',nombre:'a.jpg',tamano:4,datos:'abcd'});ok('subir',r);const f1=r.id;
r=P({accion:'subir',carpeta:'2026-12 · Alturas/2026-12-05 Galería 3',nombre:'b.jpg',tamano:4,datos:'abcd'});ok('subir 2',r);const f2=r.id;
ok('repetida',P({accion:'subir',carpeta:'2026-12 · Alturas/2026-12-05 Galería 3',nombre:'a.jpg',tamano:4,datos:'abcd'}));
r=P({accion:'carpetas'});ok('carpetas',r);console.log('   ',JSON.stringify(r.carpetas.map(c=>c.nombre)));
r=P({accion:'archivos',carpetaId:cid});ok('archivos',r);console.log('    nombre:',r.nombre,'n:',r.archivos.length);
ok('miniaturas',P({accion:'miniaturas',ids:[f1],carpetaId:cid}));
ok('descargar',P({accion:'descargar',id:f1}));
ok('moverArchivos',P({accion:'moverArchivos',ids:[f2],destino:'2026-12 · Alturas/Otra'}));
r=P({accion:'eliminarArchivos',ids:[f1],carpetaId:cid});ok('eliminarArchivos (a Papelera)',r);console.log('    papelera:',r.papelera);
r=P({accion:'carpetas'});const pap=r.carpetas.find(c=>c.periodo==='Papelera');console.log('    en papelera:',pap&&pap.nombre);
r=P({accion:'archivos',carpetaId:pap.id});console.log('    archivos papelera:',r.nombre,r.archivos.length);
r=P({accion:'restaurarArchivos',ids:[f1],carpetaId:pap.id});ok('restaurarArchivos',r);console.log('    ->',r.destino);
r=P({accion:'carpetas'});console.log('    papelera vacía tras restaurar:',!r.carpetas.some(c=>c.periodo==='Papelera'));
r=P({accion:'archivos',carpetaId:cid});console.log('    vuelve a la original:',r.archivos.some(a=>a.id===f1));
P({accion:'eliminarArchivos',ids:[f1],carpetaId:cid});const pap2=P({accion:'carpetas'}).carpetas.find(c=>c.periodo==='Papelera');
ok('eliminarDefinitivo',P({accion:'eliminarDefinitivo',ids:[f1],carpetaId:pap2.id}));
console.log('    papelera vacía tras definitivo:',!P({accion:'carpetas'}).carpetas.some(c=>c.periodo==='Papelera'));
ok('guardarConfig',P({accion:'guardarConfig',config:{equipos:{Alturas:['Domo'],Suelo:['SOS']}}}));
r=P({accion:'leerConfig'});ok('leerConfig',r);
ok('pinCompaneros',P({accion:'pinCompaneros',nuevoPin:'9999'}));
r=ctx.doPost({postData:{contents:JSON.stringify({pin:'9999',accion:'subir',carpeta:'X/2026-12-05 Galería 4 (Carlos)',nombre:'c.jpg',tamano:4,datos:'abcd'})}});ok('companero subir',r);
r=ctx.doPost({postData:{contents:JSON.stringify({pin:'9999',accion:'carpetas'})}});console.log(r.ok?'XX companero NO debería listar':'OK companero bloqueado:',r.error);
console.log('   ',JSON.stringify(P({accion:'carpetas'}).carpetas.map(c=>c.nombre)));
r=P({accion:'carpetas'});const comp=r.carpetas.find(c=>c.periodo==='Subidas de compañeros');
r=P({accion:'editarCarpeta',carpetaId:comp.id,nombre:'2026-12-04 Galería 4',periodo:'2026-12 · Alturas'});ok('editarCarpeta (mover de compañeros)',r);console.log('    ->',r.nombre);
r=P({accion:'editarCarpeta',carpetaId:cid,nombre:'2026-11-30 Galería 3',periodo:'2026-11 · Suelo 2'});ok('editarCarpeta (cambiar fecha y periodo)',r);console.log('    ->',r.nombre);
r=P({accion:'editarCarpeta',carpetaId:cid,nombre:'2026-12-04 Galería 4',periodo:'2026-12 · Alturas'});console.log(r.ok?'XX dejó duplicar nombre':'OK no deja duplicar: '+r.error);
console.log('   ',JSON.stringify(P({accion:'carpetas'}).carpetas.map(c=>c.nombre)));
// Vaciado automático: una foto con más de 30 días en la papelera se borra.
r=P({accion:'subir',carpeta:'2026-12 · Alturas/Vieja',nombre:'v.jpg',tamano:4,datos:'abcd'});const fv=r.id;
const vieja=P({accion:'carpetas'}).carpetas.find(c=>c.nombre.endsWith('/Vieja'));
P({accion:'eliminarArchivos',ids:[fv],carpetaId:vieja.id});
todo[fv].setDescription(JSON.stringify({borrado:Date.now()-31*86400000}));store.ULTIMA_PURGA='0';
r=P({accion:'carpetas'});console.log(r.carpetas.some(c=>c.nombre==='Papelera/2026-12 · Alturas/Vieja')?'XX no se vació la papelera':'OK papelera vaciada a los 30 días');
ok('cambiarPin',P({accion:'cambiarPin',nuevoPin:'4321'}));
r=P({accion:'ping'});console.log(r.ok?'XX PIN viejo aún sirve':'OK PIN viejo rechazado');
