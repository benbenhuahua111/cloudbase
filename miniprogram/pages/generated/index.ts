// Generated image page controller
import Text2ImageService from '../../utils/text2imageService';
import PublishService from '../../utils/publishService';
import UserService from '../../utils/userService';

Page({
  data: {
    isLoading: true,
    isRegenerating: false,
    isPublishing: false,
    isLoggedIn: false,
    taskId: '',
    taskStatus: '',
    promptText: '',
    negativePrompt: '',
    generatedImage: '',
    originalPrompt: '',
    actualPrompt: '',
    submitTime: '',
    endTime: '',
    statusMessage: '',
    selectedSize: '1024*1024',
    pollTimer: null as any
  },

  onLoad(options: any) {
    console.log('页面参数:', options);
    
    // 检查登录状态
    this.checkLoginStatus();
    
    // 获取参数
    if (options.taskId) {
      this.setData({
        taskId: options.taskId,
        promptText: options.prompt ? decodeURIComponent(options.prompt) : '',
        selectedSize: options.size ? decodeURIComponent(options.size) : '1024*1024'
      });
      
      // 如果有imageUrl参数，说明已经生成完成
      if (options.imageUrl) {
        this.setData({
          generatedImage: decodeURIComponent(options.imageUrl),
          isLoading: false,
          taskStatus: 'SUCCEEDED'
        });
      } else {
        // 开始查询任务状态
        this.startPollingTask();
      }
    } else {
      // 兼容旧版本参数格式
      if (options.prompt) {
        this.setData({
          promptText: decodeURIComponent(options.prompt),
          negativePrompt: options.negative ? decodeURIComponent(options.negative) : '',
          generatedImage: 'https://picsum.photos/id/249/800/800', // Mock image
          isLoading: false
        });
      }
    }
  },

  onUnload() {
    // 页面卸载时清除定时器
    if (this.data.pollTimer) {
      clearTimeout(this.data.pollTimer);
    }
  },

  // 开始轮询任务状态
  async startPollingTask() {
    if (!this.data.taskId) return;

    try {
      const text2imageService = Text2ImageService.getInstance();
      const result = await text2imageService.queryTask(this.data.taskId);
      
      if (result.success) {
        const statusMessage = text2imageService.getStatusDescription(result.status || '');
        
        this.setData({
          taskStatus: result.status || '',
          statusMessage: statusMessage,
          originalPrompt: result.originalPrompt || '',
          actualPrompt: result.actualPrompt || '',
          submitTime: result.submitTime || '',
          endTime: result.endTime || ''
        });

        if (result.status === 'SUCCEEDED' && result.imageUrl) {
          // 任务成功完成
          this.setData({
            generatedImage: result.imageUrl,
            isLoading: false
          });
        } else if (result.status === 'FAILED') {
          // 任务失败
          this.setData({
            isLoading: false
          });
          wx.showToast({
            title: '图片生成失败',
            icon: 'error'
          });
        } else {
          // 任务还在进行中，继续轮询
          this.setData({
            pollTimer: setTimeout(() => {
              this.startPollingTask();
            }, 3000)
          });
        }
      } else {
        this.setData({
          isLoading: false
        });
        wx.showToast({
          title: result.message || '查询失败',
          icon: 'error'
        });
      }
    } catch (error) {
      console.error('查询任务失败:', error);
      this.setData({
        isLoading: false
      });
      wx.showToast({
        title: '查询失败',
        icon: 'error'
      });
    }
  },

  // 预览图片
  previewImage() {
    if (!this.data.generatedImage) return;
    
    wx.previewImage({
      current: this.data.generatedImage,
      urls: [this.data.generatedImage]
    });
  },

  // 重新生成图片
  async handleRegenerate() {
    if (!this.data.taskId || this.data.isRegenerating) return;

    this.setData({
      isRegenerating: true
    });

    try {
      const text2imageService = Text2ImageService.getInstance();
      const result = await text2imageService.regenerateImage(this.data.taskId);
      
      if (result.success && result.taskId) {
        // 重新生成成功，跳转到新的结果页面
        wx.redirectTo({
          url: `/pages/generated/index?taskId=${result.taskId}&prompt=${encodeURIComponent(this.data.promptText)}`
        });
      } else {
        throw new Error(result.message || '重新生成失败');
      }
    } catch (error) {
      console.error('重新生成失败:', error);
      wx.showToast({
        title: (error as Error).message || '重新生成失败',
        icon: 'none'
      });
    } finally {
      this.setData({
        isRegenerating: false
      });
    }
  },

  // 保存图片到相册
  async saveImage() {
    if (!this.data.generatedImage) {
      wx.showToast({
        title: '没有可保存的图片',
        icon: 'none'
      });
      return;
    }

    try {
      // 下载图片
      const downloadResult = await wx.downloadFile({
        url: this.data.generatedImage
      });

      if (downloadResult.statusCode === 200) {
        // 保存到相册
        await wx.saveImageToPhotosAlbum({
          filePath: downloadResult.tempFilePath
        });

        wx.showToast({
          title: '保存成功',
          icon: 'success'
        });
      } else {
        throw new Error('下载图片失败');
      }
    } catch (error: any) {
      console.error('保存图片失败:', error);
      
      if (error.errMsg && error.errMsg.includes('auth')) {
        wx.showModal({
          title: '需要授权',
          content: '需要授权访问相册才能保存图片',
          confirmText: '去设置',
          success: (res) => {
            if (res.confirm) {
              wx.openSetting();
            }
          }
        });
      } else {
        wx.showToast({
          title: '保存失败',
          icon: 'error'
        });
      }
    }
  },

  // 返回创作页面
  handleRetry() {
    wx.navigateBack();
  },

  // 返回首页
  goHome() {
    wx.switchTab({
      url: '/pages/home/index'
    });
  },

  // 手动刷新任务状态
  async refreshTask() {
    if (!this.data.taskId) return;
    
    this.setData({
      isLoading: true
    });
    
    await this.startPollingTask();
  },

  // 检查登录状态
  checkLoginStatus() {
    const userService = UserService.getInstance();
    const isLoggedIn = userService.isLoggedIn();
    this.setData({
      isLoggedIn: isLoggedIn
    });
  },

  // 发布作品
  async handlePublish() {
    if (!this.data.isLoggedIn) {
      wx.showModal({
        title: '需要登录',
        content: '发布作品需要先登录，是否前往登录？',
        confirmText: '去登录',
        success: (res) => {
          if (res.confirm) {
            wx.switchTab({
              url: '/pages/profile/index'
            });
          }
        }
      });
      return;
    }

    if (!this.data.generatedImage) {
      wx.showToast({
        title: '没有可发布的图片',
        icon: 'none'
      });
      return;
    }

    // 确认发布
    wx.showModal({
      title: '发布作品',
      content: '确定要将这张图片发布到作品集吗？',
      confirmText: '发布',
      success: async (res) => {
        if (res.confirm) {
          await this.publishWork();
        }
      }
    });
  },

  // 执行发布操作
  async publishWork() {
    if (this.data.isPublishing) return;

    this.setData({
      isPublishing: true
    });

    try {
      const publishService = PublishService.getInstance();
      const result = await publishService.publishWork({
        imageUrl: this.data.generatedImage,
        promptText: this.data.promptText,
        actualPrompt: this.data.actualPrompt || this.data.promptText,
        size: this.data.selectedSize,
        taskId: this.data.taskId
      });

      if (result.success) {
        wx.showModal({
          title: '发布成功',
          content: '作品已成功发布到您的作品集！',
          showCancel: false,
          confirmText: '查看作品集',
          success: (res) => {
            if (res.confirm) {
              wx.switchTab({
                url: '/pages/profile/index'
              });
            }
          }
        });
      } else {
        throw new Error(result.message || '发布失败');
      }
    } catch (error) {
      console.error('发布作品失败:', error);
      wx.showToast({
        title: (error as Error).message || '发布失败',
        icon: 'error'
      });
    } finally {
      this.setData({
        isPublishing: false
      });
    }
  }
}); 