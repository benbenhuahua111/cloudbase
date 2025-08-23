// app.ts
App<IAppOption>({
  globalData: {},
  onLaunch() {
    console.log('App launched');
    
    // Check if user is already logged in
    const userInfo = wx.getStorageSync('userInfo');
    if (userInfo) {
      this.globalData.userInfo = userInfo;
    }
    
    // 登录
    wx.login({
      success: res => {
        console.log('Login successful', res.code);
        // In a real app, we would send the code to our backend
        // 发送 res.code 到后台换取 openId, sessionKey, unionId
      },
    });
  },
});