// Stop the parent post, reply or member picker from also handling an avatar tap.
module.exports = function openPerson(event) {
  const id = String(event.currentTarget.dataset.person || '');
  if (!/^[1-9][0-9]*$/.test(id)) return wx.showToast({title:'暂无用户资料',icon:'none'});
  const {auth,router} = require('../app').getServices();
  if (String((auth.getUser() || {}).id) === id) return wx.switchTab({url:'/pages/profile/index'});
  return router.openUserProfile(id);
};
