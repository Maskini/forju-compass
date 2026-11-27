import {mkdtempSync,mkdirSync,rmSync,copyFileSync,existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createRequire} from 'node:module';
import {spawnSync} from 'node:child_process';
const directory=mkdtempSync(join(tmpdir(),'compass-memory-'));
try{
 const cli=createRequire(import.meta.url).resolve('@playwright/test/cli');
 const run=spawnSync(process.execPath,[cli,'test','--config', process.env.COMPASS_STREAMING_CHECK==='true'?'streaming.config.mjs':'memory.config.mjs',...process.argv.slice(2)],{cwd:new URL('.',import.meta.url),stdio:'inherit',env:{...process.env,COMPASS_MEMORY_TEST_DIR:directory}});
 if(run.error)throw run.error;process.exitCode=run.status??1;
 mkdirSync(new URL('../../work/memory-pass/',import.meta.url),{recursive:true});
 if(existsSync(directory+'/boundary.jsonl'))copyFileSync(directory+'/boundary.jsonl',new URL('../../work/memory-pass/model-boundary.jsonl',import.meta.url));
}finally{rmSync(directory,{recursive:true,force:true})}
