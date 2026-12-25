const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const sceneryModule = require('../services/scenery');
const { createRouter, ROUTES } = require('../services/router');
const { bootstrapHost } = require('../app');
const agentClient = require('../modules/agent/services/client');

function createStorageMock(initial = {}) {
  const store = new Map(Object.entries(initial));
  return {
    getStorageSync: (k) => (store.has(k) ? store.get(k) : ''),
    setStorageSync: (k, v) => store.set(k, v),
    removeStorageSync: (k) => store.delete(k)
  };
}

test('scenery pure helpers resolve backend asset URLs, preserve BIGINT IDs and clamp map coordinates', () => {
  assert.equal(
    sceneryModule.resolveAssetUrl('/uploads/scenery/map-yuehai.jpg', 'http://192.168.1.8:8080/api'),
    'http://192.168.1.8:8080/uploads/scenery/map-yuehai.jpg'
  );
  assert.equal(
    sceneryModule.resolveAssetUrl('https://cdn.example.com/a.webp', 'http://localhost:8080/api'),
    'https://cdn.example.com/a.webp'
  );
  assert.equal(
    sceneryModule.resolveAssetUrl('wxfile://tmp_123.jpg', 'http://localhost:8080/api'),
    'wxfile://tmp_123.jpg'
  );

  const list = sceneryModule.normalizeSpotList({
    totalCount: 20,
    unlockedCount: 5,
    items: [
      {
        id: '9007199254741234',
        code: 'szu-yh-03',
        name: '文山湖勒杜鹃',
        campus: 'YUEHAI',
        category: 'FLORA',
        bloom_months_json: '[3, 4, 11, 12]',
        stamp_label: '杜鹃',
        map_x: 105,
        map_y: -3,
        cover_url: '/uploads/scenery/szu-yh-03.webp',
        photo_tip: '下午 4 点半侧逆光拍最柔和',
        stamped: true,
        wished: false,
        fallback_quotes_json: '["湖面吹来荔园的风。", "春天的花落在文山湖畔。"]'
      }
    ]
  }, 'http://localhost:8080/api', 12);

  assert.equal(list.totalCount, 20);
  assert.equal(list.unlockedCount, 5);
  assert.equal(list.progressPercent, 25);
  assert.equal(list.items.length, 1);

  const spot = list.items[0];
  assert.equal(spot.id, '9007199254741234');
  assert.equal(spot.campusName, '粤海校区');
  assert.equal(spot.categoryLabel, '花木四时');
  assert.deepEqual(spot.bloomMonths, [3, 4, 11, 12]);
  assert.equal(spot.inSeason, true);
  assert.equal(spot.mapX, 96);
  assert.equal(spot.mapY, 4);
  assert.equal(spot.coverUrl, 'http://localhost:8080/uploads/scenery/szu-yh-03.webp');
  assert.equal(spot.fallbackQuotes.length, 2);

  // 同校区重叠图钉避让：汇星楼三角梅 (45, 36) 与 汇元楼光影 (45, 34) 应被自然错开，原坐标保持不变
  const spaced = sceneryModule.layoutMapPins([
    { id: '4', campus: 'YUEHAI', mapX: 45, mapY: 36 },
    { id: '7', campus: 'YUEHAI', mapX: 45, mapY: 34 },
    { id: '1', campus: 'YUEHAI', mapX: 84, mapY: 58 }
  ]);
  assert.equal(spaced[0].mapX, 45);
  assert.equal(spaced[0].mapY, 36);
  assert.ok(
    Math.abs(spaced[0].renderY - spaced[1].renderY) >= 6.5 || Math.abs(spaced[0].renderX - spaced[1].renderX) >= 13,
    `Overlapping pins not separated: ${JSON.stringify(spaced)}`
  );
  assert.equal(spaced[2].renderX, 84);
  assert.equal(spaced[2].renderY, 58);
});

