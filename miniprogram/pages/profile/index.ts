// Profile page controller
import UserService from '../../utils/userService';
import PublishService from '../../utils/publishService';

interface UserImage {
  _id: string;
  cloudImageUrl: string;
  promptText: string;
  actualPrompt?: string;
  publishTime: string;
  viewCount: number;
  likeCount: number;
  size: string;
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
    loading: false,
    imagesLoading: false,
    hasMoreImages: true,
    currentPage: 1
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

  // 获取用户发布的作品
  async getUserImages(loadMore: boolean = false) {
    if (this.data.imagesLoading) return;

    this.setData({ imagesLoading: true });

    try {
      const publishService = PublishService.getInstance();
      const page = loadMore ? this.data.currentPage + 1 : 1;
      const limit = 10;

      const result = await publishService.getUserPublishedWorks(page, limit);

      if (result.success && result.data) {
        const newImages = result.data.works;
        
        this.setData({
          userImages: loadMore ? [...this.data.userImages, ...newImages] : newImages,
          hasMoreImages: result.data.hasMore,
          currentPage: page
        });
      } else {
        if (!loadMore) {
          // 首次加载失败，显示空状态
          this.setData({
            userImages: [],
            hasMoreImages: false,
            currentPage: 1
          });
        }
        console.error('获取用户作品失败:', result.message);
      }
    } catch (error) {
      console.error('获取用户作品失败:', error);
      if (!loadMore) {
        this.setData({
          userImages: [],
          hasMoreImages: false,
          currentPage: 1
        });
      }
    } finally {
      this.setData({ imagesLoading: false });
    }
  },

  // 加载更多作品
  onLoadMore() {
    if (this.data.hasMoreImages && !this.data.imagesLoading) {
      this.getUserImages(true);
    }
  },

  // 预览作品图片
  previewImage(e: any) {
    const imageId = e.currentTarget.dataset.id;
    const image = this.data.userImages.find(img => img._id === imageId);
    
    if (image) {
      const publishService = PublishService.getInstance();
      publishService.previewCloudImage(image.cloudImageUrl);
    }
  },

  // 删除作品
  deleteImage(e: any) {
    const imageId = e.currentTarget.dataset.id;
    const image = this.data.userImages.find(img => img._id === imageId);
    
    if (!image) return;

    wx.showModal({
      title: '删除作品',
      content: '确定要删除这张作品吗？删除后无法恢复。',
      confirmText: '删除',
      confirmColor: '#e34d59',
      success: async (res) => {
        if (res.confirm) {
          await this.performDeleteImage(imageId);
        }
      }
    });
  },

  // 执行删除操作
  async performDeleteImage(imageId: string) {
    try {
      const publishService = PublishService.getInstance();
      const result = await publishService.deletePublishedWork(imageId);

      if (result.success) {
        // 从列表中移除
        const updatedImages = this.data.userImages.filter(img => img._id !== imageId);
        this.setData({
          userImages: updatedImages
        });
      } else {
        throw new Error(result.message || '删除失败');
      }
    } catch (error) {
      console.error('删除作品失败:', error);
      wx.showToast({
        title: (error as Error).message || '删除失败',
        icon: 'error'
      });
    }
  },

  // 保存作品到本地
  async saveImageToLocal(e: any) {
    const imageId = e.currentTarget.dataset.id;
    const image = this.data.userImages.find(img => img._id === imageId);
    
    if (image) {
      const publishService = PublishService.getInstance();
      await publishService.saveCloudImageToLocal(image.cloudImageUrl);
    }
  },

  navigateToCreate() {
    // Navigate to the create image page
    wx.navigateTo({
      url: '/pages/create/index'
    });
  }
}); 