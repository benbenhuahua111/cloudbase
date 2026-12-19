// Exercise the actual client and both function entry points with local, in-memory adapters.
const { test, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { setImmediate: settle } = require('node:timers/promises');

function makePage(name) {
  let spec;
  global.Page = definition => { spec = definition; };
  require('../dist/pages/' + name + '/index.js');
  delete global.Page;
  return () => ({ ...spec, data: structuredClone(spec.data),
    setData(changes) { Object.assign(this.data, changes); } });
}
const create = makePage('create');
const generated = makePage('generated');
const prompt = '云层 50% & 山间小路 #1';
const negative = '不要文字';
const size = '768*1024';
const url = 'https://image.example.invalid/fixture.png';
const finished = { task_status: 'SUCCEEDED', results: [
  { url, orig_prompt: prompt, actual_prompt: '山间小路与薄云' }
] };

function loadFunction(name, adapters) {
  const filename = path.resolve(__dirname, '../cloudfunctions', name, 'index.js');
  const target = {};
  const quiet = () => {};
  vm.runInNewContext(fs.readFileSync(filename, 'utf8'), {
    exports: target,
    process: { env: { DASHSCOPE_API_KEY: 'local-test-only' } },
    console: { log: quiet, warn: quiet, error: quiet },
    require(id) {
      if (!Object.hasOwn(adapters, id)) throw Error('Unexpected dependency ' + id);
      return adapters[id];
    }
  }, { filename, timeout: 3000 });
  return target.main;
}

function setup(responses, { confirm = true, downloadOK = true } = {}) {
  const store = { imageTasks: [], images: [], users: [] };
  const posted = [], queries = [], modals = [], downloads = [], uploads = [];
  const db = {
    command: { inc: n => n }, serverDate: () => 'local-time',
    collection(table) {
      const rows = store[table];
      assert.ok(rows);
      return {
        async add({ data }) {
          const _id = table + '-' + (rows.length + 1);
          rows.push({ ...structuredClone(data), _id });
          return { _id };
        },
        where(predicate) {
          const matches = rows.filter(row => Object.entries(predicate).every(([k, v]) => row[k] === v));
          return {
            get: async () => ({ data: structuredClone(matches) }),
            async update({ data }) { matches.forEach(row => Object.assign(row, structuredClone(data))); }
          };
        }
      };
    }
  };
  const sdk = {
    init() {}, database: () => db, getWXContext: () => ({ OPENID: 'fixture' }),
    async uploadFile({ fileContent }) {
      uploads.push(fileContent);
      return { fileID: 'local-image-id' };
    }
  };
  const axios = {
    async post(_endpoint, request) {
      posted.push(structuredClone(request));
      return { data: { output: { task_id: 'T' + posted.length, task_status: 'PENDING' } } };
    },
    async get(endpoint) {
      queries.push(endpoint.split('/').pop());
      const output = responses.shift();
      if (!output) throw Error('simulated query interruption');
      return { data: { output } };
    }
  };
  async function fetch(input) {
    downloads.push(input);
    return { ok: downloadOK, status: downloadOK ? 200 : 503,
      buffer: async () => Buffer.from('local-image-fixture') };
  }
  const handlers = {
    text2image: loadFunction('text2image', { 'wx-server-sdk': sdk, axios }),
    publishWork: loadFunction('publishWork', { 'wx-server-sdk': sdk, 'node-fetch': fetch })
  };
  let route;
  global.wx = {
    cloud: {
      async callFunction({ name, data }) {
        return { result: structuredClone(await handlers[name](structuredClone(data), {})) };
      }
    },
    getStorageSync: () => 'fixture',
    navigateTo(opts) { route = opts.url; opts.success?.({}); },
    showModal(opts) {
      modals.push({ title: opts.title, content: opts.content });
      const yes = opts.title === '发布作品' && confirm;
      const answer = { confirm: yes, cancel: !yes };
      opts.success?.(answer);
      return Promise.resolve(answer);
    },
    showLoading() {}, hideLoading() {}, showToast() {}, switchTab() {}
  };

  async function open() {
    const creator = create();
    creator.onLoad(); creator.onShow();
    creator.setData({ promptText: prompt, selectedSize: size, negativePrompt: negative });
    const submitted = creator.generateImage();
    creator.setData({ promptText: '修改后的文字', selectedSize: '1024*1024' });
    await submitted;
    assert.ok(route?.startsWith('/pages/generated/index?'));
    const opts = Object.fromEntries(route.split('?')[1].split('&').map(pair => pair.split('=')));
    const page = generated();
    page.onLoad(opts); page.onShow();
    await settle();
    return page;
  }

  return { open, store, posted, queries, modals, downloads, uploads };
}

function loaded(page) {
  assert.equal(page.data.generatedImage, url);
  page.imageLoaded({ currentTarget: { dataset: { task: page.data.taskId } } });
}
afterEach(() => { delete global.wx; });

test('F01 resume reaches the original task and confirmation states what becomes public', async () => {
  const f = setup([null, finished]);
  const page = await f.open();
  assert.equal(page.data.canResume, true);
  page.refreshTask();
  await settle();
  loaded(page);
  await page.handlePublish();
  assert.equal(f.posted.length, 1);
  assert.deepEqual(f.queries, ['T1', 'T1']);
  assert.equal(f.store.imageTasks[0].status, 'SUCCEEDED');
  assert.match(f.modals[0].content, /公开/);
  assert.match(f.modals[0].content, /提示词/);
  assert.deepEqual(f.downloads, [url]);
  assert.equal(f.uploads.length, 1);
  assert.equal(f.store.images.length, 1);
  const row = f.store.images[0];
  assert.equal(row.taskId, 'T1');
  assert.equal(row.promptText, prompt);
  assert.equal(row.actualPrompt, finished.results[0].actual_prompt);
  assert.equal(row.size, size);
  assert.equal(row.isPublic, true);
});

test('F02 explicit regeneration uses the stored prompt, negative prompt and size', async () => {
  const f = setup([{ task_status: 'CANCELED' }, finished]);
  const page = await f.open();
  assert.equal(page.data.taskStatus, 'CANCELED');
  await page.handleRegenerate();
  await settle();
  loaded(page);
  assert.equal(page.data.taskId, 'T2');
  assert.deepEqual(f.queries, ['T1', 'T2']);
  assert.equal(f.posted.length, 2);
  for (const request of f.posted) {
    assert.equal(request.input.prompt, prompt);
    assert.equal(request.input.negative_prompt, negative);
    assert.equal(request.parameters.size, size);
  }
  assert.equal(f.store.images.length, 0);
});

test('F03 missing result and a canceled confirmation never reach storage', async () => {
  const f = setup([{ task_status: 'SUCCEEDED', results: [] }, finished], { confirm: false });
  const page = await f.open();
  assert.equal(page.data.taskStatus, 'MISSING_IMAGE');
  await page.handlePublish();
  assert.equal(f.modals.length, 0);
  page.refreshTask();
  await settle();
  loaded(page);
  await page.handlePublish();
  assert.equal(f.modals.length, 1);
  assert.equal(f.posted.length, 1);
  assert.equal(f.downloads.length + f.uploads.length + f.store.images.length, 0);
  assert.equal(page.data.imageReady, true);
});

test('F04 download failure during publication leaves no image record', async () => {
  const f = setup([finished], { downloadOK: false });
  const page = await f.open();
  loaded(page);
  await page.handlePublish();
  assert.deepEqual(f.downloads, [url]);
  assert.equal(f.uploads.length + f.store.images.length, 0);
  assert.equal(page.data.isPublishing, false);
  assert.equal(page.data.imageReady, true);
  assert.equal(f.modals.some(m => m.title === '发布成功'), false);
});
