// 用户服务工具类
interface UserInfo {
  avatarUrl: string;
  nickName: string;
  userId?: string;
  openid?: string;
  _id?: string;
  createTime?: any;
  lastLoginTime?: any;
  imageCount?: number;
}

interface LoginResult {
  success: boolean;
  message?: string;
  userInfo?: UserInfo;
  error?: any;
}

class UserService {
  private static instance: UserService;
  
  static getInstance(): UserService {
    if (!UserService.instance) {
      UserService.instance = new UserService();
    }
    return UserService.instance;
  }

  // 微信授权登录
  async wxLogin(): Promise<LoginResult> {
    try {
      // 1. 获取用户授权
      const userProfile = await this.getUserProfile();
      if (!userProfile.success) {
        return userProfile;
      }

      // 2. 获取openid
      const openid = await this.getOpenId();
      if (!openid) {
        return {
          success: false,
          message: '获取用户标识失败'
        };
      }

      // 3. 注册或更新用户信息
      const registerResult = await this.registerUser({
        avatarUrl: userProfile.userInfo!.avatarUrl,
        nickName: userProfile.userInfo!.nickName,
        openid
      });

      if (registerResult.success) {
        // 保存用户信息到本地存储
        wx.setStorageSync('userInfo', registerResult.userInfo);
        wx.setStorageSync('openid', openid);
        
        // 更新全局数据
        const app = getApp();
        app.globalData.userInfo = registerResult.userInfo;
        app.globalData.openid = openid;
      }

      return registerResult;
    } catch (error) {
      console.error('登录失败:', error);
      return {
        success: false,
        message: '登录失败',
        error
      };
    }
  }

  // 获取用户授权信息
  private getUserProfile(): Promise<LoginResult> {
    return new Promise((resolve) => {
      wx.getUserProfile({
        desc: '用于完善用户资料',
        success: (res) => {
          resolve({
            success: true,
            userInfo: {
              avatarUrl: res.userInfo.avatarUrl,
              nickName: res.userInfo.nickName
            }
          });
        },
        fail: (error) => {
          console.error('获取用户信息失败:', error);
          resolve({
            success: false,
            message: '获取用户信息失败，请重试',
            error
          });
        }
      });
    });
  }

  // 获取openid
  private async getOpenId(): Promise<string | null> {
    try {
      const app = getApp();
      
      // 先尝试从全局数据获取
      if (app.globalData.openid) {
        return app.globalData.openid;
      }

      // 调用云函数获取openid
      const openid = await app.getUserOpenId();
      return openid;
    } catch (error) {
      console.error('获取openid失败:', error);
      return null;
    }
  }

  // 注册或更新用户
  private async registerUser(userInfo: UserInfo): Promise<LoginResult> {
    try {
      const result = await wx.cloud.callFunction({
        name: 'userManager',
        data: {
          action: 'register',
          userInfo
        }
      });

      return result.result as LoginResult;
    } catch (error) {
      console.error('注册用户失败:', error);
      return {
        success: false,
        message: '用户注册失败',
        error
      };
    }
  }

  // 获取用户信息
  async getUserInfo(): Promise<LoginResult> {
    try {
      const result = await wx.cloud.callFunction({
        name: 'userManager',
        data: {
          action: 'getUserInfo'
        }
      });

      return result.result as LoginResult;
    } catch (error) {
      console.error('获取用户信息失败:', error);
      return {
        success: false,
        message: '获取用户信息失败',
        error
      };
    }
  }

  // 更新用户信息
  async updateUserInfo(userInfo: Partial<UserInfo>): Promise<LoginResult> {
    try {
      const result = await wx.cloud.callFunction({
        name: 'userManager',
        data: {
          action: 'updateUserInfo',
          userInfo
        }
      });

      if ((result.result as LoginResult).success) {
        // 更新本地存储
        const localUserInfo = wx.getStorageSync('userInfo');
        const updatedUserInfo = { ...localUserInfo, ...userInfo };
        wx.setStorageSync('userInfo', updatedUserInfo);
        
        // 更新全局数据
        const app = getApp();
        app.globalData.userInfo = updatedUserInfo;
      }

      return result.result as LoginResult;
    } catch (error) {
      console.error('更新用户信息失败:', error);
      return {
        success: false,
        message: '更新用户信息失败',
        error
      };
    }
  }

  // 登出
  logout(): void {
    wx.removeStorageSync('userInfo');
    wx.removeStorageSync('openid');
    
    const app = getApp();
    app.globalData.userInfo = null;
    app.globalData.openid = '';
    
    console.log('用户已登出');
  }

  // 检查登录状态
  isLoggedIn(): boolean {
    const userInfo = wx.getStorageSync('userInfo');
    const openid = wx.getStorageSync('openid');
    return !!(userInfo && openid);
  }

  // 上传头像到云存储
  async uploadAvatar(filePath: string, userId: string): Promise<{success: boolean, fileID?: string, message?: string}> {
    try {
      // 获取文件扩展名
      const fileExtension = filePath.split('.').pop() || 'jpg';
      const cloudPath = `avatars/${userId}.${fileExtension}`;

      // 上传文件到云存储
      const uploadResult = await wx.cloud.uploadFile({
        cloudPath: cloudPath,
        filePath: filePath
      });

      if (uploadResult.fileID) {
        return {
          success: true,
          fileID: uploadResult.fileID
        };
      } else {
        return {
          success: false,
          message: '上传失败'
        };
      }
    } catch (error) {
      console.error('上传头像失败:', error);
      return {
        success: false,
        message: '上传头像失败'
      };
    }
  }

  // 更新用户头像（包含删除旧头像）
  async updateAvatar(newAvatarFileID: string): Promise<LoginResult> {
    try {
      const currentUserInfo = wx.getStorageSync('userInfo');
      const oldAvatarFileID = currentUserInfo?.avatarUrl;

      // 调用云函数更新头像
      const result = await wx.cloud.callFunction({
        name: 'fileManager',
        data: {
          action: 'updateAvatar',
          fileID: newAvatarFileID,
          oldFileID: oldAvatarFileID
        }
      });

      const updateResult = result.result as any;
      
      if (updateResult.success) {
        // 更新本地存储
        const updatedUserInfo = { ...currentUserInfo, avatarUrl: newAvatarFileID };
        wx.setStorageSync('userInfo', updatedUserInfo);
        
        // 更新全局数据
        const app = getApp();
        app.globalData.userInfo = updatedUserInfo;

        return {
          success: true,
          message: '头像更新成功',
          userInfo: updatedUserInfo
        };
      } else {
        return {
          success: false,
          message: updateResult.message || '头像更新失败'
        };
      }
    } catch (error) {
      console.error('更新头像失败:', error);
      return {
        success: false,
        message: '更新头像失败',
        error
      };
    }
  }

  // 删除云存储文件
  async deleteCloudFile(fileID: string): Promise<{success: boolean, message?: string}> {
    try {
      const result = await wx.cloud.callFunction({
        name: 'fileManager',
        data: {
          action: 'deleteFile',
          fileID: fileID
        }
      });

      return result.result as {success: boolean, message?: string};
    } catch (error) {
      console.error('删除文件失败:', error);
      return {
        success: false,
        message: '删除文件失败'
      };
    }
  }
}

export default UserService;
