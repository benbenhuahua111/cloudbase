// Create image page controller
import Text2ImageService from '../../utils/text2imageService';
import UserService from '../../utils/userService';

Page({
  data: {
    promptText: '',
    negativePrompt: '',
    selectedSize: '1024*1024',
    isGenerating: false,
    generationProgress: '',
    currentTaskId: '',
    promptTags: [
      { text: '写实风格' },
      { text: '动漫风格' },
      { text: '电影感' },
      { text: '梦幻色彩' },
      { text: '水彩画' },
      { text: '赛博朋克' },
      { text: '高清画质' },
      { text: '艺术感' }
    ],
    sizeOptions: [
      { label: '正方形 (1024×1024)', value: '1024*1024' },
      { label: '竖屏 (768×1024)', value: '768*1024' },
      { label: '横屏 (1024×768)', value: '1024*768' },
      { label: '超宽屏 (1440×1024)', value: '1440*1024' },
      { label: '超高屏 (1024×1440)', value: '1024*1440' }
    ]
  },

  onLoad() {
    // Page initialization
    this.checkLoginStatus();
  },

  // 检查登录状态
  checkLoginStatus() {
    const userService = UserService.getInstance();
    if (!userService.isLoggedIn()) {
      wx.showModal({
        title: '需要登录',
        content: '请先登录后再使用AI创作功能',
        showCancel: false,
        success: () => {
          wx.switchTab({
            url: '/pages/profile/index'
          });
        }
      });
    }
  },

  onPromptChange(e: any) {
    this.setData({
      promptText: e.detail.value
    });
  },

  onNegativePromptChange(e: any) {
    this.setData({
      negativePrompt: e.detail.value
    });
  },

  onSizeChange(e: any) {
    this.setData({
      selectedSize: e.detail.value
    });
  },

  onTagTap(e: any) {
    const tag = e.currentTarget.dataset.tag;
    let currentPrompt = this.data.promptText;
    
    // Add tag to prompt text with a comma if there's already content
    if (currentPrompt && !currentPrompt.endsWith('，') && !currentPrompt.endsWith(',')) {
      currentPrompt += '，';
    }
    
    currentPrompt += tag;
    
    this.setData({
      promptText: currentPrompt
    });
  },

  async generateImage() {
    // 检查登录状态
    const userService = UserService.getInstance();
    if (!userService.isLoggedIn()) {
      this.checkLoginStatus();
      return;
    }

    if (!this.data.promptText.trim()) {
      wx.showToast({
        title: '请输入图片描述',
        icon: 'error'
      });
      return;
    }

    if (this.data.isGenerating) {
      return; // 防止重复点击
    }

    this.setData({
      isGenerating: true,
      generationProgress: '正在创建任务...'
    });

    try {
      const text2imageService = Text2ImageService.getInstance();
      
      // 创建生成任务
      const createResult = await text2imageService.createTask({
        prompt: this.data.promptText,
        negativePrompt: this.data.negativePrompt,
        size: this.data.selectedSize
      });

      if (!createResult.success) {
        throw new Error(createResult.message || '创建任务失败');
      }

      const taskId = createResult.taskId!;
      this.setData({
        currentTaskId: taskId,
        generationProgress: '任务创建成功，正在生成图片...'
      });

      // 开始轮询查询结果
      const pollResult = await text2imageService.pollTaskResult(taskId, 30, 3000);
      
      if (pollResult.success && pollResult.status === 'SUCCEEDED') {
        // 生成成功，跳转到结果页面
        wx.navigateTo({
          url: `/pages/generated/index?taskId=${taskId}&prompt=${encodeURIComponent(this.data.promptText)}&imageUrl=${encodeURIComponent(pollResult.imageUrl || '')}`
        });
        
        // 清空表单
        this.setData({
          promptText: '',
          negativePrompt: ''
        });
      } else if (pollResult.status === 'FAILED') {
        throw new Error('图片生成失败，请重试');
      } else {
        // 超时或其他情况，跳转到结果页面让用户手动查看
        wx.navigateTo({
          url: `/pages/generated/index?taskId=${taskId}&prompt=${encodeURIComponent(this.data.promptText)}`
        });
      }
    } catch (error) {
      console.error('生成图片失败:', error);
      wx.showToast({
        title: (error as Error).message || '生成失败，请重试',
        icon: 'none',
        duration: 3000
      });
    } finally {
      this.setData({
        isGenerating: false,
        generationProgress: '',
        currentTaskId: ''
      });
    }
  },

  // 清空输入
  clearInput() {
    this.setData({
      promptText: '',
      negativePrompt: ''
    });
  }
}); 