test('scenery normalizers handle spot feed, wish matched users, blessing suggestions and season recommend', () => {
  const feed = sceneryModule.normalizeSpotFeed({
    scope: 'postcards',
    page: 1,
    size: 12,
    total: 15,
    items: [
      {
        itemType: 'POSTCARD',
        id: '9007199254745555',
        authorId: '9007199254740009',
        authorName: '深大同学A',
        coverUrl: '/uploads/postcards/p1.jpg',
        blessingText: '愿荔园微风常伴左右',
        templateCode: 'VERTICAL_STAMP_34'
      }
    ]
  }, 'http://localhost:8080/api');

  assert.equal(feed.hasMore, true);
  assert.equal(feed.items[0].itemType, 'POSTCARD');
  assert.equal(feed.items[0].id, '9007199254745555');
  assert.equal(feed.items[0].coverUrl, 'http://localhost:8080/uploads/postcards/p1.jpg');

  const wish = sceneryModule.normalizeWishResult({
    wished: true,
    wishUserCount: 7,
    matchedUsers: [
      { userId: '9007199254740088', nickname: '小丽湖', avatar: '/uploads/a.jpg', similarityScore: 0.87 }
    ]
  }, 'http://localhost:8080/api');

  assert.equal(wish.wished, true);
  assert.equal(wish.wishUserCount, 7);
  assert.equal(wish.matchedUsers[0].userId, '9007199254740088');
  assert.equal(wish.matchedUsers[0].similarityPercent, 87);
  assert.equal(wish.matchedUsers[0].avatar, 'http://localhost:8080/uploads/a.jpg');

  const blessing = sceneryModule.normalizeBlessingResult({
    suggestions: ['一纸荔园风物，寄给并肩看晚霞的你。', '深秋的风穿过演会中心。'],
    source: 'LLM'
  });
  assert.equal(blessing.source, 'LLM');
  assert.equal(blessing.suggestions.length, 2);

  const rec = sceneryModule.normalizeSeasonRecommend({
    reply: '12 月推荐先去粤海文山湖和丽湖风雨连廊。',
    spots: [{ id: '9007199254741234', name: '文山湖勒杜鹃', campus: 'YUEHAI', coverUrl: '/uploads/scenery/szu-yh-03.webp' }],
    source: 'LLM'
  }, 'http://localhost:8080/api');
  assert.deepEqual(rec.spotIds, ['9007199254741234']);
  assert.equal(rec.spots[0].coverUrl, 'http://localhost:8080/uploads/scenery/szu-yh-03.webp');
});

