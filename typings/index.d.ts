/// <reference path="./types/index.d.ts" />

interface IAppOption {
  globalData: {
    userInfo?: WechatMiniprogram.UserInfo,
    openid: string,
  }
  checkUserLogin(): void
  getUserOpenId(): Promise<string>
  userInfoReadyCallback?: WechatMiniprogram.GetUserInfoSuccessCallback,
}