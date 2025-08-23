// app.ts
App<IAppOption>({
  globalData: {
    userInfo: null as any,
    openid: ''
  },
  
  onLaunch() {
    console.log('App launched');
    
    // 初始化云开发
    if (!wx.cloud) {
      console.error('请使用 2.2.3 或以上的基础库以使用云能力');
    } else {
      wx.cloud.init({
        env: 'test-3gij6eyo22d71d5a',
        traceUser: true,
      });
      console.log('云开发初始化成功');
    }
    
    // 检查用户登录状态
    this.checkUserLogin();
  },
  
  // 检查用户登录状态
  checkUserLogin() {
    const userInfo = wx.getStorageSync('userInfo');
    const openid = wx.getStorageSync('openid');
    
    if (userInfo && openid) {
      this.globalData.userInfo = userInfo;
      this.globalData.openid = openid;
      console.log('用户已登录:', userInfo);
    } else {
      console.log('用户未登录，需要进行登录');
    }
  },
  
  // 获取用户openid
  async getUserOpenId(): Promise<string> {
    try {
      const res = await wx.cloud.callFunction({
        name: 'login',
      });
      
      const openid = (res.result as any).openid;
      this.globalData.openid = openid;
      wx.setStorageSync('openid', openid);
      
      return openid;
    } catch (error) {
      console.error('获取openid失败:', error);
      throw error;
    }
  }
});