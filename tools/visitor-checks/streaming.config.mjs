import {defineConfig,devices} from '@playwright/test';
import memory from './memory.config.mjs';
export default defineConfig({...memory,testMatch:'streaming.spec.mjs',outputDir:'streaming-results',
 use:{...memory.use,channel:undefined},
 reporter:[['list'],['html',{outputFolder:'streaming-report',open:'never'}]],
 projects:[{name:'chromium',use:{channel:'chrome',viewport:{width:1280,height:900}}},{name:'firefox',use:{browserName:'firefox',channel:undefined,viewport:{width:1280,height:900}}},{name:'phone',use:{...devices['iPhone 13'],browserName:'chromium',channel:'chrome'}}]
});
