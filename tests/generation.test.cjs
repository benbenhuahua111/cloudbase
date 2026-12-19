// Execute the compiled Page controllers and real service adapters, replacing only wx and time.
const { test, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { setImmediate: settle } = require('node:timers/promises');

function loadPage(name) {
  let definition;
  global.Page = spec => { definition = spec; };
  require('../dist/pages/' + name + '/index.js');
  delete global.Page;
  return () => ({
    ...definition,
    data: structuredClone(definition.data),
    setData(patch) { Object.assign(this.data, patch); }
  });
}

const create = loadPage('create');
const generated = loadPage('generated');
const url = 'https://images.example.invalid/render.png';
const ready = { success: true, status: 'SUCCEEDED', imageUrl: url, actualPrompt: 'night sky' };
const running = { success: true, status: 'RUNNING' };
const deferred = () => {
  let resolve;
  const promise = new Promise(done => { resolve = done; });
  return { promise, resolve };
};
const nativeTimers = { setTimeout, clearTimeout };
let timers, calls, replies, navigation, files, messages, id;

beforeEach(() => {
  timers = new Map();
  calls = []; navigation = []; files = []; messages = []; id = 0;
  replies = { createTask: { success: true, taskId: 'T1' }, queryTask: ready,
    regenerate: { success: true, taskId: 'T2' }, publish: { success: true, data: {} } };
  global.setTimeout = (fn, ms) => { timers.set(++id, { fn, ms }); return id; };
  global.clearTimeout = handle => timers.delete(handle);
  global.wx = {
    cloud: {
      callFunction: async ({ data }) => {
        calls.push(structuredClone(data));
        return { result: await replies[data.action] };
      }
    },
    getStorageSync: () => 'fixture',
    showLoading() {}, hideLoading() {}, switchTab() {},
    showToast: opts => messages.push(opts.title),
    showModal: async opts => {
      const answer = { confirm: opts.title === '发布作品', cancel: false };
      opts.success?.(answer);
      return answer;
    },
    navigateTo: opts => { navigation.push(opts.url); opts.success?.({}); },
    redirectTo: opts => { navigation.push(opts.url); opts.success?.({}); },
    downloadFile: opts => {
      queueMicrotask(() => opts.success?.({ statusCode: 200, tempFilePath: 'fixture.png' }));
      return { abort() {} }; // A DownloadTask is not a result promise.
    },
    saveImageToPhotosAlbum: async opts => { files.push(opts.filePath); }
  };
});
afterEach(() => {
  Object.assign(global, nativeTimers);
  delete global.wx;
});

const count = action => calls.filter(item => item.action === action).length;
const event = page => ({ currentTarget: { dataset: { task: page.data.taskId } } });
async function open(reply = ready, opts = { taskId: 'T1', prompt: 'sky' }) {
  replies.queryTask = reply;
  const page = generated();
  page.onLoad(opts);
  page.onShow?.();
  await settle();
  return page;
}
async function tick() {
  assert.equal(timers.size, 1, 'exactly one pending query timer');
  const [[key, timer]] = timers;
  assert.equal(timer.ms, 3000);
  timers.delete(key);
  timer.fn();
  await settle();
}

test('C01 empty or oversized prompts never reach the cloud', async () => {
  const page = create();
  for (const promptText of [' \n ', 'a'.repeat(801)]) {
    page.setData({ promptText });
    await page.generateImage();
  }
  assert.equal(count('createTask'), 0);
  assert.equal(page.data.isGenerating, false);
});

test('C02 signed-out users cannot submit a task', async () => {
  wx.getStorageSync = () => '';
  const page = create();
  page.setData({ promptText: 'sky' });
  await page.generateImage();
  assert.equal(calls.length, 0);
});

test('C03 double submit sends one request; original prompt and portrait size reach publish', async () => {
  const page = create();
  const prompt = '花 & 海 + 50% #🌙';
  const wait = deferred();
  replies.createTask = wait.promise;
  page.setData({ promptText: prompt, selectedSize: '768*1024', negativePrompt: ' text ' });
  const first = page.generateImage();
  const second = page.generateImage();
  page.setData({ promptText: 'new draft', selectedSize: '1024*1024' });
  wait.resolve({ success: true, taskId: 'T1' });
  await Promise.all([first, second]);
  assert.equal(count('createTask'), 1);
  assert.equal(calls[0].negativePrompt, 'text');
  assert.equal(navigation.length, 1);
  const opts = Object.fromEntries(navigation[0].split('?')[1].split('&').map(x => x.split('=')));
  const result = await open(ready, opts);
  result.imageLoaded?.(event(result));
  await result.handlePublish();
  await settle();
  const published = calls.find(x => x.action === 'publish');
  assert.equal(published.promptText, prompt);
  assert.equal(published.size, '768*1024');
  assert.equal(published.actualPrompt, 'night sky');
  assert.equal(count('queryTask'), 1);
  assert.equal(page.data.promptText, 'new draft');
});

test('C04 failed navigation retries the existing task without submitting again', async () => {
  const page = create();
  page.setData({ promptText: 'sky' });
  const navigate = wx.navigateTo;
  wx.navigateTo = opts => opts.fail?.();
  await page.generateImage();
  wx.navigateTo = navigate;
  await page.generateImage();
  assert.equal(navigation.length, 1);
  assert.equal(count('createTask'), 1);
  assert.equal(count('queryTask'), 0);
  assert.match(navigation[0], /taskId=T1/);
});

test('C05 missing task id never displays a placeholder as generated content', async () => {
  const page = await open(ready, { prompt: 'sky' });
  assert.equal(page.data.generatedImage, '');
  assert.equal(page.data.isLoading, false);
  assert.equal(calls.length, 0);
});

test('C06 invalid submit response does not navigate', async () => {
  replies.createTask = { success: true };
  const page = create();
  page.setData({ promptText: 'sky' });
  await page.generateImage();
  assert.equal(navigation.length, 0);
  assert.equal(count('queryTask'), 0);
  assert.equal(page.data.isGenerating, false);
});

test('C07 pending then running then success leaves no active timer', async () => {
  const page = await open({ success: true, status: 'PENDING' });
  replies.queryTask = running;
  await tick();
  replies.queryTask = ready;
  await tick();
  assert.equal(count('queryTask'), 3);
  assert.equal(page.data.generatedImage, url);
  assert.equal(page.data.isLoading, false);
  assert.equal(timers.size, 0);
});

for (const [code, status] of [['C08', 'CANCELED'], ['C09', 'FAILED']]) {
  test(code + ' ' + status + ' is terminal and cannot save or publish', async () => {
    const page = await open({ success: true, status });
    assert.equal(timers.size, 0);
    assert.equal(page.data.isLoading, false);
    assert.equal(page.data.taskStatus, status);
    await page.handlePublish();
    await page.saveImage();
    assert.equal(count('publish'), 0);
    assert.equal(files.length, 0);
  });
}

test('C10 missing or malformed result URLs stop polling without a false success', async () => {
  for (const imageUrl of [undefined, '  ', 'not-an-image', 'https://']) {
    const page = await open({ ...ready, imageUrl });
    assert.equal(timers.size, 0);
    assert.equal(page.data.generatedImage, '');
    assert.equal(page.data.canResume, true);
    assert.notEqual(page.data.taskStatus, 'SUCCEEDED');
  }
});

test('C11 a query interruption can be retried, without regenerating', async () => {
  const page = await open({ success: false });
  assert.equal(timers.size, 0);
  assert.ok(page.data.statusMessage);
  replies.queryTask = ready;
  page.refreshTask();
  page.refreshTask();
  await settle();
  assert.equal(count('queryTask'), 2);
  assert.ok(calls.every(x => x.action === 'queryTask' && x.taskId === 'T1'));
  assert.equal(page.data.generatedImage, url);
});

test('C12 repeating refresh while waiting cannot start a second query loop', async () => {
  const page = await open(running);
  page.refreshTask();
  page.refreshTask();
  await settle();
  assert.equal(timers.size, 1);
  assert.equal(count('queryTask'), 1);
  page.onUnload();
  assert.equal(timers.size, 0);
});

test('C13 auto polling stops at 30 queries and resumes the same task on request', async () => {
  const page = await open(running);
  for (let i = 1; i < 30; ++i) await tick();
  assert.equal(count('queryTask'), 30);
  assert.equal(timers.size, 0);
  assert.equal(page.data.isLoading, false);
  replies.queryTask = ready;
  page.refreshTask();
  await settle();
  assert.equal(page.data.generatedImage, url);
  assert.equal(count('queryTask'), 31);
  assert.equal(count('createTask') + count('regenerate'), 0);
});

test('C14 unloading discards an outstanding response without scheduling another query', async () => {
  const wait = deferred();
  const page = await open(wait.promise);
  page.onUnload();
  const snapshot = structuredClone(page.data);
  wait.resolve(running);
  await settle();
  assert.equal(timers.size, 0);
  assert.deepEqual(page.data, snapshot);
});

test('C15 hide cancels the timer and show resumes once', async () => {
  const page = await open(running);
  page.onHide?.();
  assert.equal(timers.size, 0);
  page.onShow?.();
  page.onShow?.();
  await settle();
  assert.equal(count('queryTask'), 2);
  assert.equal(timers.size, 1);
});

test('C16 pause plus resume waits for the previous response and ignores it', async () => {
  const wait = deferred();
  const page = await open(wait.promise);
  page.pauseTask();
  page.refreshTask();
  page.refreshTask();
  assert.equal(count('queryTask'), 1);
  replies.queryTask = ready;
  wait.resolve({ success: true, status: 'CANCELED' });
  await settle();
  assert.equal(count('queryTask'), 2);
  assert.equal(page.data.generatedImage, url);
  assert.equal(timers.size, 0);
});

test('C17 user pause survives background and foreground', async () => {
  const page = await open(running);
  page.pauseTask();
  page.onHide();
  page.onShow();
  await settle();
  assert.equal(timers.size, 0);
  assert.equal(count('queryTask'), 1);
  assert.equal(page.data.canResume, true);
});

test('C18 a different task or unknown status must not be published', async () => {
  for (const reply of [{ ...ready, taskId: 'another-id' }, { success: true, status: 'UNKNOWN' }]) {
    const page = await open(reply);
    await page.handlePublish();
    await settle();
    assert.equal(count('publish'), 0);
    assert.equal(timers.size, 0);
    assert.ok(page.data.canResume);
  }
});

test('C19 failed image loading blocks publication; a retry uses the same task', async () => {
  const page = await open();
  await page.handlePublish();
  await settle();
  assert.equal(count('publish'), 0);
  page.imageFailed(event(page));
  assert.equal(page.data.generatedImage, '');
  page.refreshTask();
  await settle();
  page.imageLoaded(event(page));
  await Promise.all([page.handlePublish(), page.handlePublish()]);
  assert.equal(count('publish'), 1);
  assert.equal(count('queryTask'), 2);
});

test('C20 saving uses the path from the asynchronous download callback', async () => {
  const page = await open();
  page.imageLoaded?.(event(page));
  await page.saveImage();
  await settle();
  assert.deepEqual(files, ['fixture.png']);
});

test('C21 a failed HTTP download must not reach the photo album', async () => {
  wx.downloadFile = opts => {
    queueMicrotask(() => opts.success?.({ statusCode: 404, tempFilePath: 'bad.png' }));
    return {};
  };
  const page = await open();
  page.imageLoaded?.(event(page));
  await page.saveImage();
  await settle();
  assert.equal(files.length, 0);
  assert.ok(messages.some(text => text.includes('保存失败')));
});

test('C22 explicit regeneration keeps the description and size, ignores old image events', async () => {
  const page = await open(ready, { taskId: 'T1', prompt: 'blue', size: '1440*1024' });
  const oldImageEvent = event(page);
  await Promise.all([page.handleRegenerate(), page.handleRegenerate()]);
  await settle();
  assert.equal(count('regenerate'), 1);
  page.imageLoaded(oldImageEvent);
  assert.equal(page.data.imageReady, false);
  page.imageLoaded(event(page));
  await page.handlePublish();
  const published = calls.find(x => x.action === 'publish');
  assert.equal(published.taskId, 'T2');
  assert.equal(published.size, '1440*1024');
  assert.equal(published.promptText, 'blue');
});

test('C23 leaving the creation page during submit must not navigate later', async () => {
  const wait = deferred();
  replies.createTask = wait.promise;
  const page = create();
  page.setData({ promptText: 'blue' });
  const first = page.generateImage();
  page.onUnload?.();
  wait.resolve({ success: true, taskId: 'T1' });
  await first;
  assert.deepEqual(navigation, []);
});

test('C24 canceling publication leaves the image available and writes nothing', async () => {
  const page = await open();
  page.imageLoaded?.(event(page));
  wx.showModal = async () => ({ confirm: false, cancel: true });
  await page.handlePublish();
  assert.equal(count('publish'), 0);
  assert.equal(page.data.isPublishing, false);
  assert.equal(page.data.generatedImage, url);
});

test('C25 all routed pages register the TDesign tags they use and bind existing handlers', () => {
  const root = path.join(__dirname, '../miniprogram');
  const app = JSON.parse(fs.readFileSync(path.join(root, 'app.json'), 'utf8'));
  const definitions = { 'pages/create/index': create(), 'pages/generated/index': generated() };
  for (const route of app.pages) {
    const file = path.join(root, route);
    const markup = fs.readFileSync(file + '.wxml', 'utf8');
    const components = JSON.parse(fs.readFileSync(file + '.json', 'utf8')).usingComponents;
    for (const [, tag] of markup.matchAll(/<(t-[\w-]+)\b/g)) {
      const entry = components[tag] || app.usingComponents[tag];
      assert.ok(entry, route + ': ' + tag);
      assert.ok(fs.existsSync(path.join(root, 'miniprogram_npm', entry + '.json')), entry);
    }
    if (definitions[route]) {
      for (const [, handler] of markup.matchAll(/bind:[\w-]+="(\w+)"/g)) {
        assert.equal(typeof definitions[route][handler], 'function', route + ': ' + handler);
      }
    }
  }
});
