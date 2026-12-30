const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function loadSocialPage(relPath, { social = {}, services = {}, wx = {} } = {}) {
  const full = path.join(__dirname, '..', relPath);
  const src = fs.readFileSync(full, 'utf8');
  let def;
  vm.runInNewContext(src, {
    Page: (p) => { def = p; },
    setInterval,
    clearInterval,
    setTimeout,
    clearTimeout,
    wx: Object.assign({ showToast() {}, previewImage() {} }, wx),
    require: (id) => (id.endsWith('/app') ? { getServices: () => services } : social)
  });
  def.setData = function (patch, cb) {
    Object.assign(this.data, patch);
    if (cb) cb();
  };
  return def;
}

test('同频广场 hub 解析共学看板、六大场景筛选及云端 buddy-photo 路径映射', async () => {
  let lastBuddyParams = null;
  const social = {
    getBuddyPulse: async () => ({
      activeRooms: 7,
      totalParticipants: 26,
      totalCheckins: 17,
      totalFocusMinutes: 980,
      spotlights: [
        {
          id: '203',
          title: '《乡土中国》共读局',
          category: 'READING',
          coverUrl: '/uploads/scenery/buddy-photo-01.webp',
          memberCount: 5,
          maxMembers: 6,
          checkinCount: 4
        }
      ]
    }),
    listCircles: async () => ({ items: [] }),
    listBuddies: async (params) => {
      lastBuddyParams = params;
      return {
        items: [
          {
            id: '203',
            title: '《乡土中国》共读局',
            category: 'READING',
            coverUrl: '/uploads/scenery/buddy-photo-01.webp',
            memberCount: 5,
            maxMembers: 6,
            targetDays: 7,
            dailyMinutes: 45,
            checkinCount: 10,
            totalFocusMinutes: 460,
            participants: [{ userId: '2', nickname: '小光', avatarUrl: '/uploads/scenery/avatar-01.webp', checkedInToday: true }],
            recentCheckinPhotos: ['/uploads/scenery/buddy-photo-02.webp']
          }
        ]
      };
    }
  };
  const services = {
    auth: { isAuthenticated: () => true },
    env: { mode: 'cloud' }
  };
  const hub = loadSocialPage('modules/social/pages/hub/index.js', { social, services });
  await hub.onShow();
  await hub.loadPulse();
  assert.equal(hub.data.pulse.activeRooms, 7);
  assert.equal(hub.data.spotlights[0].coverUrl, '/modules/social/demo/buddy-photo-01.jpg');

  hub.onPickScene({ currentTarget: { dataset: { key: 'READING' } } });
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(hub.data.activeTab, 'buddies');
  assert.equal(lastBuddyParams.category, 'READING');
  assert.equal(hub.data.items[0].categoryLabel, '📖 阅读摘录');
  assert.equal(hub.data.items[0].photos[0], '/modules/social/demo/buddy-photo-02.jpg');
  assert.equal(hub.data.items[0].avatars[0].avatarUrl, '/modules/agent/demo/avatar-01.jpg');
});

test('结伴详情页支持番茄专注计时完成带入与提交今日图文打卡', async () => {
  let submitted = null;
  const social = {
    getBuddy: async () => ({
      id: '203',
      userId: '2',
      ownerNickname: '小光',
      title: '《乡土中国》共读局',
      category: 'READING',
      coverUrl: '/uploads/scenery/buddy-photo-01.webp',
      joined: true,
      signupCount: 4,
      capacity: 6,
      targetDays: 7,
      dailyMinutes: 45,
      myStreakDays: 2,
      signups: [],
      leaderboard: [{ userId: '2', nickname: '小光', checkinCount: 2, streakDays: 2, focusMinutes: 90, checkedInToday: false }],
      checkins: []
    }),
    listBuddyMessages: async () => [],
    checkinBuddy: async (id, payload) => {
      submitted = { id, payload };
      return { id: '301', streakDays: 3, postId: '601' };
    }
  };
  const page = loadSocialPage('modules/social/pages/buddy-detail/index.js', {
    social,
    services: { env: { mode: 'cloud' } }
  });
  await page.onLoad({ id: '203' });
  assert.equal(page.data.owner, true);
  assert.equal(page.data.sceneBadge, '📖 阅读摘录');

  page.onPickPomoPreset({ currentTarget: { dataset: { mins: 60 } } });
  assert.equal(page.data.pomoClock, '60:00');
  page.onCompletePomo();
  assert.equal(page.data.pomoDone, true);
  assert.equal(page.data.checkinMinutes, 60);
  assert.match(page.data.checkinContent, /60 分钟/);

  await page.submitCheckin();
  assert.equal(submitted.id, '203');
  assert.equal(submitted.payload.focusMinutes, 60);
  assert.equal(submitted.payload.syncToPost, true);
  assert.equal(submitted.payload.imageUrl, '/uploads/scenery/buddy-photo-01.webp');
});
