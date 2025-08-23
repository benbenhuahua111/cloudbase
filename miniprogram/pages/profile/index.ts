// Profile page controller
import UserService from '../../utils/userService';

interface UserImage {
  id: number;
  imageUrl: string;
  promptText: string;
}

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

Page({
  data: {
    isLoggedIn: false,
    userInfo: {
      avatarUrl: '',
      nickName: '',
      userId: ''
    } as UserInfo,
    userImages: [] as UserImage[],
    loading: false
  },

  onLoad() {
    // Check if user is logged in
    this.checkLoginStatus();
  },

  onShow() {
    // Refresh user data when page is shown
    this.checkLoginStatus();
    if (this.data.isLoggedIn) {
      this.getUserImages();
    }
  },

  checkLoginStatus() {
    const userService = UserService.getInstance();
    const isLoggedIn = userService.isLoggedIn();
    
    if (isLoggedIn) {
      const userInfo = wx.getStorageSync('userInfo');
      this.setData({
        isLoggedIn: true,
        userInfo: userInfo
      });
      this.getUserImages();
    } else {
      this.setData({
        isLoggedIn: false,
        userInfo: {
          avatarUrl: '',
          nickName: '',
          userId: ''
        }
      });
    }
  },

  async handleLogin() {
    if (this.data.loading) return;
    
    this.setData({ loading: true });
    
    wx.showLoading({
      title: '登录中...',
    });

    try {
      const userService = UserService.getInstance();
      const result = await userService.wxLogin();
      
      if (result.success && result.userInfo) {
        this.setData({
          isLoggedIn: true,
          userInfo: result.userInfo
        });
        
        // 获取用户图片
        this.getUserImages();
        
        wx.showToast({
          title: '登录成功',
          icon: 'success'
        });
      } else {
        wx.showToast({
          title: result.message || '登录失败',
          icon: 'none'
        });
      }
    } catch (error) {
      console.error('登录失败:', error);
      wx.showToast({
        title: '登录失败，请重试',
        icon: 'none'
      });
    } finally {
      wx.hideLoading();
      this.setData({ loading: false });
    }
  },

  // 编辑资料功能
  handleEditProfile() {
    wx.showActionSheet({
      itemList: ['更换头像', '修改昵称'],
      success: (res) => {
        if (res.tapIndex === 0) {
          this.changeAvatar();
        } else if (res.tapIndex === 1) {
          this.changeNickname();
        }
      }
    });
  },

  // 更换头像
  async changeAvatar() {
    try {
      // 选择图片
      const chooseResult = await wx.chooseMedia({
        count: 1,
        mediaType: ['image'],
        sourceType: ['album', 'camera'],
        maxDuration: 30,
        camera: 'back'
      });

      if (chooseResult.tempFiles.length === 0) return;

      const tempFilePath = chooseResult.tempFiles[0].tempFilePath;
      
      wx.showLoading({
        title: '上传中...'
      });

      // 获取用户ID作为文件名
      const userInfo = this.data.userInfo;
      const userId = userInfo._id || userInfo.openid || Date.now().toString();
      
      const userService = UserService.getInstance();
      
      // 上传头像到云存储
      const uploadResult = await userService.uploadAvatar(tempFilePath, userId);
      
      if (uploadResult.success && uploadResult.fileID) {
        // 更新用户头像（包含删除旧头像）
        const updateResult = await userService.updateAvatar(uploadResult.fileID);

        if (updateResult.success) {
          // 更新页面数据
          this.setData({
            'userInfo.avatarUrl': uploadResult.fileID
          });

          wx.showToast({
            title: '头像更新成功',
            icon: 'success'
          });
        } else {
          throw new Error(updateResult.message || '更新头像失败');
        }
      } else {
        throw new Error(uploadResult.message || '上传头像失败');
      }
    } catch (error) {
      console.error('更换头像失败:', error);
      wx.showToast({
        title: '更换头像失败',
        icon: 'none'
      });
    } finally {
      wx.hideLoading();
    }
  },

  // 修改昵称
  changeNickname() {
    const currentNickname = this.data.userInfo.nickName;
    
    wx.showModal({
      title: '修改昵称',
      content: '请输入新的昵称',
      editable: true,
      placeholderText: currentNickname,
      success: async (res) => {
        if (res.confirm && res.content && res.content.trim()) {
          const newNickname = res.content.trim();
          
          if (newNickname === currentNickname) {
            return;
          }

          wx.showLoading({
            title: '更新中...'
          });

          try {
            const userService = UserService.getInstance();
            const updateResult = await userService.updateUserInfo({
              nickName: newNickname
            });

            if (updateResult.success) {
              this.setData({
                'userInfo.nickName': newNickname
              });

              wx.showToast({
                title: '昵称更新成功',
                icon: 'success'
              });
            } else {
              throw new Error(updateResult.message || '更新昵称失败');
            }
          } catch (error) {
            console.error('修改昵称失败:', error);
            wx.showToast({
              title: '修改昵称失败',
              icon: 'none'
            });
          } finally {
            wx.hideLoading();
          }
        }
      }
    });
  },

  // 登出功能
  handleLogout() {
    wx.showModal({
      title: '确认登出',
      content: '确定要退出登录吗？',
      success: (res) => {
        if (res.confirm) {
          const userService = UserService.getInstance();
          userService.logout();
          
          this.setData({
            isLoggedIn: false,
            userInfo: {
              avatarUrl: '',
              nickName: '',
              userId: ''
            },
            userImages: []
          });
          
          wx.showToast({
            title: '已退出登录',
            icon: 'success'
          });
        }
      }
    });
  },

  getUserImages() {
    // In a real app, this would fetch the user's images from an API
    // For this prototype, we'll use mock data
    setTimeout(() => {
      // Mock image data
      const mockUserImages: UserImage[] = [
        {
          id: 1,
          imageUrl: 'https://picsum.photos/id/243/600/600',
          promptText: '魔法森林，神秘光芒，梦幻色彩，童话风格'
        },
        {
          id: 2,
          imageUrl: 'https://picsum.photos/id/244/600/600',
          promptText: '海边日落，沙滩，椰子树，橙红色天空'
        },
        {
          id: 3,
          imageUrl: 'https://picsum.photos/id/247/600/600',
          promptText: '猫咪探险家，宇宙背景，太空服，动漫风格'
        }
      ];

      this.setData({
        userImages: mockUserImages
      });
    }, 500);
  },

  navigateToCreate() {
    // Navigate to the create image page
    wx.navigateTo({
      url: '/pages/create/index'
    });
  }
}); 