test('scenery service builds strict Section 3.2 POSTCARD chat JSON payload and sends to conversation API', async () => {
  const calls = [];
  const service = sceneryModule.createSceneryService({
    env: { apiBaseUrl: 'http://10.0.0.5:8080/api' },
    http: {
      getBaseUrl: () => 'http://10.0.0.5:8080/api',
      request(opts) {
        calls.push(opts);
        if (opts.path === '/scenery/spots') {
          return Promise.resolve({ totalCount: 20, unlockedCount: 2, items: [] });
        }
        if (opts.path === '/scenery/spots/9007199254741234/wish' && opts.method === 'POST') {
          return Promise.resolve({ wished: true, wishUserCount: 3, matchedUsers: [] });
        }
        if (opts.path === '/scenery/spots/9007199254741234/wish' && opts.method === 'DELETE') {
          return Promise.resolve({ wished: false, wishUserCount: 2, matchedUsers: [] });
        }
        if (opts.path === '/scenery/postcards' && opts.method === 'POST') {
          return Promise.resolve({
            postcard: {
              id: '9007199254749001',
              spotId: opts.data.spotId,
              spotName: '文山湖勒杜鹃',
              campus: 'YUEHAI',
              imageUrl: opts.data.imageUrl,
              blessingText: opts.data.blessingText,
              stampLabel: '杜鹃'
            },
            newlyUnlockedStamp: { spotId: '9007199254741234', spotName: '文山湖勒杜鹃', stampLabel: '杜鹃' }
          });
        }
        if (opts.path === '/chats/conversations/9007199254748888/messages' && opts.method === 'POST') {
          return Promise.resolve({ id: '9007199254749999' });
        }
        if (opts.path === '/agent/scenery/blessing' && opts.method === 'POST') {
          return Promise.resolve({ suggestions: ['寄给你深大十二月的暖阳。'], source: 'LLM' });
        }
        return Promise.reject(new Error(`unexpected call: ${opts.method} ${opts.path}`));
      }
    }
  });

  assert.equal(service.getMapUrl('YUEHAI'), 'http://10.0.0.5:8080/uploads/scenery/map-yuehai.jpg');
  assert.equal(service.getMapUrl('LIHU'), 'http://10.0.0.5:8080/uploads/scenery/map-lihu.jpg');

  await service.listSpots({ campus: 'LIHU', month: 12, category: 'FLORA', inSeasonOnly: true });
  assert.deepEqual(calls[0].data, { campus: 'LIHU', month: 12, category: 'FLORA', inSeasonOnly: true });

  const wishOn = await service.toggleWish('9007199254741234', true, 12);
  assert.equal(wishOn.wished, true);
  assert.deepEqual(calls[1].data, { targetMonth: 12 });

  const wishOff = await service.toggleWish('9007199254741234', false);
  assert.equal(wishOff.wished, false);
  assert.equal(calls[2].method, 'DELETE');

  await assert.rejects(
    () => service.savePostcard({ spotId: '9007199254741234', imageUrl: '/uploads/p.jpg', blessingText: '字'.repeat(121) }),
    /不能超过 120 字/
  );

  const saved = await service.savePostcard({
    spotId: '9007199254741234',
    imageUrl: '/uploads/postcards/demo.jpg',
    blessingText: '愿你在深大常遇晚霞',
    templateCode: 'VERTICAL_STAMP_34',
    visibility: 'PUBLIC'
  });
  assert.equal(saved.postcard.id, '9007199254749001');
  assert.equal(saved.newlyUnlockedStamp.stampLabel, '杜鹃');

  await service.sendPostcardToConversation('9007199254748888', {
    postcardId: saved.postcard.id,
    spotId: saved.postcard.spotId,
    spotName: saved.postcard.spotName,
    campus: saved.postcard.campus,
    imageUrl: saved.postcard.rawImageUrl,
    blessingText: saved.postcard.blessingText,
    stampLabel: saved.postcard.stampLabel,
    sentDate: '2026-12-08'
  });

  const msgCall = calls.find((c) => c.path === '/chats/conversations/9007199254748888/messages');
  assert.equal(msgCall.data.messageType, 'POSTCARD');
  assert.deepEqual(JSON.parse(msgCall.data.content), {
    postcardId: '9007199254749001',
    spotId: '9007199254741234',
    spotName: '文山湖勒杜鹃',
    campus: 'YUEHAI',
    imageUrl: '/uploads/postcards/demo.jpg',
    blessingText: '愿你在深大常遇晚霞',
    stampLabel: '杜鹃',
    sentDate: '2026-12-08'
  });

  const blessRes = await service.generateBlessingSuggestions({ spotId: '9007199254741234', draftText: '暖阳' });
  assert.equal(blessRes.suggestions[0], '寄给你深大十二月的暖阳。');
});

test('router Week 3 navigation methods preserve BIGINT strings and query params', async () => {
  const navigated = [];
  const router = createRouter({
    wx: {
      navigateTo({ url, success }) { navigated.push(url); if (success) success(); }
    }
  });

  await router.openSceneryAlbum({ tab: 'postcards', campus: 'LIHU' });
  assert.equal(navigated[0], `${ROUTES.SCENERY_ALBUM}?tab=postcards&campus=LIHU`);

  await router.openScenerySpot('9007199254741234');
  assert.equal(navigated[1], `${ROUTES.SCENERY_SPOT_DETAIL}?spotId=9007199254741234`);
  await assert.rejects(() => router.openScenerySpot('abc'), /风物点位 ID 无效/);

  await router.openSceneryPostcard({ spotId: '9007199254741234' });
  assert.equal(navigated[2], `${ROUTES.SCENERY_POSTCARD}?spotId=9007199254741234`);

  await router.openBuddyEditor({ spotName: '文山湖勒杜鹃', campusLocation: '粤海文山湖', targetMonth: '12' });
  assert.match(navigated[3], /^\/modules\/social\/pages\/buddy-editor\/index\?/);
  assert.match(navigated[3], /targetMonth=12/);
});

test('buddy-editor onLoad prefills photography buddy fields from scenery spot query params', () => {
  const source = fs.readFileSync(path.join(__dirname, '../modules/social/pages/buddy-editor/index.js'), 'utf8');
  let pageDef = null;
  vm.runInNewContext(source, {
    require: () => ({ createBuddy: async () => ({ id: '1' }) }),
    Page: (def) => { pageDef = def; }
  });
  pageDef.setData = function (patch) { Object.assign(this.data, patch); };

  // 无参数调用保持空白，不破坏既有入口
  pageDef.onLoad({});
  assert.equal(pageDef.data.title, '');

  // 从风物墙跳转传入预填参数
  pageDef.onLoad({
    spotName: encodeURIComponent('文山湖勒杜鹃'),
    campusLocation: encodeURIComponent('粤海校区文山湖西侧'),
    targetMonth: '12'
  });
  assert.equal(pageDef.data.title, '约拍：文山湖勒杜鹃（12月）');
  assert.equal(pageDef.data.category, '摄影约拍');
  assert.equal(pageDef.data.campusLocation, '粤海校区文山湖西侧');
  assert.match(pageDef.data.description, /文山湖勒杜鹃/);
});

