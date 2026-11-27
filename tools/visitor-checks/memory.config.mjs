import {defineConfig,devices} from '@playwright/test';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../../',import.meta.url)),dir=process.env.COMPASS_MEMORY_TEST_DIR;
if(!dir?.includes('compass-memory-'))throw Error('Use npm run test:memory');
export default defineConfig({testMatch:'memory.spec.mjs',workers:1,retries:0,timeout:40000,expect:{timeout:10000},
 outputDir:'memory-results',reporter:[['list'],['json',{outputFile:root+'/work/memory-pass/browser-results.json'}],['html',{outputFolder:'memory-report',open:'never'}]],
 use:{baseURL:'http://127.0.0.1:4199',channel:'chrome',serviceWorkers:'block',trace:'retain-on-failure',screenshot:'only-on-failure'},
 projects:[{name:'desktop',use:{viewport:{width:1280,height:900}}},{name:'phone',use:{...devices['iPhone 13'],browserName:'chromium',channel:'chrome'}}],
 webServer:{cwd:root,command:'node --import ./tools/visitor-checks/memory-provider.mjs node_modules/next/dist/bin/next start -H 127.0.0.1 -p 4199',url:'http://127.0.0.1:4199/embed',reuseExistingServer:false,
 env:{COMPASS_LOCAL_ONLY:'false',OPENAI_API_KEY:'synthetic-memory-test',OPENAI_CHAT_MODEL:'gpt-5.6-luna',COMPASS_AI_DAILY_BUDGET_USD:'10',COMPASS_QUOTA_DB:dir+'/quota.sqlite',COMPASS_CLIENT_IP_HEADER:'',RESEND_API_KEY:'',NEXT_TELEMETRY_DISABLED:'1'}}});
