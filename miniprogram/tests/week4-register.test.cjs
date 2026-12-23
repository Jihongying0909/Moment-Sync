const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { createAuthService } = require('../services/auth');

function createStorageMock(initial = {}) {
  const store = new Map(Object.entries(initial));
  return {
    getStorageSync: (k) => (store.has(k) ? store.get(k) : ''),
    setStorageSync: (k, v) => store.set(k, v),
    removeStorageSync: (k) => store.delete(k)
  };
}

function loadPageDefinition(relPath) {
  let captured = null;
  const prevPage = global.Page;
  global.Page = (def) => { captured = def; };
  try {
    const resolved = require.resolve(relPath);
    delete require.cache[resolved];
    require(resolved);
  } finally {
    global.Page = prevPage;
  }
  return captured;
}

function mountPage(def) {
  const instance = {
    data: JSON.parse(JSON.stringify(def.data || {})),
    setData(patch) {
      Object.assign(this.data, patch);
    }
  };
  for (const [key, value] of Object.entries(def)) {
    if (key !== 'data' && typeof value === 'function') {
      instance[key] = value.bind(instance);
    }
  }
  return instance;
}

test('auth.registerAccount validates fields against backend password/length rules and persists session', async () => {
  const auth = createAuthService({ storage: createStorageMock() });
  const requests = [];
  const http = {
    async request(opts) {
      requests.push(opts);
      return {
        token: 'jwt-register-token',
        user: {
          id: '9007199254740999',
          username: opts.data.username,
          nickname: opts.data.nickname,
          role: 'USER'
        }
      };
    }
  };

  await assert.rejects(
    () => auth.registerAccount(http, { username: ' ', nickname: '小豪', password: 'password123' }),
    (err) => err.code === 40001
  );
  await assert.rejects(
    () => auth.registerAccount(http, { username: 'lzh', nickname: '', password: 'password123' }),
    (err) => err.code === 40001
  );
  await assert.rejects(
    () => auth.registerAccount(http, { username: 'lzh', nickname: '小豪', password: 'short77' }),
    (err) => err.message.includes('8 个字符')
  );
  await assert.rejects(
    () => auth.registerAccount(http, { username: 'lzh', nickname: '小豪', password: '密'.repeat(25) }),
    (err) => err.message.includes('72')
  );
  assert.equal(requests.length, 0);

  const session = await auth.registerAccount(http, {
    username: ' lzh_2026 ',
    nickname: ' 廖同学 ',
    password: 'password123'
  });

  assert.equal(requests.length, 1);
  assert.deepEqual(requests[0], {
    path: '/auth/register',
    method: 'POST',
    data: {
      username: 'lzh_2026',
      password: 'password123',
      nickname: '廖同学'
    },
    authRequired: false
  });
  assert.equal(session.token, 'jwt-register-token');
  assert.equal(session.user.id, '9007199254740999');
  assert.equal(session.user.nickname, '廖同学');
  assert.equal(auth.isAuthenticated(), true);
});

test('auth.registerAccount surfaces 409 duplicate username errors without mutating session', async () => {
  const auth = createAuthService({ storage: createStorageMock() });
  const http = {
    async request() {
      const err = new Error('用户名已存在');
      err.code = 40901;
      err.statusCode = 409;
      throw err;
    }
  };

  await assert.rejects(
    () => auth.registerAccount(http, { username: 'student_a', nickname: '小光', password: 'password123' }),
    (err) => err.code === 40901 && err.message === '用户名已存在'
  );
  assert.equal(auth.isAuthenticated(), false);
});

test('login page switches to register mode, validates confirmPassword, submits register and redirects', async () => {
  const appModule = require('../app');
  const prevGetServices = appModule.getServices;
  const prevWx = global.wx;

  const registerCalls = [];
  const redirectCalls = [];
  const toasts = [];
  const titles = [];

  global.wx = {
    showToast(opts) { toasts.push(opts); },
    setNavigationBarTitle(opts) { titles.push(opts.title); }
  };

  appModule.getServices = () => ({
    auth: {
      async registerAccount(_http, form) {
        registerCalls.push(form);
        return { token: 'reg-jwt', user: { id: '100', username: form.username, nickname: form.nickname } };
      },
      async loginWithPassword() {
        throw new Error('should not call loginWithPassword in register mode');
      },
      consumePostLoginRedirect(fallback) {
        return fallback;
      }
    },
    http: {},
    router: {
      ROUTES: { HOME: '/modules/post/pages/home/index' },
      redirectAfterLogin(target) {
        redirectCalls.push(target);
        return Promise.resolve();
      }
    }
  });

  try {
    const def = loadPageDefinition('../pages/login/index.js');
    const page = mountPage(def);

    assert.equal(page.data.mode, 'login');
    page.onUsernameInput({ detail: { value: 'LZH' } });
    page.onPasswordInput({ detail: { value: 'oldpass' } });

    // 切换注册模式时保留已填账号并清空密码与错误
    page.onSwitchMode({ currentTarget: { dataset: { mode: 'register' } } });
    assert.equal(page.data.mode, 'register');
    assert.equal(page.data.username, 'LZH');
    assert.equal(page.data.password, '');
    assert.equal(titles[titles.length - 1], '注册拾光账号');

    // 确认密码不一致应拦截提交
    page.onNicknameInput({ detail: { value: '子豪' } });
    page.onPasswordInput({ detail: { value: 'moment2026' } });
    page.onConfirmPasswordInput({ detail: { value: 'moment2025' } });
    await page.onSubmit();
    assert.equal(page.data.error, '两次输入的密码不一致');
    assert.equal(registerCalls.length, 0);

    // 确认密码一致后提交成功并跳转首页
    page.onConfirmPasswordInput({ detail: { value: 'moment2026' } });
    await page.onSubmit();
    assert.deepEqual(registerCalls, [{
      username: 'LZH',
      nickname: '子豪',
      password: 'moment2026'
    }]);
    assert.equal(page.data.submitting, false);
    assert.equal(page.data.password, '');
    assert.equal(page.data.confirmPassword, '');
    assert.equal(toasts[0].title, '注册成功');
    assert.deepEqual(redirectCalls, ['/modules/post/pages/home/index']);
  } finally {
    appModule.getServices = prevGetServices;
    global.wx = prevWx;
  }
});

test('login page template exposes register switch tab and nickname/confirmPassword fields', () => {
  const wxml = fs.readFileSync(path.join(__dirname, '../pages/login/index.wxml'), 'utf8');
  assert.match(wxml, /data-mode="register"/);
  assert.match(wxml, /onSwitchMode/);
  assert.match(wxml, /onNicknameInput/);
  assert.match(wxml, /onConfirmPasswordInput/);
  assert.match(wxml, /cursor-spacing="28"/);
});