test('bootstrapHost exposes scenery service and agentClient supports season scenery recommendation', async () => {
  const reqs = [];
  const navigated = [];
  const services = bootstrapHost({
    baseUrl: 'http://localhost:8080/api',
    storage: createStorageMock(),
    wx: {
      navigateTo({ url, success }) { navigated.push(url); if (success) success(); },
      request(opts) {
        reqs.push(opts);
        if (opts.url.endsWith('/agent/scenery/season-recommend') && opts.method === 'POST') {
          opts.success({
            statusCode: 200,
            data: {
              code: 0,
              data: {
                reply: '十二月深大推荐去文山湖和丽湖栈道拍照。',
                spots: [
                  {
                    id: '9007199254741234',
                    name: '文山湖勒杜鹃',
                    campus: 'YUEHAI',
                    coverUrl: '/uploads/scenery/szu-yh-03.webp',
                    inSeason: true
                  }
                ],
                source: 'LLM'
              }
            }
          });
          return;
        }
        opts.fail(new Error('unexpected url: ' + opts.url));
      }
    }
  });

  services.auth.setSession({ token: 'wk3-jwt', user: { id: '7', nickname: '小深' } });
  assert.equal(typeof services.scenery.listSpots, 'function');
  assert.equal(services.scenery.getMapUrl('YUEHAI'), 'http://localhost:8080/uploads/scenery/map-yuehai.jpg');

  // agentClient 使用 configure 显式指向当前 services（隔离先前测试对 agentClient 单例的配置）
  agentClient.configure({
    request: (opts) => services.http.request(opts),
    recommendSeasonSpots: (opts) => services.scenery.recommendSeasonSpots(opts),
    openScenerySpot: (id) => services.router.openScenerySpot(id),
    openSceneryPostcard: (q) => services.router.openSceneryPostcard(q)
  });

  const rec = await agentClient.recommendSeasonSpots({ campus: 'YUEHAI', month: 12, question: '这个月粤海哪里好拍？' });
  assert.equal(rec.spots.length, 1);
  assert.equal(rec.spots[0].id, '9007199254741234');
  assert.equal(rec.spots[0].coverUrl, 'http://localhost:8080/uploads/scenery/szu-yh-03.webp');

  await agentClient.openScenerySpot('9007199254741234');
  assert.equal(navigated[0], `${ROUTES.SCENERY_SPOT_DETAIL}?spotId=9007199254741234`);
});

test('V3 subPackages isolation, componentPlaceholder and 2MB package hygiene', () => {
  const root = path.resolve(__dirname, '..');
  const appJson = JSON.parse(fs.readFileSync(path.join(root, 'app.json'), 'utf8'));
  const subPackages = appJson.subPackages || [];

  assert.equal(appJson.style, undefined, 'app.json must NOT set style:v2');
  const subRoots = subPackages.map((p) => p.root).sort();
  assert.deepEqual(subRoots, ['modules/agent', 'modules/memory', 'modules/scenery']);

  const sceneryPkg = subPackages.find((p) => p.root === 'modules/scenery');
  assert.deepEqual(
    sceneryPkg.pages,
    ['pages/album/index', 'pages/spot-detail/index', 'pages/postcard/index']
  );

  // 主包发布页引用分包 polish-modal 组件，必须声明 componentPlaceholder
  const publishJson = JSON.parse(
    fs.readFileSync(path.join(root, 'modules/post/pages/publish/index.json'), 'utf8')
  );
  assert.ok(
    publishJson.componentPlaceholder && publishJson.componentPlaceholder['polish-modal'],
    'publish/index.json must declare componentPlaceholder for cross-subPackage polish-modal'
  );

  // 主包 app.js 严禁同步 require 任何分包目录内的脚本
  const appJs = fs.readFileSync(path.join(root, 'app.js'), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:\\])\/\/.*$/gm, '$1');
  for (const subRoot of subRoots) {
    const escaped = subRoot.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    assert.equal(
      new RegExp(`require\\(['"]\\.\\/${escaped}`).test(appJs),
      false,
      `app.js must NOT synchronously require subPackage code inside ${subRoot}`
    );
  }

  // 2MB 体积护栏：miniprogram/assets 绝不包含大型校园底图或风物图
  const assetsDir = path.join(root, 'assets');
  if (fs.existsSync(assetsDir)) {
    const walkSize = (dir) => {
      let total = 0;
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) total += walkSize(full);
        else {
          const stat = fs.statSync(full);
          assert.ok(stat.size <= 100 * 1024, `Oversized local asset (${stat.size}B): ${full}`);
          total += stat.size;
        }
      }
      return total;
    };
    const totalAssetsBytes = walkSize(assetsDir);
    assert.ok(totalAssetsBytes <= 512 * 1024, `miniprogram/assets exceeds 512KB budget: ${totalAssetsBytes}B`);
  }
});

