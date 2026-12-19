import Text2ImageService from '../../utils/text2imageService';
import UserService from '../../utils/userService';

Page({
  data: {
    promptText: '',
    negativePrompt: '',
    selectedSize: '1024*1024',
    isGenerating: false,
    generationProgress: '',
    pendingUrl: '',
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
    sizeOptions: Text2ImageService.getInstance().getImageSizeOptions()
  },

  visible: true,
  disposed: false,

  onLoad() {
    this.checkLoginStatus();
  },

  onShow() { this.visible = true; },
  onHide() { this.visible = false; },
  onUnload() { this.disposed = true; },

  checkLoginStatus() {
    if (UserService.getInstance().isLoggedIn()) return true;
    wx.showModal({
      title: '需要登录',
      content: '请先登录后再使用 AI 创作功能',
      showCancel: false,
      success: () => wx.switchTab({ url: '/pages/profile/index' })
    });
    return false;
  },

  onPromptChange(e: { detail: { value: string } }) {
    this.setData({ promptText: e.detail.value });
  },

  onNegativePromptChange(e: { detail: { value: string } }) {
    this.setData({ negativePrompt: e.detail.value });
  },

  onSizeChange(e: { detail: { value: string } }) {
    this.setData({ selectedSize: e.detail.value });
  },

  onTagTap(e: { currentTarget: { dataset: { tag: string } } }) {
    const prompt = this.data.promptText.trim();
    const separator = prompt && !/[，,]$/.test(prompt) ? '，' : '';
    const next = prompt + separator + e.currentTarget.dataset.tag;
    if (next.length <= 800) this.setData({ promptText: next });
    else wx.showToast({ title: '描述最多 800 个字符', icon: 'none' });
  },

  async generateImage() {
    if (this.disposed || this.data.isGenerating || !this.checkLoginStatus()) return;
    const service = Text2ImageService.getInstance();
    // 从点击时的快照生成跳转参数，等待期间编辑表单不会改写原任务。
    const prompt = this.data.promptText.trim();
    const negativePrompt = this.data.negativePrompt.trim();
    const size = this.data.selectedSize;
    let url = this.data.pendingUrl;
    if (!url && (!prompt || !service.validateImageSize(size))) {
      wx.showToast({ title: !prompt ? '请输入图片描述' : '请重新选择尺寸', icon: 'none' });
      return;
    }

    this.setData({ isGenerating: true, generationProgress: '正在提交创作…' });
    try {
      if (!url) {
        const result = await service.createTask({ prompt, negativePrompt, size });
        if (this.disposed) return;
        if (!result?.success || !result.taskId?.trim()) {
          throw new Error(result?.message || '提交失败，未收到任务编号');
        }
        url = '/pages/generated/index?taskId=' + encodeURIComponent(result.taskId) +
          '&prompt=' + encodeURIComponent(prompt) + '&size=' + encodeURIComponent(size);
        this.setData({ pendingUrl: url });
      }
      // 跳转中断后仍可打开原任务，不再提交一次生成请求。
      if (!this.visible) return;
      await new Promise<void>((resolve, reject) => wx.navigateTo({
        url, success: () => resolve(), fail: () => reject(new Error('任务已提交，请点“查看已有任务”'))
      }));
      if (!this.disposed) this.setData({ pendingUrl: '' });
    } catch (error) {
      if (this.visible && !this.disposed) {
        wx.showToast({ title: (error as Error).message || '提交失败，请重试', icon: 'none' });
      }
    } finally {
      if (!this.disposed) this.setData({ isGenerating: false, generationProgress: '' });
    }
  },

  clearInput() {
    if (this.data.isGenerating) return;
    if (this.data.pendingUrl) {
      wx.showModal({
        title: '放弃查看当前任务？',
        content: '任务可能仍在生成。放弃后将无法从这里继续查看。',
        confirmText: '放弃查看',
        success: res => { if (res.confirm && !this.disposed) this.setData({ pendingUrl: '' }); }
      });
      return;
    }
    this.setData({ promptText: '', negativePrompt: '' });
  }
});
