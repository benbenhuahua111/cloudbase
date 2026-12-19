import Text2ImageService, { TaskResult } from '../../utils/text2imageService';
import PublishService from '../../utils/publishService';
import UserService from '../../utils/userService';
import { downloadImage } from '../../utils/downloadImage';

const MAX_QUERIES = 30;
const QUERY_INTERVAL = 3000;

function param(value?: string): string {
  try { return decodeURIComponent(value || ''); }
  catch { return value || ''; }
}

const initialResult = {
  isLoading: false,
  taskStatus: '',
  statusMessage: '',
  canResume: false,
  generatedImage: '',
  imageReady: false,
  actualPrompt: '',
  submitTime: '',
  endTime: '',
  attempts: 0
};

Page({
  data: {
    ...initialResult,
    maxQueries: MAX_QUERIES,
    isRegenerating: false,
    isPublishing: false,
    isSaving: false,
    isLoggedIn: false,
    taskId: '',
    promptText: '',
    selectedSize: '1024*1024'
  },

  // 定时器与请求标记只属于当前页面实例，不进入视图数据。
  timer: undefined as number | undefined,
  visible: true,
  disposed: false,
  inFlight: false,
  revision: 0,

  onLoad(options: Record<string, string | undefined>) {
    const taskId = param(options.taskId).trim();
    const service = Text2ImageService.getInstance();
    const size = param(options.size);
    this.setData({
      isLoggedIn: UserService.getInstance().isLoggedIn(),
      promptText: param(options.prompt),
      selectedSize: service.validateImageSize(size) ? size : '1024*1024'
    });
    if (!taskId) {
      this.stopWaiting('INVALID', '没有任务编号，请返回创作页', false);
      return;
    }
    // 只展示此次查询得到的结果，旧链接中的占位图或过期地址不作为发布依据。
    this.openTask(taskId);
  },

  onShow() {
    this.visible = true;
    this.setData({ isLoggedIn: UserService.getInstance().isLoggedIn() });
    if (this.data.isLoading) this.queryStatus();
  },

  onHide() {
    this.visible = false;
    this.invalidate();
  },

  onUnload() {
    this.disposed = true;
    this.invalidate();
  },

  invalidate() {
    this.revision++;
    if (this.timer !== undefined) {
      clearTimeout(this.timer);
      this.timer = undefined;
    }
  },

  openTask(taskId: string) {
    this.invalidate();
    this.setData({ ...initialResult, taskId, isLoading: true, statusMessage: '正在查询任务…' });
    this.queryStatus();
  },

  stopWaiting(taskStatus: string, statusMessage: string, canResume: boolean) {
    this.invalidate();
    this.setData({
      taskStatus, statusMessage, canResume, isLoading: false,
      generatedImage: '', imageReady: false
    });
  },

  pauseTask() {
    if (!this.data.isLoading) return;
    this.stopWaiting('PAUSED', '已暂停查询，云端任务可能仍在运行', true);
  },

  refreshTask() {
    if (this.disposed || !this.data.taskId || !this.data.canResume || this.data.isLoading) return;
    this.setData({ isLoading: true, canResume: false, attempts: 0, statusMessage: '正在查询原任务…' });
    this.queryStatus();
  },

  async queryStatus(): Promise<void> {
    if (this.disposed || !this.visible || !this.data.isLoading ||
        this.inFlight || this.timer !== undefined) return;
    const rev = this.revision;
    const service = Text2ImageService.getInstance();
    this.inFlight = true;
    let result: TaskResult | undefined;
    try {
      result = await service.queryTask(this.data.taskId);
    } catch {
      result = undefined;
    } finally {
      this.inFlight = false;
    }

    if (this.disposed || !this.visible || !this.data.isLoading) return;
    // 暂停后立刻继续也等旧请求结束。其响应不能覆盖新一轮的状态。
    if (rev !== this.revision) {
      this.queryStatus();
      return;
    }
    const attempts = this.data.attempts + 1;
    this.setData({ attempts });
    if (!result?.success || (result.taskId && result.taskId !== this.data.taskId)) {
      this.stopWaiting('INTERRUPTED', '查询中断，可以继续查看原任务', true);
      return;
    }

    const status = result.status || 'UNKNOWN';
    this.setData({
      submitTime: result.submitTime || this.data.submitTime,
      endTime: result.endTime || '',
      actualPrompt: result.actualPrompt || '',
      promptText: this.data.promptText || result.originalPrompt || ''
    });
    if (status === 'SUCCEEDED') {
      const url = typeof result.imageUrl === 'string' ? result.imageUrl.trim() : '';
      if (!/^https:\/\/[^\s/?#]+(?:[/?#][^\s]*)?$/i.test(url)) {
        this.stopWaiting('MISSING_IMAGE', '任务已完成，但没有可用的图片地址', true);
        return;
      }
      this.setData({
        taskStatus: status, statusMessage: '正在加载图片…', generatedImage: url,
        isLoading: false, imageReady: false, canResume: false
      });
      return;
    }
    if (status === 'FAILED' || status === 'CANCELED') {
      this.stopWaiting(status, status === 'FAILED' ? '生成失败，请调整描述或重新生成' : '云端任务已取消', false);
      return;
    }
    if (status !== 'PENDING' && status !== 'RUNNING') {
      this.stopWaiting('UNKNOWN', '暂时无法确认任务状态', true);
      return;
    }
    if (attempts >= MAX_QUERIES) {
      this.stopWaiting('WAIT_LIMIT', '自动查询已暂停，任务可能仍在生成', true);
      return;
    }
    this.setData({ taskStatus: status, statusMessage: service.getStatusDescription(status) });
    this.timer = setTimeout(() => {
      this.timer = undefined;
      this.queryStatus();
    }, QUERY_INTERVAL);
  },

  imageLoaded(e: { currentTarget: { dataset: { task: string } } }) {
    if (this.disposed || !this.data.generatedImage || e.currentTarget.dataset.task !== this.data.taskId) return;
    this.setData({ imageReady: true, statusMessage: '已完成' });
  },

  imageFailed(e: { currentTarget: { dataset: { task: string } } }) {
    if (this.disposed || !this.data.generatedImage || e.currentTarget.dataset.task !== this.data.taskId) return;
    this.stopWaiting('IMAGE_ERROR', '图片加载失败，可以重新查询地址', true);
  },

  previewImage() {
    if (!this.data.imageReady) return;
    wx.previewImage({ current: this.data.generatedImage, urls: [this.data.generatedImage] });
  },

  async handleRegenerate() {
    if (!this.data.taskId || this.disposed || this.data.isRegenerating ||
        this.data.isPublishing || this.data.isSaving ||
        !['FAILED', 'CANCELED', 'SUCCEEDED'].includes(this.data.taskStatus)) return;
    this.setData({ isRegenerating: true });
    try {
      const result = await Text2ImageService.getInstance().regenerateImage(this.data.taskId);
      if (this.disposed) return;
      if (!result?.success || !result.taskId?.trim()) throw new Error('缺少任务编号');
      this.openTask(result.taskId);
    } catch {
      if (!this.disposed) wx.showToast({ title: '重新生成失败，请重试', icon: 'none' });
    } finally {
      if (!this.disposed) this.setData({ isRegenerating: false });
    }
  },

  async saveImage() {
    if (this.disposed || !this.data.imageReady || this.data.isSaving || this.data.isRegenerating) return;
    this.setData({ isSaving: true });
    try {
      const filePath = await downloadImage(this.data.generatedImage);
      if (this.disposed) return;
      await wx.saveImageToPhotosAlbum({ filePath });
      if (!this.disposed) wx.showToast({ title: '保存成功', icon: 'success' });
    } catch (error) {
      if (this.disposed) return;
      if (/auth/i.test((error as { errMsg?: string })?.errMsg || '')) {
        wx.showModal({
          title: '需要授权',
          content: '请允许访问相册后再保存图片',
          confirmText: '去设置',
          success: res => { if (res.confirm) wx.openSetting({}); }
        });
      } else {
        wx.showToast({ title: '保存失败，请重试', icon: 'none' });
      }
    } finally {
      if (!this.disposed) this.setData({ isSaving: false });
    }
  },

  handleRetry() {
    wx.navigateBack({ fail: () => wx.redirectTo({ url: '/pages/create/index' }) });
  },

  async handlePublish() {
    if (this.disposed || this.data.isPublishing || this.data.isRegenerating ||
        !this.data.imageReady || !this.data.generatedImage) return;
    if (!UserService.getInstance().isLoggedIn()) {
      wx.showModal({
        title: '需要登录',
        content: '发布作品需要先登录，是否前往登录？',
        confirmText: '去登录',
        success: res => { if (res.confirm) wx.switchTab({ url: '/pages/profile/index' }); }
      });
      return;
    }
    this.setData({ isPublishing: true });
    try {
      const decision = await wx.showModal({
        title: '发布作品',
        content: '图片、原始描述和优化后的提示词会标为公开，作品还会关联你的昵称和头像。确定发布吗？',
        confirmText: '公开发布'
      });
      if (this.disposed || !decision.confirm || !this.data.imageReady) return;
      const result = await PublishService.getInstance().publishWork({
        imageUrl: this.data.generatedImage,
        promptText: this.data.promptText,
        actualPrompt: this.data.actualPrompt || this.data.promptText,
        size: this.data.selectedSize,
        taskId: this.data.taskId
      });
      if (this.disposed) return;
      if (!result.success) throw new Error(result.message || '发布失败');
      wx.showModal({
        title: '发布成功',
        content: '作品已标为公开，可在个人画廊查看。',
        showCancel: false,
        confirmText: '查看作品集',
        success: res => { if (res.confirm) wx.switchTab({ url: '/pages/profile/index' }); }
      });
    } catch {
      if (!this.disposed) wx.showToast({ title: '发布失败，请重试', icon: 'none' });
    } finally {
      if (!this.disposed) this.setData({ isPublishing: false });
    }
  }
});