test('mixed wall items have distinct keys and integer wish scores retain their percentage', () => {
  const id = '9007199254740993';
  const feed = sceneryModule.normalizeSpotFeed({ scope: 'mine', items: [
    { itemType: 'POST', id }, { itemType: 'POSTCARD', id }
  ] });
  assert.deepEqual(feed.items.map(item => item.id), [id, id]);
  assert.deepEqual(feed.items.map(item => item.feedKey), ['POST:' + id, 'POSTCARD:' + id]);
  const template = fs.readFileSync(path.join(__dirname, '../modules/scenery/pages/spot-detail/index.wxml'), 'utf8');
  assert.match(template, /wx:for="{{feedItems}}"\s+wx:key="feedKey"/);

  const scores = [0, 1, 0.87, 99, 100];
  const result = sceneryModule.normalizeWishResult({
    matchedUsers: scores.map((score, i) => ({ userId: String(i + 1), similarityScore: score }))
  });
  assert.deepEqual(result.matchedUsers.map(user => user.similarityPercent), [0, 1, 87, 99, 100]);
});

test('switching wall tabs ignores stale responses and retry requests the first page', async () => {
  const requests = [];
  const scenery = { getSpotFeed(id, query) {
    return new Promise((resolve, reject) => requests.push({ id, query, resolve, reject }));
  } };
  let page;
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../modules/scenery/pages/spot-detail/index.js'), 'utf8'), {
    require: () => ({ getServices: () => ({ scenery }) }),
    Page: definition => { page = definition; }
  });
  page.setData = patch => Object.assign(page.data, patch);
  page.onLoad({ spotId: '3' });
  const switchTo = scope => page.onSwitchScope({ currentTarget: { dataset: { scope } } });
  const publicWall = page.loadFeed();
  const mine = switchTo('mine');
  const cards = switchTo('postcards');
  requests[0].reject(new Error('old tab failed'));
  await publicWall;
  assert.equal(page.data.feedError, '');
  assert.equal(page.data.feedLoading, true);
  requests[2].resolve({ items: [{ id: '7' }], page: 1, total: 1, hasMore: false });
  await cards;
  requests[1].resolve({ items: [{ id: '8' }], page: 1, total: 1, hasMore: false });
  await mine;
  assert.equal(page.data.feedItems[0].id, '7');
  const retry = page.onRetryFeed({ type: 'tap' });
  assert.equal(requests[3].query.page, 1);
  assert.equal(requests[3].query.scope, 'postcards');
  requests[3].resolve({ items: [], page: 1, total: 0, hasMore: false });
  await retry;
  assert.equal(page.data.feedItems.length, 0);
});

