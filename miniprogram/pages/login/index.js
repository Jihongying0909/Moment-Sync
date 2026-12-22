const { getServices } = require('../../app');

function setNavTitle(mode) {
  if (typeof wx !== 'undefined' && typeof wx.setNavigationBarTitle === 'function') {
    wx.setNavigationBarTitle({
      title: mode === 'register' ? '注册拾光账号' : '登录拾光'
    });
  }
}

Page({
  data: {
    mode: 'login',
    username: '',
    nickname: '',
    password: '',
    confirmPassword: '',
    submitting: false,
    error: ''
  },

  onLoad(options = {}) {
    if (options && options.mode === 'register') {
      this.setData({ mode: 'register' });
      setNavTitle('register');
    }
  },

  onSwitchMode(event) {
    if (this.data.submitting) return;
    const dataset = event && event.currentTarget && event.currentTarget.dataset;
    const nextMode = dataset && dataset.mode === 'register' ? 'register' : 'login';
    if (nextMode === this.data.mode) return;
    this.setData({
      mode: nextMode,
      password: '',
      confirmPassword: '',
      error: ''
    });
    setNavTitle(nextMode);
  },

  onUsernameInput(event) {
    this.setData({
      username: (event.detail && event.detail.value) || '',
      error: ''
    });
  },

  onNicknameInput(event) {
    this.setData({
      nickname: (event.detail && event.detail.value) || '',
      error: ''
    });
  },

  onPasswordInput(event) {
    this.setData({
      password: (event.detail && event.detail.value) || '',
      error: ''
    });
  },

  onConfirmPasswordInput(event) {
    this.setData({
      confirmPassword: (event.detail && event.detail.value) || '',
      error: ''
    });
  },

  onSubmit() {
    if (this.data.submitting) return Promise.resolve();
    const { auth, http, router } = getServices();
    const isRegister = this.data.mode === 'register';
    const username = String(this.data.username || '').trim();
    const nickname = String(this.data.nickname || '').trim();
    const password = String(this.data.password || '');
    const confirmPassword = String(this.data.confirmPassword || '');

    if (!isRegister) {
      if (!username || !password.trim()) {
        this.setData({ error: '请输入账号和密码' });
        return Promise.resolve();
      }
    } else {
      if (!username) {
        this.setData({ error: '请输入账号' });
        return Promise.resolve();
      }
      if (!nickname) {
        this.setData({ error: '请输入昵称' });
        return Promise.resolve();
      }
      if (!password.trim()) {
        this.setData({ error: '请设置登录密码' });
        return Promise.resolve();
      }
      if (Array.from(password).length < 8) {
        this.setData({ error: '密码至少需要 8 个字符' });
        return Promise.resolve();
      }
      if (password !== confirmPassword) {
        this.setData({ error: '两次输入的密码不一致' });
        return Promise.resolve();
      }
    }

    this.setData({ submitting: true, error: '' });
    const task = isRegister
      ? auth.registerAccount(http, { username, nickname, password })
      : auth.loginWithPassword(http, { username, password });

    return task
      .then(() => {
        this.setData({ submitting: false, password: '', confirmPassword: '' });
        if (typeof wx !== 'undefined' && wx.showToast) {
          wx.showToast({ title: isRegister ? '注册成功' : '登录成功', icon: 'success' });
        }
        const target = auth.consumePostLoginRedirect(router.ROUTES.HOME);
        return router.redirectAfterLogin(target);
      })
      .catch((err) => {
        this.setData({
          submitting: false,
          error: (err && err.message) || (isRegister ? '注册失败，请检查填写内容' : '登录失败，请检查账号或密码')
        });
      });
  }
});
