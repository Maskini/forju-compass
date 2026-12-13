import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import ts from 'typescript';
import * as requestBody from '../lib/server/request-body.mjs';
const require = createRequire(import.meta.url);
function load(file, overrides = {}) {
  const code = ts.transpileModule(readFileSync(new URL(file, import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const exports = {};
  new Function('require', 'exports', code)(id => id === 'server-only' ? {} : (overrides[id] ?? require(id)), exports);
  return exports;
}
const diagnostics=load("../lib/server/mail-diagnostics.ts");
const validation = load('../lib/feedback-validation.ts');
const email = load('../lib/server/feedback-email.ts', { '../feedback-validation': validation, './mail-diagnostics': diagnostics });
const { createFeedbackHandler } = load('../lib/server/feedback-handler.ts', { '../feedback-validation': validation, './feedback-email': email, './request-body.mjs': requestBody });
const { createFeedbackLimiter } = load('../lib/server/feedback-rate-limit.ts');
const report = { type: 'technical_problem', description: 'The search button does not respond.', timestamp: '2026-09-20T12:00:00.000Z', language: 'en' };
const request = (body = report, headers = {}) => new Request('http://localhost/api/feedback', { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body) });
function handler(send = async () => 'message-id', limit = () => ({ allowed: true, retryAfter: 0 })) { return createFeedbackHandler({ send, limit }); }

test('feedback validates required fields, bounds, metadata and optional email', () => {
  for (const patch of [{ type: '' }, { type: 'invalid' }, { description: '' }, { description: 'short' }, { description: 'a'.repeat(1001) }, { email: 'bad' }, { email: 'ok@example.com\r\nBcc: another@example.com' }, { timestamp: 'yesterday' }, { viewportWidth: -1 }, { pageUrl: 'javascript:alert(1)' }, { pageUrl: 'https://user:password@example.com' }, { conversation: ['private'] }, { pageTitle: 'x\r\nheader' }]) {
    assert.equal(validation.feedbackSchema.safeParse({ ...report, ...patch }).success, false, JSON.stringify(patch));
  }
  for (const email of [undefined, '', 'user@example.com']) assert.equal(validation.feedbackSchema.safeParse({ ...report, email }).success, true);
  assert.equal(validation.feedbackSchema.parse({ ...report, description: '  valid description  ' }).description, 'valid description');
});

test('API sends only validated reports, stable idempotency keys and safe success', async () => {
  const calls = [];
  const post = handler(async (...args) => { calls.push(args); return 'id'; });
  const headers = { 'idempotency-key': 'd5620233-c52d-4a39-a9f2-72f7724d99e5' };
  assert.deepEqual(await (await post(request(report, headers))).json(), { success: true });
  await post(request(report, headers));
  assert.equal(calls[0][1], calls[1][1]);
  await post(request({ ...report, description: 'A different report description.' }, headers));
  assert.notEqual(calls[0][1], calls[2][1]);
  assert.deepEqual(calls[0][0], report);
});

test('API rejects malformed, oversized, cross-site and wrong-content requests before sending', async () => {
  let calls = 0;
  const post = handler(async () => { calls++; return 'id'; });
  for (const [req, status] of [[request({...report,to:'other@example.test'}),400], [request('{'), 400], [request({ ...report, description: '' }), 400], [request('x'.repeat(65537)), 413], [request(report, { origin: 'https://attacker.example' }), 403], [request(report, { 'sec-fetch-site': 'cross-site' }), 403], [request(report, { 'content-type': 'text/plain' }), 415], [request(report, { 'idempotency-key': 'bad' }), 400]]) assert.equal((await post(req)).status, status);
  assert.equal(calls, 0);
});

test('honeypot is ignored and rate limit returns Retry-After without sending', async () => {
  let calls = 0;
  const post = handler(async () => { calls++; return 'id'; }, () => ({ allowed: false, retryAfter: 600 }));
  assert.deepEqual(await (await post(request({ ...report, honeypot: 'bot' }))).json(), { success: true });
  const result = await post(request());
  assert.equal(result.status, 429); assert.equal(result.headers.get('retry-after'), '600'); assert.equal(calls, 0);
});

test('missing configuration and provider failures never claim success or leak details', async () => {
  for (const [error, status] of [[new email.FeedbackConfigurationError('secret-config'), 503], [new Error('provider-secret'), 502], [new TypeError('network-secret'), 502], [new email.FeedbackDeliveryError('provider_timeout'), 502]]) {
    const result = await handler(async () => { throw error; })(request());
    assert.equal(result.status, status);
    const text = await result.text(); assert.doesNotMatch(text, /secret|success|provider_timeout/);
  }
});

test('rate limiter allows five attempts and expires after ten minutes', () => {
  const limit = createFeedbackLimiter();
  for (let i = 0; i < 5; i++) assert.equal(limit('client', 1000).allowed, true);
  assert.equal(limit('client', 1001).allowed, false);
  assert.equal(limit('another', 1001).allowed, true);
  assert.equal(limit('client', 601000).allowed, true);
});

test('email escapes markup, strips URL secrets and leaves nonexistent IDs out', () => {
  const result = email.feedbackEmail({ ...report, description: '<img src=x onerror="alert(1)"> & text', pageUrl: 'https://example.com/path?token=private#secret' });
  assert.match(result.html, /&lt;img/); assert.doesNotMatch(result.html, /<img/);
  assert.match(result.text, /<img/); assert.doesNotMatch(result.text, /token=|#secret|Conversation ID|Session ID/);
  assert.equal(result.subject, '[ForJu Compass] Technisches Problem');
});

test('configuration requires the fixed server receiver and a valid sender', () => {
  for (const env of [{}, { RESEND_API_KEY: 'test' }, { RESEND_API_KEY: 'test', FEEDBACK_FROM_EMAIL: 'feedback@example.com', REPORT_TO_EMAIL: 'wrong@example.com' }]) assert.throws(() => email.feedbackEmailConfig(env), email.FeedbackConfigurationError);
});

test('server recipient requires an explicit matching approval and a valid address', () => {
  const valid = {RESEND_API_KEY:'fake', FEEDBACK_FROM_EMAIL:'forms@example.test', REPORT_TO_EMAIL:'team@example.test'};
  for (const patch of [{}, {FORJU_APPROVED_EMAIL:'wrong@example.test'}, {REPORT_TO_EMAIL:'invalid', FORJU_APPROVED_EMAIL:'invalid'}]) {
    assert.throws(() => email.feedbackEmailConfig({...valid,...patch}), email.FeedbackConfigurationError);
  }
  assert.equal(email.feedbackEmailConfig({...valid, FORJU_APPROVED_EMAIL:valid.REPORT_TO_EMAIL}).to, valid.REPORT_TO_EMAIL);
});

test('production feedback uses a domain sender and ForJu receiver independently of account login', () => {
  const env = {NODE_ENV:'production',FORJU_APPROVED_EMAIL:'team@example.test',RESEND_API_KEY:'fake',FEEDBACK_FROM_EMAIL:'compass@example.org',REPORT_TO_EMAIL:'team@example.test'};
  assert.deepEqual(email.feedbackEmailConfig(env),{key:'fake',from:'compass@example.org',to:'team@example.test'});
  for (const patch of [{REPORT_TO_EMAIL:'other@example.org'},{FEEDBACK_FROM_EMAIL:'onboarding@resend.dev'},{FEEDBACK_FROM_EMAIL:'other@resend.dev'}]) assert.throws(()=>email.feedbackEmailConfig({...env,...patch}),email.FeedbackConfigurationError);
});

test('SDK receives server sender/receiver, optional Reply-To and idempotency; rejection is surfaced', async () => {
  const names = ['RESEND_API_KEY', 'FEEDBACK_FROM_EMAIL', 'REPORT_TO_EMAIL', 'FEEDBACK_TO_EMAIL', 'FORJU_APPROVED_EMAIL'];
  const original = Object.fromEntries(names.map(name => [name, process.env[name]]));
  Object.assign(process.env, { FEEDBACK_TO_EMAIL: 'projects@example.test', FORJU_APPROVED_EMAIL: 'team@example.test', RESEND_API_KEY: 'test-key', FEEDBACK_FROM_EMAIL: 'feedback@example.com', REPORT_TO_EMAIL: 'team@example.test' });
  const calls = []; let failure = false;
  class Resend { emails = { send: async (...args) => { calls.push(args); return failure ? { error: { message: 'secret' } } : { data: { id: 'id' } }; } }; }
  const emailModule = load('../lib/server/feedback-email.ts', { resend: { Resend }, '../feedback-validation': validation, './mail-diagnostics': diagnostics });
  try {
    assert.equal(await emailModule.sendFeedbackEmail({ ...report, email: 'reply@example.com' }, 'stable'), 'id');
    assert.equal(calls[0][0].from, 'feedback@example.com'); assert.deepEqual(calls[0][0].to, ['team@example.test']);
    assert.equal(calls[0][0].replyTo, 'reply@example.com'); assert.equal(calls[0][1].idempotencyKey, 'stable');
    await emailModule.sendFeedbackEmail(report, 'next'); assert.equal('replyTo' in calls[1][0], false);
    failure = true; await assert.rejects(emailModule.sendFeedbackEmail(report, 'failed'), emailModule.FeedbackDeliveryError);
  } finally { for (const name of names) if (original[name] === undefined) delete process.env[name]; else process.env[name] = original[name]; }
});

test('both environments can use the explicitly selected provider account inbox', () => {
  for (const NODE_ENV of ['development','production']) {
    const env = { NODE_ENV, RESEND_ACCOUNT_EMAIL:'owner@example.test', FORJU_APPROVED_EMAIL:'owner@example.test', RESEND_API_KEY:'test-key', FEEDBACK_FROM_EMAIL:'onboarding@resend.dev', REPORT_TO_EMAIL:'owner@example.test' };
    assert.equal(email.feedbackEmailConfig(env).to,'owner@example.test');
    assert.equal(email.feedbackEmailConfig({...env,FEEDBACK_FROM_EMAIL:'team@example.org'}).to,'owner@example.test');
    for (const patch of [{RESEND_ACCOUNT_EMAIL:undefined},{RESEND_ACCOUNT_EMAIL:'other@example.test'},{FORJU_APPROVED_EMAIL:'other@example.test'},{REPORT_TO_EMAIL:'team@example.test'},{REPORT_TO_EMAIL:'other@example.org'},{REPORT_TO_EMAIL:''},{FEEDBACK_FROM_EMAIL:'other@resend.dev'}]) assert.throws(()=>email.feedbackEmailConfig({...env,...patch}),email.FeedbackConfigurationError);
  }
});

test('obsolete flags cannot override the configured recipient or enable a sandbox ForJu send', () => {
  const env = { NODE_ENV:'production', FORJU_APPROVED_EMAIL:'team@example.test',FEEDBACK_DEMO_MODE:'true', FEEDBACK_LOCAL_TEST:'true', RESEND_API_KEY:'test-key', FEEDBACK_FROM_EMAIL:'onboarding@resend.dev', REPORT_TO_EMAIL:'team@example.test' };
  assert.throws(()=>email.feedbackEmailConfig(env),email.FeedbackConfigurationError);
  assert.throws(()=>email.feedbackEmailConfig({...env,REPORT_TO_EMAIL:undefined}),email.FeedbackConfigurationError);
});

test('embedded reports allow one selected exchange on the public origin',async()=>{
  const delivered=[];
  const post=handler(async r=>{delivered.push(r);return "provider-id"});
  const exchange={question:"What is ForJu?",answer:"Answer <example>"};
  const res=await post(request({...report,exchange},{origin:"https://forju-compass.onrender.com","sec-fetch-site":"cross-site"}));
  assert.equal(res.status,200);
  assert.match(email.feedbackEmail(delivered[0]).html,/Answer &lt;example&gt;/);
  assert.equal((await post(request({...report,exchange:{...exchange,history:[]}}))).status,400);
  assert.equal((await post(request({...report,exchange:[exchange]}))).status,400);
});