test('normalizePostcard maps PR #31 moderation statuses and PRIVATE labels cleanly', () => {
  const pending = sceneryModule.normalizePostcard({
    id: '101', spotId: '1', spotName: '杜鹃山落羽杉', visibility: 'PUBLIC', status: 'PENDING', imageUrl: '/uploads/p1.jpg'
  }, 'http://localhost:8080/api');
  assert.equal(pending.status, 'PENDING');
  assert.equal(pending.statusLabel, '公开待审');
  assert.equal(pending.statusClass, 'status-pending');

  const approved = sceneryModule.normalizePostcard({
    id: '102', spotId: '1', spotName: '杜鹃山落羽杉', visibility: 'PUBLIC', status: 'APPROVED', imageUrl: '/uploads/p2.jpg'
  });
  assert.equal(approved.statusLabel, '已公开');
  assert.equal(approved.statusClass, 'status-approved');

  const priv = sceneryModule.normalizePostcard({
    id: '103', spotId: '1', spotName: '杜鹃山落羽杉', visibility: 'PRIVATE', status: 'PENDING', imageUrl: '/uploads/p3.jpg'
  });
  assert.equal(priv.statusLabel, '仅自己可见');
  assert.equal(priv.statusClass, 'status-private');

  const offline = sceneryModule.normalizePostcard({
    id: '104', spotId: '1', spotName: '杜鹃山落羽杉', visibility: 'PUBLIC', status: 'OFFLINE', imageUrl: '/uploads/p4.jpg'
  });
  assert.equal(offline.statusLabel, '已下架');
  assert.equal(offline.statusClass, 'status-offline');
});

test('postcard workshop clears cached savedPostcard when visibility changes', () => {
  let page;
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../modules/scenery/pages/postcard/index.js'), 'utf8'), {
    require: () => ({
      getServices: () => ({}),
      renderPostcard: async () => '',
      savePostcardToAlbum: async () => {},
      formatDate: () => '2026.12.09'
    }),
    Page: (def) => { page = def; }
  });
  page.setData = (patch) => Object.assign(page.data, patch);
  page.data.visibility = 'PUBLIC';
  page.data.savedPostcard = { id: '501', visibility: 'PUBLIC', rawImageUrl: '/uploads/a.jpg' };

  // 重复点击当前可见性不清空缓存
  page.onSelectVisibility({ currentTarget: { dataset: { visibility: 'PUBLIC' } } });
  assert.equal(page.data.savedPostcard.id, '501');

  // 切换到 PRIVATE 时必须清空已保存缓存
  page.onSelectVisibility({ currentTarget: { dataset: { visibility: 'PRIVATE' } } });
  assert.equal(page.data.visibility, 'PRIVATE');
  assert.equal(page.data.savedPostcard, null);
});

test('postcard workshop keeps Canvas 2D offscreen and previews renderedTempPath via image to prevent modal occlusion', () => {
  const wxml = fs.readFileSync(path.join(__dirname, '../modules/scenery/pages/postcard/index.wxml'), 'utf8');
  const wxss = fs.readFileSync(path.join(__dirname, '../modules/scenery/pages/postcard/index.wxss'), 'utf8');
  assert.match(wxml, /<image[\s\S]*src="{{renderedTempPath}}"/, 'preview stage must display renderedTempPath via <image>');
  assert.match(wxml, /<canvas[^>]*id="postcardCanvas"[^>]*class="offscreen-canvas"/, 'Canvas 2D must use offscreen-canvas class');
  assert.match(wxss, /\.offscreen-canvas[\s\S]*left:\s*-9999px/, 'offscreen-canvas must be positioned off viewport');
});

