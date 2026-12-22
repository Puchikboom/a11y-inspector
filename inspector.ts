import { createServer, type Server } from 'node:http';
import { readFile, realpath, stat, access, writeFile } from 'node:fs/promises';
import { resolve, extname, relative, isAbsolute, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';
import AxeBuilder from '@axe-core/playwright';

const MIME:Record<string,string>={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.json':'application/json','.png':'image/png','.jpg':'image/jpeg','.svg':'image/svg+xml','.webp':'image/webp','.woff2':'font/woff2'};
const inside=(root:string,path:string)=>{const rel=relative(root,path);return rel!== '..' && !rel.startsWith('..'+sep) && !isAbsolute(rel);};
export async function serve(rootInput:string):Promise<{server:Server;origin:string}>{
  const root=await realpath(rootInput);
  if(!(await stat(root)).isDirectory())throw Error('Expected a built site directory');
  const server=createServer(async(req,res)=>{
    try{
      if(!['GET','HEAD'].includes(req.method??'')){res.writeHead(405).end();return;}
      const pathname=decodeURIComponent(new URL(req.url??'/', 'http://localhost').pathname);
      let target=await realpath(resolve(root,'.'+pathname));
      if(!inside(root,target)){res.writeHead(403).end();return;}
      if((await stat(target)).isDirectory())target=await realpath(resolve(target,'index.html'));
      if(!inside(root,target)){res.writeHead(403).end();return;}
      const info=await stat(target);if(!info.isFile()||info.size>10_000_000){res.writeHead(404).end();return;}
      res.writeHead(200,{'Content-Type':MIME[extname(target)]??'application/octet-stream','X-Content-Type-Options':'nosniff','Cache-Control':'no-store'});
      res.end(req.method==='HEAD'?undefined:await readFile(target));
    }catch{if(!res.headersSent)res.writeHead(404);res.end();}
  });
  await new Promise<void>((ok,fail)=>{server.once('error',fail);server.listen(0,'127.0.0.1',ok);});
  const address=server.address();if(!address||typeof address==='string')throw Error('No loopback address');
  return {server,origin:'http://127.0.0.1:'+address.port};
}
export function routes(raw:string[]):string[]{
  if(raw.length===0||raw.length>20)throw Error('Provide 1–20 page paths');
  for(const path of raw){
    if(!path.startsWith('/')||path.startsWith('//')||/[\\\r\n]/.test(path)||new URL(path,'http://local.test').origin!=='http://local.test')throw Error('Only local absolute paths are accepted');
  }
  return [...new Set(raw)];
}
export async function inspect(root:string,rawPaths:string[]){
  const paths=routes(rawPaths);
  const {server,origin}=await serve(root);
  let browser:Awaited<ReturnType<typeof chromium.launch>>|undefined;
  try{
    browser=await chromium.launch({headless:true});
    const results=[];
    for(const viewport of [{name:'desktop',width:1280,height:800},{name:'mobile',width:390,height:844}]){
      const context=await browser.newContext({viewport:{width:viewport.width,height:viewport.height},serviceWorkers:'block'});
      await context.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
      // The fixture is trusted local build output, not an arbitrary hostile site.
      for(const path of paths){
        const page=await context.newPage();
        try{
          const response=await page.goto(new URL(path,origin).href,{waitUntil:'load',timeout:15000});
          if(!response?.ok()||new URL(page.url()).origin!==origin)throw Error('Page unavailable: '+path);
          const scan=await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa']).analyze();
          const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>window.innerWidth+1);
          results.push({path,viewport:viewport.name,overflow,violations:scan.violations.map(v=>({id:v.id,impact:v.impact,description:v.description,helpUrl:v.helpUrl,targets:v.nodes.map(n=>n.target)})),manualReview:scan.incomplete.map(v=>v.id)});
        }finally{await page.close();}
      }
      await context.close();
    }
    return {results,failed:results.some(r=>r.overflow||r.violations.length>0)};
  }finally{
    try{await browser?.close();}finally{await new Promise<void>(ok=>server.close(()=>ok()));}
  }
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  try{
    const [root,output,...paths]=process.argv.slice(2);
    if(!root||!output)throw Error('Usage: node inspector.ts <site-dir> <new-report.json> </path> ...');
    try{await access(output);throw Error('Report already exists');}catch(e){if((e as NodeJS.ErrnoException).code!=='ENOENT')throw e;}
    const report=await inspect(root,paths);
    await writeFile(output,JSON.stringify(report,null,2)+'\n',{flag:'wx'});
    console.log(report.failed?'Findings detected':'No automated findings');
    if(report.failed)process.exitCode=1;
  }catch(e){console.error(e instanceof Error?e.message:String(e));process.exitCode=2;}
}
