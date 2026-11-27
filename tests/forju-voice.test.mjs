import {test} from 'node:test';
import assert from 'node:assert/strict';
import {forjuVoice} from '../lib/forju-voice.ts';
import {assistantRequest,parseAssistantAnswer} from '../lib/assistant.ts';
test('organisation voice is first person, with identity and receipt boundaries',()=>{
 assert.equal(forjuVoice('ForJu bietet Hilfe. Frag bei ForJu an.',false),'Wir bieten Hilfe. Frag bei uns an.');
 assert.equal(forjuVoice('ForJu offers support. Contact ForJu Compass.',true),'We offer support. Contact ForJu Compass.');
 assert.equal(forjuVoice('Mit ForJu United arbeiten.',false),'Mit ForJu United arbeiten.');
 assert.match(assistantRequest({message:'Hi',history:[]},'de',[]).instructions,/digital assistant, not a human employee/);
 for(const text of ['Wir haben dein Projekt angenommen.','We have received your project.'])assert.equal(parseAssistantAnswer(JSON.stringify({language:'de',topic:null,paragraphs:[{kind:'conversation',evidence:[],text}],readMore:[]}),[]),null);
});