test('album postcards keep grid by default and offer gentle 3D gradient carousel via radio switch', async () => {
  const dir = path.join(__dirname, '../modules/scenery/pages/album');
  const wxml = fs.readFileSync(path.join(dir, 'index.wxml'), 'utf8');
  const wxss = fs.readFileSync(path.join(dir, 'index.wxss'), 'utf8');
  assert.match(wxml, /<radio-group[^>]*bindchange="onPostcardLayoutChange"/);
  assert.match(wxml, /value="grid"[^<]*网格/);
  assert.match(wxml, /value="carousel"[^<]*旋转/);
  assert.match(wxml, /class="postcard-grid"/, 'original grid presentation must be kept');
  assert.match(wxml, /class="carousel-stage"/);
  assert.doesNotMatch(wxml, /上一张|下一张|carousel-controls/, 'carousel must rely on swipe only, without prev/next buttons');
  assert.match(wxss, /\.carousel-stage[\s\S]*perspective:/);
  assert.doesNotMatch(/\.carousel-stage\s*\{[^}]*border:/.exec(wxss) || '', /border:/, 'carousel stage must not have an outer frame');
  assert.match(wxss, /\.carousel-card[\s\S]*transform-style:\s*preserve-3d/);
  assert.match(wxml, /margin-left:\s*\{\{item\.marginLeft\}\}rpx/, 'side cards must move their hit box with layout');
  assert.doesNotMatch(wxml, /carousel-img[\s\S]*catchtap="onPreviewPostcard"/, 'carousel image tap must go through card handler');

  let definition;
  const postcards = ['文山湖', '至月岭', '杜鹃山', '荔湖'].map((name, index) => ({
    id: String(index + 1), spotName: name, stampLabel: name, imageUrl: '/uploads/' + index + '.jpg'
  }));
  const previews = [];
  const context = {
    require: (id) => {
      if (id.indexOf('app') !== -1) return {
        getServices: () => ({ scenery: { listMyPostcards: async () => ({ items: postcards }) } })
      };
      if (id.indexOf('services/scenery') !== -1) return { CAMPUSES: [], CATEGORIES: [] };
      if (id.indexOf('cloud-images') !== -1) return { preview: (args) => previews.push(args) };
      return {};
    },
    Page: (def) => { definition = def; },
    wx: { previewImage() {}, showToast() {} },
    console, Promise, Math, Date, Object, Number, String, Array, JSON
  };
  vm.runInNewContext(fs.readFileSync(path.join(dir, 'index.js'), 'utf8'), context);
  const page = Object.assign({}, definition);
  page.data = JSON.parse(JSON.stringify(definition.data));
  page.setData = (patch) => Object.assign(page.data, patch);
  assert.equal(page.data.postcardLayout, 'grid');

  await page.loadMyPostcards();
  assert.equal(page.data.myPostcards.length, 4);
  assert.equal(page.data.carouselCards.length, 4);

  page.onPostcardLayoutChange({ detail: { value: 'carousel' } });
  assert.equal(page.data.postcardLayout, 'carousel');
  const cards = page.data.carouselCards;
  assert.match(cards[0].transform, /rotateY\(0deg\)/);
  assert.match(cards[0].transform, /scale\(1\.00\)/);
  // 侧卡摆幅控制在 ±14° 内，避免滑动时大幅晃动
  cards.forEach((card) => {
    const deg = Math.abs(Number(/rotateY\((-?\d+)deg\)/.exec(card.transform)[1]));
    assert.ok(deg <= 14, 'carousel rotation must stay gentle, got ' + deg);
  });
  assert.match(cards[1].transform, /rotateY\(-9deg\)/);
  assert.doesNotMatch(cards[0].transform, /translateX\(/, 'horizontal placement must not rely on transform hit testing');
  assert.equal(cards[0].marginLeft, -230);
  assert.equal(cards[1].marginLeft, 100);
  assert.equal(cards[2].marginLeft, 430);
  assert.equal(cards[0].pointerEvents, 'auto');
  assert.equal(cards[3].pointerEvents, 'none');
  assert.ok(page.data.carouselGlow.indexOf('radial-gradient') === 0);

  // 左滑切换下一张，并同步中心卡渐变光晕
  const firstGlow = page.data.carouselGlow;
  page.onCarouselTouchStart({ touches: [{ clientX: 200, clientY: 100 }] });
  page.onCarouselTouchMove({ touches: [{ clientX: 100, clientY: 102 }] });
  assert.ok(Math.abs(page.data.carouselDrag) <= 36, 'drag feedback must be capped');
  page.onCarouselTouchEnd({ changedTouches: [{ clientX: 100, clientY: 102 }] });
  assert.equal(page.data.carouselIndex, 1);
  assert.equal(page.data.carouselDrag, 0);
  assert.equal(page.data.carouselCards[1].center, true);
  assert.equal(page.data.carouselGlow !== firstGlow || postcards[0].spotName === postcards[1].spotName, true);

  // 点击侧卡居中，点击中心卡预览；滑动到边界不越界
  page.onCarouselCardTap({ currentTarget: { dataset: { index: '3' } } });
  assert.equal(page.data.carouselIndex, 3);
  page.onCarouselTouchStart({ touches: [{ clientX: 200, clientY: 100 }] });
  page.onCarouselTouchEnd({ changedTouches: [{ clientX: 100, clientY: 102 }] });
  assert.equal(page.data.carouselIndex, 3);
  page.onCarouselCardTap({ currentTarget: { dataset: { index: '3' } } });
  assert.equal(previews.length, 1);
  assert.equal(previews[0].current, postcards[3].imageUrl);

  page.onPostcardLayoutChange({ detail: { value: 'grid' } });
  assert.equal(page.data.postcardLayout, 'grid');
});
